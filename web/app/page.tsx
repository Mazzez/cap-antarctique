import Tableau from "@/components/Tableau";
import { chargerDonnees } from "@/lib/donnees";

export const dynamic = "force-dynamic"; // la base est relue à chaque visite

export default async function Page() {
  return <Tableau donnees={await chargerDonnees()} />;
}
