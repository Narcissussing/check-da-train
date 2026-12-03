import { useState } from "react";
import { Barres, Carte, Kpi, Ligne, Menu, Periode, Segments } from "../components/Blocs.jsx";
import { CarteCompteur, detailCompteur } from "../components/Compteurs.jsx";
import Icone from "../components/Icone.jsx";
import { Info } from "../components/Volet.jsx";
import { JaugeRemboursement, infoRemboursement } from "./Accueil.jsx";
import { useCompte } from "../hooks/useCompte.js";
import { centimes, degres, euros, fourchette, initialeMois, majuscule, moisAnnee, nombre } from "../format.js";

const MIN = 16;
const MAX = 25;
const ICONES = ["jauge", "outil", "immeuble"];
const plage = ([a, b]) => (a === b ? `${nombre(a)} kWh` : `${nombre(a)} à ${nombre(b)} kWh`);

function Cadran({ conseillee, actuelle }) {
  const anime = useCompte(conseillee, 900, MIN);
  const point = (v, r) => {
    const a = Math.PI * (1 - (Math.min(MAX, Math.max(MIN, v)) - MIN) / (MAX - MIN));
    return { cx: 130 + r * Math.cos(a), cy: 136 - r * Math.sin(a) };
  };
  return (
    <div className="cadran">
      <svg viewBox="0 0 260 150" role="img" aria-label={`${degres(conseillee)} conseillés, ${degres(actuelle)} en ce moment`}>
        <defs><linearGradient id="chaleur"><stop offset="0" stopColor="#1583AD" /><stop offset=".4" stopColor="#FFB13B" /><stop offset=".75" stopColor="#E8501F" /><stop offset="1" stopColor="#B23A10" /></linearGradient></defs>
        <path d="M18 136A112 112 0 0 1 242 136" fill="none" stroke="url(#chaleur)" strokeWidth="16" strokeLinecap="round" />
        {Array.from({ length: (MAX - MIN) * 2 + 1 }, (_, i) => MIN + i / 2).map((v) => {
          const a = point(v, 92);
          const b = point(v, v % 1 ? 88 : 84);
          return <line key={v} x1={a.cx} y1={a.cy} x2={b.cx} y2={b.cy} stroke="#8A5A00" strokeOpacity=".45" strokeWidth="1.5" strokeLinecap="round" />;
        })}
        <circle {...point(anime, 112)} r="13" fill="#0E2C34" stroke="#FBFEFE" strokeWidth="4" />
        <circle {...point(actuelle, 112)} r="6" fill="#FBFEFE" stroke="#0E2C34" strokeWidth="1.5" />
      </svg>
      <p><strong>{degres(conseillee)}</strong></p>
    </div>
  );
}

export default function Chauffage({ t }) {
  const c = t.chauffage;
  const [vue, setVue] = useState("annee");
  const [annee, setAnnee] = useState(c.annees.at(-1)?.annee);
  const [saison, setSaison] = useState(c.saisons.at(-1)?.saison);
  const [minimum, setMinimum] = useState(30);
  const parAnnee = vue === "annee";
  const bilan = parAnnee ? c.annees.find((a) => a.annee === annee) : c.saisons.find((s) => s.saison === saison);
  if (!bilan) return <div className="titre"><h1>Chauffage</h1></div>;
  const enCours = (parAnnee ? `${annee}-12-31` : `${saison + 1}-06-30`) >= t.aujourd;
  const mois = parAnnee
    ? Array.from({ length: 12 }, (_, i) => `${annee}-${String(i + 1).padStart(2, "0")}`)
    : ["10", "11", "12", "01", "02", "03", "04"].map((m) => `${m >= "10" ? saison : saison + 1}-${m}`);
  const record = mois.map((m) => [m, c.mois[m]]).filter(([, d]) => d && !d.prevu).sort((a, b) => b[1].kwh - a[1].kwh)[0];
  const prix = t.prix.filter((p) => p.compteur_id === "chauffage" && p.debut <= (parAnnee ? `${annee}-12-31` : `${saison}-12-31`)).at(-1);
  const conseil = c.conseils.find((x) => x.minimum === minimum);
  const courante = c.annees.at(-1);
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
        <Kpi libelle="Consommé" detail={`${nombre(bilan.reel)} kWh`} icone="flamme" ton="chauffage" valeur={bilan.coutReel} format={euros} />
        {enCours ? <Kpi libelle={parAnnee ? "Fin d’année" : "Fin de saison"} detail={plage(bilan.kwh)} icone="calendrier" ton="neutre" valeur={fourchette(bilan.cout)} />
          : <Kpi libelle="Prix du kWh" detail={prix?.estime ? "estimé" : "décompte"} icone="euro" ton="neutre" valeur={`${nombre(prix?.prix_unitaire ?? 0)} €`} />}
        {bilan.remboursement ? <Kpi libelle="Remboursement" detail={<><Icone nom="portefeuille" taille={13} trait={2} />{euros(bilan.provisions)}</>} info={infoRemboursement(bilan, c.prixBornes)} icone="retour" ton="vert" valeur={fourchette(bilan.remboursement)}>
          <JaugeRemboursement a={bilan} />
        </Kpi>
          : <Kpi libelle="Mois record" detail={record ? moisAnnee(record[0]) : ""} icone="calendrier" ton="vert" valeur={`${nombre(record?.[1].kwh ?? 0)} kWh`} />}
      </div>
      <div className="grille grille--large grille--compteur grille--chauffage">
        <div className="colonne">
          <Carte className="carte--etiree" titre="kWh par mois" droite={<small className="lieu"><Icone nom="neige" taille={14} />{t.lieu}</small>}>
            <Barres key={vue + (parAnnee ? annee : saison)} ton="chauffage" haute serre barres={mois.map((m) => {
              const d = c.mois[m] ?? { kwh: 0, temperature: null, prevu: true };
              return { cle: m, valeur: d.kwh, texte: nombre(d.kwh), nom: initialeMois(m), temperature: d.temperature, prevu: d.prevu,
                bulle: [majuscule(moisAnnee(m)), `${nombre(d.kwh)} kWh${d.prevu ? " prévus" : ""}${d.temperature === null ? "" : ` · ${d.temperature || 0} °C dehors`}`] };
            })} />
          </Carte>
          <Carte titre="Par année">
            <ul className="lignes">
              {c.annees.map((a) => <Ligne key={a.annee} icone="calendrier" ton={a.annee === courante.annee ? "chauffage" : "vert"} titre={String(a.annee)} detail={plage(a.kwh)} valeur={fourchette(a.statut === "decompte" ? [a.coutReel, a.coutReel] : a.cout)} puce={a.statut === "decompte" ? "décompte" : "prévu"} tonPuce={a.statut === "decompte" ? "vert" : "chauffage"} />)}
              {c.provisions && c.prixSuivant && <Ligne icone="calendrier" ton="ambre" titre={String(c.anneeConseil)} detail={`${nombre(Math.floor(c.provisions / c.prixSuivant))} kWh à ${nombre(c.prixSuivant)} €`} valeur={euros(c.provisions)} puce="provisions" tonPuce="ambre" />}
            </ul>
          </Carte>
        </div>
        <div className="colonne">
          {t.compteurs.chauffage && <CarteCompteur type="chauffage" compteur={t.compteurs.chauffage} montant={t.compteurs.chauffage.parSeconde * 86400 * (t.compteurs.chauffage.prix ?? 0)} format={centimes} legende="aujourd’hui" detail={detailCompteur("chauffage", t)} maison={t.consigne === null ? null : degres(t.consigne)} />}
          {conseil?.consigne && (
            <section className="carte carte--ambre arrive">
              <header className="carte__titre">
                <h2>Consigne {c.anneeConseil}<Info titre="Consigne" lignes={[["coche", "Conseillée", degres(conseil.consigne)], ["maison", "En ce moment", degres(t.consigne)], ["retour", "Remboursement minimum", euros(minimum)], ["liste", "Relevés de la saison", `${c.calibration.releves} / ${c.calibration.objectif}`]]} note={c.calibration.calibre ? null : "Plus il y a de relevés, plus le conseil est précis."} /></h2>
                <Menu nom="Remboursement minimum" texte={`min. ${euros(minimum)}`} valeur={minimum} onChange={setMinimum} options={c.conseils.filter((x) => x.consigne).map((x) => [x.minimum, euros(x.minimum)])} />
              </header>
              <Cadran conseillee={conseil.consigne} actuelle={t.consigne} />
              <ul className="comparaison">{conseil.comparaison.map((x) => (
                <li key={x.consigne} className={x.consigne === conseil.consigne ? "choisie" : ""}>
                  <b>{degres(x.consigne)}</b>{x.consigne === t.consigne && <Icone nom="maison" taille={16} role="img" aria-label="en ce moment" aria-hidden={undefined} />}{x.consigne === conseil.consigne && <Icone nom="coche" taille={17} trait={2.4} role="img" aria-label="conseillée" aria-hidden={undefined} />}
                  <span>{x.remboursement[1] < 0 ? `${fourchette(x.remboursement.map(Math.abs).toReversed())} à payer` : fourchette(x.remboursement)}</span>
                </li>
              ))}</ul>
              <div className="precision"><progress aria-label="Précision" max={c.calibration.objectif} value={c.calibration.releves} /><small>{Math.min(c.calibration.releves, c.calibration.objectif)} / {c.calibration.objectif}</small></div>
            </section>
          )}
        </div>
      </div>
      <Carte className="carte--trois" titre="Hors gaz" info={<Info titre="Hors gaz" lignes={[["immeuble", "Payés en plus du gaz", ""]]} note="Jamais comptés dans le remboursement." />}>
          <ul className="lignes">{c.horsGaz.map((h, i) => <Ligne key={h.libelle} icone={ICONES[i] ?? "euro"} ton="gris" titre={h.libelle} detail={h.periodicite === "mois" ? "avec le loyer" : h.debut.slice(0, 4)} valeur={centimes(h.montant)} puce={h.periodicite === "mois" ? "/ mois" : "/ an"} />)}</ul>
        </Carte>
    </>
  );
}
