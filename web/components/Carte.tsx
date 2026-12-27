"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { demiJournee, nomCourt } from "@/lib/format";
import { MILLE, projeter, type Point } from "@/lib/projection";
import type { Compatibilite, Donnees, Plan } from "@/lib/types";

interface Traces {
  cote: string;
  nord: string;
  chemins: Record<string, number[]>;
  detours: Record<string, number[]>; // les mêmes routes, quand le chenal Lemaire est fermé
}
/** Une suite recalculée : ce qui est déjà fait, ce qui est fermé. */
export interface VueSuite {
  k0: number;
  fermes: string[];
  lemaire: boolean;
}
interface Vue {
  x: number;
  y: number;
  k: number; // pixels par unité de carte (100 m)
}
interface Etiquette {
  id: string;
  texte: string;
  x: number;
  y: number;
  obligatoire: boolean;
  classe: string;
}

/** Une étiquette placée : son cadre, son point d'attache, et un trait si elle est loin de son point. */
interface Placee extends Etiquette {
  r: number[];
  tx: number;
  ty: number;
  ancre: "start" | "end";
  trait: boolean;
}

const REGIONS: { nom: string; lat: number; lon: number; min: number; max: number; mer?: boolean }[] = [
  { nom: "Shetland du Sud", lat: -62.36, lon: -60.95, min: 0.1, max: 1.2, mer: true },
  { nom: "Île Anvers", lat: -64.56, lon: -63.75, min: 0.25, max: 2 },
  { nom: "Péninsule Antarctique", lat: -65.12, lon: -62.62, min: 0.42, max: 1.6 },
  { nom: "Passage de Drake", lat: -58.9, lon: -64.0, min: 0.01, max: 0.2, mer: true },
  { nom: "Terre de Feu", lat: -53.9, lon: -68.6, min: 0.018, max: 0.2 },
  { nom: "Mer de Weddell", lat: -71.0, lon: -38.0, min: 0.008, max: 0.1, mer: true },
  { nom: "Amérique du Sud", lat: -39.0, lon: -66.5, min: 0, max: 0.04 },
  { nom: "Antarctique", lat: -82.0, lon: -70.0, min: 0, max: 0.04 },
];

// Les côtes sont dessinées jusqu'à 14 000 km du voyage. Ces limites empêchent d'en sortir et de se perdre en pleine mer.
const zoomMin = (largeur: number) => Math.max(0.0085, largeur / 210000);
const borner = (v: Vue): Vue => ({ ...v, x: Math.min(32000, Math.max(-32000, v.x)), y: Math.min(42000, Math.max(-32000, v.y)) });

const LEMAIRE = projeter(-65.101, -63.979);

/** Suite de points entre deux lieux, dans le bon sens. */
function chemin(t: Traces, a: string, b: string, sansLemaire: boolean): Point[] {
  const lire = (cle: string) => (sansLemaire ? t.detours[cle] : undefined) ?? t.chemins[cle];
  const direct = lire(`${a}|${b}`);
  const plat = direct ?? lire(`${b}|${a}`) ?? [];
  const points: Point[] = [];
  for (let i = 0; i < plat.length; i += 2) points.push([plat[i], plat[i + 1]]);
  return direct ? points : points.reverse();
}

/** La route d'un voyage, coupée après les `n` premières escales : ce qui est fait, ce qui reste. */
function route(t: Traces, v: Plan, n = 1, sansLemaire = false) {
  const lieux = v.escales.map((e) => e.lieu);
  if (!lieux.length) return { aller: [], fait: [], zone: [], retour: [] };
  const troncons = lieux.slice(1).map((b, i) => chemin(t, lieux[i], b, sansLemaire && i + 1 >= n));
  return {
    aller: chemin(t, "ushuaia", lieux[0], false),
    fait: troncons.slice(0, n - 1).flat(),
    zone: troncons.slice(n - 1).flat(),
    retour: chemin(t, lieux[lieux.length - 1], "ushuaia", sansLemaire),
  };
}

const faites = (v: Plan, k0: number) => v.escales.filter((e) => demiJournee(e, v.escales[0].date) <= k0).length;

/** Place chaque nom près de son point, sans chevauchement ; un nom facultatif sans place disparaît. */
function placer(noms: Etiquette[], points: Point[], w: number, h: number) {
  const pris: [number, number, number, number][] = points.map(([x, y]) => [x - 7, y - 7, x + 7, y + 7]);
  const touche = (r: number[]) =>
    pris.reduce((s, p) => s + Math.max(0, Math.min(r[2], p[2]) - Math.max(r[0], p[0])) * Math.max(0, Math.min(r[3], p[3]) - Math.max(r[1], p[1])), 0) +
    (r[0] < 4 || r[2] > w - 4 || r[1] < 4 || r[3] > h - 4 ? 400 : 0);
  return noms.flatMap((n): Placee[] => {
    if (n.x < 0 || n.x > w || n.y < 0 || n.y > h) return [];
    const l = n.texte.length * 7.3 + 4;
    let choix: { r: number[]; cout: number; d: number } | null = null;
    for (const d of n.obligatoire ? [11, 26, 44, 64, 90] : [9]) {
      for (const angle of [0, 180, -35, 35, -145, 145, -70, 70, -110, 110]) {
        const a = (angle * Math.PI) / 180;
        const px = n.x + d * Math.cos(a);
        const py = n.y + d * Math.sin(a);
        const x0 = Math.cos(a) >= 0 ? px : px - l;
        const r = [x0, py - 8, x0 + l, py + 8];
        const cout = touche(r) + d * 0.2;
        if (!choix || cout < choix.cout) choix = { r, cout, d };
      }
      if (choix && choix.cout < d * 0.2 + 1) break;
    }
    if (!choix || (!n.obligatoire && choix.cout > 4)) return [];
    pris.push(choix.r as [number, number, number, number]);
    const gauche = choix.r[0] >= n.x;
    return [{ ...n, r: choix.r, tx: gauche ? choix.r[0] + 2 : choix.r[2] - 2, ty: (choix.r[1] + choix.r[3]) / 2, ancre: gauche ? "start" : "end", trait: choix.d > 12 }];
  });
}

export default function Carte({
  donnees, voyage, reel, mode, autreRoute, soucis, sites, suite, choisi, onChoisir,
}: {
  donnees: Donnees;
  voyage: Plan;
  reel: Plan;
  mode: "voyages" | "vrais" | "compromis" | "navire" | "suite" | "jeu" | "flotte";
  autreRoute: string; // le nom de la route en pointillés, dans la légende
  soucis: string[]; // les escales impossibles du voyage composé par le visiteur
  sites: Compatibilite[];
  suite: VueSuite | null;
  choisi: string | null;
  onChoisir: (id: string | null) => void;
}) {
  const boite = useRef<HTMLDivElement>(null);
  const pied = useRef<HTMLDivElement>(null);
  const [traces, setTraces] = useState<Traces | null>(null);
  const [erreur, setErreur] = useState(false);
  const [{ w, h }, setTaille] = useState({ w: 0, h: 0 });
  const [vue, setVue] = useState<Vue>({ x: 0, y: 0, k: 0.5 });
  // Rien ne dit qu'un point s'ouvre : une phrase l'explique, jusqu'au premier site choisi.
  const [astuce, setAstuce] = useState(true);
  useEffect(() => {
    if (choisi) setAstuce(false);
  }, [choisi]);
  const courante = useRef(vue);
  const animation = useRef(0);

  const position = useMemo(
    () => new Map(donnees.lieux.map((l) => [l.id, projeter(l.latitude, l.longitude)])),
    [donnees.lieux],
  );

  useEffect(() => {
    fetch("/carte.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setTraces)
      .catch(() => setErreur(true));
  }, []);

  useEffect(() => {
    if (!boite.current) return;
    const o = new ResizeObserver(([e]) => setTaille({ w: e.contentRect.width, h: e.contentRect.height }));
    o.observe(boite.current);
    return () => o.disconnect();
  }, []);

  const aller = useCallback((cible: Vue, doux = true) => {
    cancelAnimationFrame(animation.current);
    const depart = courante.current;
    const calme = !doux || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();
    const pas = (t: number) => {
      const p = calme ? 1 : Math.min(1, (t - t0) / 550);
      const e = p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
      const k = depart.k * (cible.k / depart.k) ** e;
      // Le déplacement suit le zoom, pour que la cible reste à l'écran.
      // Deux zooms presque égaux (mêmes lieux, autre ordre) donneraient 0 / 0 : la carte disparaîtrait.
      const s = Math.abs(cible.k / depart.k - 1) < 1e-6 ? e : (1 / k - 1 / depart.k) / (1 / cible.k - 1 / depart.k);
      courante.current = { x: depart.x + (cible.x - depart.x) * s, y: depart.y + (cible.y - depart.y) * s, k };
      setVue(courante.current);
      if (p < 1) animation.current = requestAnimationFrame(pas);
    };
    pas(t0);
    if (!calme) animation.current = requestAnimationFrame(pas);
  }, []);

  // Les points tiennent entre les boutons, en haut, et la légende, en bas.
  const cadrer = useCallback(
    (points: Point[], marge: number): Vue => {
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const haut = 72;
      const bas = (pied.current?.offsetHeight ?? 0) + 36;
      const k = Math.max(0.01, Math.min((w - 2 * marge) / Math.max(x1 - x0, 60), (h - haut - bas) / Math.max(y1 - y0, 60), 2.2));
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 - (haut - bas) / 2 / k, k };
    },
    [w, h],
  );

  // Pendant un voyage, on regarde ce qui reste : l'escale en cours et les deux suites, prévue et recalculée.
  // Pour un vrai voyage, les deux routes en entier.
  const k0 = suite?.k0 ?? 0;
  const deuxRoutes = mode === "vrais" || mode === "compromis" || mode === "jeu" || mode === "flotte";
  const vueEscales = useCallback(() => {
    const reste = k0 ? [...voyage.escales.slice(faites(voyage, k0) - 1), ...reel.escales.slice(faites(reel, k0))] : deuxRoutes ? [...voyage.escales, ...reel.escales] : voyage.escales;
    return cadrer(reste.map((e) => position.get(e.lieu)!), Math.min(122, w * 0.14));
  }, [cadrer, voyage, reel, k0, deuxRoutes, position, w]);
  // Pour composer un voyage : tous les sites, et les escales du vrai voyage. La carte ne bouge pas à chaque choix.
  const enJeu = mode === "jeu";
  const vueSites = useCallback(
    () => cadrer([...donnees.lieux.filter((l) => l.type === "site").map((l) => l.id), ...(enJeu ? reel.escales.map((e) => e.lieu) : [])].map((id) => position.get(id)!), enJeu ? Math.min(100, w * 0.12) : 44),
    [cadrer, donnees.lieux, position, enJeu, reel, w],
  );
  const vueRoute = useCallback(
    () => cadrer([position.get("ushuaia")!, ...voyage.escales.map((e) => position.get(e.lieu)!)], 40),
    [cadrer, voyage, position],
  );

  // La carte suit le choix : un lieu, un voyage ou tous les sites.
  const pret = w > 0 && h > 0;
  const premiere = useRef(true);
  useEffect(() => {
    if (!pret) return;
    const p = choisi ? position.get(choisi) : undefined;
    const cible = p ? { x: p[0], y: p[1], k: 1.5 } : mode === "navire" || enJeu ? vueSites() : vueEscales();
    aller(cible, !premiere.current);
    premiere.current = false;
  }, [pret, choisi, mode, enJeu, position, vueSites, vueEscales, aller]);

  const zoomer = (f: number, cx = w / 2, cy = h / 2, doux = true) => {
    const v = courante.current;
    const k = Math.min(6, Math.max(zoomMin(w), v.k * f));
    aller(borner({ x: v.x + (cx - w / 2) * (1 / v.k - 1 / k), y: v.y + (cy - h / 2) * (1 / v.k - 1 / k), k }), doux);
  };

  // Pincer sur le pavé tactile (ou ctrl + molette) zoome ; la molette seule fait défiler la page.
  const zoomerRef = useRef(zoomer);
  zoomerRef.current = zoomer;
  useEffect(() => {
    const el = boite.current;
    if (!el) return;
    const molette = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomerRef.current(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top, false);
    };
    // Safari n'envoie pas de molette quand on pince : il a ses propres événements, avec l'échelle du geste.
    let echelle = 1;
    const pincer = (e: Event) => {
      e.preventDefault();
      const { scale, clientX, clientY } = e as Event & { scale: number; clientX: number; clientY: number };
      const r = el.getBoundingClientRect();
      if (e.type === "gesturechange") zoomerRef.current(scale / echelle, clientX - r.left, clientY - r.top, false);
      echelle = scale;
    };
    el.addEventListener("wheel", molette, { passive: false });
    el.addEventListener("gesturestart", pincer);
    el.addEventListener("gesturechange", pincer);
    return () => {
      el.removeEventListener("wheel", molette);
      el.removeEventListener("gesturestart", pincer);
      el.removeEventListener("gesturechange", pincer);
    };
  }, []);

  const glisse = useRef<{ x: number; y: number; v: Vue } | null>(null);
  const ecran = ([x, y]: Point): Point => [(x - vue.x) * vue.k + w / 2, (y - vue.y) * vue.k + h / 2];
  const ligne = (pts: Point[]) => pts.map((p) => ecran(p).map((c) => c.toFixed(1)).join(",")).join(" ");

  const sansLemaire = suite?.lemaire ?? false;
  const choisie = useMemo(() => (traces ? route(traces, voyage, k0 ? faites(voyage, k0) : 1, sansLemaire) : null), [traces, voyage, k0, sansLemaire]);
  const vraie = useMemo(() => (traces ? route(traces, reel, k0 ? faites(reel, k0) : 1) : null), [traces, reel, k0]);

  const enVoyage = mode !== "navire";
  const escales = enVoyage ? voyage.escales : [];
  const etapes = new Set(escales.map((e) => e.lieu));
  const statut = new Map(sites.map((s) => [s.id, s]));
  const nbFaites = k0 ? faites(voyage, k0) : 0;
  const ici = nbFaites ? voyage.escales[nbFaites - 1] : null;
  const fermes = new Set(suite?.fermes);
  const abandonnes = new Set(k0 || deuxRoutes ? reel.escales.map((e) => e.lieu).filter((id) => !etapes.has(id)) : []);
  const autres = donnees.lieux.filter((l) => (l.type === "site" || abandonnes.has(l.id)) && !etapes.has(l.id));

  const faite = new Set(voyage.escales.slice(0, nbFaites).map((e) => e.lieu));
  if (ici) faite.delete(ici.lieu);
  const barrage = sansLemaire && vue.k > 0.3 ? ecran(LEMAIRE) : null;

  const noms: Etiquette[] = [
    ...(barrage ? [{ id: "lemaire", texte: "Chenal Lemaire, fermé", x: barrage[0], y: barrage[1], obligatoire: true, classe: "bloque" }] : []),
    ...escales.map((e) => {
      const [x, y] = ecran(position.get(e.lieu)!);
      return { id: e.lieu, texte: `${e.ordre}  ${nomCourt(e.nom)}`, x, y, obligatoire: vue.k > 0.3, classe: soucis.includes(e.lieu) ? "etape bloque" : "etape" };
    }),
    ...autres.map((l) => {
      const [x, y] = ecran(position.get(l.id)!);
      const bloque = enVoyage ? fermes.has(l.id) : statut.get(l.id)?.statut !== "autorisé";
      return { id: l.id, texte: nomCourt(l.nom) + (enVoyage && bloque ? ", fermé" : ""), x, y, obligatoire: bloque || abandonnes.has(l.id), classe: bloque ? "bloque" : "autre" };
    }),
  ]
    .filter((n) => n.obligatoire || n.classe !== "autre" || vue.k > (enVoyage ? 0.9 : 0.2))
    .filter((n) => !k0 || n.classe !== "etape" || vue.k > 0.6 || !faite.has(n.id))
    .sort((a, b) => Number(b.obligatoire) - Number(a.obligatoire));
  const points = [...escales.map((e) => position.get(e.lieu)!), ...autres.map((l) => position.get(l.id)!), ...(barrage ? [LEMAIRE] : [])];
  const places = pret ? placer(noms, points.map(ecran), w, h) : [];
  const regions = REGIONS.filter((r) => vue.k >= r.min && vue.k <= r.max)
    .map((r) => ({ ...r, p: ecran(projeter(r.lat, r.lon)), demi: r.nom.length * 3.8 }))
    .filter(({ p, demi }) => !(astuce && w >= 640 && p[0] + demi > w - 300 && p[1] < 64)) // sinon l'astuce les couvre
    .filter(({ p, demi }) => !places.some((n) => n.r[0] < p[0] + demi && n.r[2] > p[0] - demi && n.r[1] < p[1] + 5 && n.r[3] > p[1] - 13));

  const echelle = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((m) => m * MILLE * vue.k > 60) ?? 500;
  const [ux, uy] = ecran(position.get("ushuaia") ?? [0, 0]);

  return (
    <div
      ref={boite}
      className="carte"
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse" || e.button !== 0) return;
        cancelAnimationFrame(animation.current);
        glisse.current = { x: e.clientX, y: e.clientY, v: courante.current };
      }}
      onPointerMove={(e) => {
        const g = glisse.current;
        if (!g || Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        courante.current = borner({ ...g.v, x: g.v.x - (e.clientX - g.x) / g.v.k, y: g.v.y - (e.clientY - g.y) / g.v.k });
        setVue(courante.current);
      }}
      onPointerUp={() => (glisse.current = null)}
      onPointerCancel={() => (glisse.current = null)}
    >
      <svg width={w} height={h} role="img" aria-label={k0 ? `Carte de la suite recalculée : ${voyage.nom}` : enVoyage ? `Carte du voyage : ${voyage.nom}` : "Carte des 24 sites de débarquement"}>
        {traces && (
          <g transform={`translate(${w / 2 - vue.x * vue.k} ${h / 2 - vue.y * vue.k}) scale(${vue.k})`}>
            <path className="terre" d={traces.nord} />
            <path className="terre" d={traces.cote} />
          </g>
        )}

        {regions.map((r) => (
          <text key={r.nom} className={r.mer ? "region mer" : "region"} x={r.p[0]} y={r.p[1]} textAnchor="middle">{r.nom}</text>
        ))}

        {enVoyage && vraie && voyage.id !== reel.id && (
          <polyline className="route reelle" points={ligne([...(k0 ? [] : vraie.aller), ...vraie.zone, ...vraie.retour])} />
        )}
        {enVoyage && choisie && (
          <>
            <polyline className="route traversee" points={ligne(choisie.aller)} />
            <polyline className="route traversee" points={ligne(choisie.retour)} />
            {choisie.fait.length > 0 && <polyline className="route faite" points={ligne(choisie.fait)} />}
            <polyline className="route" points={ligne(choisie.zone)} />
          </>
        )}
        {barrage && <path className="barrage" d={`M${barrage[0] - 7} ${barrage[1] - 7}l14 14m0-14l-14 14`} />}

        {vue.k < 0.2 && (
          <g className="port">
            <rect x={ux - 4} y={uy - 4} width={8} height={8} />
            <text className="nom" x={ux + 9} y={uy + 5}>Ushuaia</text>
          </g>
        )}

        {places.filter((p) => p.trait).map((p) => (
          <line key={p.id} className="rappel" x1={p.x} y1={p.y} x2={p.tx} y2={p.ty} />
        ))}

        {autres.map((l) => {
          const [x, y] = ecran(position.get(l.id)!);
          const etat = !enVoyage ? (statut.get(l.id)?.statut ?? "autorisé") : fermes.has(l.id) ? "interdit" : "discret";
          return (
            <g key={l.id} className={`site ${etat}`} onClick={() => onChoisir(l.id)}>
              <circle className="cible" cx={x} cy={y} r={11} />
              <circle className="point" cx={x} cy={y} r={etat === "discret" ? 3 : 5} />
              {etat === "interdit" && <path className="croix" d={`M${x - 3} ${y - 3}l6 6m0-6l-6 6`} />}
              <title>{l.nom}</title>
            </g>
          );
        })}
        {escales.map((e) => {
          const [x, y] = ecran(position.get(e.lieu)!);
          return (
            <g key={e.lieu} className={`escale ${e.activite === "zodiac" ? "zodiac" : "debarquement"}${faite.has(e.lieu) ? " faite" : ""}${soucis.includes(e.lieu) ? " souci" : ""}`} onClick={() => onChoisir(e.lieu)}>
              <circle className="cible" cx={x} cy={y} r={12} />
              <circle className="point" cx={x} cy={y} r={5.5} />
              <title>{`${e.nom}, ${e.activite}`}</title>
            </g>
          );
        })}
        {ici && <circle className="ici" cx={ecran(position.get(ici.lieu)!)[0]} cy={ecran(position.get(ici.lieu)!)[1]} r={10} />}
        {choisi && position.has(choisi) && (
          <circle className="anneau" cx={ecran(position.get(choisi)!)[0]} cy={ecran(position.get(choisi)!)[1]} r={12} />
        )}

        {places.map((p) => (
          <text key={p.id} className={`nom ${p.classe}${p.id === choisi ? " choisi" : ""}`} x={p.tx} y={p.ty + 4.5} textAnchor={p.ancre}>
            {p.texte}
          </text>
        ))}
      </svg>

      {erreur && <p className="carte-message">La carte ne s'est pas chargée. Rechargez la page.</p>}

      <div className="pied" ref={pied}>
        <div className="legende">
          {enVoyage ? (
            <>
              <span><i className="cle debarquement" />Débarquement</span>
              <span><i className="cle zodiac" />Sortie en zodiac</span>
              {voyage.id !== reel.id && <span><i className="cle reelle" />{autreRoute}</span>}
              {soucis.length > 0 && <span><i className="cle souci" />À corriger</span>}
              {suite && <span><i className="cle ici" />Escale en cours</span>}
              {fermes.size > 0 && <span><i className="cle interdit" />Fermé</span>}
            </>
          ) : (
            <>
              <span><i className="cle debarquement" />Autorisé</span>
              <span><i className="cle deconseille" />Déconseillé</span>
              <span><i className="cle interdit" />Interdit</span>
            </>
          )}
          {astuce && w > 0 && w < 640 && <span>Touchez un site pour ouvrir sa fiche</span>}
        </div>
        <div className="echelle" aria-hidden="true">
          <span style={{ width: echelle * MILLE * vue.k }} />
          {echelle} {echelle > 1 ? "milles marins" : "mille marin"}
        </div>
      </div>
      {astuce && w >= 640 && <p className="astuce">Cliquez sur un site pour ouvrir sa fiche</p>}
      <div className="zoom">
        <button type="button" onClick={() => zoomer(1.6)} aria-label="Zoomer">+</button>
        <button type="button" onClick={() => zoomer(1 / 1.6)} aria-label="Dézoomer">−</button>
        <button type="button" className="large" onClick={() => { onChoisir(null); aller(enVoyage ? vueEscales() : vueSites()); }}>
          {suite ? "La suite" : enVoyage ? "Les escales" : "Les sites"}
        </button>
        {enVoyage && <button type="button" className="large" onClick={() => aller(vueRoute())}>Toute la route</button>}
      </div>
    </div>
  );
}
