-- Heure de lecture (heure de Paris), vide si inconnue : plusieurs relevés possibles le même jour.
ALTER TABLE energie.releves ADD COLUMN heure TIME(0);
ALTER TABLE energie.releves DROP CONSTRAINT releves_compteur_id_date_key;
ALTER TABLE energie.releves ADD CONSTRAINT releves_compteur_date_heure_key UNIQUE NULLS NOT DISTINCT (compteur_id, date, heure);
ALTER TABLE energie.temperatures ADD COLUMN heure TIME(0);
-- Recréée par db/vues.sql juste après : ses colonnes changent.
DROP VIEW IF EXISTS energie.v_releves;
