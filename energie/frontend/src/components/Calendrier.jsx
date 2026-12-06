import { useState } from "react";
import { dateAnnee, dateCourte, jourDe, moisAnnee, moisCourt } from "../format.js";
import Icone from "./Icone.jsx";
import Volet from "./Volet.jsx";

const JOURS = ["L", "M", "M", "J", "V", "S", "D"];
const deux = (n) => String(n).padStart(2, "0");
const decaler = (m, n) => {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${deux((t % 12) + 1)}`;
};

// Repris de Chow : le titre du mois ouvre les mois, l'année ouvre les années, pas de jour futur.
// Tout est calculé en UTC sur des dates texte : aucun décalage d'un jour autour de minuit.
export function Grille({ valeur, min, max, marques, onChoisir, plage }) {
  const [mois, setMois] = useState(valeur.slice(0, 7));
  const [vue, setVue] = useState("jours");
  const annee = Number(mois.slice(0, 4));
  const [a, m] = mois.split("-").map(Number);
  const vides = (new Date(Date.UTC(a, m - 1, 1)).getUTCDay() + 6) % 7;
  const nb = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const possible = (x) => x >= min.slice(0, 7) && x <= max.slice(0, 7);
  const aller = (x) => setMois(x < min.slice(0, 7) ? min.slice(0, 7) : x > max.slice(0, 7) ? max.slice(0, 7) : x);
  return (
    <div className="calendrier">
      <div className="calendrier__entete">
        <button type="button" aria-label="Mois précédent" disabled={vue !== "jours" || !possible(decaler(mois, -1))} onClick={() => setMois(decaler(mois, -1))}><Icone nom="gauche" taille={18} /></button>
        <button type="button" className="calendrier__titre" disabled={vue === "annees"} onClick={() => setVue(vue === "jours" ? "mois" : "annees")}>{vue === "jours" ? moisAnnee(mois) : vue === "mois" ? annee : "Année"}</button>
        <button type="button" aria-label="Mois suivant" disabled={vue !== "jours" || !possible(decaler(mois, 1))} onClick={() => setMois(decaler(mois, 1))}><Icone nom="droite" taille={18} /></button>
      </div>
      {vue === "jours" && (
        <div className="calendrier__jours" key={mois}>
          {JOURS.map((j, i) => <span key={i}>{j}</span>)}
          {Array.from({ length: vides }, (_, i) => <i key={i} />)}
          {Array.from({ length: nb }, (_, i) => `${mois}-${deux(i + 1)}`).map((j) => (
            <button key={j} type="button" disabled={j < min || j > max} data-dans-plage={plage?.fin && j > plage.debut && j < plage.fin || undefined} aria-pressed={plage ? j === plage.debut || j === plage.fin : j === valeur} aria-current={j === max ? "date" : undefined} aria-label={dateAnnee(j)} onClick={() => onChoisir(j)}>
              {Number(j.slice(8))}<small>{marques?.get(j)?.map((t) => <em key={t} className={`point--${t}`} />)}</small>
            </button>
          ))}
        </div>
      )}
      {vue === "mois" && <div className="calendrier__choix">{Array.from({ length: 12 }, (_, i) => `${annee}-${deux(i + 1)}`).map((x) => <button key={x} type="button" disabled={!possible(x)} aria-pressed={x === mois} onClick={() => { setMois(x); setVue("jours"); }}>{moisCourt(x)}</button>)}</div>}
      {vue === "annees" && <div className="calendrier__choix">{Array.from({ length: Number(max.slice(0, 4)) - Number(min.slice(0, 4)) + 1 }, (_, i) => Number(min.slice(0, 4)) + i).map((x) => <button key={x} type="button" aria-pressed={x === annee} onClick={() => { aller(`${x}-${mois.slice(5)}`); setVue("mois"); }}>{x}</button>)}</div>}
    </div>
  );
}

export default function Calendrier({ valeur, heure, max, releves, onChange, onHeure }) {
  const marques = new Map();
  for (const r of releves) {
    const jour = jourDe(r);
    marques.set(jour, [...new Set([...(marques.get(jour) ?? []), r.compteur_id])]);
  }
  return (
    <Volet nom="Date" classe="volet--calendrier" largeur={300} proprietes={{ className: "formulaire__date", "aria-label": `Date : ${dateAnnee(valeur)}` }} bouton={<><Icone nom="calendrier" taille={16} />{dateCourte(valeur)} {heure}</>}>
      {(fermer) => (
        <>
          <Grille key={valeur} valeur={valeur} min="2025-10-20" max={max} marques={marques} onChoisir={(j) => { onChange(j); fermer(); }} />
          <label className="calendrier__heure"><Icone nom="horloge" taille={18} /><input type="time" aria-label="Heure du relevé" value={heure} onChange={(e) => onHeure(e.target.value)} /></label>
        </>
      )}
    </Volet>
  );
}
