"""Charge les fichiers de donnees/ dans Neo4j, puis contrôle le résultat.

    python graphe/charger.py            ajoute ou met à jour
    python graphe/charger.py --vider    efface toute la base, puis recharge
"""
import csv
import sys

from connexion import RACINE, ouvrir

TEXTE = {"id", "name", "date", "debut", "fin", "revision", "note", "source", "url"}


def lire(nom):
    """Lit un CSV. Une case vide devient None : une donnée absente n'est jamais un 0."""
    def valeur(cle, v):
        if v == "":
            return None
        if cle in TEXTE or cle.endswith("_id"):
            return v
        try:
            x = float(v)
            return int(x) if x.is_integer() else x
        except ValueError:
            return v

    with open(RACINE / "donnees" / nom, encoding="utf-8") as f:
        return [{c: valeur(c, v) for c, v in ligne.items()} for ligne in csv.DictReader(f)]


# Un identifiant unique par nœud : MERGE peut alors tourner deux fois sans créer de doublon.
CONTRAINTES = [
    f"CREATE CONSTRAINT {n.lower()}_id IF NOT EXISTS FOR (n:{n}) REQUIRE n.id IS UNIQUE"
    for n in ("Ship", "Port", "WeatherZone", "Regulation", "Species", "HistoricSite", "Route", "Leg", "Scenario")
]

# (fichier, requête) dans l'ordre : d'abord les nœuds, ensuite les relations.
CHARGEMENT = [
    ("navires.csv", "UNWIND $l AS r MERGE (n:Ship {id: r.id}) SET n += r"),
    ("zones.csv", "UNWIND $l AS r MERGE (n:WeatherZone {id: r.id}) SET n += r"),
    ("sites.csv", """
        UNWIND $l AS r
        MERGE (n:Port {id: r.id})
        SET n += r {.name, .type, .latitude, .longitude, .no_fiche, .revision, .source}, n.continent = r.continent = 1,
            n.position = point({latitude: r.latitude, longitude: r.longitude})
        FOREACH (_ IN CASE WHEN r.type = 'site' THEN [1] ELSE [] END | SET n:LandingSite)
        WITH n, r MATCH (z:WeatherZone {id: r.zone_id})
        MERGE (n)-[:IN_ZONE]->(z)"""),
    ("vent_sites.csv", """
        UNWIND $l AS r MATCH (p:Port {id: r.site_id})
        SET p.vent_max_moyen_ms = r.vent_max_moyen_ms, p.part_vent_fort = r.part_vent_fort"""),
    ("distances.csv", """
        UNWIND $l AS r
        MATCH (a:Port {id: r.depart_id}), (b:Port {id: r.arrivee_id})
        MERGE (a)-[d:SEA_ROUTE]->(b) SET d.milles = r.milles, d.milles_sans_lemaire = r.milles_sans_lemaire"""),
    ("especes.csv", "UNWIND $l AS r MERGE (n:Species {id: r.id}) SET n += r"),
    ("regles.csv", "UNWIND $l AS r MERGE (n:Regulation {id: r.id}) SET n += r"),
    ("vit_a.csv", """
        UNWIND $l AS r
        MATCH (e:Species {id: r.espece_id}), (p:LandingSite {id: r.site_id})
        MERGE (e)-[v:LIVES_AT]->(p) SET v.presence = r.presence"""),
    ("monuments.csv", """
        UNWIND $l AS r
        MATCH (p:LandingSite {id: r.site_id})
        MERGE (n:HistoricSite {id: r.id}) SET n.name = r.name
        MERGE (n)-[:LOCATED_AT]->(p)"""),
    ("s_applique_a.csv", """
        UNWIND $l AS r
        MATCH (g:Regulation {id: r.regle_id})
        OPTIONAL MATCH (p:Port {id: r.cible_id}) WHERE r.cible = 'site'
        OPTIONAL MATCH (z:WeatherZone {id: r.cible_id}) WHERE r.cible = 'zone'
        WITH g, coalesce(p, z) AS cible WHERE cible IS NOT NULL
        MERGE (g)-[:APPLIES_TO]->(cible)"""),
    ("routes.csv", """
        UNWIND $l AS r
        MERGE (n:Route {id: r.id})
        SET n.name = r.name, n.debut = date(r.debut), n.fin = date(r.fin), n.source = r.source,
            n.distance_journal_milles = r.distance_journal_milles
        WITH n, r MATCH (s:Ship {id: r.navire_id})
        MERGE (s)-[:SAILS]->(n)"""),
    ("etapes.csv", """
        UNWIND $l AS r
        MATCH (route:Route {id: r.route_id}), (a:Port {id: r.depart_id}), (b:Port {id: r.arrivee_id})
        MERGE (n:Leg {id: r.id})
        SET n.name = substring(r.date, 8, 2) + '/' + substring(r.date, 5, 2) + ' ' + r.moment,
            n.ordre = r.ordre, n.date = date(r.date), n.moment = r.moment, n.activite = r.activite, n.note = r.note, n.milles = r.milles
        MERGE (route)-[h:HAS_LEG]->(n) SET h.ordre = r.ordre
        MERGE (n)-[:DEPARTS_FROM]->(a)
        MERGE (n)-[:ARRIVES_AT]->(b)"""),
    ("traverse.csv", """
        UNWIND $l AS r
        MATCH (n:Leg {id: r.etape_id}), (z:WeatherZone {id: r.zone_id})
        MERGE (n)-[c:CROSSES {date: date(r.date)}]->(z)
        SET c.direction = r.direction, c.force_beaufort = r.force_beaufort"""),
]

# Relations déduites : elles se calculent dans le graphe, à partir de ce qui précède.
DEDUCTIONS = [
    ("Étape suivante (NEXT)", """
        MATCH (r:Route)-[:HAS_LEG]->(a:Leg), (r)-[:HAS_LEG]->(b:Leg) WHERE b.ordre = a.ordre + 1
        MERGE (a)-[:NEXT]->(b)"""),
    ("Navire soumis aux règles internationales (SUBJECT_TO)", """
        MATCH (s:Ship), (g:Regulation {niveau: 'internationale'})
        WITH s, g, CASE
            WHEN g.type = 'passagers_a_bord_max' AND s.passagers_max > g.valeur THEN ['violation', 'Navire trop grand']
            WHEN g.type = 'vitesse_max' AND s.vitesse_noeuds > g.valeur
                THEN ['attention', 'Ralentir de ' + toString(s.vitesse_noeuds) + ' à ' + toString(g.valeur) + ' nœuds dans la zone']
            ELSE ['ok', null] END AS avis
        MERGE (s)-[t:SUBJECT_TO]->(g) SET t.statut = avis[0], t.motif = avis[1]"""),
    ("Étape soumise aux règles du site (SUBJECT_TO)", """
        MATCH (s:Ship)-[:SAILS]->(:Route)-[:HAS_LEG]->(l:Leg)-[:ARRIVES_AT]->(p:LandingSite)<-[:APPLIES_TO]-(g:Regulation)
        WHERE l.activite IN ['débarquement', 'camping']
        WITH s, l, g, substring(toString(l.date), 5) AS jour, l.activite = 'débarquement' AS a_terre
        WITH l, g, CASE
            WHEN g.type = 'passagers_a_bord_max' AND s.passagers_max > g.valeur THEN ['violation', 'Navire trop grand']
            WHEN g.type = 'visiteurs_a_terre_max' AND a_terre AND s.passagers_max > g.valeur
                THEN ['attention', toString(toInteger(ceil(toFloat(s.passagers_max) / g.valeur))) + ' groupes, chacun son tour']
            WHEN g.type = 'saison_deconseillee' AND (jour >= g.debut OR jour <= g.fin) THEN ['attention', 'Période déconseillée']
            WHEN g.type = 'accord_prealable' AND a_terre THEN ['attention', 'Accord à demander']
            ELSE ['ok', null] END AS avis
        MERGE (l)-[t:SUBJECT_TO]->(g) SET t.statut = avis[0], t.motif = avis[1]"""),
]

CONTROLES = [
    ("Sites à fiche officielle", "MATCH (n:LandingSite) RETURN count(n) AS n", 24),
    ("Sites sans zone", "MATCH (p:Port) WHERE NOT (p)-[:IN_ZONE]->() RETURN count(p) AS n", 0),
    ("Lieux sans mesure de vent", "MATCH (p:Port) WHERE p.type <> 'port' AND p.part_vent_fort IS NULL RETURN count(p) AS n", 0),
    ("Sites sans espèce", "MATCH (p:LandingSite) WHERE NOT (p)<-[:LIVES_AT]-() RETURN count(p) AS n", 0),
    ("Sites sans limite de navire", "MATCH (p:LandingSite) WHERE NOT (p)<-[:APPLIES_TO]-(:Regulation {type: 'passagers_a_bord_max'}) RETURN count(p) AS n", 0),
    ("Règles qui ne servent à rien", "MATCH (g:Regulation) WHERE NOT (g)-[:APPLIES_TO]->() RETURN count(g) AS n", 0),
    ("Étapes mal reliées", "MATCH (l:Leg) WHERE NOT ((l)-[:DEPARTS_FROM]->() AND (l)-[:ARRIVES_AT]->() AND (l)-[:CROSSES]->()) RETURN count(l) AS n", 0),
    ("Étapes qui ne s'enchaînent pas", "MATCH (a:Leg)-[:NEXT]->(b:Leg), (a)-[:ARRIVES_AT]->(x), (b)-[:DEPARTS_FROM]->(y) WHERE x <> y RETURN count(*) AS n", 0),
    ("Étapes sur un site interdit à ce navire (trop grand)", "MATCH (:Leg)-[t:SUBJECT_TO {statut: 'violation'}]->() RETURN count(t) AS n", 0),
]


def main():
    pilote, base = ouvrir()

    def executer(requete, **parametres):
        return pilote.execute_query(requete, parametres, database_=base).records

    with pilote:
        if "--vider" in sys.argv:
            executer("MATCH (n) DETACH DELETE n")
            print("Base vidée.")
        for c in CONTRAINTES:
            executer(c)
        for fichier, requete in CHARGEMENT:
            lignes = lire(fichier)
            executer(requete, l=lignes)
            print(f"  {fichier:<20}{len(lignes):>4} lignes")
        for nom, requete in DEDUCTIONS:
            executer(requete)
            print("  " + nom)

        # Aucune ligne de relation ne doit se perdre en route.
        attendu = {"SEA_ROUTE": "distances.csv", "LIVES_AT": "vit_a.csv", "LOCATED_AT": "monuments.csv",
                   "APPLIES_TO": "s_applique_a.csv", "CROSSES": "traverse.csv"}
        controles = CONTROLES + [
            (f"Relations {rel}", f"MATCH ()-[r:{rel}]->() RETURN count(r) AS n", len(lire(f))) for rel, f in attendu.items()
        ]
        print("\nContrôles")
        erreurs = 0
        for nom, requete, voulu in controles:
            n = executer(requete)[0]["n"]
            erreurs += n != voulu
            print(f"  {'OK    ' if n == voulu else 'ERREUR'} {nom} : {n}" + ("" if n == voulu else f" (attendu {voulu})"))
        noeuds = executer("MATCH (n) RETURN count(n) AS n")[0]["n"]
        liens = executer("MATCH ()-[r]->() RETURN count(r) AS n")[0]["n"]
        print(f"\nGraphe : {noeuds} nœuds, {liens} relations, {erreurs} erreur(s).")
    sys.exit(1 if erreurs else 0)


if __name__ == "__main__":
    main()
