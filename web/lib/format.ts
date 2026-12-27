import type { Escale, Plan } from "./types";

const entier = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const fixe = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const jourMois = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const jourComplet = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export const nb = (x: number) => entier.format(x);
export const nb1 = (x: number) => decimal.format(x);
export const nb1fixe = (x: number) => fixe.format(x);
export const ecart = (x: number) => (Math.round(x) === 0 ? "0" : (x > 0 ? "+" : "−") + entier.format(Math.abs(x)));
/** Écart avec un chiffre après la virgule : « +5,5 », « −1,6 », « 0 ». */
export const ecart1 = (x: number) => (Math.abs(x) < 0.05 ? "0" : (x > 0 ? "+" : "−") + decimal.format(Math.abs(x)));
export const ecart1fixe = (x: number) => (Math.abs(x) < 0.05 ? "0,0" : (x > 0 ? "+" : "−") + fixe.format(Math.abs(x)));
/** « 1 espèce », « 3 espèces », « 1,5 mille » : en français, le pluriel commence à 2. */
export const pluriel = (n: number, mot: string, ecrire = nb) => `${ecrire(n)} ${mot}${Math.abs(n) >= 2 ? "s" : ""}`;
/** « Manchot Adélie » devient « manchot Adélie » dans une phrase. */
export const enPhrase = (nom: string) => nom.charAt(0).toLowerCase() + nom.slice(1);
/** « a, b et c ». */
export const enumerer = (mots: string[]) => (mots.length > 1 ? `${mots.slice(0, -1).join(", ")} et ${mots[mots.length - 1]}` : (mots[0] ?? ""));
export const dateCourte = (iso: string) => jourMois.format(new Date(iso)).replace(/^1 /, "1er ");
export const dateLongue = (iso: string) => jourComplet.format(new Date(iso));
/** « 1 jour sur 100 », « 12 jours sur 100 ». */
export const joursSurCent = (part: number) => {
  const n = Math.round(100 * part);
  return `${n} jour${n > 1 ? "s" : ""} sur 100`;
};

/** « Goudier Island (Port Lockroy) » devient « Goudier Island ». */
export const nomCourt = (nom: string) => nom.split(" (")[0];

/** Numéro de la demi-journée, de 1 à 13, à partir du premier jour du voyage. */
export function demiJournee(e: Escale, premierJour: string): number {
  const jours = Math.round((Date.parse(e.date) - Date.parse(premierJour)) / 86_400_000);
  return 2 * jours + (e.moment === "matin" ? 1 : 2);
}

/** La date de la première demi-journée d'un voyage. */
export const premierJour = (v: Plan) => v.jour1 ?? v.escales[0].date;
