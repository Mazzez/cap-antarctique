// La suite d'un voyage, résolue par HiGHS. Même problème et mêmes réponses que modele/suite.py (OR-Tools),
// écrit autrement : un graphe espace-temps. Un nœud est « ce lieu, à cette demi-journée », un arc est un trajet,
// et la suite du voyage est un chemin dans ce graphe. Les formules sont dans modele/MODELE.md.
import type { Highs } from "highs";

export const PORT = "ushuaia";
export const PROCHE = 2; // milles : deux sites aussi proches se visitent dans la même demi-journée
export const MARGE = 1.1; // le navire réel fait 10 % de plus que le plus court chemin
const PENALITE = 20_000; // dixièmes de mille : le prix d'une promesse perdue, plus cher que n'importe quel détour
const LIMITE = 90; // secondes

const debut = (k: number) => 24 * Math.floor((k - 1) / 2) + (k % 2 ? 9 : 15); // escales de 9 h à 12 h et de 15 h à 18 h
const fin = (k: number) => debut(k) + 3;

/** Les heures de mer entre deux demi-journées : 3 h à midi, 15 h la nuit. */
export const heuresEntre = (a: number, b: number) => debut(b) - fin(a);
/** Les heures gagnées si on arrive à la demi-journée k au lieu de la première, ou si on repart après la demi-journée k au lieu de la dernière. */
export const heuresAvant = (k: number) => debut(k) - debut(1);
export const heuresApres = (k: number, nb: number) => fin(nb) - fin(k);
/** La plus grande distance possible entre la fin de la demi-journée a et le début de la demi-journée b. */
export const portee = (a: number, b: number, vitesse: number) => (heuresEntre(a, b) * vitesse) / MARGE;
/** Le détour permis au retour après la demi-journée k, pour être à Ushuaia en même temps que le vrai navire. */
export const porteeRetour = (k: number, nb: number, vitesse: number) => (heuresApres(k, nb) * vitesse) / MARGE;

export interface LieuPossible {
  id: string;
  debarquement: boolean;
  especes: string[]; // celles qui n'ont pas encore été vues
  monument: boolean;
  risque: number; // part des jours de vent fort
  fermees: number[]; // demi-journées où le lieu est fermé
  impose: boolean; // une sortie en zodiac prévue, et encore possible
}

export interface Probleme {
  depart: { k: number; lieu: string }; // la dernière escale faite
  nb: number; // demi-journées dans la zone
  dernierLieu: string; // dernière escale du vrai voyage : elle fixe l'heure du retour
  vitesse: number;
  lieux: LieuPossible[];
  milles: Record<string, Record<string, number>>;
  demandes: { escales: number; especes: number; monuments: number };
}

export interface Solution {
  plan: [number, string][]; // (demi-journée, lieu), dans l'ordre
  prouve: boolean;
  secondes: number;
}

type Terme = [variable: number, coefficient: number];

function modeliser(p: Probleme) {
  const { lieux, milles, nb, vitesse } = p;
  const k0 = p.depart.k;
  const cout: number[] = [];
  const max: number[] = [];
  const entier: (0 | 1)[] = [];
  const lignes: { min: number; max: number; termes: Terme[] }[] = [];
  const variable = (c: number, borne = 1, binaire = true) => {
    cout.push(c);
    max.push(borne);
    entier.push(binaire ? 1 : 0);
    return cout.length - 1;
  };
  const ligne = (bas: number, haut: number, termes: Terme[]) => {
    if (termes.length) lignes.push({ min: bas, max: haut, termes });
  };
  const de = (coefficient: number, variables: number[]): Terme[] => variables.map((x) => [x, coefficient]);

  const trajet = (a: string, b: string) => Math.round(10 * milles[a][b]);
  const arrivee = (a: string, b: string, k: number) => {
    let q = k + 1;
    while (portee(k, q, vitesse) < milles[a][b] - 1e-9) q++;
    return q;
  };
  const ouvert = (j: number, k: number) => k > k0 && k <= nb && !lieux[j].fermees.includes(k);

  // Les arcs. À chaque nœud (lieu i, demi-journée k) : les façons d'y arriver, d'en repartir,
  // et de le jumeler avec un site voisin dans la même demi-journée.
  const arcs: { x: number; de: number; a: number; k: number }[] = []; // de et a : rang du lieu, -1 pour le départ ou le retour
  const noeud = () => lieux.map(() => Array.from({ length: nb + 1 }, (): number[] => []));
  const arrive = noeud();
  const repart = noeud();
  const jumeleVers = noeud();
  const jumeleDepuis = noeud();
  const arc = (i: number, j: number, k: number, c: number) => {
    const x = variable(c);
    arcs.push({ x, de: i, a: j, k });
    return x;
  };

  const premiers = [arc(-1, -1, k0, trajet(p.depart.lieu, PORT))]; // plus aucune escale : retour direct
  lieux.forEach((l, j) => {
    const k = arrivee(p.depart.lieu, l.id, k0);
    if (!ouvert(j, k)) return;
    const x = arc(-1, j, k, trajet(p.depart.lieu, l.id));
    premiers.push(x);
    arrive[j][k].push(x);
  });
  lieux.forEach((l, i) => {
    const plusLoin = milles[PORT][l.id] - milles[PORT][p.dernierLieu];
    for (let k = k0 + 1; k <= nb; k++) {
      if (!ouvert(i, k)) continue;
      if (plusLoin <= porteeRetour(k, nb, vitesse) + 1e-9) repart[i][k].push(arc(i, -1, k, trajet(l.id, PORT)));
      lieux.forEach((m, j) => {
        if (i === j) return;
        const q = arrivee(l.id, m.id, k);
        if (ouvert(j, q)) {
          const x = arc(i, j, q, trajet(l.id, m.id));
          repart[i][k].push(x);
          arrive[j][q].push(x);
        }
        if (milles[l.id][m.id] <= PROCHE && l.debarquement && m.debarquement && ouvert(j, k)) {
          const x = arc(i, j, k, trajet(l.id, m.id));
          jumeleVers[i][k].push(x);
          jumeleDepuis[j][k].push(x);
        }
      });
    }
  });

  // Un seul chemin : on part une fois, et on repart de chaque nœud autant de fois qu'on y arrive.
  ligne(1, 1, de(1, premiers));
  const visites = lieux.map((_, i) => {
    const v: number[] = [];
    for (let k = k0 + 1; k <= nb; k++) {
      ligne(0, 0, [...de(1, repart[i][k]), ...de(1, jumeleVers[i][k]), ...de(-1, arrive[i][k]), ...de(-1, jumeleDepuis[i][k])]);
      // Deux sites au plus par demi-journée : on ne jumelle que depuis le premier.
      if (jumeleVers[i][k].length) ligne(-Infinity, 0, [...de(1, jumeleVers[i][k]), ...de(-1, arrive[i][k])]);
      v.push(...arrive[i][k], ...jumeleDepuis[i][k]);
    }
    ligne(-Infinity, 1, de(1, v)); // jamais deux fois le même lieu
    return v;
  });

  // Une espèce compte si on visite un de ses lieux.
  const especes = [...new Set(lieux.flatMap((l) => l.especes))].sort();
  const vues = especes.map((e) => {
    const z = variable(0, 1, false);
    ligne(-Infinity, 0, [[z, 1], ...lieux.flatMap((l, i) => (l.especes.includes(e) ? de(-1, visites[i]) : []))]);
    return z;
  });

  // Les promesses du voyage. Ce qui manque est permis, mais compté très cher.
  const promettre = (minimum: number, termes: Terme[]) => {
    if (minimum > 0) ligne(minimum, Infinity, [...termes, [variable(PENALITE, minimum, false), 1]]);
  };
  promettre(p.demandes.escales, de(1, visites.flat()));
  promettre(p.demandes.especes, de(1, vues));
  promettre(p.demandes.monuments, lieux.flatMap((l, i) => (l.monument ? de(1, visites[i]) : [])));
  lieux.forEach((l, i) => {
    if (l.impose) promettre(1, de(1, visites[i]));
  });

  return { cout, max, entier, lignes, arcs };
}

/** Suit les arcs choisis, du départ au retour. */
function lirePlan(arcs: ReturnType<typeof modeliser>["arcs"], x: ArrayLike<number>, lieux: LieuPossible[]): [number, string][] {
  const suivant = new Map(arcs.filter((a) => x[a.x] > 0.5).map((a) => [a.de, a]));
  const plan: [number, string][] = [];
  for (let a = suivant.get(-1); a && a.a >= 0; a = suivant.get(a.a)) plan.push([a.k, lieux[a.a].id]);
  return plan;
}

/** Entre deux plans aussi courts : le plus d'espèces et de monuments, le moins de vent, puis au plus tôt. Même règle que noyau.py. */
function departager(plan: [number, string][], lieux: LieuPossible[]): [number, number, number] {
  const choisis = plan.map(([k, id]) => ({ k, rang: lieux.findIndex((l) => l.id === id) }));
  const fiches = choisis.map((c) => lieux[c.rang]);
  return [
    -(new Set(fiches.flatMap((l) => l.especes)).size + fiches.filter((l) => l.monument).length),
    fiches.reduce((s, l) => s + Math.round(1000 * l.risque), 0),
    choisis.reduce((s, c) => s + (1000 + c.rang) * (c.k - 1), 0),
  ];
}

/**
 * Cherche la suite la plus courte, puis toutes celles qui sont aussi courtes, pour garder la meilleure.
 * `premier` reçoit la première réponse, avant le départage.
 */
export function resoudre(highs: Highs, p: Probleme, premier?: (s: Solution) => void): Solution {
  const t0 = performance.now();
  const secondes = () => (performance.now() - t0) / 1000;
  const m = modeliser(p);
  const debuts = [0];
  const indices: number[] = [];
  const valeurs: number[] = [];
  for (const l of m.lignes) {
    for (const [x, a] of l.termes) {
      indices.push(x);
      valeurs.push(a);
    }
    debuts.push(indices.length);
  }
  const h = highs.createModel({
    numCols: m.cout.length,
    numRows: m.lignes.length,
    colCost: m.cout,
    colLower: m.cout.map(() => 0),
    colUpper: m.max,
    rowLower: m.lignes.map((l) => l.min),
    rowUpper: m.lignes.map((l) => l.max),
    integrality: m.entier,
    matrix: { format: "csr", numRows: m.lignes.length, numCols: m.cout.length, starts: debuts, indices, values: valeurs },
  });
  try {
    // Les coûts sont entiers (dixièmes de mille) : un écart de moins de 0,5 prouve l'optimum.
    h.options.set({ output_flag: false, presolve: "off", mip_rel_gap: 0, mip_abs_gap: 0.5, time_limit: LIMITE });
    h.run();
    const optimal = highs.constants.modelStatus.optimal;
    const prouve = h.getModelStatus() === optimal;
    const longueur = Math.round(h.getObjectiveValue());
    let x = h.getSolution().colValue;
    let meilleur = lirePlan(m.arcs, x, p.lieux);
    if (!prouve) return { plan: meilleur, prouve, secondes: secondes() };
    premier?.({ plan: meilleur, prouve, secondes: secondes() });

    // On interdit le plan trouvé et on recommence, tant que la réponse est aussi courte.
    while (secondes() < LIMITE) {
      const pris = m.arcs.filter((a) => x[a.x] > 0.5).map((a) => a.x);
      h.addRow(-highs.infinity, pris.length - 1, { indices: pris, values: pris.map(() => 1) });
      h.run();
      if (h.getModelStatus() !== optimal || h.getObjectiveValue() > longueur + 0.5) break;
      x = h.getSolution().colValue;
      const plan = lirePlan(m.arcs, x, p.lieux);
      const [a, b] = [departager(plan, p.lieux), departager(meilleur, p.lieux)];
      const rang = a.findIndex((v, i) => v !== b[i]);
      if (rang >= 0 && a[rang] < b[rang]) meilleur = plan;
    }
    return { plan: meilleur, prouve, secondes: secondes() };
  } finally {
    h.dispose();
  }
}
