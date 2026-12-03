import { useState } from "react";
import { appeler } from "../api.js";
import { Barres, Carte, Segments } from "../components/Blocs.jsx";
import Formulaire from "../components/Formulaire.jsx";
import Icone, { Tuile } from "../components/Icone.jsx";
import { UNITES, centimes, dateAnnee, dateChiffres, dixieme, nombre, quand } from "../format.js";
import { detailReleve } from "./Accueil.jsx";

export default function Releves({ t, ouvrir, enregistre, dire }) {
  const [filtre, setFiltre] = useState("tout");
  const [montres, setMontres] = useState(10);
  const [part, setPart] = useState(null);
  const liste = t.releves.filter((r) => filtre === "tout" || r.compteur_id === filtre);
  const type = filtre === "eau" ? "eau" : "chauffage";
  const rythme = t.rythmes[type].filter((r) => r.jours < 100).slice(-11);

  async function supprimer(r) {
    if (part) return;
    setPart(r.id);
    try {
      const [reponse] = await Promise.all([appeler(`releves/${r.id}`, "DELETE"), new Promise((fin) => setTimeout(fin, 320))]);
      enregistre(reponse, "Supprimé");
    } catch (err) {
      dire(err.message);
    } finally {
      setPart(null);
    }
  }

  return (
    <>
      <div className="titre">
        <h1>Relevés</h1>
        <Segments nom="Compteur" options={[["tout", "Tout"], ["chauffage", "Chauffage"], ["eau", "Eau"]]} valeur={filtre} onChange={(v) => { setFiltre(v); setMontres(10); }} />
      </div>
      <div className="grille grille--large grille--releves">
        <Carte className="carte--liste">
          {liste.length === 0 && <div className="etat"><p>Aucun relevé</p><button type="button" className="bouton" onClick={() => ouvrir()}>Relever</button></div>}
          <ul className="lignes" key={filtre}>{liste.slice(0, montres).map((r, i) => (
            <li key={r.id} className={`releve${part === r.id ? " releve--part" : ""}`} style={{ "--i": i % 10 }}>
              <div>
                <Tuile nom={r.compteur_id === "eau" ? "goutte" : "flamme"} ton={r.compteur_id} />
                <div className="releve__textes"><b>{quand(r, t.aujourd)}</b><p>{detailReleve(r)}</p></div>
                <span className={`puce ton-${r.compteur_id}`}>{r.montant === null ? "départ" : centimes(r.montant)}</span>
                <strong>{nombre(r.valeur)} {UNITES[r.compteur_id]}</strong>
                <button type="button" className="bouton-icone" aria-label={`Modifier le relevé du ${dateAnnee(r.date)}`} onClick={() => ouvrir(r, supprimer)}><Icone nom="crayon" taille={17} /></button>
                <button type="button" className="bouton-icone releve__supprimer" aria-label={`Supprimer le relevé du ${dateAnnee(r.date)}`} onClick={() => supprimer(r)}><Icone nom="corbeille" taille={17} /></button>
              </div>
            </li>
          ))}</ul>
          {liste.length > montres && <button type="button" className="encore" onClick={() => setMontres(montres + 10)}><b>+{Math.min(10, liste.length - montres)}</b>{montres} / {liste.length}</button>}
        </Carte>
        <div className="colonne">
          <section className="carte carte--formulaire arrive"><Formulaire t={t} key={t.aujourd} onEnregistre={enregistre} /></section>
          {rythme.length > 1 && (
            <Carte titre={type === "eau" ? "Litres par jour" : "kWh par jour"}>
              <Barres key={type} ton={type} serre barres={rythme.map((r) => {
                const v = type === "eau" ? Math.round(r.parJour * 1000) : Math.round(r.parJour * 10) / 10;
                return { cle: r.fin, valeur: v, texte: dixieme(v), nom: dateChiffres(r.fin), bulle: [`${dateChiffres(r.debut)} au ${dateChiffres(r.fin)}`, `${dixieme(v)} ${type === "eau" ? "litres" : "kWh"} par jour`] };
              })} />
            </Carte>
          )}
        </div>
      </div>
    </>
  );
}
