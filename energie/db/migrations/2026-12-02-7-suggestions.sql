CREATE TABLE energie.suggestions (
    cle TEXT PRIMARY KEY,
    proposition TEXT NOT NULL,
    etat TEXT NOT NULL CHECK (etat IN ('acceptee', 'refusee', 'confirmee')),
    sens TEXT CHECK (sens IN ('baisser', 'remonter')),
    consigne_avant NUMERIC(3, 1),
    consigne_cible NUMERIC(3, 1),
    consigne_appliquee NUMERIC(3, 1),
    decide_le TIMESTAMPTZ NOT NULL DEFAULT now()
);
