import { dateCourte, joursSurCent, nomCourt } from "@/lib/format";
import type { Donnees, Voyage } from "@/lib/types";

/** Tout ce que le graphe sait d'un lieu. */
export default function FicheLieu({ id, donnees, voyage, onFermer, action }: { id: string; donnees: Donnees; voyage: Voyage; onFermer: () => void; action?: React.ReactNode }) {
  const lieu = donnees.lieux.find((l) => l.id === id);
  if (!lieu) return null;
  const escale = voyage.escales.find((e) => e.lieu === id);
  const zone = donnees.zones.find((z) => z.id === lieu.zone);
  const noms = new Map(donnees.especes.map((e) => [e.id, e.nom]));
  const regulieres = lieu.especes.filter((e) => e.presence !== "possible");

  return (
    <div className="detail fiche">
      <div className="fiche-titre">
        <h3>{lieu.nom}</h3>
        <button type="button" onClick={onFermer}>Fermer</button>
      </div>
      <p>
        {zone?.nom}.{" "}
        {escale ? `Escale ${escale.ordre}, le ${dateCourte(escale.date)} ${escale.moment} : ${escale.activite === "zodiac" ? "sortie en zodiac" : "débarquement"}.` : "Pas dans ce voyage."}
      </p>
      {action}
      {lieu.monument && <p>Monument historique : {lieu.monument}.</p>}
      {lieu.ventFort !== null && <p>{lieu.ventFort === 0 ? "Aucun jour de vent fort relevé début janvier." : `Vent fort ${joursSurCent(lieu.ventFort)}, début janvier.`}</p>}

      <h4>{regulieres.length ? `${regulieres.length} espèces régulières` : "Espèces"}</h4>
      <p>
        {regulieres.length
          ? regulieres.map((e) => noms.get(e.id)).join(", ") + "."
          : lieu.type === "site"
            ? "La fiche officielle n'en cite aucune de régulière."
            : `${nomCourt(lieu.nom)} n'a pas de fiche officielle : le modèle n'y compte aucune espèce.`}
      </p>

      {lieu.regles.length > 0 && (
        <>
          <h4>{lieu.regles.length} règles locales</h4>
          <ul>{lieu.regles.map((r) => <li key={r.nom}>{r.texte}</li>)}</ul>
        </>
      )}
    </div>
  );
}
