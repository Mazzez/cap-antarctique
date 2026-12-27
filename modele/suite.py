"""Un site ferme en plein voyage : quelle suite proposer ?

    python modele/suite.py choix 8 pleneau                 le calcul de la page, refait avec OR-Tools
    python modele/suite.py choix 8 pleneau:vent georges    plusieurs sites ; causes : glace (par défaut), vent, navire
    python modele/suite.py choix 8 pleneau --lemaire       avec le chenal Lemaire fermé
    python modele/suite.py --controle 100                  tire 100 cas au hasard et range les réponses d'OR-Tools

Le premier nombre est la demi-journée de l'escale en cours (1 : premier matin).
Les cas du contrôle vont dans resultats/controle_suite.json. Le site les refait avec HiGHS : npm run controle.
Quand il reste quatre demi-journées ou moins, toutes les suites possibles sont aussi essayées une par une, sans solveur.
"""
import json
import random
import sys
from datetime import date
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "graphe"))

from connexion import ouvrir  # noqa: E402
from noyau import PORT, PROCHE, decalage, fin, heures, optimiser  # noqa: E402
from planifier import lire_graphe  # noqa: E402

ESCALES = """
MATCH (:Ship)-[:HAS_SCENARIO]->(c:Scenario)-[v:VISITS]->(p:Port)
RETURN c.id AS voyage, toString(v.date) AS date, v.moment AS moment, p.id AS lieu ORDER BY c.ordre, v.ordre"""

ROUTES = """
MATCH (a:Port)-[d:SEA_ROUTE]->(b:Port)
RETURN a.id AS a, b.id AS b, d.milles AS milles, coalesce(d.milles_sans_lemaire, d.milles) AS sans_lemaire"""


def lire(q):
    """Tout ce qu'il faut pour recalculer une suite, lu dans le graphe."""
    voyages = {}
    for r in q(ESCALES):
        jour = date.fromisoformat(r["date"])
        v = voyages.setdefault(r["voyage"], {"premier": jour, "plan": []})
        v["plan"].append((2 * (jour - v["premier"]).days + (1 if r["moment"] == "matin" else 2), r["lieu"]))
    fiches = {}
    for cle, v in voyages.items():
        _, vitesse, _, fiches[cle], milles = lire_graphe(q, str(v["premier"]))
    sans_lemaire = {a: {a: 0.0} for a in milles}
    for r in q(ROUTES):
        sans_lemaire[r["a"]][r["b"]] = sans_lemaire[r["b"]][r["a"]] = r["sans_lemaire"]
    return {"voyages": voyages, "fiches": fiches, "milles": {False: milles, True: sans_lemaire}, "vitesse": vitesse}


def offre(plan, fiches):
    """Ce qu'un plan offre aux passagers."""
    lieux = [fiches[a] for _, a in plan]
    return {
        "escales": len(lieux),
        "debarquements": sum(l["debarquement"] for l in lieux),
        "especes": len(set().union(*(l["especes"] for l in lieux))),
        "monuments": sum(l["monument"] for l in lieux),
    }


def demi_journees(cause, k, nb):
    """Combien de temps un site reste fermé : la glace jusqu'au bout, le vent un jour, un autre navire une demi-journée."""
    if cause == "glace" or k is None:
        return set(range(1, nb + 1))
    jour = (k + 1) // 2
    return {2 * jour - 1, 2 * jour} if cause == "vent" else {k}


def preparer(donnees, voyage, k0, fermetures, court):
    """Le problème qui reste : lieux possibles, promesses à tenir, escales déjà faites.

    fermetures  {lieu: cause}
    court       False : garder tout ce que le plan promettait. True : au moins autant que le vrai voyage.
    """
    plan, fiches = donnees["voyages"][voyage]["plan"], donnees["fiches"][voyage]
    reel = donnees["voyages"]["reel"]["plan"]
    nb = reel[-1][0]
    fait = [(k, a) for k, a in plan if k <= k0]
    prevues = {a: k for k, a in plan if k > k0}
    vues = set().union(*(fiches[a]["especes"] for _, a in fait))
    deja, promis = offre(fait, fiches), offre(reel if court else plan, fiches)

    lieux = []
    for a, f in fiches.items():
        permis = (f["type"] == "site" and not f["blocage"]) or a in prevues
        if not permis or any(a == b for _, b in fait):
            continue
        fermees = demi_journees(fermetures[a], prevues.get(a), nb) if a in fermetures else set()
        if any(k not in fermees for k in range(k0 + 1, nb + 1)):  # sinon, plus aucune visite possible
            lieux.append({**f, "especes": f["especes"] - vues, "fermees": sorted(fermees)})
    demandes = {
        "escales": promis["escales"] - deja["escales"],
        "debarquements": 0,  # déjà compris : les escales, moins les sorties en zodiac imposées
        "especes": promis["especes"] - deja["especes"],
        "monuments": promis["monuments"] - deja["monuments"],
        "imposes": [l["id"] for l in lieux if not l["debarquement"]],
    }
    return fait, lieux, demandes, nb, (reel[0][1], reel[-1][1])


def recalculer(donnees, voyage, k0, fermetures, lemaire=False, court=False, temps_max=120):
    """Garde les escales faites jusqu'à la demi-journée k0, et cherche la meilleure suite."""
    fait, lieux, demandes, nb, reference = preparer(donnees, voyage, k0, fermetures, court)
    milles = donnees["milles"][lemaire]
    r = optimiser(lieux, milles, nb, reference, donnees["vitesse"], demandes, temps_max, depart=(k0, fait[-1][1]))
    # Les milles déjà faits ne changent pas ; ceux qui restent dépendent du chenal.
    avant = [PORT, *(a for _, a in fait)]
    apres = [fait[-1][1], *(a for _, a in r["plan"]), PORT]
    total = sum(donnees["milles"][False][a][b] for a, b in zip(avant, avant[1:])) + sum(milles[a][b] for a, b in zip(apres, apres[1:]))
    return {**offre(fait + r["plan"], donnees["fiches"][voyage]), "milles": round(total, 1), "plan": r["plan"], "prouve": r["prouve"]}


def enumerer(donnees, voyage, k0, fermetures, lemaire, court):
    """Sans solveur : essaie toutes les suites possibles. Renvoie (promesses perdues, milles restants) de la meilleure."""
    fait, lieux, demandes, nb, (_, derniere) = preparer(donnees, voyage, k0, fermetures, court)
    milles, vitesse = donnees["milles"][lemaire], donnees["vitesse"]
    meilleure = (len(lieux) + 99, 0.0)

    def noter(suite, d):
        nonlocal meilleure
        manques = sum(max(0, m) for m in (
            demandes["escales"] - len(suite),
            demandes["especes"] - len(set().union(*(l["especes"] for l in suite))),
            demandes["monuments"] - sum(l["monument"] for l in suite),
            *(l not in [x["id"] for x in suite] for l in demandes["imposes"]),
        ))
        meilleure = min(meilleure, (manques, round(d, 1)))

    def continuer(ici, k, seul, suite, d):
        """Depuis ce lieu, à la fin de la demi-journée k : rentrer, ou faire une escale de plus."""
        if not suite or heures(milles[PORT][ici] - milles[PORT][derniere], vitesse) <= fin(nb) - fin(k):
            noter(suite, d + milles[ici][PORT])
        for l in lieux:
            if l in suite:
                continue
            m = milles[ici][l["id"]]
            q = k + decalage(heures(m, vitesse), k)
            if q <= nb and q not in l["fermees"]:
                continuer(l["id"], q, True, [*suite, l], d + m)
            if suite and seul and m <= PROCHE and suite[-1]["debarquement"] and l["debarquement"] and k not in l["fermees"]:
                continuer(l["id"], k, False, [*suite, l], d + m)

    continuer(fait[-1][1], k0, False, [], 0.0)
    return meilleure


def verifier(donnees, cas, reponse):
    """La réponse du solveur est-elle celle de l'énumération ?"""
    fait, lieux, demandes, _, _ = preparer(donnees, cas["voyage"], cas["demi_journee"], cas["fermetures"], cas["court"])
    fiches = {l["id"]: l for l in lieux}
    suite = [fiches[a] for _, a in reponse["plan"]]
    route = [fait[-1][1], *(l["id"] for l in suite), PORT]
    milles = donnees["milles"][cas["lemaire"]]
    d = round(sum(milles[a][b] for a, b in zip(route, route[1:])), 1)
    manques = (max(0, demandes["escales"] - len(suite)) + max(0, demandes["especes"] - len(set().union(*(l["especes"] for l in suite))))
               + max(0, demandes["monuments"] - sum(l["monument"] for l in suite)) + len(set(demandes["imposes"]) - {l["id"] for l in suite}))
    return enumerer(donnees, *(cas[c] for c in ("voyage", "demi_journee", "fermetures", "lemaire", "court"))) == (manques, d)


def tirer(donnees, nombre, graine=2026):
    """Des cas au hasard : voyage, demi-journée, un à trois sites fermés, chenal ouvert ou non, une des deux règles."""
    hasard = random.Random(graine)
    cas = []
    while len(cas) < nombre:
        voyage = hasard.choice(list(donnees["voyages"]))
        plan, fiches = donnees["voyages"][voyage]["plan"], donnees["fiches"][voyage]
        k0 = hasard.choice([k for k in sorted({k for k, _ in plan}) if 5 <= k < plan[-1][0]])
        prevues = [a for k, a in plan if k > k0]
        fermetures = {a: hasard.choice(["glace", "vent", "navire"]) for a in hasard.sample(prevues, min(len(prevues), hasard.randint(1, 2)))}
        if hasard.random() < 0.4:  # et parfois un site qui n'était pas prévu
            autres = [a for a, f in fiches.items() if f["type"] == "site" and not f["blocage"] and a not in {b for _, b in plan}]
            fermetures[hasard.choice(autres)] = "glace"
        cas.append({"voyage": voyage, "demi_journee": k0, "fermetures": fermetures, "lemaire": hasard.random() < 0.3, "court": hasard.random() < 0.5})
    return cas


def main():
    options = [a for a in sys.argv[1:] if a.startswith("--")]
    valeurs = [a for a in sys.argv[1:] if not a.startswith("--")]
    pilote, base = ouvrir()
    with pilote:
        donnees = lire(lambda requete, **p: pilote.execute_query(requete, p, database_=base).records)

    if "--controle" in options:
        sortie, enumeres, erreurs = [], 0, 0
        for c in tirer(donnees, int(valeurs[0]) if valeurs else 100):
            r = recalculer(donnees, c["voyage"], c["demi_journee"], c["fermetures"], c["lemaire"], c["court"], temps_max=900)
            sortie.append({**c, "reponse": r})
            if c["demi_journee"] >= 9:
                enumeres += 1
                erreurs += not verifier(donnees, c, r)
            print(f"{len(sortie):>3}  {c['voyage']:<8} {c['demi_journee']:>2}  {' '.join(f'{a}:{x}' for a, x in c['fermetures'].items()):<42}"
                  f"{'Lemaire ' if c['lemaire'] else ''}{'court' if c['court'] else 'garder'} : {r['milles']} milles, {r['especes']} espèces, {r['escales']} escales{'' if r['prouve'] else ' (non prouvé)'}")
        fichier = RACINE / "resultats" / "controle_suite.json"
        fichier.write_text(json.dumps(sortie, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"\n{len(sortie)} cas rangés dans resultats/controle_suite.json")
        print(f"{enumeres} petits cas refaits par énumération complète : {erreurs} écart(s)")
        return

    voyage, k0 = valeurs[0], int(valeurs[1])
    fermetures = {a: cause or "glace" for a, _, cause in (v.partition(":") for v in valeurs[2:])}
    prevu = donnees["voyages"][voyage]["plan"]
    route = [PORT, *(a for _, a in prevu), PORT]
    milles = sum(donnees["milles"][False][a][b] for a, b in zip(route, route[1:]))
    print(f"Plan prévu     : {milles:.1f} milles, {offre(prevu, donnees['fiches'][voyage])}")
    for nom, court in (("Tout garder", False), ("Au plus court", True)):
        r = recalculer(donnees, voyage, k0, fermetures, "--lemaire" in options, court)
        print(f"{nom:<15}: {r['milles']:.1f} milles ({r['milles'] - milles:+.1f}), {r['especes']} espèces, {r['debarquements']} débarquements, "
              f"{r['monuments']} monuments{'' if r['prouve'] else ', optimum non prouvé'}")
        print("                 " + ", ".join(f"{k} {a}" for k, a in r["plan"]))


if __name__ == "__main__":
    main()
