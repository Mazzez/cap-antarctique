"use client";

import { Fragment, useEffect, useState } from "react";
import { dateCourte, ecart1fixe, enPhrase, enumerer, nb1, nb1fixe, nomCourt, pluriel } from "@/lib/format";
import { assembler, dateDe, encadrer, rang, type Cause } from "@/lib/suite";
import type { Donnees, Remplacant, Voyage } from "@/lib/types";
import type { Reponse, Suite as EtatSuite } from "./useSuite";

const CAUSES: { id: Cause; nom: string }[] = [
  { id: "glace", nom: "Glace" },
  { id: "vent", nom: "Vent fort" },
  { id: "navire", nom: "Autre navire" },
];

const moment = (k: number) => (k % 2 ? "matin" : "après-midi");
const a1 = (v: Voyage, k: number) => v.escales.filter((e) => rang(v, e) === k);

const enMilles = (x: number) => pluriel(Math.round(10 * Math.abs(x)) / 10, "mille", nb1);

/** Ce qu'un plan perd par rapport au plan prévu, en mots. */
function pertes(prevu: Voyage, v: Voyage, noms: Map<string, string>): string[] {
  const especes = prevu.especes.filter((e) => !v.especes.includes(e)).map((e) => enPhrase(noms.get(e)!));
  const escales = prevu.escales.length - v.escales.length;
  const monuments = prevu.monuments - v.monuments;
  return [
    ...(escales > 0 ? [pluriel(escales, "escale")] : []),
    ...(prevu.nbEspeces > v.nbEspeces ? [`${pluriel(prevu.nbEspeces - v.nbEspeces, "espèce")}${especes.length <= 2 ? ` (${enumerer(especes)})` : ""}`] : []),
    ...(monuments > 0 ? [pluriel(monuments, "monument")] : []),
  ];
}

/** La réponse en une ou deux phrases. */
function conclure(prevu: Voyage, suite: EtatSuite, noms: Map<string, string>): string {
  const { garder, court } = suite.reponses;
  const g = garder.voyage;
  if (suite.erreur) return "Le solveur n'a pas pu répondre.";
  if (!g) return "Calcul de la suite…";
  const dg = g.milles - prevu.milles;
  const libre = !suite.situation.lemaire && Object.keys(suite.situation.fermetures).length === 0;
  if (libre) return dg > -0.05 ? "Rien n'est fermé : à service égal, le plan prévu reste le plus court." : `Rien n'est fermé, mais le solveur trouve ${enMilles(dg)} de moins.`;
  const perdu = pertes(prevu, g, noms);
  // Une sortie en zodiac n'a pas de remplaçant : le solveur la compense par un débarquement.
  const zodiac = perdu.length === 0 && prevu.sorties > g.sorties ? ` ${pluriel(prevu.sorties - g.sorties, "sortie")} en zodiac ${prevu.sorties - g.sorties > 1 ? "deviennent des débarquements" : "devient un débarquement"}.` : "";
  const debut = perdu.length
    ? `Impossible de tout garder : il manque ${enumerer(perdu)}. La meilleure suite ${dg > 0.05 ? `coûte ${enMilles(dg)} de plus` : dg < -0.05 ? `fait ${enMilles(dg)} de moins` : "fait autant de milles"}.`
    : dg > 0.05
      ? `Tout garder coûte ${enMilles(dg)} de plus.`
      : dg < -0.05
        ? `Tout est gardé, avec ${enMilles(dg)} de moins.`
        : "Tout est gardé, sans un mille de plus.";
  const premiere = debut + zodiac;
  const c = court?.voyage;
  if (!c || c.milles > g.milles - 0.05) return premiere;
  const dc = c.milles - prevu.milles;
  const accepte = pertes(prevu, c, noms);
  if (!accepte.length) return premiere;
  return `${premiere} Accepter de perdre ${enumerer(accepte)} ${dc > 0.05 ? `ramène ce coût à ${enMilles(dc)}` : dc < -0.05 ? `fait gagner ${enMilles(dc)}` : "ne coûte aucun mille"}.`;
}

function Escales({ v, k, prevu, onLieu }: { v: Voyage | null; k: number; prevu: Voyage; onLieu: (id: string) => void }) {
  if (!v) return <span className="attente">…</span>;
  const ici = a1(v, k);
  if (!ici.length) return <span className="libre">{k > rang(v, v.escales[v.escales.length - 1]) ? "retour" : "en mer"}</span>;
  return ici.map((e) => {
    const avant = prevu.escales.find((x) => x.lieu === e.lieu);
    const change = !avant ? "nouveau" : rang(prevu, avant) !== k ? "déplacé" : null;
    return (
      <span key={e.lieu} className={change === "nouveau" ? "escale-suite nouveau" : "escale-suite"}>
        <button type="button" onClick={() => onLieu(e.lieu)}>{nomCourt(e.nom)}</button>
        {change && <small>{change}</small>}
      </span>
    );
  });
}

/** Les sites permis qui peuvent remplacer une escale fermée, lus dans le graphe. */
function Remplacants({ donnees, reel, suite, ferme, ouvert }: { donnees: Donnees; reel: Voyage; suite: EtatSuite; ferme: string; ouvert: boolean }) {
  const { situation } = suite;
  const [sites, setSites] = useState<Remplacant[] | null>(null);
  const escale = situation.voyage.escales.find((e) => e.lieu === ferme)!;
  const q = encadrer(donnees, reel, situation, ferme);
  const adresse = `/api/remplacants?${new URLSearchParams({
    voyage: q.voyage,
    ferme: q.ferme,
    avant: q.avant,
    apres: q.apres,
    porteeAvant: String(q.porteeAvant),
    porteeApres: String(q.porteeApres),
    fermes: q.fermes.join(","),
    lemaire: situation.lemaire ? "ferme" : "ouvert",
  })}`;
  useEffect(() => {
    const arret = new AbortController();
    fetch(adresse, { signal: arret.signal })
      .then((r) => r.json())
      .then((r: { sites?: Remplacant[] }) => setSites(r.sites ?? []))
      .catch(() => {});
    return () => arret.abort();
  }, [adresse]);

  // Le graphe remplace une escale ; le solveur peut aussi changer les autres. Fait-il mieux, à service au moins égal ?
  const direct = sites?.[0] && assembler(donnees, situation, suite.prevues.map((e): [number, string] => [rang(situation.voyage, e), e.lieu === ferme ? sites[0].id : e.lieu]), "", "");
  const mieux = direct && Object.keys(situation.fermetures).length === 1 && !situation.lemaire
    ? [suite.reponses.garder.voyage, suite.reponses.court?.voyage]
        .filter((v) => v && v.escales.length >= direct.escales.length && v.nbEspeces >= direct.nbEspeces && v.monuments >= direct.monuments && v.milles < direct.milles - 0.05)
        .sort((a, b) => a!.milles - b!.milles)[0]
    : null;
  const detour = (v: Voyage) => v.milles - situation.voyage.milles;

  return (
    <details open={ouvert}>
      <summary><h3>Remplacer seulement {nomCourt(escale.nom)}, le {dateCourte(escale.date)} {escale.moment}</h3></summary>
      {!sites ? (
        <p>Lecture du graphe…</p>
      ) : sites.length === 0 ? (
        <p>Le graphe ne trouve aucun site permis assez proche. Il faut changer d'autres escales : c'est le travail du solveur.</p>
      ) : (
        <table className="remplacants">
          <thead>
            <tr>
              <th scope="col">Site permis</th>
              <th scope="col">Détour</th>
              <th scope="col">Espèces perdues</th>
              <th scope="col">Gagnées</th>
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => (
              <tr key={s.id}>
                <th scope="row">{nomCourt(s.nom)}</th>
                <td>{ecart1fixe(s.detour)}</td>
                <td>{s.perdues.join(", ") || "aucune"}</td>
                <td>{s.gagnees.join(", ") || "aucune"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {direct && mieux && detour(mieux) > 0 && (
        <p>
          Le solveur fait mieux que {nomCourt(sites![0].nom)} : {enMilles(detour(mieux))} au lieu de {enMilles(detour(direct))}, car il change aussi d'autres escales.
        </p>
      )}
    </details>
  );
}

/** Dans la fiche d'un lieu : l'ouvrir ou le fermer pour la suite du voyage. */
export function EtatDuSite({ id, donnees, suite }: { id: string; donnees: Donnees; suite: EtatSuite }) {
  const { voyage, k0, fermetures } = suite.situation;
  const escale = voyage.escales.find((e) => e.lieu === id);
  const site = donnees.lieux.find((l) => l.id === id)?.type === "site";
  if (escale ? rang(voyage, escale) <= k0 : !site) return null;
  return (
    <div className="reglages">
      <label>
        Pour la suite du voyage
        <select value={fermetures[id] ?? ""} onChange={(e) => suite.fermer(id, (e.target.value || null) as Cause | null)}>
          <option value="">Ouvert</option>
          {CAUSES.filter((c) => escale || c.id === "glace").map((c) => <option key={c.id} value={c.id}>Fermé : {c.nom.toLowerCase()}</option>)}
        </select>
      </label>
    </div>
  );
}

export default function Suite({
  donnees, reel, suite, onVoyage, onLieu,
}: {
  donnees: Donnees;
  reel: Voyage;
  suite: EtatSuite;
  onVoyage: (id: string) => void;
  onLieu: (id: string) => void;
}) {
  const { situation, reponses, regle } = suite;
  const { voyage: prevu, k0, fermetures, lemaire } = situation;
  const noms = new Map(donnees.especes.map((e) => [e.id, e.nom]));
  const lieux = new Map(donnees.lieux.map((l) => [l.id, l]));
  const colonnes = [
    { id: "garder" as const, nom: "Tout garder", r: reponses.garder },
    ...(reponses.court ? [{ id: "court" as const, nom: "Au plus court", r: reponses.court }] : []),
  ];
  const fin = Math.max(rang(reel, reel.escales[reel.escales.length - 1]), rang(prevu, prevu.escales[prevu.escales.length - 1]));
  const demiJournees = Array.from({ length: fin - k0 }, (_, i) => k0 + 1 + i);
  const prevus = new Set(prevu.escales.map((e) => e.lieu));
  const autres = donnees.lieux.filter((l) => l.type === "site" && !prevus.has(l.id)).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const autresFermes = Object.keys(fermetures).filter((id) => !prevus.has(id));
  const fermees = suite.prevues.filter((e) => fermetures[e.lieu]);
  const peutFermer = donnees.distances.some((d) => d.sansLemaire !== null);

  const cellule = (r: Reponse, f: (v: Voyage) => React.ReactNode) => (r.voyage ? f(r.voyage) : <span className="attente">…</span>);
  const lignes: { nom: string; prevu: string; f: (v: Voyage) => React.ReactNode }[] = [
    { nom: "Milles", prevu: nb1fixe(prevu.milles), f: (v) => <>{nb1fixe(v.milles)} <small>{ecart1fixe(v.milles - prevu.milles)}</small></> },
    { nom: "Carburant", prevu: `${nb1fixe(prevu.carburant)} t`, f: (v) => `${nb1fixe(v.carburant)} t` },
    {
      nom: "Espèces",
      prevu: String(prevu.nbEspeces),
      f: (v) => {
        const perdues = prevu.especes.filter((e) => !v.especes.includes(e)).map((e) => noms.get(e)!);
        const gagnees = v.especes.filter((e) => !prevu.especes.includes(e)).map((e) => noms.get(e)!);
        return (
          <>
            {v.nbEspeces}
            {perdues.length > 0 && <small className="perte">sans {enumerer(perdues.map(enPhrase))}</small>}
            {gagnees.length > 0 && <small>avec {enumerer(gagnees.map(enPhrase))}</small>}
          </>
        );
      },
    },
    { nom: "Débarq.", prevu: String(prevu.debarquements), f: (v) => v.debarquements },
    { nom: "Zodiac", prevu: String(prevu.sorties), f: (v) => v.sorties },
    { nom: "Monuments", prevu: String(prevu.monuments), f: (v) => v.monuments },
  ];
  const s = suite.sansRecalcul;
  const perduSans = pertes(prevu, s, noms);
  const secondes = colonnes.reduce((t, c) => t + c.r.secondes, 0);
  const enCours = colonnes.some((c) => c.r.enCours);
  const etat = suite.erreur
    ? "HiGHS s'est arrêté avant la fin. Changez une option pour relancer le calcul."
    : enCours
      ? `HiGHS cherche dans votre navigateur, ${pluriel(demiJournees.length, "demi-journée")} à replanifier.${demiJournees.length > 8 ? " Cela peut prendre une minute." : ""}`
      : `Optimum ${colonnes.every((c) => c.r.prouve) ? "prouvé" : "non prouvé"} par le solveur HiGHS, dans votre navigateur, en ${nb1(Math.max(0.1, secondes))} s.`;
  const plan = (v: Voyage | null | undefined) => v?.escales.map((e) => `${e.date} ${e.moment} ${e.lieu}`).join();
  const memePlan = !!reponses.garder.voyage && plan(reponses.garder.voyage) === plan(reponses.court?.voyage);

  return (
    <div className="detail">
      <div className="reglages deux">
        <label>
          Voyage en cours
          <select value={prevu.id} onChange={(e) => onVoyage(e.target.value)}>
            {donnees.voyages.map((v) => <option key={v.id} value={v.id}>{v.nom}</option>)}
          </select>
        </label>
        <label>
          Escale en cours
          <select value={k0} onChange={(e) => suite.choisirEscale(Number(e.target.value))}>
            {suite.escales.map((k) => (
              <option key={k} value={k}>{dateCourte(dateDe(prevu, k))} {moment(k)}, {a1(prevu, k).map((e) => nomCourt(e.nom)).join(" et ")}</option>
            ))}
          </select>
        </label>
      </div>

      <p className="reponse" aria-live="polite">{conclure(prevu, suite, noms)}</p>

      <table className="suite">
        <caption className="cache">La suite prévue et les suites recalculées, par demi-journée</caption>
        <thead>
          <tr>
            <td />
            <th scope="col">Prévu</th>
            {colonnes.map((c) => (
              <th key={c.id} scope="col" className={c.id === regle ? "choisi" : undefined}>
                <label>
                  <input type="radio" name="suite" checked={c.id === regle} onChange={() => suite.choisirRegle(c.id)} />
                  {c.nom}
                </label>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {demiJournees.map((k) => (
            <tr key={k}>
              <th scope="row">{dateCourte(dateDe(prevu, k))}<small>{moment(k)}</small></th>
              <td>
                {a1(prevu, k).map((e) => (
                  <span key={e.lieu} className={fermetures[e.lieu] ? "escale-suite ferme" : "escale-suite"}>
                    <button type="button" onClick={() => onLieu(e.lieu)}>{nomCourt(e.nom)}</button>
                    <select aria-label={`${nomCourt(e.nom)} : ouvert ou fermé ?`} value={fermetures[e.lieu] ?? ""} onChange={(x) => suite.fermer(e.lieu, (x.target.value || null) as Cause | null)}>
                      <option value="">Ouvert</option>
                      {CAUSES.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
                    </select>
                  </span>
                ))}
                {a1(prevu, k).length === 0 && <span className="libre">retour</span>}
              </td>
              {colonnes.map((c) => (
                <td key={c.id} className={c.id === regle ? "choisi" : undefined}>
                  <Escales v={c.r.voyage} k={k} prevu={prevu} onLieu={onLieu} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tbody className="bilan">
          {lignes.map((l) => (
            <tr key={l.nom}>
              <th scope="row">{l.nom}</th>
              <td>{l.prevu}</td>
              {colonnes.map((c) => <td key={c.id} className={c.id === regle ? "choisi" : undefined}>{cellule(c.r, l.f)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>

      <p className="note">
        « Tout garder » : autant d'escales, d'espèces et de monuments que prévu.
        {reponses.court && " « Au plus court » : seulement autant que le vrai voyage."}
        {memePlan && " Ici, c'est le même plan."}
      </p>
      <p className="note">
        {etat}
        {!suite.erreur && perduSans.length > 0 && ` Sans recalcul, le voyage perdrait ${enumerer(perduSans)}.`}
      </p>

      <div className="reglages deux">
        <label>
          Fermer aussi un site non prévu
          <select value="" onChange={(e) => e.target.value && suite.fermer(e.target.value, "glace")}>
            <option value="">Choisir un site</option>
            {autres.filter((l) => !fermetures[l.id]).map((l) => <option key={l.id} value={l.id}>{nomCourt(l.nom)}</option>)}
          </select>
        </label>
        {peutFermer && (
          <label className="cocher">
            <input type="checkbox" checked={lemaire} onChange={(e) => suite.choisirLemaire(e.target.checked)} />
            Chenal Lemaire fermé par la glace
          </label>
        )}
      </div>
      {autresFermes.length > 0 && (
        <p>
          Fermés aussi :{" "}
          {autresFermes.map((id, i) => (
            <Fragment key={id}>
              {i > 0 && ", "}
              {nomCourt(lieux.get(id)?.nom ?? id)} <button type="button" className="lien" onClick={() => suite.fermer(id, null)}>rouvrir</button>
            </Fragment>
          ))}
        </p>
      )}
      <p className="note">
        La glace ferme un site jusqu'à la fin du voyage, le vent fort toute la journée prévue, un autre navire pendant la demi-journée prévue.
      </p>

      {fermees.map((e) => <Remplacants key={e.lieu} donnees={donnees} reel={reel} suite={suite} ferme={e.lieu} ouvert={fermees.length === 1} />)}
    </div>
  );
}
