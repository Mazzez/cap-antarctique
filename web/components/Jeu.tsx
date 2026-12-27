import { dateCourte, ecart1fixe, enumerer, nb1, nb1fixe, nomCourt, pluriel } from "@/lib/format";
import { jourDe, lieuxAuChoix, promesses, zodiacs } from "@/lib/jeu";
import { heuresAvant, MARGE, portee, PORT, PROCHE } from "@/lib/solveur";
import { regulieres, tableDesMilles, vitesseDe } from "@/lib/suite";
import type { Donnees, Lieu, PlanCompare, VraiVoyage } from "@/lib/types";
import type { Jeu as EtatJeu } from "./useJeu";
import { dates, navireCourt } from "./VraisVoyages";

const moment = (k: number) => (k % 2 ? "matin" : "après-midi");
const milles = (x: number) => pluriel(x, "mille", nb1);

/** Le verdict, en une ou deux phrases. */
function conclure(jeu: EtatJeu): string {
  const { vrai, plan, avis } = jeu;
  if (!plan.escales.length) return `Choisissez une première escale. Le vrai voyage fait ${milles(vrai.reel.milles)}, le modèle ${nb1(vrai.choix.milles)}.`;
  if (!avis) return "Le graphe vérifie votre voyage…";
  if (jeu.origine === "reel") return `Voici le vrai voyage : ${milles(vrai.reel.milles)}. Le modèle fait ${milles(vrai.reel.milles - vrai.choix.milles)} de moins. À vous d'essayer.`;
  if (jeu.origine === "choix") return `Voici la réponse du modèle : ${milles(vrai.choix.milles)}, soit ${nb1(vrai.reel.milles - vrai.choix.milles)} de moins que le vrai voyage.`;
  const soucis = avis.escales.filter((a) => a.souci).length + (avis.retour ? 1 : 0);
  if (soucis) return `Voyage impossible : ${pluriel(soucis, "problème")} à corriger, en orange.`;
  const manques = promesses(vrai, plan).filter((p) => p.manque > 0);
  if (manques.length) return `Voyage possible, mais il manque ${enumerer(manques.map((p) => (p.nom === "débarquement sur le continent" ? "un débarquement sur le continent" : p.nom === "demi-journée occupée" ? `${p.manque} demi-journée${p.manque > 1 ? "s occupées" : " occupée"}` : p.nom === "sortie en zodiac" ? `${p.manque} sortie${p.manque > 1 ? "s" : ""} en zodiac` : pluriel(p.manque, p.nom))))}.`;
  const [reel, modele] = [plan.milles - vrai.reel.milles, plan.milles - vrai.choix.milles];
  const debut = `Toutes les promesses sont tenues, avec ${Math.abs(reel) < 0.05 ? "autant de milles" : `${milles(Math.abs(reel))} de ${reel < 0 ? "moins" : "plus"}`} que le vrai navire`;
  return `${debut}. ${modele < 0.05 ? "Bravo : c'est aussi la longueur du modèle, on ne peut pas faire plus court." : `Le modèle fait encore ${milles(modele)} de moins.`}`;
}

/** Ce qu'un lieu ajoute au voyage : les espèces que les autres escales n'ont pas, un monument, le continent. */
function apports(l: Lieu, autres: (Lieu | undefined)[], enZodiac: boolean): string {
  const vues = new Set(autres.flatMap(regulieres));
  const n = regulieres(l).filter((e) => !vues.has(e)).length;
  return [n && `+${pluriel(n, "espèce")}`, !enZodiac && l.monument && "monument", !enZodiac && l.continent && "continent"].filter(Boolean).join(", ");
}

/** Les lieux possibles pour une demi-journée, rangés selon la distance depuis l'escale d'avant. */
function Choix({ donnees, jeu, k, choix }: { donnees: Donnees; jeu: EtatJeu; k: number; choix: Lieu[] }) {
  const { vrai, composition } = jeu;
  const mer = tableDesMilles(donnees, false);
  const vitesse = vitesseDe(donnees, vrai.reel.navire);
  const ici = composition[k - 1][0] ?? "";
  const pris = new Set(composition.flat().filter((x) => x !== ici));
  const fiches = new Map(donnees.lieux.map((l) => [l.id, l]));
  const autres = [...pris].map((x) => fiches.get(x));
  const kAvant = composition.findLastIndex((lieux, i) => i < k - 1 && lieux.length > 0) + 1;
  const avant = kAvant ? composition[kAvant - 1].at(-1)! : PORT;
  const limite = kAvant ? portee(kAvant, k, vitesse) : vrai.reel.escales[0].milles + (heuresAvant(k) * vitesse) / MARGE;
  const enZodiac = new Set(zodiacs(vrai));
  const libres = choix.filter((l) => !pris.has(l.id)).sort((a, b) => mer[avant][a.id] - mer[avant][b.id]);
  const nom = (l: Lieu) => {
    const plus = l.id === ici ? "" : apports(l, autres, enZodiac.has(l.id)); // pour l'escale choisie, c'est écrit juste en dessous
    return `${nomCourt(l.nom)} : ${milles(mer[avant][l.id])}${plus && `, ${plus}`}`;
  };
  const faits = vrai.reel.escales; // un trajet que le vrai navire a fait reste permis, même s'il est long
  const dejaFait = (l: Lieu) => faits.some((e, i) => i > 0 && e.lieu === l.id && e.moment === moment(k) && faits[i - 1].lieu === avant);
  const loin = (l: Lieu) => mer[avant][l.id] > limite + 1e-6 && !dejaFait(l);
  const groupes = [
    { titre: "Sorties en zodiac prévues", lieux: libres.filter((l) => enZodiac.has(l.id) && !loin(l)) },
    { titre: "Débarquements possibles à temps", lieux: libres.filter((l) => !enZodiac.has(l.id) && !loin(l)) },
    { titre: "Trop loin pour y être à temps", lieux: libres.filter(loin) },
  ];
  return (
    <select aria-label={`Escale du ${dateCourte(jourDe(vrai, k))}, ${moment(k)}`} value={ici} onChange={(e) => jeu.placer(k, 0, e.target.value || null)}>
      <option value="">En mer</option>
      {groupes.filter((g) => g.lieux.length).map((g) => (
        <optgroup key={g.titre} label={g.titre}>
          {g.lieux.map((l) => <option key={l.id} value={l.id}>{nom(l)}</option>)}
        </optgroup>
      ))}
      <optgroup label="Échanger avec une autre demi-journée">
        {composition.map((lieux, i) => i !== k - 1 && lieux.length > 0 && (
          <option key={i} value={lieux[0]}>{lieux.map((x) => nomCourt(fiches.get(x)!.nom)).join(" et ")}, {dateCourte(jourDe(vrai, i + 1))} {moment(i + 1)}</option>
        ))}
      </optgroup>
    </select>
  );
}

/** Dans la fiche d'un lieu ouverte depuis la carte : le placer dans le voyage, ou l'enlever. */
export function PlacerIci({ id, donnees, jeu }: { id: string; donnees: Donnees; jeu: EtatJeu }) {
  const { vrai, composition } = jeu;
  if (!lieuxAuChoix(donnees, vrai).some((l) => l.id === id)) return null;
  const k = composition.findIndex((lieux) => lieux.includes(id)) + 1;
  const noms = new Map(donnees.lieux.map((l) => [l.id, nomCourt(l.nom)]));
  return (
    <div className="reglages">
      <label>
        Dans votre voyage
        <select value={k || ""} onChange={(e) => (e.target.value ? jeu.placer(Number(e.target.value), 0, id) : jeu.retirer(id))}>
          <option value="">Pas prévu</option>
          {composition.map((lieux, i) => (
            <option key={i} value={i + 1}>
              {dateCourte(jourDe(vrai, i + 1))} {moment(i + 1)}{lieux.length > 0 && !lieux.includes(id) ? `, ${k ? "échange avec" : "à la place de"} ${lieux.map((x) => noms.get(x)).join(" et ")}` : ""}
            </option>
          ))}
        </select>
      </label>
      <p className="note" aria-live="polite">{conclure(jeu)}</p>
    </div>
  );
}

export default function Jeu({
  donnees, vrais, jeu, onChoisir, onLieu,
}: {
  donnees: Donnees;
  vrais: VraiVoyage[];
  jeu: EtatJeu;
  onChoisir: (id: string) => void;
  onLieu: (id: string) => void;
}) {
  const { vrai, composition, plan, avis } = jeu;
  const choix = lieuxAuChoix(donnees, vrai);
  const fiches = new Map(donnees.lieux.map((l) => [l.id, l]));
  const mer = tableDesMilles(donnees, false);
  const enZodiac = new Set(zodiacs(vrai));
  const manque = new Map(promesses(vrai, plan).map((p) => [p.nom, p.manque]));
  const voisins = (k: number) => {
    const [a, b] = composition[k - 1];
    if (!a || enZodiac.has(a)) return [];
    const pris = new Set(composition.flat().filter((x) => x !== b));
    return choix.filter((l) => !pris.has(l.id) && !enZodiac.has(l.id) && mer[a][l.id] <= PROCHE);
  };

  const lignes: { nom: string; promesse?: string; f: (v: PlanCompare) => React.ReactNode }[] = [
    { nom: "Milles", f: (v) => (v.milles ? <>{nb1fixe(v.milles)}{Math.abs(v.milles - vrai.reel.milles) >= 0.05 && <small>{ecart1fixe(v.milles - vrai.reel.milles)}</small>}</> : "") },
    { nom: "Espèces", promesse: "espèce", f: (v) => v.nbEspeces },
    { nom: "Débarq.", promesse: "débarquement", f: (v) => v.debarquements },
    { nom: "Continent", promesse: "débarquement sur le continent", f: (v) => v.continent },
    { nom: "Zodiac", promesse: "sortie en zodiac", f: (v) => v.sorties },
    { nom: "Monuments", promesse: "monument", f: (v) => v.monuments },
  ];

  return (
    <div className="detail">
      <div className="reglages">
        <label>
          Voyage
          <select value={vrai.id} onChange={(e) => onChoisir(e.target.value)}>
            {vrais.map((v) => <option key={v.id} value={v.id}>{navireCourt(v)}, {dates(v)}</option>)}
          </select>
        </label>
      </div>
      <p className="reponse verdict" aria-live="polite">{conclure(jeu)}</p>

      <table className="suite vrais">
        <caption className="cache">Votre voyage, le vrai voyage et le plan du modèle</caption>
        <thead>
          <tr>
            <td />
            <th scope="col" className="choisi">Votre voyage</th>
            <th scope="col">Vrai voyage</th>
            <th scope="col">Modèle</th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => {
            const m = l.promesse ? manque.get(l.promesse)! : 0;
            return (
              <tr key={l.nom}>
                <th scope="row">{l.nom}</th>
                <td className="choisi">{l.f(plan)}{m > 0 && <small className="perte">manque {m}</small>}</td>
                <td>{l.f(vrai.reel)}</td>
                <td>{l.f(vrai.choix)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="actions">
        <button type="button" aria-pressed={jeu.origine === "reel"} onClick={() => jeu.partirDe("reel")}>Vrai voyage</button>
        <button type="button" aria-pressed={jeu.origine === "choix"} onClick={() => jeu.partirDe("choix")}>Plan du modèle</button>
        <button type="button" onClick={jeu.vider}>Tout effacer</button>
      </div>

      <h3>Votre programme</h3>
      <p className="note">
        Les milles partent de l'escale d'avant. « +2 espèces » : deux espèces que vos autres escales n'ont pas. Vous pouvez aussi cliquer un site sur la carte.
      </p>
      <ol className="programme-jeu">
        {composition.map((lieux, i) => {
          const k = i + 1;
          const ici = (avis?.escales ?? []).filter((a) => a.k === k);
          const autres = voisins(k);
          return (
            <li key={k}>
              <span className="quand">{dateCourte(jourDe(vrai, k))}<small>{moment(k)}</small></span>
              <div>
                <Choix donnees={donnees} jeu={jeu} k={k} choix={choix} />
                {(autres.length > 0 || lieux.length > 1) && (
                  <select aria-label={`Site voisin, le ${dateCourte(jourDe(vrai, k))} ${moment(k)}`} value={lieux[1] ?? ""} onChange={(e) => jeu.placer(k, 1, e.target.value || null)}>
                    <option value="">Ajouter un site voisin ?</option>
                    {[...new Set([...(lieux[1] ? [fiches.get(lieux[1])!] : []), ...autres])].map((l) => <option key={l.id} value={l.id}>et {nomCourt(l.nom)}</option>)}
                  </select>
                )}
                {ici.map((a) => {
                  const plus = apports(fiches.get(a.lieu)!, composition.flat().filter((x) => x !== a.lieu).map((x) => fiches.get(x)), enZodiac.has(a.lieu));
                  return (
                    <p key={a.lieu} className={a.souci ? "souci" : "note"}>
                      {lieux.length > 1 && `${nomCourt(fiches.get(a.lieu)!.nom)} : `}{a.souci ?? `${a.trajet}${plus && ` ; ${plus}`}`}
                    </p>
                  );
                })}
                {lieux.length > 0 && !avis && <p className="note">Vérification…</p>}
              </div>
              {lieux[0] && <button type="button" className="lien" onClick={() => onLieu(lieux[0])}>Fiche<span className="cache"> de {nomCourt(fiches.get(lieux[0])!.nom)}</span></button>}
            </li>
          );
        })}
      </ol>
      {avis?.retour && <p className="souci">{avis.retour}</p>}
      <p className="note">
        {jeu.source === "secours" ? "Neo4j ne répond pas : la vérification utilise la copie de secours." : "Chaque escale est vérifiée dans Neo4j : navire, saison et temps de mer."}
      </p>
    </div>
  );
}
