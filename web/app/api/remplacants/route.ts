import { chargerRemplacants } from "@/lib/donnees";

export const dynamic = "force-dynamic";

const LIEU = /^[a-z-]{1,30}$/;

export async function GET(demande: Request) {
  const p = new URL(demande.url).searchParams;
  const texte = (cle: string) => p.get(cle) ?? "";
  const q = {
    voyage: texte("voyage"),
    ferme: texte("ferme"),
    avant: texte("avant"),
    apres: texte("apres"),
    porteeAvant: Number(texte("porteeAvant") || NaN),
    porteeApres: Number(texte("porteeApres") || NaN),
    fermes: texte("fermes").split(",").slice(0, 40),
    longueur: p.get("lemaire") === "ferme" ? ("milles_sans_lemaire" as const) : ("milles" as const),
  };
  const valides = [q.voyage, q.ferme, q.avant, q.apres, ...q.fermes].every((x) => LIEU.test(x)) && Number.isFinite(q.porteeAvant) && Number.isFinite(q.porteeApres);
  if (!valides) return Response.json({ erreur: "Paramètres attendus : voyage, ferme, avant, apres, porteeAvant, porteeApres et fermes." }, { status: 400 });
  return Response.json(await chargerRemplacants(q));
}
