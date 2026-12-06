import { useEffect, useRef, useState } from "react";
import { useCompte } from "../hooks/useCompte.js";
import Icone, { Tuile } from "./Icone.jsx";
import Volet from "./Volet.jsx";

export const Carte = ({ titre, info, droite, children, className = "" }) => (
  <section className={`carte arrive ${className}`}>
    {(titre || droite) && <header className="carte__titre"><h2>{titre}{info}</h2>{droite}</header>}
    {children}
  </section>
);

export function Kpi({ libelle, detail, valeur, format, ton = "neutre", info, children }) {
  const compte = useCompte(typeof valeur === "number" ? valeur : 0);
  return (
    <section className={`kpi ton-${ton} arrive`}>
      <div><h2>{libelle}{info}</h2><p>{detail}</p></div>
      {children}
      <strong>{typeof valeur === "number" ? format(compte) : valeur}</strong>
    </section>
  );
}

export const Ligne = ({ icone, ton, titre, detail, valeur, puce, tonPuce }) => (
  <li className="ligne">
    <Tuile nom={icone} ton={ton} />
    <div><b>{titre}</b><p>{detail}</p></div>
    <div className="ligne__valeurs"><strong>{valeur}</strong>{tonPuce ? <span className={`puce ton-${tonPuce}`}>{puce}</span> : <small>{puce}</small>}</div>
  </li>
);

export const Segments = ({ options, valeur, onChange, nom }) => {
  const i = options.findIndex(([v]) => v === valeur);
  return (
    <div className="segments" role="group" aria-label={nom} style={{ "--n": options.length, "--i": i }}>
      {options.map(([v, texte]) => <button key={v} type="button" aria-pressed={v === valeur} onClick={() => onChange(v)}>{texte}</button>)}
    </div>
  );
};

export const Menu = ({ texte, options, valeur, onChange, nom }) => (
  <Volet nom={nom} classe="menu" largeur={160} proprietes={{ className: "menu__bouton", "aria-label": `${nom} : ${texte}` }} bouton={<>{texte}<Icone nom="bas" taille={15} /></>}>
    {(fermer) => options.map(([v, t]) => (
      <button key={v} type="button" className="menu__option" aria-pressed={v === valeur} onClick={() => { onChange(v); fermer(); }}>{t}{v === valeur && <Icone nom="coche" taille={17} trait={2.2} />}</button>
    ))}
  </Volet>
);

export function Periode({ options, valeur, onChange }) {
  const i = options.findIndex(([v]) => v === valeur);
  return (
    <div className="periode">
      <button type="button" aria-label="Précédent" disabled={i <= 0} onClick={() => onChange(options[i - 1][0])}><Icone nom="gauche" taille={18} /></button>
      <Menu nom="Période" texte={options[i]?.[1]} options={options.toReversed()} valeur={valeur} onChange={onChange} />
      <button type="button" aria-label="Suivant" disabled={i >= options.length - 1} onClick={() => onChange(options[i + 1][0])}><Icone nom="droite" taille={18} /></button>
    </div>
  );
}

// Du bleu quand il fait froid à l'orange quand il fait chaud.
const PALIERS = [[2, [21, 131, 173]], [8, [124, 195, 214]], [12, [207, 230, 223]], [16, [255, 217, 138]], [20, [255, 155, 84]]];
export function couleurTemperature(t) {
  if (t <= 2) return "rgb(21 131 173)";
  const j = PALIERS.findIndex(([p]) => t <= p);
  if (j < 0) return "rgb(255 155 84)";
  const [[a, ca], [b, cb]] = [PALIERS[j - 1], PALIERS[j]];
  return `rgb(${ca.map((v, n) => Math.round(v + ((cb[n] - v) * (t - a)) / (b - a))).join(" ")})`;
}

export function PastilleTemperature({ temperature, prevu, fine }) {
  const couleurs = temperature == null ? undefined : {
    "--temperature": couleurTemperature(temperature),
    color: temperature <= 3 && !prevu ? "#fff" : undefined,
  };
  return <span className="barre__temperature" data-prevue={prevu || undefined} style={couleurs} aria-hidden="true">
    {!fine && temperature != null ? `${Math.round(temperature)}°` : ""}
  </span>;
}

// barres : { cle, valeur, texte, nom, temperature?, prevu?, bulle: [titre, detail] }
export function Barres({ barres, ton, haute, serre, dense }) {
  const [ouverte, setOuverte] = useState(null);
  const zone = useRef(null);
  const max = Math.max(...barres.map((b) => b.valeur), 0.001);
  const sommet = barres.reduce((m, b) => (!b.prevu && b.valeur > (m?.valeur ?? 0) ? b : m), null);
  useEffect(() => {
    const dehors = (e) => !zone.current?.contains(e.target) && setOuverte(null);
    document.addEventListener("pointerdown", dehors);
    return () => document.removeEventListener("pointerdown", dehors);
  }, []);
  return (
    <div ref={zone} className={`barres barres--${ton}${haute ? " barres--hautes" : ""}${serre ? " barres--serrees" : ""}${dense ? " barres--denses" : ""}`}>
      {barres.map((b, i) => (
        <button key={b.cle} type="button" className={`barre${b === sommet ? " barre--sommet" : ""}${b.prevu ? " barre--prevue" : ""}${b.valeur ? "" : " barre--vide"}`}
          style={{ "--h": b.valeur / max, "--i": i, "--etendue": b.etendue ?? 1 }} data-bord={i < barres.length / 3 ? "gauche" : i >= barres.length * 2 / 3 ? "droite" : undefined}
          aria-label={b.bulle.join(", ")} onClick={() => setOuverte(ouverte === b.cle ? null : b.cle)} data-ouverte={ouverte === b.cle || undefined}>
          <span className="barre__zone">{b.valeur != null && !b.suite && <><span className="barre__valeur">{b.valeur && (!dense || b === sommet) ? b.texte : ""}</span><span className="barre__corps" /></>}</span>
          {b.temperature !== undefined && <PastilleTemperature temperature={b.temperature} prevu={b.prevu} fine={dense} />}
          <span className="barre__nom">{b.nom}</span>
          <span className="bulle" aria-hidden="true"><b>{b.bulle[0]}</b>{b.bulle[1]}</span>
        </button>
      ))}
    </div>
  );
}