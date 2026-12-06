import { useState } from "react";
import { Carte, Kpi, Ligne, Periode, Segments } from "../components/Blocs.jsx";
import { CarteCompteur, detailCompteur } from "../components/Compteurs.jsx";
import Icone from "../components/Icone.jsx";
import Graphique, { cumulerPeriodes } from "../components/Graphique.jsx";
import Consigne from "../components/Consigne.jsx";
import { Info } from "../components/Volet.jsx";
import { JaugeRemboursement, infoRemboursement } from "./Accueil.jsx";
import { centimes, degres, euros, fourchette, initialeMois, majuscule, moisAnnee, nombre } from "../format.js";

const ICONES = ["jauge", "outil", "immeuble"];
const plage = ([a, b]) => (a === b ? `${nombre(a)} kWh` : `${nombre(a)} à ${nombre(b)} kWh`);

export default function Chauffage({ t, enregistre, dire }) {
  const c = t.chauffage;
  const [vue, setVue] = useState("annee");
  const [annee, setAnnee] = useState(c.annees.at(-1)?.annee);
  const [saison, setSaison] = useState(c.saisons.at(-1)?.saison);
  const parAnnee = vue === "annee";
  const bilan = parAnnee ? c.annees.find((a) => a.annee === annee) : c.saisons.find((s) => s.saison === saison);
  if (!bilan) return <div className="titre"><h1>Chauffage</h1></div>;
  const enCours = (parAnnee ? `${annee}-12-31` : `${saison + 1}-06-30`) >= t.aujourd;
  const mois = parAnnee
    ? Array.from({ length: 12 }, (_, i) => `${annee}-${String(i + 1).padStart(2, "0")}`)
    : ["10", "11", "12", "01", "02", "03", "04"].map((m) => `${m >= "10" ? saison : saison + 1}-${m}`);
  const record = mois.map((m) => [m, c.mois[m]]).filter(([, d]) => d && !d.prevu).sort((a, b) => b[1].kwh - a[1].kwh)[0];
  const prix = t.prix.filter((p) => p.compteur_id === "chauffage" && p.debut <= (parAnnee ? `${annee}-12-31` : `${saison}-12-31`)).at(-1);
  const courante = c.annees.at(-1);
  const barres = mois.map((m) => {
    const d = c.mois[m] ?? { kwh: 0, temperature: null, prevu: true };
    return { cle: m, valeur: d.kwh, texte: nombre(d.kwh), nom: initialeMois(m), temperature: d.temperature, prevu: d.prevu,
      bulle: [majuscule(moisAnnee(m)), `${nombre(d.kwh)} kWh${d.prevu ? " prévus" : ""}${d.temperature === null ? "" : ` · ${d.temperature} °C dehors`}`] };
  });
  return (
    <>
      <div className="titre">
        <h1>Chauffage</h1>
        <Segments nom="Vue" options={[["annee", "Année"], ["saison", "Saison"]]} valeur={vue} onChange={setVue} />
        {parAnnee
          ? <Periode options={c.annees.map((a) => [a.annee, String(a.annee)])} valeur={annee} onChange={setAnnee} />
          : <Periode options={c.saisons.map((s) => [s.saison, `${s.saison}–${String(s.saison + 1).slice(2)}`])} valeur={saison} onChange={setSaison} />}
      </div>
      <div className="grille grille--kpi grille--bilan">
        <Kpi libelle="Consommé" detail={`${nombre(bilan.reel)} kWh`} ton="chauffage" valeur={bilan.coutReel} format={euros} />
        {enCours ? <Kpi libelle={parAnnee ? "Fin d’année" : "Fin de saison"} detail={plage(bilan.kwh)} ton="neutre" valeur={fourchette(bilan.cout)} />
          : <Kpi libelle="Prix du kWh" detail={prix?.estime ? "estimé" : "décompte"} ton="neutre" valeur={`${nombre(prix?.prix_unitaire ?? 0)} €`} />}
        {bilan.remboursement ? <Kpi libelle="Remboursement" detail={<><Icone nom="portefeuille" taille={13} trait={2} />{euros(bilan.provisions)}</>} info={infoRemboursement(bilan, c.prixBornes)} ton="vert" valeur={fourchette(bilan.remboursement)}>
          <JaugeRemboursement a={bilan} />
        </Kpi>
          : <Kpi libelle="Mois record" detail={record ? moisAnnee(record[0]) : ""} ton="vert" valeur={`${nombre(record?.[1].kwh ?? 0)} kWh`} />}
      </div>
      <div className="grille grille--large grille--compteur grille--chauffage">
        <div className="colonne">
          <Graphique id="chauffage" className="carte--etiree" titre="kWh par mois" ton="chauffage" haute serre barres={t.compteurs.chauffage ? barres : []}
            periodes={cumulerPeriodes(barres, parAnnee ? "année" : "saison")}
            droite={<small className="lieu"><Icone nom="neige" taille={14} />{t.lieu}</small>} />
          <Carte titre="Par année">
            <ul className="lignes">
              {c.annees.map((a) => <Ligne key={a.annee} icone="calendrier" ton={a.annee === courante.annee ? "chauffage" : "vert"} titre={String(a.annee)} detail={plage(a.kwh)} valeur={fourchette(a.statut === "decompte" ? [a.coutReel, a.coutReel] : a.cout)} puce={a.statut === "decompte" ? "décompte" : "prévu"} tonPuce={a.statut === "decompte" ? "vert" : "chauffage"} />)}
              {c.provisions && c.prixSuivant && <Ligne icone="calendrier" ton="ambre" titre={String(c.anneeConseil)} detail={`${nombre(Math.floor(c.provisions / c.prixSuivant))} kWh à ${nombre(c.prixSuivant)} €`} valeur={euros(c.provisions)} puce="provisions" tonPuce="ambre" />}
            </ul>
          </Carte>
        </div>
        <div className="colonne">
          {t.compteurs.chauffage && <CarteCompteur type="chauffage" compteur={t.compteurs.chauffage} montant={t.compteurs.chauffage.parSeconde * 86400 * (t.compteurs.chauffage.prix ?? 0)} format={centimes} legende="aujourd’hui" detail={detailCompteur("chauffage", t)} maison={t.consigne === null ? null : degres(t.consigne)} />}
          {t.consigne !== null && <Consigne t={t} enregistre={enregistre} dire={dire} />}
        </div>
      </div>
      <Carte className="carte--trois" titre="Hors gaz" info={<Info titre="Hors gaz" lignes={[["immeuble", "Payés en plus du gaz", ""]]} note="Jamais comptés dans le remboursement." />}>
          <ul className="lignes">{c.horsGaz.map((h, i) => <Ligne key={h.libelle} icone={ICONES[i] ?? "euro"} ton="gris" titre={h.libelle} detail={h.periodicite === "mois" ? "avec le loyer" : h.debut.slice(0, 4)} valeur={centimes(h.montant)} puce={h.periodicite === "mois" ? "/ mois" : "/ an"} />)}</ul>
        </Carte>
    </>
  );
}
