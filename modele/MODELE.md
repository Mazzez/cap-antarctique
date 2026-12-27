# Le modèle

## La question

Où débarquer à chaque demi-journée, et dans quel ordre, pour faire le moins de milles possible en offrant au moins autant que le vrai voyage ?

C'est un problème d'« orienteering » : une tournée où l'on choisit aussi les lieux (Vansteenwegen, Souffriau et Van Oudheusden, 2011). Le projet reprend cette structure : choisir des lieux et un chemin. Il ajoute les règles lues dans le graphe, les espèces à voir, les demi-journées et les sites voisins.

## L'exemple à trois sites

Trois demi-journées : matin, après-midi, puis le lendemain matin. À 10 nœuds, avec 10 % de marge, le navire fait au plus 27,3 milles à midi (3 h) et 136 milles la nuit (15 h).

| Ordre | Midi | Nuit | Total | Possible ? |
|---|---|---|---|---|
| **Cuverville, Neko, Port Charcot** | 11,4 | 42,4 | **53,8** | **oui, le plus court** |
| Neko, Cuverville, Port Charcot | 11,4 | 43,9 | 55,3 | oui |
| Port Charcot, Neko, Cuverville | 42,4 | 11,4 | 53,8 | non, trop loin à midi |
| Port Charcot, Cuverville, Neko | 43,9 | 11,4 | 55,3 | non, trop loin à midi |
| Cuverville, Port Charcot, Neko | 43,9 | 42,4 | 86,3 | non, trop loin à midi |
| Neko, Port Charcot, Cuverville | 42,4 | 43,9 | 86,3 | non, trop loin à midi |

Pour les espèces : Cuverville et Port Charcot en offrent 13 à eux deux. Neko n'en ajoute aucune.

`python modele/exemple.py` refait ce tableau et vérifie que le solveur trouve la même réponse.

## Les notations

| Symbole | Sens |
|---|---|
| $i, j$ | un lieu ; $0$ est Ushuaia |
| $S$, $Z$ | les sites de débarquement ; les sorties en zodiac |
| $d_{ij}$ | distance en mer entre $i$ et $j$, en milles marins |
| $a_{ie}$ | 1 si l'espèce $e$ est régulière au lieu $i$ |
| $m_i$ | 1 si le lieu $i$ a un monument historique |
| $\delta_{ij}(k)$ | nombre de demi-journées pour aller de $i$ à $j$ en partant à la fin de la demi-journée $k$ |
| $x_{ij}$ | **décision** : 1 si le navire va directement de $i$ à $j$ |
| $y_i$ | **décision** : 1 si le lieu $i$ est visité |
| $t_i$ | **décision** : demi-journée de la visite, de 1 à 13 |
| $z_e$ | 1 si l'espèce $e$ peut être vue |

## Les formules

Faire le moins de milles :

$$\min \sum_{i \neq j} d_{ij}\, x_{ij}$$

1. Une seule tournée, d'Ushuaia à Ushuaia, sans boucle à part :

$$\sum_j x_{ij} = \sum_j x_{ji} = y_i \qquad \sum_j x_{0j} = \sum_i x_{i0} = 1$$

2. Le temps de trajet est respecté :

$$x_{ij} = 1 \;\Rightarrow\; t_j = t_i + \delta_{ij}(t_i)$$

Deux sites à moins de 2 milles peuvent partager la même demi-journée ($t_j = t_i$), mais jamais trois.

3. Une espèce compte seulement si on visite un de ses lieux :

$$z_e \le \sum_i a_{ie}\, y_i$$

4. Le voyage offre au moins ce qui est demandé :

$$\sum_e z_e \ge E \qquad \sum_{i \in S} y_i \ge D \qquad \sum_i m_i\, y_i \ge M \qquad y_i = 1 \;\; \forall i \in Z$$

5. Les sites interdits ou déconseillés au navire à cette date sont retirés avant le calcul, par une requête Cypher.

## Plusieurs objectifs à la fois

On minimise les milles, et les autres objectifs deviennent des minimums à respecter ($E$, $D$, $M$). C'est la méthode « ε-contrainte ». À milles égaux, on choisit le plan avec le plus d'espèces et de monuments, puis le moins de vent fort. En changeant les minimums, on obtient les scénarios : on voit ce que coûte chaque demande de plus.

## Les résultats

| Scénario | Milles | Carburant (t) | Espèces | Débarquements | Monuments | Escales perdues (vent) |
|---|---|---|---|---|---|---|
| Vrai voyage du Plancius | 1 489,6 | 43,3 | 14 | 8 | 1 | 0,23 |
| Mêmes lieux, meilleur ordre | 1 454,0 | 42,2 | 14 | 8 | 1 | 0,23 |
| **Même service, sites au choix** | **1 420,8** | **41,3** | **16** | **8** | **2** | **0,13** |
| Un débarquement de plus | 1 426,3 | 41,4 | 16 | 9 | 2 | 0,12 |
| Avec l'île du volcan (Deception) | 1 438,8 | 41,8 | 15 | 8 | 2 | 0,32 |
| Après la mi-janvier, toutes les espèces | 1 445,7 | 42,0 | 18 | 8 | 1 | 0,31 |

Tous les optimums sont prouvés. Chaque plan garde les cinq sorties en zodiac du vrai voyage.

![Carte des deux voyages](../resultats/carte_voyages.png)

## Quand un site ferme

En plein voyage, la glace, le vent ou un autre navire ferme un site. Où débarquer pendant les demi-journées qui restent ? C'est le même problème, en plus petit : les escales déjà faites ne bougent plus, et les sites fermés sont retirés.

**Combien de temps un site reste fermé.** La cause le dit :

| Cause | Le site est fermé |
|---|---|
| Glace | jusqu'à la fin du voyage |
| Vent fort | toute la journée prévue |
| Autre navire | pendant la demi-journée prévue (règle « un navire à la fois ») |

**Ce que la suite doit offrir.** Le visiteur compare deux réponses :

- « Tout garder » : autant d'escales, d'espèces et de monuments que le plan prévu ;
- « Au plus court » : seulement autant que le vrai voyage.

Les sorties en zodiac encore possibles restent obligatoires. Si une promesse est impossible à tenir, le solveur ne s'arrête pas : il perd le moins de choses possible (une escale, une espèce, un monument ou une sortie comptent pareil), puis fait le moins de milles.

### Les formules dans la page

Pour HiGHS, le solveur de la page, on écrit seulement des équations et des inégalités linéaires. « Si le navire va de $i$ à $j$, alors… » (contrainte 2 plus haut) n'en est pas une. On met donc le temps dans le graphe : un nœud $(i, k)$ veut dire « être au lieu $i$ à la demi-journée $k$ ». C'est un **graphe espace-temps**.

- Un arc va de $(i, k)$ à $(j, k + \delta_{ij}(k))$. Son coût est $d_{ij}$. Un arc impossible, ou vers un site fermé, n'existe pas.
- Deux sites à moins de 2 milles ont aussi un arc dans la même demi-journée, de $(i, k)$ à $(j, k)$. On n'en prend jamais deux de suite : deux sites au plus par demi-journée.
- $x_a = 1$ si l'arc $a$ est choisi. $v_i$ compte les visites du lieu $i$ : la somme des arcs qui arrivent en $i$.
- $s_c \ge 0$ : ce qui manque à la promesse $c$. $P$ = 2 000 milles, plus cher que n'importe quel détour.

$$\min \sum_a d_a\, x_a + P \sum_c s_c$$

1. Un seul chemin, de l'escale en cours jusqu'à Ushuaia : à chaque nœud, autant d'arcs qui arrivent que d'arcs qui repartent.
2. Jamais deux fois le même lieu : $v_i \le 1$.
3. Une espèce compte si on visite un de ses lieux : $z_e \le \sum_i a_{ie}\, v_i$.
4. Les promesses : $\sum_i v_i + s_1 \ge N$, $\sum_e z_e + s_2 \ge E$, $\sum_i m_i v_i + s_3 \ge M$, et $v_i + s_i \ge 1$ pour chaque sortie en zodiac encore possible.

$N$, $E$ et $M$ sont ce qui reste à offrir : le total promis, moins ce qui est déjà fait.

Entre deux suites aussi courtes, la règle est celle de `noyau.py` : le plus d'espèces et de monuments, le moins de vent fort, puis les escales au plus tôt. Pour les trouver, on interdit la suite trouvée et on recommence, tant que la réponse est aussi courte.

### Un exemple

Le 3 janvier au soir, le navire est à Leith Cove et la glace ferme Pléneau Island (`python modele/suite.py choix 8 pleneau`).

| Suite | Milles | Espèces | Escales |
|---|---|---|---|
| Prévue | 1 420,8 | 16 | 13 |
| Tout garder | 1 497,4 (+ 76,6) | 16 | 13 |
| Au plus court | 1 426,8 (+ 6,0) | 15, sans l'éléphant de mer | 13 |

Après Pléneau, l'éléphant de mer ne se voit plus que dans les Shetland, loin au nord. Garder cette seule espèce coûte 70,6 milles.

Le meilleur remplaçant direct, trouvé par la requête Cypher, est Yalour Islands : + 7,6 milles. Le solveur fait mieux (+ 6,0), car il change aussi l'ordre des autres escales.

### Le chenal Lemaire

Quand la glace ferme ce chenal, les distances changent. On a donc refait le calcul de Dijkstra avec ses cases fermées : 133 distances sur 861 augmentent, car le navire contourne l'île Booth par l'ouest. L'écart est de 1,7 mille au plus, sauf pour une sortie dans le chenal lui-même (6,3 milles au plus).

## Sur cinq vrais voyages

Les réglages du modèle viennent d'un seul voyage, PLA25-26. Tiennent-ils pour d'autres ? On les applique sans les changer à quatre voyages de plus de la même saison, faits par trois navires (`python modele/cinq_voyages.py`).

| Voyage | Navire | Demi-journées | Vrai voyage | Meilleur ordre | Sites au choix | Écart | Espèces | Journal de bord |
|---|---|---|---|---|---|---|---|---|
| PLA25-26 | Plancius | 13 | 1 489,6 | 1 454,0 | **1 420,8** | − 68,8 (4,6 %) | 14 → 16 | 1 656 (+ 11,2 %) |
| OTL26-26 | Ortelius | 14 | 1 557,3 | 1 509,4 | **1 489,8** | − 67,5 (4,3 %) | 14 → 15 | 1 723 (+ 10,6 %) |
| HDS26-26 | Hondius | 10 | 1 535,8 | 1 490,9 | **1 461,0** | − 74,8 (4,9 %) | 11 → 14 | non donné |
| PLA26-26 | Plancius | 10 | 1 483,9 | 1 468,8 | **1 468,8** | − 15,1 (1,0 %) | 13 → 13 | 1 591 (+ 7,2 %) |
| HDS27-26 | Hondius | 9 | 1 514,0 | 1 482,5 | **1 461,0** | − 53,0 (3,5 %) | 15 → 15 | non donné |
| Total | | | 7 580,6 | 7 405,6 | **7 301,4** | − 279,2 (3,7 %) | | |

Les distances sont en milles, d'Ushuaia à Ushuaia. Tous les optimums sont prouvés.

### Ce que veut dire « même service »

Chaque plan offre au moins autant que le vrai voyage :

- **débarquements, espèces et monuments**, comme pour le premier voyage ;
- **demi-journées occupées.** Sans cette règle, le modèle serre deux débarquements dans la même demi-journée et en laisse une ou deux vides. Il gagne 96 milles de plus sur les quatre voyages ajoutés, mais les passagers y perdent ;
- **un débarquement sur le continent**, si le vrai voyage en a fait un. C'est la comparaison qui a montré ce manque. Les cinq vrais voyages en font au moins un, et trois plans du modèle l'oubliaient. Trois sites l'annoncent dans leur fiche officielle (« Continental landing ») : Neko Harbour, Orne Harbour et Portal Point. Les autres sont sur des îles. Cette règle coûte 2,2 milles en tout ;
- **les mêmes sorties en zodiac**, la même arrivée et le même retour.

Le plan publié de PLA25-26 respectait déjà les deux nouvelles règles : ses résultats ne changent pas.

### Trois choix pour comparer honnêtement

- **Un trajet que le navire a vraiment fait reste permis.** 46 trajets réels sur 50 respectent la règle de temps du modèle. Les quatre autres étaient plus longs : Telefon Bay – Edinburgh Hill, Goudier – Half Moon, Fournier Bay – Neko, Wilhelmina Bay – Punta Sucia. Sans ce choix, trois vrais voyages seraient « impossibles » pour le modèle.
- **Les lieux du vrai voyage restent au choix**, même sans fiche officielle (Elephant Point, Palaver Point). « Sites au choix » ne peut donc jamais être pire que « meilleur ordre ».
- **Les sites permis sont lus jour par jour.** Hannah Point est déconseillé jusqu'au 15 janvier : il s'ouvre le dernier jour de PLA26-26, et pendant tout HDS27-26.

Une sortie en zodiac devant un site officiel (Goudier, Danco, Pléneau) compte pour ses espèces, mais pas comme un débarquement, ni pour son monument.

### Ce qu'on remarque

- **L'ordre des escales donne plus de la moitié du gain** : 175,0 milles sur 279,2, sans changer un seul lieu.
- **Le modèle refait souvent le même échange.** Il débarque à Port Charcot dans quatre plans sur cinq, alors qu'aucun groupe principal n'y est allé. Il abandonne toujours Neko Harbour, choisi par quatre vrais voyages. Port Charcot a 11 espèces régulières et un monument. Neko Harbour en a 4, au fond d'une baie. Pour le continent, le modèle préfère Orne Harbour ou Portal Point.
- **Pourquoi les vrais navires vont-ils à Neko ?** Sa fiche cite d'abord ses glaciers. Le modèle ne compte pas la beauté d'un lieu.
- **La marge de 10 % reste réaliste.** Réglée sur le premier voyage, elle vaut 9,7 % en moyenne sur les trois journaux qui donnent la distance.
- **PLA26-26 était déjà presque parfait** : 1 % de gain seulement.

### Le solveur

Le premier modèle (contraintes logiques, CP-SAT) prouve vite l'optimum de PLA25-26, mais, sur la machine de test, il ne trouve aucun plan pour l'Ortelius en cinq minutes. Ces voyages sont donc écrits avec le graphe espace-temps décrit plus haut (`modele/espace_temps.py`), et résolus par HiGHS, livré avec OR-Tools. Le départage est le même : à milles égaux, le plus d'espèces et de monuments, le moins de vent fort, puis au plus tôt.

## Compromis et refus

`python modele/compromis.py` répond à deux questions, pour chacun des cinq voyages. Les promesses du « même service » restent les mêmes, sauf le nombre d'espèces.

### Une espèce de plus : combien de milles ?

On remplace la promesse « au moins autant d'espèces » par $\sum_e z_e \ge E$, et on augmente $E$ de 1 à chaque fois. C'est la méthode ε-contrainte. On garde un plan seulement si aucun autre ne montre autant d'espèces avec moins de milles : ces plans forment le **front de Pareto**.

| Voyage | 13 espèces | 14 | 15 | 16 | 17 | 18 |
|---|---|---|---|---|---|---|
| PLA25-26 | | | | 1 420,8 | | |
| OTL26-26 | | | 1 489,8 | 1 500,5 (+ 10,7) | | |
| HDS26-26 | | 1 461,0 | 1 464,1 (+ 3,1) | 1 468,9 (+ 4,8) | | |
| PLA26-26 | 1 468,8 | 1 474,5 (+ 5,7) | 1 478,3 (+ 3,8) | 1 510,4 (+ 32,1) | | |
| HDS27-26 | | | 1 461,0 | 1 467,7 (+ 6,7) | 1 470,9 (+ 3,2) | 1 474,5 (+ 3,6) |

Entre parenthèses : les milles de plus que le plan d'avant. Le premier plan de chaque ligne est le plan « même service ». Le dernier montre le plus d'espèces possible.

### Pourquoi pas ce site ?

Le graphe dit d'abord si une règle ferme le site pendant tout le voyage. Sinon, on impose le site ($v_i = 1$) et on cherche le voyage le plus court. La différence avec le plan « même service » est le coût du site. Elle est rangée dans le graphe : `(:Scenario)-[:REJECTS {surcout}]->(:Port)`.

Ces coûts ne s'additionnent pas : chaque site est imposé seul, et tout le reste du voyage est refait autour de lui.

### Deux méthodes, la même réponse

**Avec un solveur.** HiGHS et le graphe espace-temps donnent le plan de chaque compromis.

**Sans solveur, par programmation dynamique** (`explorer`, dans `modele/compromis.py`). On construit tous les voyages, demi-journée par demi-journée. Un état dit où est le navire ($j$), à quelle demi-journée ($k$) et quels lieux il a déjà vus ($V$). Deux débuts de voyage dans le même état ont le même avenir : on garde seulement le plus court.

$$C(k, j, V) = \min_{i \in V \setminus \{j\}} \; C(k', i, V \setminus \{j\}) + d_{ij} \qquad \text{avec } k = k' + \delta_{ij}(k')$$

L'état retient aussi les demi-journées occupées et le deuxième site d'une même demi-journée. À la fin, une seule lecture donne le meilleur voyage pour chaque nombre d'espèces, et le meilleur voyage qui passe par chaque site. Un solveur devrait recommencer pour chaque question.

Pour aller vite, on abandonne un début de voyage quand il ne peut plus réussir :

- il n'a plus le temps de faire toutes les sorties en zodiac et de rentrer ;
- il a laissé trop de demi-journées vides ;
- même au mieux, il finit plus long que le vrai voyage. Cette dernière coupe est levée quand une réponse peut se trouver au-delà.

Il reste de 0,3 à 34 millions d'états par voyage, traités en 10 secondes au plus. Le programme s'arrête si les deux méthodes ne donnent pas les mêmes milles.

### Ce qu'on remarque

- **PLA25-26 n'a pas de compromis.** Son plan le plus court montre déjà les 16 espèces que les sites permis peuvent offrir.
- **Le coût d'une espèce n'est pas régulier** : 3 à 11 milles le plus souvent, mais 32,1 milles pour le manchot Adélie dans PLA26-26. Dans le graphe, il se reproduit sur trois sites seulement, tous dans la zone « Lemaire et Penola ». Il faut descendre jusqu'à Port Charcot.
- **Un site refusé est rarement loin.** Sur 83 refus chiffrés ou impossibles, 43 coûtent moins de 10 milles, dont 22 moins de 5.
- **Neko Harbour**, absent de tous les plans « sites au choix », coûterait de 1,6 à 10,4 milles de plus. On peut donc le garder pour ses glaciers, presque sans allonger la route.
- **Trois refus sont impossibles à lever** sans perdre une promesse : D'Hainaut Island (OTL26-26 et PLA26-26), et Hannah Point (PLA26-26), que la règle de saison ouvre seulement le dernier jour. Sans cette règle, Hannah Point coûterait 10,9 milles.

## À vous de jouer

Dans cet onglet, le visiteur compose son voyage, une escale par demi-journée. Pour chaque trajet, la requête `VERIFIER` demande au graphe la règle qui bloque l'arrivée et le temps de mer. La page applique ensuite les mêmes règles que `noyau.controler` : temps de trajet, sites voisins, arrivée et retour. Un voyage possible est comparé au vrai voyage et au plan « sites au choix ».

## La flotte

Un site n'accueille qu'un navire à la fois. C'est écrit dans les fiches des sites et dans la Mesure 15 (2009) du Traité sur l'Antarctique, adoptée mais pas encore en vigueur, et déjà appliquée par l'IAATO. Quand plusieurs navires veulent les mêmes sites, qui fait le détour ? La question intéresse d'abord l'IAATO, l'association qui gère les réservations. Aujourd'hui, elle attribue les créneaux « premier arrivé, premier servi » ([règles de l'IAATO](https://iaato.org/members_handbook/member-obligations/pre-season)). `python modele/flotte.py` y répond en deux minutes environ.

### Nos cinq plans se gênent-ils ?

Les cinq vrais voyages ne se gênent jamais. Nos plans « sites au choix », calculés séparément, se gênent une fois : le 5 janvier au matin, le Plancius et l'Ortelius sont tous les deux à Pléneau Island (requête Q11). Si l'Ortelius évite tous les créneaux du Plancius, il fait 0,2 mille de plus. Si c'est le Plancius qui laisse la place, 1,8 mille de plus. C'est une limite des plans calculés un par un, facile à corriger ici.

### Plusieurs navires le même jour

Ce cas est imaginé : des navires identiques partent le même jour, avec les dates et les promesses d'un vrai voyage du Hondius, HDS26-26. On compare deux façons de partager les sites :

- **chacun son tour** : le premier réserve son meilleur voyage, le deuxième choisit parmi les créneaux qui restent, et ainsi de suite ;
- **plan commun** : on choisit tous les voyages ensemble.

Un **créneau** est un site pendant une demi-journée. Un voyage réserve un créneau pour chaque site officiel et pour chaque lieu de débarquement. Les simples lieux de sortie en zodiac (Lemaire, Paradise Harbour, Spert Island, Edinburgh Hill) se partagent. La limite de deux ou trois navires par jour est respectée d'office, car il y a deux demi-journées par jour. Hannah Point, limité à un navire par jour, est fermé à ces dates.

### Les formules

D'abord, le programme écrit la liste $P$ de tous les voyages possibles d'un navire : ils sont 64 144. Le voyage $p$ fait $c_p$ milles et réserve les créneaux $R_p$. La décision est $w_p = 1$ si un navire fait le voyage $p$. Pour $N$ navires :

$$\min \sum_{p \in P} c_p w_p$$

1. Un voyage par navire : $\sum_p w_p = N$.
2. Un navire à la fois : pour chaque créneau $r$, la somme des $w_p$ des voyages qui réservent $r$ est au plus 1.

Ce problème s'appelle « set packing » : choisir des ensembles qui n'ont rien en commun.

Pour le plan commun **le plus juste**, on cherche en deux temps. D'abord, la plus petite longueur $C$ que personne ne dépasse : on garde seulement les voyages avec $c_p \le C$, et on baisse $C$ tant que $N$ voyages compatibles existent (dichotomie). Ensuite, sans dépasser $C$, le plus petit total.

Pourquoi une liste ? Un seul grand modèle, avec un graphe espace-temps par navire, ne prouvait rien à partir de quatre navires en quatre minutes : les navires sont identiques, et le solveur perd son temps à les échanger. Avec la liste, un voyage n'a pas de numéro de navire. Tout est prouvé. Deux choses raccourcissent encore le calcul : on retire les voyages qui réservent plus qu'un autre sans être plus courts (il en reste 19 632), et ceux qui sont trop longs pour battre la meilleure flotte connue.

### Les résultats

Milles de chaque navire. Seul, un navire fait 1 461,0 milles. Le « plus grand détour » est l'écart entre le navire le plus mal servi et ces 1 461,0 milles.

| Navires | Façon de partager | Milles de chaque navire | Total | Plus grand détour |
|---|---|---|---|---|
| 2 | chacun son tour | 1 461,0 ; 1 475,7 | 2 936,7 | + 14,7 |
| 2 | plan commun, le plus petit total | 1 464,1 ; 1 472,6 | 2 936,7 | + 11,6 |
| 2 | plan commun, le plus juste | 1 467,4 ; 1 469,7 | 2 937,1 | + 8,7 |
| 3 | chacun son tour | 1 461,0 ; 1 475,7 ; 1 483,6 | 4 420,3 | + 22,6 |
| 3 | plan commun, le plus petit total | 1 464,1 ; 1 477,9 ; 1 478,3 | 4 420,3 | + 17,3 |
| 3 | plan commun, le plus juste | 1 475,5 ; 1 475,8 ; 1 475,9 | 4 427,2 | + 14,9 |
| 4 | chacun son tour | 1 461,0 ; 1 475,7 ; 1 483,6 ; 1 509,4 | 5 929,7 | + 48,4 |
| 4 | plan commun, le plus petit total | 1 468,9 ; 1 475,9 ; 1 481,0 ; 1 502,9 | 5 928,7 | + 41,9 |
| 4 | plan commun, le plus juste | 1 472,2 ; 1 486,3 ; 1 487,0 ; 1 487,7 | 5 933,2 | + 26,7 |
| **5** | **chacun son tour** | **le cinquième navire n'a aucun plan** | | |
| 5 | plan commun, le plus petit total | 1 468,9 ; 1 489,5 ; 1 495,3 ; 1 496,2 ; 1 502,9 | 7 452,8 | + 41,9 |
| **5** | **plan commun, le plus juste** | 1 468,9 ; 1 489,5 ; 1 495,8 ; 1 496,2 ; 1 502,7 | 7 453,1 | + 41,7 |
| 6 | plan commun | impossible | | |

Tous les plans communs sont des optimums prouvés, et l'impossibilité à six navires aussi. À total égal, on garde la flotte la plus juste.

### Ce qu'on remarque

- **« Premier arrivé, premier servi » ne gaspille presque rien.** Jusqu'à trois navires, son total est déjà le plus petit possible. À quatre, il fait 1,0 mille de trop sur 5 929,7.
- **Mais l'ordre d'arrivée décide qui paie.** À quatre navires, le premier ne perd rien et le dernier fait 48,4 milles de plus. Le plan le plus juste ramène ce plus grand détour à 26,7 milles, pour 3,5 milles de plus au total.
- **Un plan commun fait passer un navire de plus.** Chacun son tour, le cinquième navire ne trouve plus aucun plan qui tient ses promesses. Ensemble, les cinq y arrivent.
- **Six navires, c'est impossible, et on peut le voir sans solveur.** Le dernier jour, chaque navire doit être dans les Shetland du Sud, faire sa sortie à Edinburgh Hill et rentrer à temps. Il n'y a que cinq façons de finir : Telefon Bay, Half Moon Island ou Yankee Harbour le matin, Barrientos Island le matin ou l'après-midi.

Ces nombres dépendent des dates et des promesses choisies. Avec d'autres voyages, la place peut manquer plus tôt, ou plus tard.

## Les hypothèses

| Hypothèse | Valeur | D'où elle vient |
|---|---|---|
| Vitesse dans la zone | 10 nœuds | Règle de l'IAATO, lue dans le graphe |
| Escales | 9 h - 12 h et 15 h - 18 h | Hypothèse |
| Marge sur les trajets | 10 % | 1 656 milles au journal, 1 506 par le plus court chemin |
| Sites voisins | 2 milles au plus | Le vrai voyage a fait Goudier et Jougla le même matin (0,9 mille) |
| Arrivée et retour | Comme le vrai voyage | Première escale le 31 décembre au matin, dernière le 6 janvier au matin |
| Vent fort | Plus de 25 nœuds | Un peu plus prudent que les 30 nœuds cités par une cheffe d'expédition ([Swoop](https://www.swoop-antarctica.com/blog/?p=6847)) |
| Puissance du Plancius | 2 714 kW à 12 nœuds | 3 moteurs de 1 230 ch ([Oceanwide](https://oceanwide-expeditions.com/our-fleet/m-v-plancius)) ; la puissance suit le cube de la vitesse |
| Consommation | 185 g par kWh | [OMI, 4e étude sur les gaz à effet de serre](https://ghgsmart.imo.org/wp-content/uploads/2023/05/Fourth-IMO-GHG-Study-2020-Full-report-and-annexes_compressed.pdf), tableau 19 : 175 à 200 selon l'âge du moteur |
| CO2 | 3,206 kg par kg de gazole | [OMI, résolution MEPC.364(79)](https://wwwcdn.imo.org/localresources/en/OurWork/Environment/Documents/annex/RESOLUTION%20MEPC.364(79).pdf) |

Cela donne environ 29 kg de carburant par mille à 10 nœuds. C'est une estimation ; l'économie en pourcentage n'en dépend pas, car la durée du voyage est la même.

## Les limites

- Le modèle connaît tout à l'avance. Il ne voit ni la glace, ni la météo du jour. L'écart avec le vrai voyage est donc un gain possible, pas une erreur du capitaine.
- Il suppose que chaque site est libre. En vrai, les navires de l'IAATO réservent leurs créneaux : le meilleur plan n'était peut-être plus disponible. La partie « La flotte » montre ce que cela change.
- La durée d'une escale est la même pour tous les navires. Le Hondius a 170 passagers : il débarque en deux groupes, ce qui prend plus de temps.
- Le vent fort est mesuré du 28 décembre au 12 janvier. Pour les voyages plus tardifs, c'est une approximation.
- Le vrai voyage proposait aussi du camping, du kayak et de l'alpinisme, qui demandent des lieux précis.
- Les espèces viennent des fiches officielles, pas de ce que les passagers ont vu.
- Quand un site ferme, le solveur suppose que rien d'autre ne fermera ensuite. S'il se trompe, on recalcule.
- La carte des distances ne connaît ni la profondeur ni la glace. Si le chenal Lemaire est fermé, le vrai détour peut être plus long.
- Les deux voyages sont mesurés de la même façon, par le plus court chemin entre leurs escales. Le navire réel fait environ 10 % de plus.

## Les vérifications

- `noyau.controler` refait les calculs de chaque plan sans le solveur : temps, doublons, sites voisins, retour à Ushuaia.
- Le vrai voyage PLA25-26 respecte toutes les contraintes du modèle : la comparaison est donc possible. Pour les quatre autres, voir « Trois choix pour comparer honnêtement ».
- Le résultat est solide : avec 50 % de marge au lieu de 10 %, ou à 8 nœuds au lieu de 10, le meilleur plan reste le même.
- Site fermé : sur 100 cas tirés au hasard, HiGHS (graphe espace-temps) et OR-Tools (contraintes logiques) donnent la même suite. Quand il reste quatre demi-journées ou moins (51 cas), toutes les suites possibles ont aussi été essayées une par une, sans solveur : même résultat. Pour refaire ce contrôle : `python modele/suite.py --controle 100`, puis `npm run controle` dans `web/`.
- Cinq vrais voyages, `python modele/cinq_voyages.py --controle` (environ 10 min sur une machine lente) :
  - PLA25-26 refait avec le graphe espace-temps et HiGHS : mêmes milles que CP-SAT, pour les deux calculs ;
  - « mêmes lieux, meilleur ordre » refait sans solveur, par programmation dynamique : mêmes milles pour les cinq voyages ;
  - Palaver Point compté comme une sortie en zodiac, car le journal n'est pas clair : les résultats ne changent pas.
  - « sites au choix » sans la règle du continent, puis sans celle des demi-journées : ce que coûte chacune.
- « Sites au choix » a aussi été résolu avec un troisième solveur, SCIP : mêmes milles pour les quatre voyages ajoutés.
- Compromis et refus : `python modele/compromis.py` compare lui-même HiGHS et la programmation dynamique, qui retrouve aussi le plan « sites au choix » des cinq voyages. Pour HDS26-26, PLA26-26 et HDS27-26, les 52 refus ont en plus été recalculés un par un avec HiGHS : mêmes milles.
- La flotte : `python modele/flotte.py` vérifie chaque voyage avec `noyau.controler`, puis demande au graphe si un créneau sert deux fois. Il refait aussi « chacun son tour » par programmation dynamique, sans la liste : mêmes milles, et aucun plan pour le cinquième navire. À milles égaux, le premier, le deuxième, le troisième et le quatrième navire n'ont chacun qu'un seul meilleur voyage : le résultat ne dépend donc pas d'un choix au hasard.
- Autres contrôles de la flotte : le grand modèle espace-temps donne les mêmes totaux pour deux et trois navires. Un autre solveur, CP-SAT, retrouve l'optimum pour quatre navires et l'impossibilité pour six. Pour cinq, il trouve le même total, sans le prouver en 400 secondes.
- « À vous de jouer » : 3 000 voyages tirés au hasard ont été jugés par la page, puis par `noyau.controler`. Même verdict à chaque fois. Parmi les 886 voyages possibles et complets, aucun n'est plus court que le modèle.

## Référence

Vansteenwegen, P., Souffriau, W. et Van Oudheusden, D. (2011). The orienteering problem: A survey. *European Journal of Operational Research*, 209(1), 1-10. https://doi.org/10.1016/j.ejor.2010.03.045
