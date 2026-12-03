import PropTypes from 'prop-types'

export default function MentionEstimee({ visible }) {
  return (
    <span className="mention-estimee" aria-hidden={!visible}>
      <span>Estimé</span>
    </span>
  )
}

MentionEstimee.propTypes = {
  visible: PropTypes.bool,
}
