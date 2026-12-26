"""Lance toutes les requêtes de requetes.cypher et affiche les résultats."""
import sys

from connexion import RACINE, ouvrir


def texte(v, largeur=60):
    """Une valeur sur une ligne, coupée si elle est trop longue pour le terminal."""
    if v is None:
        return ""
    t = ", ".join(map(str, v)) if isinstance(v, list) else str(v)
    return t if len(t) <= largeur else t[: largeur - 1] + "…"


def main():
    voulues = {a.upper() for a in sys.argv[1:]}  # exemple : python graphe/interroger.py Q1 Q5
    pilote, base = ouvrir()
    with pilote:
        for bloc in (RACINE / "graphe" / "requetes.cypher").read_text(encoding="utf-8").split(";"):
            if not bloc.strip():
                continue
            titre = bloc.strip().splitlines()[0].lstrip("/ ")
            if voulues and titre.split(".")[0] not in voulues:
                continue
            res = pilote.execute_query(bloc, database_=base)
            lignes = [[texte(x) for x in r.values()] for r in res.records]
            largeurs = [max(len(l[i]) for l in [res.keys] + lignes) for i in range(len(res.keys))]
            print(f"\n{titre}\n" + "-" * len(titre))
            for l in [res.keys] + lignes:
                print("  ".join(x.ljust(n) for x, n in zip(l, largeurs)).rstrip())


if __name__ == "__main__":
    main()
