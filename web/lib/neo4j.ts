import neo4j, { type Driver } from "neo4j-driver";

// Un seul pilote, gardé entre deux visites. Les identifiants restent sur le serveur.
let pilote: Driver | undefined;

function ouvrir(): Driver {
  const { NEO4J_URI, NEO4J_USERNAME, NEO4J_PASSWORD } = process.env;
  if (!NEO4J_URI || !NEO4J_USERNAME || !NEO4J_PASSWORD) throw new Error("identifiants Neo4j absents");
  pilote ??= neo4j.driver(NEO4J_URI, neo4j.auth.basic(NEO4J_USERNAME, NEO4J_PASSWORD), {
    disableLosslessIntegers: true,
    connectionTimeout: 4000,
    connectionAcquisitionTimeout: 5000,
    maxTransactionRetryTime: 2000,
  });
  return pilote;
}

/** Lance une requête en lecture seule et renvoie des objets simples. */
export async function lire<T>(requete: string, parametres: Record<string, string | number | string[]> = {}): Promise<T[]> {
  const { records } = await ouvrir().executeQuery(requete, parametres, {
    database: process.env.NEO4J_DATABASE || undefined,
    routing: neo4j.routing.READ,
  });
  return records.map((r) => r.toObject() as T);
}

/** Lance une requête d'écriture et renvoie sa première ligne. Une écriture qui ne change rien est une erreur. */
export async function ecrire<T>(requete: string): Promise<T> {
  const { records, summary } = await ouvrir().executeQuery(requete, {}, { database: process.env.NEO4J_DATABASE || undefined });
  if (!records.length || !summary.counters.containsUpdates()) throw new Error("la requête n'a rien écrit");
  return records[0].toObject() as T;
}
