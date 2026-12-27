# Cap Antarctique

Planifier une croisière d'expédition en Antarctique : voir le plus d'espèces possible, avec le moins de carburant possible, sans enfreindre une seule règle.

Projet de recherche opérationnelle, 2e année, ESSAI (2026-2027).

## Le résultat

![Vrai voyage et plan du modèle](resultats/carte_voyages.png)

Avec autant d'escales que le vrai voyage du Plancius, le modèle fait 69 milles de moins (4,6 %) et passe de 14 à 16 espèces. Sur cinq vrais voyages de la même saison, faits par trois navires, il fait 1 à 5 % de milles de moins, à service égal et sans changer ses réglages. Voir une espèce de plus coûte le plus souvent 3 à 11 milles. Si plusieurs navires partent le même jour, un plan commun en fait passer cinq, contre quatre quand chacun réserve à son tour. Les hypothèses et les limites sont dans [modele/MODELE.md](modele/MODELE.md).

## Le graphe

```mermaid
graph LR
  Ship -->|SAILS| Route
  Route -->|HAS_LEG| Leg
  Leg -->|DEPARTS_FROM / ARRIVES_AT| Port["Port (dont LandingSite)"]
  Leg -->|CROSSES| WeatherZone
  Port -->|IN_ZONE| WeatherZone
  Regulation -->|APPLIES_TO| Port
  Regulation -->|APPLIES_TO| WeatherZone
  Ship -->|SUBJECT_TO| Regulation
  Leg -->|SUBJECT_TO| Regulation
  Species -->|LIVES_AT| Port
  HistoricSite -->|LOCATED_AT| Port
  Port -->|SEA_ROUTE| Port
  Ship -->|HAS_SCENARIO| Scenario
  Route -->|HAS_SCENARIO| Scenario
  Scenario -->|VISITS| Port
  Scenario -->|REJECTS| Port
  Scenario -->|YIELDS_TO| Scenario
  Scenario -->|SHOWS| Species
```

## Lancer le projet

Il faut une base Neo4j Aura et son fichier d'identifiants, copié ici sous le nom `.env` (modèle : `.env.example`).

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python graphe/charger.py       # charge les données, puis les contrôle
python modele/exemple.py       # l'exemple à trois sites
python modele/planifier.py     # cherche les meilleurs voyages, écrit les scénarios
python modele/cinq_voyages.py  # compare le modèle à cinq vrais voyages (après planifier.py)
python modele/compromis.py     # ce que coûte une espèce, ou un site, de plus (environ 3 min)
python modele/flotte.py        # plusieurs navires le même jour, un seul par site à la fois (environ 2 min)
python graphe/interroger.py    # lance les requêtes Q1 à Q12
python modele/suite.py choix 8 pleneau    # un site ferme en plein voyage : quelle suite ?
```

Les résultats de `compromis.py` et de `flotte.py` sont déjà dans `resultats/`. Pour les ranger dans Neo4j sans rien recalculer : `python modele/compromis.py --ranger`, puis `python modele/flotte.py --ranger`.

## Lancer le site

Il faut Node 20.9 ou plus.

```bash
cd web
cp ../.env .env.local    # les identifiants Neo4j, lus seulement par le serveur
npm install
npm run dev              # puis ouvrir http://localhost:3000
```

Le site lit Neo4j à chaque visite. Si la base ne répond pas, il affiche `web/data/secours.json`. Pour refaire cette copie, site lancé et base en marche : `npm run secours`.

Dans l'onglet « À vous de jouer », le visiteur compose son voyage. Neo4j vérifie chaque escale, puis la page compare au vrai voyage et au modèle.

L'onglet « Fermer un site » recalcule la suite d'un voyage dans le navigateur, avec le solveur HiGHS. Pour vérifier qu'il répond comme OR-Tools : `npm run controle` (Node 22.18 ou plus).

Sur Vercel : importer ce dépôt, choisir `web` comme « Root Directory », ajouter les quatre variables de `.env.example`, puis `CRON_SECRET` (partie suivante).

## Une écriture par jour dans Neo4j

Une base Neo4j Aura gratuite se met en pause après trois jours sans écriture, et les lectures du site ne comptent pas. Chaque jour, vers 18 h à Tunis, Vercel appelle donc `/api/ecriture`. Cette adresse écrit la date et l'heure sur le nœud du Plancius (`derniere_ecriture`). Le graphe garde le même nombre de nœuds et de relations.

- **Réglage :** `web/vercel.json`.
- **Protection :** l'adresse n'écrit que si la demande porte `CRON_SECRET`, un mot de passe tiré au hasard et gardé dans les variables du projet Vercel. Sans lui, elle répond 401 et n'écrit rien.
- **Contrôle :** dans Vercel, « Observability », puis « Schedules ». La date se lit aussi au début de `/api/donnees` (`ecritLe`) et dans Neo4j :

```cypher
MATCH (n:Ship {id: 'plancius'}) RETURN n.derniere_ecriture
```

## Les dossiers

| Dossier | Rôle |
|---|---|
| `donnees/` | Les données et leurs [sources](donnees/SOURCES.md) |
| `graphe/charger.py` | Remplit Neo4j et contrôle le résultat |
| `graphe/requetes.cypher` | Douze requêtes : sites compatibles, règles sur la route, zones sensibles, entrées du modèle, site de remplacement, espèces rares, scénarios, cinq vrais voyages, une espèce de plus, sites refusés, plans qui se gênent, plusieurs navires |
| `graphe/captures.cypher` | Quatre vues du graphe |
| `graphe/CAPTURES.md` | Deux captures, et ce qu'on y remarque |
| `modele/` | Le modèle, l'exemple à trois sites et leurs [explications](modele/MODELE.md) |
| `web/` | Le site : carte, voyages, cinq vrais voyages, compromis et refus, fiche des navires, site fermé, voyage à composer soi-même, plusieurs navires (Next.js) |
| `resultats/` | Les scénarios (copie de secours), la carte et les cas du contrôle |

## Aide de l'IA

Ce projet est réalisé avec l'aide de Claude (Anthropic). La part de l'IA est déclarée dans le rendu.
