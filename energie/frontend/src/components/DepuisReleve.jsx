import { useEffect, useState } from "react";
import { ICONE_COMPTEUR, NOMS, UNITES, dixieme, nombre, totalReleve } from "../format.js";
import { mouvementReduit, useCompte } from "../hooks/useCompte.js";
import { Tuile } from "./Icone.jsx";

const uniteJour = (type) => `${UNITES[type]} / jour`;
const rythme = (r) => {
  const taux = r.consommation / r.jours;
  return r.compteur_id === "eau" ? nombre(taux) : dixieme(taux);
};
const moyenneDisponible = (r) => r.jours >= 1;
const TYPES = ["chauffage", "eau"];

function Mesure({ releve }) {
  const type = releve.compteur_id;
  const valeur = useCompte(releve.consommation);
  const moyenne = moyenneDisponible(releve);
  return (
    <span className="depuis__mesure">
      <Tuile nom={ICONE_COMPTEUR[type]} ton={type} />
      <span className="depuis__valeurs">
        <strong className="depuis__total">{totalReleve(type, Math.min(valeur, releve.consommation))}</strong>
        {moyenne && <strong className="depuis__moyenne">{rythme(releve)} <small>{uniteJour(type)}</small></strong>}
      </span>
    </span>
  );
}

function Consommation({ releves }) {
  const [moyenne, setMoyenne] = useState(false);
  const [pause, setPause] = useState(false);
  const alterne = releves.some(moyenneDisponible);
  const [reduit, setReduit] = useState(mouvementReduit);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const actualiser = () => setReduit(preference.matches);
    preference.addEventListener("change", actualiser);
    return () => preference.removeEventListener("change", actualiser);
  }, []);

  useEffect(() => {
    if (!alterne || pause || reduit) return;
    let minuteur;
    const planifier = () => {
      clearInterval(minuteur);
      if (!document.hidden) minuteur = setInterval(() => setMoyenne((valeur) => !valeur), 4000);
    };
    planifier();
    document.addEventListener("visibilitychange", planifier);
    return () => {
      clearInterval(minuteur);
      document.removeEventListener("visibilitychange", planifier);
    };
  }, [alterne, pause, reduit]);

  const nom = releves.map((r) => {
    const type = r.compteur_id;
    const total = `${NOMS[type]}, ${totalReleve(type, r.consommation)}`;
    return moyenneDisponible(r) ? `${total}, ${rythme(r)} ${uniteJour(type)}` : total;
  }).join(". ");
  const contenu = <span className="depuis__mesures" aria-hidden="true">{releves.map((r) => <Mesure key={r.compteur_id} releve={r} />)}</span>;
  const classe = `kpi depuis arrive${moyenne && !reduit ? " depuis--moyenne" : ""}`;
  if (!alterne || reduit) return <section className={classe} aria-label={nom}>{contenu}</section>;
  return (
    <button type="button" className={classe} aria-label={nom} aria-pressed={pause} onClick={() => {
      if (!pause) setMoyenne((valeur) => !valeur);
      setPause(!pause);
    }}>{contenu}</button>
  );
}

export default function DepuisReleve({ releves }) {
  const derniers = TYPES.map((type) => releves.find((r) => r.compteur_id === type)).filter((r) => r?.consommation != null);
  if (!derniers.length) return null;
  const cle = derniers.map((r) => `${r.id}-${r.valeur}`).join("/");
  return <Consommation key={cle} releves={derniers} />;
}
