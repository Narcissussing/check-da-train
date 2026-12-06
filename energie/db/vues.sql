-- Calculs et descriptions, relancés à chaque démarrage.
CREATE OR REPLACE VIEW energie.v_releves AS
WITH instants AS (
    -- Sans heure connue, un relevé est supposé fait à midi.
    SELECT r.*, r.date + COALESCE(r.heure, TIME '12:00') AS lu_le FROM energie.releves r
), ecarts AS (
    SELECT i.*,
        lag(i.date) OVER w AS date_avant,
        lag(i.heure) OVER w AS heure_avant,
        lag(i.lu_le) OVER w AS lu_avant,
        i.valeur - lag(i.valeur) OVER w AS consommation
    FROM instants i
    WINDOW w AS (PARTITION BY i.compteur_id ORDER BY i.lu_le)
)
SELECT e.id, e.compteur_id, e.date, to_char(e.heure, 'HH24:MI') AS heure, e.valeur, e.source, e.note,
    e.date_avant, to_char(e.heure_avant, 'HH24:MI') AS heure_avant, e.consommation,
    round(EXTRACT(EPOCH FROM e.lu_le - e.lu_avant) / 86400, 4) AS jours,
    round(e.consommation / NULLIF(EXTRACT(EPOCH FROM e.lu_le - e.lu_avant) / 86400, 0), 3) AS par_jour,
    p.prix_unitaire, p.estime AS prix_estime,
    round(e.consommation * p.prix_unitaire, 2) AS montant,
    t.consigne
FROM ecarts e
LEFT JOIN LATERAL (
    SELECT prix_unitaire, estime FROM energie.prix
    WHERE compteur_id = e.compteur_id AND debut <= e.date - CASE WHEN e.heure < TIME '12:00' THEN 1 ELSE 0 END ORDER BY debut DESC LIMIT 1
) p ON true
LEFT JOIN LATERAL (
    SELECT consigne FROM energie.temperatures
    WHERE e.compteur_id = 'chauffage' AND debut + COALESCE(heure, TIME '00:00') <= e.lu_avant ORDER BY debut DESC LIMIT 1
) t ON true;

COMMENT ON SCHEMA energie IS 'Compteurs du logement (chauffage, eau) : relevés, prix, charges et factures.';
COMMENT ON TABLE energie.compteurs IS 'Un compteur du logement.';
COMMENT ON COLUMN energie.compteurs.numero IS 'Numéro gravé sur le compteur.';
COMMENT ON TABLE energie.releves IS 'Ce qui est affiché sur un compteur à un moment donné.';
COMMENT ON COLUMN energie.releves.heure IS 'Heure de Paris ; vide si inconnue, comptée à midi.';
COMMENT ON COLUMN energie.temperatures.heure IS 'Heure de Paris du changement ; vide si inconnue.';
COMMENT ON COLUMN energie.releves.valeur IS 'Index cumulé, dans l''unité du compteur.';
COMMENT ON COLUMN energie.releves.source IS 'saisie, facture (index imprimé) ou decompte (index du bailleur).';
COMMENT ON TABLE energie.temperatures IS 'Température réglée dans l''appartement à partir d''une date, jusqu''au changement suivant.';
COMMENT ON COLUMN energie.temperatures.estime IS 'Date de début supposée.';
COMMENT ON TABLE energie.prix IS 'Prix TTC d''une unité à partir d''une date, hors abonnement, jusqu''au prix suivant.';
COMMENT ON COLUMN energie.prix.estime IS 'Prix pas encore confirmé par une facture ou un décompte.';
COMMENT ON TABLE energie.charges IS 'Montants fixes liés à un compteur, payés avec le loyer.';
COMMENT ON COLUMN energie.charges.nature IS 'provision : avance sur la consommation, régularisée ; hors-consommation : entretien, part de l''immeuble.';
COMMENT ON TABLE energie.factures IS 'Factures et décomptes reçus, pour comparer la prévision à la réalité.';
COMMENT ON COLUMN energie.factures.montant IS 'Total TTC imprimé ; vide si le document n''est pas encore saisi.';
COMMENT ON VIEW energie.v_releves IS 'Relevés avec la consommation depuis le précédent, son coût et la température réglée pendant la période.';
COMMENT ON TABLE energie.suggestions IS 'Dernière décision du foyer pour le thermostat ou pour un rappel mensuel.';
COMMENT ON COLUMN energie.suggestions.proposition IS 'Identifiant de la proposition sur laquelle le foyer a répondu.';
COMMENT ON COLUMN energie.suggestions.consigne_avant IS 'Réglage avant la suggestion, utilisé pour proposer un retour après le froid.';
COMMENT ON COLUMN energie.suggestions.consigne_cible IS 'Réglage proposé avant confirmation.';
COMMENT ON COLUMN energie.suggestions.consigne_appliquee IS 'Réglage confirmé par le foyer pour cette suggestion.';
COMMENT ON TABLE reference.meteo IS 'Température extérieure par lieu et par jour (Open-Meteo), en °C.';
COMMENT ON COLUMN reference.meteo.prevision IS 'Vrai tant que le jour n''est pas passé ; remplacé ensuite par la mesure.';
