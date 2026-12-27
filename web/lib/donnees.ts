import copie from "@/data/secours.json";
import { ecrire, lire } from "./neo4j";
import { compatibles, remplacants, verifications, type Trajets } from "./regles";
import * as Q from "./requetes";
import type { Calcul, Compatibilite, Conflit, Distance, Donnees, Escale, EscaleFermee, Espece, Flotte, Lieu, Navire, PlanCompare, PlanFlotte, Refus, Remplacant, Verification, Voyage, VraiVoyage, Zone } from "./types";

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

/** Une ligne de la requête VRAIS_VOYAGES : un scénario, et le vrai voyage auquel il se compare. */
type LigneVraie = Omit<PlanCompare, "escales"> & Pick<VraiVoyage, "nomNavire" | "debut" | "fin" | "journal" | "source"> & { route: string; calcul: "reel" | Calcul };

type LigneCompromis = Omit<PlanCompare, "escales"> & { route: string };
type LigneRefus = Refus & { route: string };
type LigneFlotte = Omit<PlanFlotte, "escales"> & Pick<Flotte, "route" | "voyagesPossibles" | "naviresMax">;

/** Range les lignes par vrai voyage. Un voyage incomplet n'est pas montré. */
function regrouper(lignes: LigneVraie[], compromis: LigneCompromis[], refus: LigneRefus[], avecEscales: (v: Omit<PlanCompare, "escales">) => PlanCompare): VraiVoyage[] {
  return [...new Set(lignes.map((l) => l.route))].flatMap((id) => {
    const siens = lignes.filter((l) => l.route === id);
    const plan = (calcul: LigneVraie["calcul"]) => {
      const ligne = siens.find((l) => l.calcul === calcul);
      if (!ligne) return null;
      const { route, calcul: _, nomNavire, debut, fin, journal, source, ...v } = ligne;
      return avecEscales(v);
    };
    const [reel, ordre, choix] = [plan("reel"), plan("ordre"), plan("choix")];
    const { nomNavire, debut, fin, journal, source } = siens[0];
    const sans = <T extends { route: string }>(l: T[]) => l.filter((x) => x.route === id).map(({ route: _, ...x }) => x);
    const siensCompromis = sans(compromis).map(avecEscales);
    return reel && ordre && choix && siensCompromis.length
      ? [{ id, nomNavire, debut, fin, journal, source, reel, ordre, choix, compromis: siensCompromis, refus: sans(refus) }]
      : [];
  });
}

export async function chargerDonnees(): Promise<Donnees> {
  const direct = await essayer(async (): Promise<Donnees> => {
    const [lieux, voyages, vrais, compromis, refus, flotte, conflits, escales, navires, zones, especes, distances, ecriture] = await Promise.all([
      lire<Lieu>(Q.LIEUX),
      lire<Omit<Voyage, "escales">>(Q.VOYAGES),
      lire<LigneVraie>(Q.VRAIS_VOYAGES),
      lire<LigneCompromis>(Q.COMPROMIS),
      lire<LigneRefus>(Q.REFUS),
      lire<LigneFlotte>(Q.FLOTTE),
      lire<Conflit>(Q.CONFLITS),
      lire<Escale & { voyage: string }>(Q.PROGRAMME),
      lire<Navire>(Q.NAVIRES),
      lire<Zone>(Q.ZONES),
      lire<Espece>(Q.ESPECES),
      lire<Distance>(Q.DISTANCES),
      lire<{ date: string | null }>(Q.LIRE_DATE),
    ]);
    // Un refus sans règle et sans relation REJECTS : les plans ont été recalculés, mais pas les refus.
    if (!voyages.length || !vrais.length || !compromis.length || !flotte.length || refus.some((r) => !r.permis && !r.regle)) {
      throw new Error("il manque des résultats dans la base, lancer modele/planifier.py, modele/cinq_voyages.py, puis modele/compromis.py --ranger et modele/flotte.py --ranger");
    }
    const { route, voyagesPossibles, naviresMax } = flotte[0];
    const avecEscales = <V extends { id: string }>(v: V) => ({
      ...v,
      escales: escales.filter((e) => e.voyage === v.id).map(({ voyage: _, ...e }) => e),
    });
    return {
      source: "neo4j",
      luLe: new Date().toISOString(),
      ecritLe: ecriture[0]?.date ?? null,
      lieux,
      voyages: voyages.map(avecEscales),
      vrais: regrouper(vrais, compromis, refus, avecEscales),
      flotte: {
        route, voyagesPossibles, naviresMax, conflits,
        plans: flotte.map(({ route: _, voyagesPossibles: __, naviresMax: ___, ...p }) => avecEscales(p)),
      },
      navires,
      zones,
      especes,
      distances,
    };
  });
  return direct ?? { ...secours, source: "secours", ecritLe: null };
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

export async function chargerVerifications(trajets: Trajets) {
  const direct = await essayer(() => lire<Verification>(Q.VERIFIER, { ...trajets }));
  const complet = direct?.length === trajets.lieux.length - 1; // une réponse par trajet, sinon la base n'est pas à jour
  return complet ? { source: "neo4j" as const, trajets: direct } : { source: "secours" as const, trajets: verifications(secours, trajets) };
}

/** Écrit l'heure dans la base et la renvoie. Pas de copie de secours ici : un échec doit se voir. */
export async function ecrireDate() {
  return (await ecrire<{ date: string }>(Q.ECRIRE_DATE)).date;
}
