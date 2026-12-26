import { alertes } from "@/lib/alertes";
import { dateCourte, ecart, nb, nb1, nomCourt } from "@/lib/format";
import type { Voyage } from "@/lib/types";

function raconter(v: Voyage, base: Voyage | undefined): string {
  const cout = base ? v.milles - base.milles : 0;
  switch (v.id) {
    case "reel":
      return "La route suivie par le Plancius, du 31 décembre 2025 au 6 janvier 2026. Elle sert de référence.";
    case "ordre":
      return "Les mêmes escales que le vrai voyage, mais dans l'ordre le plus court.";
    case "choix":
      return "Autant de débarquements et les mêmes sorties en zodiac. Le modèle choisit les sites, et il reste au sud, loin du vent des Shetland.";
    case "plus":
      return `Un neuvième débarquement ajoute ${nb1(cout)} milles au plan « Même service ».`;
    case "volcan":
      return `Whalers Bay, dans le cratère de Deception, devient obligatoire. Cela ajoute ${nb(cout)} milles au plan « Même service », et du vent.`;
    case "janvier":
      return `Après le 15 janvier, Hannah Point n'est plus déconseillé. Les 18 espèces deviennent possibles, pour ${nb(cout)} milles de plus que « Même service ».`;
    default:
      return "";
  }
}

export function ChoixVoyage({ voyages, reel, choisi, onChoisir }: { voyages: Voyage[]; reel: Voyage; choisi: Voyage; onChoisir: (id: string) => void }) {
  return (
    <table className="voyages">
      <caption className="cache">Les voyages comparés au vrai voyage du Plancius</caption>
      <thead>
        <tr>
          <th scope="col">Voyage</th>
          <th scope="col">Milles</th>
          <th scope="col">Écart</th>
          <th scope="col">Espèces</th>
          <th scope="col">Débarq.</th>
        </tr>
      </thead>
      <tbody>
        {voyages.map((v) => (
          <tr key={v.id} className={v.id === choisi.id ? "choisi" : undefined} onClick={() => onChoisir(v.id)}>
            <th scope="row">
              <label>
                <input type="radio" name="voyage" checked={v.id === choisi.id} onChange={() => onChoisir(v.id)} />
                {v.nom}
              </label>
            </th>
            <td>{nb(v.milles)}</td>
            <td>{v.id === reel.id ? "" : ecart(v.milles - reel.milles)}</td>
            <td>{v.nbEspeces}</td>
            <td>{v.debarquements}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function DetailVoyage({ voyage, reel, base, onLieu }: { voyage: Voyage; reel: Voyage; base: Voyage | undefined; onLieu: (id: string) => void }) {
  const prevoir = voyage.escales.flatMap((e) => alertes(e).map((texte) => ({ e, texte })));
  const gain = reel.carburant - voyage.carburant;
  return (
    <div className="detail">
      <p>{raconter(voyage, base)}</p>
      <h3>À prévoir</h3>
      {prevoir.length ? (
        <ul className="alertes">
          {prevoir.map(({ e, texte }) => (
            <li key={e.lieu + texte}>
              <button type="button" onClick={() => onLieu(e.lieu)}>{nomCourt(e.nom)}</button>, {dateCourte(e.date)} {e.moment} : {texte}
            </li>
          ))}
        </ul>
      ) : (
        <p>Aucune alerte : pas d'accord à demander, et moins de 5 jours de vent fort sur 100 à chaque escale.</p>
      )}
      <dl className="mesures">
        <div><dt>Carburant estimé</dt><dd>{nb1(voyage.carburant)} t{gain > 0.05 && ` (${nb1(gain)} t de moins)`}</dd></div>
        <div><dt>CO₂</dt><dd>{nb(voyage.co2)} t</dd></div>
        <div><dt>Temps en mer</dt><dd>{nb(voyage.heures)} h</dd></div>
        <div><dt>Escales perdues à cause du vent, en moyenne</dt><dd>{voyage.risqueVent.toLocaleString("fr-FR")}</dd></div>
        <div><dt>Monuments historiques</dt><dd>{voyage.monuments}</dd></div>
        <div><dt>Demi-journées libres</dt><dd>{voyage.libres}</dd></div>
      </dl>
      <p className="note">
        {voyage.prouve === null ? "Voyage mesuré avec les mêmes chemins que les plans." : voyage.prouve ? "Optimum prouvé par le solveur OR-Tools." : "Meilleur plan trouvé, optimum non prouvé."}
      </p>
    </div>
  );
}
