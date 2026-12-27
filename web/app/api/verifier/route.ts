import { chargerVerifications } from "@/lib/donnees";

export const dynamic = "force-dynamic";

const LIEU = /^[a-z-]{1,30}$/;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(demande: Request) {
  const p = new URL(demande.url).searchParams;
  const liste = (cle: string) => (p.get(cle) ?? "").split(",").slice(0, 40);
  const [route, lieux, dates, moments] = [p.get("route") ?? "", liste("lieux"), liste("dates"), liste("moments")];
  const valides =
    /^[A-Z0-9-]{1,12}$/.test(route) &&
    lieux.length > 1 && dates.length === lieux.length && moments.length === lieux.length &&
    lieux.every((x) => LIEU.test(x)) && dates.every((x) => JOUR.test(x)) && moments.every((x) => x === "matin" || x === "après-midi");
  if (!valides) return Response.json({ erreur: "Paramètres attendus : route, puis lieux, dates et moments, séparés par des virgules." }, { status: 400 });
  return Response.json(await chargerVerifications({ route, lieux, dates, moments }));
}
