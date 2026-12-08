import { useEffect, useRef } from 'react'
import PropTypes from 'prop-types'

export default function Popup({ id, open, onClose, onInsideClick, autoClose = true, boiteClassName = '', children }) {
  const fondRef = useRef(null)

  // Un popup qui ne défile pas laisse iOS faire glisser la page derrière : on bloque ce geste.
  useEffect(() => {
    const fond = fondRef.current
    if (!open || !fond) return undefined
    function bloquer(event) {
      const boite = fond.querySelector('.popup-boite')
      if (boite?.contains(event.target) && boite.scrollHeight > boite.clientHeight) return
      event.preventDefault()
    }
    fond.addEventListener('touchmove', bloquer, { passive: false })
    return () => fond.removeEventListener('touchmove', bloquer)
  }, [open])

  if (!open) return null

  function handleClick(event) {
    if (event.target === event.currentTarget) {
      onClose()
    } else {
      onInsideClick?.()
    }
  }

  return (
    <div
      ref={fondRef}
      className="disclosure popup-fond ouvert"
      id={id}
      onClick={handleClick}
      data-auto-close={autoClose ? undefined : 'false'}
    >
      <div className={`popup-boite ${boiteClassName}`.trim()}>{children}</div>
    </div>
  )
}

Popup.propTypes = {
  id: PropTypes.string,
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onInsideClick: PropTypes.func,
  autoClose: PropTypes.bool,
  boiteClassName: PropTypes.string,
  children: PropTypes.node,
}
