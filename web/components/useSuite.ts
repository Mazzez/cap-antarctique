"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Probleme, Solution } from "@/lib/solveur";
import type { Message } from "@/lib/solveur.worker";
import { assembler, preparer, prevues, rang, sauter, type Cause, type Fermetures, type Regle, type Situation } from "@/lib/suite";
import type { Donnees, Voyage } from "@/lib/types";

export interface Reponse {
  voyage: Voyage | null; // null : pas encore de réponse
  prouve: boolean;
  secondes: number;
  enCours: boolean;
}

type Questions = Partial<Record<Regle, Probleme>>;
interface Etat {
  questions: Questions;
  reponses: Partial<Record<Regle, { solution: Solution; fini: boolean }>>;
  erreur: boolean;
}

/** Envoie les questions à HiGHS. Si elles changent avant la fin, l'ancien calcul est arrêté. */
function useSolveur(questions: Questions | null): Etat | null {
  const fil = useRef<Worker | null>(null);
  const [etat, setEtat] = useState<Etat | null>(null);

  useEffect(() => {
    if (!questions) return;
    const attendues = new Set(Object.keys(questions));
    fil.current ??= new Worker(new URL("../lib/solveur.worker.ts", import.meta.url), { type: "module" });
    const ouvrier = fil.current;
    const noter = (suite: (e: Etat) => Partial<Etat>) =>
      setEtat((e) => {
        const actuel = e?.questions === questions ? e : { questions, reponses: {}, erreur: false };
        return { ...actuel, ...suite(actuel) };
      });
    const arreter = () => {
      // Un fil arrêté pendant son chargement envoie encore une erreur : on ne l'écoute plus.
      ouvrier.onmessage = ouvrier.onerror = null;
      ouvrier.terminate();
      fil.current = null;
    };
    const echec = (detail: string) => {
      console.error("HiGHS :", detail);
      attendues.clear();
      arreter(); // la prochaine question partira avec un fil neuf
      noter(() => ({ erreur: true }));
    };
    ouvrier.onmessage = ({ data }: MessageEvent<Message<Regle>>) => {
      if ("erreur" in data) return echec(data.erreur);
      if (data.fini) attendues.delete(data.cle);
      noter((e) => ({ reponses: { ...e.reponses, [data.cle]: { solution: data.solution, fini: data.fini } } }));
    };
    ouvrier.onerror = () => echec("le fichier du solveur ne s'est pas chargé");
    ouvrier.postMessage(questions);
    return () => {
      if (attendues.size) arreter();
    };
  }, [questions]);

  useEffect(() => () => fil.current?.terminate(), []);

  return etat?.questions === questions ? etat : null;
}

/** La situation choisie par le visiteur, et les deux réponses du solveur. */
export function useSuite(donnees: Donnees, reel: Voyage, voyage: Voyage, actif: boolean) {
  const escales = useMemo(() => [...new Set(voyage.escales.map((e) => rang(voyage, e)))].slice(0, -1), [voyage]);
  // Un premier exemple, pour que la page montre tout de suite une réponse.
  const [k0, setK0] = useState(8);
  const [fermetures, setFermetures] = useState<Fermetures>({ pleneau: "glace" });
  const [lemaire, setLemaire] = useState(false);
  const [regle, setRegle] = useState<Regle>("garder");

  const k = escales.includes(k0) ? k0 : escales[Math.max(0, escales.length - 4)];
  const situation = useMemo<Situation>(() => {
    // Un site déjà visité ne peut plus fermer.
    const visites = new Set(voyage.escales.filter((e) => rang(voyage, e) <= k).map((e) => e.lieu));
    return { voyage, k0: k, lemaire, fermetures: Object.fromEntries(Object.entries(fermetures).filter(([id]) => !visites.has(id))) };
  }, [voyage, k, fermetures, lemaire]);

  // Pour le vrai voyage, les deux règles demandent la même chose : une seule question.
  const deuxRegles = voyage.id !== reel.id;
  const questions = useMemo<Questions | null>(() => {
    if (!actif) return null;
    const garder = preparer(donnees, reel, situation, "garder");
    return deuxRegles ? { garder, court: preparer(donnees, reel, situation, "court") } : { garder };
  }, [actif, deuxRegles, donnees, reel, situation]);
  const etat = useSolveur(questions);

  const reponses = useMemo(() => {
    const lire = (cle: Regle, nom: string): Reponse => {
      const r = etat?.reponses[cle];
      return {
        voyage: r ? assembler(donnees, situation, r.solution.plan, nom, cle) : null,
        prouve: r?.solution.prouve ?? false,
        secondes: r?.solution.secondes ?? 0,
        enCours: !r?.fini && !etat?.erreur,
      };
    };
    return { garder: lire("garder", "Suite recalculée : tout garder"), court: deuxRegles ? lire("court", "Suite recalculée : au plus court") : null };
  }, [donnees, situation, etat, deuxRegles]);

  const sansRecalcul = useMemo(() => sauter(donnees, situation), [donnees, situation]);
  const choisie = (regle === "court" ? reponses.court : null) ?? reponses.garder;

  // Pendant le calcul, la carte garde la dernière réponse trouvée pour ce voyage.
  const derniere = useRef<{ pour: Voyage; suite: Voyage } | null>(null);
  if (choisie.voyage) derniere.current = { pour: voyage, suite: choisie.voyage };
  const affichee = choisie.voyage ?? (derniere.current?.pour === voyage ? derniere.current.suite : sansRecalcul);

  return {
    situation,
    escales,
    reponses,
    erreur: etat?.erreur ?? false,
    sansRecalcul,
    affichee,
    regle: reponses.court ? regle : ("garder" as Regle),
    prevues: useMemo(() => prevues(situation), [situation]),
    choisirRegle: setRegle,
    choisirEscale: setK0,
    choisirLemaire: setLemaire,
    fermer: (lieu: string, cause: Cause | null) =>
      setFermetures((f) => {
        const { [lieu]: _, ...autres } = f;
        return cause ? { ...autres, [lieu]: cause } : autres;
      }),
  };
}

export type Suite = ReturnType<typeof useSuite>;
