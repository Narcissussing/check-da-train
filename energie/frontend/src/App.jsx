import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { appeler } from "./api.js";
import Formulaire from "./components/Formulaire.jsx";
import Suggestion from "./components/Suggestion.jsx";
import Icone from "./components/Icone.jsx";
import { ICONE_COMPTEUR, NOMS, totalReleve } from "./format.js";
import Volet from "./components/Volet.jsx";
import { useGlisserPourFermer } from "./hooks/useGlisserPourFermer.js";
import { mouvementReduit } from "./hooks/useCompte.js";
import Accueil from "./pages/Accueil.jsx";
import Chauffage from "./pages/Chauffage.jsx";
import Eau from "./pages/Eau.jsx";
import Releves from "./pages/Releves.jsx";

const PAGES = [["/energie", "Accueil", "maison"], ["/energie/chauffage", "Chauffage", "flamme"], ["/energie/eau", "Eau", "goutte"], ["/energie/releves", "Relevés", "liste"]];

function Lien({ vers, nom, icone }) {
  const ici = useLocation().pathname.replace(/\/$/, "") === vers;
  const aller = useNavigate();
  function suivre(e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    if (ici) return;
    const changer = () => { aller(vers); window.scrollTo(0, 0); };
    if (document.startViewTransition && !mouvementReduit()) document.startViewTransition(() => flushSync(changer));
    else changer();
  }
  return <a href={vers} className="lien" aria-current={ici ? "page" : undefined} onClick={suivre}><span><Icone nom={icone} taille={18} /></span>{nom}</a>;
}

function Fenetre({ t, demande, onEnregistre, onFermee, onTableau, onAlerte, onRelever, onActualiser }) {
  const ref = useRef(null);
  const fermer = useCallback(() => ref.current?.close(), []);
  const courante = t.suggestions?.find(s => s.id === demande?.suggestion?.id);
  useGlisserPourFermer(ref, fermer);
  useEffect(() => {
    if (!demande || ref.current.open) return;
    ref.current.showModal();
    // Au doigt, la fenêtre s'ouvre entière, sans clavier ni bouton allumé.
    const champ = window.matchMedia("(pointer: fine)").matches && ref.current.querySelector("input[inputmode]");
    (champ || ref.current).focus();
  }, [demande]);
  useEffect(() => { if (demande?.suggestion && !courante) fermer(); }, [demande, courante, fermer]);
  // Le contenu reste affiché pendant l'animation de sortie, sauf si la fenêtre a été rouverte.
  const fin = () => setTimeout(() => { if (!ref.current?.open) onFermee(); }, 260);
  return (
    <dialog ref={ref} tabIndex={-1} className="fenetre" aria-labelledby="titre-relever" onClose={fin} onClick={(e) => e.target === ref.current && fermer()}>
      {demande?.suggestion ? <Suggestion key={demande.cle} s={courante ?? demande.suggestion} onFermer={fermer}
        onTableau={onTableau} onAlerte={onAlerte} onRelever={onRelever} onActualiser={onActualiser} />
        : demande && <Formulaire key={demande.cle} t={t} modifier={demande.releve} compteurs={demande.compteurs} onFermer={fermer}
          onSupprimer={demande.supprimer && (() => { fermer(); demande.supprimer(demande.releve); })} onEnregistre={(r, m) => { fermer(); onEnregistre(r, m); }} />}
    </dialog>
  );
}

function Toast({ toast, onAnnuler, onFini }) {
  const [sort, setSort] = useState(false);
  useEffect(() => {
    setSort(false);
    const a = setTimeout(() => setSort(true), 7000);
    const b = setTimeout(onFini, 7250);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [toast.cle]);
  return (
    <div className={`toast${sort ? " toast--sort" : ""}`} role="status">
      {toast.releves?.length ? toast.releves.map((r) => {
        const total = totalReleve(r.compteur_id, r.consommation);
        return (
          <span key={r.compteur_id} className="toast__releve">
            <span className="texte-accessible">{NOMS[r.compteur_id]}, {total} depuis le relevé précédent.</span>
            <Icone nom={ICONE_COMPTEUR[r.compteur_id]} taille={16} /><span aria-hidden="true">{total}</span>
          </span>
        );
      }) : <>{toast.jeton && <Icone nom="coche" taille={18} trait={2.4} />}{toast.texte}</>}
      {toast.jeton && <button type="button" disabled={sort} onClick={() => { setSort(true); onAnnuler(toast.jeton); }}>Annuler</button>}
    </div>
  );
}

export default function App() {
  const [t, setT] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [demande, setDemande] = useState(null);
  const [toast, setToast] = useState(null);
  const proposee = useRef(false);
  const generation = useRef(0);
  const { pathname } = useLocation();
  const chemin = pathname.replace(/\/$/, "");
  function sortir() {
    const retour = window.location.pathname + window.location.search;
    window.location.replace(`/login?retour=${encodeURIComponent(retour)}`);
  }
  async function deconnecter() {
    try {
      const { connexion } = await appeler("/api/logout", "POST", {});
      window.location.replace(connexion);
    } catch (err) {
      dire(err.message);
    }
  }

  const recevoir = useCallback(tableau => {
    generation.current++;
    setT({ ...tableau, recu: Date.now() });
    setErreur(null);
  }, []);
  const charger = useCallback(async () => {
    const version = ++generation.current;
    try {
      const tableau = await appeler("tableau");
      if (version === generation.current) recevoir(tableau);
    } catch (err) {
      if (version !== generation.current) return;
      if (err.statut === 401) sortir();
      else setErreur(err.message);
    }
  }, [recevoir]);
  useEffect(() => {
    let flux;
    const synchroniser = () => {
      if (document.visibilityState !== "visible") {
        flux?.close();
        flux = null;
        return;
      }
      if (flux) return;
      charger();
      if (!window.EventSource) return;
      flux = new EventSource("/energie/api/changements");
      flux.addEventListener("changement", charger);
      let ouvert = false;
      flux.onopen = () => { if (ouvert) charger(); ouvert = true; };
    };
    synchroniser();
    document.addEventListener("visibilitychange", synchroniser);
    return () => { flux?.close(); document.removeEventListener("visibilitychange", synchroniser); };
  }, [charger]);
  const prochaineFenetre = t?.prochaineFenetre;
  useEffect(() => {
    if (!prochaineFenetre) return;
    const minuteur = setTimeout(() => { if (document.visibilityState === "visible") charger(); }, Math.max(1000, prochaineFenetre - Date.now() + 750));
    return () => clearTimeout(minuteur);
  }, [prochaineFenetre, charger]);
  const suggestion = t?.suggestions?.[0];
  useEffect(() => {
    if (!suggestion || proposee.current || demande) return;
    proposee.current = true;
    setDemande({ suggestion, cle: suggestion.id });
  }, [suggestion, demande]);
  useEffect(() => {
    const nom = PAGES.find(([c]) => c === chemin)?.[1];
    document.title = nom && nom !== "Accueil" ? `${nom} · Énergie` : "Énergie";
  }, [chemin]);

  const dire = (texte) => setToast({ texte, cle: Math.random() });
  const enregistre = (reponse, texte) => {
    recevoir(reponse.tableau);
    setToast({ texte, jeton: reponse.jeton, cle: Math.random(),
      releves: reponse.enregistres?.filter((r) => r.consommation != null) });
  };
  async function annuler(jeton) {
    try {
      recevoir((await appeler(`annulations/${jeton}`, "POST")).tableau);
      dire("Annulé");
    } catch (err) {
      dire(err.message);
    }
  }
  const ouvrir = (releve, supprimer) => setDemande({ releve, supprimer, cle: Math.random() });
  const props = { t, ouvrir, enregistre, dire };

  return (
    <>
      <header className="entete">
        <div className="entete__contenu">
          <Volet nom="Family Hub" classe="menu" largeur={200} proprietes={{ className: "marque", "aria-label": "Énergie, menu" }} bouton={<><span><Icone nom="jauge" /></span>Énergie</>}>
            <a className="menu__option" href="/">Trains<Icone nom="train" /></a>
            <button type="button" className="menu__option" onClick={deconnecter}>Se déconnecter<Icone nom="sortie" /></button>
          </Volet>
          <nav aria-label="Pages">{PAGES.map(([c, n, i]) => <Lien key={c} vers={c} nom={n} icone={i} />)}</nav>
          <button type="button" className="bouton" disabled={!t} onClick={() => ouvrir()}><Icone nom="plus" taille={18} trait={2.2} />Relever</button>
        </div>
      </header>
      <main>
        {!!t?.suggestions?.length && <div className="suggestions-liens">
          {t.suggestions.map(s => <button key={s.id} type="button" className="bouton suggestion-lien arrive" onClick={() => setDemande({ suggestion: s, cle: s.id })}>
            <Icone nom={s.type === "releves" ? "liste" : "thermo"} taille={18} />
            {s.type === "releves" ? "Relevé du mois" : s.acceptee ? "À confirmer" : "Chauffage"}
          </button>)}
        </div>}
        {t ? (
          <Routes>
            <Route path="/energie" element={<Accueil {...props} />} />
            <Route path="/energie/chauffage" element={<Chauffage {...props} />} />
            <Route path="/energie/eau" element={<Eau {...props} />} />
            <Route path="/energie/releves" element={<Releves {...props} />} />
            <Route path="*" element={<Navigate to="/energie" replace />} />
          </Routes>
        ) : erreur ? (
          <div className="etat"><p>{erreur}</p><button type="button" className="bouton" onClick={charger}>Réessayer</button></div>
        ) : <div className="attente" aria-label="Chargement"><i /><i /><i /><i /></div>}
      </main>
      <footer className="pied"><div><b>Énergie</b><span>Fait maison</span>{t?.base === "dev" && <span className="pied__base">base de test</span>}</div></footer>
      <nav className="onglets" aria-label="Pages">
        {PAGES.slice(0, 2).map(([c, n, i]) => <Lien key={c} vers={c} nom={n} icone={i} />)}
        <button type="button" className="onglets__plus" aria-label="Relever" disabled={!t} onClick={() => ouvrir()}><Icone nom="plus" taille={26} trait={2.2} /></button>
        {PAGES.slice(2).map(([c, n, i]) => <Lien key={c} vers={c} nom={n} icone={i} />)}
      </nav>
      {t && <Fenetre t={t} demande={demande} onEnregistre={enregistre} onFermee={() => setDemande(null)} onTableau={recevoir}
        onAlerte={dire} onRelever={compteurs => setDemande({ compteurs, cle: Math.random() })} onActualiser={charger} />}
      {toast && <Toast toast={toast} onAnnuler={annuler} onFini={() => setToast(null)} />}
    </>
  );
}
