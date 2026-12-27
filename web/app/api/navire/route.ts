import { chargerCompatibles } from "@/lib/donnees";

export const dynamic = "force-dynamic";

/** « 2025-13-45 » a la bonne forme, mais cette date n'existe pas. */
function dateReelle(jour: string) {
  const d = new Date(`${jour}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(jour);
}

export async function GET(demande: Request) {
  const p = new URL(demande.url).searchParams;
  const navire = p.get("navire") ?? "";
  const jour = p.get("jour") ?? "";
  if (!/^[a-z-]{1,30}$/.test(navire) || !/^\d{4}-\d{2}-\d{2}$/.test(jour) || !dateReelle(jour)) {
    return Response.json({ erreur: "Paramètres attendus : navire et jour (AAAA-MM-JJ)." }, { status: 400 });
  }
  return Response.json(await chargerCompatibles(navire, jour));
}
