import { nb1, nb1fixe } from "@/lib/format";
import type { Zone } from "@/lib/types";

export default function Zones({ zones }: { zones: Zone[] }) {
  const max = Math.max(...zones.map((z) => z.ventFort));
  const shetland = zones.find((z) => z.id === "shetland");
  const sud = zones.filter((z) => z.id !== "shetland" && z.id !== "drake");
  return (
    <table className="zones">
      <caption>
        <h2>Le vent fort est rare au sud des Shetland</h2>
        <p className="lire">
          Aux Shetland du Sud, {nb1(100 * (shetland?.ventFort ?? 0))} jours sur 100 dépassent 25 nœuds. Dans les quatre zones plus au sud, jamais plus de {nb1(100 * Math.max(...sud.map((z) => z.ventFort)))}.
        </p>
      </caption>
      <thead>
        <tr>
          <th scope="col">Zone</th>
          <th scope="col">Jours de vent fort sur 100</th>
          <th scope="col">Sites</th>
          <th scope="col">Sites aux règles strictes</th>
          <th scope="col">Vitesse maximale</th>
        </tr>
      </thead>
      <tbody>
        {zones.map((z) => (
          <tr key={z.id}>
            <th scope="row">{z.nom}</th>
            <td className="barre"><i style={{ width: `${(78 * z.ventFort) / max}%` }} />{nb1fixe(100 * z.ventFort)}</td>
            <td>{z.sites || "aucun"}</td>
            <td>{z.sites ? z.stricts || "aucun" : ""}</td>
            <td>{z.vitesseMax ? `${z.vitesseMax} nœuds` : "libre"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
