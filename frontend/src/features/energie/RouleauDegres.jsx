import { useEffect, useState } from 'react'
import PropTypes from 'prop-types'

// Chaque chiffre est une bande 0-9 qui glisse jusqu'à sa valeur, comme un compteur.
export default function RouleauDegres({ valeur, depart, style }) {
  // À l'ouverture, les rouleaux partent de `depart` puis tournent jusqu'à la valeur.
  const [affichee, setAffichee] = useState(depart ?? valeur)
  useEffect(() => {
    const minuterie = setTimeout(() => setAffichee(valeur), 350)
    return () => clearTimeout(minuterie)
  }, [valeur])
  const texte = `${affichee.toFixed(1).replace('.', ',')}°`
  // Indexés depuis la droite : 9,5 → 10,0 garde les décimales alignées.
  const caracteres = texte.split('').reverse()
  return (
    <strong className="rouleau" style={style} aria-label={texte}>
      {caracteres
        .map((c, i) =>
          /\d/.test(c) ? (
            <span key={`c${i}`} className="rouleau-chiffre" aria-hidden="true">
              <span className="rouleau-bande" style={{ transform: `translateY(${-Number(c)}em)` }}>
                {'0123456789'.split('').map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          ) : (
            <span key={`c${i}`} aria-hidden="true">{c}</span>
          ),
        )
        .reverse()}
    </strong>
  )
}

RouleauDegres.propTypes = {
  valeur: PropTypes.number.isRequired,
  depart: PropTypes.number,
  style: PropTypes.object,
}
