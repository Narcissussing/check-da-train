import { Link } from "react-router-dom";
import { Barres, Carte, Kpi, Ligne } from "../components/Blocs.jsx";
import { CarteCompteur, detailCompteur } from "../components/Compteurs.jsx";
import Icone from "../components/Icone.jsx";
import { Info } from "../components/Volet.jsx";
import { UNITES, centimes, dateLongue, degres, dixieme, euros, fourchette, initialeJour, majuscule, moisAnnee, nomMois, nombre, quand } from "../format.js";

export const detailReleve = (r) => {
  if (r.consommation === null) return "départ";
  return `+${nombre(r.consommation)} ${UNITES[r.compteur_id]}${r.consigne ? ` · ${degres(r.consigne)}` : ""}`;
};

export const infoRemboursement = (a, prix) => a.remboursement && (
  <Info titre="Remboursement" lignes={[
    ["--braise", "Consommé", euros(a.coutReel)], ["--ambre", "À venir", fourchette([Math.max(0, a.cout[0] - a.coutReel), Math.max(0, a.cout[1] - a.coutReel)])],
    ["--vert", "Rendu", fourchette(a.remboursement)], ["portefeuille", "Payé avec le loyer", euros(a.provisions)],
  ]} note={prix[0] !== prix[1] ? `Prix ${a.annee} pas encore connu : entre ${nombre(prix[0])} € et ${nombre(prix[1])} € le kWh.` : null} />
);

export const infoFacture = (p) => p && (
  <Info titre={majuscule(moisAnnee(p.mois))} lignes={[["goutte", `${nombre(p.m3)} m³ × ${centimes(p.prix)}`, centimes(p.montant - p.abonnement)], ["calendrier", "Abonnement", centimes(p.abonnement)], ["euro", "Facture", centimes(p.montant)]]} note="Si le compteur était relevé aujourd’hui." />
);

export function JaugeRemboursement({ a }) {
  const part = (v) => `${Math.max(0, Math.min(100, (v / a.provisions) * 100))}%`;
  return (
    <div className="jauge" role="img" aria-label={`${euros(a.coutReel)} consommés sur ${euros(a.provisions)} payés`}>
      <div><i style={{ width: part(a.coutReel) }} /><i style={{ width: part(a.cout[1] - a.coutReel) }} /></div>
      <p><span><Icone nom="flamme" taille={13} trait={2} />{euros(a.coutReel)}</span><span><Icone nom="portefeuille" taille={13} trait={2} />{euros(a.provisions)}</span></p>
    </div>
  );
}

export default function Accueil({ t }) {
  const { chauffage, eau } = t.compteurs;
  const annee = t.chauffage.annees.at(-1);
  const conseil = t.chauffage.conseils.find((c) => c.minimum === 30);
  const semaine = t.chauffage.prochains;
  const avecMeteo = semaine.every((j) => j.temperature !== null);
  return (
    <>
      <div className="titre">
        <h1>{majuscule(dateLongue(t.aujourd))}</h1>
        <p className="meteo">
          {t.exterieur !== null && <span title={`Dehors, à ${t.lieu}`}><Icone nom="neige" taille={17} />{degres(t.exterieur)}</span>}
          {t.consigne !== null && <span title="Dans l’appartement"><Icone nom="maison" taille={17} />{degres(t.consigne)}</span>}
        </p>
      </div>
      <div className="grille grille--2">
        {chauffage && <CarteCompteur type="chauffage" compteur={chauffage} montant={annee?.coutReel ?? null} legende={annee?.annee} detail={detailCompteur("chauffage", t)} />}
        {eau && <CarteCompteur type="eau" compteur={eau} montant={t.eau.prochaine?.montant ?? null} legende={t.eau.prochaine ? nomMois(t.eau.prochaine.mois) : ""} info={infoFacture(t.eau.prochaine)} detail={detailCompteur("eau", t)} />}
      </div>
      <div className="grille grille--large">
        {annee?.remboursement && (
          <Kpi libelle="Remboursement" detail={`mars ${annee.annee + 1}`} info={infoRemboursement(annee, t.chauffage.prixBornes)} icone="retour" ton="vert-clair" valeur={fourchette(annee.remboursement)}>
            <JaugeRemboursement a={annee} />
          </Kpi>
        )}
        {conseil?.consigne && <Kpi grand libelle="Consigne" detail={<><Icone nom="maison" taille={13} trait={2} />{degres(t.consigne)}</>} info={<Info titre="Consigne conseillée" lignes={[["thermo", `À ${degres(conseil.consigne)} en ${t.chauffage.anneeConseil}`, fourchette(conseil.comparaison.find((x) => x.consigne === conseil.consigne).remboursement)]]} note="La plus chaude qui garde au moins 30 € de remboursement." />} icone="thermo" ton="ambre" valeur={conseil.consigne} format={degres} />}
      </div>
      <div className="grille grille--large">
        <Carte titre="7 jours" droite={<strong>{euros(semaine.reduce((s, j) => s + j.cout, 0))}</strong>}>
          <Barres ton="chauffage" haute barres={semaine.map((j) => ({
            cle: j.date, valeur: j.kwh, texte: dixieme(j.kwh), nom: initialeJour(j.date), temperature: avecMeteo ? j.temperature : undefined,
            bulle: [majuscule(dateLongue(j.date)), `${dixieme(j.kwh)} kWh · ${centimes(j.cout)}`],
          }))} />
        </Carte>
        <Carte titre="Derniers relevés" droite={<Link to="/energie/releves" className="suite" aria-label="Tous les relevés"><Icone nom="droite" taille={19} trait={2} /></Link>}>
          <ul className="lignes">{t.releves.slice(0, 4).map((r) => (
            <Ligne key={r.id} icone={r.compteur_id === "eau" ? "goutte" : "flamme"} ton={r.compteur_id} titre={quand(r, t.aujourd)} detail={detailReleve(r)}
              valeur={`${nombre(r.valeur)} ${UNITES[r.compteur_id]}`} puce={r.montant === null ? "départ" : centimes(r.montant)} tonPuce={r.compteur_id} />
          ))}</ul>
        </Carte>
      </div>
    </>
  );
}
