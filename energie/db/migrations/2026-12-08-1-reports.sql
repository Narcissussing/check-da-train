-- Une suggestion reportée reste cachée sur tous les écrans jusqu'à l'heure dite.
CREATE TABLE energie.reports (
    proposition TEXT PRIMARY KEY,
    jusqua TIMESTAMPTZ NOT NULL
);
