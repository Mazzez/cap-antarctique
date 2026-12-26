// Toutes les requêtes du site. La page montre ces mêmes textes sous chaque figure.

export const LIEUX = `MATCH (p:Port)-[:IN_ZONE]->(z:WeatherZone)
OPTIONAL MATCH (h:HistoricSite)-[:LOCATED_AT]->(p)
RETURN p.id AS id, p.name AS nom, p.type AS type, p.latitude AS latitude, p.longitude AS longitude,
  z.id AS zone, h.name AS monument, p.part_vent_fort AS ventFort,
  COLLECT { MATCH (e:Species)-[v:LIVES_AT]->(p)
            RETURN {id: e.id, presence: v.presence} ORDER BY e.id } AS especes,
  COLLECT { MATCH (g:Regulation)-[:APPLIES_TO]->(p)
            RETURN {nom: g.name, texte: g.texte, type: g.type, valeur: g.valeur, debut: g.debut, fin: g.fin}
            ORDER BY g.type } AS regles
ORDER BY id`;

export const VOYAGES = `MATCH (n:Ship)-[:HAS_SCENARIO]->(c:Scenario)
RETURN c.id AS id, c.name AS nom, c.milles AS milles, c.heures_de_mer AS heures,
  c.carburant_t AS carburant, c.co2_t AS co2, c.especes AS nbEspeces, c.debarquements AS debarquements,
  c.sorties_zodiac AS sorties, c.monuments AS monuments, c.demi_journees_libres AS libres,
  c.risque_vent AS risqueVent, c.optimum_prouve AS prouve,
  COLLECT { MATCH (c)-[:SHOWS]->(e:Species) RETURN e.id ORDER BY e.id } AS especes
ORDER BY c.ordre`;

export const PROGRAMME = `// Chaque escale, avec ce que les règles du graphe demandent au navire
MATCH (n:Ship)-[:HAS_SCENARIO]->(c:Scenario)-[v:VISITS]->(p:Port)-[:IN_ZONE]->(z:WeatherZone)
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
