import { useId, useRef } from "react";
import { degres } from "../format.js";

export const MIN = 16;
export const MAX = 25;
const X = 130;
const Y = 136;
const RAYON = 112;
const ARC = "M18 136A112 112 0 0 1 242 136";
const borner = (v) => Math.min(MAX, Math.max(MIN, v));
const angle = (v) => Math.PI * (1 - (borner(v) - MIN) / (MAX - MIN));
const point = (v, rayon) => ({
  x: X + rayon * Math.cos(angle(v)),
  y: Y - rayon * Math.sin(angle(v)),
});
const graduations = Array.from({ length: (MAX - MIN) * 2 + 1 }, (_, i) => MIN + i / 2);
const pas = { ArrowRight: .5, ArrowUp: .5, ArrowLeft: -.5, ArrowDown: -.5 };

export default function Cadran({ valeur, conseillee, bloque, glisse, onGlisse, onChange }) {
  const gradient = useId();
  const pointeur = useRef(null);

  function lire(e) {
    const svg = e.currentTarget.ownerSVGElement;
    const position = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const radians = Math.atan2(Math.max(0, Y - position.y), position.x - X);
    onChange(Math.round((MIN + (1 - radians / Math.PI) * (MAX - MIN)) * 2) / 2);
  }

  function debut(e) {
    if (bloque || pointeur.current !== null || e.button !== 0) return;
    pointeur.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    onGlisse(true);
    lire(e);
  }

  function fin(e) {
    if (pointeur.current !== e.pointerId) return;
    pointeur.current = null;
    onGlisse(false);
  }

  function clavier(e) {
    const cible = e.key === "Home" ? MIN : e.key === "End" ? MAX : borner(valeur) + pas[e.key];
    if (bloque || !Number.isFinite(cible)) return;
    e.preventDefault();
    onChange(borner(cible));
  }

  const repere = conseillee == null ? null : point(conseillee, RAYON);
  return (
    <div className="cadran">
      <svg viewBox="-8 0 276 162" role="slider" tabIndex={0} aria-label="Température de consigne"
        aria-valuemin={MIN} aria-valuemax={MAX} aria-valuenow={borner(valeur)} aria-valuetext={degres(valeur)}
        aria-disabled={bloque || undefined} onKeyDown={clavier}>
        <defs><linearGradient id={gradient}><stop offset="0" stopColor="#1583AD" /><stop offset=".4" stopColor="#FFB13B" /><stop offset=".75" stopColor="#E8501F" /><stop offset="1" stopColor="#B23A10" /></linearGradient></defs>
        <path d={ARC} fill="none" stroke={`url(#${gradient})`} strokeWidth="16" strokeLinecap="round" />
        {graduations.map((v) => {
          const a = point(v, 92);
          const b = point(v, v % 1 ? 88 : 84);
          return <line key={v} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#8A5A00" strokeOpacity=".45" strokeWidth="1.5" strokeLinecap="round" />;
        })}
        {repere && <circle cx={repere.x} cy={repere.y} r="5" fill="#FBFEFE" stroke="#0E2C34" strokeWidth="1.5" />}
        <g className="cadran__prise" onPointerDown={debut} onPointerMove={(e) => { if (pointeur.current === e.pointerId) lire(e); }}
          onPointerUp={fin} onPointerCancel={fin} onLostPointerCapture={fin}>
          <path d={ARC} fill="none" stroke="transparent" strokeWidth="48" strokeLinecap="round" />
          <g className={`cadran__bouton${glisse ? " glisse" : ""}`} style={{ rotate: `${(borner(valeur) - MIN) * 180 / (MAX - MIN)}deg` }}>
            <circle cx={X - RAYON} cy={Y} r="24" fill="transparent" />
            <circle cx={X - RAYON} cy={Y} r="13" fill="#0E2C34" stroke="#FBFEFE" strokeWidth="4" />
          </g>
        </g>
      </svg>
      <p aria-hidden="true"><strong>{degres(valeur)}</strong></p>
    </div>
  );
}
