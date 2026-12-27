"""Compromis et refus : combien de milles coûte une espèce de plus, et pourquoi le modèle refuse-t-il un site ?

    python modele/compromis.py             calcule tout (environ 3 minutes), range dans le graphe et dans resultats/compromis.json
    python modele/compromis.py --ranger    range dans le graphe les résultats déjà calculés (quelques secondes)

À lancer après modele/cinq_voyages.py. Les promesses du « même service » restent les mêmes, sauf le nombre d'espèces.
Deux méthodes répondent, et le programme s'arrête si elles ne sont pas d'accord :
  - explorer passe en revue tous les voyages possibles : les milles de chaque nombre d'espèces, et de chaque site ;
  - le solveur HiGHS (cinq_voyages.chercher) donne le plan de chaque compromis.
"""
import json
import sys
import time
from collections import defaultdict
from itertools import count, product

import numpy as np

from cinq_voyages import RACINE, ROUTES, SCENARIOS, au_choix, chercher, lire_voyage
from connexion import ouvrir
from noyau import PORT, PROCHE, debut, decalage, fin, heures
from planifier import decrire, ranger

FICHIER = RACINE / "resultats" / "compromis.json"


def explorer(v, plafond=None, impose=None):
    """Tous les voyages possibles, sans solveur, par programmation dynamique.

    Un état : la demi-journée, le dernier lieu, les lieux déjà visités, le nombre de demi-journées occupées, et si le dernier
    lieu est le deuxième site de sa demi-journée. Deux débuts de voyage dans le même état ont le même avenir : on ne garde
    que le plus court. On abandonne un état qui, même au mieux, finit trop tard ou au-delà du plafond.

    plafond  la longueur, en milles, au-delà de laquelle un voyage ne nous intéresse plus (None : pas de limite)
    impose   un lieu à visiter absolument, en plus des sorties en zodiac
    Renvoie le moins de milles pour chaque nombre d'espèces, puis pour chaque lieu.

    Un état tient dans un entier : [demi-journées occupées | un bit par lieu visité | dixièmes de mille sur 16 bits].
    Ajouter une escale revient à faire une addition. NumPy la fait sur des millions d'états à la fois.
    """
    lieux, nb, mer, vitesse, promis = au_choix(v), v["nb"], v["mer"], v["vitesse"], v["demandes"]
    ids, n = [l["id"] for l in lieux], len(lieux)
    milles = np.array([[round(10 * mer[a][b]) if a != b else 0 for b in ids] for a in ids])
    retour = np.array([round(10 * mer[PORT][a]) for a in ids])
    limite = round(10 * plafond) if plafond else 0xFFFF
    bit, une_demi_journee = [1 << 16 + i for i in range(n)], 1 << 16 + n

    def ensemble(test):
        return sum(bit[i] for i, l in enumerate(lieux) if test(l))

    def ouverture(i, k):
        """La première demi-journée où le lieu est ouvert, à partir de k."""
        while k in lieux[i]["fermees"]:
            k += 1
        return k

    def duree(i, j, k):
        """Combien de demi-journées pour aller de i à j, en partant à la fin de la demi-journée k."""
        t = decalage(heures(mer[ids[i]][ids[j]], vitesse), k)
        return min(t, v["permis"].get((ids[i], ids[j], k % 2), t))

    def voisins(i, j):
        return i != j and mer[ids[i]][ids[j]] <= PROCHE and lieux[i]["debarquement"] and lieux[j]["debarquement"]

    # « Au mieux » : le plus court chemin par toutes les escales obligatoires qui restent, en milles puis en demi-journées.
    obligatoires = [i for i, l in enumerate(lieux) if not l["debarquement"] or l["id"] == impose]

    def au_mieux(pas, arrivee):
        t = []
        for groupe in range(1 << len(obligatoires)):
            suites = [pas[:, z] + t[groupe ^ 1 << r][z] for r, z in enumerate(obligatoires) if groupe >> r & 1]
            t.append(np.min(suites, axis=0) if suites else arrivee)
        return np.array(t)

    attente = np.array([[0 if i == j or voisins(i, j) else min(duree(i, j, 1), duree(i, j, 2)) for j in range(n)] for i in range(n)])
    for z in range(n):  # passer par un autre lieu est parfois plus rapide, à cause des trajets permis
        attente = np.minimum(attente, attente[:, [z]] + attente[[z], :])
    milles_restants, temps_restant = au_mieux(milles, retour), au_mieux(attente, np.zeros(n, dtype=int))

    def fusionner(morceaux):
        """Trie les états, et garde le plus court de ceux qui sont identiques."""
        x = np.sort(np.concatenate(morceaux))
        return x[np.concatenate(([True], x[1:] >> 16 != x[:-1] >> 16))]

    a_faire = defaultdict(list)  # (demi-journée, deuxième site ?, dernier lieu) : les états
    premiere, derniere = v["reference"]
    for i, a in enumerate(ids):
        retard = heures(mer[PORT][a] - mer[PORT][premiere], vitesse)
        a_faire[ouverture(i, next(k for k in count(1) if debut(k) - debut(1) >= retard)), 0, i].append(np.array([retour[i] + bit[i] + une_demi_journee]))

    terre, monuments, continent = (ensemble(lambda l: l[c]) for c in ("debarquement", "monument", "continent"))
    avec = [ensemble(lambda l: e in l["especes"]) for e in sorted(set().union(*(l["especes"] for l in lieux)))]
    par_nombre, par_lieu = {}, {}
    for k in range(1, nb + 1):
        for etape in a_faire:
            a_faire[etape] = [fusionner(a_faire[etape])]
        for deuxieme, i in product((0, 1), range(n)):
            if (k, deuxieme, i) not in a_faire:
                continue
            x = fusionner(a_faire.pop((k, deuxieme, i)))
            restent = sum((x & bit[z] == 0).astype(int) << r for r, z in enumerate(obligatoires))

            # S'arrêter ici : le voyage compte s'il rentre à temps et s'il tient les promesses.
            if heures(mer[PORT][ids[i]] - mer[PORT][derniere], vitesse) <= fin(nb) - fin(k):
                y = x[(restent == 0) & (x >= promis["demi_journees"] * une_demi_journee)]
                for lieux_utiles, promesse in ((terre, "debarquements"), (monuments, "monuments"), (continent, "continent")):
                    y = y[np.bitwise_count(y & lieux_utiles) >= promis[promesse]]
                total, especes = (y & 0xFFFF) + retour[i], sum((y & e != 0).astype(int) for e in avec)
                for e in np.unique(especes).tolist():
                    par_nombre[e] = min(par_nombre.get(e, 9999), int(total[especes == e].min()) / 10)
                y, total = y[especes >= promis["especes"]], total[especes >= promis["especes"]]
                for j, a in enumerate(ids):
                    if (y & bit[j]).any():
                        par_lieu[a] = min(par_lieu.get(a, 9999), int(total[y & bit[j] != 0].min()) / 10)

            # Ou continuer : vers une autre demi-journée, ou vers un site voisin sans changer de demi-journée.
            for j in range(n):
                suites = [(ouverture(j, k + duree(i, j, k)), 0)] if i != j else []
                if not deuxieme and voisins(i, j) and ouverture(j, k) == k:
                    suites.append((k, 1))
                for q, deux in suites:
                    if q > nb:
                        continue
                    apres = restent & ~(1 << obligatoires.index(j)) if j in obligatoires else restent
                    y = x + milles[i, j] + bit[j] + (0 if deux else une_demi_journee)
                    garde = (x & bit[j] == 0) & (q + temps_restant[apres, j] <= nb) & ((y & 0xFFFF) + milles_restants[apres, j] <= limite)
                    y = y[garde & (y + (nb - q) * une_demi_journee >= promis["demi_journees"] * une_demi_journee)]
                    if len(y):
                        a_faire[q, deux, j].append(y)
    return dict(sorted(par_nombre.items())), par_lieu


def compromis(v, choix, par_nombre):
    """Le front de Pareto : les plans qu'aucun autre ne bat à la fois sur les espèces et sur les milles.

    Méthode ε-contrainte : on demande au moins 15 espèces, puis 16, puis 17..., et on cherche chaque fois le plus court.
    """
    for n, milles in par_nombre.items():
        if any(m <= milles for e, m in par_nombre.items() if e > n):
            continue  # un autre voyage montre plus d'espèces, sans un mille de plus
        if (n, milles) == (choix["especes"], choix["milles"]):
            plan = {c: x for c, x in choix.items() if c != "name"}
        else:
            r = chercher(v, "choix", especes=n)
            if r is None or (r["especes"], r["milles"]) != (n, milles):
                raise SystemExit(f"{v['id']}, {n} espèces : {milles} milles sans solveur, {r and r['milles']} avec HiGHS")
            plan = {**{c: x for c, x in r.items() if c not in ("plan", "prouve", "borne")}, "optimum_prouve": r["prouve"],
                    "escales": decrire(r["plan"], v["fiches"], v["mer"], v["premier"])}
        print(f"  {n} espèces : {milles} milles", flush=True)
        yield {**plan, "id": f"{v['id']}-{n}-especes", "calcul": "compromis", "ordre": n, "nom": f"{n} espèces"}


def refus(v, choix, par_lieu):
    """Pour chaque site permis mais absent du plan « même service » : de combien de milles s'allonge le voyage si on l'impose ?"""
    for lieu in au_choix(v):
        a = lieu["id"]
        if a in {e["lieu"] for e in choix["escales"]}:
            continue
        milles = par_lieu.get(a) or explorer(v, impose=a)[1].get(a)
        surcout = None if milles is None else round(milles - choix["milles"], 1)
        print(f"  {lieu['nom']} : {'impossible à placer' if surcout is None else f'{surcout:+.1f} milles'}", flush=True)
        yield {"lieu": a, "surcout": surcout}


def tout_calculer(q):
    sortie = []
    for route in q(ROUTES):
        depart, v = time.time(), lire_voyage(q, dict(route))
        choix = next((dict(r["s"]) for r in q(SCENARIOS, route=v["id"]) if r["s"]["calcul"] == "choix"), None)
        if not choix:
            raise SystemExit("Il manque des voyages dans le graphe : lancer d'abord python modele/cinq_voyages.py")
        print(f"\n{v['id']}, {v['nom_navire']}", flush=True)
        par_nombre, par_lieu = explorer(v, plafond=v["reel"]["milles"])
        if max(par_nombre) < len(set().union(*(l["especes"] for l in au_choix(v)))):
            par_nombre, par_lieu = explorer(v)  # voir plus d'espèces demande peut-être un voyage plus long que le vrai
        if min(m for e, m in par_nombre.items() if e >= v["demandes"]["especes"]) != choix["milles"]:
            raise SystemExit(f"{v['id']} : les deux méthodes ne trouvent pas le même plan « même service »")
        sortie.append({"id": v["id"], "navire": v["nom_navire"], "milles": choix["milles"],
                       "compromis": list(compromis(v, choix, par_nombre)), "refus": list(refus(v, choix, par_lieu))})
        print(f"  {time.time() - depart:.0f} s", flush=True)
    return sortie


def tout_ranger(q, sortie):
    """Dans le graphe : un Scenario par compromis, et une relation REJECTS du plan « même service » vers chaque site refusé."""
    q("MATCH (c:Scenario {calcul: 'compromis'}) DETACH DELETE c")
    q("MATCH (:Scenario)-[x:REJECTS]->() DELETE x")
    for v in sortie:
        for s in v["compromis"]:
            ranger(q, v["id"], s)
        n = q("""MATCH (:Route {id: $route})-[:HAS_SCENARIO]->(c:Scenario {calcul: 'choix'}) WHERE c.milles = $milles
                 UNWIND $l AS x MATCH (p:Port {id: x.lieu})
                 CREATE (c)-[:REJECTS {surcout: x.surcout}]->(p) RETURN count(*) AS n""", route=v["id"], milles=v["milles"], l=v["refus"])[0]["n"]
        if n != len(v["refus"]):
            raise SystemExit(f"{v['id']} : le plan « même service » a changé dans le graphe. Relancer sans --ranger")
    print(f"\n{sum(len(v['compromis']) for v in sortie)} compromis et {sum(len(v['refus']) for v in sortie)} refus rangés dans Neo4j.")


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
