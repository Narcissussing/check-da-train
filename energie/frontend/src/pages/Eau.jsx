import { Barres, Carte, Kpi, Ligne } from "../components/Blocs.jsx";
import { CarteCompteur, detailCompteur } from "../components/Compteurs.jsx";
import { centimes, dateAnnee, dateChiffres, dateListe, dixieme, euros, majuscule, moisAnnee, nomMois, nombre } from "../format.js";

import { infoFacture } from "./Accueil.jsx";

export default function Eau({ t }) {
  const e = t.eau;
  const { eau } = t.compteurs;
  const premiere = e.factures.at(-1);
  return (
    <>
      <div className="titre"><h1>Eau</h1></div>
      <div className="grille grille--kpi">
        {premiere && <Kpi libelle="Déjà facturé" detail={`depuis ${dateListe(premiere.date).replace(/^\S+ /, "")}`} icone="goutte" ton="eau" valeur={e.dejaFacture} format={euros} />}
        <Kpi libelle="Par mois" detail={`${dixieme(e.parMois)} m³`} icone="calendrier" ton="neutre" valeur={e.coutMois} format={euros} />
        {e.prix && <Kpi libelle="Prix du m³" detail="hors abonnement" icone="euro" ton="ambre" valeur={e.prix} format={centimes} />}
      </div>
      <div className="grille grille--large grille--compteur">
        <Carte titre="Litres par jour" className="carte--etiree">
          <Barres ton="eau" haute barres={e.litres.slice(-12).map((l) => ({ cle: l.date, valeur: l.litres, texte: nombre(l.litres), nom: dateChiffres(l.date), bulle: [`Jusqu’au ${dateAnnee(l.date)}`, `${nombre(l.litres)} litres par jour`] }))} />
        </Carte>
        <div className="colonne">
          {eau && <CarteCompteur type="eau" compteur={eau} montant={e.prochaine?.montant ?? null} legende={e.prochaine ? nomMois(e.prochaine.mois) : ""} info={infoFacture(e.prochaine)} detail={detailCompteur("eau", t)} />}
          <Carte titre="Factures">
            <ul className="lignes">
              {e.prochaine && <Ligne icone="goutte" ton="eau" titre={majuscule(moisAnnee(e.prochaine.mois))} detail={`${nombre(e.prochaine.m3)} m³`} valeur={centimes(e.prochaine.montant)} puce="prévu" tonPuce="eau" />}
              {e.factures.map((f) => <Ligne key={f.type + f.date} icone="goutte" ton="vert" titre={majuscule(moisAnnee(f.date))} detail={f.type === "frais" ? "ouverture" : `${nombre(f.consommation)} m³`} valeur={centimes(f.montant)} puce="facturé" tonPuce="vert" />)}
            </ul>
          </Carte>
        </div>
      </div>
    </>
  );
}
