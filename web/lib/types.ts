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

export interface Donnees {
  source: "neo4j" | "secours";
  luLe: string;
  lieux: Lieu[];
  voyages: Voyage[];
  navires: Navire[];
  zones: Zone[];
  especes: Espece[];
}

export interface Compatibilite {
  id: string;
  nom: string;
  statut: Statut;
  regle: string | null;
  groupes: number;
}
