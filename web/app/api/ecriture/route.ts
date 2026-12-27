import { ecrireDate } from "@/lib/donnees";

export const dynamic = "force-dynamic";

/** Appelée une fois par jour par Vercel (voir vercel.json). Vercel joint CRON_SECRET, un mot de passe connu de lui et de nous. */
export async function GET(demande: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || demande.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ erreur: "Adresse réservée à la tâche quotidienne." }, { status: 401 });
  }
  try {
    return Response.json({ ecritLe: await ecrireDate() });
  } catch (e) {
    // Vercel marque l'exécution en échec quand la réponse n'est pas un succès.
    console.error("Écriture quotidienne manquée :", (e as Error).message);
    return Response.json({ erreur: "Rien n'a été écrit dans Neo4j." }, { status: 500 });
  }
}
