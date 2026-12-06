import { useState } from "react";
import { CHOIX, NAVIGABLES, decaler, libelle } from "../periodes.js";
import { dateCourte } from "../format.js";
import { Grille } from "./Calendrier.jsx";
import Icone from "./Icone.jsx";
import Volet from "./Volet.jsx";

export default function SelecteurPeriode({ periode, contexte, onChange }) {
  const [dates, setDates] = useState(false);
  const [debut, setDebut] = useState(null);
  const nom = libelle(periode, contexte);
  const avant = decaler(periode, -1, contexte);
  const apres = decaler(periode, 1, contexte);
  const fleches = NAVIGABLES.includes(periode.type);
  const min = contexte.premier ?? contexte.aujourd;

  return (
    <div className="periode-graphique">
      <button type="button" className="bouton-icone" aria-label="Période précédente" data-cache={!fleches || undefined}
        disabled={avant === periode} onClick={() => onChange(avant)}><Icone nom="gauche" taille={18} /></button>
      <Volet nom="Période du graphique" classe="volet--calendrier periode-graphique__volet" largeur={305}
        proprietes={{ className: "periode-graphique__bouton", "aria-label": `Période : ${nom}` }}
        onOuverture={() => { setDates(false); setDebut(null); }} bouton={<span>{nom}</span>}>
        {(fermer) => dates ? (
          <div className="periode-graphique__dates arrive">
            <Grille valeur={periode.fin ?? contexte.aujourd} min={min} max={contexte.aujourd}
              plage={{ debut: debut ?? periode.debut, fin: debut ? null : periode.fin }} onChoisir={(j) => {
                if (!debut) { setDebut(j); return; }
                const [a, b] = [debut, j].sort();
                onChange({ type: "dates", debut: a, fin: b });
                fermer();
              }} />
            <p className="periode-graphique__plage" aria-live="polite">{debut ? `${dateCourte(debut)} → …` : "Début → fin"}</p>
          </div>
        ) : (
          <div className="periode-graphique__options">
            {CHOIX.map(([type, texte]) => (
              <button key={type} type="button" className="menu__option" aria-pressed={periode.type === type}
                onClick={() => { onChange({ type }); fermer(); }}>{texte}{periode.type === type && <Icone nom="coche" taille={17} />}</button>
            ))}
            <button type="button" className="menu__option" aria-pressed={periode.type === "dates"} onClick={() => setDates(true)}>Dates…<Icone nom="calendrier" taille={17} /></button>
          </div>
        )}
      </Volet>
      <button type="button" className="bouton-icone" aria-label="Période suivante" data-cache={!fleches || undefined}
        disabled={apres === periode} onClick={() => onChange(apres)}><Icone nom="droite" taille={18} /></button>
    </div>
  );
}
