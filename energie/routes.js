import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import { db, verifierBase } from "../famille/base.js";
import { enregistrerConsigne, enTransaction, migrer } from "./base.js";
import { tableau, verifierIndex } from "./calculs.js";
import { aujourdhui, estDate, estHeure, heureDe } from "./dates.js";
import { meteo } from "./meteo.js";
import { contexteSuggestions, invaliderSuggestions, prochaineFenetre, REPORTS_MINUTES, repondreSuggestion, suggestionsDuFoyer, verifierHoraireSuggestions } from "./suggestions.js";

const app = express.Router();
const api = express.Router();
let base = null;
const UNITES = { chauffage: "kWh", eau: "m³" };

class Refus extends Error {
  constructor(message, champ) {
    super(message);
    this.champ = champ;
  }
}

// Gardé en mémoire jusqu'à la prochaine écriture : recharger la page ne réveille pas Neon.
const FRAIS = 3600000;
let memoire = null;
let lecture = null;
const abonnes = new Set();

async function lireBase() {
  const lire = async (sql) => (await db.query(sql)).rows;
  const [releves, prix, charges, factures, temperatures] = await Promise.all([
    lire("SELECT * FROM energie.v_releves ORDER BY date, COALESCE(heure, '12:00'), compteur_id"),
    lire("SELECT compteur_id, debut, prix_unitaire, estime, source FROM energie.prix ORDER BY debut"),
    lire("SELECT compteur_id, libelle, nature, montant, periodicite, debut, fin FROM energie.charges ORDER BY id"),
    lire("SELECT compteur_id, type, date, consommation, abonnement, montant FROM energie.factures ORDER BY date"),
    lire("SELECT debut, to_char(heure, 'HH24:MI') AS heure, consigne FROM energie.temperatures ORDER BY debut"),
  ]);
  return { releves, prix, charges, factures, temperatures, lue: Date.now() };
}

async function lireTout() {
  let donnees = memoire;
  if (!donnees || Date.now() - donnees.lue > FRAIS) {
    lecture ??= lireBase();
    const enCours = lecture;
    try {
      donnees = await enCours;
      if (lecture === enCours) memoire = donnees;
    } finally {
      if (lecture === enCours) lecture = null;
    }
  }
  const dehors = await meteo();
  const contexte = contexteSuggestions();
  const suggestions = await suggestionsDuFoyer(dehors.actuelle, contexte);
  return { ...tableau({ ...donnees, meteo: dehors, aujourd: contexte.date }), prix: donnees.prix, base, suggestions, prochaineFenetre: prochaineFenetre(contexte) };
}

async function ecrire(travail, { donnees = true } = {}) {
  const resultat = await enTransaction(travail);
  if (resultat === false) return resultat;
  if (donnees) {
    memoire = null;
    lecture = null;
  }
  invaliderSuggestions();
  for (const abonne of abonnes) abonne.write("event: changement\ndata: 1\n\n");
  return resultat;
}

// Ce qu'il faut remettre pour annuler la dernière action ; perdu au redémarrage.
const annulations = new Map();
function garder(etats) {
  const jeton = randomUUID();
  annulations.set(jeton, etats);
  if (annulations.size > 20) annulations.delete(annulations.keys().next().value);
  return jeton;
}

const ICI = "compteur_id = $1 AND date = $2 AND heure IS NOT DISTINCT FROM $3::time";
const CHAMPS = "id, compteur_id, date, to_char(heure, 'HH24:MI') AS heure, valeur, source, note, cree_le";
const releveDe = async (client, compteur, date, heure) =>
  (await client.query(`SELECT ${CHAMPS} FROM energie.releves WHERE ${ICI}`, [compteur, date, heure])).rows[0] ?? null;

async function ecrireReleve(client, compteur, date, heure, valeur) {
  const { rows } = await client.query(`SELECT ${CHAMPS} FROM energie.releves WHERE compteur_id = $1`, [compteur]);
  const erreur = verifierIndex(valeur, { date, heure }, rows.filter((r) => r.date !== date || r.heure !== heure), UNITES[compteur]);
  if (erreur) throw new Refus(erreur, compteur);
  await client.query(
    `INSERT INTO energie.releves (compteur_id, date, heure, valeur) VALUES ($1, $2, $3, $4)
     ON CONFLICT (compteur_id, date, heure) DO UPDATE SET valeur = EXCLUDED.valeur, source = 'saisie'`,
    [compteur, date, heure, valeur]
  );
}

function nombre(v, champ, max) {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/\s/g, "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > max) throw new Refus("Nombre attendu", champ);
  return n;
}

api.use(express.json({ limit: "20kb" }));

api.get("/tableau", async (req, res) => res.json(await lireTout()));

api.get("/changements", (_req, res) => {
  res.set({ "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  abonnes.add(res);
  const maintien = setInterval(() => res.write(":\n\n"), 50_000);
  res.on("close", () => {
    clearInterval(maintien);
    abonnes.delete(res);
  });
});

api.post("/suggestions", async (req, res) => {
  const { id, action } = req.body ?? {};
  if (typeof id !== "string" || !["accepter", "refuser", "confirmer", "reporter"].includes(action)) throw new Refus("Réponse à vérifier", "action");
  const minutes = action === "reporter" ? req.body.minutes : null;
  if (action === "reporter" && !REPORTS_MINUTES.includes(minutes)) throw new Refus("Durée à vérifier", "minutes");
  const consigne = action === "confirmer" ? nombre(req.body.consigne, "consigne", 30) : null;
  if (action === "confirmer" && (consigne === null || consigne < 5 || !Number.isInteger(consigne * 2))) {
    throw new Refus("Entre 5 et 30 °C, par demi-degré", "consigne");
  }
  const dehors = (await meteo()).actuelle;
  const fait = await ecrire(client => repondreSuggestion(client, { id, action, consigne, minutes }, dehors, contexteSuggestions()), { donnees: action === "confirmer" });
  const tableau = await lireTout();
  res.status(fait ? 200 : 409).json({ tableau, erreur: fait ? undefined : "Suggestion déjà traitée ou expirée." });
});

api.post("/releves", async (req, res) => {
  const { date } = req.body ?? {};
  if (!estDate(date) || date > aujourdhui()) throw new Refus("Date à vérifier", "date");
  // Aujourd'hui sans heure : lu maintenant. Un autre jour sans heure : inconnue.
  const heure = req.body.heure ? req.body.heure : date === aujourdhui() ? heureDe() : null;
  if (heure !== null && (!estHeure(heure) || (date === aujourdhui() && heure > heureDe()))) throw new Refus("Heure à vérifier", "date");
  const valeurs = { chauffage: nombre(req.body.chauffage, "chauffage", 9999999), eau: nombre(req.body.eau, "eau", 9999999) };
  const consigne = nombre(req.body.consigne, "consigne", 30);
  if (consigne !== null && consigne < 5) throw new Refus("Entre 5 et 30 °C", "consigne");
  const etats = await ecrire(async (client) => {
    const avant = [];
    for (const [compteur, valeur] of Object.entries(valeurs)) {
      if (valeur === null) continue;
      avant.push({ type: "releve", compteur, date, heure, ligne: await releveDe(client, compteur, date, heure) });
      await ecrireReleve(client, compteur, date, heure, valeur);
    }
    if (consigne !== null) {
      await client.query("SELECT pg_advisory_xact_lock(26021202)");
      const { rows: [actuelle] } = await client.query("SELECT debut, heure, consigne FROM energie.temperatures WHERE debut <= $1 ORDER BY debut DESC LIMIT 1", [date]);
      if (actuelle?.consigne !== consigne) {
        avant.push({ type: "temperature", date, consigne: actuelle?.debut === date ? actuelle.consigne : null, heure: actuelle?.heure ?? null });
        await enregistrerConsigne(client, date, heure, consigne);
      }
    }
    if (!avant.length) throw new Refus("Rien à enregistrer", "chauffage");
    return avant;
  });
  const tableau = await lireTout();
  const enregistres = etats.filter((e) => e.type === "releve").flatMap(({ compteur, date, heure }) => {
    const releve = tableau.releves.find((r) => r.compteur_id === compteur && r.date === date && r.heure === heure);
    return releve ? [{ compteur_id: releve.compteur_id, consommation: releve.consommation }] : [];
  });
  res.status(201).json({ jeton: garder(etats), tableau, enregistres });
});

api.put("/releves/:id", async (req, res) => {
  const valeur = nombre(req.body?.valeur, "valeur", 9999999);
  if (valeur === null) throw new Refus("Nombre attendu", "valeur");
  const etats = await ecrire(async (client) => {
    const { rows: [ligne] } = await client.query(`SELECT ${CHAMPS} FROM energie.releves WHERE id = $1`, [Number(req.params.id) || 0]);
    if (!ligne) throw new Refus("Relevé introuvable", "valeur");
    await ecrireReleve(client, ligne.compteur_id, ligne.date, ligne.heure, valeur);
    return [{ type: "releve", compteur: ligne.compteur_id, date: ligne.date, heure: ligne.heure, ligne }];
  });
  res.json({ jeton: garder(etats), tableau: await lireTout() });
});

api.delete("/releves/:id", async (req, res) => {
  const { rows: [ligne] } = await ecrire((client) => client.query(`DELETE FROM energie.releves WHERE id = $1 RETURNING ${CHAMPS}`, [Number(req.params.id) || 0]));
  if (!ligne) throw new Refus("Relevé introuvable", "valeur");
  res.json({ jeton: garder([{ type: "releve", compteur: ligne.compteur_id, date: ligne.date, heure: ligne.heure, ligne }]), tableau: await lireTout() });
});

api.post("/annulations/:jeton", async (req, res) => {
  const etats = annulations.get(req.params.jeton);
  if (!etats) throw new Refus("Trop tard pour annuler", "jeton");
  await ecrire(async (client) => {
    for (const e of etats) {
      if (e.type === "releve") {
        await client.query(`DELETE FROM energie.releves WHERE ${ICI}`, [e.compteur, e.date, e.heure]);
        if (e.ligne) {
          await client.query("INSERT INTO energie.releves (compteur_id, date, heure, valeur, source, note, cree_le) VALUES ($1, $2, $3, $4, $5, $6, $7)",
            [e.compteur, e.date, e.heure, e.ligne.valeur, e.ligne.source, e.ligne.note, e.ligne.cree_le]);
        }
      } else if (e.consigne === null) await client.query("DELETE FROM energie.temperatures WHERE debut = $1", [e.date]);
      else await client.query("UPDATE energie.temperatures SET consigne = $2, heure = $3 WHERE debut = $1", [e.date, e.consigne, e.heure]);
    }
  });
  annulations.delete(req.params.jeton);
  res.json({ tableau: await lireTout() });
});

api.use((req, res) => res.status(404).json({ erreur: "Adresse inconnue" }));

const dist = fileURLToPath(new URL("./frontend/dist/", import.meta.url));
app.use("/energie/assets", express.static(fileURLToPath(new URL("./frontend/dist/assets/", import.meta.url)), { index: false, redirect: false }));
app.get("/energie/icone.svg", (_req, res) => res.sendFile("icone.svg", { root: dist }));

// La base n'est préparée qu'à la première visite : elle ne peut ni retarder ni empêcher le démarrage des trains.
let pret = null;
function preparerEnergie() {
  pret ??= (async () => {
    base = verifierBase();
    await migrer();
  })().catch((err) => {
    pret = null;
    throw err;
  });
  return pret;
}

app.use("/energie/api", (_req, _res, suite) => preparerEnergie().then(() => suite(), suite), api);

let prochainEssai = 0;
export async function suggestionsTableau(exterieur) {
  const contexte = contexteSuggestions();
  if (!verifierHoraireSuggestions(contexte) || Date.now() < prochainEssai) return [];
  try {
    await preparerEnergie();
    return await suggestionsDuFoyer(exterieur, contexte);
  } catch (err) {
    prochainEssai = Date.now() + 300_000;
    console.error("Suggestions Énergie :", err.message);
    return [];
  }
}

export default function routesEnergie(exigerPage) {
  app.get(["/energie", "/energie/{*page}"], exigerPage, (_req, res) => res.sendFile("index.html", { root: dist }));
  app.use((err, req, res, suite) => {
    if (err instanceof Refus) return res.status(400).json({ erreur: err.message, champ: err.champ });
    if (err.type === "entity.parse.failed") return res.status(400).json({ erreur: "Format JSON requis." });
    console.error("Énergie :", err.message);
    res.status(500).json({ erreur: "Service indisponible, réessayer" });
  });
  return app;
}
