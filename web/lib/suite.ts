// Un site ferme en plein voyage : ce que la page demande au solveur, et ce qu'elle fait de sa réponse.
import type { Donnees, Escale, EscaleFermee, Lieu, Voyage } from "./types";
import { demiJournee } from "./format.ts";
import { compatibles } from "./regles.ts";
import { PORT, PROCHE, portee, porteeRetour, type Probleme } from "./solveur.ts";

/** Pourquoi un site est fermé. La cause dit pour combien de temps. */
export type Cause = "glace" | "vent" | "navire";
export type Fermetures = Record<string, Cause>;
/** « garder » : tout ce que le plan promettait. « court » : au moins autant que le vrai voyage. */
export type Regle = "garder" | "court";

export interface Situation {
  voyage: Voyage;
  k0: number; // demi-journée de l'escale en cours
  fermetures: Fermetures;
  lemaire: boolean; // le chenal Lemaire est fermé
}

const JOUR = 86_400_000;
export const rang = (v: Voyage, e: Escale) => demiJournee(e, v.escales[0].date);
export const faites = (s: Situation) => s.voyage.escales.filter((e) => rang(s.voyage, e) <= s.k0);
export const prevues = (s: Situation) => s.voyage.escales.filter((e) => rang(s.voyage, e) > s.k0);
export const dateDe = (v: Voyage, k: number) => new Date(Date.parse(v.escales[0].date) + Math.floor((k - 1) / 2) * JOUR).toISOString().slice(0, 10);

/** Le nombre de demi-journées du voyage : celui du vrai voyage. */
const duree = (reel: Voyage) => rang(reel, reel.escales[reel.escales.length - 1]);

/** La glace ferme un site jusqu'au bout, le vent toute la journée prévue, un autre navire la demi-journée prévue. */
export function demiJourneesFermees(cause: Cause, k: number | undefined, nb: number): number[] {
  if (cause === "glace" || k === undefined) return Array.from({ length: nb }, (_, i) => i + 1);
  return cause === "vent" ? [k % 2 ? k : k - 1, k % 2 ? k + 1 : k] : [k];
}

/** Les distances en mer, dans les deux sens, avec ou sans le chenal Lemaire. */
export function tableDesMilles(donnees: Donnees, lemaire: boolean): Record<string, Record<string, number>> {
  const t: Record<string, Record<string, number>> = Object.fromEntries(donnees.lieux.map((l) => [l.id, { [l.id]: 0 }]));
  for (const { a, b, milles, sansLemaire } of donnees.distances) t[a][b] = t[b][a] = lemaire ? (sansLemaire ?? milles) : milles;
  return t;
}

/** La vitesse du navire, limitée par la règle la plus stricte de la zone. */
export const vitesseDe = (donnees: Donnees, navire: string) =>
  Math.min(donnees.navires.find((n) => n.id === navire)!.vitesse, ...donnees.zones.flatMap((z) => (z.vitesseMax ? [z.vitesseMax] : [])));

export const regulieres = (l: Lieu | undefined) => (l?.especes ?? []).filter((e) => e.presence !== "possible").map((e) => e.id);

/** Traduit la situation en problème pour le solveur. Même préparation que modele/suite.py. */
export function preparer(donnees: Donnees, reel: Voyage, s: Situation, regle: Regle): Probleme {
  const nb = duree(reel);
  const fiches = new Map(donnees.lieux.map((l) => [l.id, l]));
  const fait = faites(s);
  const reste = new Map(prevues(s).map((e) => [e.lieu, e]));
  const vues = new Set(fait.flatMap((e) => regulieres(fiches.get(e.lieu))));
  const promis = regle === "court" ? reel : s.voyage;

  // Les demi-journées où une règle du graphe interdit le site au navire, ou le déconseille.
  const interdites = new Map<string, number[]>();
  for (let k = s.k0 + 1; k <= nb; k++) {
    for (const c of compatibles(donnees, s.voyage.navire, dateDe(s.voyage, k))) {
      if (c.statut !== "autorisé") interdites.set(c.id, [...(interdites.get(c.id) ?? []), k]);
    }
  }

  const lieux = donnees.lieux
    .filter((l) => (l.type === "site" || reste.has(l.id)) && !fait.some((e) => e.lieu === l.id))
    .map((l) => {
      const prevue = reste.get(l.id);
      const cause = s.fermetures[l.id];
      const fermees = [...(interdites.get(l.id) ?? []), ...(cause ? demiJourneesFermees(cause, prevue && rang(s.voyage, prevue), nb) : [])];
      const zodiac = prevue?.activite === "zodiac";
      return {
        id: l.id,
        debarquement: !zodiac,
        especes: regulieres(l).filter((e) => !vues.has(e)),
        monument: l.monument !== null,
        risque: l.ventFort ?? 0,
        fermees: [...new Set(fermees)].filter((k) => k > s.k0 && k <= nb),
        impose: zodiac,
      };
    })
    .filter((l) => l.fermees.length < nb - s.k0);

  return {
    depart: { k: s.k0, lieu: fait[fait.length - 1].lieu },
    nb,
    dernierLieu: reel.escales[reel.escales.length - 1].lieu,
    vitesse: vitesseDe(donnees, s.voyage.navire),
    lieux,
    milles: tableDesMilles(donnees, s.lemaire),
    demandes: {
      escales: promis.escales.length - fait.length,
      especes: promis.nbEspeces - vues.size,
      monuments: promis.monuments - fait.filter((e) => fiches.get(e.lieu)?.monument).length,
    },
  };
}

/** Refait un voyage complet : les escales déjà faites, puis la suite. Tous les nombres sont recalculés. */
export function assembler(donnees: Donnees, s: Situation, suite: [number, string][], nom: string, id: string): Voyage {
  const { voyage } = s;
  const fiches = new Map(donnees.lieux.map((l) => [l.id, l]));
  const navire = donnees.navires.find((n) => n.id === voyage.navire)!;
  const connues = new Map(voyage.escales.map((e) => [e.lieu, e]));
  const reste = tableDesMilles(donnees, s.lemaire);
  const fait = faites(s);
  let avant = fait[fait.length - 1].lieu;
  const nouvelles = suite.map(([k, lieu], i): Escale => {
    const l = fiches.get(lieu)!;
    const regle = (type: string) => l.regles.find((r) => r.type === type);
    const milles = reste[avant][lieu];
    avant = lieu;
    const base = connues.get(lieu) ?? {
      lieu,
      nom: l.nom,
      activite: "débarquement" as const,
      groupes: Math.ceil(navire.passagers / (regle("visiteurs_a_terre_max")?.valeur ?? navire.passagers)),
      accord: !!regle("accord_prealable"),
      ventFort: l.ventFort ?? 0,
    };
    return { ...base, ordre: fait.length + i + 1, date: dateDe(voyage, k), moment: k % 2 ? "matin" : "après-midi", milles };
  });
  const escales = [...fait, ...nouvelles];
  const total = Math.round(10 * (escales.reduce((t, e) => t + e.milles, 0) + reste[avant][PORT])) / 10;
  // Même vitesse que les autres voyages, donc même durée et même consommation par mille.
  const parMille = (v: "heures" | "carburant" | "co2") => donnees.voyages.reduce((t, x) => t + x[v], 0) / donnees.voyages.reduce((t, x) => t + x.milles, 0);
  const especes = [...new Set(escales.flatMap((e) => regulieres(fiches.get(e.lieu))))].sort();
  return {
    ...voyage,
    id,
    nom,
    milles: total,
    heures: total * parMille("heures"),
    carburant: total * parMille("carburant"),
    co2: total * parMille("co2"),
    especes,
    nbEspeces: especes.length,
    debarquements: escales.filter((e) => e.activite === "débarquement").length,
    sorties: escales.filter((e) => e.activite === "zodiac").length,
    monuments: escales.filter((e) => fiches.get(e.lieu)?.monument).length,
    risqueVent: Math.round(100 * escales.reduce((t, e) => t + e.ventFort, 0)) / 100,
    prouve: true,
    escales,
  };
}

/** Sans solveur : on saute les escales fermées et on garde tout le reste. */
export const sauter = (donnees: Donnees, s: Situation): Voyage =>
  assembler(donnees, s, prevues(s).filter((e) => !s.fermetures[e.lieu]).map((e): [number, string] => [rang(s.voyage, e), e.lieu]), "Sauter l'escale", "sauter");

/** L'escale fermée, vue du graphe : entre quelles escales, et avec quel temps de trajet de chaque côté. */
export function encadrer(donnees: Donnees, reel: Voyage, s: Situation, ferme: string): EscaleFermee {
  const { voyage, fermetures } = s;
  const vitesse = vitesseDe(donnees, voyage.navire);
  const i = voyage.escales.findIndex((e) => e.lieu === ferme);
  const k = rang(voyage, voyage.escales[i]);
  const ouvertes = (e: Escale) => !fermetures[e.lieu];
  const avant = voyage.escales.slice(0, i).filter((e) => rang(voyage, e) <= s.k0 || ouvertes(e)).at(-1);
  const apres = voyage.escales.slice(i + 1).find(ouvertes);
  const entre = (a: number, b: number) => (a === b ? PROCHE : portee(a, b, vitesse));
  const auDixieme = (x: number) => Math.floor(10 * x) / 10; // vers le bas : un trajet trop long de peu reste trop long
  const retour = tableDesMilles(donnees, false)[PORT][reel.escales[reel.escales.length - 1].lieu] + porteeRetour(k, duree(reel), vitesse);
  return {
    voyage: voyage.id,
    ferme,
    avant: avant!.lieu,
    apres: apres?.lieu ?? PORT,
    porteeAvant: auDixieme(entre(rang(voyage, avant!), k)),
    porteeApres: auDixieme(apres ? entre(k, rang(voyage, apres)) : retour),
    fermes: Object.keys(fermetures),
    longueur: s.lemaire ? "milles_sans_lemaire" : "milles",
  };
}
