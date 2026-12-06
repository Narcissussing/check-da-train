import { useEffect, useState } from "react";
import { majuscule, moisAnnee, nombre } from "../format.js";
import { Barres, Carte } from "./Blocs.jsx";
import Courbe from "./Courbe.jsx";
import Icone from "./Icone.jsx";
import { mouvementReduit } from "../hooks/useCompte.js";

const STYLES = ["barres", "courbe", "cumul"];

function lireStyle(id) {
  try {
    const style = localStorage.getItem(`energie.graphique.${id}`);
    return STYLES.includes(style) ? style : "barres";
  } catch {
    return "barres";
  }
}

export function cumulerPeriodes(barres, titre) {
  let total = 0;
  return barres.map((p) => {
    total += p.valeur;
    const texte = nombre(total);
    return { ...p, valeur: total, texte, bulle: [majuscule(moisAnnee(p.cle)),
      `${texte} kWh${p.prevu ? " prévus" : ""} · ${titre}${p.temperature == null ? "" : ` · ${nombre(p.temperature)} °C dehors`}`] };
  });
}

export default function Graphique({ id, titre, titreCumul = "Cumul", droite, ton, haute, serre, barres, cumul, periodes, commandes, className = "" }) {
  const [style, setStyle] = useState(() => lireStyle(id));
  const [sortant, setSortant] = useState(null);
  useEffect(() => {
    if (!sortant) return;
    const timer = setTimeout(() => setSortant(null), 360);
    return () => clearTimeout(timer);
  }, [sortant]);

  function changer() {
    const suivant = STYLES[(STYLES.indexOf(style) + 1) % STYLES.length];
    setSortant(mouvementReduit() ? null : style);
    setStyle(suivant);
    try { localStorage.setItem(`energie.graphique.${id}`, suivant); } catch {}
  }

  const aMesures = barres.some((b) => b.valeur != null);
  const dense = barres.length > 12;
  const actif = aMesures ? style : "barres";
  const temperature = barres.some((b) => b.temperature !== undefined);
  const mensuel = !!cumul;
  const donneesCumulees = cumul ?? { cellules: periodes ?? [], avant: [] };

  function dessiner(mode) {
    if (mode === "barres") return <Barres ton={ton} serre={serre} haute={haute} barres={barres} dense={dense} />;
    if (mode === "courbe") return <Courbe cellules={barres} ton={ton} temperature={temperature} dense={dense} />;
    if (!donneesCumulees.cellules.some((p) => p.valeur != null)) {
      return <div className="graphique__vide">Aucun relevé</div>;
    }
    return <Courbe {...donneesCumulees} ton={ton} temperature={temperature} cumul mensuel={mensuel} dense={dense} />;
  }

  return (
    <Carte titre={actif === "cumul" ? titreCumul : titre} className={className} droite={(aMesures || droite) && (
      <div className="graphique__entete">
        {droite}
        {aMesures && <button type="button" className="bouton-icone graphique__style" aria-label={`Style : ${style}`} onClick={changer}>
          <Icone nom={style} />
        </button>}
      </div>
    )}>
      {commandes}
      <div className={`graphique${haute ? " graphique--haut" : ""}${temperature ? " graphique--temperature" : ""}`}>
        {barres.length ? <>
          {sortant && sortant !== actif && <div key={sortant} className="graphique__calque graphique__calque--sort" inert>{dessiner(sortant)}</div>}
          <div key={actif} className="graphique__calque">{dessiner(actif)}</div>
        </> : <div className="graphique__vide">Aucun relevé</div>}
      </div>
    </Carte>
  );
}
