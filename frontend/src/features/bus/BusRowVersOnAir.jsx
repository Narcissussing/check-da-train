import MentionEstimee from '../../components/MentionEstimee'
import PropTypes from 'prop-types'
import Icon from '../../components/Icon/Icon'
import WalkFigure from './WalkFigure'
import BusProgressBar from './BusProgressBar'

export default function BusRowVersOnAir({ bus, ouvert, onToggle, maintenant, sortie = false }) {
  return (
    <li
      className={`bus-rentre-item${ouvert ? ' bus-rentre-ouvert' : ''}${sortie ? ' bus-rentre-sortie' : ''}`}
      data-bus-id={bus.id}
      data-arret={bus.arretDescente || ''}
      data-marche={bus.marcheMinutes ?? ''}
    >
      <button
        type="button"
        className="bus-rentre-toggle"
        aria-expanded={ouvert}
        aria-label={`Détails du bus ${bus.ligne} à ${bus.departFormate}`}
        onClick={onToggle}
      >
        <div className="bus-vers-onair-ligne">
          <strong
            className="bus-ligne bus-ligne-petite bvo-c1 bvo-r1"
            style={{ '--ligne-fond': bus.couleur, '--ligne-texte': bus.couleurTexte }}
          >
            {bus.ligne}
          </strong>
          <span className="bus-quai-badge bvo-c1 bvo-r2">Quai {bus.quai}</span>

          <strong className="bus-option-heure bvo-c2 bvo-r1">
            {bus.departFormate}<MentionEstimee visible={bus.source === 'estimated'} />
            {bus.retard > 0 && <em className="bus-retard">+{bus.retard}</em>}
          </strong>
          <small className="bus-vers-onair-compte bvo-c2 bvo-r2">
            <Icon name="minuteur" size={9} /> {bus.dansXMin}
          </small>

          <span className="bus-vers-onair-marche-icone bvo-c3 bvo-r1">
            <WalkFigure size={16} />
          </span>
          {bus.marcheMinutes != null && <small className="bus-vers-onair-marche-temps bvo-c3 bvo-r2">{bus.marcheMinutes} min</small>}

          {bus.arretDescente && <span className="bus-option-arret bvo-c4 bvo-r1">{bus.arretDescente}</span>}
          {bus.arriveeGymFormatee && (
            <span className="bus-vers-onair-arrivee bvo-c4 bvo-r2">
              <Icon name="haltere" size={13} /> {bus.arriveeGymFormatee}<MentionEstimee visible />
            </span>
          )}
        </div>

        {bus.arriveeStop && (
          <div className="bus-rentre-anim">
            <BusProgressBar depart={bus.depart} arrivee={bus.arriveeStop} retardNiveau={bus.retardNiveau} maintenant={maintenant} />
          </div>
        )}
      </button>
    </li>
  )
}

BusRowVersOnAir.propTypes = {
  bus: PropTypes.object.isRequired,
  ouvert: PropTypes.bool.isRequired,
  onToggle: PropTypes.func.isRequired,
  maintenant: PropTypes.number.isRequired,
  sortie: PropTypes.bool,
}
