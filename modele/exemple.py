"""L'exemple à trois sites, résolu à la main puis par le solveur.

    python modele/exemple.py
"""
import csv
from itertools import permutations
from pathlib import Path

from noyau import MARGE, PORT, optimiser

DONNEES = Path(__file__).resolve().parent.parent / "donnees"
SITES = {"cuverville": "Cuverville", "neko": "Neko Harbour", "charcot": "Port Charcot"}
VITESSE = 10  # nœuds, limite IAATO
PAUSES = [("midi", 3), ("nuit", 15)]  # heures disponibles après la 1re et la 2e escale


def lire(nom):
    with open(DONNEES / nom, encoding="utf-8") as f:
        return list(csv.DictReader(f))


milles = {a: {b: 0.0 for b in [*SITES, PORT]} for a in [*SITES, PORT]}  # Ushuaia ne compte pas ici
for r in lire("distances.csv"):
    a, b = r["depart_id"], r["arrivee_id"]
    if a in SITES and b in SITES:
        milles[a][b] = milles[b][a] = float(r["milles"])
especes = {s: {r["espece_id"] for r in lire("vit_a.csv") if r["site_id"] == s and r["presence"] != "possible"} for s in SITES}

print("Trois demi-journées : matin, après-midi, puis le lendemain matin.")
print(f"À midi, 3 h de mer à {VITESSE} nœuds : {3 * VITESSE / MARGE:.1f} milles au plus. La nuit, 15 h : {15 * VITESSE / MARGE:.0f} milles.\n")
print(f"{'Ordre':<44}{'midi':>6}{'nuit':>7}{'total':>7}   possible ?")
for ordre in permutations(SITES):
    d = [milles[a][b] for a, b in zip(ordre, ordre[1:])]
    trop = [nom for (nom, h), x in zip(PAUSES, d) if MARGE * x / VITESSE > h]
    print(f"{' > '.join(SITES[s] for s in ordre):<44}{d[0]:>6.1f}{d[1]:>7.1f}{sum(d):>7.1f}   " + (f"non, trop loin à {trop[0]}" if trop else "oui"))

print("\nEspèces régulières vues")
for groupe in (["cuverville", "neko"], ["neko", "charcot"], ["cuverville", "charcot"], list(SITES)):
    print(f"  {' + '.join(SITES[s] for s in groupe):<42}{len(set().union(*(especes[s] for s in groupe))):>3}")

lieux = [{"id": s, "debarquement": True, "especes": especes[s], "monument": False, "risque": 0} for s in SITES]
r = optimiser(lieux, milles, 3, ("cuverville", "cuverville"), VITESSE, {"debarquements": 3, "especes": 0, "monuments": 0, "imposes": []})
print("\nLe solveur répond :", " > ".join(SITES[a] for _, a in r["plan"]), f"({r['borne']:.1f} milles, optimum {'prouvé' if r['prouve'] else 'non prouvé'})")
