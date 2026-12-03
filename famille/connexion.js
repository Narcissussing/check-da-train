import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import connectPgSimple from "connect-pg-simple";
import express from "express";
import session from "express-session";
import { pageAttente, retourConnexion } from "./page-connexion.js";

// Les applications de CDT partagent les comptes du foyer et la même session.

const AN = 1000 * 60 * 60 * 24 * 30 * 12;
const HEURE = 3600000;
const JOUR = 24 * HEURE;
const DUREE_SECOURS = 7 * JOUR;
const COOKIE_SESSION = "famille.sid";
const COOKIE_TRAINS = "famille.trains";
const DUREE_CONNEXION = 10 * 60_000;
const JETON = /^[A-Za-z0-9_-]{43}$/;

const PgSession = connectPgSimple(session);

function lireCookie(req, nom) {
  const prefixe = nom + "=";
  const cookie = req.headers.cookie?.split(";").map(c => c.trim()).find(c => c.startsWith(prefixe));
  try { return cookie ? decodeURIComponent(cookie.slice(prefixe.length)) : ""; } catch { return ""; }
}

// Chaque requête lirait la session en base et réveillerait Neon : elle est gardée une heure en mémoire,
// et sa date de fin n'est repoussée en base qu'une fois par jour.
class SessionsGardees extends PgSession {
  memoire = new Map();
  lectures = new Map();
  destructions = new Set();

  get(sid, rappel) {
    if (this.destructions.has(sid)) return rappel(null, null);
    const gardee = this.memoire.get(sid);
    if (gardee && Date.now() - gardee.lue < HEURE) return rappel(null, JSON.parse(gardee.session));
    const attente = this.lectures.get(sid);
    if (attente) {
      attente.push(rappel);
      return;
    }
    const rappels = [rappel];
    this.lectures.set(sid, rappels);
    super.get(sid, (err, s) => {
      if (this.lectures.get(sid) !== rappels) {
        rappels.forEach((fin) => fin(null, null));
        return;
      }
      this.lectures.delete(sid);
      if (s) this.garder(sid, s, gardee?.repoussee ?? 0);
      else this.memoire.delete(sid);
      const copie = s && JSON.stringify(s);
      rappels.forEach((fin) => fin(err, copie && JSON.parse(copie)));
    });
  }

  set(sid, s, rappel) {
    this.garder(sid, s, Date.now());
    super.set(sid, s, (err) => {
      if (err) this.memoire.delete(sid);
      rappel?.(err);
    });
  }

  touch(sid, s, rappel) {
    const gardee = this.memoire.get(sid);
    if (!gardee || Date.now() - gardee.repoussee < JOUR) return rappel?.();
    this.garder(sid, s, Date.now());
    super.touch(sid, s, () => {});
    rappel?.();
  }

  destroy(sid, rappel) {
    this.memoire.delete(sid);
    this.lectures.delete(sid);
    this.destructions.add(sid);
    super.destroy(sid, (err) => {
      this.destructions.delete(sid);
      rappel?.(err);
    });
  }

  garder(sid, s, repoussee) {
    if (this.memoire.size > 500) this.memoire.clear();
    this.memoire.set(sid, { session: JSON.stringify(s), lue: Date.now(), repoussee });
  }
}

export function connexionFamille({ db, secret, production, verifierBase, origineChow }) {
  const routeur = express.Router();
  const hub = new URL(origineChow || (production ? "https://ch-ow.fly.dev" : "http://localhost:3030"));
  const store = new SessionsGardees({ pool: db, schemaName: "app", tableName: "sessions", pruneSessionInterval: false });

  const cookie = { sameSite: "lax", httpOnly: true, secure: production };
  const sessionPartagee = secret && session({
    store, secret, name: COOKIE_SESSION, resave: false, saveUninitialized: false, rolling: true,
    cookie: { ...cookie, maxAge: AN },
  });
  const sansCache = (_req, res, suite) => { res.set("Cache-Control", "no-store"); suite(); };
  function ouvrirSession(req, res, suite) {
    if (!sessionPartagee) return suite();
    try { verifierBase(); } catch { return suite(); }
    sessionPartagee(req, res, suite);
  }

  const compteDe = (req) => req.session?.compte ?? null;
  const loginUrl = (adresse) => `/login?retour=${encodeURIComponent(retourConnexion(adresse))}`;
  const sauver = (req) => new Promise((ok, non) => req.session.save((err) => err ? non(err) : ok()));

  const signerTrains = (sid, expire) => createHmac("sha256", secret).update(`trains:${sid}:${expire}`).digest("base64url");
  function lireSecours(req, sid) {
    if (!secret) return 0;
    const [expire, signature, surplus] = lireCookie(req, COOKIE_TRAINS).split(".");
    if (surplus !== undefined || !/^\d{13}$/.test(expire) || Number(expire) <= Date.now() ||
      typeof signature !== "string" || !JETON.test(signature)) return 0;
    const identifiant = sid ?? /^s:([\w-]+)\./.exec(lireCookie(req, COOKIE_SESSION))?.[1];
    if (!identifiant) return 0;
    const attendu = signerTrains(identifiant, expire);
    return timingSafeEqual(Buffer.from(signature), Buffer.from(attendu)) ? Number(expire) : 0;
  }
  function renouvelerSecours(req, res) {
    const maintenant = Date.now();
    if (lireSecours(req, req.sessionID) > maintenant + DUREE_SECOURS - JOUR) return;
    const expire = maintenant + DUREE_SECOURS;
    res.cookie(COOKIE_TRAINS, `${expire}.${signerTrains(req.sessionID, expire)}`, { ...cookie, maxAge: DUREE_SECOURS });
  }
  function ouvrirTrains(req, res, suite) {
    ouvrirSession(req, res, (err) => {
      if (err) {
        if (!lireSecours(req)) return suite(err);
        res.locals.trainsSecours = true;
      } else if (compteDe(req)) {
        renouvelerSecours(req, res);
      } else if (lireCookie(req, COOKIE_TRAINS)) {
        res.clearCookie(COOKIE_TRAINS, cookie);
      }
      suite();
    });
  }

  routeur.get("/login", sansCache, ouvrirSession, async (req, res) => {
    const retour = retourConnexion(req.query.retour);
    if (compteDe(req)) return res.redirect(retour);
    if (!req.session) return res.status(503).send("Connexion Family Hub indisponible.");
    const state = randomBytes(32).toString("base64url");
    const verificateur = randomBytes(32).toString("base64url");
    req.session.connexion = { state, verificateur, retour, expire: Date.now() + DUREE_CONNEXION };
    await sauver(req);
    const destination = new URL("/connexion/autoriser", hub);
    destination.search = new URLSearchParams({
      state, code_challenge: createHash("sha256").update(verificateur).digest("base64url"),
    });
    res.set("Referrer-Policy", "no-referrer").send(pageAttente(destination.href));
  });

  routeur.get("/connexion/retour", sansCache, ouvrirSession, async (req, res) => {
    const demande = req.session?.connexion;
    const { code, state } = req.query;
    res.set("Referrer-Policy", "no-referrer");
    if (compteDe(req)) return res.redirect("/");
    if (!demande || state !== demande.state || demande.expire <= Date.now() || typeof code !== "string" || !JETON.test(code)) {
      return res.status(400).send("Connexion expirée. <a href=\"/login\">Réessayer</a>");
    }
    const reponse = await fetch(new URL("/api/connexion/echanger", hub), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, verificateur: demande.verificateur }),
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (!reponse?.ok) return res.status(502).send(`Connexion Family Hub indisponible. <a href="${loginUrl(demande.retour)}">Réessayer</a>`);
    const { utilisateur } = await reponse.json();
    if (!utilisateur?.id || typeof utilisateur.email !== "string") return res.sendStatus(502);
    await new Promise((ok, non) => req.session.regenerate((err) => (err ? non(err) : ok())));
    req.session.compte = { id: utilisateur.id, email: utilisateur.email, admin: utilisateur.admin === true };
    await sauver(req);
    renouvelerSecours(req, res);
    res.redirect(303, demande.retour);
  });

  routeur.post("/api/logout", sansCache, ouvrirSession, express.json({ limit: "1kb" }), (req, res, suite) => {
    if (!req.is("application/json")) return res.status(415).json({ erreur: "Format JSON requis." });
    if (!req.session) return res.status(503).json({ erreur: "Connexion pas encore configurée." });
    req.session.destroy((err) => {
      if (err) return suite(err);
      res.clearCookie(COOKIE_SESSION, cookie);
      res.clearCookie(COOKIE_TRAINS, cookie);
      res.json({ succes: true, connexion: new URL("/login", hub).href });
    });
  });

  return {
    routeur,
    exigerTrainsPage: [sansCache, ouvrirTrains, (req, res, suite) =>
      compteDe(req) || res.locals.trainsSecours ? suite() : res.redirect(loginUrl(req.originalUrl))],
    exigerTrainsApi: [sansCache, ouvrirTrains, (req, res, suite) =>
      compteDe(req) || res.locals.trainsSecours ? suite() : res.status(401).json({ erreur: "Non connecté." })],
    exigerPage: [sansCache, ouvrirSession, (req, res, suite) =>
      compteDe(req) ? suite() : res.redirect(loginUrl(req.originalUrl))],
    exigerApi: [sansCache, ouvrirSession, (req, res, suite) =>
      compteDe(req) ? suite() : res.status(401).json({ erreur: "Non connecté." })],
  };
}
