import type { Escale } from "./types";

const entier = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const fixe = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const jourMois = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const jourComplet = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export const nb = (x: number) => entier.format(x);
export const nb1 = (x: number) => decimal.format(x);
export const nb1fixe = (x: number) => fixe.format(x);
export const ecart = (x: number) => (Math.round(x) === 0 ? "0" : (x > 0 ? "+" : "−") + entier.format(Math.abs(x)));
export const dateCourte = (iso: string) => jourMois.format(new Date(iso));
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
