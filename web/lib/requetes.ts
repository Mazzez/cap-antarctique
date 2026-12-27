// Toutes les requêtes du site. La page montre ces mêmes textes sous chaque figure.

export const LIEUX = `MATCH (p:Port)-[:IN_ZONE]->(z:WeatherZone)
OPTIONAL MATCH (h:HistoricSite)-[:LOCATED_AT]->(p)
RETURN p.id AS id, p.name AS nom, p.type AS type, p.latitude AS latitude, p.longitude AS longitude,
  z.id AS zone, h.name AS monument, p.continent AS continent, p.part_vent_fort AS ventFort,
  COLLECT { MATCH (e:Species)-[v:LIVES_AT]->(p)
            RETURN {id: e.id, presence: v.presence} ORDER BY e.id } AS especes,
  COLLECT { MATCH (g:Regulation)-[:APPLIES_TO]->(p)
            RETURN {nom: g.name, texte: g.texte, type: g.type, valeur: g.valeur, debut: g.debut, fin: g.fin}
            ORDER BY g.type } AS regles
ORDER BY id`;

export const VOYAGES = `MATCH (n:Ship)-[:HAS_SCENARIO]->(c:Scenario)
RETURN c.id AS id, n.id AS navire, c.name AS nom, c.milles AS milles, c.heures_de_mer AS heures,
  c.carburant_t AS carburant, c.co2_t AS co2, c.especes AS nbEspeces, c.debarquements AS debarquements,
  c.sorties_zodiac AS sorties, c.monuments AS monuments, c.demi_journees_libres AS libres,
  c.risque_vent AS risqueVent, c.optimum_prouve AS prouve,
  COLLECT { MATCH (c)-[:SHOWS]->(e:Species) RETURN e.id ORDER BY e.id } AS especes
ORDER BY c.ordre`;

export const VRAIS_VOYAGES = `// Chaque vrai voyage, avec ses deux plans du modèle et la distance écrite dans le journal de bord
MATCH (n:Ship)-[:SAILS]->(r:Route)-[:HAS_SCENARIO]->(c:Scenario)
WHERE c.calcul IN ['reel', 'ordre', 'choix']
RETURN r.id AS route, n.name AS nomNavire, toString(r.debut) AS debut, toString(r.fin) AS fin,
  r.distance_journal_milles AS journal, r.source AS source, c.calcul AS calcul,
  c.id AS id, n.id AS navire, c.name AS nom, c.milles AS milles, c.heures_de_mer AS heures,
  c.carburant_t AS carburant, c.co2_t AS co2, c.especes AS nbEspeces, c.debarquements AS debarquements,
  c.sorties_zodiac AS sorties, c.monuments AS monuments, c.continent AS continent,
  c.demi_journees_libres AS libres, c.risque_vent AS risqueVent, c.optimum_prouve AS prouve,
  COLLECT { MATCH (c)-[:SHOWS]->(e:Species) RETURN e.id ORDER BY e.id } AS especes
ORDER BY r.debut, c.ordre`;

export const COMPROMIS = `// Pour chaque vrai voyage : le plan le plus court, selon le nombre d'espèces à voir
MATCH (n:Ship)-[:SAILS]->(r:Route)-[:HAS_SCENARIO]->(c:Scenario {calcul: 'compromis'})
RETURN r.id AS route, c.id AS id, n.id AS navire, c.name AS nom, c.milles AS milles, c.heures_de_mer AS heures,
  c.carburant_t AS carburant, c.co2_t AS co2, c.especes AS nbEspeces, c.debarquements AS debarquements,
  c.sorties_zodiac AS sorties, c.monuments AS monuments, c.continent AS continent,
  c.demi_journees_libres AS libres, c.risque_vent AS risqueVent, c.optimum_prouve AS prouve,
  COLLECT { MATCH (c)-[:SHOWS]->(e:Species) RETURN e.id ORDER BY e.id } AS especes
ORDER BY r.debut, c.especes`;

export const REFUS = `// Pourquoi pas ce site ? Une règle du graphe le ferme pendant le voyage, sinon : combien de milles coûterait-il ?
MATCH (n:Ship)-[:SAILS]->(r:Route)-[:HAS_SCENARIO]->(c:Scenario {calcul: 'choix'})
MATCH (p:Port) WHERE NOT EXISTS { (c)-[:VISITS]->(p) } AND (p:LandingSite OR EXISTS { (c)-[:REJECTS]->(p) })
WITH n, r, c, p, COLLECT { MATCH (r)-[:HAS_SCENARIO]->(:Scenario {calcul: 'reel'})-[v:VISITS]->()
                           RETURN DISTINCT substring(toString(v.date), 5) } AS jours
OPTIONAL MATCH (p)<-[:APPLIES_TO]-(g:Regulation)
  WHERE (g.type = 'passagers_a_bord_max' AND n.passagers_max > g.valeur)
     OR (g.type = 'saison_deconseillee' AND any(j IN jours WHERE j >= g.debut OR j <= g.fin))
OPTIONAL MATCH (c)-[x:REJECTS]->(p) // le modèle pouvait choisir ce site au moins un jour, et l'a laissé
WITH r, p, x, head(collect(g.texte)) AS regle
RETURN r.id AS route, p.id AS id, p.name AS nom, x IS NOT NULL AS permis, regle, x.surcout AS surcout
ORDER BY r.debut, surcout, nom`;

export const FLOTTE = `// Plusieurs navires partent le même jour : le voyage de chacun, selon la façon de partager les sites
MATCH (n:Ship)-[:SAILS]->(r:Route)-[:HAS_SCENARIO]->(c:Scenario {calcul: 'flotte'})
RETURN r.id AS route, r.voyages_possibles AS voyagesPossibles, r.navires_max AS naviresMax,
  c.navires AS navires, c.partage AS partage, c.rang AS rang,
  c.id AS id, n.id AS navire, c.name AS nom, c.milles AS milles, c.heures_de_mer AS heures,
  c.carburant_t AS carburant, c.co2_t AS co2, c.especes AS nbEspeces, c.debarquements AS debarquements,
  c.sorties_zodiac AS sorties, c.monuments AS monuments, c.continent AS continent,
  c.demi_journees_libres AS libres, c.risque_vent AS risqueVent, c.optimum_prouve AS prouve,
  COLLECT { MATCH (c)-[:SHOWS]->(e:Species) RETURN e.id ORDER BY e.id } AS especes
ORDER BY navires, partage, rang`;

export const CONFLITS = `// Deux plans du modèle au même site, au même moment : combien de milles de plus pour celui qui laisse la place ?
MATCH (n:Ship)-[:SAILS]->(:Route)-[:HAS_SCENARIO]->(a:Scenario {calcul: 'choix'})-[x:YIELDS_TO]->(b:Scenario)
MATCH (a)-[v:VISITS]->(p:LandingSite)<-[w:VISITS]-(b)
WHERE v.date = w.date AND v.moment = w.moment
RETURN p.name AS site, toString(v.date) AS date, v.moment AS moment, n.name AS cede, v.activite AS activite, x.surcout AS surcout
ORDER BY surcout`;

export const VERIFIER = `// Le voyage du visiteur : pour chaque trajet, la règle qui bloque l'arrivée, et le temps de mer
MATCH (n:Ship)-[:SAILS]->(r:Route {id: $route}), (g:Regulation {type: 'vitesse_max'})
WITH n, r, min(g.valeur) AS limite
WITH n, r, CASE WHEN n.vitesse_noeuds < limite THEN n.vitesse_noeuds ELSE limite END AS vitesse
UNWIND range(1, size($lieux) - 1) AS i
MATCH (avant:Port {id: $lieux[i - 1]})-[d:SEA_ROUTE]-(p:Port {id: $lieux[i]})
WITH n, r, vitesse, i, avant, d, p, substring($dates[i], 5) AS jour
OPTIONAL MATCH (p)<-[:APPLIES_TO]-(b:Regulation)
  WHERE (b.type = 'passagers_a_bord_max' AND n.passagers_max > b.valeur)
     OR (b.type = 'saison_deconseillee' AND (jour >= b.debut OR jour <= b.fin))
RETURN i AS ordre, p.id AS lieu, head(collect(b.texte)) AS regle, d.milles AS milles,
  1.1 * d.milles / vitesse AS heures, // un navire fait environ 10 % de plus que le plus court chemin
  EXISTS { (r)-[:HAS_SCENARIO]->(c:Scenario {calcul: 'reel'})-[v:VISITS {moment: $moments[i]}]->(p), (c)-[w:VISITS]->(avant)
           WHERE w.ordre = v.ordre - 1 } AS dejaFait // le vrai navire a fait ce trajet
ORDER BY ordre`;

export const PROGRAMME = `// Chaque escale, avec ce que les règles du graphe demandent au navire
MATCH (n:Ship)-[:SAILS]->(:Route)-[:HAS_SCENARIO]->(c:Scenario)-[v:VISITS]->(p:Port)-[:IN_ZONE]->(z:WeatherZone)
OPTIONAL MATCH (g:Regulation {type: 'visiteurs_a_terre_max'}) WHERE (g)-[:APPLIES_TO]->(p) OR (g)-[:APPLIES_TO]->(z)
WITH n, c, v, p, min(g.valeur) AS a_terre
RETURN c.id AS voyage, v.ordre AS ordre, p.id AS lieu, p.name AS nom,
  toString(v.date) AS date, v.moment AS moment, v.activite AS activite, v.milles AS milles,
  CASE WHEN v.activite = 'débarquement'
       THEN toInteger(ceil(toFloat(n.passagers_max) / a_terre)) END AS groupes,
  EXISTS { (p)<-[:APPLIES_TO]-(:Regulation {type: 'accord_prealable'}) } AS accord,
  p.part_vent_fort AS ventFort
ORDER BY voyage, ordre`;

export const NAVIRES = `MATCH (n:Ship)
RETURN n.id AS id, n.name AS nom, n.passagers_max AS passagers, n.longueur_m AS longueur,
  n.largeur_m AS largeur, n.tirant_eau_m AS tirant, n.vitesse_noeuds AS vitesse,
  n.classe_glace AS classeGlace, n.puissance_kw AS puissance,
  COLLECT { MATCH (n)-[a:SUBJECT_TO]->(:Regulation) WHERE a.motif IS NOT NULL RETURN a.motif } AS alertes
ORDER BY passagers, nom`;

export const ZONES = `// Où les règles et le vent pèsent-ils le plus ?
MATCH (z:WeatherZone)
OPTIONAL MATCH (z)<-[:APPLIES_TO]-(v:Regulation {type: 'vitesse_max'})
OPTIONAL MATCH (z)<-[:IN_ZONE]-(p:LandingSite)
OPTIONAL MATCH (p)<-[:APPLIES_TO]-(g:Regulation)
  WHERE (g.type = 'passagers_a_bord_max' AND g.valeur < 500)
     OR (g.type = 'visiteurs_a_terre_max' AND g.valeur < 100)
     OR (g.type = 'navires_par_jour_max' AND g.valeur < 3)
     OR g.type = 'saison_deconseillee' OR g.id = 'nuit-18-7'
WITH z, v, count(DISTINCT p) AS sites, count(DISTINCT CASE WHEN g IS NOT NULL THEN p END) AS stricts
RETURN z.id AS id, z.name AS nom, sites, stricts, v.valeur AS vitesseMax, z.part_vent_fort AS ventFort
ORDER BY ventFort DESC`;

export const ESPECES = `MATCH (e:Species) RETURN e.id AS id, e.name AS nom, e.groupe AS groupe ORDER BY nom`;

export const COMPATIBLES = `// Où ce navire peut-il débarquer à cette date, et quelle règle l'en empêche ?
MATCH (s:Ship {id: $navire}), (p:LandingSite)
MATCH (p)<-[:APPLIES_TO]-(b:Regulation {type: 'passagers_a_bord_max'})
MATCH (p)<-[:APPLIES_TO]-(t:Regulation {type: 'visiteurs_a_terre_max'})
OPTIONAL MATCH (p)<-[:APPLIES_TO]-(c:Regulation {type: 'saison_deconseillee'})
WITH s, p, b, t, c, substring($jour, 5) AS md
WITH s, p, b, t, c, (c IS NOT NULL AND (md >= c.debut OR md <= c.fin)) AS hors_saison
RETURN p.id AS id, p.name AS nom,
  CASE WHEN s.passagers_max > b.valeur THEN 'interdit'
       WHEN hors_saison THEN 'déconseillé'
       ELSE 'autorisé' END AS statut,
  CASE WHEN s.passagers_max > b.valeur THEN b.texte
       WHEN hors_saison THEN c.texte END AS regle,
  toInteger(ceil(toFloat(s.passagers_max) / t.valeur)) AS groupes
ORDER BY nom`;

export const DISTANCES = `MATCH (a:Port)-[d:SEA_ROUTE]->(b:Port)
RETURN a.id AS a, b.id AS b, d.milles AS milles, d.milles_sans_lemaire AS sansLemaire
ORDER BY a, b`;

export const REMPLACANTS = `// Site fermé : qui peut prendre sa place ce jour-là, sans enfreindre une règle ni mettre le navire en retard ?
// $longueur vaut 'milles', ou 'milles_sans_lemaire' quand le chenal Lemaire est fermé
MATCH (n:Ship)-[:HAS_SCENARIO]->(c:Scenario {id: $voyage})-[v:VISITS]->(f:Port {id: $ferme})
MATCH (avant:Port {id: $avant})-[a1:SEA_ROUTE]-(f)-[a2:SEA_ROUTE]-(apres:Port {id: $apres})
MATCH (avant)-[r1:SEA_ROUTE]-(p:LandingSite)-[r2:SEA_ROUTE]-(apres)
WHERE NOT p.id IN $fermes AND NOT EXISTS { (c)-[:VISITS]->(p) }
WITH n, c, f, p, substring(toString(v.date), 5) AS jour,
  [r IN [r1, r2, a1, a2] | coalesce(r[$longueur], r.milles)] AS d
WHERE d[0] <= $porteeAvant AND d[1] <= $porteeApres
  AND NOT EXISTS {
    MATCH (p)<-[:APPLIES_TO]-(g:Regulation)
    WHERE (g.type = 'passagers_a_bord_max' AND n.passagers_max > g.valeur)
       OR (g.type = 'saison_deconseillee' AND (jour >= g.debut OR jour <= g.fin)) }
WITH p, d[0] + d[1] - d[2] - d[3] AS detour,
  COLLECT { MATCH (f)<-[l:LIVES_AT]-(e:Species) WHERE l.presence <> 'possible' RETURN e.name ORDER BY e.name } AS offrait,
  COLLECT { MATCH (p)<-[l:LIVES_AT]-(e:Species) WHERE l.presence <> 'possible' RETURN e.name ORDER BY e.name } AS offre,
  COLLECT { MATCH (c)-[:VISITS]->(x:Port)<-[l:LIVES_AT]-(e:Species)
            WHERE x <> f AND l.presence <> 'possible' RETURN DISTINCT e.name } AS ailleurs
RETURN p.id AS id, p.name AS nom, round(detour, 1) AS detour,
  [e IN offrait WHERE NOT e IN offre AND NOT e IN ailleurs] AS perdues,
  [e IN offre WHERE NOT e IN offrait AND NOT e IN ailleurs] AS gagnees
ORDER BY size(perdues), detour, id LIMIT 5`;

// La seule écriture du site, une fois par jour : après trois jours sans écriture, la base gratuite se met en pause.
export const ECRIRE_DATE = `MATCH (n:Ship {id: 'plancius'})
SET n.derniere_ecriture = datetime()
RETURN toString(n.derniere_ecriture) AS date`;

export const LIRE_DATE = `MATCH (n:Ship {id: 'plancius'})
RETURN toString(n.derniere_ecriture) AS date`;
