const JOUR = 86400000;
export const enJours = (iso) => Date.parse(iso + "T00:00:00Z") / JOUR;
export const enIso = (jours) => new Date(jours * JOUR).toISOString().slice(0, 10);
export const ajouter = (iso, n) => enIso(enJours(iso) + n);
// Un relevé du matin compte pour la veille.
export const jourDe = (r) => (r.heure && r.heure < "12:00" ? ajouter(r.date, -1) : r.date);
export const ecart = (a, b) => enJours(b) - enJours(a);
export const aujourdhui = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);

// Part du jour déjà passée à cet instant, à l'heure de Paris : 0,5 à midi.
export function partDuJour(instant) {
  const [h, m, s] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(instant).split(":").map(Number);
  return (h * 3600 + m * 60 + s) / 86400;
}

// « 13:29 » à l'heure de Paris.
export const heureDe = (instant = new Date()) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(instant);
export const estHeure = (v) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

// Moment d'un relevé, comparable comme du texte, et part du jour écoulée ; midi quand l'heure est inconnue.
export const moment = (r) => `${r.date} ${r.heure ?? "12:00"}`;
export const partDe = (heure) => (heure ? (Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3, 5))) / 1440 : 0.5);

// Jours entre deux moments, chacun avec sa part : [["2026-12-02", 0.19]].
export function morceaux(debut, partDebut, fin, partFin) {
  return jours(debut, ajouter(fin, 1)).map((j) => [j, (j === fin ? partFin : 1) - (j === debut ? partDebut : 0)]).filter(([, p]) => p > 0);
}

// Liste des jours de a (compris) à b (non compris).
export function jours(a, b) {
  const liste = [];
  for (let j = enJours(a); j < enJours(b); j++) liste.push(enIso(j));
  return liste;
}

// Une vraie date au format AAAA-MM-JJ (le 31 février est refusé).
export const estDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && enIso(enJours(v)) === v;
