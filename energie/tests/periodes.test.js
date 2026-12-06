import assert from "node:assert/strict";
import { test } from "node:test";
import { ajouter, jours } from "../dates.js";
import { bornes, decaler, decouper, libelle, seriesPeriode } from "../frontend/src/periodes.js";

const contexte = { aujourd: "2026-01-03", premier: "2025-12-24", dernier: "2026-01-02" };
const mesure = (date, valeur = 2, debut = date, fin = date) => ({ date, valeur, cout: valeur * 0.2, debut, fin });
const mapper = (liste) => new Map(liste.map((j) => [j.date, j]));

test("les semaines sont alignées sur lundi même autour du Nouvel An", () => {
  const p = { type: "semaine" };
  assert.deepEqual(bornes(p, contexte), ["2025-12-29", "2026-01-04"]);
  assert.match(libelle(p, contexte), /29 déc\. 2025 – 4 janv\. 2026/);
  assert.deepEqual(bornes(decaler(p, -1, contexte), contexte), ["2025-12-22", "2025-12-28"]);
  assert.equal(decaler(p, 1, contexte), p);
  const premiere = decaler(p, -1, contexte);
  assert.equal(decaler(premiere, -1, contexte), premiere);
});

test("février bissextile et granularité des périodes", () => {
  const base = { aujourd: "2024-03-01", premier: "2022-01-01", dernier: "2024-02-29" };
  assert.deepEqual(bornes({ type: "mois" }, base), ["2024-02-01", "2024-02-29"]);
  const vide = new Map();
  assert.equal(decouper(vide, ["2024-03-01", "2024-03-31"])[0].pas, "jour");
  assert.equal(decouper(vide, ["2024-03-01", "2024-04-01"])[0].pas, "mois");
  assert.equal(decouper(vide, ["2022-03-01", "2024-02-29"])[0].pas, "mois");
  assert.equal(decouper(vide, ["2022-03-01", "2024-03-01"])[0].pas, "an");
  assert.deepEqual(bornes({ type: "12mois" }, base), ["2023-04-01", "2024-03-31"]);
});

test("une vue coupe une longue mesure à ses bornes et écarte les données futures", () => {
  const donnees = mapper(jours("2025-12-25", "2026-01-06").map((date) => mesure(date, 3, "2025-12-25", "2026-01-05")));
  const p = { type: "semaine" };
  const serie = seriesPeriode(p, contexte, donnees, new Set(["2026-01-02"]), { "2026-01-04": 8 });
  assert.equal(serie.tranches.length, 7);
  assert.equal(serie.tranches[0].debut, "2025-12-25");
  assert.equal(serie.tranches[5].valeur, 3);
  assert.equal(serie.tranches[6].valeur, null);
  assert.equal(serie.tranches[6].temperature, null);
  assert.deepEqual(serie.cumul[4].point, { date: "2026-01-02", total: 15 });
  assert.equal(serie.cumul[6].point, null);
});

test("le cumul compare la période précédente seulement après trois jours relevés", () => {
  const type = { type: "7jours" };
  const debut = "2025-12-20";
  const donnees = mapper(jours(debut, "2026-01-03").map((date) => mesure(date)));
  const dates = new Set([0, 3, 5, 8, 10, 13].map((n) => ajouter(debut, n)));
  const c = { ...contexte, aujourd: "2026-01-02" };
  const s = seriesPeriode(type, c, donnees, dates);
  assert.equal(s.cumul.filter((j) => j.point).length, 3);
  assert.equal(s.cumul.at(-1).point.total, 14);
  assert.equal(s.avant.length, 3);
  dates.delete(debut);
  assert.deepEqual(seriesPeriode(type, c, donnees, dates).avant, []);
});

test("la plage par défaut garde sept places pour un compteur vide ou un seul relevé", () => {
  const p = { type: "7jours" };
  assert.deepEqual(bornes(p, { aujourd: "2026-01-01" }), ["2025-12-25", "2025-12-31"]);
  assert.deepEqual(bornes(p, { aujourd: "2026-01-01", dernier: "2026-01-01" }), ["2025-12-26", "2026-01-01"]);
  assert.ok(seriesPeriode(p, { aujourd: "2026-01-01" }, new Map(), new Set()).tranches.every((j) => j.valeur === null));
});
