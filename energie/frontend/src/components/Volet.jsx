import { useCallback, useEffect, useRef } from "react";
import { useGlisserPourFermer } from "../hooks/useGlisserPourFermer.js";
import Icone from "./Icone.jsx";

const MARGE = 12;

// Fenêtre ancrée à son bouton, toujours entière à l'écran ; feuille du bas sur téléphone.
// Dessinée au-dessus de tout par le navigateur : ni carte ni barre ne peut la couper.
export default function Volet({ nom, classe = "", bouton, proprietes, largeur, children, entete = true, onOuverture }) {
  const volet = useRef(null);
  const declencheur = useRef(null);
  const fermer = useCallback(() => volet.current?.hidePopover(), []);
  useGlisserPourFermer(volet, fermer);

  const positionner = useCallback(() => {
    const panneau = volet.current;
    if (!panneau?.matches(":popover-open")) return;
    const b = declencheur.current.getBoundingClientRect();
    const l = Math.min(Math.max(largeur, 0), document.documentElement.clientWidth - 2 * MARGE);
    const h = panneau.offsetHeight;
    const dessous = b.bottom + 6 + h <= window.innerHeight - MARGE;
    const haut = dessous ? b.bottom + 6 : Math.max(MARGE, b.top - 6 - h);
    const x = b.left + b.width / 2 < window.innerWidth / 2 ? b.left : b.right - l;
    panneau.style.setProperty("--x", `${Math.min(Math.max(MARGE, x), document.documentElement.clientWidth - l - MARGE)}px`);
    panneau.style.setProperty("--y", `${Math.min(haut, Math.max(MARGE, window.innerHeight - h - MARGE))}px`);
    panneau.style.setProperty("--l", `${l}px`);
    panneau.style.transformOrigin = dessous ? "top" : "bottom";
  }, [largeur]);

  useEffect(() => {
    const observateur = new ResizeObserver(positionner);
    observateur.observe(volet.current);
    return () => observateur.disconnect();
  }, [positionner]);

  function placer(e) {
    if (e.target !== volet.current || e.newState !== "open") return;
    onOuverture?.();
    requestAnimationFrame(positionner);
  }

  return (
    <>
      <button {...proprietes} ref={declencheur} type="button" onClick={(e) => { e.preventDefault(); volet.current.togglePopover(); }}>{bouton}</button>
      <div ref={volet} popover="auto" className={`volet ${classe}`} role="dialog" aria-label={nom} onBeforeToggle={placer}>
        {entete && <header className="volet__entete"><b>{nom}</b><button type="button" className="bouton-icone" aria-label="Fermer" onClick={fermer}><Icone nom="fermer" taille={17} trait={2} /></button></header>}
        {typeof children === "function" ? children(fermer) : children}
      </div>
    </>
  );
}

// Petit « i » : lignes = [couleur ou icône, libellé, valeur].
export const Info = ({ titre, lignes, note }) => (
  <Volet nom={titre} classe="info" largeur={270} proprietes={{ className: "info__bouton", "aria-label": `Détail : ${titre}` }} bouton={<Icone nom="info" taille={16} />}>
    <ul>{lignes.map(([marque, libelle, valeur]) => <li key={libelle}>{marque?.startsWith("--") ? <i style={{ background: `var(${marque})` }} /> : marque && <Icone nom={marque} taille={16} />}<span>{libelle}</span><b>{valeur}</b></li>)}</ul>
    {note && <p>{note}</p>}
  </Volet>
);
