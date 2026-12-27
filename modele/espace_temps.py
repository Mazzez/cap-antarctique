"""Le problème de noyau.py, écrit autrement : un chemin dans un graphe espace-temps.

Un nœud est « ce lieu, à cette demi-journée ». Un arc est un trajet. Un voyage est un chemin d'Ushuaia à Ushuaia.
Tout est linéaire : HiGHS, livré avec OR-Tools, prouve l'optimum des voyages où le premier modèle cale.
La page utilise la même écriture pour refaire une suite (web/lib/solveur.ts). Les formules sont dans MODELE.md.
"""
from collections import defaultdict
from datetime import timedelta

from noyau import PORT, PROCHE, debut, decalage, fin, heures
from ortools.math_opt.python import mathopt

somme = mathopt.fast_sum


def optimiser(lieux, milles, nb, reference, vitesse, demandes, permis=None, departager=True, temps_max=600):
    """Cherche le voyage le plus court qui respecte les demandes. Mêmes données et même réponse que noyau.optimiser.

    demandes   {debarquements, especes, monuments, imposes} et, si besoin, continent (débarquements sur le continent)
               et demi_journees (combien il faut en occuper)
    permis     {(départ, arrivée, 1 si on part à midi, 0 si on part le soir): durée en demi-journées}
               les trajets que le navire a vraiment faits, même s'ils sont plus longs que la règle de temps
    departager False pour s'arrêter au premier plan le plus court, sans regarder les autres
    """
    permis = permis or {}
    fiches = {l["id"]: l for l in lieux}
    modele = mathopt.Model()
    arcs = []  # (départ, arrivée, demi-journée d'arrivée, dixièmes de mille, variable)
    arrive, repart = defaultdict(list), defaultdict(list)  # par nœud (lieu, demi-journée)
    jumeau_vers, jumeau_depuis = defaultdict(list), defaultdict(list)  # deux sites voisins, même demi-journée

    def arc(a, b, k):
        x = modele.add_binary_variable()
        arcs.append((a, b, k, round(10 * milles[a][b]), x))
        return x

    def ouverture(a, k):
        """La première demi-journée où le lieu est ouvert, à partir de k."""
        while k in fiches[a].get("fermees", ()):
            k += 1
        return k

    premiere, derniere = reference
    departs = []
    for a, fiche in fiches.items():
        # Arrivée : à la première demi-journée, le vrai navire était déjà à sa première escale.
        retard = heures(milles[PORT][a] - milles[PORT][premiere], vitesse)
        k = ouverture(a, next(k for k in range(1, nb + 9) if debut(k) - debut(1) >= retard))
        if k <= nb:
            x = arc(PORT, a, k)
            departs.append(x)
            arrive[a, k].append(x)

        # Retour : partir assez tôt pour être à Ushuaia en même temps que le vrai navire.
        avance = heures(milles[PORT][a] - milles[PORT][derniere], vitesse)
        for k in range(1, nb + 1):
            if ouverture(a, k) != k:
                continue
            if fin(nb) - fin(k) >= avance:
                repart[a, k].append(arc(a, PORT, k))
            for b, voisin in fiches.items():
                if a == b:
                    continue
                duree = decalage(heures(milles[a][b], vitesse), k)
                q = ouverture(b, k + min(duree, permis.get((a, b, k % 2), duree)))
                if q <= nb:
                    x = arc(a, b, q)
                    repart[a, k].append(x)
                    arrive[b, q].append(x)
                if milles[a][b] <= PROCHE and fiche["debarquement"] and voisin["debarquement"] and ouverture(b, k) == k:
                    x = arc(a, b, k)
                    jumeau_vers[a, k].append(x)
                    jumeau_depuis[b, k].append(x)

    # Un seul chemin : on part une fois, et on repart de chaque nœud autant de fois qu'on y arrive.
    ligne = modele.add_linear_constraint
    ligne(somme(departs) == 1)
    visites = {a: [] for a in fiches}
    for a in fiches:
        for k in range(1, nb + 1):
            n = (a, k)
            ligne(somme(repart[n]) + somme(jumeau_vers[n]) == somme(arrive[n]) + somme(jumeau_depuis[n]))
            ligne(somme(jumeau_vers[n]) <= somme(arrive[n]))  # deux sites au plus par demi-journée
            visites[a] += [(k, x) for x in arrive[n] + jumeau_depuis[n]]
        ligne(somme(x for _, x in visites[a]) <= 1)  # jamais deux fois le même lieu
        if a in demandes["imposes"]:
            ligne(somme(x for _, x in visites[a]) >= 1)

    def nombre(test):
        """Combien de lieux visités répondent au test."""
        return somme(x for a in fiches if test(fiches[a]) for _, x in visites[a])

    # Demandes des passagers
    vues = []
    for e in sorted(set().union(*(l["especes"] for l in lieux))):
        z = modele.add_variable(lb=0, ub=1)
        ligne(z <= nombre(lambda l: e in l["especes"]))
        vues.append(z)
    especes, monuments = somme(vues), nombre(lambda l: l["monument"])
    ligne(especes >= demandes["especes"])
    ligne(monuments >= demandes["monuments"])
    ligne(nombre(lambda l: l["debarquement"]) >= demandes["debarquements"])
    ligne(nombre(lambda l: l["continent"]) >= demandes.get("continent", 0))
    ligne(somme(x for liste in arrive.values() for x in liste) >= demandes.get("demi_journees", 0))

    total = somme(c * x for *_, c, x in arcs)
    modele.minimize(total)
    # Tous les coûts sont entiers (dixièmes de mille) : un écart de moins de 0,5 prouve l'optimum.
    reglages = mathopt.SolveParameters(time_limit=timedelta(seconds=temps_max), relative_gap_tolerance=0, absolute_gap_tolerance=0.5)

    # 1) Le moins de milles possible.
    r = mathopt.solve(modele, mathopt.SolverType.HIGHS, params=reglages)
    if not r.has_primal_feasible_solution():
        return None
    prouve = r.termination.reason == mathopt.TerminationReason.OPTIMAL
    borne = r.best_objective_bound() / 10
    meilleur, pris = _lire(r, arcs)

    # 2) À milles égaux, la même règle que noyau.py. On interdit le plan trouvé et on recommence,
    #    tant que la réponse est aussi courte.
    if prouve and departager:
        ligne(total <= round(r.objective_value()) + 0.5)
        while True:
            ligne(somme(pris) <= len(pris) - 1)
            r = mathopt.solve(modele, mathopt.SolverType.HIGHS, params=reglages)
            if not r.has_primal_feasible_solution():
                break
            plan, pris = _lire(r, arcs)
            meilleur = min(meilleur, plan, key=lambda p: _rang(p, fiches))
    return {"plan": meilleur, "prouve": prouve, "borne": borne}


def _rang(plan, fiches):
    """Entre deux plans aussi courts : le plus d'espèces et de monuments, le moins de vent fort, puis au plus tôt.

    Le tout dernier critère (l'ordre des fiches) donne toujours le même plan, sur tous les ordinateurs.
    """
    numero = {a: i for i, a in enumerate(fiches)}
    choisies = [fiches[a] for _, a in plan]
    return (
        -len(set().union(*(l["especes"] for l in choisies))) - sum(l["monument"] for l in choisies),
        sum(round(1000 * l["risque"]) for l in choisies),
        sum((1000 + numero[a]) * (k - 1) for k, a in plan),
    )


def _lire(resultat, arcs):
    """Suit les arcs choisis, d'Ushuaia à Ushuaia. Renvoie les escales (demi-journée, lieu), et les variables prises."""
    valeurs = resultat.variable_values()
    choisis = [arc for arc in arcs if valeurs[arc[-1]] > 0.5]
    suivant = {a: (k, b) for a, b, k, _, _ in choisis}
    plan, ici = [], suivant[PORT]
    while ici[1] != PORT:
        plan.append(ici)
        ici = suivant[ici[1]]
    return plan, [arc[-1] for arc in choisis]
