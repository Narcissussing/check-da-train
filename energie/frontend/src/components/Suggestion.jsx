import { useState } from "react";
import { appeler } from "../api.js";
import { degres, NOMS } from "../format.js";
import { ReglageConsigne } from "./Formulaire.jsx";
import Icone from "./Icone.jsx";

const REPORTS = [[30, "30 min"], [60, "1 h"], [180, "3 h"], [360, "6 h"]];

export default function Suggestion({ s, onTableau, onAlerte, onFermer, onRelever, onActualiser }) {
  const [consigne, setConsigne] = useState(s.cible);
  const [envoi, setEnvoi] = useState(null);
  const [erreur, setErreur] = useState(null);
  const releves = s.type === "releves";
  const titre = releves ? "Relevé du mois" : s.acceptee ? "Réglage effectué" : s.sens === "baisser" ? "Baisser le chauffage" : "Remonter le chauffage";

  async function repondre(action, minutes) {
    if (envoi) return;
    setEnvoi(action);
    setErreur(null);
    try {
      const { tableau } = await appeler("suggestions", "POST", { id: s.id, action, consigne, minutes });
      onTableau(tableau);
      if (action !== "accepter") {
        onFermer();
        if (action === "confirmer") onAlerte("Consigne enregistrée");
        if (action === "reporter") onAlerte(`Reporté de ${REPORTS.find(([m]) => m === minutes)[1]}`);
      }
    } catch (err) {
      setErreur(err.message);
      if (err.statut === 409) onActualiser();
    } finally {
      setEnvoi(null);
    }
  }

  return (
    <section className="formulaire suggestion">
      <header>
        <h2 id="titre-relever">{s.acceptee ? "Réglage effectué ?" : titre}</h2>
        <button type="button" className="bouton-icone" aria-label="Fermer" onClick={onFermer}><Icone nom="fermer" taille={18} /></button>
      </header>
      {releves ? <p className="suggestion__detail">{s.compteurs.map(id => NOMS[id]).join(" et ")}</p>
        : s.acceptee ? <ReglageConsigne actuelle={s.avant} consigne={consigne} onChange={setConsigne} />
          : <div className="suggestion__detail">
            {Number.isFinite(s.exterieur) && <span><Icone nom="neige" taille={18} />{degres(s.exterieur)} dehors</span>}
            <strong><Icone nom="maison" taille={18} />{degres(s.avant)} → {degres(s.cible)}</strong>
          </div>}
      {erreur && <p className="formulaire__erreur" role="alert">{erreur}</p>}
      <div className="suggestion__actions">
        <button type="button" className="bouton" disabled={!!envoi} onClick={() => repondre("refuser")}>{releves ? "Passer ce mois" : "Refuser"}</button>
        <button type="button" className="bouton bouton--large" disabled={!!envoi} onClick={releves ? () => onRelever(s.compteurs) : () => repondre(s.acceptee ? "confirmer" : "accepter")}>
          {releves ? "Relever" : s.acceptee ? "Enregistrer" : "Accepter"}
        </button>
      </div>
      <div className="suggestion__reports">
        <Icone nom="horloge" taille={18} />
        {REPORTS.map(([minutes, libelle]) => (
          <button key={minutes} type="button" className="bouton" disabled={!!envoi} onClick={() => repondre("reporter", minutes)}>{libelle}</button>
        ))}
      </div>
    </section>
  );
}
