import { jourDe } from "../../dates.js";

export { jourDe };

const nf = (min, max) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: min, maximumFractionDigits: max });
const ENTIER = nf(0, 0);
const DEUX = nf(2, 2);
const LIBRE = nf(0, 3);
const UN = nf(0, 1);
const DEUX_MAX = nf(0, 2);

export const nombre = (v) => LIBRE.format(v);
export const dixieme = (v) => UN.format(v);
// Valeur courte pour un graphique : une décimale, deux sous 1 (0,18 m³ par jour reste lisible).
export const court = (v) => (Math.abs(v) >= 1 ? UN.format(v) : DEUX_MAX.format(v));
export const euros = (v) => `${ENTIER.format(v)} €`;
export const centimes = (v) => `${v === 0 ? "0" : DEUX.format(v)} €`;
export const degres = (v) => `${UN.format(v)} °C`;
export const fourchette = ([a, b], f = euros) => (f(a) === f(b) ? f(a) : `${f(a)} – ${f(b)}`);
export const UNITES = { chauffage: "kWh", eau: "m³" };
export const ICONE_COMPTEUR = { chauffage: "flamme", eau: "goutte" };

export function totalReleve(type, valeur) {
  return `+${nombre(valeur)} ${UNITES[type]}`;
}

export const NOMS = { chauffage: "Chauffage", eau: "Eau" };

const jour = (options) => {
  const f = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", ...options });
  return (iso) => f.format(new Date(iso.length === 7 ? `${iso}-01` : iso));
};
export const dateLongue = jour({ weekday: "long", day: "numeric", month: "long" });
export const dateMoyenne = jour({ day: "numeric", month: "long" });
export const dateAnnee = jour({ day: "numeric", month: "long", year: "numeric" });
export const dateCourte = jour({ day: "numeric", month: "short" });
export const dateChiffres = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
export const initialeJour = (iso) => jour({ weekday: "narrow" })(iso);
export const initialeMois = (iso) => jour({ month: "narrow" })(iso);
export const moisCourt = jour({ month: "short" });
export const dateBouton = jour({ weekday: "short", day: "numeric", month: "short" });
export const dateListe = jour({ day: "numeric", month: "short", year: "numeric" });
export const nomMois = jour({ month: "long" });
export const moisAnnee = jour({ month: "long", year: "numeric" });
export const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Moment d'un relevé, comparable comme du texte ; midi quand l'heure est inconnue (comme le serveur).
export const moment = (r) => `${r.date} ${r.heure || "12:00"}`;
export const heureParis = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
export const quand = (r, aujourd) => `${r.date.slice(0, 4) === aujourd.slice(0, 4) ? dateCourte(r.date) : dateListe(r.date)}${r.heure ? ` ${r.heure}` : ""}`;

export function quandComptable(r, aujourd) {
  const date = jourDe(r);
  return quand(date === r.date ? r : { date }, aujourd);
}

// « 1 404,5 » ou « 1404.5 » : null si vide, NaN si ce n'est pas un nombre.
export function lireNombre(texte) {
  const t = texte.replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  return /^\d+(\.\d*)?$/.test(t) ? Number(t) : NaN;
}
