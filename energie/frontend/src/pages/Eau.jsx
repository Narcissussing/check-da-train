import { Carte, Kpi, Ligne } from "../components/Blocs.jsx";
import GraphiquePeriode from "../components/GraphiquePeriode.jsx";
import { CarteCompteur, detailCompteur } from "../components/Compteurs.jsx";
import { centimes, dateListe, euros, majuscule, moisAnnee, nomMois, nombre } from "../format.js";

import { infoEauMois, infoFacture, plageIndexEau } from "./Accueil.jsx";

export default function Eau({ t }) {
  const e = t.eau;
  const { eau } = t.compteurs;
  const premiere = e.factures.at(-1);
  return (
    <>
      <div className="titre"><h1>Eau</h1></div>
      <div className="grille grille--kpi grille--eau-kpi">
        {e.prochaine && <Kpi libelle="À venir" detail={nomMois(e.prochaine.mois)} info={infoFacture(e.prochaine)} ton="neutre" valeur={e.prochaine.montant} format={euros} />}
        {premiere && <Kpi libelle="Déjà facturé" detail={`depuis ${dateListe(premiere.date).replace(/^\S+ /, "")}`} ton="eau" valeur={e.dejaFacture} format={euros} />}
        {e.prix && <Kpi libelle="Prix du m³" detail="hors abonnement" ton="ambre" valeur={e.prix} format={centimes} />}
      </div>
      <div className="grille grille--large grille--compteur grille--eau">
        <GraphiquePeriode t={t} id="eau" type="eau" haute className="carte--etiree" />
        <div className="colonne">
          {eau && <CarteCompteur type="eau" compteur={eau} montant={e.coutMois} legende="par mois" info={infoEauMois(e)} detail={detailCompteur("eau", t)} />}
          <Carte titre="Factures">
            <ul className="lignes">
              {e.prochaine && <Ligne icone="goutte" ton="eau" titre={majuscule(moisAnnee(e.prochaine.mois))} detail={`${nombre(e.prochaine.m3)} m³ · ${plageIndexEau(e.prochaine)}`} valeur={centimes(e.prochaine.montant)} puce="prévu" tonPuce="eau" />}
              {e.factures.map((f) => <Ligne key={f.type + f.date} icone="goutte" ton="vert" titre={majuscule(moisAnnee(f.date))} detail={f.type === "frais" ? "ouverture" : `${nombre(f.consommation)} m³`} valeur={centimes(f.montant)} puce="facturé" tonPuce="vert" />)}
            </ul>
          </Carte>
        </div>
      </div>
    </>
  );
}
