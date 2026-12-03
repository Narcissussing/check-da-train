import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { appeler } from "../api.js";
import Icone from "../components/Icone.jsx";

// Jamais une adresse d'un autre site.
const retourSur = (v) => (v && /^\/energie(\/|$)/.test(v) ? v : "/energie");

export default function Login({ onConnecte }) {
  const aller = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);

  async function envoyer(e) {
    e.preventDefault();
    if (envoi) return;
    setEnvoi(true);
    setErreur(null);
    try {
      await appeler("/api/login", "POST", { email, password });
      await onConnecte();
      aller(retourSur(params.get("retour")), { replace: true });
    } catch (err) {
      setErreur(err.message);
      setEnvoi(false);
    }
  }

  return (
    <main className="login">
      <form className={`carte arrive${erreur ? " login--erreur" : ""}`} onSubmit={envoyer}>
        <h1 className="marque"><span><Icone nom="jauge" /></span>Énergie</h1>
        <label className="login__champ"><Icone nom="personne" /><input type="email" name="email" autoComplete="username" required autoFocus placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="login__champ">
          <Icone nom="cadenas" /><input type={visible ? "text" : "password"} name="password" autoComplete="current-password" required placeholder="Mot de passe" aria-label="Mot de passe" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="button" aria-label={visible ? "Cacher le mot de passe" : "Voir le mot de passe"} aria-pressed={visible} onClick={() => setVisible(!visible)}><Icone nom={visible ? "oeilBarre" : "oeil"} /></button>
        </label>
        <p className="login__message" role="alert">{erreur}</p>
        <button type="submit" className="bouton bouton--large" disabled={envoi}>Se connecter</button>
      </form>
    </main>
  );
}
