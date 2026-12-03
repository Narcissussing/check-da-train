import assert from "node:assert/strict";
import { test } from "node:test";
import { calibrer, consigneConseillee, regrouper, tableau, temperatures, verifierIndex } from "../calculs.js";
import { ajouter, estDate, jours, partDuJour } from "../dates.js";

const periode = (debut, n, t, consigne, k, apports) => ({
  debut, fin: ajouter(debut, n), consigne, jours: Array(n).fill({ t, part: 1 }), kwh: n * k * Math.max(0, consigne - apports - t),
});

test("jours et dates", () => {
  assert.deepEqual(jours("2026-02-27", "2026-03-02"), ["2026-02-27", "2026-02-28", "2026-03-01"]);
  assert.equal(estDate("2026-02-31"), false);
  assert.equal(estDate("2026-12-02"), true);
});

test("la calibration retrouve la pente et les apports avec assez de relevés", () => {
  const p = [2, 4, 6, 8, 10, 1, 5, 9, 3].map((t, i) => periode(ajouter("2026-10-20", i * 5), 5, t, 21, 0.9, 5));
  const { modeles, calibre } = calibrer(p, "2026-12-10");
  assert.equal(calibre, true);
  assert.ok(Math.abs(modeles[0].apports - 5) < 0.11);
  assert.ok(Math.abs((modeles[0].k + modeles[1].k) / 2 - 0.9) < 0.02);
});

test("avec un seul relevé, les modèles redonnent la consommation lue", () => {
  const passe = [1, 3, 5, 7, 9, 2].map((t, i) => periode(ajouter("2025-11-18", i * 10), 10, t, 21, 1.2, 10));
  const saison = periode("2026-10-15", 48, 8, 21.5, 0.9, 4);
  const { modeles } = calibrer([...passe, saison], "2026-12-02");
  assert.equal(modeles.length, 2);
  for (const m of modeles) assert.ok(Math.abs(48 * m.k * (21.5 - m.apports - 8) - saison.kwh) < 0.5);
});

test("la consigne conseillée respecte le budget", () => {
  const modele = { k: 1, apports: 3 };
  assert.equal(consigneConseillee([modele], 100 * 12, Array(100).fill(6)), 21);
});

test("un index ne peut que monter", () => {
  const autres = [{ date: "2026-12-02", valeur: 1404 }, { date: "2026-12-10", valeur: 1500 }];
  assert.match(verifierIndex(1400, { date: "2026-12-05" }, autres, "kWh"), /^Moins que/);
  assert.match(verifierIndex(1600, { date: "2026-12-05" }, autres, "kWh"), /^Plus que/);
  assert.equal(verifierIndex(1450, { date: "2026-12-05" }, autres, "kWh"), null);
});

test("sans mesure, la température est la normale des années passées", () => {
  const T = temperatures([{ date: "2024-12-10", moyenne: 4 }, { date: "2025-12-10", moyenne: 6 }]);
  assert.equal(T.de("2026-12-10"), 5);
  assert.equal(T.de("2025-12-10"), 6);
});

test("une base vide ne casse pas le tableau", () => {
  const t = tableau({ releves: [], prix: [], charges: [], factures: [], temperatures: [], meteo: { lieu: "Trilport", jours: [], actuelle: null }, aujourd: "2026-12-02" });
  assert.equal(t.compteurs.chauffage, undefined);
  assert.deepEqual(t.releves, []);
});

const eau = (aujourd, maintenant, heure = null) => tableau({
  releves: [
    { id: 1, compteur_id: "eau", date: "2026-11-14", valeur: 66, date_avant: null, consommation: null, jours: null, par_jour: null, montant: null },
    { id: 2, compteur_id: "eau", date: "2026-11-24", valeur: 68, date_avant: "2026-11-14", consommation: 2, jours: 10, par_jour: 0.2, montant: 10, heure },
  ],
  prix: [{ compteur_id: "eau", debut: "2025-01-01", prix_unitaire: 5, estime: false }], charges: [], factures: [], temperatures: [],
  meteo: { lieu: "Trilport", jours: [], actuelle: null }, aujourd, maintenant: new Date(maintenant),
}).compteurs.eau;

test("le compteur avance du dernier relevé jusqu'à maintenant", () => {
  // Relevé supposé fait à midi ; 8 jours plus tard à midi (11 h UTC en hiver).
  assert.ok(Math.abs(eau("2026-12-02", "2026-12-02T11:00:00Z").index - 69.6) < 1e-6);
  // Une heure après, une heure de consommation en plus : pas de saut.
  assert.ok(Math.abs(eau("2026-12-02", "2026-12-02T12:00:00Z").index - 69.6 - 0.2 / 24) < 1e-5);
});

test("le jour du relevé, le compteur repart de l'heure de saisie", () => {
  assert.equal(eau("2026-11-24", "2026-11-24T09:00:00Z", "10:00").index, 68);
  assert.ok(Math.abs(eau("2026-11-24", "2026-11-24T15:00:00Z", "10:00").index - 68.05) < 1e-6);
});

test("minuit ne fait pas sauter le compteur", () => {
  const avant = eau("2026-11-30", "2026-11-30T22:59:59Z").index;
  const apres = eau("2026-12-01", "2026-11-30T23:00:01Z").index;
  assert.ok(apres > avant && apres - avant < 0.00001);
  assert.equal(partDuJour(new Date("2026-11-30T23:00:00Z")), 0);
});

test("deux relevés le même jour : l'index suit l'heure, pas l'ordre de saisie", () => {
  const autres = [{ date: "2026-12-02", heure: "13:29", valeur: 1409 }, { date: "2026-12-02", heure: "09:00", valeur: 1404 }];
  assert.equal(verifierIndex(1406, { date: "2026-12-02", heure: "11:00" }, autres, "kWh"), null);
  assert.match(verifierIndex(1403, { date: "2026-12-02", heure: "11:00" }, autres, "kWh"), /^Moins que/);
  assert.match(verifierIndex(1410, { date: "2026-12-02", heure: "11:00" }, autres, "kWh"), /^Plus que/);
});

test("des relevés rapprochés sont réunis jusqu'à une journée", () => {
  const court = (debut, part, kwh, consigne = 23) => ({ debut, consigne, kwh, jours: [{ t: 5, part }] });
  assert.equal(regrouper([court("2026-12-02", 0.2, 5)]).length, 0);
  const [g] = regrouper([court("2026-12-02", 0.2, 5), court("2026-12-02", 0.5, 6), court("2026-12-03", 0.4, 4)]);
  assert.equal(g.kwh, 15);
});

test("une hausse récente accélère l'estimation sans s'emballer", () => {
  const ligne = (date, heure, valeur, date_avant, heure_avant, consommation, nb, consigne) => ({ id: valeur, compteur_id: "chauffage", date, heure, valeur, date_avant, heure_avant, consommation, jours: nb, par_jour: consommation / nb, montant: 1, consigne });
  const meteo = { lieu: "Trilport", actuelle: null, jours: jours("2026-10-01", "2026-12-20").map((date) => ({ date, moyenne: 8, prevision: date > "2026-12-02" })) };
  const base = [ligne("2026-10-15", null, 993, null, null, null, null, null), ligne("2026-12-02", "09:00", 1404, "2026-10-15", null, 411, 47.875, 21.5)];
  const calculer = (releves) => tableau({ releves, prix: [{ compteur_id: "chauffage", debut: "2025-01-01", prix_unitaire: 0.13, estime: false }], charges: [], factures: [],
    temperatures: [{ debut: "2026-10-15", heure: null, consigne: 21.5 }, { debut: "2026-12-02", heure: "09:00", consigne: 23 }], meteo, aujourd: "2026-12-02", maintenant: new Date("2026-12-02T12:29:00Z") }).compteurs.chauffage.parSeconde * 86400;
  const sans = calculer(base);
  const avec = calculer([...base, ligne("2026-12-02", "13:29", 1409, "2026-12-02", "09:00", 5, 0.1868, 23)]);
  assert.ok(avec > sans * 1.05 && avec < sans * 1.5, `${sans} puis ${avec}`);
});
