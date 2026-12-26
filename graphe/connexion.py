"""Connexion à Neo4j. Les identifiants viennent du fichier .env, jamais du code."""
import os
from pathlib import Path

import certifi
from dotenv import load_dotenv

# Sur macOS, Python ne trouve pas toujours les certificats du système.
os.environ.setdefault("SSL_CERT_FILE", certifi.where())

from neo4j import GraphDatabase  # noqa: E402
from neo4j.exceptions import AuthError, ServiceUnavailable  # noqa: E402

RACINE = Path(__file__).resolve().parent.parent
load_dotenv(RACINE / ".env")


def ouvrir():
    """Renvoie le pilote et le nom de la base."""
    manquants = [v for v in ("NEO4J_URI", "NEO4J_USERNAME", "NEO4J_PASSWORD") if not os.getenv(v)]
    if manquants:
        raise SystemExit("Il manque dans .env : " + ", ".join(manquants))
    pilote = GraphDatabase.driver(
        os.environ["NEO4J_URI"],
        auth=(os.environ["NEO4J_USERNAME"], os.environ["NEO4J_PASSWORD"]),
    )
    try:
        pilote.verify_connectivity()
    except AuthError:
        raise SystemExit("Identifiants refusés : le fichier .env ne correspond pas à cette base.") from None
    except (ServiceUnavailable, ValueError):
        raise SystemExit("Base injoignable : vérifie dans Aura que l'instance est en marche, puis réessaie dans une minute.") from None
    return pilote, os.getenv("NEO4J_DATABASE") or None
