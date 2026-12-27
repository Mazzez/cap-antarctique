"""Le modèle : quels lieux visiter, dans quel ordre, à quelle demi-journée.

Famille du problème : « orienteering », une tournée où l'on choisit aussi les lieux.
Les formules sont écrites et expliquées dans MODELE.md.
"""
from ortools.sat.python import cp_model

PORT = "ushuaia"
MATIN, APRES_MIDI, DUREE = 9, 15, 3  # une escale : 9 h - 12 h ou 15 h - 18 h
MARGE = 1.10   # le Plancius a fait 1 656 milles ; le plus court chemin en compte 1 506
PROCHE = 2.0   # milles : deux sites aussi proches se visitent dans la même demi-journée
PENALITE = 2000  # milles : le prix d'une promesse perdue, plus cher que n'importe quel détour


def debut(k):
    """Début de la demi-journée k, en heures depuis minuit du premier jour (k = 1 : premier matin)."""
    return 24 * ((k - 1) // 2) + (MATIN if k % 2 else APRES_MIDI)


def fin(k):
    return debut(k) + DUREE


def heures(milles, vitesse):
    return MARGE * milles / vitesse


def decalage(h, k):
    """Combien de demi-journées plus loin peut-on faire l'escale suivante, après h heures de mer ?"""
    n = 1
    while debut(k + n) - fin(k) < h:
        n += 1
    return n


def optimiser(lieux, milles, nb, reference, vitesse, demandes, temps_max=120, depart=None):
    """Cherche le voyage le plus court qui respecte les demandes.

    lieux      liste de fiches {id, debarquement, especes, monument, risque}
               et, si besoin, fermees : les demi-journées où le lieu est fermé
    milles     milles[a][b], distance en mer entre deux lieux
    nb         nombre de demi-journées dans la zone
    reference  (première, dernière) escale du vrai voyage : elles fixent l'arrivée et le retour
    demandes   {debarquements, especes, monuments, imposes} et, si besoin, escales (débarquements et sorties),
               continent (débarquements sur le continent) et demi_journees (combien il faut en occuper)
    depart     None pour un voyage entier. Pour recalculer une suite (voir suite.py) : (demi-journée, lieu)
               de la dernière escale faite. Les demandes deviennent souples : si tout garder est
               impossible, le plan perd le moins de choses possible.
    """
    n = len(lieux)
    ids = [l["id"] for l in lieux]
    modele = cp_model.CpModel()

    # Décisions
    y = [modele.new_bool_var(f"visite_{i}") for i in ids]
    t = [modele.new_int_var(1, nb, f"demi_journee_{i}") for i in ids]
    apres_midi = [modele.new_bool_var(f"apres_midi_{i}") for i in ids]
    ensemble = [modele.new_bool_var(f"avec_le_precedent_{i}") for i in ids]
    for i in range(n):
        jour = modele.new_int_var(0, nb // 2, "")
        modele.add(t[i] == 2 * jour + 1 + apres_midi[i])
        modele.add(ensemble[i] == 0).only_enforce_if(~y[i])
        modele.add(t[i] == 1).only_enforce_if(~y[i])

    # Une seule tournée, d'Ushuaia à Ushuaia. Un lieu non visité boucle sur lui-même.
    arcs, cout = [], []

    def arc(a, b, distance):
        x = modele.new_bool_var(f"x_{a}_{b}")
        arcs.append((a, b, x))
        cout.append(round(10 * distance) * x)
        return x

    premiere, derniere = reference
    if depart:  # plus aucune escale possible : retour direct
        rentrer = arc(0, 0, milles[depart[1]][PORT])
        modele.add(sum(y) == 0).only_enforce_if(rentrer)
    for i, a in enumerate(lieux):
        arcs.append((i + 1, i + 1, ~y[i]))
        for k in a.get("fermees", ()):
            modele.add(t[i] != k).only_enforce_if(y[i])

        if depart:  # la suite part de la dernière escale faite
            d = milles[depart[1]][a["id"]]
            arrivee = depart[0] + decalage(heures(d, vitesse), depart[0])
        else:  # arrivée : à la première demi-journée, le vrai navire était déjà à sa première escale
            d = milles[PORT][a["id"]]
            retard = heures(d - milles[PORT][premiere], vitesse)
            arrivee = next(k for k in range(1, nb + 1) if debut(k) - debut(1) >= retard)
        x = arc(0, i + 1, d)
        modele.add(t[i] == arrivee).only_enforce_if(x)
        modele.add(ensemble[i] == 0).only_enforce_if(x)

        # Retour : partir assez tôt pour être à Ushuaia en même temps que le vrai navire.
        avance = heures(milles[PORT][a["id"]] - milles[PORT][derniere], vitesse)
        x = arc(i + 1, 0, milles[PORT][a["id"]])
        modele.add(t[i] <= next(k for k in range(nb, 0, -1) if fin(nb) - fin(k) >= avance)).only_enforce_if(x)

        for j, b in enumerate(lieux):
            if i == j:
                continue
            d = milles[a["id"]][b["id"]]
            x = arc(i + 1, j + 1, d)
            suivante = [x]
            if d <= PROCHE and a["debarquement"] and b["debarquement"]:
                modele.add(t[j] == t[i]).only_enforce_if(x, ensemble[j])
                modele.add(ensemble[i] + ensemble[j] <= 1).only_enforce_if(x)  # deux sites au plus
                suivante.append(~ensemble[j])
            else:
                modele.add(ensemble[j] == 0).only_enforce_if(x)
            # Le temps de trajet dépend du départ : 3 h à midi, 15 h la nuit.
            h = heures(d, vitesse)
            modele.add(t[j] == t[i] + decalage(h, 1)).only_enforce_if(*suivante, ~apres_midi[i])
            modele.add(t[j] == t[i] + decalage(h, 2)).only_enforce_if(*suivante, apres_midi[i])
    modele.add_circuit(arcs)

    # Demandes des passagers
    vues = {}
    for e in sorted(set().union(*(l["especes"] for l in lieux))):
        vues[e] = modele.new_bool_var(f"espece_{e}")
        modele.add(vues[e] <= sum(y[i] for i, l in enumerate(lieux) if e in l["especes"]))
    nb_especes = sum(vues.values())
    nb_monuments = sum(y[i] for i, l in enumerate(lieux) if l["monument"])
    manques = []

    def demander(quantite, minimum):
        """Au moins ce minimum. Dans une suite, ce qui manque est permis, mais compté."""
        manque = modele.new_int_var(0, max(0, minimum), "") if depart else 0
        modele.add(quantite + manque >= minimum)
        manques.append(manque)

    demander(nb_especes, demandes["especes"])
    demander(nb_monuments, demandes["monuments"])
    demander(sum(y[i] for i, l in enumerate(lieux) if l["debarquement"]), demandes["debarquements"])
    if "escales" in demandes:
        demander(sum(y), demandes["escales"])
    if "continent" in demandes:
        demander(sum(y[i] for i, l in enumerate(lieux) if l["continent"]), demandes["continent"])
    if "demi_journees" in demandes:  # deux sites voisins n'occupent qu'une demi-journée
        demander(sum(y) - sum(ensemble), demandes["demi_journees"])
    for i, a in enumerate(ids):
        if a in demandes["imposes"]:
            demander(y[i], 1)

    # 1) Le moins de milles possible (et d'abord, dans une suite, le moins de manques).
    total = sum(cout) + 10 * PENALITE * sum(manques)
    modele.minimize(total)
    solveur = cp_model.CpSolver()
    solveur.parameters.max_time_in_seconds = temps_max
    solveur.parameters.num_workers = 8
    etat = solveur.solve(modele)
    if etat not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None
    prouve = etat == cp_model.OPTIMAL
    borne = solveur.best_objective_bound / 10
    plan = _lire(solveur, ids, y, t, ensemble)

    # 2) À milles égaux : le plus d'espèces et de monuments, le moins de vent fort, puis les escales au plus tôt.
    #    Le tout dernier critère (l'ordre des fiches) donne toujours le même plan, sur tous les ordinateurs.
    if prouve:
        modele.add(total == round(solveur.objective_value))
        modele.clear_hints()
        for v in y + t + ensemble:
            modele.add_hint(v, solveur.value(v))
        risque = sum(round(1000 * l["risque"]) * y[i] for i, l in enumerate(lieux))
        au_plus_tot = sum((1000 + i) * t[i] for i in range(n))
        modele.minimize(1_000_000 * (risque - 10_000 * (nb_especes + nb_monuments)) + au_plus_tot)
        solveur.parameters.max_time_in_seconds = temps_max
        if solveur.solve(modele) in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            plan = _lire(solveur, ids, y, t, ensemble)
    return {"plan": plan, "prouve": prouve, "borne": borne}


def _lire(solveur, ids, y, t, ensemble):
    """Liste ordonnée des escales : (demi-journée, lieu)."""
    choisis = [(solveur.value(t[i]), solveur.value(ensemble[i]), a) for i, a in enumerate(ids) if solveur.value(y[i])]
    return [(k, a) for k, _, a in sorted(choisis)]


def controler(plan, fiches, milles, nb, reference, vitesse, permis=None):
    """Refait les calculs sans le solveur. Renvoie la liste des problèmes trouvés (vide si tout va bien).

    permis : les trajets que le vrai navire a faits malgré la règle de temps (voir cinq_voyages.py).
    """
    permis = permis or {}
    problemes = []
    noms = [a for _, a in plan]
    if len(set(noms)) != len(noms):
        problemes.append("un lieu est visité deux fois")
    for (k1, a), (k2, b) in zip(plan, plan[1:]):
        d = milles[a][b]
        if k1 == k2:
            if d > PROCHE or not (fiches[a]["debarquement"] and fiches[b]["debarquement"]):
                problemes.append(f"{a} et {b} ne tiennent pas dans la même demi-journée")
        elif heures(d, vitesse) > debut(k2) - fin(k1) and k2 - k1 < permis.get((a, b, k1 % 2), nb):
            problemes.append(f"pas assez de temps entre {a} et {b}")
    if any(sum(k == q for k, _ in plan) > 2 for q in range(1, nb + 1)):
        problemes.append("plus de deux sites dans la même demi-journée")
    (k1, a), (k2, b) = plan[0], plan[-1]
    if heures(milles[PORT][a] - milles[PORT][reference[0]], vitesse) > debut(k1) - debut(1):
        problemes.append("première escale trop tôt")
    if heures(milles[PORT][b] - milles[PORT][reference[1]], vitesse) > fin(nb) - fin(k2):
        problemes.append("retour trop tard à Ushuaia")
    return problemes
