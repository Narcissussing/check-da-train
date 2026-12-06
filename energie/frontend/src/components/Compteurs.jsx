import { useCallback, useEffect, useRef, useState } from "react";
import { mouvementReduit, sortie, useCompte } from "../hooks/useCompte.js";
import { centimes, dateCourte, dixieme, euros, nombre } from "../format.js";
import Icone, { Tuile } from "./Icone.jsx";
import { Info } from "./Volet.jsx";

// Index estimé maintenant : la valeur reçue du serveur, qui continue d'avancer.
function useDirect(index, parSeconde) {
  // Date.now() continue de compter pendant la veille de l'ordinateur.
  const depart = useRef({ index, t: Date.now() });
  if (depart.current.index !== index) depart.current = { index, t: Date.now() };
  return () => depart.current.index + (parSeconde * (Date.now() - depart.current.t)) / 1000;
}

// À l'ouverture : vite jusqu'au dernier relevé, une courte pause, puis jusqu'à l'index probable maintenant, et il continue d'avancer.
// dessiner(de, a, p) : p va de 0 à 1.
function useRoulage({ releve, index, parSeconde }, dessiner) {
  const affichee = useRef(null);
  const vu = useRef(null);
  const direct = useDirect(index, parSeconde);
  useEffect(() => {
    let image;
    let minuteur;
    const vivre = () => {
      affichee.current = direct();
      dessiner(affichee.current, affichee.current, 1);
      minuteur = setTimeout(vivre, 1000);
    };
    const aller = (de, a, duree, suite) => {
      if (Math.abs(a - de) < 0.0005) return suite();
      const t0 = performance.now();
      const pas = (t) => {
        const p = Math.min(1, Math.max(0, (t - t0) / duree));
        affichee.current = de + (a - de) * sortie(p);
        dessiner(de, a, p);
        if (p < 1) image = requestAnimationFrame(pas);
        else suite();
      };
      image = requestAnimationFrame(pas);
    };
    // Le compteur se déroule depuis zéro à l'ouverture, depuis ce qu'il affiche après un nouveau relevé.
    const de = affichee.current ?? 0;
    if (mouvementReduit()) vivre();
    else if (vu.current === releve) aller(de, direct(), 600, vivre);
    else aller(de, releve, 1300, () => { minuteur = setTimeout(() => aller(releve, direct(), 1700, vivre), 300); });
    vu.current = releve;
    return () => {
      cancelAnimationFrame(image);
      clearTimeout(minuteur);
    };
  }, [index, releve]);
}

const PLACES = [10000, 1000, 100, 10, 1, 0.1, 0.01, 0.001];
const BANDE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1];
const modulo = (v, n) => ((v % n) + n) % n;

// Position d'un rouleau : il ne tourne que pendant que le rouleau à sa droite passe de 9 à 0.
function position(valeur, i) {
  const dernier = PLACES.length - 1;
  const brut = valeur / PLACES[i];
  if (i === dernier) return brut;
  const entier = Math.floor(brut + 1e-9);
  const droite = modulo(position(valeur, i + 1), 10);
  return entier + Math.max(0, droite - 9);
}

export function Rouleaux(props) {
  const bandes = useRef([]);
  const dessiner = useCallback((de, a, p) => PLACES.forEach((_, i) => {
    const fin = position(a, i);
    const ecart = fin - position(de, i);
    // Les petits rouleaux font quelques tours au lieu de milliers ; ils s'arrêtent les derniers.
    const trajet = Math.sign(ecart) * Math.min(Math.abs(ecart), 10 * Math.max(1, i - 2) + modulo(Math.abs(ecart), 10));
    const ici = fin - trajet * (1 - sortie(Math.min(1, p * (1.4 - i * 0.057))));
    if (bandes.current[i]) bandes.current[i].style.transform = `translateY(${(-modulo(ici, 10) * 100) / BANDE.length}%)`;
  }), []);
  useRoulage(props, dessiner);

  return (
    <div className="rouleaux" role="img" aria-label={`${nombre(props.index)} m³`}>
      <div className="rouleaux__fenetre">
        {PLACES.map((p, i) => (
          <span key={p} className={`rouleau${p < 1 ? " rouleau--litres" : ""}`}>
            <span className="rouleau__bande" ref={(el) => { bandes.current[i] = el; }}>{BANDE.map((c, n) => <span key={n}>{c}</span>)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

const ALLUMES = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg", " ": "" };
const SEGMENTS = (() => {
  const L = 22, H = 38, e = 4.4, h = e / 2, g = 0.7, M = H / 2;
  const penche = ([x, y]) => `${(x + (H - y) * 0.08).toFixed(2)},${y.toFixed(2)}`;
  const plat = (y) => [[h + g, y], [e + g, y - h], [L - e - g, y - h], [L - h - g, y], [L - e - g, y + h], [e + g, y + h]];
  const droit = (x, a, b) => [[x, a + g], [x + h, a + h + g], [x + h, b - h - g], [x, b - g], [x - h, b - h - g], [x - h, a + h + g]];
  const s = { a: plat(h), b: droit(L - h, h, M), c: droit(L - h, M, H - h), d: plat(H - h), e: droit(h, M, H - h), f: droit(h, h, M), g: plat(M) };
  return Object.entries(s).map(([nom, points]) => [nom, points.map(penche).join(" ")]);
})();

const Chiffre = ({ c }) => (
  <svg className="chiffre" viewBox="0 0 26 38" aria-hidden="true">
    {SEGMENTS.map(([nom, points]) => <polygon key={nom} points={points} className={ALLUMES[c].includes(nom) ? "allume" : ""} />)}
  </svg>
);

export function Ecran(props) {
  const { index, parSeconde } = props;
  const [valeur, setValeur] = useState(() => (mouvementReduit() ? index : 0));
  useRoulage(props, useCallback((de, a, p) => setValeur(de + (a - de) * sortie(p)), []));
  const millemes = Math.floor(valeur * 1000 + 1e-6);
  const entiers = String(Math.floor(millemes / 1000)).padStart(5, " ");
  const decimales = String(millemes % 1000).padStart(3, "0");
  return (
    <div className="ecran" role="img" aria-label={`${nombre(index)} kWh`}>
      <span className="ecran__symboles">
        <b>E</b>
        <svg className={parSeconde > 0 ? "clignote" : "eteint"} width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" /></svg>
      </span>
      <span className="ecran__chiffres">{[...entiers].map((c, i) => <Chiffre key={i} c={c} />)}<i /><span className="ecran__decimales">{[...decimales].map((c, i) => <Chiffre key={i} c={c} />)}</span></span>
      <b className="ecran__unite">kWh</b>
    </div>
  );
}

// Petit témoin de débit, comme sur le vrai compteur : un tour = un dixième de litre.
const Trotteuse = ({ tour }) => (
  <svg className="trotteuse" viewBox="0 0 24 24" role="img" aria-label="Un tour pour un dixième de litre"><circle cx="12" cy="12" r="11" /><g style={{ animationDuration: `${tour}s` }}><path d="M12 3 14 13h-4z" /><circle cx="12" cy="12" r="2.4" /></g></svg>
);

export function CarteCompteur({ type, compteur, montant, format = euros, legende, detail, info, maison }) {
  const chauffage = type === "chauffage";
  const { dernier } = compteur;
  const affiche = useCompte(montant ?? 0);
  const unite = chauffage ? "kWh" : "m³";
  const Appareil = chauffage ? Ecran : Rouleaux;
  return (
    <section className={`compteur compteur--${type} arrive`}>
      <header>
        <Tuile nom={chauffage ? "flamme" : "goutte"} ton={type} />
        <div>
          <h2>
            <span className="compteur__nom">{chauffage ? "Chauffage" : "Eau"}</span>
            {maison && <span className="compteur__maison" title="Dans l’appartement"><Icone nom="maison" taille={18} trait={2} />{maison}</span>}
          </h2>
          <p>{detail}<Info titre={chauffage ? "Chauffage" : "Eau"} lignes={[["calendrier", `Relevé ${dateCourte(dernier.date)}${dernier.heure ? ` ${dernier.heure}` : ""}`, `${nombre(dernier.valeur)} ${unite}`], ["jauge", "Estimé depuis", `+${nombre(Math.round(compteur.estime * 100) / 100)} ${unite}`], [chauffage ? "flamme" : "goutte", "Rythme du jour", `${nombre(Math.round(compteur.parSeconde * 86400 * (chauffage ? 10 : 1000)) / (chauffage ? 10 : 1))} ${chauffage ? "kWh" : "litres"}`]]} /></p>
        </div>
        <div className="compteur__cout"><strong>{montant === null ? "–" : format(affiche)}</strong><p>{info}{legende}</p></div>
      </header>
      <div className="compteur__bas">
        <Appareil releve={dernier.valeur} index={compteur.index} parSeconde={compteur.parSeconde} />
        {!chauffage && <span className="compteur__unite"><b>m³</b>{compteur.parSeconde > 0 && <Trotteuse tour={0.0001 / compteur.parSeconde} />}</span>}
        {dernier.montant !== null && <span key={dernier.montant} className="puce puce--compteur">+{centimes(dernier.montant)}</span>}
      </div>
    </section>
  );
}

export const detailCompteur = (type, t) => (type === "chauffage" ? `${dixieme(t.compteurs.chauffage.parSeconde * 86400)} kWh / jour` : `${dixieme(t.eau.parMois)} m³ / mois`);
