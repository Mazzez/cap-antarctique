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

export interface Voyage {
  id: string;
  navire: string;
  nom: string;
  milles: number;
  heures: number;
  carburant: number;
  co2: number;
  nbEspeces: number;
  debarquements: number;
  sorties: number;
  monuments: number;
  libres: number;
  risqueVent: number;
  prouve: boolean | null;
  escales: Escale[];
  especes: string[];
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
