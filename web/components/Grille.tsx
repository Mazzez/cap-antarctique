import { alertes } from "@/lib/alertes";
import { dateCourte, demiJournee, nomCourt, premierJour } from "@/lib/format";
import type { Donnees, Escale, Plan } from "@/lib/types";

const GROUPES = [
  { id: "manchot", nom: "Manchots" },
  { id: "phoque", nom: "Phoques" },
  { id: "oiseau", nom: "Oiseaux" },
];

/** Range les escales d'un voyage par demi-journée. */
function parDemiJournee(v: Plan): Map<number, Escale[]> {
  const m = new Map<number, Escale[]>();
  for (const e of v.escales) {
    const k = demiJournee(e, premierJour(v));
    m.set(k, [...(m.get(k) ?? []), e]);
  }
  return m;
}

export default function Grille({
  donnees, voyage, reel, repere = "du vrai voyage", suite = null, choisi, onLieu,
}: {
  donnees: Donnees;
  voyage: Plan;
  reel: Plan; // le voyage de comparaison
  repere?: string;
  suite?: { k0: number; fermes: string[] } | null;
  choisi: string | null;
  onLieu: (id: string) => void;
}) {
  const plan = parDemiJournee(voyage);
  const vrai = parDemiJournee(reel);
  const nombre = Math.max(...vrai.keys(), ...plan.keys());
  const colonnes = Array.from({ length: nombre }, (_, i) => i + 1);
  const premier = Date.parse(premierJour(voyage));
  const jours = Array.from({ length: Math.ceil(nombre / 2) }, (_, i) => new Date(premier + i * 86_400_000).toISOString().slice(0, 10));
  const colonneChoisie = voyage.escales.find((e) => e.lieu === choisi);
  const kChoisi = colonneChoisie ? demiJournee(colonneChoisie, premierJour(voyage)) : 0;
  const lieux = new Map(donnees.lieux.map((l) => [l.id, l]));

  const presence = (espece: string, k: number) => {
    const p = (plan.get(k) ?? []).flatMap((e) => lieux.get(e.lieu)?.especes ?? []).filter((x) => x.id === espece && x.presence !== "possible");
    return p.some((x) => x.presence === "reproduction") ? "reproduction" : p.length ? "repos" : null;
  };
  const regulieres = new Set(donnees.lieux.flatMap((l) => l.especes.filter((e) => e.presence !== "possible").map((e) => e.id)));
  const lignes = donnees.especes
    .filter((e) => regulieres.has(e.id))
    .map((e) => ({ ...e, cases: colonnes.map((k) => presence(e.id, k)) }))
    .map((e) => ({ ...e, chances: e.cases.filter(Boolean).length }))
    .sort((a, b) => b.chances - a.chances || a.nom.localeCompare(b.nom, "fr"));
  const vues = lignes.filter((l) => l.chances > 0);
  const fragiles = vues.filter((l) => l.chances === 1);

  const k0 = suite?.k0 ?? 0;
  const etat = (k: number, vise: boolean) => (vise ? "vise" : k <= k0 ? "fait" : undefined);
  const ferme = (e: Escale, k: number) => k > k0 && !!suite?.fermes.includes(e.lieu);

  const programme = (m: Map<number, Escale[]>, actif: boolean) =>
    colonnes.map((k) => (
      <td key={k} className={etat(k, k === kChoisi && actif)}>
        {(m.get(k) ?? []).map((e) => (
          <button key={e.lieu} type="button" className={`case ${e.activite === "zodiac" ? "zodiac" : "debarquement"}${!actif && ferme(e, k) ? " ferme" : ""}`} aria-pressed={e.lieu === choisi} onClick={() => onLieu(e.lieu)}>
            <i aria-hidden="true" />
            <span>{nomCourt(e.nom)}<span className="cache">, {e.activite}{!actif && ferme(e, k) && ", fermé"}</span></span>
            {actif && alertes(e).length > 0 && <b title={alertes(e).join(", ")}>!<span className="cache"> à prévoir : {alertes(e).join(", ")}</span></b>}
          </button>
        ))}
      </td>
    ));

  return (
    <>
      <h2 id="titre-grille">
        {vues.length > 1 ? `${vues.length} espèces possibles` : vues.length ? "Une espèce possible" : "Aucune espèce pour l'instant"}{fragiles.length > 0 && `, dont ${fragiles.length} pendant une seule demi-journée`}
      </h2>
      <p className="lire">
        Chaque colonne est une demi-journée. Un point plein : l'espèce se reproduit à cette escale. Un cercle : elle s'y repose.
        {k0 > 0 && " Les colonnes grises sont déjà faites."}
      </p>
      <div className="defile" tabIndex={0} role="region" aria-labelledby="titre-grille">
        <table className="grille" aria-labelledby="titre-grille">
        <colgroup>
          <col className="tete" />
          {colonnes.map((k) => <col key={k} />)}
          <col className="fin" />
        </colgroup>
        <thead>
          <tr>
            <td />
            {jours.map((j, i) => <th key={j} scope="colgroup" colSpan={Math.min(2, nombre - 2 * i)}>{dateCourte(j)}</th>)}
            <td />
          </tr>
          <tr className="moments">
            <td />
            {colonnes.map((k) => <th key={k} scope="col" className={etat(k, false)}>{k % 2 ? "matin" : "après-midi"}</th>)}
            <th scope="col">Chances</th>
          </tr>
        </thead>
        <tbody>
          {voyage.id !== reel.id && (
            <tr className="programme reel">
              <th scope="row">{reel.nom}{suite && <small>plan prévu</small>}{premierJour(reel) !== premierJour(voyage) && <small>dès le {dateCourte(premierJour(reel))}</small>}</th>
              {programme(vrai, false)}
              <td />
            </tr>
          )}
          <tr className="programme">
            <th scope="row">{voyage.nom}</th>
            {programme(plan, true)}
            <td />
          </tr>
        </tbody>
        {GROUPES.map((g) => (
          <tbody key={g.id} className="especes">
            <tr className="groupe"><th scope="rowgroup" colSpan={nombre + 2}>{g.nom}</th></tr>
            {lignes.filter((l) => l.groupe === g.id).map((l) => (
              <tr key={l.id} className={l.chances === 0 ? "absente" : l.chances === 1 ? "fragile" : undefined}>
                <th scope="row">{l.nom}{l.chances > 0 && !reel.especes.includes(l.id) && <small>absente {repere}</small>}</th>
                {l.cases.map((c, i) => (
                  <td key={i} className={etat(i + 1, i + 1 === kChoisi)}>
                    {c && <i className={c}><span className="cache">{c === "reproduction" ? "se reproduit" : "se repose"}</span></i>}
                  </td>
                ))}
                <td>{l.chances || "aucune"}</td>
              </tr>
            ))}
          </tbody>
        ))}
        </table>
      </div>
    </>
  );
}
