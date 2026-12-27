"""La flotte : plusieurs navires en même temps, mais un seul à la fois par site. Qui fait le détour ?

    python modele/flotte.py             calcule tout (quelques minutes), range dans le graphe et dans resultats/flotte.json
    python modele/flotte.py --ranger    range dans le graphe les résultats déjà calculés (quelques secondes)

À lancer après modele/cinq_voyages.py. Deux questions :
  1. Nos cinq plans « sites au choix », calculés séparément, se gênent-ils ? Combien coûte de laisser la place ?
  2. Plusieurs navires identiques partent le même jour. Vaut-il mieux réserver chacun son tour, ou faire un plan commun ?
     C'est un cas imaginé : tous ont les dates et les promesses du vrai voyage HDS26-26.
Méthode : écrire la liste de tous les voyages possibles d'un navire, puis en choisir un par navire, sans créneau en commun.
"""
import json
import sys
import time
from collections import defaultdict
from datetime import date, timedelta
from functools import cache
from itertools import combinations

from cinq_voyages import RACINE, ROUTES, SCENARIOS, au_choix, lire_voyage
from compromis import explorer
from connexion import ouvrir
from espace_temps import _rang
from noyau import PORT, PROCHE, controler, debut, decalage, fin, heures
from ortools.math_opt.python import mathopt
from planifier import bilan, decrire, ranger

FICHIER = RACINE / "resultats" / "flotte.json"
MODELE = "HDS26-26"  # le vrai voyage que tous les navires de la flotte veulent faire
PARTAGES = {"tour": "Chacun son tour", "total": "Plan commun, le moins de milles", "juste": "Plan commun, le plus juste"}

# Deux voyages au même endroit, la même demi-journée. Un lieu de simple sortie en zodiac, sans fiche officielle, se partage.
CONFLITS = """
MATCH (r1:Route)-[:HAS_SCENARIO]->(a:Scenario {calcul: $calcul})-[v:VISITS]->(p:Port)<-[w:VISITS]-(b:Scenario {calcul: $calcul})<-[:HAS_SCENARIO]-(r2:Route)
WHERE r1.id < r2.id AND v.date = w.date AND v.moment = w.moment
  AND (p:LandingSite OR 'débarquement' IN [v.activite, w.activite])
RETURN p.name AS site, toString(v.date) AS date, v.moment AS moment, r1.id AS a, r2.id AS b"""


def creneaux(v, plan):
    """Ce qu'un voyage réserve : chaque site officiel ou lieu de débarquement, pour une demi-journée."""
    return frozenset((a, k) for k, a in plan if v["fiches"][a]["type"] == "site" or v["fiches"][a]["debarquement"])


def tous_les_voyages(v):
    """Tous les voyages d'un navire qui tiennent les promesses, avec leur longueur en dixièmes de mille.

    On avance d'escale en escale, avec les mêmes règles que espace_temps.py. On abandonne un début de voyage quand il ne
    reste plus assez de temps pour les sorties en zodiac, le retour et les demi-journées à occuper.
    """
    lieux, nb, mer, vitesse, promis = au_choix(v), v["nb"], v["mer"], v["vitesse"], v["demandes"]
    fiches = {l["id"]: l for l in lieux}
    premiere, derniere = v["reference"]
    sorties = frozenset(a for a, l in fiches.items() if not l["debarquement"])
    vides = nb - promis["demi_journees"]  # combien de demi-journées peuvent rester vides

    def ouverture(a, k):
        while k in fiches[a]["fermees"]:
            k += 1
        return k

    @cache
    def suites(a, k):
        """Les escales possibles après a : (demi-journée, lieu, dixièmes de mille, deuxième site de la même demi-journée ?)."""
        sortie = []
        for b in fiches:
            if a == b:
                continue
            d, duree = mer[a][b], decalage(heures(mer[a][b], vitesse), k)
            q = ouverture(b, k + min(duree, v["permis"].get((a, b, k % 2), duree)))
            if q <= nb:
                sortie.append((q, b, round(10 * d), False))
            if d <= PROCHE and fiches[a]["debarquement"] and fiches[b]["debarquement"] and ouverture(b, k) == k:
                sortie.append((k, b, round(10 * d), True))
        return sortie

    def rentre(a, k):
        return heures(mer[PORT][a] - mer[PORT][derniere], vitesse) <= fin(nb) - fin(k)

    @cache
    def possible(a, k, restent, libres, deuxieme=False):
        """Peut-on finir à temps ? (sans regarder les lieux déjà vus ni les autres promesses)"""
        if not restent and rentre(a, k) and nb - k <= libres:
            return True
        return any(possible(b, q, restent - {b}, libres - max(0, q - k - 1), deux) for q, b, _, deux in suites(a, k)
                   if q - k - 1 <= libres and not (deux and deuxieme) and (fiches[b]["debarquement"] or b in restent))

    def promesses_tenues(noms):
        choisies = [fiches[a] for a in noms]
        return (sum(l["debarquement"] for l in choisies) >= promis["debarquements"]
                and sum(l["monument"] for l in choisies) >= promis["monuments"]
                and sum(l["continent"] for l in choisies) >= promis["continent"]
                and len(set().union(*(l["especes"] for l in choisies))) >= promis["especes"])

    trouves = []

    def avancer(plan, restent, libres, milles, deuxieme):
        k, a = plan[-1]
        noms = [b for _, b in plan]
        if not restent and rentre(a, k) and nb - k <= libres and promesses_tenues(noms):
            trouves.append((milles + round(10 * mer[a][PORT]), tuple(plan)))
        for q, b, d, deux in suites(a, k):
            perdues = max(0, q - k - 1)
            if b not in noms and perdues <= libres and not (deux and deuxieme) and possible(b, q, restent - {b}, libres - perdues, deux):
                avancer([*plan, (q, b)], restent - {b}, libres - perdues, milles + d, deux)

    for a in fiches:
        retard = heures(mer[PORT][a] - mer[PORT][premiere], vitesse)
        k = ouverture(a, next(k for k in range(1, nb + 9) if debut(k) - debut(1) >= retard))
        if k <= nb and k - 1 <= vides and possible(a, k, sorties - {a}, vides - (k - 1)):
            avancer([(k, a)], sorties - {a}, vides - (k - 1), round(10 * mer[PORT][a]), False)
    # Du meilleur au moins bon. À milles égaux, la règle de tout le projet : espèces et monuments, vent fort, puis au plus tôt.
    return sorted(trouves, key=lambda x: (x[0], _rang(x[1], fiches)))


def utiles(v, tous):
    """Retire un voyage si un autre, mieux classé, réserve les mêmes créneaux ou moins : il ne servira jamais."""
    gardes = {}
    for milles, plan in tous:
        c = creneaux(v, plan)
        if not any(frozenset(x) in gardes for n in range(1, len(c) + 1) for x in combinations(sorted(c), n)):
            gardes[c] = (milles, plan, c)
    return list(gardes.values())


def dernier_jour(v, voyages):
    """Les façons de finir le voyage, sans celles qui réservent plus qu'une autre. S'il y en a cinq, cinq navires au plus."""
    fins = {frozenset(c for c in x[2] if c[1] >= v["nb"] - 1) for x in voyages}
    return sorted(sorted(f) for f in fins if not any(autre < f for autre in fins))


def chacun_son_tour(voyages):
    """Premier arrivé, premier servi : chaque navire prend le meilleur voyage parmi les créneaux encore libres."""
    pris, flotte = set(), []
    while suivant := next((x for x in voyages if not x[2] & pris), None):
        flotte.append(suivant)
        pris |= suivant[2]
    return flotte


def choisir(voyages, n, plafond, total=None, classement=False):
    """Un voyage par navire, sans créneau en commun, pour le moins de milles possible. HiGHS prouve la réponse, ou qu'il n'y en a pas.

    plafond     dixièmes de mille qu'aucun navire ne dépasse
    total       dixièmes de mille que la flotte entière ne dépasse pas
    classement  True pour départager des flottes aussi courtes : les voyages les mieux classés de la liste
    """
    modele, reserve = mathopt.Model(), defaultdict(list)
    x = {i: modele.add_binary_variable() for i, (milles, _, _) in enumerate(voyages) if milles <= plafond}
    for i in x:
        for c in voyages[i][2]:
            reserve[c].append(x[i])
    for liste in reserve.values():
        modele.add_linear_constraint(mathopt.fast_sum(liste) <= 1)  # un navire à la fois par site
    modele.add_linear_constraint(mathopt.fast_sum(x.values()) == n)
    milles = mathopt.fast_sum(voyages[i][0] * x[i] for i in x)
    if total:
        modele.add_linear_constraint(milles <= total + 0.5)
    modele.minimize(mathopt.fast_sum(i * x[i] for i in x) if classement else milles)
    r = mathopt.solve(modele, mathopt.SolverType.HIGHS, params=mathopt.SolveParameters(
        time_limit=timedelta(minutes=10), relative_gap_tolerance=0, absolute_gap_tolerance=0.5))
    if r.termination.reason in (mathopt.TerminationReason.INFEASIBLE, mathopt.TerminationReason.INFEASIBLE_OR_UNBOUNDED):
        return None  # aucune variable ne peut dépasser 1 : la réponse « infini » est exclue
    if r.termination.reason != mathopt.TerminationReason.OPTIMAL:
        raise SystemExit(f"{n} navires : réponse non prouvée ({r.termination.reason.name})")
    valeurs = r.variable_values()
    return [voyages[i] for i in x if valeurs[x[i]] > 0.5]


def longueur(flotte):
    return sum(x[0] for x in flotte)


def plus_long(flotte):
    return max(x[0] for x in flotte)


def baisser(voyages, n, flotte, total=None):
    """Le plus petit plafond possible, par dichotomie : on coupe à chaque fois en deux les longueurs encore possibles."""
    valeurs = sorted({x[0] for x in voyages if x[0] <= plus_long(flotte)})
    bas, haut = 0, len(valeurs) - 1
    while bas < haut:
        milieu = (bas + haut) // 2
        essai = choisir(voyages, n, valeurs[milieu], total)
        if essai:
            haut = valeurs.index(plus_long(essai))
        else:
            bas = milieu + 1
    return valeurs[bas]


def plans_communs(voyages, n, tour, precedent):
    """Les deux plans communs pour n navires, ou None si c'est impossible.

    « juste » : le navire le plus mal servi fait le moins de milles possible, puis la flotte aussi.
    « total » : la flotte fait le moins de milles possible, puis le navire le plus mal servi aussi.
    precedent : le plus petit total pour n - 1 navires. Il borne ce qu'un navire peut faire, donc la liste à regarder.
    """
    depart = tour if len(tour) == n else choisir(voyages, n, voyages[-1][0])
    if depart is None:
        return None
    plafond = baisser(voyages, n, depart)
    court = choisir(voyages, n, plafond)
    juste = choisir(voyages, n, plafond, longueur(court), classement=True)

    limite = min(longueur(depart), longueur(juste)) - precedent
    court = choisir(voyages, n, limite)
    plafond = baisser(voyages, n, court, longueur(court))
    return {"total": choisir(voyages, n, plafond, longueur(court), classement=True), "juste": juste}


def laisser_la_place(q, voyages):
    """Les plans « sites au choix » qui se gênent, et les milles de plus pour celui qui évite tous les créneaux de l'autre."""
    sortie = []
    for c in (dict(r) for r in q(CONFLITS, calcul="choix")):
        plans = {x: next(dict(r["s"]) for r in q(SCENARIOS, route=x) if r["s"]["calcul"] == "choix") for x in (c["a"], c["b"])}
        for cede, garde in ((c["a"], c["b"]), (c["b"], c["a"])):
            v = voyages[cede]
            avant = {a: f["fermees"] for a, f in v["fiches"].items()}
            for e in plans[garde]["escales"]:
                k = 2 * (date.fromisoformat(e["date"]) - v["premier"]).days + (1 if e["moment"] == "matin" else 2)
                f = v["fiches"][e["lieu"]]
                if 1 <= k <= v["nb"] and (f["type"] == "site" or f["debarquement"] or e["activite"] == "débarquement"):
                    f["fermees"] = sorted({*f["fermees"], k})
            par_nombre, _ = explorer(v, plafond=v["reel"]["milles"])
            for a, f in v["fiches"].items():
                f["fermees"] = avant[a]
            milles = min(m for n, m in par_nombre.items() if n >= v["demandes"]["especes"])
            sortie.append({**{x: c[x] for x in ("site", "date", "moment")}, "cede": cede, "garde": garde,
                           "milles": plans[cede]["milles"], "surcout": round(milles - plans[cede]["milles"], 1)})
    return sortie


def scenarios(v, n, partage, flotte):
    """Les voyages d'une flotte, prêts à ranger dans le graphe. Le navire 1 est le mieux servi, ou le premier arrivé."""
    if partage != "tour":
        flotte = sorted(flotte, key=lambda x: x[0])
    for rang, (_, plan, _) in enumerate(flotte, 1):
        erreurs = controler(plan, v["fiches"], v["mer"], v["nb"], v["reference"], v["vitesse"], v["permis"])
        if erreurs:
            raise SystemExit(f"{n} navires, {PARTAGES[partage].lower()}, navire {rang} : " + " ; ".join(erreurs))
        ind, especes = bilan(plan, v["fiches"], v["mer"], v["nb"], v["fiche"], v["vitesse"])
        yield {"id": f"flotte-{n}-{partage}-{rang}", "calcul": "flotte", "ordre": rang, "nom": f"Navire {rang} sur {n}", "navires": n, "partage": partage,
               "rang": rang, **({} if partage == "tour" else {"optimum_prouve": True}), **ind, "liste_especes": especes,
               "escales": decrire(plan, v["fiches"], v["mer"], v["premier"])}


def verifier_le_tour(v, tour):
    """Refait « chacun son tour » avec la programmation dynamique de compromis.py. Le programme s'arrête en cas d'écart."""
    for n in range(len(tour) + 1):
        par_nombre, _ = explorer(v)
        milles = min((m for e, m in par_nombre.items() if e >= v["demandes"]["especes"]), default=None)
        attendu = tour[n][0] / 10 if n < len(tour) else None
        if milles != attendu:
            raise SystemExit(f"Navire {n + 1} : {attendu} milles avec la liste, {milles} avec la programmation dynamique")
        for a, k in tour[n][2] if n < len(tour) else ():
            v["fiches"][a]["fermees"].append(k)


def tout_calculer(q):
    voyages = {r["id"]: lire_voyage(q, dict(r)) for r in q(ROUTES)}
    v = voyages[MODELE]
    depart = time.time()
    tous = tous_les_voyages(v)
    liste = utiles(v, tous)
    print(f"{MODELE} : {len(tous)} voyages possibles pour un navire, dont {len(liste)} utiles ({time.time() - depart:.0f} s)", flush=True)
    tour, seul = chacun_son_tour(liste), liste[0][0]

    flottes, precedent, n = [], seul, 1
    while communs := plans_communs(liste, n + 1, tour[:n + 1], precedent):
        n, precedent = n + 1, longueur(communs["total"])
        for partage, flotte in {"tour": tour[:n], **communs}.items():
            assert len({c for x in flotte for c in x[2]}) == sum(len(x[2]) for x in flotte), "un créneau sert deux fois"
            plans = list(scenarios(v, n, partage, flotte))
            flottes += plans
            manque = f", {n - len(plans)} navire sans plan" if len(plans) < n else f", total {longueur(flotte) / 10:.1f}"
            print(f"  {n} navires, {PARTAGES[partage].lower():<32}" + " ; ".join(f"{s['milles']:.1f}" for s in plans) + manque
                  + f", le plus mal servi {(plus_long(flotte) - seul) / 10:+.1f}", flush=True)
    print(f"  {n + 1} navires : aucun plan commun ne tient toutes les promesses, c'est prouvé ({time.time() - depart:.0f} s)", flush=True)
    fins = ["+".join(f"{v['fiches'][a]['nom'].split(' (')[0]} {'matin' if k % 2 else 'après-midi'}" for a, k in f) for f in dernier_jour(v, liste)]
    print(f"  Le dernier jour, {len(fins)} façons de finir : {', '.join(fins)}", flush=True)
    verifier_le_tour(lire_voyage(q, next(dict(r) for r in q(ROUTES) if r["id"] == MODELE)), tour)
    print("  Chacun son tour, refait par programmation dynamique : mêmes milles", flush=True)
    return {"route": MODELE, "voyages_possibles": len(tous), "navires_max": n, "conflits": laisser_la_place(q, voyages), "plans": flottes}


def tout_ranger(q, sortie):
    """Dans le graphe : un Scenario par navire et par façon de partager, et une relation YIELDS_TO entre deux plans qui se gênent."""
    q("MATCH (c:Scenario {calcul: 'flotte'}) DETACH DELETE c")
    q("MATCH (:Scenario)-[x:YIELDS_TO]->() DELETE x")
    for s in sortie["plans"]:
        ranger(q, sortie["route"], s)
    q("MATCH (r:Route {id: $route}) SET r.voyages_possibles = $possibles, r.navires_max = $max",
      route=sortie["route"], possibles=sortie["voyages_possibles"], max=sortie["navires_max"])
    for c in sortie["conflits"]:
        n = q("""MATCH (:Route {id: $cede})-[:HAS_SCENARIO]->(a:Scenario {calcul: 'choix'}), (:Route {id: $garde})-[:HAS_SCENARIO]->(b:Scenario {calcul: 'choix'})
                 WHERE a.milles = $milles CREATE (a)-[:YIELDS_TO {surcout: $surcout}]->(b) RETURN count(*) AS n""", **{x: c[x] for x in ("cede", "garde", "milles", "surcout")})[0]["n"]
        if n != 1:
            raise SystemExit(f"{c['cede']} : le plan « même service » a changé dans le graphe. Relancer sans --ranger")

    # Le graphe contrôle la règle lui-même : dans une flotte, jamais deux navires au même site au même moment.
    n = q("""MATCH (a:Scenario {calcul: 'flotte'})-[v:VISITS]->(p:Port)<-[w:VISITS]-(b:Scenario {calcul: 'flotte'})
             WHERE a.navires = b.navires AND a.partage = b.partage AND a.rang < b.rang AND v.date = w.date AND v.moment = w.moment
               AND (p:LandingSite OR 'débarquement' IN [v.activite, w.activite]) RETURN count(*) AS n""")[0]["n"]
    if n:
        raise SystemExit(f"{n} créneau(x) réservé(s) deux fois dans une même flotte")
    print(f"\n{len(sortie['plans'])} voyages de flotte rangés dans Neo4j, aucun créneau réservé deux fois.")
    for c in sortie["conflits"]:
        print(f"{c['site']}, {c['date']} {c['moment']} : si {c['cede']} laisse la place à {c['garde']}, {c['surcout']:+.1f} mille(s)")


def main():
    pilote, base = ouvrir()

    def q(requete, **p):
        return pilote.execute_query(requete, p, database_=base).records

    with pilote:
        if "--ranger" in sys.argv:
            sortie = json.loads(FICHIER.read_text(encoding="utf-8"))
        else:
            sortie = tout_calculer(q)
            FICHIER.write_text(json.dumps(sortie, ensure_ascii=False, indent=1), encoding="utf-8")
        tout_ranger(q, sortie)


if __name__ == "__main__":
    main()
