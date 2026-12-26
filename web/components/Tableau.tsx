"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { COMPATIBLES, LIEUX, PROGRAMME, VOYAGES, ZONES } from "@/lib/requetes";
import type { Compatibilite, Donnees } from "@/lib/types";
import Carte from "./Carte";
import FicheLieu from "./FicheLieu";
import Grille from "./Grille";
import Navires from "./Navires";
import Requete from "./Requete";
import Theme from "./Theme";
import { ChoixVoyage, DetailVoyage } from "./Voyages";
import Zones from "./Zones";

const heure = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const jourHeure = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Africa/Tunis" });
const FICHES = "fiches des sites du Traité sur l'Antarctique";

export default function Tableau({ donnees }: { donnees: Donnees }) {
  const routeur = useRouter();
  const [relit, relire] = useTransition();
  const { voyages, navires } = donnees;
  const reel = voyages.find((v) => v.id === "reel") ?? voyages[0];
  const base = voyages.find((v) => v.id === "choix");

  const [idVoyage, setIdVoyage] = useState((base ?? reel).id);
  const [mode, setMode] = useState<"voyages" | "navire">("voyages");
  const [lieu, setLieu] = useState<string | null>(null);
  const [idNavire, setIdNavire] = useState("plancius");
  const [jour, setJour] = useState("2025-12-31");
  const [sites, setSites] = useState<Compatibilite[] | null>(null);
  const haut = useRef<HTMLElement>(null);
  const volet = useRef<HTMLDivElement>(null);

  const voyage = voyages.find((v) => v.id === idVoyage) ?? reel;
  const navire = navires.find((n) => n.id === idNavire) ?? navires[0];

  useEffect(() => {
    const arret = new AbortController();
    setSites(null);
    fetch(`/api/navire?navire=${idNavire}&jour=${jour}`, { signal: arret.signal })
      .then((r) => r.json())
      .then((r: { sites: Compatibilite[] }) => setSites(r.sites))
      .catch(() => {});
    return () => arret.abort();
  }, [idNavire, jour, donnees.luLe]);

  // La fiche du lieu s'ouvre sous le tableau : le volet descend jusqu'à elle. Échap la ferme.
  useEffect(() => {
    const v = volet.current;
    const fiche = v?.querySelector<HTMLElement>(".fiche");
    if (v && fiche && getComputedStyle(v).overflowY === "auto") v.scrollTop = fiche.offsetTop - v.offsetTop - 12;
    if (!lieu) return;
    const echap = (e: KeyboardEvent) => e.key === "Escape" && setLieu(null);
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [lieu]);

  const choisirVoyage = (id: string) => {
    setIdVoyage(id);
    setLieu(null);
  };
  const choisirMode = (m: "voyages" | "navire") => {
    setMode(m);
    setLieu(null);
  };
  const choisirDepuisGrille = (id: string) => {
    setMode("voyages");
    setLieu(id);
    haut.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <>
      <header className="entete">
        <p className="marque">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" /><path d="M6.5 6.5h11L12 20z" /></svg>
          Cap Antarctique
        </p>
        <p className="etat">
          {donnees.source === "neo4j" ? `Neo4j en direct, lu à ${heure.format(new Date(donnees.luLe))}` : `Copie de secours du ${jourHeure.format(new Date(donnees.luLe))} : Neo4j ne répond pas`}
          <button type="button" disabled={relit} onClick={() => relire(() => routeur.refresh())}>{relit ? "Lecture…" : "Relire la base"}</button>
        </p>
        <Theme />
      </header>

      <main>
        <section className="console" ref={haut} aria-label="Carte et voyages">
          <Carte donnees={donnees} voyage={voyage} reel={reel} mode={mode} sites={sites ?? []} choisi={lieu} onChoisir={setLieu} />
          <div className="volet" ref={volet}>
            <h1>Où débarquer en Antarctique, et dans quel ordre ?</h1>
            <p className="intro">
              Une croisière d'expédition choisit une escale par demi-journée, pendant une semaine. Le modèle cherche la route la plus courte qui offre au moins autant que le vrai voyage.
            </p>
            <div className="onglets" role="group" aria-label="Que voulez-vous préparer ?">
              <button type="button" aria-pressed={mode === "voyages"} onClick={() => choisirMode("voyages")}>Comparer les voyages</button>
              <button type="button" aria-pressed={mode === "navire"} onClick={() => choisirMode("navire")}>Vérifier un navire</button>
            </div>
            {mode === "voyages" && <ChoixVoyage voyages={voyages} reel={reel} choisi={voyage} onChoisir={choisirVoyage} />}
            {lieu ? (
              <FicheLieu id={lieu} donnees={donnees} voyage={voyage} onFermer={() => setLieu(null)} />
            ) : mode === "voyages" ? (
              <DetailVoyage voyage={voyage} reel={reel} base={base} onLieu={setLieu} />
            ) : (
              <Navires navires={navires} navire={navire} onNavire={setIdNavire} jour={jour} onJour={setJour} sites={sites} onLieu={setLieu} />
            )}
            {lieu ? (
              <Requete source={`${FICHES} ; vent : NASA POWER`} cypher={LIEUX} />
            ) : mode === "voyages" ? (
              <Requete source="modèle du projet, écrit dans Neo4j ; journal de bord PLA25-26 (Oceanwide Expeditions) ; trait de côte du SCAR" cypher={VOYAGES} />
            ) : (
              <Requete source={`${FICHES} ; fiches des navires (Oceanwide Expeditions, HX)`} cypher={COMPATIBLES} />
            )}
          </div>
        </section>

        <section className="bande" aria-label="Programme et espèces">
          <Grille donnees={donnees} voyage={voyage} reel={reel} choisi={lieu} onLieu={choisirDepuisGrille} />
          <Requete source={`${FICHES}, rubrique « Flora and fauna »`} cypher={PROGRAMME} />
        </section>

        <section className="bande etroite" aria-label="Zones sensibles">
          <Zones zones={donnees.zones} />
          <Requete source={`NASA POWER, vent maximal du jour, du 28 décembre au 12 janvier de 11 saisons ; règles : ${FICHES}, IAATO`} cypher={ZONES} />
        </section>

        <section className="bande etroite methode">
          <h2>Comment le plan est calculé</h2>
          <p>
            Neo4j donne les sites permis au navire, leurs espèces et les distances en mer. Le solveur OR-Tools choisit ensuite les escales et leur ordre pour faire le moins de milles possible. Il garde au moins autant d'espèces, de débarquements et de monuments que le vrai voyage, et les mêmes sorties en zodiac.
          </p>
          <p>
            Le navire avance à 10 nœuds au plus, limite fixée pour protéger les baleines. Il dispose de 3 heures de mer à midi et de 15 heures la nuit.
          </p>
          <h3>Ce que le modèle ne voit pas</h3>
          <p>
            Il connaît tout à l'avance, alors que le capitaine découvre la glace et la météo du jour. Les milles gagnés sont donc un gain possible, pas une erreur du vrai voyage, qui proposait aussi du camping, du kayak et de l'alpinisme. Le carburant est une estimation. Les espèces viennent des fiches officielles, pas de ce que les passagers ont vu.
          </p>
          <p>
            <a href="https://github.com/Mazzez/cap-antarctique/blob/main/modele/MODELE.md">Formules, hypothèses et vérifications</a>
          </p>
        </section>
      </main>

      <footer>
        <p>Projet de recherche opérationnelle, ESSAI, 2026-2027. Mazzez Mohamed Amine. Réalisé avec l'aide de Claude (Anthropic).</p>
        <p>
          Trait de côte : <a href="https://www.add.scar.org">SCAR Antarctic Digital Database</a>. Sites : <a href="https://www.ats.aq/devAS/Ats/VisitorSiteGuidelines?lang=e">Secrétariat du Traité sur l'Antarctique</a>. Vent : <a href="https://power.larc.nasa.gov/">NASA POWER</a>. Vrai voyage : <a href="https://oceanwide-expeditions.com/trip-log/pla25-26-trip-log-antarctica-basecamp">Oceanwide Expeditions</a>.
        </p>
      </footer>
    </>
  );
}
