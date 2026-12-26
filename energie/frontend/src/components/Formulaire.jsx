import { useRef, useState } from "react";
import { appeler } from "../api.js";
import { NOMS, UNITES, centimes, degres, heureParis, jourDe, lireNombre, moment, nombre, quand } from "../format.js";
import Calendrier from "./Calendrier.jsx";
import Icone, { Tuile } from "./Icone.jsx";

// Écart et coût de ce qui est tapé, par rapport au relevé d'avant le moment choisi.
function calculer(t, type, date, heure, texte) {
  const avant = t.releves.find((r) => r.compteur_id === type && moment(r) < moment({ date, heure }));
  const valeur = lireNombre(texte);
  const jour = jourDe({ date, heure });
  const prix = t.prix.filter((p) => p.compteur_id === type && p.debut <= jour).at(-1)?.prix_unitaire;
  const ecart = valeur === null || Number.isNaN(valeur) || !avant ? null : valeur - avant.valeur;
  return { avant, ecart, montant: ecart !== null && ecart >= 0 && prix ? ecart * prix : null };
}

// Saisie sans espaces : kWh entiers, m³ avec les trois chiffres des litres.
const DECIMALES = { chauffage: 0, eau: 3 };
const enSaisie = (type, v) => (DECIMALES[type] ? v.toFixed(DECIMALES[type]).replace(".", ",") : String(Math.round(v)));

// Index probable maintenant : celui du compteur en direct, qui avance depuis la lecture du tableau.
function prevu(t, type, date, modifier) {
  const c = t.compteurs?.[type];
  if (modifier || !c || date !== t.aujourd) return null;
  return c.index + (c.parSeconde * (Date.now() - (t.recu ?? Date.now()))) / 1000;
}

// Chiffres de tête communs au dernier relevé et à l'index probable : ils ne peuvent pas avoir changé.
function teteCommune(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i;
}

function Champ({ t, type, date, heure, texte, onChange, erreur, probable, prerempli, onPrerempli }) {
  const saisie = useRef(null);
  const intact = prerempli !== null && texte === prerempli;
  const { avant, ecart, montant } = calculer(t, type, date, heure, intact ? "" : texte);
  const detail = ecart === null || ecart < 0 ? (avant ? quand(avant, t.aujourd) : "départ") : `+${nombre(Math.round(ecart * 1000) / 1000)} ${UNITES[type]}`;
  const deuxLignes = erreur || montant !== null;
  const indice = probable ?? avant?.valeur;
  const entiers = probable !== null ? String(Math.floor(probable)).length : null;

  // À l'entrée dans un champ vide : l'index probable, ses chiffres de tête gardés, la fin sélectionnée pour être retapée.
  function entrer() {
    if (texte || probable === null) return;
    const propose = enSaisie(type, probable);
    const garde = avant ? teteCommune(enSaisie(type, avant.valeur), propose) : 0;
    if (garde === 0) return;
    onPrerempli(propose);
    onChange(propose);
    requestAnimationFrame(() => saisie.current?.setSelectionRange(garde, propose.length));
  }

  // Le champ quitté sans rien taper redevient vide : une estimation n'est jamais enregistrée.
  function sortir() {
    if (intact) onChange("");
    onPrerempli(null);
  }

  // Eau : la virgule se pose seule après les m³, comme la barre d'une date d'expiration.
  function taper(valeur) {
    let v = valeur.replace(".", ",").replace(/,+/g, ",");
    const ajout = intact || v.length > texte.length;
    if (DECIMALES[type] && ajout && entiers && /^\d+$/.test(v) && v.length === entiers) v += ",";
    onChange(v);
  }

  return (
    <label className={`champ champ--${type}${erreur ? " champ--erreur" : ""}${deuxLignes ? " champ--double" : ""}`}>
      <Tuile nom={type === "chauffage" ? "flamme" : "goutte"} ton={`${type}-plein`} />
      <span className="champ__valeurs">
        <span className="champ__haut">
          <b>{NOMS[type]}</b>
          <span className="champ__saisie">
            <input ref={saisie} inputMode="decimal" autoComplete="off" name={type} aria-label={`${NOMS[type]}, en ${UNITES[type]}`} value={texte} onChange={(e) => taper(e.target.value)} onFocus={entrer} onBlur={sortir} placeholder={indice !== undefined && indice !== null ? nombre(DECIMALES[type] ? Math.round(indice * 1000) / 1000 : Math.round(indice)) : "0"} aria-invalid={!!erreur} />
            <small>{UNITES[type]}</small>
          </span>
        </span>
        <span className="champ__bas">
          {erreur ? <small className="champ__erreur" role="alert">{erreur}</small> : <><small>{detail}</small><strong className={`champ__euros${montant === null ? "" : " visible"}`} aria-live="polite">{centimes(montant ?? 0)}</strong></>}
        </span>
      </span>
    </label>
  );
}

export function ReglageConsigne({ actuelle, consigne, onChange }) {
  return (
    <div className="reglage" role="group" aria-label="Température de l’appartement">
      <Tuile nom="thermo" ton="ambre-plein" />
      <span className={`reglage__textes${consigne !== actuelle ? " change" : ""}`}><b>Maison</b><s>{degres(actuelle ?? 20)}</s></span>
      <button type="button" className="bouton-icone" aria-label="Baisser de 0,5 °C" onClick={() => onChange(Math.max(5, consigne - 0.5))}><Icone nom="moins" taille={18} trait={2} /></button>
      <output key={consigne}>{degres(consigne)}</output>
      <button type="button" className="bouton-icone" aria-label="Monter de 0,5 °C" onClick={() => onChange(Math.min(30, consigne + 0.5))}><Icone nom="plus" taille={18} trait={2} /></button>
    </div>
  );
}

export default function Formulaire({ t, modifier, compteurs, onEnregistre, onSupprimer, onFermer }) {
  const [date, setDate] = useState(modifier?.date ?? t.aujourd);
  // Heure vide pour un autre jour ; tant qu'on ne la touche pas, « aujourd'hui » veut dire maintenant.
  const [heure, setHeure] = useState(modifier ? modifier.heure ?? "" : heureParis());
  const [choisie, setChoisie] = useState(false);
  const [textes, setTextes] = useState({ chauffage: "", eau: "", ...(modifier && { [modifier.compteur_id]: nombre(modifier.valeur) }) });
  const [prerempli, setPrerempli] = useState({ chauffage: null, eau: null });
  const [reglage, setReglage] = useState(null);
  const consigne = reglage ?? t.consigne ?? 20;
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const types = modifier ? [modifier.compteur_id] : compteurs ?? ["chauffage", "eau"];
  const change = !compteurs && reglage !== null && consigne !== t.consigne;
  // Un champ prérempli et laissé tel quel compte comme vide.
  const tape = (k) => (textes[k] === prerempli[k] ? "" : textes[k]);
  const pret = types.some((k) => tape(k).trim()) || (!modifier && change);

  async function envoyer(e) {
    e.preventDefault();
    if (envoi) return;
    const faux = types.find((k) => Number.isNaN(lireNombre(tape(k))));
    if (faux) return setErreur({ champ: faux, message: "Des chiffres seulement" });
    setEnvoi(true);
    setErreur(null);
    try {
      const reponse = modifier
        ? await appeler(`releves/${modifier.id}`, "PUT", { valeur: lireNombre(tape(modifier.compteur_id)) })
        : await appeler("releves", "POST", { date, heure: choisie ? heure || null : null, chauffage: lireNombre(tape("chauffage")), eau: lireNombre(tape("eau")), consigne: change ? consigne : null });
      setTextes({ chauffage: "", eau: "" });
      setPrerempli({ chauffage: null, eau: null });
      setDate(t.aujourd);
      setHeure(heureParis());
      setChoisie(false);
      setReglage(null);
      onEnregistre(reponse, "Enregistré");
    } catch (err) {
      setErreur({ champ: err.champ === "valeur" ? modifier?.compteur_id : err.champ, message: err.message });
    } finally {
      setEnvoi(false);
    }
  }

  const horsChamp = erreur && !types.includes(erreur.champ);
  return (
    <form className="formulaire" onSubmit={envoyer} noValidate>
      <header>
        <h2 id={onFermer ? "titre-relever" : undefined}>{modifier ? "Modifier" : "Relever"}</h2>
        {modifier ? <span className="formulaire__date">{quand(modifier, t.aujourd)}</span> : (
          <Calendrier valeur={date} heure={heure} max={t.aujourd} releves={t.releves}
            onChange={(d) => { setDate(d); setHeure(d === t.aujourd ? heureParis() : ""); setChoisie(false); setErreur(null); }}
            onHeure={(h) => { setHeure(h); setChoisie(true); setErreur(null); }} />
        )}
        {onSupprimer && <button type="button" className="bouton-icone" aria-label="Supprimer" title="Supprimer" onClick={onSupprimer}><Icone nom="corbeille" taille={17} /></button>}
        {onFermer && <button type="button" className="bouton-icone" aria-label="Fermer" onClick={onFermer}><Icone nom="fermer" taille={17} trait={2} /></button>}
      </header>
      <div className="saisies">
        {types.map((k) => (
          <Champ key={k} t={t} type={k} date={date} heure={heure} texte={textes[k]} erreur={erreur?.champ === k ? erreur.message : null}
            probable={prevu(t, k, date, modifier)} prerempli={prerempli[k]} onPrerempli={(v) => setPrerempli((s) => ({ ...s, [k]: v }))}
            onChange={(v) => { setTextes((s) => ({ ...s, [k]: v })); setErreur(null); }} />
        ))}
        {!modifier && !compteurs && <ReglageConsigne actuelle={t.consigne} consigne={consigne} onChange={setReglage} />}
      </div>
      {horsChamp && <p className="formulaire__erreur" role="alert">{erreur.message}</p>}
      <button type="submit" className="bouton bouton--large" disabled={!pret || envoi}>Enregistrer</button>
    </form>
  );
}
