import assert from "node:assert/strict";
import { test } from "node:test";
import axios, { AxiosError } from "axios";
import { extraireDeparts } from "../utils.js";

const actions = new Map();
const appels = [];
const delais = new Map();
const HORODATAGE = "2026-12-03T14:51:00Z";
const FUTUR = "2026-12-03T16:30:00Z";
const MEAUX = "STIF:StopArea:SP:43161:";
const TRILPORT = "STIF:StopArea:SP:47962:";
const HAYETTE = "STIF:StopPoint:Q:427141:";
const FAUVETTES = "STIF:StopPoint:Q:478203:";
let maintenant = new Date("2026-12-03T15:00:00Z").getTime();

function visite(heure, destination = "Château-Thierry", statut = "delayed") {
  return { MonitoredVehicleJourney: {
    DestinationName: [{ value: destination }],
    MonitoredCall: {
      ExpectedDepartureTime: heure,
      AimedDepartureTime: heure === FUTUR ? "2026-12-03T16:24:00Z" : heure,
      DepartureStatus: statut,
    },
  } };
}

function siri(visites) {
  return { Siri: { ServiceDelivery: {
    ResponseTimestamp: HORODATAGE,
    StopMonitoringDelivery: [{ Status: true, MonitoredStopVisit: visites }],
  } } };
}

function horaireNavitia(heure, direction) {
  return {
    stop_date_time: { departure_date_time: heure },
    display_informations: { direction },
  };
}

axios.defaults.adapter = async (config) => {
  const cible = config.params?.MonitoringRef ?? config.url;
  appels.push(cible);
  delais.set(cible, config.timeout);
  const action = actions.get(cible);
  if (!action) throw new Error(`Requête inattendue vers ${cible}`);
  const data = action();
  return { data, status: 200, headers: {}, config };
};
const { recupererProchainsPassages } = await import("../api.js");

function erreur(configCode, status) {
  return () => { throw new AxiosError(configCode, configCode, undefined, undefined, { status }); };
}

test("les horaires de secours PRIM", async (t) => {
  t.mock.method(Date, "now", () => maintenant);
  const logs = t.mock.method(console, "warn", () => {});

  await t.test("500 deux fois, puis passages futurs en cache sans ponctualité", async () => {
    actions.set(MEAUX, () => siri([
      visite(FUTUR),
      visite("2026-12-03T14:55:00Z"),
      visite("2026-12-03T16:45:00Z", "Château-Thierry", "cancelled"),
    ]));
    const direct = await recupererProchainsPassages(MEAUX);
    assert.equal(direct.source, "live");
    assert.equal(extraireDeparts(direct)[0].ecartMinutes, 6);
    actions.set(MEAUX, erreur("ERR_BAD_RESPONSE", 500));
    const secours = await recupererProchainsPassages(MEAUX);
    assert.equal(secours.source, "estimated");
    assert.equal(secours.dernierLive, new Date(HORODATAGE).toISOString());
    const [train, ...autres] = extraireDeparts(secours);
    assert.equal(autres.length, 0);
    assert.equal(train.heure, FUTUR);
    assert.equal(train.statut, undefined);
    assert.equal(train.ecartMinutes, undefined);
    assert.equal(train.ponctualiteLibelle, undefined);
    assert.equal(train.ponctualiteClasse, undefined);
    assert.deepEqual(appels, [MEAUX, MEAUX, MEAUX]);
    assert.deepEqual(logs.mock.calls.map(({ arguments: args }) => args.at(-1)), [500, 500]);
  });

  maintenant += 60_000;
  await t.test("timeout d'un seul arrêt sans second essai, puis Navitia avec horaire Paris", async () => {
    actions.set(TRILPORT, erreur("ECONNABORTED"));
    actions.set(MEAUX, () => siri([visite(FUTUR)]));
    actions.set("/v2/navitia/stop_areas/stop_area:IDFM:68984/lines/line:IDFM:C01730/departures", () => ({
      departures: [horaireNavitia("20261203T173500", "Gare de l'Est (Paris)")],
    }));
    const [trilport, meaux] = await Promise.all([
      recupererProchainsPassages(TRILPORT), recupererProchainsPassages(MEAUX),
    ]);
    assert.equal(trilport.source, "estimated");
    assert.equal(trilport.dernierLive, null);
    assert.equal(extraireDeparts(trilport)[0].heure, "2026-12-03T16:35:00.000Z");
    assert.equal(extraireDeparts(trilport)[0].destination, "Paris Est");
    assert.equal(meaux.source, "live");
    assert.equal(appels.filter((ref) => ref === TRILPORT).length, 1);
    assert.equal(delais.get(TRILPORT), 4_000);
    assert.equal(logs.mock.calls.filter(({ arguments: args }) => args.at(-1) === "ECONNABORTED").length, 1);
  });

  await t.test("API bloquée : pas de nouvel appel direct pendant 30 s", async () => {
    maintenant += 29_000;
    const secours = await recupererProchainsPassages(TRILPORT);
    assert.equal(secours.source, "estimated");
    assert.equal(appels.filter((ref) => ref === TRILPORT).length, 1);
    maintenant += 31_000;
  });

  await t.test("le direct reprend dès le prochain relevé, y compris si le premier essai échoue", async () => {
    const timestamp = "2026-12-03T15:01:00Z";
    let tentatives = 0;
    actions.set(TRILPORT, () => {
      if (++tentatives === 1) erreur("ERR_BAD_RESPONSE", 500)();
      const data = siri([visite(FUTUR)]);
      data.Siri.ServiceDelivery.ResponseTimestamp = timestamp;
      return data;
    });
    const direct = await recupererProchainsPassages(TRILPORT);
    assert.equal(tentatives, 2);
    assert.equal(direct.source, "live");
    assert.equal(direct.dernierLive, new Date(timestamp).toISOString());
    assert.equal(extraireDeparts(direct)[0].ecartMinutes, 6);
  });

  await t.test("aucune estimation si le cache est passé et la grille vide", async () => {
    actions.set(HAYETTE, () => siri([visite("2026-12-03T14:59:00Z")]));
    await recupererProchainsPassages(HAYETTE);
    actions.set(HAYETTE, erreur("ERR_BAD_RESPONSE", 500));
    actions.set("/v2/navitia/stop_points/stop_point:IDFM:427141/departures", () => ({ departures: [] }));
    const resultat = await recupererProchainsPassages(HAYETTE);
    assert.equal(resultat.source, null);
    assert.equal(resultat.dernierLive, new Date(HORODATAGE).toISOString());
    assert.deepEqual(extraireDeparts(resultat), []);
  });

  await t.test("direct vide en service, la grille prend le relais", async () => {
    const QUAI_A = "STIF:StopPoint:Q:15378:";
    actions.set(QUAI_A, () => siri([]));
    actions.set("/v2/navitia/stop_points/stop_point:IDFM:15378/departures", () => ({
      departures: [horaireNavitia("20261203T163000", "Meaux")],
    }));
    const resultat = await recupererProchainsPassages(QUAI_A);
    assert.equal(resultat.source, "estimated");
    assert.equal(extraireDeparts(resultat).length, 1);
  });

  await t.test("grille indisponible au démarrage", async () => {
    actions.set(FAUVETTES, erreur("ERR_BAD_RESPONSE", 500));
    actions.set("/v2/navitia/stop_points/stop_point:IDFM:478203/departures", erreur("ERR_BAD_RESPONSE", 503));
    const resultat = await recupererProchainsPassages(FAUVETTES);
    assert.equal(resultat.source, null);
    assert.equal(resultat.dernierLive, null);
    assert.deepEqual(extraireDeparts(resultat), []);
    assert.equal(logs.mock.calls.at(-1).arguments.at(-1), 503);
  });
});
