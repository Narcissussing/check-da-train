import { db } from "../famille/base.js";
import { ajouter, aujourdhui } from "./dates.js";

// Même service et mêmes coordonnées que CDT.
export const LIEU = { nom: "Trilport", latitude: 48.9568, longitude: 2.9508 };
const DEBUT = "2020-01-01";
const HEURE = 3600000;
const CHAMPS = "temperature_2m_mean,temperature_2m_min,temperature_2m_max";

const ECRITURE = 6 * HEURE;

let lue = 0;
let ecrite = 0;
let enCours = null;
let actuelle = null;
let jours = null;

async function demander(url, params) {
  const adresse = `${url}?${new URLSearchParams({ latitude: LIEU.latitude, longitude: LIEU.longitude, daily: CHAMPS, timezone: "Europe/Paris", ...params })}`;
  const reponse = await fetch(adresse, { signal: AbortSignal.timeout(15000) });
  if (!reponse.ok) throw new Error(`Open-Meteo ${reponse.status}`);
  return reponse.json();
}

async function enregistrer({ daily: d }, aujourd) {
  const i = d.time.map((_, n) => n).filter((n) => d.temperature_2m_mean[n] !== null);
  if (!i.length) return;
  // Une mesure n'est jamais remplacée par une prévision.
  await db.query(
    `INSERT INTO reference.meteo (lieu, date, moyenne, mini, maxi, prevision)
     SELECT $1, * FROM unnest($2::date[], $3::numeric[], $4::numeric[], $5::numeric[], $6::boolean[])
     ON CONFLICT (lieu, date) DO UPDATE SET moyenne = EXCLUDED.moyenne, mini = EXCLUDED.mini, maxi = EXCLUDED.maxi,
       prevision = EXCLUDED.prevision, maj_le = now()
     WHERE reference.meteo.prevision`,
    [LIEU.nom, i.map((n) => d.time[n]), i.map((n) => d.temperature_2m_mean[n]), i.map((n) => d.temperature_2m_min[n]),
      i.map((n) => d.temperature_2m_max[n]), i.map((n) => d.time[n] >= aujourd)]
  );
}

async function relire() {
  jours = (await db.query("SELECT date, moyenne, prevision FROM reference.meteo WHERE lieu = $1 ORDER BY date", [LIEU.nom])).rows;
}

async function actualiser() {
  const aujourd = aujourdhui();
  const prevision = await demander("https://api.open-meteo.com/v1/forecast", { current: "temperature_2m", past_days: 7, forecast_days: 16 });
  actuelle = { temperature: prevision.current.temperature_2m, lue: Date.now() };
  lue = Date.now();
  const fin = jours.filter((j) => !j.prevision).at(-1)?.date;
  const hier = ajouter(aujourd, -1);
  if (Date.now() - ecrite < ECRITURE && fin >= hier) return;
  const debut = fin ? ajouter(fin, 1) : DEBUT;
  if (debut <= hier) await enregistrer(await demander("https://archive-api.open-meteo.com/v1/archive", { start_date: debut, end_date: hier }), aujourd);
  await enregistrer(prevision, aujourd);
  ecrite = Date.now();
  await relire();
}

// Appelée à l'ouverture de l'app : la température de l'heure vient d'Open-Meteo, la base n'est lue qu'au démarrage et écrite toutes les 6 h.
// Sans réseau, l'app garde les jours déjà enregistrés ; nouvel essai après 5 minutes.
export async function meteo() {
  if (!jours) await relire();
  if (Date.now() - lue > HEURE) {
    enCours ??= actualiser().catch((err) => {
      console.error("Météo indisponible :", err.message);
      lue = Date.now() - HEURE + 5 * 60000;
    }).finally(() => (enCours = null));
    await enCours;
  }
  return { lieu: LIEU.nom, jours, actuelle: actuelle && Date.now() - actuelle.lue < 3 * HEURE ? actuelle.temperature : null };
}
