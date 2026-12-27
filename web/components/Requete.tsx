/** Sous chaque figure : d'où viennent les données, et la requête Cypher qui les lit. */
export default function Requete({ source, cypher }: { source: string; cypher: string }) {
  return (
    <div className="requete">
      <p>Source : {source}</p>
      <details>
        <summary>Voir la requête Cypher</summary>
        <pre tabIndex={0} role="region" aria-label="Requête Cypher"><code>{cypher}</code></pre>
      </details>
    </div>
  );
}
