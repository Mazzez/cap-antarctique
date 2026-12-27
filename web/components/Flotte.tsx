import { CONFLITS, FLOTTE } from "@/lib/requetes";
import { dateLongue, ecart1fixe, nb, nb1, nb1fixe, pluriel } from "@/lib/format";
import type { Flotte as DonneesFlotte, Partage, Plan, PlanFlotte } from "@/lib/types";
import Requete from "./Requete";

const FACONS: { id: Partage; nom: string }[] = [
  { id: "tour", nom: "Chacun son tour" },
  { id: "juste", nom: "Plan commun" },
];

const plansDe = (flotte: DonneesFlotte, navires: number, partage: Partage) => flotte.plans.filter((p) => p.navires === navires && p.partage === partage);

/** Des points presque au même endroit se cacheraient : on les empile. Renvoie le décalage de chacun, en hauteur. */
function empiler(l: number[], proche: number) {
  const tas: number[][] = [];
  for (const m of l) {
    const dernier = tas.at(-1);
    if (dernier && m - dernier[0] < proche) dernier.push(m);
    else tas.push([m]);
  }
  return tas.flatMap((t) => t.map((_, i) => 9 * (i - (t.length - 1) / 2)));
}

/** Une ligne par taille de flotte : les milles de plus de chaque navire, chacun son tour en gris, en plan commun en bleu. */
function Detours({ flotte, seul, navires, onNavires }: { flotte: DonneesFlotte; seul: Plan; navires: number; onNavires: (n: number) => void }) {
  const detours = (n: number, f: Partage) => plansDe(flotte, n, f).map((p) => p.milles - seul.milles);
  const tailles = [...new Set(flotte.plans.map((p) => p.navires))];
  const max = 10 * Math.ceil(Math.max(...tailles.flatMap((n) => FACONS.flatMap((f) => detours(n, f.id)))) / 10);
  const x = (milles: number) => `${(4 + (66 * milles) / max).toFixed(2)}%`;
  const reperes = Array.from({ length: max / 10 + 1 }, (_, i) => 10 * i);
  const SANS = "88%"; // à droite de l'échelle : les navires sans plan

  return (
    <table className="longueurs detours">
      <caption className="cache">Milles de plus que si le navire était seul, pour chaque taille de flotte</caption>
      <thead>
        <tr>
          <th scope="col">Flotte</th>
          <th scope="col">
            <span className="cache">Milles de plus qu'un navire seul</span>
            <svg width="100%" height="18" aria-hidden="true">
              {reperes.map((m) => <text key={m} x={x(m)} y="12" textAnchor="middle">{m ? `+${m}` : 0}</text>)}
              <text x={SANS} y="12" textAnchor="middle">sans plan</text>
            </svg>
          </th>
        </tr>
      </thead>
      <tbody>
        {tailles.map((n) => (
          <tr key={n} className={n === navires ? "choisi" : undefined} onClick={() => onNavires(n)}>
            <th scope="row">
              <label>
                <input type="radio" name="navires" checked={n === navires} onChange={() => onNavires(n)} />
                {n} navires
              </label>
            </th>
            <td>
              <svg width="100%" height="62" aria-hidden="true">
                <rect width="100%" height="100%" fill="transparent" />
                {reperes.map((m) => <line key={m} className="repere" x1={x(m)} x2={x(m)} y1="0" y2="100%" />)}
                {FACONS.map((f, i) => {
                  const l = detours(n, f.id);
                  const [y, pire] = [i ? 45 : 16, Math.max(...l)];
                  const dy = empiler(l, 0.042 * max);
                  return (
                    <g key={f.id}>
                      <line className="lien-points" x1={x(Math.min(...l))} x2={x(pire)} y1={y} y2={y} />
                      {l.map((m, k) => <circle key={k} className={i ? "point-choix" : "point-reel"} cx={x(m)} cy={y + dy[k]} r="5" />)}
                      <text x={x(pire)} dx="10" y={y + 4.5}>{ecart1fixe(pire)}</text>
                      {l.length < n && <svg x={SANS} y={y} overflow="visible"><path className="sans-plan" d="M-5-5 5 5M-5 5 5-5" /></svg>}
                    </g>
                  );
                })}
              </svg>
              <span className="cache">
                {FACONS.map((f) => `${f.nom} : ${detours(n, f.id).map(ecart1fixe).join(", ")}${detours(n, f.id).length < n ? ", un navire sans plan" : ""}`).join(". ")}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Flotte({
  flotte, seul, plan, onPlan,
}: {
  flotte: DonneesFlotte;
  seul: Plan; // le meilleur plan d'un navire seul
  plan: PlanFlotte;
  onPlan: (id: string) => void;
}) {
  const n = plan.navires;
  const [tour, juste, total] = (["tour", "juste", "total"] as const).map((f) => plansDe(flotte, n, f));
  const somme = (l: Plan[]) => l.reduce((s, p) => s + p.milles, 0);
  const detour = (p: Plan) => p.milles - seul.milles;
  const pire = (l: Plan[]) => Math.max(...l.map(detour));
  const aTour = Math.max(...flotte.plans.filter((p) => p.partage === "tour").map((p) => p.rang));
  const complet = tour.length === n;
  const perdus = somme(tour) - somme(total);
  const [conflit] = flotte.conflits;

  return (
    <div className="detail">
      <h3 className="reponse">
        Avec un plan commun, {flotte.naviresMax} navires passent. Chacun son tour, {aTour} seulement
      </h3>
      <p className="note">
        Milles de plus que si le navire était seul. Un point par navire. C'est un cas imaginé : les navires sont identiques et partent le même jour, avec les dates et les promesses d'un vrai voyage du Hondius ({flotte.route}).
      </p>
      <p className="cles">
        <span><i className="cle-reel" />Chacun son tour</span>
        <span><i className="cle-choix" />Plan commun</span>
        <span><svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true"><path className="sans-plan" d="M-5-5 5 5M-5 5 5-5" /></svg>Aucun plan possible</span>
      </p>
      <Detours flotte={flotte} seul={seul} navires={n} onNavires={(x) => onPlan(plansDe(flotte, x, plan.partage).at(-1)!.id)} />
      <p>
        <strong>Chacun son tour</strong> : le premier réserve son meilleur voyage, le suivant choisit parmi les créneaux qui restent. <strong>Plan commun</strong> : on choisit tous les voyages ensemble, pour que le navire le plus mal servi fasse le plus petit détour possible.
      </p>
      <Requete source="modèle du projet, écrit dans Neo4j ; règle « un navire à la fois » : Traité sur l'Antarctique, Mesure 15 (2009), et fiches des sites" cypher={FLOTTE} />

      <h3>{n} navires, un par un</h3>
      <table className="suite vrais flotte">
        <caption className="cache">Milles de chaque navire, selon la façon de partager les sites. Un bouton montre le voyage sur la carte.</caption>
        <thead>
          <tr>
            <td />
            {FACONS.map((f) => <th key={f.id} scope="col" className={f.id === plan.partage ? "choisi" : undefined}>{f.nom}</th>)}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: n }, (_, i) => (
            <tr key={i}>
              <th scope="row">Navire {i + 1}</th>
              {[tour[i], juste[i]].map((p, j) => (
                <td key={j} className={p?.id === plan.id ? "choisi" : undefined}>
                  {p ? <><button type="button" className="lien" aria-pressed={p.id === plan.id} onClick={() => onPlan(p.id)}>{nb1fixe(p.milles)}</button> <span>{ecart1fixe(detour(p))}</span></> : <span className="perte">aucun plan</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tbody className="bilan">
          <tr>
            <th scope="row">Total</th>
            <td>{complet ? nb1fixe(somme(tour)) : "incomplet"}</td>
            <td>{nb1fixe(somme(juste))}</td>
          </tr>
          <tr>
            <th scope="row">Plus grand détour</th>
            <td>{ecart1fixe(pire(tour))}</td>
            <td>{ecart1fixe(pire(juste))}</td>
          </tr>
        </tbody>
      </table>
      <p className="note">
        Appuyez sur un nombre pour voir le voyage sur la carte. À gauche, les navires sont dans l'ordre d'arrivée. À droite, du mieux servi au plus mal servi.
      </p>
      {complet ? (
        <p>
          Au total, les deux façons se valent : {pluriel(somme(juste) - somme(tour), "mille", nb1)} d'écart sur {nb(somme(tour))}. Mais chacun son tour, le dernier navire fait {nb1(pire(tour))} milles de plus que s'il était seul. Avec un plan commun, aucun ne dépasse {nb1(pire(juste))}.
        </p>
      ) : (
        <p>
          Chacun son tour, le navire {tour.length + 1} ne trouve aucun plan qui tient ses promesses. Avec un plan commun, les {n} navires y arrivent, et aucun ne dépasse {nb1(pire(juste))} milles de plus que s'il était seul.
        </p>
      )}
      <p>
        Le plus petit total possible est de {nb1fixe(somme(total))} milles. {complet && `Chacun son tour, la flotte ${perdus < 0.05 ? "y arrive déjà" : `en fait ${pluriel(perdus, "mille", nb1)} de plus`}. La règle « premier arrivé, premier servi » ne gaspille donc presque rien, mais l'ordre d'arrivée décide qui paie.`}
      </p>

      <h3>Pourquoi pas {flotte.naviresMax + 1} navires ?</h3>
      <p>
        Le dernier jour, chaque navire doit être dans les Shetland du Sud, faire sa sortie à Edinburgh Hill et rentrer à temps. Il n'y a que cinq façons de finir : Telefon Bay, Half Moon Island ou Yankee Harbour le matin, Barrientos Island le matin ou l'après-midi. Un sixième navire n'aurait plus de place. Le calcul le confirme, sur les {nb(flotte.voyagesPossibles)} voyages possibles d'un navire.
      </p>

      {conflit && (
        <>
          <h3>Nos cinq plans ont un conflit</h3>
          <p>
            Les cinq vrais voyages ne se gênent jamais. Nos plans « sites au choix », calculés séparément, se gênent une fois : le {dateLongue(conflit.date)} {conflit.moment === "matin" ? "au matin" : "l'après-midi"}, deux navires sont à {conflit.site}. {flotte.conflits.map((c, i) => `${i ? "Si c'est" : "Si"} l${"AEIOU".includes(c.cede.split(" ").at(-1)![0]) ? "'" : "e "}${c.cede.split(" ").at(-1)} ${i ? "" : "laisse la place, il fait "}${i ? ", " : ""}${pluriel(c.surcout, "mille", nb1)} de plus.`).join(" ").replace(" ,", ",")}
          </p>
          <Requete source="modèle du projet, écrit dans Neo4j ; cinq journaux de bord (Oceanwide Expeditions)" cypher={CONFLITS} />
        </>
      )}
    </div>
  );
}
