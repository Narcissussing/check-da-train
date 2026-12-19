import { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import Icon from '../../components/Icon/Icon'
import MentionEstimee from '../../components/MentionEstimee'
import useDisclosure from '../../hooks/useDisclosure'
import useSleepMode from '../../context/SleepModeContext'
import useSommeilFade from '../../hooks/useSommeilFade'

// Repli gardé sur l'appareil, comme le choix de bus du popup.
const CLE_REPLI = 'cdt-sortie-repliee'

function lireRepli() {
  try {
    return localStorage.getItem(CLE_REPLI) === '1'
  } catch {
    return false
  }
}

const LIBELLES_STATUT = {
  indisponible: 'Indisponible',
  attente: 'En attente',
  bientot: 'Reprise bientôt',
  termine: 'Fin de service',
}

function Pastille({ bus }) {
  return (
    <span className="bus-ligne bus-ligne-petite sortie-pastille" style={{ '--ligne-fond': bus.couleur, '--ligne-texte': bus.couleurTexte }}>
      {bus.ligne}
    </span>
  )
}

Pastille.propTypes = { bus: PropTypes.object.isRequired }

// Une colonne par ligne principale ; la clé fait remonter l'heure suivante quand un bus part.
function ColonneBus({ bus }) {
  return (
    <div className={`sortie-colonne sortie-ligne-${bus.ligne}`}>
      <div className="sortie-colonne-tete">
        <Pastille bus={bus} />
        <span className="sortie-destination">{bus.destination}</span>
      </div>
      {bus.vide ? (
        <p className="sortie-vide">Fin de service</p>
      ) : (
        <div className="sortie-colonne-corps" key={bus.id}>
          <p className="sortie-heure">
            {bus.heureFormatee}
            <MentionEstimee visible={bus.estime} />
          </p>
          <p className="sortie-pied">
            <span>{bus.compteAReboursFormate}</span>
            {bus.ponctualiteLibelle && (
              <span className={`train-ponct-inline ${bus.ponctualiteClasse}`}>{bus.ponctualiteLibelle}</span>
            )}
          </p>
        </div>
      )}
    </div>
  )
}

ColonneBus.propTypes = { bus: PropTypes.object.isRequired }

export default function SortieCard({ busSortie, statut }) {
  const detail = useDisclosure()
  const estHorsLigne = useSleepMode()
  const classeFade = useSommeilFade(estHorsLigne)
  const { principaux = [], liste = [] } = busSortie ?? {}
  const afficher = liste.length > 0 && !estHorsLigne
  const [repliee, setRepliee] = useState(lireRepli)

  useEffect(() => {
    try {
      localStorage.setItem(CLE_REPLI, repliee ? '1' : '0')
    } catch {
      // Stockage indisponible (navigation privée) : le choix vaut pour la session.
    }
  }, [repliee])

  return (
    <article className={['carte', 'carte-train', 'carte-sortie', 'carte-sortie-mobile', repliee && 'repliee', classeFade].filter(Boolean).join(' ')}>
      <button
        className="carte-train-entete sortie-entete"
        type="button"
        aria-expanded={!repliee}
        aria-label={repliee ? 'Afficher les bus de sortie' : 'Masquer les bus de sortie'}
        onClick={() => setRepliee((r) => !r)}
      >
        <span className="eyebrow">Sortie</span>
        <Icon name="chevron" size={16} className="sortie-entete-chevron" />
      </button>

      <div className="sortie-repli">
      <div className="sortie-repli-interieur">
      {afficher ? (
        <>
          <div className="sortie-colonnes">
            {principaux.map((bus) => <ColonneBus key={bus.ligne} bus={bus} />)}
          </div>

          <button
            className={`carte-train-toggle${detail.open ? ' ouvert' : ''}`}
            type="button"
            aria-expanded={detail.open}
            onClick={detail.toggle}
          >
            Voir plus <Icon name="chevron" size={15} className="fleche-toggle" />
          </button>
          <div
            className={`disclosure carte-train-details${detail.open ? ' ouvert' : ''}`}
            onClick={detail.open ? detail.resetTimer : undefined}
          >
            {liste.map((bus) => (
              <div className="train-detail-ligne sortie-ligne" key={bus.id}>
                <span className={`train-detail-heure ${bus.ponctualiteClasse ?? ''}`}>{bus.heureFormatee}<MentionEstimee visible={bus.estime} /></span>
                <Pastille bus={bus} />
                <span className="train-detail-dest">{bus.destination}</span>
                {bus.ponctualiteLibelle && (
                  <span className={`train-detail-ponct ${bus.ponctualiteClasse}`}>{bus.ponctualiteLibelle}</span>
                )}
              </div>
            ))}
          </div>
        </>
      ) : (
        <span className={`statut-service ${statut}`}>{LIBELLES_STATUT[statut] ?? LIBELLES_STATUT.termine}</span>
      )}
      </div>
      </div>
    </article>
  )
}

SortieCard.propTypes = {
  busSortie: PropTypes.shape({ principaux: PropTypes.array, liste: PropTypes.array }),
  statut: PropTypes.string.isRequired,
}
