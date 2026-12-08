import { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import Icon from '../../components/Icon/Icon'
import { couleurTemperature } from '../../utils/icons'
import RouleauDegres from './RouleauDegres'

const DUREE_SORTIE_MS = 500
const DUREE_MERCI_MS = 1800
const DUREE_VOILE_MS = 30000

const EST_IPAD = typeof navigator !== 'undefined' && /iPad/.test(navigator.userAgent)
const NOMS = { chauffage: 'Chauffage', eau: 'Eau' }

const REPORTS = [[30, '30 min'], [60, '1 h'], [180, '3 h'], [360, '6 h']]

const degres = (n) => `${n.toFixed(1).replace('.', ',')}°`

// Même popup qu'Énergie. Sur l'iPad le fond s'éclaircit seul pour laisser voir les trains, ailleurs il reste jusqu'à la réponse.
export default function SuggestionChauffage({ suggestion: recue, endormi, onReponse }) {
  // En démonstration, les réponses restent sur l'écran : rien n'est enregistré.
  const [demoAcceptee, setDemoAcceptee] = useState(false)
  const demo = recue?.id.startsWith('demo-')
  const suggestion = demo && demoAcceptee ? { ...recue, acceptee: true } : recue
  // Fermer la carte la range jusqu'au lendemain ou jusqu'à la prochaine étape.
  const cle = suggestion ? `${suggestion.id}|${suggestion.acceptee}|${new Date().toDateString()}` : null
  const cible = suggestion?.cible
  const [fermee, setFermee] = useState(null)
  const [affichee, setAffichee] = useState(null)
  const [consigne, setConsigne] = useState(null)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState(null)
  const [enregistree, setEnregistree] = useState(false)
  const [voile, setVoile] = useState(false)
  const ouverte = !endormi && (enregistree || (cle !== null && fermee !== cle))

  useEffect(() => {
    if (ouverte && suggestion && !enregistree) setAffichee(suggestion)
  }, [ouverte, suggestion, enregistree])

  useEffect(() => {
    if (cle === null) return
    setConsigne(cible)
    setErreur(null)
  }, [cle, cible])

  useEffect(() => {
    if (!ouverte || cle === null) return undefined
    setVoile(true)
    if (!EST_IPAD) return undefined
    const minuterie = setTimeout(() => setVoile(false), DUREE_VOILE_MS)
    return () => clearTimeout(minuterie)
  }, [ouverte, cle])

  // Sur téléphone, la page derrière ne défile pas tant que la feuille est ouverte.
  useEffect(() => {
    if (!ouverte || EST_IPAD) return undefined
    document.documentElement.classList.add('suggestion-ouverte')
    return () => document.documentElement.classList.remove('suggestion-ouverte')
  }, [ouverte])

  // Le contenu reste affiché pendant l'animation de sortie.
  useEffect(() => {
    if (ouverte) return undefined
    const minuterie = setTimeout(() => setAffichee(null), DUREE_SORTIE_MS)
    return () => clearTimeout(minuterie)
  }, [ouverte])

  useEffect(() => {
    if (!enregistree) return undefined
    const minuterie = setTimeout(() => setEnregistree(false), DUREE_MERCI_MS)
    return () => clearTimeout(minuterie)
  }, [enregistree])

  async function repondre(action, minutes) {
    if (envoi || !ouverte) return
    if (demo) {
      if (action === 'accepter') setDemoAcceptee(true)
      else if (action === 'confirmer') setEnregistree(true)
      if (action !== 'accepter') setFermee(cle)
      return
    }
    setEnvoi(true)
    setErreur(null)
    try {
      const reponse = await fetch('/energie/api/suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: affichee.id, action, consigne, minutes }),
      })
      if (reponse.status === 401) {
        window.location.replace('/login?retour=%2F')
        return
      }
      const { tableau } = await reponse.json()
      // 409 : déjà traitée sur un autre appareil, la carte suit simplement le nouvel état.
      if (!tableau) throw new Error(`HTTP ${reponse.status}`)
      if (reponse.ok && action === 'confirmer') setEnregistree(true)
      onReponse(tableau.suggestions)
    } catch (error) {
      console.warn('Réponse à la suggestion impossible :', error.message)
      setErreur('Pas enregistré, réessayer')
    } finally {
      setEnvoi(false)
    }
  }

  const fond = (
    <div
      className={`suggestion-voile${ouverte && voile ? ' suggestion-voile--visible' : ''}`}
      aria-hidden="true"
      onClick={() => (EST_IPAD ? setVoile(false) : setFermee(cle))}
    />
  )
  if (!affichee) return fond

  const { acceptee, sens, avant, exterieur } = affichee
  const releves = affichee.type === 'releves'
  const etape = enregistree ? 'enregistree' : releves ? 'releves' : acceptee ? 'reglage' : 'proposition'

  const titre = {
    proposition: sens === 'baisser' ? 'Baisser le chauffage' : 'Remonter le chauffage',
    reglage: 'Réglage effectué ?',
    enregistree: 'Enregistré',
    releves: 'Relevé du mois',
  }[etape]

  return (
    <>
      {fond}
      <aside className={`suggestion-chauffage${ouverte ? '' : ' suggestion-chauffage--sort'}`} aria-label="Chauffage" aria-live="polite">
        <div className="suggestion-chauffage-contenu" key={etape}>
          <span className="eyebrow">
            <Icon name={enregistree ? 'coche' : releves ? 'liste' : 'thermometre'} size={16} />
            {titre}
          </span>
          {releves ? (
            <p className="suggestion-chauffage-compteurs">{affichee.compteurs.map((id) => NOMS[id] ?? id).join(' et ')}</p>
          ) : (
          <div className="suggestion-chauffage-mesures">
            {Number.isFinite(exterieur) && (
              <div className="suggestion-chauffage-mesure">
                <span>Dehors</span>
                <RouleauDegres valeur={exterieur} depart={0} style={{ color: couleurTemperature(exterieur) }} />
              </div>
            )}
            <div className="suggestion-chauffage-mesure suggestion-chauffage-maison">
              <span>{etape === 'proposition' ? `Maison, au lieu de ${degres(avant)}` : 'Maison'}</span>
              <div>
                {etape === 'reglage' && (
                  <button type="button" className="rond" aria-label="Baisser de 0,5 degré" disabled={envoi} onClick={() => setConsigne((c) => Math.max(5, c - 0.5))}>−</button>
                )}
                <RouleauDegres valeur={etape === 'proposition' ? affichee.cible : consigne} depart={avant} />
                {etape === 'reglage' && (
                  <button type="button" className="rond" aria-label="Monter de 0,5 degré" disabled={envoi} onClick={() => setConsigne((c) => Math.min(30, c + 0.5))}>+</button>
                )}
              </div>
            </div>
          </div>
          )}
          <p className="suggestion-chauffage-erreur" role="alert">{erreur}</p>
          {/* Invisibles une fois enregistré, pour que la carte garde sa hauteur. */}
          <div className="suggestion-chauffage-actions" style={enregistree ? { visibility: 'hidden' } : undefined}>
            <button type="button" disabled={envoi} onClick={() => repondre('refuser')}>{releves ? 'Passer ce mois' : 'Refuser'}</button>
            {releves ? (
              <button type="button" className="principal" onClick={() => window.location.assign('/energie')}>Relever</button>
            ) : (
              <button type="button" className="principal" disabled={envoi} onClick={() => repondre(acceptee ? 'confirmer' : 'accepter')}>
                {acceptee ? 'Enregistrer' : 'Accepter'}
              </button>
            )}
          </div>
          {/* Reporter cache la carte sur l'iPad et le téléphone jusqu'à l'heure choisie. */}
          <div className="suggestion-chauffage-reports" style={enregistree ? { visibility: 'hidden' } : undefined}>
            <Icon name="minuteur" size={16} />
            {REPORTS.map(([minutes, libelle]) => (
              <button key={minutes} type="button" disabled={envoi} onClick={() => repondre('reporter', minutes)}>{libelle}</button>
            ))}
          </div>
        </div>
        {!enregistree && (
          <button type="button" className="fermer" aria-label="Fermer" onClick={() => setFermee(cle)}>
            <Icon name="fermer" size={16} />
          </button>
        )}
      </aside>
    </>
  )
}

SuggestionChauffage.propTypes = {
  suggestion: PropTypes.shape({
    id: PropTypes.string.isRequired,
    type: PropTypes.string,
    compteurs: PropTypes.arrayOf(PropTypes.string),
    acceptee: PropTypes.bool,
    sens: PropTypes.string,
    avant: PropTypes.number,
    cible: PropTypes.number,
    exterieur: PropTypes.number,
  }),
  endormi: PropTypes.bool,
  onReponse: PropTypes.func.isRequired,
}
