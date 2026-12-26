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
- Le vrai voyage proposait aussi du camping, du kayak et de l'alpinisme, qui demandent des lieux précis.
- Les espèces viennent des fiches officielles, pas de ce que les passagers ont vu.
- Les deux voyages sont mesurés de la même façon, par le plus court chemin entre leurs escales. Le navire réel fait environ 10 % de plus.

## Les vérifications

- `noyau.controler` refait les calculs de chaque plan sans le solveur : temps, doublons, sites voisins, retour à Ushuaia.
- Le vrai voyage respecte toutes les contraintes du modèle : la comparaison est donc possible.
- Le résultat est solide : avec 50 % de marge au lieu de 10 %, ou à 8 nœuds au lieu de 10, le meilleur plan reste le même.
- Une seconde formulation, avec un graphe espace-temps, donne le même résultat pour « mêmes lieux, meilleur ordre ».

## Référence

Vansteenwegen, P., Souffriau, W. et Van Oudheusden, D. (2011). The orienteering problem: A survey. *European Journal of Operational Research*, 209(1), 1-10. https://doi.org/10.1016/j.ejor.2010.03.045
