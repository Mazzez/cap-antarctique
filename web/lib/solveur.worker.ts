// HiGHS tourne dans un fil à part : la page reste fluide pendant le calcul.
import charger from "highs";
import { resoudre, type Probleme, type Solution } from "./solveur";

export type Message<Cle extends string> = { cle: Cle; solution: Solution; fini: boolean } | { erreur: string };

const envoyer = (m: Message<string>) => self.postMessage(m);
const pret = charger();

// Les questions l'une après l'autre, dans le même fil : la deuxième profite du démarrage de la première.
self.onmessage = async (e: MessageEvent<Record<string, Probleme>>) => {
  try {
    const highs = await pret;
    for (const [cle, probleme] of Object.entries(e.data)) {
      const solution = resoudre(highs, probleme, (s) => envoyer({ cle, solution: s, fini: false }));
      envoyer({ cle, solution, fini: true });
    }
  } catch (x) {
    envoyer({ erreur: (x as Error).message });
  }
};
