# Sources des données

Toutes les données viennent de sources publiques, lues entre le 24 et le 27 décembre 2026. Une case vide veut dire « inconnu », jamais zéro.

| Fichier | Contenu | Source |
|---|---|---|
| `sites.csv` | 24 sites à fiche officielle, 17 autres lieux des vrais voyages, 1 port ; `continent` : 1 si la fiche annonce un débarquement sur le continent | [Fiches des sites, Secrétariat du Traité sur l'Antarctique](https://www.ats.aq/devAS/Ats/VisitorSiteGuidelines?lang=e) ; [SCAR Composite Gazetteer](https://data.aad.gov.au/aadc/gaz/scar/) ; World Port Index (NGA) pour Ushuaia |
| `regles.csv`, `s_applique_a.csv` | 19 règles locales, 6 règles internationales | Mêmes fiches (PDF) ; [Mesure 15 (2009)](https://www.ats.aq/devAS/Meetings/Measure/432) ; [IAATO, zones à 10 nœuds](https://iaato.org/node/74734) ; [MARPOL, règle 43](https://wwwcdn.imo.org/localresources/en/KnowledgeCentre/IndexofIMOResolutions/MEPCDocuments/MEPC.189%2860%29.pdf) |
| `distances.csv` | 861 distances en mer entre les 42 lieux ; `milles_sans_lemaire` : la distance quand le chenal Lemaire est fermé, si elle change (133 fois) | Calcul du projet sur le trait de côte du [SCAR Antarctic Digital Database](https://www.add.scar.org) (couche `antarctic_coastline_polygon_high`, British Antarctic Survey) |
| `web/public/carte.json` | Le fond de carte du site et les 861 routes en mer | Péninsule, là où passent les voyages : SCAR Antarctic Digital Database. Autour, jusqu'à 14 000 km : [Natural Earth](https://www.naturalearthdata.com), domaine public : 1:10 000 000 pour la Patagonie, 1:50 000 000 ailleurs. Ce fond lointain sert au dessin, jamais au calcul des distances |
| `vent_sites.csv` | Vent par lieu, 11 saisons | [NASA POWER](https://power.larc.nasa.gov/), vent maximal du jour à 10 m |
| `especes.csv`, `vit_a.csv` | 21 espèces et leur présence sur chaque site | Rubrique « Flora and fauna » des fiches |
| `monuments.csv` | 7 monuments historiques (numéros HSM) | Mêmes fiches |
| `navires.csv` | 4 navires | Oceanwide Expeditions : [Plancius](https://oceanwide-expeditions.com/our-fleet/m-v-plancius), [Ortelius](https://oceanwide-expeditions.com/our-fleet/m-v-ortelius), [Hondius](https://oceanwide-expeditions.com/our-fleet/m-v-hondius) ; HX : [Fridtjof Nansen](https://travelhx.com/en/ships/fridtjof-nansen) |
| `routes.csv`, `etapes.csv`, `traverse.csv` | Cinq vrais voyages : 64 étapes, trois navires | Journaux de bord d'Oceanwide Expeditions : [PLA25-26](https://oceanwide-expeditions.com/trip-log/pla25-26-trip-log-antarctica-basecamp), [OTL26-26](https://oceanwide-expeditions.com/trip-log/otl26-26-trip-log-antarctica-basecamp-free-camping-kayaking-snowshoe-hiking-mountaineering-photo-workshop), [HDS26-26](https://oceanwide-expeditions.com/trip-log/hds26-26-trip-log-antarctica-discovery-and-learning-voyage), [PLA26-26](https://oceanwide-expeditions.com/trip-log/pla26-26-trip-log-antarctica-discovery-and-learning-voyage), [HDS27-26](https://oceanwide-expeditions.com/trip-log/hds27-26-trip-log-antarctica-discovery-and-learning-voyage) |
| `vents.csv`, `zones.csv` | 46 relevés de vent à bord, et vent moyen par zone | Les cinq mêmes journaux de bord ; NASA POWER pour les colonnes de vent fort |

## Choix et hypothèses

- **Présence d'une espèce.** `reproduction` et `repos` (animaux posés à terre) comptent comme « réguliers ». `possible` (vu au large, présence occasionnelle ou supposée) ne compte pas dans le modèle.
- **Vent.** « Vent fort » veut dire : vent maximal du jour au-dessus de 25 nœuds (12,86 m/s). La part est calculée sur 176 jours, du 28 décembre au 12 janvier de 2015-2016 à 2025-2026. Une maille de la NASA couvre environ 50 km : elle ne voit pas les abris locaux. Les 46 relevés à bord servent de contrôle : 3,6 m/s en moyenne à bord, 3,3 m/s pour la NASA aux mêmes dates (corrélation 0,42, sur 26 jours dans la zone).
- **Zones.** Les six zones sont un découpage du projet, pas un découpage officiel.
- **Distances.** Plus court chemin en mer, par l'algorithme de Dijkstra sur une grille de 200 m, puis redressé en ligne droite quand la voie est libre. Le canal de Beagle est ajouté à part (75 milles). Pour le vrai voyage, avec son détour jusqu'à 65°13' S, le plus court chemin donne 1 506 milles ; le journal en compte 1 656, soit 10 % de plus (manœuvres, baleines, repérages).
- **Chenal Lemaire fermé.** Même calcul, avec 35 cases fermées dans la partie étroite du chenal (65°06' S, 63°59' O). Le navire passe alors à l'ouest de l'île Booth.
- **Mesure 15 (2009).** Le site du Traité la donne encore « Not yet effective » (pas en vigueur). Les opérateurs de l'IAATO appliquent déjà ces limites.
- **Limite de 10 nœuds.** Pour le détroit de Gerlache, la mesure de 2019 commence le 1er janvier ; un début au 1er novembre est testé depuis la saison 2023-24. Le projet prend le 1er novembre, le cas le plus prudent.
- **Vrais voyages.** Le graphe suit le groupe principal. Les petits groupes (alpinisme, kayak, camping, randonnée) ont parfois visité un autre site le même jour. Pendant PLA25-26, des alpinistes sont allés à Port Charcot le 2 janvier, et 14 passagers sur la pointe nord de l'île Rongé (Georges Point) le 31 décembre.
- **Débarquement ou zodiac.** L'activité vient du texte du journal, pas de son titre. Une visite de Goudier, Danco ou Pléneau Island sans mettre pied à terre est codée « zodiac ».
- **Distance des journaux.** Trois journaux sur cinq la donnent : 1 656, 1 723 et 1 591 milles. Entre les escales, le plus court chemin compte 1 489,6, 1 557,3 et 1 483,9 milles. L'écart est donc de 11,2 %, 10,6 % et 7,2 %. Pour PLA25-26, il descend à 10 % quand on ajoute le détour au sud, voir « Distances ».
- **Débarquement sur le continent.** Les fiches de Neko Harbour, Orne Harbour et Portal Point l'annoncent parmi leurs points forts (« Continental landing »). Les 21 autres sites sont sur des îles.

## Anomalies trouvées dans les sources

- La fiche de Goudier Island classe le phoque crabier parmi les espèces qui s'y reproduisent. C'est étonnant pour ce phoque de banquise. La valeur officielle est gardée.
- Orne Islands et Georges Point ont la même position dans leurs fiches (arrondie à la minute). Orne Islands prend la position du gazetteer britannique, un mille plus au nord.
- Quatre pages web du Traité (Neko Harbour, Half Moon Island, Damoy Point, Wordie House) n'affichaient pas toutes les règles de leur PDF au moment de la lecture. Le PDF sert de référence.
- Le journal du Plancius donne le même point GPS et le même vent les 4 et 6 janvier 2026. Le vent du 6 janvier est donc traité comme inconnu.
- Le journal OTL26-26 écrit « Elephant Island » dans un titre, mais le texte décrit Elephant Point, sur l'île Livingston. Il date aussi le 4 janvier du 7 janvier.
- Le même journal ne dit pas clairement si les passagers ont débarqué à Palaver Point. Le projet suppose que oui. En sortie en zodiac, les résultats du modèle ne changent pas.
