import assert from "node:assert/strict";
import { test } from "node:test";
import { calibrer, consigneConseillee, regrouper, tableau, temperatures, verifierIndex } from "../calculs.js";
import { ajouter, estDate, jourDe, jours, enJours, partDe, partDuJour } from "../dates.js";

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
  assert.deepEqual(t.chauffage.parConsigne, []);
  assert.deepEqual(t.quotidien, { chauffage: [], eau: [] });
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

test("seuls les relevés d’avant midi comptent la veille", () => {
  const date = "2027-01-01";
  assert.equal(jourDe({ date, heure: "11:59" }), "2026-12-31");
  assert.equal(jourDe({ date, heure: "12:00" }), date);
  assert.equal(jourDe({ date, heure: null }), date);
});

test("l’eau regroupe les relevés par jour et conserve l’heure du dernier index", () => {
  const releves = [
    { date: "2026-12-01", heure: "13:00", valeur: 20 },
    { date: "2026-12-02", heure: "13:00", valeur: 21, date_avant: "2026-12-01", heure_avant: "13:00", consommation: 1, jours: 1 },
    { date: "2026-12-03", heure: "11:30", valeur: 22, date_avant: "2026-12-02", heure_avant: "13:00", consommation: 1, jours: 0.9375 },
    { date: "2026-12-04", heure: "09:30", valeur: 23, date_avant: "2026-12-03", heure_avant: "11:30", consommation: 1, jours: 22 / 24 },
  ].map((r) => ({ ...r, compteur_id: "eau" }));
  const base = {
    releves, prix: [{ compteur_id: "eau", debut: "2026-01-01", prix_unitaire: 5 }],
    charges: [], temperatures: [], meteo: { jours: [] },
    aujourd: "2026-12-04", maintenant: new Date("2026-12-04T08:30:00Z"),
  };
  const sans = tableau({ ...base, factures: [] });
  assert.deepEqual(sans.eau.litres, [{ date: "2026-12-02", litres: 1032 }, { date: "2026-12-03", litres: 1091 }]);
  assert.equal(sans.compteurs.eau.index, 23);
  assert.equal(sans.compteurs.eau.dernier.heure, "09:30");
  assert.equal(sans.eau.abonnementMois, 0);
  assert.equal(sans.eau.coutMois, sans.eau.eauMois);
  const avec = tableau({ ...base, factures: [
    { compteur_id: "eau", type: "consommation", date: "2026-07-01", consommation: 2, abonnement: 18, montant: 28 },
  ] });
  assert.equal(avec.eau.abonnementMois, 3);
  assert.equal(avec.eau.coutMois, sans.eau.coutMois + 3);
  assert.deepEqual(avec.eau.prochaine, { mois: "2026-12", m3: 1, de: 22, a: 23, prix: 5, abonnement: 18, montant: 23 });
});

test("un relevé du 1er janvier au matin entre dans le bilan précédent", () => {
  const t = tableau({
    releves: [
      { compteur_id: "chauffage", date: "2026-12-31", heure: "09:00", valeur: 100 },
      { compteur_id: "chauffage", date: "2027-01-01", heure: "09:00", valeur: 110, date_avant: "2026-12-31",
        heure_avant: "09:00", consommation: 10, jours: 1, montant: 2 },
    ],
    prix: [
      { compteur_id: "chauffage", debut: "2026-01-01", prix_unitaire: 0.2 },
      { compteur_id: "chauffage", debut: "2027-01-01", prix_unitaire: 0.4 },
    ],
    charges: [], factures: [], temperatures: [], meteo: { jours: [] },
    aujourd: "2027-01-01", maintenant: new Date("2027-01-01T08:00:00Z"),
  });
  assert.equal(t.chauffage.annees[0].reel, 10);
  assert.deepEqual(t.chauffage.annees[0].cout, [2, 2]);
  assert.equal(t.chauffage.annees[1].reel, 0);
});

test("le cadran calcule les mêmes remboursements que les conseils", () => {
  const releves = [
    { compteur_id: "chauffage", date: "2026-10-15", valeur: 100 },
    { compteur_id: "chauffage", date: "2026-12-01", valeur: 300, date_avant: "2026-10-15",
      consommation: 200, jours: 47, consigne: 21, montant: 40 },
  ];
  const t = tableau({
    releves, prix: [{ compteur_id: "chauffage", debut: "2026-01-01", prix_unitaire: 0.2 }],
    charges: [{ nature: "provision", periodicite: "mois", debut: "2026-01-01", montant: 40 }],
    factures: [], temperatures: [{ debut: "2026-10-15", consigne: 21 }],
    meteo: { jours: jours("2026-01-01", "2026-12-02").map((date) => ({ date, moyenne: 7, prevision: false })) },
    aujourd: "2026-12-01", maintenant: new Date("2026-12-01T11:00:00Z"),
  });
  const { conseils, parConsigne } = t.chauffage;
  assert.equal(parConsigne.length, 19);
  assert.equal(parConsigne[0].consigne, 16);
  assert.equal(parConsigne.at(-1).consigne, 25);
  for (const { comparaison } of conseils) {
    for (const x of comparaison.filter(({ consigne }) => consigne >= 16 && consigne <= 25)) {
      assert.deepEqual(parConsigne.find((v) => v.consigne === x.consigne), x);
    }
  }
});

function historique(compteur_id, index) {
  return index.map(([date, heure, valeur], i) => {
    const avant = index[i - 1];
    if (!avant) return { compteur_id, date, heure, valeur };
    const [date_avant, heure_avant, valeurAvant] = avant;
    return { compteur_id, date, heure, valeur, date_avant, heure_avant, consommation: valeur - valeurAvant,
      jours: enJours(date) - enJours(date_avant) + partDe(heure) - partDe(heure_avant) };
  });
}

function tableauGraphique(releves, aujourd, meteo = []) {
  return tableau({ releves, charges: [], factures: [], temperatures: [],
    meteo: { jours: meteo }, aujourd, maintenant: new Date(`${aujourd}T15:00:00Z`),
    prix: [{ compteur_id: "chauffage", debut: "2026-01-01", prix_unitaire: 0.2 }] });
}

test("les moyennes des relevés couvrent chaque jour comptable et utilisent son prix", () => {
  const releves = historique("chauffage", [
    ["2026-11-25", "13:00", 100], ["2026-11-29", "13:00", 140],
    ["2026-12-02", "13:00", 176], ["2026-12-03", "13:00", 186], ["2026-12-04", "10:00", 201],
  ]);
  const t = tableauGraphique(releves, "2026-12-04");
  const { chauffage } = t.quotidien;
  assert.equal(chauffage[0].date, "2026-11-26");
  assert.equal(chauffage.at(-1).date, "2026-12-03");
  const j = chauffage.find((r) => r.date === "2026-12-01");
  assert.deepEqual(j, { date: "2026-12-01", valeur: 12, cout: 12 * 0.2, debut: "2026-11-30", fin: "2026-12-02", temperature: null });
});

test("la température d’une période est pondérée par les heures lues", () => {
  const releves = historique("chauffage", [["2026-12-01", "18:00", 20], ["2026-12-02", "18:00", 30]]);
  const meteo = [{ date: "2026-12-01", moyenne: 2, prevision: true }, { date: "2026-12-02", moyenne: 10, prevision: true }];
  assert.equal(tableauGraphique(releves, "2026-12-02", meteo).rythmes.chauffage[0].temperature, 8);
  assert.equal(tableauGraphique(releves, "2026-12-02", meteo.slice(0, 1)).rythmes.chauffage[0].temperature, null);
});
