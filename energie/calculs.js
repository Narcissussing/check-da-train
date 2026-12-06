import { ajouter, enIso, enJours, jourDe, jours, moment, morceaux, partDe, partDuJour } from "./dates.js";

// Période de chauffe de l'immeuble : du 15 octobre au 15 avril.
export const enChauffe = (iso) => iso.slice(5) >= "10-15" || iso.slice(5) <= "04-15";
const debutSaison = (iso) => `${iso.slice(5) >= "07-01" ? iso.slice(0, 4) : iso.slice(0, 4) - 1}-07-01`;
const somme = (liste) => liste.reduce((t, v) => t + v, 0);
const arrondi = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const bornes = (valeurs, n) => [arrondi(Math.min(...valeurs), n), arrondi(Math.max(...valeurs), n)];

// Dernière ligne dont `debut` est atteint à cette date.
const valable = (liste, date) => liste.filter((l) => l.debut <= date).at(-1) ?? null;

// Température de chaque jour : mesurée ou prévue, sinon la normale (moyenne des années passées, à 3 jours près).
export function temperatures(meteo) {
  const connues = new Map(meteo.map((j) => [j.date, j.moyenne]));
  const parJour = new Map();
  for (const j of meteo) if (!j.prevision) (parJour.get(j.date.slice(5)) ?? parJour.set(j.date.slice(5), []).get(j.date.slice(5))).push(j.moyenne);
  const normales = new Map();
  const normale = (date) => {
    const cle = date.slice(5);
    if (!normales.has(cle)) {
      const valeurs = [-3, -2, -1, 0, 1, 2, 3].flatMap((n) => parJour.get(ajouter(date, n).slice(5)) ?? []);
      normales.set(cle, valeurs.length ? somme(valeurs) / valeurs.length : null);
    }
    return normales.get(cle);
  };
  return { de: (date) => connues.get(date) ?? normale(date), normale };
}

const degres = (p, apports) => somme(p.jours.map(({ t, part }) => part * Math.max(0, p.consigne - apports - t)));
const duree = (p) => somme(p.jours.map((j) => j.part));

// Réunit les relevés rapprochés (même température) jusqu'à une journée : quelques heures ne disent rien du rythme.
export function regrouper(periodes) {
  const groupes = [];
  for (const p of periodes) {
    const g = groupes.at(-1);
    if (g && duree(g) < 1 && g.consigne === p.consigne) groupes[groupes.length - 1] = { ...g, kwh: g.kwh + p.kwh, jours: [...g.jours, ...p.jours] };
    else groupes.push(p);
  }
  return groupes.filter((g) => duree(g) >= 0.95);
}

// Rythme par jour sur la dernière semaine de relevés au moins.
function rythmeRecent(releves) {
  let total = 0;
  let nb = 0;
  for (const r of releves.filter((l) => l.date_avant).toReversed()) {
    total += r.consommation;
    nb += r.jours;
    if (nb >= 7) break;
  }
  return nb ? total / nb : 0;
}

// Les relevés du même jour comptable partagent une barre.
function barres(releves, temperature) {
  const liste = [];
  for (const r of releves.filter((l) => l.date_avant)) {
    const b = liste.at(-1);
    const fin = jourDe(r);
    if (b && (b.fin === fin || b.jours < 0.75)) {
      b.fin = fin;
      b.dernier = r;
      b.conso += r.consommation;
      b.jours += r.jours;
    } else {
      liste.push({ debut: jourDe({ date: r.date_avant, heure: r.heure_avant }), fin, conso: r.consommation, jours: r.jours, premier: r, dernier: r });
    }
  }
  return liste.filter((b) => b.jours >= 0.75).map(({ debut, fin, conso, jours, premier, dernier }) => {
    const barre = { debut, fin, jours, parJour: arrondi(conso / jours, 4) };
    if (!temperature) return barre;
    const portions = morceaux(premier.date_avant, partDe(premier.heure_avant), dernier.date, partDe(dernier.heure))
      .map(([date, part]) => ({ t: temperature(date), part }));
    const duree = somme(portions.map((p) => p.part));
    barre.temperature = duree && portions.every((p) => p.t !== null)
      ? arrondi(somme(portions.map((p) => p.t * p.part)) / duree, 1)
      : null;
    return barre;
  });
}

function quotidien(rythmes, prix, temperature) {
  return rythmes.flatMap((periode) => {
    const debut = ajouter(periode.debut, 1);
    return jours(debut, ajouter(periode.fin, 1)).map((date) => ({
      date, valeur: periode.parJour, cout: periode.parJour * (valable(prix, date)?.prix_unitaire ?? 0),
      debut, fin: periode.fin, ...(temperature && { temperature: temperature(date) }),
    }));
  });
}

// Droite k × degrés au plus près des consommations ; null sans degrés.
function pente(periodes, apports) {
  const x = periodes.map((p) => degres(p, apports));
  const carres = somme(x.map((v) => v * v));
  if (!carres) return null;
  const k = somme(periodes.map((p, i) => p.kwh * x[i])) / carres;
  return { k, apports, erreur: somme(periodes.map((p, i) => (p.kwh - k * x[i]) ** 2)) };
}

function ajuster(periodes) {
  let meilleur = null;
  for (let a = 0; a <= 14; a += 0.1) {
    const essai = pente(periodes, a);
    if (essai && essai.k > 0 && (!meilleur || essai.erreur < meilleur.erreur)) meilleur = essai;
  }
  return meilleur;
}

// Apports qui font retomber une pente connue sur la consommation de la saison.
function caler(periodes, k) {
  const total = somme(periodes.map((p) => p.kwh));
  let bas = -10;
  let haut = 20;
  for (let i = 0; i < 40; i++) {
    const milieu = (bas + haut) / 2;
    if (k * somme(periodes.map((p) => degres(p, milieu))) > total) bas = milieu;
    else haut = milieu;
  }
  return { k, apports: (bas + haut) / 2 };
}

const RELEVES_POUR_CALIBRER = 8;

// Modèles compatibles avec les relevés : un seul quand la saison en a assez, sinon deux qui encadrent la réalité.
export function calibrer(periodes, date) {
  const utiles = regrouper(periodes).filter((p) => p.jours.every(({ t }) => t !== null) && enChauffe(p.debut));
  const saison = utiles.filter((p) => p.debut >= debutSaison(date) && p.kwh > 0);
  // La toute première période chauffe un appartement froid : elle fausse la pente.
  const passees = utiles.filter((p) => p.debut < debutSaison(date)).slice(1);
  const avant = passees.length >= 4 ? ajuster(passees) : null;
  if (saison.length >= RELEVES_POUR_CALIBRER) {
    const m = ajuster(saison);
    if (m) return { modeles: [{ ...m, k: m.k * 0.93 }, { ...m, k: m.k * 1.07 }], releves: saison.length, calibre: true };
  }
  if (!saison.length) return { modeles: avant ? [avant] : [], releves: 0, calibre: false };
  const modeles = [pente(saison, 3), avant && caler(saison, avant.k)].filter(Boolean);
  return { modeles, releves: saison.length, calibre: false };
}

const kwhJour = (m, consigne, t) => m.k * Math.max(0, consigne - m.apports - t);

// Consigne la plus haute (par demi-degré) dont l'année reste sous le budget avec le modèle le plus gourmand.
export function consigneConseillee(modeles, budgetKwh, temperaturesChauffe, plafond = 25) {
  if (!modeles.length) return null;
  for (let c = plafond; c >= 16; c -= 0.5) {
    if (Math.max(...modeles.map((m) => somme(temperaturesChauffe.map((t) => kwhJour(m, c, t))))) <= budgetKwh) return c;
  }
  return null;
}

function provisionsAnnee(charges, annee) {
  let total = 0;
  for (const c of charges.filter((l) => l.nature === "provision")) {
    for (let m = 1; m <= 12; m++) {
      const mois = `${annee}-${String(m).padStart(2, "0")}-01`;
      if (c.debut <= mois && (!c.fin || c.fin >= mois)) total += c.periodicite === "mois" ? c.montant : c.montant / 12;
    }
  }
  return total ? arrondi(total) : null;
}

export function tableau({ releves, prix, charges, factures, temperatures: reglages, meteo, aujourd, maintenant = Date.now() }) {
  const de = (id, liste) => liste.filter((l) => l.compteur_id === id);
  const rc = de("chauffage", releves);
  const re = de("eau", releves);
  const pc = de("chauffage", prix);
  const pe = de("eau", prix);
  const T = temperatures(meteo.jours);
  const consigne = valable(reglages, aujourd)?.consigne ?? null;

  // --- Chauffage ---
  const periodes = rc.filter((r) => r.date_avant).map((r) => ({
    debut: r.date_avant, fin: r.date, kwh: r.consommation, consigne: r.consigne ?? consigne, depuis: moment({ date: r.date_avant, heure: r.heure_avant }),
    jours: morceaux(r.date_avant, partDe(r.heure_avant), r.date, partDe(r.heure)).map(([jour, part]) => ({ jour, part, t: T.de(jour) })),
  }));
  const { modeles, releves: nbSaison, calibre } = calibrer(periodes, aujourd);
  const dernierC = rc.at(-1);
  const rythmeC = rythmeRecent(rc);
  const theorie = (date) => {
    if (!enChauffe(date)) return [0, 0];
    const t = T.de(date);
    const c = valable(reglages, date)?.consigne;
    if (!modeles.length || t === null || !c) return [rythmeC, rythmeC];
    const v = modeles.map((m) => kwhJour(m, c, t));
    return [Math.min(...v), Math.max(...v)];
  };

  // Ce que le compteur a vraiment fait depuis le dernier réglage corrige la théorie (appartement qui se réchauffe…).
  // Une journée théorique sert de contrepoids : quelques heures pèsent peu. L'effet s'éteint en quelques jours.
  const dernierReglage = reglages.at(-1);
  const recentes = periodes.filter((p) => p.debut >= ajouter(aujourd, -7) && dernierReglage && p.depuis >= `${dernierReglage.debut} ${dernierReglage.heure ?? "00:00"}`);
  const moyenne = (date) => somme(theorie(date)) / 2;
  const attendu = somme(recentes.flatMap((p) => p.jours.map((j) => j.part * moyenne(j.jour))));
  const contrepoids = moyenne(aujourd);
  const correction = recentes.length && contrepoids > 0 ? Math.min(2, Math.max(0.5, (somme(recentes.map((p) => p.kwh)) + contrepoids) / (attendu + contrepoids))) : 1;
  const estimation = (date) => {
    const n = dernierC ? Math.max(0, enJours(date) - enJours(dernierC.date)) : 0;
    const facteur = 1 + (correction - 1) * Math.exp(-n / 3);
    return theorie(date).map((v) => v * facteur);
  };
  const milieu = (date) => somme(estimation(date)) / 2;
  // Part du jour qui reste à estimer : le jour du dernier relevé est déjà lu en partie.
  const aEstimer = (j) => (!dernierC || j < dernierC.date ? 0 : j === dernierC.date ? 1 - partDe(dernierC.heure) : 1);

  // Consommation de chaque jour : relevés répartis, puis estimation après le dernier.
  const parJour = new Map();
  for (const p of periodes) for (const j of p.jours) parJour.set(j.jour, (parJour.get(j.jour) ?? 0) + (p.kwh * j.part) / duree(p));
  const anneeCourante = Number(aujourd.slice(0, 4));
  const premiere = rc.length ? Number(jourDe(rc[0]).slice(0, 4)) : anneeCourante;
  const mois = {};
  for (let a = premiere; a <= anneeCourante + 1; a++) {
    for (let m = 1; m <= 12; m++) {
      const cle = `${a}-${String(m).padStart(2, "0")}`;
      const fin = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
      const liste = jours(`${cle}-01`, fin);
      const t = liste.map(T.de).filter((v) => v !== null);
      const prevu = !!dernierC && fin > dernierC.date;
      mois[cle] = {
        kwh: arrondi(somme(liste.map((j) => (parJour.get(j) ?? 0) + aEstimer(j) * milieu(j))), 0),
        temperature: t.length ? arrondi(somme(t) / t.length, 0) : null,
        prevu,
      };
    }
  }

  const prixActuel = valable(pc, aujourd);
  const dernierSur = pc.filter((p) => !p.estime && p.debut <= aujourd).at(-1);
  // Prix bas et haut d'un jour : tant qu'un prix est supposé, le dernier prix confirmé sert de borne.
  const prixDe = (date) => {
    const p = valable(pc, date);
    if (!p) return [0, 0];
    return p.estime && dernierSur ? [dernierSur.prix_unitaire, p.prix_unitaire] : [p.prix_unitaire, p.prix_unitaire];
  };
  // --- Compteurs en direct : du dernier relevé à la seconde présente, jour par jour ---
  const direct = (dernier, rythme) => {
    if (!dernier) return null;
    const estime = somme(morceaux(dernier.date, partDe(dernier.heure), aujourd, partDuJour(maintenant)).map(([j, part]) => rythme(j) * part));
    return { index: arrondi(dernier.valeur + estime, 6), estime: arrondi(estime, 6), parSeconde: rythme(aujourd) / 86400 };
  };
  const chauffageDirect = direct(dernierC, milieu);

  // Bilan des relevés faits après `debut` et jusqu'à `fin`, complété par l'estimation des jours restants.
  const bilan = (debut, fin) => {
    const lus = rc.filter((r) => r.date_avant && jourDe(r) > debut && jourDe(r) <= fin);
    const reste = dernierC && fin > dernierC.date ? jours(dernierC.date > debut ? dernierC.date : debut, ajouter(fin, 1)) : [];
    const reel = somme(lus.map((r) => r.consommation));
    const cout = [0, 1].map((i) => {
      const prixLu = somme(lus.map((r) => r.consommation * prixDe(jourDe(r))[i]));
      return prixLu + somme(reste.map((j) => aEstimer(j) * estimation(j)[i] * prixDe(j)[i]));
    });
    // Période en cours : ce que le compteur affiche maintenant compte déjà.
    const depuis = dernierC && dernierC.date > debut && fin >= aujourd ? chauffageDirect.estime : 0;
    return {
      reel: arrondi(reel + depuis, 0), coutReel: arrondi(somme(lus.map((r) => r.montant ?? 0)) + depuis * prixDe(aujourd)[1]),
      kwh: bornes([0, 1].map((i) => reel + somme(reste.map((j) => aEstimer(j) * estimation(j)[i]))), 0), cout: bornes(cout),
    };
  };
  const annees = [];
  const saisons = [];
  for (let a = premiere; a <= anneeCourante; a++) {
    const b = bilan(`${a - 1}-12-31`, `${a}-12-31`);
    const provisions = provisionsAnnee(charges, a);
    annees.push({
      annee: a, statut: factures.some((f) => f.type === "decompte" && f.date.startsWith(String(a + 1))) ? "decompte" : "prevu", ...b, provisions,
      remboursement: provisions === null ? null : [arrondi(provisions - b.cout[1]), arrondi(provisions - b.cout[0])],
    });
    if (`${a}-07-01` <= aujourd) saisons.push({ saison: a, ...bilan(`${a}-06-30`, `${a + 1}-06-30`) });
  }

  // Conseil pour l'année suivante, avec les températures normales.
  const suivante = anneeCourante + 1;
  const normales = jours(`${suivante}-01-01`, `${suivante + 1}-01-01`).filter(enChauffe).map(T.normale).filter((t) => t !== null);
  const prixSuivant = valable(pc, `${suivante}-12-31`)?.prix_unitaire ?? null;
  const provisionsSuivantes = provisionsAnnee(charges, suivante);
  const remboursementA = (c) => {
    const couts = modeles.map((m) => somme(normales.map((t) => kwhJour(m, c, t))) * prixSuivant);
    return bornes(couts.map((v) => provisionsSuivantes - v), 0);
  };
  // Sans assez de relevés, on ne conseille pas une température jamais essayée.
  const plafond = calibre ? 25 : Math.max(16, ...reglages.map((r) => r.consigne));
  const possible = modeles.length > 0 && normales.length > 0 && prixSuivant && provisionsSuivantes;
  const conseils = possible ? [0, 30, 50, 100].map((minimum) => {
    const c = consigneConseillee(modeles, (provisionsSuivantes - minimum) / prixSuivant, normales, plafond);
    // Toujours trois lignes, pour que la carte garde sa taille.
    const base = c ?? consigne;
    const choix = [...new Set([c, consigne, base - 1.5, base - 1, base - 2].filter(Boolean))].slice(0, 3).sort((x, y) => x - y);
    return { minimum, consigne: c, comparaison: choix.map((x) => ({ consigne: x, remboursement: remboursementA(x) })) };
  }) : [];

  // --- Eau ---
  const dernierE = re.at(-1);
  const rythmeE = rythmeRecent(re);
  const eauDirect = direct(dernierE, () => rythmeE);
  const prixEau = valable(pe, aujourd);
  const fe = de("eau", factures).sort((a, b) => a.date.localeCompare(b.date));
  const consos = fe.filter((f) => f.type === "consommation");
  const derniereFacture = consos.at(-1);
  const dejaFacture = somme(consos.map((f) => f.consommation ?? 0));
  const indexFacture = (re[0]?.valeur ?? 0) + dejaFacture;
  const aFacturer = eauDirect ? Math.max(0, Math.floor(arrondi(eauDirect.index - indexFacture, 6))) : 0;
  const abonnement = derniereFacture?.abonnement ?? 0;
  const abonnementMois = abonnement / 6;
  const eauMois = rythmeE * 30.4 * (prixEau?.prix_unitaire ?? 0);
  let moisFacture = null;
  if (derniereFacture) {
    const [a, m] = derniereFacture.date.split("-").map(Number);
    moisFacture = m >= 6 && m < 12 ? `${a}-12` : `${m === 12 ? a + 1 : a}-06`;
  }

  const rythmeChauffage = barres(rc, T.de);
  const rythmeEau = barres(re);

  return {
    aujourd, consigne, lieu: meteo.lieu, exterieur: meteo.actuelle ?? T.de(aujourd),
    compteurs: {
      chauffage: dernierC && {
        ...chauffageDirect, dernier: dernierC, prix: prixActuel?.prix_unitaire ?? null, parJour: rythmeC,
      },
      eau: dernierE && { ...eauDirect, dernier: dernierE, prix: prixEau?.prix_unitaire ?? null, parJour: rythmeE },
    },
    chauffage: {
      prixBornes: prixDe(aujourd), annees, saisons, mois, conseils,
      parConsigne: possible ? Array.from({ length: 19 }, (_, i) => {
        const consigne = 16 + i / 2;
        return { consigne, remboursement: remboursementA(consigne) };
      }) : [],
      anneeConseil: suivante, provisions: provisionsSuivantes, prixSuivant,
      calibration: { releves: nbSaison, objectif: RELEVES_POUR_CALIBRER, calibre },
      horsGaz: charges.filter((l) => l.nature === "hors-consommation"),
    },
    eau: {
      prix: prixEau?.prix_unitaire ?? null, parMois: arrondi(rythmeE * 30.4, 1), eauMois: arrondi(eauMois), abonnementMois: arrondi(abonnementMois), coutMois: arrondi(eauMois + abonnementMois),
      dejaFacture: arrondi(somme(fe.map((f) => f.montant ?? 0))), factures: fe.toReversed(),
      prochaine: moisFacture && prixEau && { mois: moisFacture, m3: aFacturer, de: indexFacture, a: indexFacture + aFacturer, prix: prixEau.prix_unitaire, abonnement, montant: arrondi(aFacturer * prixEau.prix_unitaire + abonnement) },
      litres: rythmeEau.map((b) => ({ date: b.fin, litres: Math.round(b.parJour * 1000) })),
    },
    rythmes: { chauffage: rythmeChauffage, eau: rythmeEau },
    quotidien: { chauffage: quotidien(rythmeChauffage, pc, T.de), eau: quotidien(rythmeEau, pe) },
    temperaturesGraphique: Object.fromEntries(jours(rc[0] ? jourDe(rc[0]) : ajouter(aujourd, -7), ajouter(aujourd, 1))
      .map((date) => [date, T.de(date)])),
    releves: releves.toSorted((a, b) => moment(b).localeCompare(moment(a)) || a.compteur_id.localeCompare(b.compteur_id)),
    reglages,
  };
}

// Un index ne peut que monter : renvoie le message d'erreur, ou null.
export function verifierIndex(valeur, quand, autres, unite) {
  const tries = autres.toSorted((a, b) => moment(a).localeCompare(moment(b)));
  const avant = tries.filter((r) => moment(r) < moment(quand)).at(-1);
  const apres = tries.find((r) => moment(r) > moment(quand));
  const dire = (r) => `${r.valeur.toLocaleString("fr-FR")} ${unite} le ${new Date(r.date).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" })}`;
  if (avant && valeur < avant.valeur) return `Moins que ${dire(avant)}`;
  if (apres && valeur > apres.valeur) return `Plus que ${dire(apres)}`;
  return null;
}

