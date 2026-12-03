import { LIEU } from "./meteo.js";

const ESSAI = 5 * 60_000;
let gardee = null;
let enCours = null;
let prochainEssai = 0;

export function lireJournee({ time, temperature_2m: t }, date) {
  const a = (heure) => t[time.indexOf(`${date}T${heure}:00`)];
  const suite = Array.from({ length: 12 }, (_, i) => a(i + 10));
  return suite.every(Number.isFinite) ? { matin: suite[0], maxi: Math.max(...suite) } : null;
}

// Température de 10 h et maximum jusqu'à 21 h, lus une fois par jour pour que la suggestion ne change pas en route.
export async function journee({ date, heure }) {
  if (gardee?.date === date) return gardee.mesures;
  if (heure < "10:00" || Date.now() < prochainEssai) return null;
  enCours ??= (async () => {
    try {
      const params = new URLSearchParams({ latitude: LIEU.latitude, longitude: LIEU.longitude, hourly: "temperature_2m", timezone: "Europe/Paris", start_date: date, end_date: date });
      const reponse = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: AbortSignal.timeout(6000) });
      if (!reponse.ok) throw new Error(`Open-Meteo ${reponse.status}`);
      const mesures = lireJournee((await reponse.json()).hourly, date);
      if (!mesures) throw new Error("prévision incomplète");
      gardee = { date, mesures };
      return mesures;
    } catch (err) {
      prochainEssai = Date.now() + ESSAI;
      console.error("Météo du jour indisponible :", err.message);
      return null;
    } finally {
      enCours = null;
    }
  })();
  return enCours;
}
