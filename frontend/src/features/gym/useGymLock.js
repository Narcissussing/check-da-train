import { useEffect, useState } from 'react'

export default function useGymLock({ trajetsGymTous, gymVerrouilleActif, sourcesHoraires }) {
  const [selectedTrajet, setSelectedTrajet] = useState(null)

  const cleVerrou = gymVerrouilleActif ?? (selectedTrajet && {
    allerHeure: selectedTrajet.aller.heure,
    retourHeure: selectedTrajet.retour.heure,
  })
  const trajetActualise = cleVerrou && trajetsGymTous?.flatMap((t) => t.sousCreneaux).find(
    (s) => s.aller.heure === cleVerrou.allerHeure && s.retour.heure === cleVerrou.retourHeure,
  )

  const selectionCompatible = selectedTrajet && (!sourcesHoraires ||
    (sourcesHoraires.trilport?.source === (selectedTrajet.aller.source ?? 'live') &&
      sourcesHoraires.meaux?.source === (selectedTrajet.retour.source ?? 'live')))

  useEffect(() => {
    if (!selectedTrajet) return
    const delai = new Date(selectedTrajet.departSalleHeure).getTime() - Date.now()
    if (delai <= 0) {
      setSelectedTrajet(null)
      return
    }
    const t = setTimeout(() => setSelectedTrajet(null), delai)
    return () => clearTimeout(t)
  }, [selectedTrajet])

  async function selectionner(sousCreneau) {
    setSelectedTrajet(sousCreneau)
    try {
      await fetch(`/gym/verrouiller${location.search}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          allerHeure: sousCreneau.aller.heure,
          retourHeure: sousCreneau.retour.heure,
          expireISO: sousCreneau.departSalleHeure,
        }),
      })
    } catch (error) {
      console.warn('Verrouillage gym non partagé :', error.message)
    }
  }

  return { selectedTrajet: trajetActualise ?? (selectionCompatible ? selectedTrajet : null), selectionner }
}
