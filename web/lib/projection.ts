export type Point = [number, number];

// Même projection que les tracés de public/carte.json :
// stéréographique, centrée sur la péninsule, 1 unité = 100 m, y vers le sud.
const rad = (d: number) => (d * Math.PI) / 180;
const RAYON = 63710;
const LAT0 = rad(-64);
const LON0 = rad(-62.5);
export const MILLE = 18.52; // un mille marin en unités de carte

// Au mètre près. Sans cet arrondi, le serveur et Safari trouvent des positions qui diffèrent
// au treizième chiffre après la virgule, et React signale deux pages différentes.
const auMetre = (x: number) => Math.round(x * 100) / 100;

export function projeter(latitude: number, longitude: number): Point {
  const p = rad(latitude);
  const l = rad(longitude) - LON0;
  const k = 2 / (1 + Math.sin(LAT0) * Math.sin(p) + Math.cos(LAT0) * Math.cos(p) * Math.cos(l));
  return [
    auMetre(RAYON * k * Math.cos(p) * Math.sin(l)),
    auMetre(-RAYON * k * (Math.cos(LAT0) * Math.sin(p) - Math.sin(LAT0) * Math.cos(p) * Math.cos(l))),
  ];
}
