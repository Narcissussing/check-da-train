import fs from "node:fs";
import { db } from "../famille/base.js";

export function enregistrerConsigne(client, date, heure, consigne) {
  return client.query(
    "INSERT INTO energie.temperatures (debut, heure, consigne) VALUES ($1, $2, $3) ON CONFLICT (debut) DO UPDATE SET consigne = EXCLUDED.consigne, heure = EXCLUDED.heure, estime = false",
    [date, heure, consigne],
  );
}

export async function enTransaction(travail) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const resultat = await travail(client);
    await client.query("COMMIT");
    return resultat;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function migrer() {
  await db.query("CREATE SCHEMA IF NOT EXISTS energie");
  await db.query("CREATE TABLE IF NOT EXISTS energie.migrations (nom TEXT PRIMARY KEY, appliquee_le TIMESTAMPTZ NOT NULL DEFAULT now())");
  const faites = new Set((await db.query("SELECT nom FROM energie.migrations")).rows.map((r) => r.nom));
  const dossier = new URL("./db/migrations/", import.meta.url);
  for (const nom of fs.readdirSync(dossier).filter((f) => f.endsWith(".sql")).sort()) {
    if (faites.has(nom)) continue;
    await enTransaction(async (client) => {
      await client.query(fs.readFileSync(new URL(nom, dossier), "utf8"));
      await client.query("INSERT INTO energie.migrations (nom) VALUES ($1)", [nom]);
    });
    console.log("Migration appliquée :", nom);
  }
  await db.query(fs.readFileSync(new URL("./db/vues.sql", import.meta.url), "utf8"));
}
