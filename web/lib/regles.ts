import type { Compatibilite, Donnees, EscaleFermee, Remplacant } from "./types";

/** La requête COMPATIBLES refaite sur la copie de secours, quand Neo4j ne répond pas. */
export function compatibles(donnees: Donnees, navireId: string, jour: string): Compatibilite[] {
  const navire = donnees.navires.find((n) => n.id === navireId);
  if (!navire) return [];
  const md = jour.slice(5);
  return donnees.lieux
    .filter((l) => l.type === "site")
    .map((l): Compatibilite => {
      const regle = (type: string) => l.regles.find((r) => r.type === type);
      const bord = regle("passagers_a_bord_max");
      const terre = regle("visiteurs_a_terre_max");
      const saison = regle("saison_deconseillee");
      const tropGrand = navire.passagers > (bord?.valeur ?? Infinity);
      const horsSaison = !!saison && (md >= saison.debut! || md <= saison.fin!);
      return {
        id: l.id,
        nom: l.nom,
        statut: tropGrand ? "interdit" : horsSaison ? "déconseillé" : "autorisé",
        regle: tropGrand ? bord!.texte : horsSaison ? saison!.texte : null,
        groupes: Math.ceil(navire.passagers / (terre?.valeur ?? navire.passagers)),
      };
    })
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** La requête REMPLACANTS refaite sur la copie de secours. */
export function remplacants(donnees: Donnees, q: EscaleFermee): Remplacant[] {
  const voyage = donnees.voyages.find((v) => v.id === q.voyage);
  const escale = voyage?.escales.find((e) => e.lieu === q.ferme);
  if (!voyage || !escale) return [];
  const route = (a: string, b: string) => {
    const d = donnees.distances.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
    return d ? ((q.longueur === "milles_sans_lemaire" ? d.sansLemaire : null) ?? d.milles) : NaN;
  };
  const noms = new Map(donnees.especes.map((e) => [e.id, e.nom]));
  const offre = (id: string) =>
    (donnees.lieux.find((l) => l.id === id)?.especes ?? []).filter((e) => e.presence !== "possible").map((e) => noms.get(e.id)!).sort();
  const visites = voyage.escales.map((e) => e.lieu);
  const ailleurs = new Set(visites.filter((x) => x !== q.ferme).flatMap(offre));
  const offrait = offre(q.ferme);
  return compatibles(donnees, voyage.navire, escale.date)
    .filter((s) => s.statut === "autorisé" && !visites.includes(s.id) && !q.fermes.includes(s.id))
    .filter((s) => route(q.avant, s.id) <= q.porteeAvant && route(s.id, q.apres) <= q.porteeApres)
    .map(({ id, nom }) => ({
      id,
      nom,
      detour: Math.round(10 * (route(q.avant, id) + route(id, q.apres) - route(q.avant, q.ferme) - route(q.ferme, q.apres))) / 10,
      perdues: offrait.filter((e) => !offre(id).includes(e) && !ailleurs.has(e)),
      gagnees: offre(id).filter((e) => !offrait.includes(e) && !ailleurs.has(e)),
    }))
    .sort((a, b) => a.perdues.length - b.perdues.length || a.detour - b.detour || (a.id < b.id ? -1 : 1))
    .slice(0, 5);
}
