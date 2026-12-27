// Q1. Sites compatibles : où ce navire peut-il débarquer à cette date ?
WITH 'plancius' AS navire, date('2026-01-06') AS jour
MATCH (s:Ship {id: navire}), (p:LandingSite)
MATCH (p)<-[:APPLIES_TO]-(b:Regulation {type: 'passagers_a_bord_max'})
MATCH (p)<-[:APPLIES_TO]-(t:Regulation {type: 'visiteurs_a_terre_max'})
OPTIONAL MATCH (p)<-[:APPLIES_TO]-(c:Regulation {type: 'saison_deconseillee'})
WITH s, p, b, t, c, substring(toString(jour), 5) AS md
WITH s, p, b, t, c, (c IS NOT NULL AND (md >= c.debut OR md <= c.fin)) AS hors_saison
RETURN p.name AS site,
  CASE WHEN s.passagers_max > b.valeur THEN 'interdit'
       WHEN hors_saison THEN 'déconseillé'
       ELSE 'autorisé' END AS statut,
  CASE WHEN s.passagers_max > b.valeur THEN b.texte
       WHEN hors_saison THEN c.texte END AS regle_en_cause,
  toInteger(ceil(toFloat(s.passagers_max) / t.valeur)) AS groupes_a_terre
ORDER BY statut DESC, site;

// Q2. Règles sur la route : lesquelles touchent chaque étape du voyage ?
MATCH (:Ship {id: 'plancius'})-[:SAILS]->(:Route {id: 'PLA25-26'})-[:HAS_LEG]->(l:Leg)-[:ARRIVES_AT]->(p:Port)-[:IN_ZONE]->(z:WeatherZone)
RETURN l.ordre AS etape, l.name AS moment, p.name AS arrivee, l.activite AS activite,
  COLLECT { MATCH (l)-[a:SUBJECT_TO]->() WHERE a.motif IS NOT NULL RETURN a.motif ORDER BY a.motif } AS alertes,
  COLLECT { MATCH (p)<-[:APPLIES_TO]-(g:Regulation) RETURN g.name ORDER BY g.name } AS regles_du_site,
  COLLECT { MATCH (z)<-[:APPLIES_TO]-(g:Regulation) RETURN g.name ORDER BY g.name } AS regles_internationales
ORDER BY etape;

// Q3. Zones sensibles : où les règles et le vent pèsent-ils le plus ?
MATCH (z:WeatherZone)
OPTIONAL MATCH (z)<-[:APPLIES_TO]-(v:Regulation {type: 'vitesse_max'})
OPTIONAL MATCH (z)<-[:IN_ZONE]-(p:LandingSite)
OPTIONAL MATCH (p)<-[:APPLIES_TO]-(g:Regulation)
  WHERE (g.type = 'passagers_a_bord_max' AND g.valeur < 500)
     OR (g.type = 'visiteurs_a_terre_max' AND g.valeur < 100)
     OR (g.type = 'navires_par_jour_max' AND g.valeur < 3)
     OR g.type = 'saison_deconseillee' OR g.id = 'nuit-18-7'
WITH z, v, count(DISTINCT p) AS sites, count(DISTINCT CASE WHEN g IS NOT NULL THEN p END) AS sites_stricts
RETURN z.name AS zone, sites, sites_stricts, v.valeur AS vitesse_max_noeuds,
  round(100 * z.part_vent_fort, 1) AS jours_de_vent_fort_pct, z.vent_max_beaufort AS vent_max_releve_beaufort
ORDER BY jours_de_vent_fort_pct DESC;

// Q4. Entrées du modèle : une ligne par site
MATCH (p:LandingSite)-[:IN_ZONE]->(z:WeatherZone)
MATCH (p)<-[:APPLIES_TO]-(b:Regulation {type: 'passagers_a_bord_max'})
MATCH (p)<-[:APPLIES_TO]-(t:Regulation {type: 'visiteurs_a_terre_max'})
OPTIONAL MATCH (h:HistoricSite)-[:LOCATED_AT]->(p)
RETURN p.id AS site, p.latitude AS latitude, p.longitude AS longitude, z.id AS zone, p.part_vent_fort AS vent_fort,
  b.valeur AS navire_max, t.valeur AS terre_max, h.id AS monument,
  COLLECT { MATCH (e:Species)-[v:LIVES_AT]->(p) WHERE v.presence <> 'possible' RETURN e.id ORDER BY e.id } AS especes
ORDER BY site;

// Q5. Site fermé : par quoi remplacer Pléneau Island, entre Petermann et Port Charcot ? (après modele/planifier.py)
// Le navire peut faire 136 milles la nuit et 27 milles à midi.
MATCH (n:Ship)-[:HAS_SCENARIO]->(c:Scenario {id: 'choix'})-[v:VISITS]->(f:Port {id: 'pleneau'})
MATCH (avant:Port {id: 'petermann'})-[a1:SEA_ROUTE]-(f)-[a2:SEA_ROUTE]-(apres:Port {id: 'charcot'})
MATCH (avant)-[r1:SEA_ROUTE]-(p:LandingSite)-[r2:SEA_ROUTE]-(apres)
WHERE NOT EXISTS { (c)-[:VISITS]->(p) }
WITH n, c, f, p, substring(toString(v.date), 5) AS jour,
  [r1.milles, r2.milles, a1.milles, a2.milles] AS d
WHERE d[0] <= 136.3 AND d[1] <= 27.2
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
ORDER BY size(perdues), detour, id LIMIT 5;

// Q6. Espèces rares : où faut-il aller pour les voir ?
MATCH (e:Species)-[v:LIVES_AT]->(p:LandingSite)-[:IN_ZONE]->(z:WeatherZone)
WHERE v.presence <> 'possible'
RETURN e.name AS espece, count(DISTINCT p) AS sites, collect(DISTINCT z.name) AS zones
ORDER BY sites, espece;

// Q7. Scénarios : le vrai voyage face aux plans du modèle (après modele/planifier.py)
MATCH (c:Scenario)
RETURN c.name AS scenario, c.milles AS milles, c.carburant_t AS carburant_t, c.especes AS especes, c.debarquements AS debarquements,
  c.monuments AS monuments, c.risque_vent AS escales_perdues_vent, c.optimum_prouve AS optimum_prouve
ORDER BY c.ordre;
