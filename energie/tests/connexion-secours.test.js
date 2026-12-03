import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { connexionFamille } from "../../famille/connexion.js";

test("une session déjà vérifiée garde les trains pendant une panne après redémarrage", async t => {
  const secret = "secret-de-test";
  const sid = "session-trains-de-test";
  const signature = createHmac("sha256", secret).update(sid).digest("base64").replace(/=+$/, "");
  const session = "famille.sid=" + encodeURIComponent(`s:${sid}.${signature}`);
  const expire = new Date(Date.now() + 86_400_000);
  let enPanne = false;
  let revoquee = false;
  const db = { async query(sql) {
    if (enPanne) throw new Error("Neon indisponible");
    const compte = { id: 1, email: "fixture@example.com" };
    const sess = { cookie: { expires: expire.toISOString(), originalMaxAge: 86_400_000, path: "/" }, compte };
    return { rows: sql.startsWith("SELECT sess") && !revoquee ? [{ sess }] : [] };
  } };
  async function demarrer() {
    const auth = connexionFamille({ db, secret, production: false, verifierBase() {} });
    const app = express();
    app.use(auth.routeur);
    app.get("/", auth.exigerTrainsPage, (_req, res) => res.send("Trains"));
    app.get("/api/dashboard", auth.exigerTrainsApi, (_req, res) => res.json({ secours: !!res.locals.trainsSecours }));
    app.get("/energie", auth.exigerPage, (_req, res) => res.send("Énergie"));
    app.post("/gym/terminer", auth.exigerApi, (_req, res) => res.sendStatus(200));
    app.use((_err, _req, res, _suite) => res.sendStatus(503));
    const serveur = app.listen(0, "127.0.0.1");
    await once(serveur, "listening");
    t.after(() => new Promise(resolve => serveur.close(resolve)));
    return (chemin, cookie, method = "GET") => fetch(`http://127.0.0.1:${serveur.address().port}${chemin}`, {
      method, redirect: "manual", headers: cookie ? { cookie } : {},
    });
  }

  const avant = await demarrer();
  const normale = await avant("/", session);
  assert.equal(normale.status, 200);
  const secours = normale.headers.getSetCookie().find(c => c.startsWith("famille.trains=")).split(";")[0];
  const cookies = `${session}; ${secours}`;
  enPanne = true;
  const apres = await demarrer();
  assert.equal(await (await apres("/", cookies)).text(), "Trains");
  assert.deepEqual(await (await apres("/api/dashboard", cookies)).json(), { secours: true });
  assert.equal((await apres("/api/dashboard", session)).status, 503);
  assert.equal((await apres("/api/dashboard", `${session}; ${secours}x`)).status, 503);
  assert.equal((await apres("/api/dashboard", secours)).status, 401);
  assert.equal((await apres("/energie", cookies)).status, 503);
  assert.equal((await apres("/gym/terminer", cookies, "POST")).status, 503);
  enPanne = false;
  revoquee = true;
  const invalide = await apres("/api/dashboard", cookies);
  assert.equal(invalide.status, 401);
  assert.ok(invalide.headers.getSetCookie().some(c => c.startsWith("famille.trains=;")));
});

test("la page d'attente mène à Family Hub avec le défi de connexion", async t => {
  const db = { async query() { return { rows: [] }; } };
  const auth = connexionFamille({ db, secret: "secret-de-test", production: false, verifierBase() {}, origineChow: "http://hub.test" });
  const serveur = express().use(auth.routeur).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  t.after(() => new Promise(resolve => serveur.close(resolve)));
  const reponse = await fetch(`http://127.0.0.1:${serveur.address().port}/login?retour=/energie`, { redirect: "manual" });
  assert.equal(reponse.status, 200);
  assert.equal(reponse.headers.get("referrer-policy"), "no-referrer");
  assert.ok(reponse.headers.getSetCookie().some(c => c.startsWith("famille.sid=")));
  const adresse = new URL((await reponse.text()).match(/id="suite" href="([^"]+)"/)[1].replaceAll("&amp;", "&"));
  assert.equal(adresse.origin + adresse.pathname, "http://hub.test/connexion/autoriser");
  assert.match(adresse.searchParams.get("state"), /^[\w-]{43}$/);
  assert.match(adresse.searchParams.get("code_challenge"), /^[\w-]{43}$/);
});
