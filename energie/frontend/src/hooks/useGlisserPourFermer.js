import { useEffect } from "react";

// Sur téléphone, tirer la feuille vers le bas la ferme ; un petit coup rapide suffit. Repris de Chow, en plus court.
export function useGlisserPourFermer(feuille, fermer) {
  useEffect(() => {
    const el = feuille.current;
    let depart = null;
    let dy = 0;
    const debut = (e) => {
      depart = e.touches.length === 1 && window.matchMedia("(max-width: 860px)").matches && el.scrollTop <= 0 && !e.target.closest("input")
        ? { y: e.touches[0].clientY, x: e.touches[0].clientX, t: Date.now() } : null;
      dy = 0;
    };
    const bouge = (e) => {
      if (!depart) return;
      const d = e.touches[0].clientY - depart.y;
      if (!dy && (d < 6 || Math.abs(e.touches[0].clientX - depart.x) > d)) {
        if (Math.abs(d) >= 6) depart = null;
        return;
      }
      dy = Math.max(0, d);
      e.preventDefault();
      el.style.transition = "none";
      el.style.translate = `0 ${dy}px`;
    };
    const fin = () => {
      if (!depart) return;
      const rapide = dy > 40 && dy / Math.max(1, Date.now() - depart.t) > 0.6;
      el.style.transition = "";
      depart = null;
      if (dy > 90 || rapide) fermer();
      requestAnimationFrame(() => { el.style.translate = ""; });
    };
    el.addEventListener("touchstart", debut, { passive: true });
    el.addEventListener("touchmove", bouge, { passive: false });
    el.addEventListener("touchend", fin);
    el.addEventListener("touchcancel", fin);
    return () => {
      el.removeEventListener("touchstart", debut);
      el.removeEventListener("touchmove", bouge);
      el.removeEventListener("touchend", fin);
      el.removeEventListener("touchcancel", fin);
    };
  }, [feuille, fermer]);
}
