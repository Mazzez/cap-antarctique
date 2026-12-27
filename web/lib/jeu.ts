// « À vous de jouer » : le visiteur compose un voyage, une escale par demi-journée.
// Le graphe donne la règle et le temps de mer de chaque trajet (requête VERIFIER) ; ici, on en tire un avis.
import type { Donnees, Escale, Lieu, Plan, PlanCompare, Verification, VraiVoyage } from "./types";
import { demiJournee, nb1, premierJour } from "./format.ts";
import type { Trajets } from "./regles.ts";
import { heuresApres, heuresAvant, heuresEntre, MARGE, PORT, PROCHE } from "./solveur.ts";
import { regulieres, tableDesMilles } from "./suite.ts";

/** Pour chaque demi-journée : zéro, un ou deux lieux. */
export type Composition = string[][];

export const duree = (v: VraiVoyage) => demiJournee(v.reel.escales[v.reel.escales.length - 1], premierJour(v.reel));
export const etapes = (c: Composition) => c.flatMap((lieux, i) => lieux.map((lieu) => ({ k: i + 1, lieu })));
export const jourDe = (v: VraiVoyage, k: number) => new Date(Date.parse(premierJour(v.reel)) + Math.floor((k - 1) / 2) * 86_400_000).toISOString().slice(0, 10);
const momentDe = (k: number): Escale["moment"] => (k % 2 ? "matin" : "après-midi");
/** Les sorties en zodiac du vrai voyage : elles restent aux mêmes lieux. */
export const zodiacs = (v: VraiVoyage) => v.reel.escales.filter((e) => e.activite === "zodiac").map((e) => e.lieu);

export function depuisPlan(v: Plan, nb: number): Composition {
  const c: Composition = Array.from({ length: nb }, () => []);
  for (const e of v.escales) c[demiJournee(e, premierJour(v)) - 1]?.push(e.lieu);
  return c;
}

/** Les lieux que le visiteur peut choisir : les sites officiels, et ceux du vrai voyage. */
export function lieuxAuChoix(donnees: Donnees, v: VraiVoyage): Lieu[] {
  const siens = new Set(v.reel.escales.map((e) => e.lieu));
  return donnees.lieux.filter((l) => l.type === "site" || siens.has(l.id));
}

/** Le voyage composé, avec les mêmes indicateurs que les plans du modèle. */
export function composer(donnees: Donnees, v: VraiVoyage, c: Composition): PlanCompare {
  const fiches = new Map(donnees.lieux.map((l) => [l.id, l]));
  const navire = donnees.navires.find((n) => n.id === v.reel.navire)!;
  const mer = tableDesMilles(donnees, false);
  const enZodiac = new Set(zodiacs(v));
  let avant = PORT;
  const escales = etapes(c).map(({ k, lieu }, i): Escale => {
    const l = fiches.get(lieu)!;
    const regle = (type: string) => l.regles.find((r) => r.type === type);
    const milles = mer[avant][lieu];
    avant = lieu;
    const zodiac = enZodiac.has(lieu);
    return {
      ordre: i + 1,
      lieu,
      nom: l.nom,
      date: jourDe(v, k),
      moment: momentDe(k),
      activite: zodiac ? "zodiac" : "débarquement",
      milles,
      groupes: zodiac ? null : Math.ceil(navire.passagers / (regle("visiteurs_a_terre_max")?.valeur ?? 100)),
      accord: !!regle("accord_prealable"),
      ventFort: l.ventFort ?? 0,
    };
  });
  const aTerre = escales.filter((e) => e.activite === "débarquement").map((e) => fiches.get(e.lieu)!);
  const especes = [...new Set(escales.flatMap((e) => regulieres(fiches.get(e.lieu))))].sort();
  const milles = escales.length ? Math.round(10 * (escales.reduce((t, e) => t + e.milles, 0) + mer[avant][PORT])) / 10 : 0;
  const part = milles / v.reel.milles; // même vitesse, donc même consommation par mille
  return {
    ...v.reel,
    id: "visiteur",
    nom: "Votre voyage",
    jour1: premierJour(v.reel),
    milles,
    heures: v.reel.heures * part,
    carburant: v.reel.carburant && v.reel.carburant * part,
    co2: v.reel.co2 && v.reel.co2 * part,
    escales,
    especes,
    nbEspeces: especes.length,
    debarquements: aTerre.length,
    sorties: escales.length - aTerre.length,
    monuments: aTerre.filter((l) => l.monument).length,
    continent: aTerre.filter((l) => l.continent).length,
    libres: c.filter((x) => !x.length).length,
    risqueVent: Math.round(100 * escales.reduce((t, e) => t + e.ventFort, 0)) / 100,
    prouve: null,
  };
}

/** La question posée au graphe : d'Ushuaia à Ushuaia, avec la date et le moment de chaque arrivée. */
export function trajets(v: VraiVoyage, c: Composition): Trajets {
  const e = etapes(c);
  return {
    route: v.id,
    lieux: [PORT, ...e.map((x) => x.lieu), PORT],
    dates: [v.debut, ...e.map((x) => jourDe(v, x.k)), v.fin],
    moments: ["matin", ...e.map((x) => momentDe(x.k)), "matin"],
  };
}

/** L'avis sur une escale : ce qu'on lit sous son nom. `souci` si elle est impossible. */
export interface Avis {
  k: number;
  lieu: string;
  souci: string | null;
  trajet: string;
}

const h = (x: number) => `${nb1(x)} h`;
/** Pour un dépassement, on arrondit vers le haut : « 3,1 h de mer pour 3 h », et jamais « 3 h pour 3 h ». */
const auMoins = (x: number) => h(Math.ceil(10 * x) / 10);

/** Les mêmes règles que noyau.controler : règle du site, temps de mer, sites voisins, arrivée et retour. */
export function juger(v: VraiVoyage, c: Composition, reponse: Verification[]): { escales: Avis[]; retour: string | null } {
  const e = etapes(c);
  const enZodiac = new Set(zodiacs(v));
  // À l'arrivée et au retour, on compare avec la première et la dernière escale du vrai navire.
  const parMille = reponse.length ? reponse[0].heures / reponse[0].milles : MARGE / 10;
  const [aller, retour] = [v.reel.escales[0].milles, v.reel.milles - v.reel.escales.reduce((t, x) => t + x.milles, 0)];
  const escales = e.map(({ k, lieu }, i): Avis => {
    const r = reponse[i];
    const avis = (souci: string | null, trajet = "") => ({ k, lieu, souci, trajet });
    if (r.regle) return avis(r.regle);
    if (i === 0) {
      const retard = (r.milles - aller) * parMille;
      return avis(retard > heuresAvant(k) + 1e-6 ? `Trop tôt : le navire arrive ici ${auMoins(retard)} après le vrai` : null, "Depuis Ushuaia");
    }
    const avant = e[i - 1];
    if (avant.k === k) {
      const voisins = r.milles <= PROCHE && !enZodiac.has(lieu) && !enZodiac.has(avant.lieu);
      return avis(voisins ? null : "Trop loin pour partager cette demi-journée", "Site voisin, dans la même demi-journée");
    }
    const dispo = heuresEntre(avant.k, k);
    const trajet = `${h(r.heures)} de mer sur ${h(dispo)}`;
    if (r.heures <= dispo + 1e-6) return avis(null, trajet);
    return r.dejaFait ? avis(null, `${trajet} : le vrai navire l'a fait`) : avis(`Trop loin : ${auMoins(r.heures)} de mer pour ${h(dispo)}`);
  });
  const dernier = e[e.length - 1];
  const tard = dernier ? (reponse[reponse.length - 1].milles - retour) * parMille - heuresApres(dernier.k, c.length) : 0;
  return { escales, retour: tard > 1e-6 ? `Retour trop tard : ${auMoins(tard)} après le vrai navire` : null };
}

/** Ce que le vrai voyage promettait, et ce que le voyage composé offre. */
export function promesses(v: VraiVoyage, plan: PlanCompare) {
  const occupees = (p: Plan) => new Set(p.escales.map((e) => e.date + e.moment)).size;
  const l = [
    { nom: "espèce", a: plan.nbEspeces, voulu: v.reel.nbEspeces },
    { nom: "débarquement", a: plan.debarquements, voulu: v.reel.debarquements },
    { nom: "débarquement sur le continent", a: plan.continent, voulu: Math.min(1, v.reel.continent) },
    { nom: "sortie en zodiac", a: plan.sorties, voulu: v.reel.sorties },
    { nom: "monument", a: plan.monuments, voulu: v.reel.monuments },
    { nom: "demi-journée occupée", a: occupees(plan), voulu: occupees(v.reel) },
  ];
  return l.map((x) => ({ ...x, manque: Math.max(0, x.voulu - x.a) }));
}
