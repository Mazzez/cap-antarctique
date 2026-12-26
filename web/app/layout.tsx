import "@fontsource/b612/400.css";
import "@fontsource/b612/700.css";
import "@fontsource/b612-mono/400.css";
import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cap Antarctique",
  description: "Où débarquer en Antarctique, et dans quel ordre ? Un graphe de connaissances et un modèle d'optimisation pour préparer une croisière d'expédition.",
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f7f9" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1a26" },
  ],
};

// Avant le premier affichage : le style déjà choisi, sinon celui de l'appareil.
const THEME = `try{var t=localStorage.getItem("theme")}catch(e){}document.documentElement.dataset.theme=t||(matchMedia("(prefers-color-scheme: dark)").matches?"nuit":"glace")`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" data-theme="glace" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
