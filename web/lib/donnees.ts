import copie from "@/data/secours.json";
import { lire } from "./neo4j";
import { compatibles, remplacants } from "./regles";
import * as Q from "./requetes";
import type { Compatibilite, Distance, Donnees, Escale, EscaleFermee, Espece, Lieu, Navire, Remplacant, Voyage, Zone } from "./types";

const secours = copie as unknown as Donnees;
const LIMITE = 6000; // ms : au-delà, la copie de secours prend le relais
let enPanneJusqua = 0; // après un échec, on attend une minute avant de réessayer

async function essayer<T>(travail: () => Promise<T>): Promise<T | null> {
  if (Date.now() < enPanneJusqua) return null;
  let minuteur: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      travail(),
      new Promise<never>((_, refuser) => {
        minuteur = setTimeout(() => refuser(new Error("délai dépassé")), LIMITE);
      }),
    ]);
  } catch (e) {
    enPanneJusqua = Date.now() + 60_000;
    console.error("Neo4j ne répond pas, copie de secours utilisée :", (e as Error).message);
    return null;
  } finally {
    clearTimeout(minuteur);
  }
}

export async function chargerDonnees(): Promise<Donnees> {
  const direct = await essayer(async (): Promise<Donnees> => {
    const [lieux, voyages, escales, navires, zones, especes, distances] = await Promise.all([
      lire<Lieu>(Q.LIEUX),
      lire<Omit<Voyage, "escales">>(Q.VOYAGES),
      lire<Escale & { voyage: string }>(Q.PROGRAMME),
      lire<Navire>(Q.NAVIRES),
      lire<Zone>(Q.ZONES),
      lire<Espece>(Q.ESPECES),
      lire<Distance>(Q.DISTANCES),
    ]);
    if (!voyages.length) throw new Error("aucun voyage dans la base, lancer modele/planifier.py");
    return {
      source: "neo4j",
      luLe: new Date().toISOString(),
      lieux,
      voyages: voyages.map((v) => ({
        ...v,
        escales: escales.filter((e) => e.voyage === v.id).map(({ voyage: _, ...e }) => e),
      })),
      navires,
      zones,
      especes,
      distances,
    };
  });
  return direct ?? { ...secours, source: "secours" };
}

export async function chargerCompatibles(navire: string, jour: string) {
  const direct = await essayer(() => lire<Compatibilite>(Q.COMPATIBLES, { navire, jour }));
  if (direct?.length) return { source: "neo4j" as const, sites: direct };
  return { source: "secours" as const, sites: compatibles(secours, navire, jour) };
}

export async function chargerRemplacants(escale: EscaleFermee) {
  const direct = await essayer(() => lire<Remplacant>(Q.REMPLACANTS, { ...escale }));
  return direct ? { source: "neo4j" as const, sites: direct } : { source: "secours" as const, sites: remplacants(secours, escale) };
}
