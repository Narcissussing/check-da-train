-- Libellés courts : une seule ligne sur téléphone.
UPDATE energie.charges SET libelle = 'Compteur thermique' WHERE libelle = 'Provision compteur thermique';
UPDATE energie.charges SET libelle = 'Entretien du compteur' WHERE libelle = 'Entretien du compteur thermique';
