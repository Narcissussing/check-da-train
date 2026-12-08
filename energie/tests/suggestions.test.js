import assert from "node:assert/strict";
import test from "node:test";
import { lireJournee } from "../journee.js";
import { contexteSuggestions, prochaineFenetre, proposer, verifierHoraireSuggestions } from "../suggestions.js";

const etat = { consigne: 23.5, compteurs: ["chauffage", "eau"], releves: [], thermostat: null, rappel: false };
const a = iso => contexteSuggestions(new Date(iso));
const soir = a("2026-12-02T18:00:00Z");
const froid = { matin: 0, maxi: 1 };
const doux = { matin: 5, maxi: 8 };

test("les suggestions suivent les créneaux de Paris", () => {
  assert.equal(soir.horaire, true);
  assert.equal(a("2026-12-02T17:59:00Z").horaire, false);
  assert.equal(a("2026-12-05T07:00:00Z").horaire, true);
  assert.equal(a("2026-12-05T11:00:00Z").horaire, false);
  assert.equal(new Date(prochaineFenetre(a("2026-03-28T21:00:00Z"))).toISOString(), "2026-03-29T06:00:00.000Z");
});

test("le froid propose une baisse et le redoux rétablit le réglage précédent", () => {
  const [baisse] = proposer(etat, 0, soir, froid);
  assert.equal(baisse.cible, 22);
  assert.notEqual(proposer({ ...etat, consigne: 24 }, 0, soir, froid)[0].id, baisse.id);
  const apres = {
    ...etat, consigne: 21.5,
    thermostat: { etat: "confirmee", sens: "baisser", consigne_avant: 23.5, consigne_appliquee: 21.5 },
  };
  assert.equal(proposer(apres, 0, soir, froid).some(s => s.type === "thermostat"), false);
  const [remontee] = proposer(apres, 5, soir, doux);
  assert.equal(remontee.cible, 23.5);
  assert.equal(proposer({ ...apres, consigne: 22 }, 5, soir, doux).some(s => s.type === "thermostat"), false);
});

test("la baisse se décide à 10 h et pas quand la journée se réchauffe", () => {
  const chauffage = (iso, mesures, e = etat) => proposer(e, 0, a(iso), mesures).filter(s => s.type === "thermostat").length;
  assert.equal(chauffage("2026-12-07T08:59:00Z", froid), 0);
  assert.equal(chauffage("2026-12-07T09:00:00Z", froid), 1);
  assert.equal(chauffage("2026-12-07T21:00:00Z", froid), 0);
  assert.equal(chauffage("2026-12-09T09:00:00Z", { matin: 0.6, maxi: 8.4 }), 0);
  assert.equal(chauffage("2026-12-07T09:00:00Z", { matin: 1.1, maxi: 2 }), 0);
  assert.equal(chauffage("2026-12-07T09:00:00Z", null), 0);
  assert.equal(verifierHoraireSuggestions(a("2026-12-09T08:59:00Z")), false);
  assert.equal(verifierHoraireSuggestions(a("2026-12-09T09:00:00Z")), true);
  assert.equal(new Date(prochaineFenetre(a("2026-12-07T08:00:00Z"))).toISOString(), "2026-12-07T09:00:00.000Z");
  assert.equal(new Date(prochaineFenetre(a("2026-12-07T09:00:00Z"))).toISOString(), "2026-12-07T18:00:00.000Z");
});

test("la journée retient la température de 10 h et le maximum jusqu'à 21 h", () => {
  const time = Array.from({ length: 24 }, (_, h) => `2026-12-09T${String(h).padStart(2, "0")}:00`);
  const t = time.map((_, h) => h === 10 ? 0.6 : h === 19 ? 8.4 : h === 23 ? 12 : 3);
  assert.deepEqual(lireJournee({ time, temperature_2m: t }, "2026-12-09"), { matin: 0.6, maxi: 8.4 });
  assert.equal(lireJournee({ time, temperature_2m: t.map((v, h) => h === 15 ? null : v) }, "2026-12-09"), null);
});

test("une baisse acceptée reste à confirmer et un refus évite un rappel immédiat", () => {
  const [baisse] = proposer(etat, 0, soir, froid);
  const decision = { proposition: baisse.id, sens: "baisser", consigne_avant: 23.5, consigne_cible: 22, decide_le: soir.instant };
  const [attente] = proposer({ ...etat, thermostat: { ...decision, etat: "acceptee" } }, 6, a("2026-12-03T11:00:00Z"));
  assert.equal(attente.acceptee, true);
  assert.equal(attente.cible, 22);
  assert.equal(proposer({ ...etat, thermostat: { ...decision, etat: "refusee" } }, 0, soir, froid).some(s => s.type === "thermostat"), false);
});

test("le rappel du mois ne montre que les compteurs attendus sans relevé", () => {
  assert.deepEqual(proposer({ ...etat, releves: ["chauffage"] }, null, soir)[0].compteurs, ["eau"]);
  const ete = a("2026-07-04T07:00:00Z");
  assert.deepEqual(proposer(etat, 0, ete)[0].compteurs, ["eau"]);
  assert.equal(proposer({ ...etat, rappel: true }, null, soir).length, 0);
  assert.equal(proposer(etat, null, a("2026-12-08T19:00:00Z")).length, 0);
});

test("une suggestion reportée revient à l'heure dite", () => {
  const [baisse] = proposer(etat, 0, soir, froid);
  const reports = { [baisse.id]: "2026-12-02T18:30:00Z" };
  assert.equal(proposer({ ...etat, reports }, 0, soir, froid).some(s => s.id === baisse.id), false);
  assert.equal(proposer({ ...etat, reports }, 0, a("2026-12-02T18:31:00Z"), froid).some(s => s.id === baisse.id), true);
});
