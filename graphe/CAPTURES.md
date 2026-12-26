# Ce qu'on remarque dans le graphe

Captures faites dans Neo4j Aura le 26 décembre 2026. La légende des couleurs est à droite de chaque vue.

## 1. Le site le plus riche est aussi déconseillé

![Hannah Point, ses espèces et ses règles](../resultats/graphe_hannah.png)

**À lire.** Au centre, le site Hannah Point. En bleu, les espèces régulières (`LIVES_AT`). En rouge, les règles du site (`APPLIES_TO`).

**Ce qu'on remarque.** Hannah Point réunit 15 des 18 espèces régulières de la zone, plus que tout autre site. Mais une de ses six règles déconseille fortement les visites d'octobre à la mi-janvier. Le modèle l'écarte donc avant le calcul : un voyage de fin décembre peut voir 16 espèces au plus.

```cypher
MATCH vue = (:LandingSite {id: 'hannah'})<-[:LIVES_AT|APPLIES_TO]-()
RETURN vue
```

Source : fiche officielle n° 6, Secrétariat du Traité sur l'Antarctique.

## 2. Un manchot partout, un autre sur un seul site

![Les quatre manchots et leurs sites de reproduction](../resultats/graphe_manchots.png)

**À lire.** En bleu foncé, les quatre manchots. En bleu clair, les sites. Une flèche veut dire : l'espèce se reproduit sur ce site.

**Ce qu'on remarque.** Le manchot papou se reproduit sur 16 sites, le manchot à jugulaire sur 8, le manchot Adélie sur 3, tous au sud de 65° S. Le gorfou doré n'a qu'un site : Hannah Point. À eux deux, Hannah Point et Port Charcot réunissent les quatre manchots.

```cypher
MATCH vue = (:Species {groupe: 'manchot'})-[:LIVES_AT {presence: 'reproduction'}]->(:LandingSite)
RETURN vue
```

Source : fiches officielles des 19 sites, Secrétariat du Traité sur l'Antarctique.
