import { COMPROMIS, REFUS } from "@/lib/requetes";
import { ecart1fixe, enPhrase, enumerer, nb1, nb1fixe, nomCourt, pluriel } from "@/lib/format";
import type { Espece, Plan, VraiVoyage } from "@/lib/types";
import Requete from "./Requete";
import { dates, navireCourt } from "./VraisVoyages";

/** Une courbe par voyage : les milles de plus, pour chaque nombre d'espèces. Le voyage choisi ressort en bleu. */
function Courbes({ vrais, choisi, plan }: { vrais: VraiVoyage[]; choisi: VraiVoyage; plan: Plan }) {
  const points = (v: VraiVoyage) => v.compromis.map((c) => ({ especes: c.nbEspeces, milles: c.milles - v.compromis[0].milles }));
  const tous = vrais.flatMap(points);
  const [e0, e1] = [Math.min(...tous.map((p) => p.especes)), Math.max(...tous.map((p) => p.especes))];
  const haut = 10 * Math.ceil(Math.max(...tous.map((p) => p.milles)) / 10);
  const [H, bas, tete] = [236, 46, 28]; // hauteur du dessin, place pour l'axe, place au-dessus
  const x = (e: number) => `${(9 + (80 * (e - e0)) / (e1 - e0)).toFixed(2)}%`;
  const y = (m: number) => Math.round(10 * (H - bas - ((H - bas - tete) * m) / haut)) / 10;
  const reperes = Array.from({ length: haut / 10 + 1 }, (_, i) => 10 * i);
  const especes = Array.from({ length: e1 - e0 + 1 }, (_, i) => e0 + i);
  const ordre = [...vrais.filter((v) => v !== choisi), choisi];

  return (
    <svg className="courbes" width="100%" height={H} role="img" aria-label={`Milles de plus selon le nombre d'espèces, pour ${vrais.length} voyages. Les nombres du voyage choisi sont dans le tableau.`}>
      {reperes.map((m) => (
        <g key={m}>
          <line className="repere" x1="9%" x2="100%" y1={y(m)} y2={y(m)} />
          <text x="7%" y={y(m) + 4} textAnchor="end">{m ? `+${m}` : 0}</text>
        </g>
      ))}
      <text x="0" y="12">milles marins de plus que le voyage le plus court</text>
      {especes.map((e) => <text key={e} x={x(e)} y={H - 26} textAnchor="middle">{e}</text>)}
      <text x="100%" y={H - 6} textAnchor="end">espèces possibles pendant le voyage</text>
      {ordre.map((v) => {
        const p = points(v);
        return (
          <g key={v.id} className={v === choisi ? "courbe choisie" : "courbe"}>
            <title>{`${navireCourt(v)}, ${dates(v)}`}</title>
            {p.slice(1).map((b, i) => <line key={b.especes} x1={x(p[i].especes)} y1={y(p[i].milles)} x2={x(b.especes)} y2={y(b.milles)} />)}
            {p.map((a) => <circle key={a.especes} cx={x(a.especes)} cy={y(a.milles)} r={v === choisi && a.especes === plan.nbEspeces ? 7 : 4.5} />)}
          </g>
        );
      })}
    </svg>
  );
}

export default function Compromis({
  vrais, choisi, onChoisir, plan, onPlan, especes, onLieu,
}: {
  vrais: VraiVoyage[];
  choisi: VraiVoyage;
  onChoisir: (id: string) => void;
  plan: Plan;
  onPlan: (id: string) => void;
  especes: Espece[];
  onLieu: (id: string) => void;
}) {
  const plans = choisi.compromis;
  const [court, riche] = [plans[0], plans[plans.length - 1]];
  const noms = new Map(especes.map((e) => [e.id, enPhrase(e.nom)]));
  const pas = plans.map((p, i) => ({
    p,
    cout: i ? p.milles - plans[i - 1].milles : 0,
    gagnees: i ? p.especes.filter((e) => !plans[i - 1].especes.includes(e)).map((e) => noms.get(e)!) : [],
    perdues: i ? plans[i - 1].especes.filter((e) => !p.especes.includes(e)).map((e) => noms.get(e)!) : [],
  }));
  const cher = pas.slice(1).reduce((a, b) => (b.cout > a.cout ? b : a), pas[0]);
  const regles = choisi.refus.filter((r) => !r.permis);
  const permis = choisi.refus.filter((r) => r.permis);
  const max = Math.max(1, ...permis.map((r) => r.surcout ?? 0));

  return (
    <div className="detail">
      <div className="reglages">
        <label>
          Voyage
          <select value={choisi.id} onChange={(e) => onChoisir(e.target.value)}>
            {vrais.map((v) => <option key={v.id} value={v.id}>{navireCourt(v)}, {dates(v)}</option>)}
          </select>
        </label>
      </div>

      <h3 className="reponse">
        {plans.length === 1
          ? `Aucun compromis ici : le voyage le plus court montre déjà ${court.nbEspeces} espèces, le maximum`
          : `Voir ${riche.nbEspeces} espèces au lieu de ${court.nbEspeces} coûte ${pluriel(riche.milles - court.milles, "mille", nb1)} de plus`}
      </h3>
      <p className="note">
        Une ligne par vrai voyage, le voyage choisi en bleu. Chaque point est le voyage le plus court pour ce nombre d'espèces.
      </p>
      <Courbes vrais={vrais} choisi={choisi} plan={plan} />
      <table className="paliers">
        <caption className="cache">Le voyage le plus court pour chaque nombre d'espèces</caption>
        <thead>
          <tr>
            <th scope="col">Espèces</th>
            <th scope="col">Milles</th>
            <th scope="col">Coût</th>
            <th scope="col">Ce qui change</th>
          </tr>
        </thead>
        <tbody>
          {pas.map(({ p, cout, gagnees, perdues }) => (
            <tr key={p.id} className={p.id === plan.id ? "choisi" : undefined} onClick={() => onPlan(p.id)}>
              <th scope="row">
                <label>
                  <input type="radio" name="compromis" checked={p.id === plan.id} onChange={() => onPlan(p.id)} />
                  {p.nbEspeces}
                </label>
              </th>
              <td>{nb1fixe(p.milles)}</td>
              <td>{p === court ? "" : ecart1fixe(cout)}</td>
              <td>{p === court ? "Le plus court" : `En plus : ${enumerer(gagnees)}${perdues.length ? `. En moins : ${enumerer(perdues)}` : ""}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {plans.length > 2 && cher.cout > 2 * ((riche.milles - court.milles - cher.cout) / (plans.length - 2)) && (
        <p>
          Le coût n'est pas régulier : passer à {cher.p.nbEspeces} espèces coûte {pluriel(cher.cout, "mille", nb1)} à lui seul. Avant, chaque pas est bien moins cher.
        </p>
      )}
      <Requete source="modèle du projet (méthode ε-contrainte), écrit dans Neo4j ; espèces : fiches des sites du Traité sur l'Antarctique" cypher={COMPROMIS} />

      <h3>Pourquoi pas ce site ?</h3>
      <p>
        Le plan « même service » de ce voyage laisse {choisi.refus.length} sites de côté. {regles.length ? `Une règle ${regles.length > 1 ? `en bloque ${regles.length}` : "en bloque un"}. Pour les autres, voici` : "Aucun n'est interdit pendant tout le voyage. Voici"} les milles à ajouter si on impose le site, sans rien perdre d'autre.
      </p>
      <table className="refus">
        <thead>
          <tr>
            <th scope="col">Site</th>
            <th scope="col">Milles de plus, ou règle</th>
          </tr>
        </thead>
        <tbody>
          {[...permis, ...regles].map((r) => (
            <tr key={r.id}>
              <th scope="row"><button type="button" className="lien" onClick={() => onLieu(r.id)}>{nomCourt(r.nom)}</button></th>
              {!r.permis ? (
                <td className="regle">{r.regle}</td>
              ) : r.surcout === null ? (
                <td className="regle">Impossible à placer{r.regle ? ` : ${enPhrase(r.regle)}` : " sans perdre une promesse"}</td>
              ) : (
                <td className="barre"><i style={{ width: `${(76 * r.surcout) / max}%` }} />{ecart1fixe(r.surcout)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <Requete source="règles : fiches des sites du Traité sur l'Antarctique ; milles : modèle du projet, écrit dans Neo4j" cypher={REFUS} />
    </div>
  );
}
