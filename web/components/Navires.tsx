import { dateLongue, nb, nb1, nomCourt } from "@/lib/format";
import type { Compatibilite, Navire } from "@/lib/types";

export default function Navires({
  navires, navire, onNavire, jour, onJour, sites, onLieu,
}: {
  navires: Navire[];
  navire: Navire;
  onNavire: (id: string) => void;
  jour: string;
  onJour: (jour: string) => void;
  sites: Compatibilite[] | null;
  onLieu: (id: string) => void;
}) {
  const bloques = sites?.filter((s) => s.statut !== "autorisé") ?? [];
  const autorises = sites?.filter((s) => s.statut === "autorisé") ?? [];
  const groupes = autorises.length ? Math.min(...autorises.map((s) => s.groupes)) : 0;
  const mesure = (v: number | null, unite: string) => (v === null ? "non trouvé" : `${nb1(v)} ${unite}`);

  return (
    <div className="detail">
      <div className="reglages">
        <label>
          Navire
          <select value={navire.id} onChange={(e) => onNavire(e.target.value)}>
            {navires.map((n) => <option key={n.id} value={n.id}>{n.nom}</option>)}
          </select>
        </label>
        <label>
          Date
          <input type="date" value={jour} min="2025-11-01" max="2026-03-31" onChange={(e) => e.target.value && onJour(e.target.value)} />
        </label>
      </div>

      {sites ? (
        <>
          <p className="reponse">
            Le {dateLongue(jour)}, le {navire.nom.replace(/^M[/]?[VS] /, "")} peut débarquer sur {autorises.length} des {sites.length} sites.
          </p>
          {bloques.length > 0 && (
            <ul className="alertes">
              {bloques.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => onLieu(s.id)}>{nomCourt(s.nom)}</button>, {s.statut} : {s.regle?.replace(/^./, (c) => c.toLowerCase())}
                </li>
              ))}
            </ul>
          )}
          <p>
            Avec {nb(navire.passagers)} passagers et 100 visiteurs à terre au plus, il faut {groupes > 1 ? `${groupes} groupes` : "un seul groupe"} à chaque débarquement.
          </p>
        </>
      ) : (
        <p>Lecture des règles…</p>
      )}

      <h3>Fiche du navire</h3>
      <dl className="mesures">
        <div><dt>Passagers</dt><dd>{nb(navire.passagers)}</dd></div>
        <div><dt>Longueur</dt><dd>{mesure(navire.longueur, "m")}</dd></div>
        <div><dt>Largeur</dt><dd>{mesure(navire.largeur, "m")}</dd></div>
        <div><dt>Tirant d'eau</dt><dd>{mesure(navire.tirant, "m")}</dd></div>
        <div><dt>Vitesse</dt><dd>{mesure(navire.vitesse, "nœuds")}</dd></div>
        <div><dt>Puissance</dt><dd>{navire.puissance === null ? "non trouvée" : `${nb(navire.puissance)} kW`}</dd></div>
        <div><dt>Classe glace</dt><dd>{navire.classeGlace ?? "non trouvée"}</dd></div>
      </dl>
      {navire.alertes.map((a) => <p key={a} className="note">{a.replace(/(\d)\.(\d)/g, "$1,$2")}, à cause des baleines.</p>)}
    </div>
  );
}
