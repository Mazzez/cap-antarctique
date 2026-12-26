import { chargerDonnees } from "@/lib/donnees";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(await chargerDonnees());
}
