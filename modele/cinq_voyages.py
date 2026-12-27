"""Le modèle face à cinq vrais voyages : trois navires, une saison, les mêmes réglages.

    python modele/cinq_voyages.py               calcule les quatre voyages ajoutés et les range dans le graphe
    python modele/cinq_voyages.py --controle    refait les résultats par un autre chemin, sans rien écrire

À lancer après modele/planifier.py, qui range le premier voyage (PLA25-26).
Résultats : nœuds Scenario dans Neo4j, reliés à leur Route, et copie dans resultats/cinq_voyages.json.
"""
import json
import sys
from datetime import timedelta
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "graphe"))

import espace_temps  # noqa: E402
from connexion import ouvrir  # noqa: E402
from noyau import PORT, PROCHE, controler, debut, decalage, fin, heures  # noqa: E402
from planifier import LIEUX, ROUTE, bilan, decrire, demi_journees, lire_graphe, ranger  # noqa: E402

CALCULS = {"ordre": "Mêmes lieux, meilleur ordre", "choix": "Même service, sites au choix"}

ROUTES = """
MATCH (n:Ship)-[:SAILS]->(r:Route)
RETURN r.id AS id, r.name AS croisiere, n.id AS navire, n.name AS nom_navire, toString(r.debut) AS debut, toString(r.fin) AS fin,
  r.distance_journal_milles AS journal ORDER BY r.debut"""

SCENARIOS = """
MATCH (:Route {id: $route})-[:HAS_SCENARIO]->(c:Scenario) WHERE c.calcul IN ['reel', 'ordre', 'choix']
RETURN c {.*, nom: c.name,
  escales: COLLECT { MATCH (c)-[v:VISITS]->(p:Port)
                     RETURN {ordre: v.ordre, lieu: p.id, nom: p.name, date: toString(v.date), moment: v.moment, activite: v.activite, milles: v.milles}
                     ORDER BY v.ordre },
  liste_especes: COLLECT { MATCH (c)-[:SHOWS]->(e:Species) RETURN e.id ORDER BY e.id }} AS s
ORDER BY c.ordre"""


def lire_voyage(q, route, en_zodiac=()):
    """Un vrai voyage, et tout ce qu'il faut pour le recalculer. en_zodiac : débarquements à compter comme des sorties."""
    navire, vitesse, vrai, fiches, milles = lire_graphe(q, route["debut"], route["navire"], route["id"])
    plan, premier = demi_journees(vrai)
    nb = plan[-1][0]
    for a in en_zodiac:
        fiches[a].update(debarquement=False, monument=False, continent=False)

    # Une règle de saison peut changer pendant le voyage : les sites permis sont lus jour par jour.
    for f in fiches.values():
        f["fermees"] = []
    for jour in range((nb + 1) // 2):
        for r in q(LIEUX, navire=route["navire"], jour=str(premier + timedelta(days=jour))):
            if r["blocage"]:
                fiches[r["id"]]["fermees"] += [k for k in (2 * jour + 1, 2 * jour + 2) if k <= nb]

    # Un trajet que le navire a vraiment fait est possible, même s'il est plus long que la règle de temps.
    trajets = [(k1, a, k2, b) for (k1, a), (k2, b) in zip(plan, plan[1:]) if k1 != k2]
    permis = {(a, b, k1 % 2): k2 - k1 for k1, a, k2, b in trajets if heures(milles[a][b], vitesse) > debut(k2) - fin(k1)}

    reel = bilan(plan, fiches, milles, nb, navire, vitesse)[0]
    return {
        **route, "fiche": navire, "vitesse": vitesse, "plan": plan, "premier": premier, "nb": nb, "fiches": fiches, "mer": milles,
        "reference": (plan[0][1], plan[-1][1]), "permis": permis, "trajets": len(trajets), "reel": reel,
        # Le même service : autant de débarquements, d'espèces, de monuments et de demi-journées occupées,
        # et au moins un débarquement sur le continent si le vrai voyage en a fait un.
        "demandes": {**{c: reel[c] for c in ("debarquements", "especes", "monuments")},
                     "demi_journees": len({k for k, _ in plan}), "continent": min(1, reel["continent"])},
    }


def au_choix(v):
    """Les lieux que le modèle peut choisir : les sites permis au moins un jour, et les lieux du vrai voyage."""
    memes = {a for _, a in v["plan"]}
    return [f for a, f in v["fiches"].items() if a in memes or (f["type"] == "site" and len(f["fermees"]) < v["nb"])]


def chercher(v, calcul, departager=True, methode=None, **demandes):
    """Le meilleur plan, ou None s'il n'y en a pas. « ordre » : les mêmes lieux. « choix » : les lieux de au_choix.

    Dans les deux cas, les sorties en zodiac restent aux mêmes endroits. demandes : pour changer une promesse du service.
    """
    memes = {a for _, a in v["plan"]}
    imposes = memes if calcul == "ordre" else {a for a in memes if not v["fiches"][a]["debarquement"]}
    lieux = [f for f in au_choix(v) if calcul == "choix" or f["id"] in memes]
    demandes = {**v["demandes"], **demandes, "imposes": imposes | set(demandes.get("imposes", ()))}
    donnees = (lieux, v["mer"], v["nb"], v["reference"], v["vitesse"], demandes)
    r = methode(*donnees) if methode else espace_temps.optimiser(*donnees, v["permis"], departager)
    if r is None:
        return None
    erreurs = controler(r["plan"], v["fiches"], v["mer"], v["nb"], v["reference"], v["vitesse"], v["permis"])
    if erreurs:
        raise SystemExit(f"{v['id']}, {CALCULS[calcul].lower()} : " + " ; ".join(erreurs))
    ind, especes = bilan(r["plan"], v["fiches"], v["mer"], v["nb"], v["fiche"], v["vitesse"])
    return {**r, **ind, "liste_especes": especes}


def calculer(v, calcul, departager=True, **demandes):
    r = chercher(v, calcul, departager, **demandes)
    if r is None:
        raise SystemExit(f"{v['id']}, {CALCULS[calcul].lower()} : aucune solution")
    return r


def scenarios(v):
    """Le vrai voyage et les deux plans du modèle, prêts à ranger dans le graphe."""
    ind, especes = bilan(v["plan"], v["fiches"], v["mer"], v["nb"], v["fiche"], v["vitesse"])
    nom = v["nom_navire"].split()[-1]
    plans = [("reel", f"Vrai voyage {'de l' + chr(39) if nom[0] in 'AEIOU' else 'du '}{nom}", {**ind, "liste_especes": especes, "plan": v["plan"], "prouve": None})]
    plans += [(calcul, nom, calculer(v, calcul)) for calcul, nom in CALCULS.items()]
    for ordre, (calcul, nom, r) in enumerate(plans):
        indicateurs = {c: x for c, x in r.items() if c not in ("plan", "prouve", "borne")}
        yield {"id": f"{v['id']}-{calcul}", "calcul": calcul, "ordre": ordre, "nom": nom, "optimum_prouve": r["prouve"], **indicateurs,
               "escales": decrire(r["plan"], v["fiches"], v["mer"], v["premier"])}


def pour_cent(x, base):
    return f"{x - base:+.1f} ({100 * (x / base - 1):+.1f} %)"


def afficher(v, lignes):
    """Un voyage : le réel, les deux plans, puis ce que le journal de bord dit des réglages du modèle."""
    reel = lignes[0]["milles"]
    print(f"\n{v['id']}, {v['nom_navire']}, du {v['debut']} au {v['fin']}, {v['nb']} demi-journées dans la zone")
    for s in lignes:
        ecart = "" if s["calcul"] == "reel" else pour_cent(s["milles"], reel)
        preuve = "" if s["calcul"] == "reel" else ", optimum prouvé" if s["optimum_prouve"] else ", optimum non prouvé"
        print(f"  {s['nom']:<31}{s['milles']:>8.1f}  {ecart:<17}{s['especes']:>3} espèces, {s['debarquements']} débarquements, "
              f"{s['sorties_zodiac']} zodiacs, {s['monuments']} monuments, {s['continent']} sur le continent{preuve}")
    if v["journal"]:
        print(f"  Journal de bord : {v['journal']} milles, {pour_cent(v['journal'], reel)}")
    for a, b, midi in v["permis"]:
        d = v["mer"][a][b]
        print(f"  Trajet réel plus long que la règle : {a} - {b}, {d:.1f} milles, {heures(d, v['vitesse']):.1f} h de mer pour {3 if midi else 15} h")


def sans_solveur(v):
    """« Mêmes lieux, meilleur ordre » par programmation dynamique, sans solveur.

    Un état : lieux visités, dernier lieu, demi-journée, deuxième site de la demi-journée ou non, demi-journées à deux sites.
    Pour chaque état on garde le moins de milles, puis on ajoute un lieu : tous les ordres possibles sont couverts.
    """
    lieux, mer, nb, vitesse = [a for _, a in v["plan"]], v["mer"], v["nb"], v["vitesse"]
    premiere, derniere = v["reference"]
    doubles = len(lieux) - v["demandes"]["demi_journees"]
    a_terre = [v["fiches"][a]["debarquement"] for a in lieux]
    etats = {}
    for i, a in enumerate(lieux):
        retard = heures(mer[PORT][a] - mer[PORT][premiere], vitesse)
        etats[1 << i, i, next(k for k in range(1, nb + 9) if debut(k) - debut(1) >= retard), False, 0] = mer[PORT][a]
    for reste in range(len(lieux) - 2, -1, -1):
        suivants = {}
        for (vus, i, k, deuxieme, n), total in etats.items():
            for j, b in enumerate(lieux):
                if vus >> j & 1:
                    continue
                d = mer[lieux[i]][b]
                duree = decalage(heures(d, vitesse), k)
                arrivees = [(k + min(duree, v["permis"].get((lieux[i], b, k % 2), duree)), False, n)]
                if d <= PROCHE and a_terre[i] and a_terre[j] and not deuxieme and n < doubles:
                    arrivees.append((k, True, n + 1))
                for q, deux, m in arrivees:
                    if q + reste - (doubles - m) <= nb:  # sinon, il manque des demi-journées pour finir
                        etat = (vus | 1 << j, j, q, deux, m)
                        suivants[etat] = min(suivants.get(etat, 1e9), total + d)
        etats = suivants
    return round(min(total + mer[lieux[i]][PORT] for (_, i, k, _, _), total in etats.items()
                     if heures(mer[PORT][lieux[i]] - mer[PORT][derniere], vitesse) <= fin(nb) - fin(k)), 1)


def refaire(q, routes, voyages):
    """Les mêmes résultats, par un autre chemin. Rien n'est écrit dans le graphe."""
    def verdict(ici, la):
        return f"{ici:>8.1f} contre {la:.1f} : {'même réponse' if ici == la else 'ÉCART'}"

    ranges = {v["id"]: {s["calcul"]: s["milles"] for s in (dict(r["s"]) for r in q(SCENARIOS, route=v["id"]))} for v in voyages}
    print("1. Le premier voyage, avec l'autre écriture du modèle : HiGHS et le graphe espace-temps, contre CP-SAT")
    for calcul, nom in CALCULS.items():
        print(f"   {nom:<30}{verdict(calculer(voyages[0], calcul, departager=False)['milles'], ranges[voyages[0]['id']][calcul])}", flush=True)
    print("\n2. « Mêmes lieux, meilleur ordre » sans solveur, par programmation dynamique")
    for v in voyages:
        print(f"   {v['id']:<30}{verdict(sans_solveur(v), ranges[v['id']]['ordre'])}", flush=True)
    print("\n3. Palaver Point (OTL26-26) compté comme une sortie en zodiac, et non comme un débarquement")
    v = lire_voyage(q, next(r for r in routes if r["id"] == "OTL26-26"), en_zodiac=["palaver"])
    for calcul, nom in CALCULS.items():
        print(f"   {nom:<30}{verdict(calculer(v, calcul, departager=False)['milles'], ranges[v['id']][calcul])}", flush=True)
    print("\n4. « Sites au choix » avec un service moins complet")
    for titre, sans in (("sans débarquement sur le continent", {"continent": 0}), ("sans demi-journées aussi remplies non plus", {"continent": 0, "demi_journees": 0})):
        print(f"   {titre}")
        for v in voyages[1:]:
            r = calculer(v, "choix", departager=False, **sans)
            print(f"     {v['id']:<28}{r['milles']:>8.1f}, {pour_cent(r['milles'], v['reel']['milles'])}, {r['continent']} sur le continent, "
                  f"{r['demi_journees_libres']} demi-journée(s) vide(s)", flush=True)


def main():
    pilote, base = ouvrir()

    def q(requete, **p):
        return pilote.execute_query(requete, p, database_=base).records

    with pilote:
        routes = [dict(r) for r in q(ROUTES)]
        if len(q(SCENARIOS, route=ROUTE)) < 3:
            raise SystemExit("Le premier voyage manque dans le graphe : lancer d'abord python modele/planifier.py")
        voyages = [lire_voyage(q, r) for r in routes]
        if "--controle" in sys.argv:
            return refaire(q, routes, voyages)

        # Les six scénarios de planifier.py ont aussi un lien direct avec leur navire : on n'y touche pas.
        q("MATCH (c:Scenario) WHERE c.calcul IN ['reel', 'ordre', 'choix'] AND NOT EXISTS { (:Ship)-[:HAS_SCENARIO]->(c) } DETACH DELETE c")
        for v in voyages:
            if v["id"] != ROUTE:
                for s in scenarios(v):
                    ranger(q, v["id"], s)

        # Le bilan relit le graphe : il montre ce qui est vraiment rangé.
        sortie = [{**r, "demi_journees": v["nb"], "scenarios": [dict(s["s"]) for s in q(SCENARIOS, route=r["id"])]} for r, v in zip(routes, voyages)]

    for v, r in zip(voyages, sortie):
        afficher(v, r["scenarios"])
    total = {c: sum(s["milles"] for r in sortie for s in r["scenarios"] if s["calcul"] == c) for c in ("reel", *CALCULS)}
    print(f"\nLes cinq vrais voyages            {total['reel']:.1f} milles")
    for c, nom in CALCULS.items():
        print(f"{nom:<34}{total[c]:.1f} milles, {pour_cent(total[c], total['reel'])}")
    tous = sum(v["trajets"] for v in voyages)
    print(f"{tous - sum(len(v['permis']) for v in voyages)} trajets réels sur {tous} respectent la règle de temps du modèle.")
    fichier = RACINE / "resultats" / "cinq_voyages.json"
    fichier.write_text(json.dumps(sortie, ensure_ascii=False, indent=1), encoding="utf-8")
    print("\nRésultats rangés dans Neo4j et dans resultats/cinq_voyages.json")


if __name__ == "__main__":
    main()
