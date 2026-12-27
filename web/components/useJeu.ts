"use client";

import { useEffect, useMemo, useState } from "react";
import { composer, depuisPlan, duree, etapes, juger, trajets, type Composition } from "@/lib/jeu";
import { verifications } from "@/lib/regles";
import type { Donnees, Verification, VraiVoyage } from "@/lib/types";

interface Reponse {
  adresse: string;
  source: "neo4j" | "secours";
  trajets: Verification[];
}

/** Le voyage composé par le visiteur, et ce que le graphe en dit. Un voyage par navire : changer de navire ne perd rien. */
export function useJeu(donnees: Donnees, vrai: VraiVoyage, actif: boolean) {
  const [compositions, setCompositions] = useState<Record<string, Composition>>({});
  const nb = duree(vrai);
  const depart = useMemo(() => depuisPlan(vrai.reel, nb), [vrai, nb]);
  const composition = compositions[vrai.id] ?? depart;
  const plan = useMemo(() => composer(donnees, vrai, composition), [donnees, vrai, composition]);

  const q = trajets(vrai, composition);
  const vide = etapes(composition).length === 0;
  const adresse = `/api/verifier?${new URLSearchParams({ route: q.route, lieux: q.lieux.join(), dates: q.dates.join(), moments: q.moments.join() })}`;
  const [reponse, setReponse] = useState<Reponse | null>(null);
  useEffect(() => {
    if (!actif || vide) return;
    // La page tourne sur la copie, ou le réseau est coupé : les mêmes règles, lues dans les données de la page.
    const surPlace = () => setReponse({ adresse, source: "secours", trajets: verifications(donnees, q) });
    if (donnees.source === "secours") return surPlace();
    const arret = new AbortController();
    fetch(adresse, { signal: arret.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((r: Omit<Reponse, "adresse">) => (r.trajets.length === q.lieux.length - 1 ? setReponse({ adresse, ...r }) : surPlace()))
      .catch(() => !arret.signal.aborted && surPlace());
    return () => arret.abort();
  }, [actif, vide, adresse, donnees]);

  const actuelle = reponse?.adresse === adresse ? reponse : null;
  const avis = useMemo(() => (vide ? { escales: [], retour: null } : actuelle ? juger(vrai, composition, actuelle.trajets) : null), [vide, actuelle, vrai, composition]);

  // Rien n'a changé depuis le vrai voyage, ou depuis le plan du modèle ?
  const pareil = (c: Composition) => JSON.stringify(c) === JSON.stringify(composition);
  const origine = pareil(depart) ? "reel" : pareil(depuisPlan(vrai.choix, nb)) ? "choix" : null;

  const ecrire = (c: Composition) => setCompositions((x) => ({ ...x, [vrai.id]: c }));
  return {
    vrai,
    nb,
    composition,
    plan,
    avis,
    origine,
    source: actuelle?.source ?? null,
    /** Met un lieu (ou rien) à une demi-journée. rang 1 : le site voisin de la demi-journée. */
    placer: (k: number, rang: 0 | 1, lieu: string | null) => {
      const c = [...composition];
      const ailleurs = lieu ? c.findIndex((lieux) => lieux.includes(lieu)) : -1;
      if (rang === 1) c[k - 1] = [c[k - 1][0], ...(lieu ? [lieu] : [])];
      else if (ailleurs >= 0) [c[k - 1], c[ailleurs]] = [c[ailleurs], c[k - 1]]; // déjà prévu : les deux demi-journées s'échangent
      else c[k - 1] = lieu ? [lieu] : [];
      ecrire(c);
    },
    retirer: (lieu: string) => ecrire(composition.map((lieux) => lieux.filter((x) => x !== lieu))),
    vider: () => ecrire(composition.map(() => [])),
    partirDe: (origine: "reel" | "choix") => ecrire(depuisPlan(vrai[origine], nb)),
  };
}

export type Jeu = ReturnType<typeof useJeu>;
