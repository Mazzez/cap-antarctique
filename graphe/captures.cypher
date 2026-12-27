// Quatre vues du graphe, à lancer une par une dans l'onglet Query de Neo4j Aura.
// Neo4j ajoute aussi les routes en mer (SEA_ROUTE) entre les sites affichés.
// Pour une vue propre : décocher « Connect result nodes » dans les réglages de Query.

// Vue 0. Le schéma : les types de nœuds et de relations
CALL db.schema.visualization();

// Vue 1. Le voyage réel du Plancius (28 décembre 2025 - 9 janvier 2026)
MATCH vue = (:Ship {id: 'plancius'})-[:SAILS]->(:Route {id: 'PLA25-26'})-[:HAS_LEG]->(:Leg)-[:ARRIVES_AT]->(:Port)
RETURN vue;

// Vue 2. Hannah Point : toutes ses espèces et toutes ses règles
MATCH vue = (:LandingSite {id: 'hannah'})<-[:LIVES_AT|APPLIES_TO]-()
RETURN vue;

// Vue 3. Où nichent les quatre manchots ?
MATCH vue = (:Species {groupe: 'manchot'})-[:LIVES_AT {presence: 'reproduction'}]->(:LandingSite)
RETURN vue;
