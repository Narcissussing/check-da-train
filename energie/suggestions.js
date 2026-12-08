import { db } from "../famille/base.js";
import { enregistrerConsigne } from "./base.js";
import { enChauffe } from "./calculs.js";
import { ajouter, aujourdhui, heureDe } from "./dates.js";
import { journee } from "./journee.js";

const HEURE = 3_600_000;
const GARDE = 12 * HEURE;
const SEMAINE = 7 * 24 * HEURE;
let memoire = null;
let lecture = null;
const estWeekend = date => [0, 6].includes(new Date(date + "T12:00:00Z").getUTCDay());
const decalageParis = new Intl.DateTimeFormat("en", { timeZone: "Europe/Paris", timeZoneName: "longOffset" });

export function contexteSuggestions(instant = new Date()) {
  const date = aujourdhui(instant);
  const heure = heureDe(instant);
  const horaire = heure >= "19:00" || (estWeekend(date) && heure >= "08:00" && heure < "12:00");
  // Le chauffage se règle le jour : la nuit, il est déjà baissé.
  const jour = heure >= "10:00" && heure < "22:00";
  return { date, heure, horaire, jour, mois: date.slice(0, 7), debutMois: date.slice(8) <= "07", instant };
}

export function prochaineFenetre(c) {
  const creneaux = (date) => [...(estWeekend(date) ? ["08:00"] : []), "10:00", "19:00"];
  const suivant = creneaux(c.date).find((h) => h > c.heure);
  const date = suivant ? c.date : ajouter(c.date, 1);
  const local = `${date}T${suivant ?? creneaux(date)[0]}:00`;
  const zone = decalageParis.formatToParts(new Date(local + "Z")).find(p => p.type === "timeZoneName").value;
  return Date.parse(local + zone.slice(3));
}

export function verifierHoraireSuggestions(c) {
  return (c.horaire && c.debutMois) || (enChauffe(c.date) && c.heure >= "10:00");
}

export const REPORTS_MINUTES = [30, 60, 180, 360];

export function proposer(etat, exterieur, c, mesures = null) {
  // Une suggestion reportée revient d'elle-même à l'heure dite, sans relire la base.
  return toutesSuggestions(etat, exterieur, c, mesures)
    .filter(s => !(new Date(etat.reports?.[s.id] ?? 0) > c.instant));
}

function toutesSuggestions({ thermostat, consigne, compteurs, releves, rappel }, exterieur, c, mesures) {
  const suggestions = [];
  if (thermostat?.etat === "acceptee" && consigne === thermostat.consigne_avant) {
    suggestions.push({ id: thermostat.proposition, type: "thermostat", sens: thermostat.sens, avant: consigne, cible: thermostat.consigne_cible, exterieur, acceptee: true });
  } else if (c.jour && enChauffe(c.date) && mesures && Number.isFinite(consigne)) {
    const refait = (sens) => thermostat?.sens === sens && thermostat.etat === "refusee"
      && thermostat.consigne_avant === consigne && c.instant - new Date(thermostat.decide_le) < SEMAINE;
    let ancienne = null;
    if (thermostat?.sens === "baisser" && thermostat.etat === "confirmee" && consigne === thermostat.consigne_appliquee) ancienne = thermostat.consigne_avant;
    if (thermostat?.sens === "remonter" && thermostat.etat === "refusee" && consigne === thermostat.consigne_avant) ancienne = thermostat.consigne_cible;
    const cibleBaisse = Math.max(18, Math.round((consigne - 1.5) * 2) / 2);
    const sens = mesures.matin <= 1 && mesures.maxi < 6 && ancienne === null && cibleBaisse < consigne && !refait("baisser") ? "baisser"
      : mesures.matin >= 5 && ancienne > consigne && !refait("remonter") ? "remonter" : null;
    if (sens) {
      const cible = sens === "baisser" ? cibleBaisse : ancienne;
      suggestions.push({ id: `thermostat-${sens}-${c.date}-${consigne}-${cible}`, type: "thermostat", sens, avant: consigne, cible, exterieur, acceptee: false });
    }
  }
  if (c.horaire && c.debutMois && !rappel) {
    const mois = Number(c.mois.slice(5));
    const attendus = mois >= 10 || mois <= 4 ? ["eau", "chauffage"] : ["eau"];
    const manquants = attendus.filter(id => compteurs.includes(id) && !releves.includes(id));
    if (manquants.length) suggestions.push({ id: `releves-${c.mois}`, type: "releves", compteurs: manquants });
  }
  return suggestions;
}

async function lireEtat(client, c) {
  const { rows: [etat] } = await client.query(`
    SELECT
      (SELECT consigne FROM energie.temperatures WHERE debut <= $1 ORDER BY debut DESC LIMIT 1) AS consigne,
      (SELECT ARRAY(SELECT id FROM energie.compteurs)) AS compteurs,
      (SELECT ARRAY(SELECT DISTINCT compteur_id FROM energie.releves WHERE date BETWEEN $2 AND $1)) AS releves,
      (SELECT to_jsonb(s) FROM energie.suggestions s WHERE cle = 'thermostat') AS thermostat,
      EXISTS (SELECT 1 FROM energie.suggestions WHERE cle = $3) AS rappel,
      (SELECT jsonb_object_agg(proposition, jusqua) FROM energie.reports WHERE jusqua > now()) AS reports
  `, [c.date, c.mois + "-01", `releves-${c.mois}`]);
  return etat;
}

export function invaliderSuggestions() {
  memoire = null;
  lecture = null;
}

export async function suggestionsDuFoyer(exterieur, c = contexteSuggestions()) {
  const mesures = enChauffe(c.date) ? await journee(c) : null;
  // Chaque écriture vide cette mémoire : Neon n'est pas réveillé toute la journée.
  if (memoire?.date === c.date && Date.now() - memoire.lue < GARDE) return proposer(memoire.etat, exterieur, c, mesures);
  if (lecture?.date !== c.date) lecture = { date: c.date, resultat: lireEtat(db, c) };
  const enCours = lecture;
  try {
    const etat = await enCours.resultat;
    if (lecture === enCours) memoire = { date: c.date, lue: Date.now(), etat };
    return proposer(etat, exterieur, c, mesures);
  } finally {
    if (lecture === enCours) lecture = null;
  }
}

export async function repondreSuggestion(client, { id, action, consigne, minutes }, exterieur, c) {
  const mesures = enChauffe(c.date) ? await journee(c) : null;
  await client.query("SELECT pg_advisory_xact_lock(26021202)");
  const s = proposer(await lireEtat(client, c), exterieur, c, mesures).find(p => p.id === id);
  if (s && action === "reporter") {
    await client.query("DELETE FROM energie.reports WHERE jusqua <= now()");
    await client.query(`
      INSERT INTO energie.reports (proposition, jusqua) VALUES ($1, now() + make_interval(mins => $2))
      ON CONFLICT (proposition) DO UPDATE SET jusqua = EXCLUDED.jusqua
    `, [s.id, minutes]);
    return true;
  }
  if (!s || (s.type === "releves" && !["refuser", "reporter"].includes(action)) ||
    (action === "accepter" && s.acceptee) || (action === "confirmer" && !s.acceptee)) return false;
  if (action === "confirmer" && consigne !== s.avant) await enregistrerConsigne(client, c.date, c.heure, consigne);
  const changementAttendu = s.sens === "baisser" ? consigne < s.avant : consigne > s.avant;
  const etat = action === "confirmer" && !changementAttendu ? "refusee"
    : { accepter: "acceptee", refuser: "refusee", confirmer: "confirmee" }[action];
  await client.query(`
    INSERT INTO energie.suggestions (cle, proposition, etat, sens, consigne_avant, consigne_cible, consigne_appliquee)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    ON CONFLICT (cle) DO UPDATE SET proposition = EXCLUDED.proposition, etat = EXCLUDED.etat, sens = EXCLUDED.sens,
      consigne_avant = EXCLUDED.consigne_avant, consigne_cible = EXCLUDED.consigne_cible,
      consigne_appliquee = EXCLUDED.consigne_appliquee, decide_le = now()
  `, [s.type === "thermostat" ? "thermostat" : s.id, s.id, etat, s.sens ?? null, s.avant ?? null, s.cible ?? null, action === "confirmer" ? consigne : null]);
  return true;
}
