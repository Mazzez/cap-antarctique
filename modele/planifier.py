"""Lit le graphe, cherche les meilleurs voyages, les compare au vrai, puis range les résultats.

    python modele/planifier.py

Résultats : nœuds Scenario dans Neo4j, et copie de secours dans resultats/scenarios.json.
"""
import json
import sys
import time
from datetime import date, timedelta
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "graphe"))

from connexion import ouvrir  # noqa: E402
from noyau import MARGE, PORT, controler, heures, optimiser  # noqa: E402

NAVIRE, ROUTE = "plancius", "PLA25-26"

# Carburant (estimation) : la puissance suit le cube de la vitesse.
CONSO_SPECIFIQUE = 0.185  # kg par kWh, OMI, 4e étude sur les gaz à effet de serre, tableau 19 (0,175 à 0,200 selon l'âge)
CO2_PAR_KG = 3.206        # kg de CO2 par kg de gazole, OMI, résolution MEPC.364(79)

LIEUX = """
MATCH (s:Ship {id: $navire}), (p:Port) WHERE p.type <> 'port'
OPTIONAL MATCH (p)<-[:APPLIES_TO]-(b:Regulation {type: 'passagers_a_bord_max'})
OPTIONAL MATCH (p)<-[:APPLIES_TO]-(c:Regulation {type: 'saison_deconseillee'})
WITH s, p, b, c, substring($jour, 5) AS md
RETURN p.id AS id, p.name AS nom, p.type AS type, p.latitude AS latitude, p.longitude AS longitude, p.part_vent_fort AS risque,
  CASE WHEN s.passagers_max > b.valeur THEN b.texte
       WHEN md >= c.debut OR md <= c.fin THEN c.texte END AS blocage,
  EXISTS { (:HistoricSite)-[:LOCATED_AT]->(p) } AS monument, coalesce(p.continent, false) AS continent,
  COLLECT { MATCH (e:Species)-[v:LIVES_AT]->(p) WHERE v.presence <> 'possible' RETURN e.id ORDER BY e.id } AS especes
ORDER BY id"""

VRAI_VOYAGE = """
MATCH (:Route {id: $route})-[:HAS_LEG]->(l:Leg)-[:ARRIVES_AT]->(p:Port)
WHERE l.activite IN ['débarquement', 'zodiac']
RETURN toString(l.date) AS date, l.moment AS moment, l.activite AS activite, p.id AS lieu ORDER BY l.ordre"""


def lire_graphe(q, jour, id_navire=NAVIRE, route=ROUTE):
    navire = q("MATCH (s:Ship {id: $navire}) RETURN s {.*} AS s", navire=id_navire)[0]["s"]
    limite = q("MATCH (g:Regulation {type: 'vitesse_max'}) RETURN min(g.valeur) AS v")[0]["v"]
    vrai = [dict(r) for r in q(VRAI_VOYAGE, route=route)]
    zodiac = {r["lieu"] for r in vrai if r["activite"] == "zodiac"}
    fiches = {}
    for r in q(LIEUX, navire=id_navire, jour=jour):
        f = dict(r)
        f["especes"] = set(f["especes"])
        f["debarquement"] = f["id"] not in zodiac
        for c in ("monument", "continent"):  # un monument se visite à terre, et on pose le pied sur le continent
            f[c] = f[c] and f["debarquement"]
        fiches[f["id"]] = f
    milles = {a: {a: 0.0} for a in [PORT, *fiches]}
    for r in q("MATCH (a:Port)-[d:SEA_ROUTE]->(b:Port) RETURN a.id AS a, b.id AS b, d.milles AS m"):
        milles[r["a"]][r["b"]] = milles[r["b"]][r["a"]] = r["m"]
    return navire, min(navire["vitesse_noeuds"], limite), vrai, fiches, milles


def demi_journees(vrai):
    """Les escales d'un vrai voyage, avec leur demi-journée (1 : premier matin), et la date du premier jour."""
    premier = date.fromisoformat(vrai[0]["date"])
    demi = {"matin": 1, "après-midi": 2}
    return [(2 * (date.fromisoformat(r["date"]) - premier).days + demi[r["moment"]], r["lieu"]) for r in vrai], premier


def bilan(plan, fiches, milles, nb, navire, vitesse):
    """Les indicateurs d'un voyage. Sans puissance publiée, le carburant reste inconnu (None), jamais 0."""
    noms = [a for _, a in plan]
    route = [PORT, *noms, PORT]
    total = sum(milles[a][b] for a, b in zip(route, route[1:]))
    kg = None
    if navire.get("puissance_kw"):
        puissance = navire["puissance_kw"] * (vitesse / navire["vitesse_max_noeuds"]) ** 3
        kg = total * puissance * CONSO_SPECIFIQUE / vitesse
    especes = sorted(set().union(*(fiches[a]["especes"] for a in noms)))
    return {
        "milles": round(total, 1),
        "milles_zone": round(sum(milles[a][b] for a, b in zip(noms, noms[1:])), 1),
        "heures_de_mer": round(heures(total, vitesse), 1),
        "carburant_t": kg and round(kg / 1000, 1),
        "co2_t": kg and round(kg * CO2_PAR_KG / 1000, 1),
        "especes": len(especes),
        "debarquements": sum(fiches[a]["debarquement"] for a in noms),
        "sorties_zodiac": sum(not fiches[a]["debarquement"] for a in noms),
        "monuments": sum(fiches[a]["monument"] for a in noms),
        "continent": sum(fiches[a]["continent"] for a in noms),
        "demi_journees_libres": nb - len({k for k, _ in plan}),
        "risque_vent": round(sum(fiches[a]["risque"] for a in noms), 2),
    }, especes


def decrire(plan, fiches, milles, premier):
    """Les escales d'un plan : date, moment, activité, et milles depuis l'escale d'avant."""
    escales, avant = [], PORT
    for k, a in plan:
        escales.append({
            "ordre": len(escales) + 1, "lieu": a, "nom": fiches[a]["nom"],
            "date": str(premier + timedelta(days=(k - 1) // 2)), "moment": "matin" if k % 2 else "après-midi",
            "activite": "débarquement" if fiches[a]["debarquement"] else "zodiac", "milles": milles[avant][a],
        })
        avant = a
    return escales


def ranger(q, route, s):
    """Écrit un scénario dans le graphe, relié au vrai voyage qu'il remplace, à ses escales et à ses espèces."""
    simples = {k: v for k, v in s.items() if k not in ("escales", "liste_especes", "nom") and v is not None}
    q("MATCH (r:Route {id: $route}) CREATE (r)-[:HAS_SCENARIO]->(c:Scenario) SET c = $p, c.name = $nom", route=route, p=simples, nom=s["nom"])
    q("""MATCH (c:Scenario {id: $id}) UNWIND $l AS e MATCH (p:Port {id: e.lieu})
         CREATE (c)-[:VISITS {ordre: e.ordre, date: date(e.date), moment: e.moment, activite: e.activite, milles: e.milles}]->(p)""", id=s["id"], l=s["escales"])
    q("MATCH (c:Scenario {id: $id}) UNWIND $l AS x MATCH (e:Species {id: x}) CREATE (c)-[:SHOWS]->(e)", id=s["id"], l=s["liste_especes"])


def main():
    pilote, base = ouvrir()

    def q(requete, **p):
        return pilote.execute_query(requete, p, database_=base).records

    with pilote:
        navire, vitesse, vrai, hiver, milles = lire_graphe(q, "2025-12-31")
        ete = lire_graphe(q, "2026-01-20")[3]  # même voyage après la mi-janvier : les règles de saison changent
        plan_reel, premier = demi_journees(vrai)
        nb = plan_reel[-1][0]
        reference = (plan_reel[0][1], plan_reel[-1][1])
        reel, _ = bilan(plan_reel, hiver, milles, nb, navire, vitesse)

        ecartes = [{"lieu": f["nom"], "regle": f["blocage"]} for f in hiver.values() if f["blocage"]]
        for e in ecartes:
            print(f"Écarté par le graphe : {e['lieu']} ({e['regle'].lower()})")

        memes = [a for _, a in plan_reel]
        zodiac = [a for a in memes if not hiver[a]["debarquement"]]

        def candidats(fiches):
            return [f["id"] for f in fiches.values() if (f["type"] == "site" and not f["blocage"]) or f["id"] in zodiac]

        def demandes(imposes=(), **plus):
            d = {k: reel[k] for k in ("debarquements", "especes", "monuments")}
            return {**d, **plus, "imposes": [*zodiac, *imposes]}

        toutes = len(set().union(*(f["especes"] for f in ete.values())))
        SCENARIOS = [
            ("ordre", "Mêmes lieux, meilleur ordre", hiver, memes, demandes(memes), premier),
            ("choix", "Même service, sites au choix", hiver, candidats(hiver), demandes(), premier),
            ("plus", "Un débarquement de plus", hiver, candidats(hiver), demandes(debarquements=reel["debarquements"] + 1), premier),
            ("volcan", "Avec l'île du volcan (Deception)", hiver, candidats(hiver), demandes(["whalers"]), premier),
            ("janvier", "Après la mi-janvier, toutes les espèces", ete, candidats(ete), demandes(especes=toutes), date(2026, 1, 20)),
        ]
        plans = [("reel", "Vrai voyage du Plancius", hiver, plan_reel, None, None, premier, 0.0)]
        for cle, nom, fiches, choix, voulu, jour in SCENARIOS:
            debut = time.time()
            r = optimiser([fiches[a] for a in choix], milles, nb, reference, vitesse, voulu)
            if r is None:
                print(f"{nom} : aucune solution trouvée")
                continue
            plans.append((cle, nom, fiches, r["plan"], r["prouve"], r["borne"], jour, time.time() - debut))

        sortie = []
        print(f"\n{'Scénario':<41}{'milles':>8}{'écart':>8}{'carb. t':>9}{'esp.':>6}{'débarq.':>9}{'monum.':>8}{'vent':>7}  optimum")
        for n, (cle, nom, fiches, plan, prouve, borne, jour, duree) in enumerate(plans):
            erreurs = controler(plan, fiches, milles, nb, reference, vitesse)
            if erreurs:
                raise SystemExit(f"{nom} : " + " ; ".join(erreurs))
            ind, especes = bilan(plan, fiches, milles, nb, navire, vitesse)
            sortie.append({"id": cle, "calcul": cle, "ordre": n, "nom": nom, "optimum_prouve": prouve, **ind, "escales": decrire(plan, fiches, milles, jour), "liste_especes": especes})
            preuve = "-" if prouve is None else f"prouvé, {duree:.0f} s" if prouve else f"non prouvé (borne {borne:.0f})"
            print(f"{nom:<41}{ind['milles']:>8.1f}{ind['milles'] - reel['milles']:>+8.1f}{ind['carburant_t']:>9.1f}{ind['especes']:>6}{ind['debarquements']:>9}{ind['monuments']:>8}{ind['risque_vent']:>7.2f}  {preuve}")

        # Résultats dans le graphe : chaque scénario est relié à son vrai voyage, à ses escales et à ses espèces.
        # Le lien direct avec le navire distingue ces six scénarios de ceux de cinq_voyages.py.
        q("MATCH (:Ship)-[:HAS_SCENARIO]->(c:Scenario) DETACH DELETE c")
        for s in sortie:
            ranger(q, ROUTE, s)
            q("MATCH (n:Ship {id: $navire}), (c:Scenario {id: $id}) CREATE (n)-[:HAS_SCENARIO]->(c)", navire=NAVIRE, id=s["id"])

    meilleur = next(s for s in sortie if s["id"] == "choix")
    print("\nLe plan « même service, sites au choix »")
    for e in meilleur["escales"]:
        print(f"  {e['date'][8:]}/{e['date'][5:7]} {e['moment']:<11}{e['nom']:<34}{e['activite']:<14}{e['milles']:>6.1f} milles")

    fichier = RACINE / "resultats" / "scenarios.json"
    fichier.parent.mkdir(exist_ok=True)
    reglages = {"navire": navire["name"], "route": ROUTE, "vitesse_noeuds": vitesse, "marge": MARGE, "demi_journees": nb}
    fichier.write_text(json.dumps({"reglages": reglages, "ecartes": ecartes, "scenarios": sortie}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\n{len(sortie)} scénarios écrits dans Neo4j et dans resultats/scenarios.json")


if __name__ == "__main__":
    main()
