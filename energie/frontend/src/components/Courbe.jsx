import { useEffect, useRef, useState } from "react";
import { couleurTemperature, PastilleTemperature } from "./Blocs.jsx";

function Segments({ points, precedent }) {
  const traces = [];
  let dernier = null;
  let trace = null;
  for (const point of points) {
    if (point && dernier) {
      if (!trace || trace.prevu !== point.prevu) {
        trace = { prevu: point.prevu, points: [dernier] };
        traces.push(trace);
      }
      trace.points.push(point);
    } else {
      trace = null;
    }
    dernier = point;
  }
  return traces.map((t, i) => <polyline key={i} points={t.points.map(({ x, y }) => `${x},${y}`).join(" ")}
    className={precedent ? "courbe__avant" : t.prevu ? "courbe__prevue" : undefined} vectorEffect="non-scaling-stroke" />);
}

export default function Courbe({ cellules, avant = [], ton, temperature, cumul, mensuel, dense }) {
  const [ouverte, setOuverte] = useState(null);
  const zone = useRef(null);
  useEffect(() => {
    const fermer = (e) => {
      if (e.key === "Escape" || (e.type === "pointerdown" && !zone.current?.contains(e.target))) setOuverte(null);
    };
    document.addEventListener("pointerdown", fermer);
    document.addEventListener("keydown", fermer);
    return () => {
      document.removeEventListener("pointerdown", fermer);
      document.removeEventListener("keydown", fermer);
    };
  }, []);

  const positions = new Map(cellules.map(({ cle }, i) => [cle, (i + 0.5) * 100 / cellules.length]));
  const donnees = cellules.filter((p) => p.valeur != null);
  const avantVisible = avant.filter((p) => positions.has(p.cle));
  const maximum = Math.max(...donnees.map((p) => p.valeur), ...avantVisible.map((p) => p.valeur), 0.001);
  const y = (v) => 100 - Math.max(0, v) * 86 / maximum;
  const placer = (p) => p.valeur == null ? null : { ...p, x: positions.get(p.cle), y: y(p.valeur) };
  const points = (mensuel ? donnees : cellules).map(placer);
  const comparaison = avantVisible.map(placer);
  const sommet = donnees.filter((p) => !p.prevu).reduce((a, b) => a && a.valeur >= b.valeur ? a : b, null);
  const fin = donnees.at(-1);
  const rapproches = sommet && fin !== sommet && Math.abs(positions.get(fin.cle) - positions.get(sommet.cle)) < 14
    && Math.abs(y(fin.valeur) - y(sommet.valeur)) < 14;
  const depart = { x: 0, y: 100, prevu: false };

  return (
    <div className={`courbe barres--${ton}${dense ? " courbe--fine" : ""}`} ref={zone}>
      <svg className="courbe__trace" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" x2="100" y1="100" y2="100" className="courbe__axe" vectorEffect="non-scaling-stroke" />
        <Segments points={comparaison.length > 1 ? [depart, ...comparaison] : comparaison} precedent />
        <Segments points={cumul && points.length > 1 ? [depart, ...points] : points} />
      </svg>
      {cellules.map((p, i) => {
        const bord = i < cellules.length / 3 ? "gauche" : i >= cellules.length * 2 / 3 ? "droite" : undefined;
        const contenu = <>
          <span className="courbe__zone">
            {p.valeur != null && <>
              {(!p.suite || cumul) && <i className="courbe__point" style={!cumul && p.temperature != null ? { color: couleurTemperature(p.temperature) } : undefined} />}
              {(p === sommet || p === fin) && <span className="courbe__valeur" data-decale={rapproches && p === fin || undefined}>{p.texte}</span>}
            </>}
          </span>
          {temperature && <PastilleTemperature temperature={p.temperature} prevu={p.prevu} fine={dense} />}
          <span className="barre__nom">{p.nom}</span>
        </>;
        return p.bulle ? (
          <button key={p.cle} type="button" className="barre courbe__cellule" data-bord={bord} data-prevue={p.prevu || undefined}
            data-ouverte={ouverte === p.cle || undefined} style={{ "--point-y": `${y(p.valeur)}%` }}
            aria-label={p.bulle.join(", ")} onClick={() => setOuverte(ouverte === p.cle ? null : p.cle)}>
            {contenu}<span className="bulle" aria-hidden="true"><b>{p.bulle[0]}</b>{p.bulle[1]}</span>
          </button>
        ) : <div key={p.cle} className="barre courbe__cellule">{contenu}</div>;
      })}
    </div>
  );
}
