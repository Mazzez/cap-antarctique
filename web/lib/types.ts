export type Statut = "autorisé" | "déconseillé" | "interdit";
export type Activite = "débarquement" | "zodiac";

export interface Regle {
  nom: string;
  texte: string;
  type: string;
  valeur: number | null;
  debut: string | null;
  fin: string | null;
}

export interface Lieu {
  id: string;
  nom: string;
  type: "site" | "lieu" | "port";
  latitude: number;
  longitude: number;
  zone: string;
  monument: string | null;
  continent: boolean | null; // null : pas de fiche officielle
  ventFort: number | null;
  especes: { id: string; presence: "reproduction" | "repos" | "possible" }[];
  regles: Regle[];
}

export interface Escale {
  ordre: number;
  lieu: string;
  nom: string;
  date: string;
  moment: "matin" | "après-midi";
  activite: Activite;
  milles: number;
  groupes: number | null;
  accord: boolean;
  ventFort: number;
}

/** Un vrai voyage ou un plan du modèle : les escales et leurs indicateurs. */
export interface Plan {
  id: string;
  navire: string;
  nom: string;
  milles: number;
  heures: number;
  carburant: number | null; // null : la puissance du navire n'est pas publiée
  co2: number | null;
  nbEspeces: number;
  debarquements: number;
  sorties: number;
  monuments: number;
  libres: number;
  risqueVent: number;
  prouve: boolean | null;
  escales: Escale[];
  especes: string[];
  jour1?: string; // date de la première demi-journée, pour un voyage composé par le visiteur ; sinon, celle de la première escale
}

/** Un scénario du premier onglet : le Plancius, dont la consommation est connue. */
export interface Voyage extends Plan {
  carburant: number;
  co2: number;
}

/** Les deux calculs faits pour chaque vrai voyage. */
export type Calcul = "ordre" | "choix";
/** Un scénario de cette comparaison compte aussi les débarquements sur le continent. */
export type PlanCompare = Plan & { continent: number };

/** Un vrai voyage, ce que dit son journal de bord, et les deux plans du modèle. */
export interface VraiVoyage {
  id: string; // « PLA25-26 »
  nomNavire: string;
  debut: string; // départ d'Ushuaia
  fin: string;
  journal: number | null; // milles écrits dans le journal de bord
  source: string; // adresse du journal
  reel: PlanCompare;
  ordre: PlanCompare;
  choix: PlanCompare;
  compromis: PlanCompare[]; // le voyage le plus court pour chaque nombre d'espèces, du plus petit au plus grand
  refus: Refus[]; // les sites absents du plan « choix »
}

/** Façon de partager les sites entre plusieurs navires : réserver chacun son tour, ou faire un plan commun
 *  (le plus petit total, ou le plus petit détour pour le navire le plus mal servi). */
export type Partage = "tour" | "total" | "juste";
/** Le voyage d'un navire de la flotte. */
export type PlanFlotte = PlanCompare & { navires: number; partage: Partage; rang: number };

/** Deux plans du modèle au même site, au même moment, et ce que coûte à un navire de laisser la place. */
export interface Conflit {
  site: string;
  date: string;
  moment: "matin" | "après-midi";
  cede: string; // le navire qui laisse la place
  activite: Activite;
  surcout: number;
}

/** Plusieurs navires identiques, le même jour. */
export interface Flotte {
  route: string; // le vrai voyage que chacun veut faire
  voyagesPossibles: number; // pour un navire seul, avec toutes les promesses tenues
  naviresMax: number;
  plans: PlanFlotte[];
  conflits: Conflit[];
}

/** Pourquoi un site n'est pas dans le plan : une règle le bloque, ou l'imposer allonge le voyage. */
export interface Refus {
  id: string;
  nom: string;
  permis: boolean; // ouvert au navire au moins un jour du voyage
  regle: string | null; // la règle qui le ferme, tout le voyage ou quelques jours
  surcout: number | null; // milles de plus si on l'impose ; null pour un site permis : impossible à placer
}

/** Ce que le graphe répond pour une escale d'un voyage composé par le visiteur. */
export interface Verification {
  ordre: number;
  lieu: string;
  regle: string | null; // la règle qui bloque ce site, pour ce navire et ce jour-là
  milles: number; // depuis l'escale précédente
  heures: number; // de mer, avec la marge du modèle
  dejaFait: boolean; // le vrai navire a fait ce trajet
}

export interface Navire {
  id: string;
  nom: string;
  passagers: number;
  longueur: number | null;
  largeur: number | null;
  tirant: number | null;
  vitesse: number;
  classeGlace: string | null;
  puissance: number | null;
  alertes: string[];
}

export interface Zone {
  id: string;
  nom: string;
  sites: number;
  stricts: number;
  vitesseMax: number | null;
  ventFort: number;
}

export interface Espece {
  id: string;
  nom: string;
  groupe: string;
}

/** Une route en mer entre deux lieux. sansLemaire : la longueur quand le chenal Lemaire est fermé, si elle change. */
export interface Distance {
  a: string;
  b: string;
  milles: number;
  sansLemaire: number | null;
}

export interface Donnees {
  source: "neo4j" | "secours";
  luLe: string;
  /** Dernière écriture de la tâche quotidienne, ou null si elle n'a pas encore tourné. */
  ecritLe: string | null;
  lieux: Lieu[];
  voyages: Voyage[];
  vrais: VraiVoyage[];
  flotte: Flotte;
  navires: Navire[];
  zones: Zone[];
  especes: Espece[];
  distances: Distance[];
}

export interface Compatibilite {
  id: string;
  nom: string;
  statut: Statut;
  regle: string | null;
  groupes: number;
}

/** Une escale fermée, entre celle d'avant et celle d'après. Les portées : ce que le navire peut parcourir à temps. */
export interface EscaleFermee {
  voyage: string;
  ferme: string;
  avant: string;
  apres: string;
  porteeAvant: number;
  porteeApres: number;
  fermes: string[];
  longueur: "milles" | "milles_sans_lemaire";
}

/** Un site permis qui peut prendre la place d'une escale fermée. */
export interface Remplacant {
  id: string;
  nom: string;
  detour: number;
  perdues: string[];
  gagnees: string[];
}
