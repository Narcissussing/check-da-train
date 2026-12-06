import { useCallback, useEffect, useId, useRef, useState } from "react";
import { appeler } from "../api.js";
import { degres, euros, fourchette } from "../format.js";
import { Menu } from "./Blocs.jsx";
import Cadran, { MIN, MAX } from "./Cadran.jsx";
import Icone from "./Icone.jsx";
import { Info } from "./Volet.jsx";

const afficherRemboursement = (v) => v[1] < 0 ? `${fourchette(v.map(Math.abs).toReversed())} à payer` : fourchette(v);

export default function Consigne({ t, enregistre, dire }) {
  const c = t.chauffage;
  const [essai, setEssai] = useState(null);
  const [glisse, setGlisse] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(false);
  const [minimum, setMinimum] = useState(30);
  const [ouverte, setOuverte] = useState(false);
  const zone = useRef(null);
  const panneau = useRef(null);
  const ampoule = useRef(null);
  const minuteur = useRef(null);
  const id = useId();

  const conseils = c.conseils.filter((x) => x.consigne);
  const conseil = conseils.find((x) => x.minimum === minimum) ?? conseils[0];
  const visible = ouverte && !!conseil;
  const valeur = essai?.valeur ?? t.consigne;
  const modifie = essai !== null && valeur !== t.consigne;
  const remboursement = c.parConsigne?.find((x) => x.consigne === valeur)?.remboursement
    ?? conseil?.comparaison.find((x) => x.consigne === valeur)?.remboursement;

  const relancer = useCallback(() => {
    clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => {
      if (!panneau.current?.querySelector(":popover-open, :focus-visible")) setOuverte(false);
    }, 8000);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const dehors = (e) => { if (!zone.current?.contains(e.target)) setOuverte(false); };
    const echap = (e) => {
      if (e.key !== "Escape" || zone.current?.querySelector(":popover-open")) return;
      if (panneau.current?.contains(document.activeElement)) ampoule.current?.focus();
      setOuverte(false);
    };
    const toggle = () => relancer();
    const contenu = panneau.current;
    contenu.addEventListener("toggle", toggle, true);
    document.addEventListener("pointerdown", dehors);
    document.addEventListener("keydown", echap);
    relancer();
    return () => {
      clearTimeout(minuteur.current);
      contenu.removeEventListener("toggle", toggle, true);
      document.removeEventListener("pointerdown", dehors);
      document.removeEventListener("keydown", echap);
    };
  }, [visible, relancer]);

  useEffect(() => {
    if (!essai || glisse || envoi || erreur) return;
    const timer = setTimeout(() => setEssai(null), 10000);
    return () => clearTimeout(timer);
  }, [essai, glisse, envoi, erreur]);

  function essayer(v) {
    setErreur(false);
    setEssai({ valeur: Math.max(MIN, Math.min(MAX, v)) });
  }

  async function enregistrer() {
    if (!modifie || envoi) return;
    setEnvoi(true);
    try {
      const rep = await appeler("releves", "POST", { date: t.aujourd, heure: null, chauffage: null, eau: null, consigne: valeur });
      enregistre(rep, "Enregistré");
      setEssai(null);
    } catch (err) {
      setErreur(true);
      dire(err.message);
    } finally {
      setEnvoi(false);
    }
  }

  const calibration = c.calibration;
  return (
    <section ref={zone} className="carte carte--ambre arrive consigne" onPointerDown={() => { if (visible) relancer(); }}
      onPointerUp={() => { if (visible) relancer(); }} onKeyDown={() => { if (visible) relancer(); }} onBlur={() => { if (visible) relancer(); }}>
      <header className="carte__titre">
        <h2>Consigne<Info titre="Consigne" lignes={[
          ["maison", "En ce moment", degres(t.consigne)],
          ...(conseil ? [["coche", "Conseillée", degres(conseil.consigne)], ["retour", "Remboursement minimum", euros(conseil.minimum)]] : []),
          ["liste", "Relevés de la saison", `${calibration.releves} / ${calibration.objectif}`],
        ]} /></h2>
        {conseil && <button ref={ampoule} type="button" className="bouton-icone consigne__ampoule" aria-label="Températures suggérées"
          aria-controls={id} aria-expanded={visible} onClick={() => setOuverte(!visible)}><Icone nom="ampoule" /></button>}
      </header>
      <Cadran valeur={valeur} conseillee={visible ? conseil.consigne : null} bloque={envoi} glisse={glisse} onGlisse={setGlisse} onChange={essayer} />
      {remboursement && <p className="consigne__remboursement">{c.anneeConseil} · {afficherRemboursement(remboursement)}</p>}
      <div className="consigne__depliable" data-ouvert={modifie} inert={!modifie}>
        <div><div className="consigne__actions">
          <button type="button" className="bouton-icone" aria-label="Revenir à la température réglée" disabled={envoi} onClick={() => setEssai(null)}><Icone nom="retour" /></button>
          <button type="button" className="bouton-icone" aria-label="Enregistrer la température" disabled={envoi} onClick={enregistrer}><Icone nom="coche" trait={2.4} /></button>
        </div></div>
      </div>
      <div id={id} ref={panneau} className="consigne__depliable" data-ouvert={visible} inert={!visible}>
        <div>
          {conseil && <div className="consigne__conseils">
            <Menu nom="Remboursement minimum" texte={`min. ${euros(conseil.minimum)}`} valeur={conseil.minimum} onChange={setMinimum} options={conseils.map((x) => [x.minimum, euros(x.minimum)])} />
            <ul className="comparaison">{conseil.comparaison.map((x) => (
              <li key={x.consigne}><button type="button" className={x.consigne === conseil.consigne ? "choisie" : ""}
                aria-pressed={x.consigne === valeur} disabled={envoi} onClick={() => essayer(x.consigne)}>
                <b>{degres(x.consigne)}</b>
                {x.consigne === t.consigne && <Icone nom="maison" taille={16} role="img" aria-label="En ce moment" aria-hidden={undefined} />}
                {x.consigne === conseil.consigne && <Icone nom="coche" taille={17} trait={2.4} role="img" aria-label="Conseillée" aria-hidden={undefined} />}
                <span>{afficherRemboursement(x.remboursement)}</span>
              </button></li>
            ))}</ul>
            <div className="precision"><progress aria-label="Précision" max={calibration.objectif} value={calibration.releves} /><small>{Math.min(calibration.releves, calibration.objectif)} / {calibration.objectif}</small></div>
          </div>}
        </div>
      </div>
    </section>
  );
}
