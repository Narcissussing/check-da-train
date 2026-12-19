import axios from "axios";
import { dateISOParis, destinationVisite, extraireHoraires, extraireVisites, horairesFuturs } from "./utils.js";

const IDFM_API_KEY = process.env.IDFM_API_KEY;

const URLs = {
  OM: "https://api.open-meteo.com/v1",
  IDFM: "https://prim.iledefrance-mobilites.fr/marketplace",
};
const TIMEOUT_MS = 10_000;
const TIMEOUT_PASSAGES_MS = 4_000;
const PAUSE_DIRECT_MS = 30_000;
const HORIZON_VIDE_MS = 60 * 60_000;

// === Clients HTTP ===

const idfmClient = axios.create({
  baseURL: URLs.IDFM,
  headers: { apikey: IDFM_API_KEY },
  timeout: TIMEOUT_MS,
});

const openMeteoClient = axios.create({
  baseURL: URLs.OM,
  timeout: TIMEOUT_MS,
});

// === IDFM : trains & trafic Ligne P ===

const GARES_NAVITIA = {
  "STIF:StopArea:SP:43161:": {
    id: "68963",
    directions: [["Château-Thierry", "La Ferté-Milon"]],
  },
  "STIF:StopArea:SP:47962:": {
    id: "68984",
    directions: [["Meaux", "Paris Est"], ["Château-Thierry", "La Ferté-Milon"]],
  },
};
const CACHE_THEORIQUE_MS = 20 * 60_000;
const derniersPassages = new Map();
const horairesTheoriques = new Map();
const requetesEnCours = new Map();
const pausesDirect = new Map();
let prochainAppelNavitia = 0;

function envelopperPassages(visites, source, dernierLive) {
  return {
    source,
    dernierLive,
    Siri: { ServiceDelivery: { StopMonitoringDelivery: [{ MonitoredStopVisit: visites }] } },
  };
}

function heureNavitia(horaire) {
  const date = horaire?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/u);
  if (!date) return undefined;
  const [, annee, mois, jour, heure, minute, seconde] = date;
  return dateISOParis(`${annee}-${mois}-${jour}T${heure}:${minute}:${seconde}`).toISOString();
}

function adapterHoraire(passage) {
  const horaire = passage.stop_date_time;
  const direction = passage.display_informations?.direction?.replace(/ \([^()]*\)$/u, "");
  const destination = direction === "Gare de l'Est" ? "Paris Est" : direction;
  const trajet = passage.links?.find(({ type }) => type === "vehicle_journey")?.id;

  return {
    MonitoredVehicleJourney: {
      LineRef: { value: passage.route?.line?.id },
      DestinationName: [{ value: destination }],
      FramedVehicleJourneyRef: { DatedVehicleJourneyRef: trajet },
      MonitoredCall: {
        ExpectedDepartureTime: heureNavitia(horaire?.base_departure_date_time ?? horaire?.departure_date_time),
        ExpectedArrivalTime: heureNavitia(horaire?.base_arrival_date_time ?? horaire?.arrival_date_time),
        DestinationDisplay: [{ value: destination }],
        StopPointName: [{ value: passage.stop_point?.name }],
      },
    },
  };
}

export async function recupererHorairesTheoriques(ref) {
  const cache = horairesTheoriques.get(ref);
  if (cache && Date.now() - cache.recuA < CACHE_THEORIQUE_MS) return cache.visites;

  const gare = GARES_NAVITIA[ref];
  const quai = ref.match(/^STIF:StopPoint:Q:(\d+):$/u)?.[1];
  if (!gare && !quai) return [];
  const arret = gare
    ? `stop_areas/stop_area:IDFM:${gare.id}/lines/line:IDFM:C01730`
    : `stop_points/stop_point:IDFM:${quai}`;
  const type = quai === "19851" ? "arrivals" : "departures";

  // Espace les requêtes simultanées pour respecter le débit PRIM.
  const depart = Math.max(Date.now(), prochainAppelNavitia);
  prochainAppelNavitia = depart + 260;
  if (depart > Date.now()) await new Promise((resolve) => setTimeout(resolve, depart - Date.now()));

  try {
    const { data } = await idfmClient.get(`/v2/navitia/${arret}/${type}`, {
      params: { data_freshness: "base_schedule", count: 100, duration: gare ? 21_600 : 10_800 },
      timeout: TIMEOUT_PASSAGES_MS,
    });
    if (!Array.isArray(data?.[type])) throw new Error("réponse Navitia invalide");
    const visites = data[type]
      .filter(({ stop_date_time }) => !stop_date_time?.additional_informations?.includes(
        type === "departures" ? "drop_off_only" : "pick_up_only",
      ))
      .map(adapterHoraire);
    horairesTheoriques.set(ref, { visites, recuA: Date.now() });
    return visites;
  } catch (error) {
    console.warn("PRIM Navitia", ref, error.response?.status ?? error.code ?? error.message);
    return cache?.visites ?? [];
  }
}

async function chargerPassages(ref) {
  // Après un échec, l'arrêt passe directement au secours pendant 30 s.
  const directEnPause = Date.now() < (pausesDirect.get(ref) ?? 0);
  let videLive = null;
  for (let tentative = 1; !directEnPause && tentative <= 2; tentative += 1) {
    try {
      const { data } = await idfmClient.get("/stop-monitoring", {
        params: { MonitoringRef: ref },
        timeout: TIMEOUT_PASSAGES_MS,
      });
      const service = data?.Siri?.ServiceDelivery;
      const livraisons = service?.StopMonitoringDelivery;
      if (!Array.isArray(livraisons) || !livraisons.length ||
          service.Status === false ||
          livraisons.some((l) => !l || l.Status === false || l.ErrorCondition)) {
        throw new Error("livraison SIRI invalide");
      }
      const visites = extraireVisites(data);
      // Le direct répond parfois « OK » mais vide en plein service (bus de
      // Meaux le matin) : la grille théorique prend alors le relais.
      const horodatage = Date.parse(service.ResponseTimestamp);
      const dernierLive = new Date(Number.isFinite(horodatage) ? horodatage : Date.now()).toISOString();
      if (visites.length === 0) {
        videLive = dernierLive;
        break;
      }
      derniersPassages.set(ref, { visites, dernierLive });
      return envelopperPassages(visites, "live", dernierLive);
    } catch (error) {
      console.warn("PRIM stop-monitoring", ref, `tentative ${tentative}/2`,
        error.response?.status ?? error.code ?? error.message);
      // Un second essai après un délai dépassé ferait attendre l'écran pour rien.
      const delaiDepasse = ["ECONNABORTED", "ETIMEDOUT"].includes(error.code);
      if (delaiDepasse || tentative === 2) {
        pausesDirect.set(ref, Date.now() + PAUSE_DIRECT_MS);
        break;
      }
    }
  }

  const precedent = derniersPassages.get(ref);
  let visites = horairesFuturs(precedent?.visites ?? []);
  const directions = GARES_NAVITIA[ref]?.directions;
  if (directions) {
    const manquantes = directions.filter(
      (groupe) => !visites.some((visite) => groupe.includes(destinationVisite(visite))),
    );
    if (manquantes.length > 0) {
      const horaires = horairesFuturs(await recupererHorairesTheoriques(ref));
      visites = [...visites, ...horaires.filter(
        (visite) => manquantes.some((groupe) => groupe.includes(destinationVisite(visite))),
      )];
    }
  } else if (visites.length === 0) {
    visites = horairesFuturs(await recupererHorairesTheoriques(ref));
  }
  // Un direct vide sans passage prévu dans l'heure est une vraie fin de service.
  const limite = Date.now() + HORIZON_VIDE_MS;
  if (videLive && !visites.some((visite) => Date.parse(extraireHoraires(visite).heure) <= limite)) {
    return envelopperPassages([], "live", videLive);
  }
  return envelopperPassages(visites, visites.length ? "estimated" : null, precedent?.dernierLive ?? null);
}

export function recupererProchainsPassages(ref) {
  if (!requetesEnCours.has(ref)) {
    const requete = chargerPassages(ref).finally(() => requetesEnCours.delete(ref));
    requetesEnCours.set(ref, requete);
  }
  return requetesEnCours.get(ref);
}

export async function recupererInfosTrafic() {
  const { data } = await idfmClient.get("/disruptions_bulk/disruptions/v2", {
    params: { LineRef: "STIF:Line::C01730:" },
  });
  return data;
}

// === Open-Meteo — météo ===

// Une seule requête par ville, évite de multiplier les appels à Open-Meteo.
export async function recupererDonneesMeteo(ville) {
  const { data } = await openMeteoClient.get("/forecast", {
    params: {
      latitude: ville.latitude,
      longitude: ville.longitude,
      current:
        "temperature_2m,apparent_temperature,weather_code,precipitation,is_day,relative_humidity_2m,wind_speed_10m",
      // weather_code ajouté pour le résumé "météo du lendemain" affiché en
      // mode hors-ligne (index [1] du tableau daily) — voir refresh.js.
      daily: "sunrise,sunset,temperature_2m_min,temperature_2m_max,weather_code",
      hourly: "temperature_2m,precipitation,cloud_cover,weather_code",
      timezone: "Europe/Paris",
    },
  });
  return data;
}
