import { joursSurCent } from "./format";
import type { Escale } from "./types";

export const VENT_FORT = 0.05; // à partir de 5 jours sur 100, on prévient

/** Ce que le chef d'expédition doit prévoir pour une escale, d'après les règles et le vent du graphe. */
export function alertes(e: Escale): string[] {
  const liste: string[] = [];
  if (e.accord && e.activite === "débarquement") liste.push("accord à demander pour le bâtiment historique");
  if ((e.groupes ?? 0) > 2) liste.push(`${e.groupes} groupes à terre, chacun son tour`);
  if (e.ventFort >= VENT_FORT) liste.push(`vent fort ${joursSurCent(e.ventFort)}`);
  return liste;
}
