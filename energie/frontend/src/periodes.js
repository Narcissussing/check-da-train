import { ajouter, ecart, jours } from "../../dates.js";
import { dateCourte, dateListe, initialeJour, initialeMois, moisAnnee, moisCourt } from "./format.js";

export const CHOIX = [
  ["7jours", "7 derniers jours"], ["semaine", "Semaine"], ["mois", "Mois"],
  ["annee", "Année"], ["12mois", "12 derniers mois"], ["tout", "Tout"],
];
export const NAVIGABLES = ["semaine", "mois", "annee"];
const mois = (date) => date.slice(0, 7) + "-01";
const annee = (date) => date.slice(0, 4) + "-01-01";
const semaine = (date) => ajouter(date, -((new Date(date).getUTCDay() + 6) % 7));

function ajouterMois(date, n) {
  const d = new Date(mois(date));
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

export function bornes(p, { aujourd, premier, dernier }) {
  const ref = p.ref ?? dernier ?? aujourd;
  switch (p.type) {
    case "semaine": return [semaine(ref), ajouter(semaine(ref), 6)];
    case "mois": return [mois(ref), ajouter(ajouterMois(ref, 1), -1)];
    case "annee": return [annee(ref), `${ref.slice(0, 4)}-12-31`];
    case "12mois": return [ajouterMois(aujourd, -11), ajouter(ajouterMois(aujourd, 1), -1)];
    case "tout": return [premier ?? aujourd, dernier ?? aujourd];
    case "dates": return [p.debut, p.fin];
    default: {
      const fin = dernier === aujourd ? aujourd : ajouter(aujourd, -1);
      return [ajouter(fin, -6), fin];
    }
  }
}

export function decaler(p, sens, contexte) {
  if (!NAVIGABLES.includes(p.type)) return p;
  const [debut] = bornes(p, contexte);
  const ref = p.type === "semaine" ? ajouter(debut, 7 * sens) : ajouterMois(debut, sens * (p.type === "annee" ? 12 : 1));
  const cible = { ...p, ref };
  const [a, b] = bornes(cible, contexte);
  return a > contexte.aujourd || b < (contexte.premier ?? contexte.aujourd) ? p : cible;
}

export function libelle(p, contexte) {
  const [debut, fin] = bornes(p, contexte);
  if (p.type === "annee") return debut.slice(0, 4);
  if (p.type === "mois") return `${moisCourt(debut)} ${debut.slice(0, 4)}`;
  if (p.type !== "dates" && p.type !== "semaine") return CHOIX.find(([type]) => type === p.type)?.[1];
  if (debut === fin) return dateListe(debut);
  if (debut.slice(0, 7) === fin.slice(0, 7)) return `${Number(debut.slice(8))} – ${dateCourte(fin)}`;
  const f = debut.slice(0, 4) === fin.slice(0, 4) ? dateCourte : dateListe;
  return `${f(debut)} – ${f(fin)}`;
}

function plagePrecedente(p, debut, fin, contexte) {
  if (NAVIGABLES.includes(p.type)) {
    const cible = decaler(p, -1, contexte);
    return cible === p ? null : bornes(cible, contexte);
  }
  if (p.type === "12mois") return [ajouterMois(debut, -12), ajouter(debut, -1)];
  if (p.type === "tout") return null;
  return [ajouter(debut, -ecart(debut, fin) - 1), ajouter(debut, -1)];
}

export function decouper(quotidien, [debut, fin], { aujourd, temperatures, granularite } = {}) {
  const pas = granularite ?? (ecart(debut, fin) < 31 ? "jour" : fin < ajouterMois(debut, 24) ? "mois" : "an");
  const tranches = [];
  for (let date = debut; date <= fin;) {
    const suite = pas === "jour" ? ajouter(date, 1) : pas === "mois" ? ajouterMois(date, 1) : ajouterMois(annee(date), 12);
    const dernier = suite <= fin ? ajouter(suite, -1) : fin;
    const relevements = jours(date, ajouter(dernier, 1));
    const mesures = relevements.map((j) => j <= aujourd ? quotidien.get(j) : null).filter(Boolean);
    const mesure = mesures[0];
    const temperaturesLues = temperatures ? relevements.map((j) => j <= aujourd ? temperatures[j] : null).filter((t) => t != null) : [];
    tranches.push({
      date, dernier, pas, valeur: mesure ? mesures.reduce((s, j) => s + j.valeur, 0) : null,
      cout: mesures.reduce((s, j) => s + j.cout, 0),
      debut: pas === "jour" ? mesure?.debut : undefined, fin: pas === "jour" ? mesure?.fin : undefined,
      temperature: temperatures ? temperaturesLues.length ? temperaturesLues.reduce((a, b) => a + b, 0) / temperaturesLues.length : null : undefined,
    });
    date = suite;
  }
  return tranches;
}

export function cumuler(tranches, datesReleves, quotidien, aujourd) {
  let total = 0;
  return tranches.map((p) => {
    let point = null;
    for (const date of jours(p.date, ajouter(p.dernier, 1))) {
      const jour = date <= aujourd ? quotidien.get(date) : null;
      if (jour) total += jour.valeur;
      if (jour && datesReleves.has(date)) point = { date, total };
    }
    return { ...p, point };
  });
}

export function seriesPeriode(p, contexte, quotidien, datesReleves, temperatures) {
  const plage = bornes(p, contexte);
  const tranches = decouper(quotidien, plage, { aujourd: contexte.aujourd, temperatures });
  const pas = tranches[0].pas;
  const precedent = plagePrecedente(p, ...plage, contexte);
  const comparer = precedent && [...datesReleves].filter((date) => date >= precedent[0] && date <= precedent[1]).length >= 3;
  const avant = comparer
    ? cumuler(decouper(quotidien, precedent, { aujourd: contexte.aujourd, granularite: pas }), datesReleves, quotidien, contexte.aujourd)
      .map((j, i) => j.point && tranches[i] ? { cle: tranches[i].date, valeur: j.point.total } : null).filter(Boolean)
    : [];
  return { tranches, cumul: cumuler(tranches, datesReleves, quotidien, contexte.aujourd), avant, pas };
}

export function nomTranche(p, dense, i, longueur) {
  if (dense && ![0, 9, 19, longueur - 1].includes(i)) return "";
  if (p.pas === "an") return p.date.slice(0, 4);
  if (p.pas === "mois") return longueur > 8 ? initialeMois(p.date) : moisCourt(p.date);
  if (dense) return String(Number(p.date.slice(8)));
  return `${initialeJour(p.date)} ${Number(p.date.slice(8))}`;
}

export const titreTranche = (p) => p.pas === "an" ? p.date.slice(0, 4) : p.pas === "mois" ? moisAnnee(p.date) : dateListe(p.date);
