import { ecart } from "../../../dates.js";
import { useMemo, useState } from "react";
import { centimes, court, dateCourte, dateListe, dixieme, jourDe, nombre, UNITES } from "../format.js";
import { seriesPeriode, nomTranche, titreTranche } from "../periodes.js";
import Graphique from "./Graphique.jsx";
import SelecteurPeriode from "./SelecteurPeriode.jsx";

function formerSerie(tranches, type) {
  const unite = UNITES[type];
  // Étiquettes à une décimale ; la bulle garde la valeur exacte.
  const format = type === "eau" ? nombre : dixieme;
  const dense = tranches.length > 12;
  return tranches.map((p, i) => {
    const jumeau = (j) => !!p.debut && p.debut === j?.debut && p.fin === j?.fin;
    const longue = p.debut && p.fin && ecart(p.debut, p.fin) >= 3;
    const suite = longue && jumeau(tranches[i - 1]);
    let etendue = 1;
    if (longue && !suite) {
      while (jumeau(tranches[i + etendue])) etendue++;
    }
    const dehors = p.temperature == null ? "" : ` · ${dixieme(p.temperature)} °C dehors`;
    const periode = p.debut && p.fin !== p.debut ? `Moyenne du ${dateCourte(p.debut)} au ${dateCourte(p.fin)}` : titreTranche(p);
    return {
      cle: p.date, nom: nomTranche(p, dense, i, tranches.length), valeur: p.valeur,
      texte: p.valeur == null ? "" : court(p.valeur), temperature: p.temperature, etendue, suite,
      bulle: [periode, p.valeur == null ? `Sans relevé${dehors}` : `${format(p.valeur)} ${unite}${p.pas === "jour" ? " par jour" : ""}${dehors}`],
    };
  });
}

export default function GraphiquePeriode({ t, id, type, haute, className }) {
  const [periode, setPeriode] = useState({ type: "7jours" });
  const donnees = t.quotidien?.[type];
  const releves = useMemo(() => new Set(t.releves.filter((r) => r.compteur_id === type).map(jourDe)), [t.releves, type]);
  const quotidien = useMemo(() => new Map(donnees?.map((j) => [j.date, j])), [donnees]);
  const dates = useMemo(() => [...releves].sort(), [releves]);
  const contexte = {
    aujourd: t.aujourd, premier: dates[0], dernier: dates.at(-1),
  };
  const temperatures = type === "chauffage" ? t.temperaturesGraphique ?? {} : undefined;
  const { tranches, cumul, avant, pas } = seriesPeriode(periode, contexte, quotidien, releves, temperatures);
  const barres = formerSerie(tranches, type);
  const cellules = cumul.map(({ point, ...p }, i) => {
    const b = barres[i];
    const valeur = point?.total ?? null;
    return { ...b, valeur, texte: valeur == null ? "" : court(valeur), suite: false,
      bulle: point ? [dateListe(point.date), `${nombre(valeur)} ${UNITES[type]}${p.temperature == null ? "" : ` · ${dixieme(p.temperature)} °C dehors`}`] : null };
  });
  const cout = tranches.reduce((s, j) => s + j.cout, 0);
  // Titre : la moyenne par mois (ou par jour) des barres de la période.
  // Le mois (ou le jour) en cours n'est pas fini : il ne compte pas, sauf s'il est seul.
  const lues = tranches.filter((j) => j.valeur != null);
  const finies = lues.filter((j) => j.dernier < t.aujourd);
  const mesures = finies.length ? finies : lues;
  const moyenne = mesures.length ? mesures.reduce((s, j) => s + j.valeur, 0) / mesures.length : null;
  const titre = `${moyenne == null ? "" : `${court(moyenne)} `}${UNITES[type]} par ${pas}`;
  return (
    <Graphique id={id} titre={titre} titreCumul={`Cumul · ${UNITES[type]}`} ton={type} haute={haute} serre className={className}
      barres={barres} cumul={{ cellules, avant }} droite={<strong>{centimes(cout)}</strong>}
      commandes={<SelecteurPeriode periode={periode} contexte={contexte} onChange={setPeriode} />} />
  );
}
