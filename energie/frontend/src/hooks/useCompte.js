import { useEffect, useRef, useState } from "react";

export const mouvementReduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const sortie = (p) => 1 - (1 - p) ** 3;

// Nombre qui défile de l'ancienne valeur à la nouvelle.
export function useCompte(cible, duree = 900, depart = 0) {
  const [valeur, setValeur] = useState(mouvementReduit() ? cible : depart);
  const affichee = useRef(valeur);
  useEffect(() => {
    if (mouvementReduit()) {
      affichee.current = cible;
      setValeur(cible);
      return;
    }
    const de = affichee.current;
    let image;
    let t0;
    const pas = (t) => {
      t0 ??= t;
      const p = Math.min(1, (t - t0) / duree);
      affichee.current = de + (cible - de) * sortie(p);
      setValeur(p === 1 ? cible : affichee.current);
      if (p < 1) image = requestAnimationFrame(pas);
    };
    image = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(image);
  }, [cible, duree]);
  return valeur;
}
