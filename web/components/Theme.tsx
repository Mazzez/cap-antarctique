"use client";

import { useEffect, useState } from "react";

const THEMES = [
  { id: "glace", nom: "Glace" },
  { id: "nuit", nom: "Nuit polaire" },
];

export default function Theme() {
  const [theme, setTheme] = useState<string | null>(null);
  useEffect(() => setTheme(document.documentElement.dataset.theme ?? "glace"), []);

  const changer = (id: string) => {
    document.documentElement.dataset.theme = id;
    setTheme(id);
    try {
      localStorage.setItem("theme", id);
    } catch {
      // Stockage refusé par le navigateur : le choix vaut pour cette visite.
    }
  };

  return (
    <div className="theme" role="group" aria-label="Style de la page">
      {THEMES.map((t) => (
        <button key={t.id} type="button" aria-pressed={theme === t.id} onClick={() => changer(t.id)}>
          {t.nom}
        </button>
      ))}
    </div>
  );
}
