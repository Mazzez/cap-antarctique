"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { COMPATIBLES, LIEUX, PROGRAMME, REMPLACANTS, VERIFIER, VOYAGES, VRAIS_VOYAGES, ZONES } from "@/lib/requetes";
import { nb } from "@/lib/format";
import { vitesseDe } from "@/lib/suite";
import type { Calcul, Compatibilite, Donnees, Plan } from "@/lib/types";
import Carte from "./Carte";
import Compromis from "./Compromis";
import FicheLieu from "./FicheLieu";
import Flotte from "./Flotte";
import Grille from "./Grille";
import Jeu, { PlacerIci } from "./Jeu";
import Navires from "./Navires";
import Requete from "./Requete";
import Suite, { EtatDuSite } from "./Suite";
import Theme from "./Theme";
import { useJeu } from "./useJeu";
import { useSuite } from "./useSuite";
import { ChoixVoyage, DetailVoyage } from "./Voyages";
import VraisVoyages from "./VraisVoyages";
import Zones from "./Zones";

const heure = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const jourHeure = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Africa/Tunis" });
const FICHES = "fiches des sites du Traité sur l'Antarctique";

type Mode = "voyages" | "vrais" | "compromis" | "navire" | "suite" | "jeu" | "flotte";

/** Les sept onglets, en deux groupes. Chacun a son adresse : on peut partager un lien, et le bouton Retour marche. */
const GROUPES: { nom: string; onglets: { mode: Mode; nom: string; adresse: string }[] }[] = [
  {
    nom: "Les résultats",
    onglets: [
      { mode: "voyages", nom: "Comparer les voyages", adresse: "#comparer-les-voyages" },
      { mode: "vrais", nom: "Cinq vrais voyages", adresse: "#cinq-vrais-voyages" },
      { mode: "compromis", nom: "Compromis et refus", adresse: "#compromis-et-refus" },
      { mode: "flotte", nom: "Plusieurs navires", adresse: "#plusieurs-navires" },
    ],
  },
  {
    nom: "À essayer",
    onglets: [
      { mode: "navire", nom: "Vérifier un navire", adresse: "#verifier-un-navire" },
      { mode: "suite", nom: "Fermer un site", adresse: "#fermer-un-site" },
      { mode: "jeu", nom: "À vous de jouer", adresse: "#a-vous-de-jouer" },
    ],
  },
];
const ONGLETS = GROUPES.flatMap((g) => g.onglets);

export default function Tableau({ donnees }: { donnees: Donnees }) {
  const routeur = useRouter();
  const [relit, relire] = useTransition();
  const { voyages, vrais, flotte, navires } = donnees;
  const reel = voyages.find((v) => v.id === "reel") ?? voyages[0];
  const base = voyages.find((v) => v.id === "choix");

  const [idVoyage, setIdVoyage] = useState((base ?? reel).id);
  const [mode, setMode] = useState<Mode>("voyages");
  const [idVrai, setIdVrai] = useState("HDS26-26");
  const [calcul, setCalcul] = useState<Calcul>("choix");
  const [idPlan, setIdPlan] = useState<string | null>(null);
  const [idFlotte, setIdFlotte] = useState("flotte-4-juste-4");
  const [lieu, setLieu] = useState<string | null>(null);
  const [idNavire, setIdNavire] = useState("plancius");
  const [jour, setJour] = useState("2025-12-31");
  const [sites, setSites] = useState<Compatibilite[] | null>(null);
  const haut = useRef<HTMLElement>(null);
  const volet = useRef<HTMLDivElement>(null);

  const voyage = voyages.find((v) => v.id === idVoyage) ?? reel;
  const navire = navires.find((n) => n.id === idNavire) ?? navires[0];

  // Pendant un voyage : le plan montré est la suite recalculée, comparée au plan prévu.
  const suite = useSuite(donnees, reel, voyage, mode === "suite");
  const enSuite = mode === "suite";
  // Pour les vrais voyages : le plan choisi, comparé à ce que le navire a fait.
  const vrai = vrais.find((v) => v.id === idVrai) ?? vrais[0];
  const enVrai = mode === "vrais";
  // Pour les compromis : le plan qui montre le plus d'espèces, sauf si le visiteur en choisit un autre.
  const enCompromis = mode === "compromis";
  const compromis = vrai.compromis.find((c) => c.id === idPlan) ?? vrai.compromis[vrai.compromis.length - 1];
  // À vous de jouer : le voyage composé par le visiteur, vérifié par le graphe.
  const enJeu = mode === "jeu";
  const jeu = useJeu(donnees, vrai, enJeu);
  // Plusieurs navires : le voyage d'un navire de la flotte, comparé à celui d'un navire seul.
  const enFlotte = mode === "flotte";
  const deFlotte = flotte.plans.find((p) => p.id === idFlotte) ?? flotte.plans[0];
  const seul = useMemo(() => ({ ...(vrais.find((v) => v.id === flotte.route) ?? vrais[0]).choix, nom: "Navire seul" }), [vrais, flotte.route]);
  const montre: Plan = enFlotte ? deFlotte : enSuite ? suite.affichee : enVrai ? vrai[calcul] : enCompromis ? compromis : enJeu ? jeu.plan : voyage;
  const compare: Plan = enFlotte ? seul : enSuite ? voyage : enCompromis ? vrai.compromis[0] : enVrai || enJeu ? vrai.reel : reel;
  // Dans la fiche d'un lieu : pourquoi le plan « même service » ne le garde pas.
  const refus = enJeu || enSuite || enCompromis ? (enCompromis ? vrai : null) : (vrais.find((v) => v.choix.id === montre.id) ?? null);
  const vueSuite = useMemo(
    () => (enSuite ? { k0: suite.situation.k0, fermes: Object.keys(suite.situation.fermetures), lemaire: suite.situation.lemaire } : null),
    [enSuite, suite.situation],
  );

  useEffect(() => {
    const arret = new AbortController();
    setSites(null);
    fetch(`/api/navire?navire=${idNavire}&jour=${jour}`, { signal: arret.signal })
      .then((r) => r.json())
      .then((r: { sites: Compatibilite[] }) => setSites(r.sites))
      .catch(() => {});
    return () => arret.abort();
  }, [idNavire, jour, donnees.luLe]);

  // L'adresse de la page dit quel onglet montrer : à l'arrivée, et quand le visiteur revient en arrière.
  // Les liens vers le bas de la page (#especes, #vent…) ne changent pas d'onglet.
  useEffect(() => {
    const lire = () => {
      const onglet = ONGLETS.find((o) => o.adresse === window.location.hash);
      if (!onglet && window.location.hash) return;
      setMode(onglet?.mode ?? "voyages");
      setLieu(null);
    };
    lire();
    window.addEventListener("hashchange", lire);
    return () => window.removeEventListener("hashchange", lire);
  }, []);

  // Un nouvel onglet se lit depuis le haut.
  useEffect(() => {
    volet.current?.scrollTo(0, 0);
    document.title = mode === "voyages" ? "Cap Antarctique" : `${ONGLETS.find((o) => o.mode === mode)!.nom} – Cap Antarctique`;
  }, [mode]);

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
  const choisirVrai = (id: string) => {
    setIdVrai(id);
    setIdPlan(null);
    setLieu(null);
  };
  const choisirPlan = (id: string) => {
    setIdPlan(id);
    setLieu(null);
  };
  const choisirFlotte = (id: string) => {
    setIdFlotte(id);
    setLieu(null);
  };
  const choisirMode = (m: Mode) => {
    setMode(m);
    setLieu(null);
    const { adresse } = ONGLETS.find((o) => o.mode === m)!;
    if (window.location.hash !== adresse) window.history.pushState(null, "", adresse);
  };
  const choisirDepuisGrille = (id: string) => {
    if (mode === "navire") choisirMode("voyages");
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
        <h1>Où débarquer en Antarctique, et dans quel ordre ?</h1>
        <p className="etat">
          {donnees.source === "neo4j" ? `Neo4j en direct, lu à ${heure.format(new Date(donnees.luLe))}` : `Copie de secours du ${jourHeure.format(new Date(donnees.luLe))} : Neo4j ne répond pas`}
          <button type="button" disabled={relit} onClick={() => relire(() => routeur.refresh())}>{relit ? "Lecture…" : "Relire la base"}</button>
        </p>
        <Theme />
      </header>

      <main>
        <section className="console" ref={haut} aria-label="Carte et voyages">
          <nav className="onglets" aria-label="Que voulez-vous voir ?">
            {GROUPES.map((g) => (
              <div key={g.nom} className="groupe" role="group" aria-label={g.nom}>
                <p>{g.nom}</p>
                <div>
                  {g.onglets.map((o) => (
                    <button key={o.mode} type="button" aria-pressed={mode === o.mode} onClick={() => choisirMode(o.mode)}>{o.nom}</button>
                  ))}
                </div>
              </div>
            ))}
          </nav>
          <Carte donnees={donnees} voyage={montre} reel={compare} mode={mode} autreRoute={enFlotte ? "Navire seul" : enSuite ? "Plan prévu" : enCompromis ? "Le plus court" : "Vrai voyage"} soucis={enJeu ? (jeu.avis?.escales ?? []).filter((a) => a.souci).map((a) => a.lieu) : []} sites={sites ?? []} suite={vueSuite} choisi={lieu} onChoisir={setLieu} />
          <div className="volet" ref={volet}>
            <p className="intro">
              {enFlotte
                ? "Un site n'accueille qu'un navire à la fois. Si plusieurs navires partent le même jour, qui fait le détour ? Réserver chacun son tour, ou faire un plan commun : voici ce que chaque navire y gagne ou y perd."
                : enSuite
                ? "En plein voyage, la glace, le vent ou un autre navire ferme un site. Le graphe donne les sites encore permis, le solveur refait la suite. Changez une escale dans la colonne « Prévu »."
                : enCompromis
                ? "Voir une espèce de plus demande parfois un détour. Pour chaque nombre d'espèces, le modèle cherche le voyage le plus court. Il explique aussi chaque site refusé : une règle, ou trop de milles."
                : enJeu
                ? "Composez votre voyage, une escale par demi-journée. Le graphe vérifie les règles et les temps de mer. Ferez-vous plus court que le vrai navire, sans rien perdre ?"
                : enVrai
                ? "Le modèle a été réglé sur un seul voyage du Plancius. Tient-il pour les autres ? Les mêmes réglages sont appliqués ici à cinq vrais voyages de la saison 2025-2026, faits par trois navires."
                : mode === "navire"
                ? "Choisissez un navire et une date. Le graphe lit les règles de chaque site et donne ceux où le navire peut débarquer ce jour-là, avec la règle en cause pour les autres."
                : "Une croisière d'expédition choisit une escale par demi-journée, pendant une semaine. Le modèle cherche la route la plus courte qui offre au moins autant que le vrai voyage."}
            </p>
            {mode === "voyages" && <ChoixVoyage voyages={voyages} reel={reel} choisi={voyage} onChoisir={choisirVoyage} />}
            {lieu ? (
              <FicheLieu id={lieu} donnees={donnees} voyage={montre} refus={refus?.refus.find((r) => r.id === lieu)} onFermer={() => setLieu(null)} action={enSuite ? <EtatDuSite id={lieu} donnees={donnees} suite={suite} /> : enJeu && <PlacerIci id={lieu} donnees={donnees} jeu={jeu} />} />
            ) : mode === "voyages" ? (
              <DetailVoyage voyage={voyage} reel={reel} base={base} onLieu={setLieu} />
            ) : enVrai ? (
              <VraisVoyages vrais={vrais} lieux={donnees.lieux} choisi={vrai} onChoisir={choisirVrai} calcul={calcul} onCalcul={setCalcul} vitesse={vitesseDe(donnees, vrai.reel.navire)} />
            ) : enFlotte ? (
              <Flotte flotte={flotte} seul={seul} plan={deFlotte} onPlan={choisirFlotte} />
            ) : enCompromis ? (
              <Compromis vrais={vrais} choisi={vrai} onChoisir={choisirVrai} plan={compromis} onPlan={choisirPlan} especes={donnees.especes} onLieu={setLieu} />
            ) : enJeu ? (
              <Jeu donnees={donnees} vrais={vrais} jeu={jeu} onChoisir={choisirVrai} onLieu={setLieu} />
            ) : enSuite ? (
              <Suite donnees={donnees} reel={reel} suite={suite} onVoyage={choisirVoyage} onLieu={setLieu} />
            ) : (
              <Navires navires={navires} navire={navire} onNavire={setIdNavire} jour={jour} onJour={setJour} sites={sites} onLieu={setLieu} />
            )}
            {lieu ? (
              <Requete source={`${FICHES} ; vent : NASA POWER`} cypher={LIEUX} />
            ) : mode === "voyages" ? (
              <Requete source="modèle du projet, écrit dans Neo4j ; journal de bord PLA25-26 (Oceanwide Expeditions) ; trait de côte du SCAR" cypher={VOYAGES} />
            ) : enVrai ? (
              <Requete source="cinq journaux de bord (Oceanwide Expeditions) ; modèle du projet, écrit dans Neo4j ; trait de côte du SCAR" cypher={VRAIS_VOYAGES} />
            ) : enCompromis || enFlotte ? null : enJeu ? (
              <Requete source={`${FICHES} ; distances en mer calculées sur le trait de côte du SCAR ; journaux de bord (Oceanwide Expeditions)`} cypher={VERIFIER} />
            ) : enSuite ? (
              <Requete source={`${FICHES} ; distances en mer calculées sur le trait de côte du SCAR ; solveur HiGHS (Université d'Édimbourg)`} cypher={REMPLACANTS} />
            ) : (
              <Requete source={`${FICHES} ; fiches des navires (Oceanwide Expeditions, HX)`} cypher={COMPATIBLES} />
            )}
          </div>
        </section>

        <nav className="plus-bas" aria-label="Suite de la page">
          <span>Plus bas dans la page :</span>
          <a href="#especes">les espèces, jour par jour</a>
          <a href="#vent">le vent</a>
          <a href="#methode">la méthode</a>
          <a href="#limites">les limites</a>
        </nav>

        <section className="bande" id="especes" aria-label="Programme et espèces">
          <Grille donnees={donnees} voyage={montre} reel={compare} repere={enFlotte ? "du voyage d'un navire seul" : enSuite ? "du plan prévu" : enCompromis ? "du plan le plus court" : "du vrai voyage"} suite={vueSuite} choisi={lieu} onLieu={choisirDepuisGrille} />
          <Requete source={`${FICHES}, rubrique « Flora and fauna »`} cypher={PROGRAMME} />
        </section>

        <section className="bande etroite" id="vent" aria-label="Zones sensibles">
          <Zones zones={donnees.zones} />
          <Requete source={`NASA POWER, vent maximal du jour, du 28 décembre au 12 janvier de 11 saisons ; règles : ${FICHES}, IAATO`} cypher={ZONES} />
        </section>

        <section className="bande etroite methode" id="methode">
          <h2>Comment le plan est calculé</h2>
          <p>
            Neo4j donne les sites permis au navire, leurs espèces et les distances en mer. Le solveur OR-Tools choisit ensuite les escales et leur ordre pour faire le moins de milles possible. Il garde au moins autant d'espèces, de débarquements et de monuments que le vrai voyage, et les mêmes sorties en zodiac.
          </p>
          <p>
            Le navire avance à 10 nœuds au plus, limite fixée pour protéger les baleines. Il dispose de 3 heures de mer à midi et de 15 heures la nuit.
          </p>
          <h3>Sur cinq vrais voyages</h3>
          <p>
            Le modèle a été réglé sur un seul voyage, celui du Plancius. Il est ensuite appliqué à quatre autres, sans changer ses réglages : vitesse, horaires et marge de 10 %. Chaque plan offre le même service que le vrai voyage : autant de débarquements, d'espèces, de monuments et de demi-journées occupées, les mêmes sorties en zodiac, et la même date de retour.
          </p>
          <p>
            La comparaison a montré une promesse que le modèle ne connaissait pas : poser le pied sur le continent, et pas seulement sur des îles. Les cinq vrais voyages la tiennent, trois plans l'oubliaient. Elle fait maintenant partie du service, pour 2 milles de plus en tout.
          </p>
          <p>
            Les sites de débarquement permis changent avec le navire et la date : Hannah Point, déconseillé jusqu'au 15 janvier, s'ouvre aux deux derniers voyages. Les lieux du vrai voyage restent au choix, même sans fiche officielle. Un trajet que le navire a vraiment fait reste permis, même s'il dépasse la règle de temps.
          </p>
          <h3>Une espèce ou un site de plus</h3>
          <p>
            Pour chaque nombre d'espèces, le solveur cherche le voyage le plus court, avec les mêmes promesses pour le reste : c'est la méthode ε-contrainte. Pour chaque site laissé de côté, le calcul impose le site et compte les milles ajoutés. Chaque site est imposé seul : ces milles ne s'additionnent pas. Un second calcul, sans solveur, passe en revue tous les voyages possibles et trouve les mêmes milles.
          </p>
          <h3>Plusieurs navires le même jour</h3>
          <p>
            Le programme écrit d'abord la liste de tous les voyages possibles d'un navire : ils sont {nb(flotte.voyagesPossibles)}, pour les dates et les promesses du Hondius. Chacun réserve ses créneaux, c'est-à-dire un site pendant une demi-journée. Le solveur HiGHS choisit ensuite un voyage par navire, sans créneau en commun. Les lieux de simple sortie en zodiac, sans fiche officielle, se partagent.
          </p>
          <p>
            Le plan commun cherche d'abord à réduire le plus grand détour, puis le total. Toutes les réponses sont prouvées. En vrai, les navires n'ont pas tous les mêmes dates : dans nos cinq vrais voyages, aucun ne gêne un autre.
          </p>
          <h3>Quand un site ferme</h3>
          <p>
            Les escales déjà faites ne bougent plus. Le solveur HiGHS, qui tourne dans votre navigateur, refait la suite avec les mêmes règles. S'il ne peut pas tout garder, il perd le moins de choses possible. Sur 100 cas tirés au hasard, il donne la même réponse qu'OR-Tools.
          </p>
          <p>
            Cela arrive vraiment : le 1er janvier 2026, la glace du chenal Lemaire a ralenti le Plancius, et le débarquement de l'après-midi a été perdu.
          </p>
          <h3 id="limites">Ce que le modèle ne voit pas</h3>
          <p>
            Il connaît tout à l'avance, alors que le capitaine découvre la glace et la météo du jour. Pour un navire seul, il suppose aussi que chaque site est libre, alors que les navires réservent leurs créneaux. Il ne compte pas non plus la beauté d'un lieu : il n'a jamais choisi Neko Harbour, dont la fiche officielle cite d'abord les glaciers. Y aller coûterait pourtant de 1,6 à 10,4 milles seulement. Les milles gagnés sont donc un gain possible, pas une erreur du vrai voyage, qui proposait aussi du camping, du kayak et de l'alpinisme. Le carburant est une estimation. Les espèces viennent des fiches officielles, pas de ce que les passagers ont vu.
          </p>
          <p>
            <a href="https://github.com/Mazzez/cap-antarctique/blob/main/modele/MODELE.md">Formules, hypothèses et vérifications</a>
          </p>
        </section>
      </main>

      <footer>
        <p>Projet de recherche opérationnelle, ESSAI, 2026-2027. Mazzez Mohamed Amine. Réalisé avec l'aide de Claude (Anthropic).</p>
        <p>
          Trait de côte : <a href="https://www.add.scar.org">SCAR Antarctic Digital Database</a>, et <a href="https://www.naturalearthdata.com">Natural Earth</a> au loin. Sites : <a href="https://www.ats.aq/devAS/Ats/VisitorSiteGuidelines?lang=e">Secrétariat du Traité sur l'Antarctique</a>. Vent : <a href="https://power.larc.nasa.gov/">NASA POWER</a>. Vrais voyages : journaux de bord d'<a href="https://oceanwide-expeditions.com/trip-log/pla25-26-trip-log-antarctica-basecamp">Oceanwide Expeditions</a>.
        </p>
      </footer>
    </>
  );
}
