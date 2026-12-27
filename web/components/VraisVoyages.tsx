import { dateCourte, demiJournee, ecart1fixe, enumerer, nb, nb1, nb1fixe, nomCourt, pluriel } from "@/lib/format";
import { portee } from "@/lib/solveur";
import type { Calcul, Lieu, Plan, PlanCompare, VraiVoyage } from "@/lib/types";

const CALCULS: { id: Calcul; nom: string }[] = [
  { id: "ordre", nom: "Meilleur ordre" },
  { id: "choix", nom: "Sites au choix" },
];

/** « M/V Plancius » devient « Plancius ». */
export const navireCourt = (v: VraiVoyage) => v.nomNavire.split(" ").slice(1).join(" ");
export const dates = (v: VraiVoyage) => `${dateCourte(v.debut)} – ${dateCourte(v.fin)}`;
const pourCent = (x: number, base: number) => `${ecart1fixe(100 * (x / base - 1))} %`;

/** Les vrais trajets d'une demi-journée à l'autre, et ceux qui tiennent dans le temps que le modèle accorde. */
function trajets(v: Plan, vitesse: number) {
  const rang = v.escales.map((e) => demiJournee(e, v.escales[0].date));
  const tous = v.escales.map((e, i) => ({ milles: e.milles, de: rang[i - 1], a: rang[i] })).filter((t) => t.a > t.de);
  return { tous: tous.length, tenus: tous.filter((t) => t.milles <= portee(t.de, t.a, vitesse)).length };
}

/** Une ligne par voyage : le vrai à droite, les deux plans du modèle à gauche, sur la même échelle. */
function Longueurs({ vrais, choisi, onChoisir }: { vrais: VraiVoyage[]; choisi: VraiVoyage; onChoisir: (id: string) => void }) {
  const toutes = vrais.flatMap((v) => [v.reel.milles, v.ordre.milles, v.choix.milles]);
  const [min, max] = [Math.min(...toutes), Math.max(...toutes)];
  const marge = 0.32 * (max - min); // de la place pour les nombres, de chaque côté
  const x = (milles: number) => `${((100 * (milles - min + marge)) / (max - min + 2 * marge)).toFixed(2)}%`;
  const reperes = Array.from({ length: 40 }, (_, i) => 50 * (i + 20)).filter((m) => m > min - marge * 0.7 && m < max + marge * 0.7);
  const grille = reperes.map((m) => <line key={m} className="repere" x1={x(m)} x2={x(m)} y1="0" y2="100%" />);

  return (
    <table className="longueurs">
      <caption className="cache">Milles du vrai voyage et des deux plans du modèle, pour chaque voyage</caption>
      <thead>
        <tr>
          <th scope="col">Voyage</th>
          <th scope="col">
            <span className="cache">Milles marins, d'Ushuaia à Ushuaia</span>
            <svg width="100%" height="18" aria-hidden="true">
              {reperes.map((m) => <text key={m} x={x(m)} y="12" textAnchor="middle">{nb(m)}</text>)}
            </svg>
          </th>
          <th scope="col">Écart</th>
        </tr>
      </thead>
      <tbody>
        {vrais.map((v) => (
          <tr key={v.id} className={v.id === choisi.id ? "choisi" : undefined} onClick={() => onChoisir(v.id)}>
            <th scope="row">
              <label>
                <input type="radio" name="vrai-voyage" checked={v.id === choisi.id} onChange={() => onChoisir(v.id)} />
                <span>{navireCourt(v)}<small>{dates(v)}</small></span>
              </label>
            </th>
            <td>
              <svg width="100%" height="46" aria-hidden="true">
                <title>{`Vrai voyage : ${nb1(v.reel.milles)} milles. Meilleur ordre : ${nb1(v.ordre.milles)}. Sites au choix : ${nb1(v.choix.milles)}.`}</title>
                <rect width="100%" height="100%" fill="transparent" />
                {grille}
                <line className="lien-points" x1={x(v.choix.milles)} x2={x(v.reel.milles)} y1="50%" y2="50%" />
                <line className="point-ordre" x1={x(v.ordre.milles)} x2={x(v.ordre.milles)} y1="11" y2="35" />
                <circle className="point-reel" cx={x(v.reel.milles)} cy="50%" r="5.5" />
                <circle className="point-choix" cx={x(v.choix.milles)} cy="50%" r="5.5" />
                <text x={x(v.choix.milles)} dx="-11" y="28" textAnchor="end">{nb(v.choix.milles)}</text>
                <text x={x(v.reel.milles)} dx="11" y="28">{nb(v.reel.milles)}</text>
              </svg>
              <span className="cache">
                vrai voyage {nb1(v.reel.milles)}, meilleur ordre {nb1(v.ordre.milles)}, sites au choix {nb1(v.choix.milles)}
              </span>
            </td>
            <td>{ecart1fixe(v.choix.milles - v.reel.milles)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Le débarquement que le modèle ajoute le plus souvent, et celui qu'il abandonne le plus souvent. */
function habitudes(vrais: VraiVoyage[], lieux: Lieu[]) {
  const compter = (id: string, plan: "reel" | "choix") => vrais.filter((v) => v[plan].escales.some((e) => e.lieu === id && e.activite === "débarquement")).length;
  const sites = lieux
    .filter((l) => l.type === "site")
    .map((l) => ({ nom: nomCourt(l.nom), reel: compter(l.id, "reel"), choix: compter(l.id, "choix"), especes: l.especes.filter((e) => e.presence !== "possible").length }))
    .sort((a, b) => b.choix - b.reel - (a.choix - a.reel));
  return { ajoute: sites[0], abandonne: sites[sites.length - 1] };
}

/** Ce que le plan change dans la liste des débarquements, en une phrase. */
function changements(v: VraiVoyage, calcul: Calcul): string {
  const noms = (de: Plan, sans: Plan) => de.escales.filter((e) => !sans.escales.some((x) => x.lieu === e.lieu)).map((e) => nomCourt(e.nom));
  const [partis, venus] = [noms(v.reel, v[calcul]), noms(v[calcul], v.reel)];
  if (!partis.length) return "Les mêmes escales que le vrai voyage, dans un autre ordre.";
  return `${enumerer(venus)} ${venus.length > 1 ? "remplacent" : "remplace"} ${enumerer(partis)}. Les autres escales restent, dans un autre ordre.`;
}

export default function VraisVoyages({
  vrais, lieux, choisi, onChoisir, calcul, onCalcul, vitesse,
}: {
  vrais: VraiVoyage[];
  lieux: Lieu[];
  choisi: VraiVoyage;
  onChoisir: (id: string) => void;
  calcul: Calcul;
  onCalcul: (c: Calcul) => void;
  vitesse: number;
}) {
  const total = (f: (v: VraiVoyage) => number) => vrais.reduce((s, v) => s + f(v), 0);
  const gains = vrais.map((v) => Math.round(v.reel.milles - v.choix.milles));
  const [reel, ordre, choix] = [total((v) => v.reel.milles), total((v) => v.ordre.milles), total((v) => v.choix.milles)];
  const avecJournal = vrais.filter((v) => v.journal !== null);
  const [ecrits, calcules] = [avecJournal.reduce((s, v) => s + v.journal!, 0), avecJournal.reduce((s, v) => s + v.reel.milles, 0)];
  const temps = vrais.map((v) => trajets(v.reel, vitesse));
  const [tous, tenus] = [temps.reduce((s, t) => s + t.tous, 0), temps.reduce((s, t) => s + t.tenus, 0)];
  const { ajoute, abandonne } = habitudes(vrais, lieux);

  const lignes: { nom: string; f: (v: PlanCompare) => React.ReactNode }[] = [
    { nom: "Milles", f: (v) => <>{nb1fixe(v.milles)}{v !== choisi.reel && <small>{ecart1fixe(v.milles - choisi.reel.milles)}, soit {pourCent(v.milles, choisi.reel.milles)}</small>}</> },
    { nom: "Carburant", f: (v) => (v.carburant === null ? "inconnu" : `${nb1fixe(v.carburant)} t`) },
    { nom: "Espèces", f: (v) => v.nbEspeces },
    { nom: "Débarq.", f: (v) => v.debarquements },
    { nom: "Continent", f: (v) => pluriel(v.continent, "débarquement") },
    { nom: "Zodiac", f: (v) => v.sorties },
    { nom: "Monuments", f: (v) => v.monuments },
  ];

  return (
    <div className="detail">
      <h3 className="reponse">
        À service égal, le modèle fait {Math.min(...gains)} à {pluriel(Math.max(...gains), "mille")} de moins que le vrai navire
      </h3>
      <p className="note">
        Longueur de chaque voyage en milles marins, d'Ushuaia à Ushuaia. À service égal : autant de débarquements, d'espèces, de monuments et de demi-journées occupées, un pied sur le continent, et les mêmes sorties en zodiac.
      </p>
      <p className="cles">
        <span><i className="cle-reel" />Vrai voyage</span>
        <span><i className="cle-ordre" />Mêmes lieux, meilleur ordre</span>
        <span><i className="cle-choix" />Sites au choix</span>
      </p>
      <Longueurs vrais={vrais} choisi={choisi} onChoisir={onChoisir} />
      <p>
        Au total, le modèle fait {nb(reel - choix)} milles de moins sur {nb(reel)}, soit {nb1((100 * (reel - choix)) / reel)} %. Changer seulement l'ordre des escales en donne déjà {nb(reel - ordre)}.
      </p>
      <p>
        Le modèle refait souvent le même échange. {ajoute.nom} est dans {ajoute.choix} plans sur {vrais.length}, mais {ajoute.reel === 0 ? "aucun groupe principal n'y a débarqué" : `dans ${pluriel(ajoute.reel, "vrai voyage")}`}. {abandonne.nom} est dans {abandonne.reel} vrais voyages sur {vrais.length}, mais dans {abandonne.choix === 0 ? "aucun plan" : pluriel(abandonne.choix, "plan")}. Le premier site a {ajoute.especes} espèces régulières, le second {abandonne.especes}.
      </p>

      <h3>{navireCourt(choisi)}, {dates(choisi)}</h3>
      <table className="suite vrais">
        <caption className="cache">Le vrai voyage et les deux plans du modèle</caption>
        <thead>
          <tr>
            <td />
            <th scope="col">Vrai voyage</th>
            {CALCULS.map((c) => (
              <th key={c.id} scope="col" className={c.id === calcul ? "choisi" : undefined}>
                <label>
                  <input type="radio" name="calcul" checked={c.id === calcul} onChange={() => onCalcul(c.id)} />
                  {c.nom}
                </label>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => (
            <tr key={l.nom}>
              <th scope="row">{l.nom}</th>
              <td>{l.f(choisi.reel)}</td>
              {CALCULS.map((c) => <td key={c.id} className={c.id === calcul ? "choisi" : undefined}>{l.f(choisi[c.id])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p>{changements(choisi, calcul)}</p>
      <p className="note">
        {choisi[calcul].prouve ? "Optimum prouvé par le solveur. " : "Meilleur plan trouvé, optimum non prouvé. "}
        {choisi.reel.carburant === null && `La puissance de l'${navireCourt(choisi)} n'est pas publiée : son carburant reste inconnu. `}
        <a className="entier" href={choisi.source}>Journal de bord {choisi.id}</a>
      </p>

      <h3>La marge de 10 % reste réaliste sur les autres voyages</h3>
      <p>
        Un navire ne suit jamais le plus court chemin. Le modèle ajoute donc 10 % à chaque trajet, un réglage tiré du premier voyage. Les {avecJournal.length - 1} autres journaux de bord qui donnent la distance le confirment : en moyenne, {pourCent(ecrits, calcules)}.
      </p>
      <table className="marges">
        <thead>
          <tr>
            <th scope="col">Voyage</th>
            <th scope="col">Plus court chemin, en milles</th>
            <th scope="col">Journal de bord, en milles</th>
            <th scope="col">Écart</th>
          </tr>
        </thead>
        <tbody>
          {avecJournal.map((v) => (
            <tr key={v.id}>
              <th scope="row">{navireCourt(v)}, {dateCourte(v.debut)}</th>
              <td>{nb(v.reel.milles)}</td>
              <td>{nb(v.journal!)}</td>
              <td>{pourCent(v.journal!, v.reel.milles)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">
        Le premier navire est aussi descendu plus au sud, sans y débarquer. Avec ce détour, son écart est de 10 %.
      </p>
      <p>
        Le temps de trajet aussi est réaliste : {tenus} des {tous} vrais trajets tiennent dans les heures que le modèle accorde. Les {tous - tenus} autres étaient plus longs : le modèle est donc un peu plus sévère que la réalité.
      </p>
    </div>
  );
}
