// Refait avec HiGHS les cas tirés au hasard par modele/suite.py, et compare les réponses à celles d'OR-Tools.
//   npm run controle            (Node 22.18 ou plus)
import { readFileSync } from "node:fs";
import charger from "highs";
import { assembler, preparer } from "../lib/suite.ts";
import { resoudre } from "../lib/solveur.ts";

const lire = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
const donnees = lire("../data/secours.json");
const tous = lire("../../resultats/controle_suite.json");
const cas = tous.filter((c) => c.reponse.prouve); // un optimum non prouvé ne permet pas de comparer
if (cas.length < tous.length) console.log(`${tous.length - cas.length} cas laissé(s) de côté : optimum non prouvé par OR-Tools.`);
const reel = donnees.voyages.find((v) => v.id === "reel");
const highs = await charger();

let ecarts = 0;
let autres = 0;
const durees = [];
for (const [n, c] of cas.entries()) {
  const situation = { voyage: donnees.voyages.find((v) => v.id === c.voyage), k0: c.demi_journee, fermetures: c.fermetures, lemaire: c.lemaire };
  const s = resoudre(highs, preparer(donnees, reel, situation, c.court ? "court" : "garder"));
  const v = assembler(donnees, situation, s.plan, "", "");
  durees.push(s.secondes);
  const ici = { milles: v.milles, especes: v.nbEspeces, escales: v.escales.length, debarquements: v.debarquements, monuments: v.monuments };
  const faux = Object.keys(ici).filter((k) => ici[k] !== c.reponse[k]);
  if (faux.length) console.log(`ÉCART au cas ${n + 1}`, JSON.stringify(c.fermetures), c.voyage, c.demi_journee, faux.map((k) => `${k} : ${ici[k]} au lieu de ${c.reponse[k]}`).join(", "));
  ecarts += faux.length > 0;
  if (JSON.stringify(s.plan) !== JSON.stringify(c.reponse.plan)) {
    autres++;
    console.log(`Autre plan au cas ${n + 1} : ${s.plan.join(" ")} | OR-Tools : ${c.reponse.plan.join(" ")}`);
  }
}
durees.sort((a, b) => a - b);
const s1 = (x) => x.toFixed(1).replace(".", ",");
console.log(`${cas.length} cas : ${cas.length - ecarts} réponses identiques, ${ecarts} écart(s), ${autres} plan(s) différent(s).`);
console.log(`Temps de HiGHS : ${s1(durees[Math.floor(durees.length / 2)])} s en général, ${s1(durees[durees.length - 1])} s au plus.`);
process.exit(ecarts ? 1 : 0);
