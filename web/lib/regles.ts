import type { Compatibilite, Donnees } from "./types";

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
