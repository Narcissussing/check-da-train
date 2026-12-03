-- Domaine énergie de la base Family Hub : compteurs du logement, relevés, prix et factures.
CREATE SCHEMA IF NOT EXISTS energie;

CREATE TABLE energie.compteurs (
    id TEXT PRIMARY KEY,
    nom TEXT NOT NULL,
    unite TEXT NOT NULL CHECK (unite IN ('kWh', 'm3')),
    numero TEXT,
    fournisseur TEXT,
    cree_le TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE energie.releves (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    compteur_id TEXT NOT NULL REFERENCES energie.compteurs (id),
    date DATE NOT NULL,
    valeur NUMERIC(12, 3) NOT NULL CHECK (valeur >= 0),
    source TEXT NOT NULL DEFAULT 'saisie' CHECK (source IN ('saisie', 'facture', 'decompte')),
    note TEXT,
    cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (compteur_id, date)
);

CREATE TABLE energie.temperatures (
    debut DATE PRIMARY KEY,
    consigne NUMERIC(3, 1) NOT NULL CHECK (consigne BETWEEN 5 AND 30),
    estime BOOLEAN NOT NULL DEFAULT false,
    cree_le TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE energie.prix (
    compteur_id TEXT NOT NULL REFERENCES energie.compteurs (id),
    debut DATE NOT NULL,
    prix_unitaire NUMERIC(10, 4) NOT NULL CHECK (prix_unitaire > 0),
    estime BOOLEAN NOT NULL DEFAULT false,
    source TEXT,
    cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (compteur_id, debut)
);

CREATE TABLE energie.charges (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    compteur_id TEXT NOT NULL REFERENCES energie.compteurs (id),
    libelle TEXT NOT NULL,
    nature TEXT NOT NULL CHECK (nature IN ('provision', 'hors-consommation')),
    montant NUMERIC(10, 2) NOT NULL,
    periodicite TEXT NOT NULL CHECK (periodicite IN ('mois', 'an')),
    debut DATE NOT NULL,
    fin DATE CHECK (fin >= debut),
    cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (compteur_id, libelle, debut)
);

CREATE TABLE energie.factures (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    compteur_id TEXT NOT NULL REFERENCES energie.compteurs (id),
    type TEXT NOT NULL CHECK (type IN ('consommation', 'decompte', 'frais')),
    date DATE NOT NULL,
    numero TEXT,
    consommation NUMERIC(12, 3),
    abonnement NUMERIC(10, 2),
    montant NUMERIC(10, 2),
    cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (compteur_id, type, date)
);

-- Température extérieure d'un lieu, un jour par ligne : donnée extérieure, utile à tout Family Hub.
CREATE SCHEMA IF NOT EXISTS reference;
CREATE TABLE reference.meteo (
    lieu TEXT NOT NULL,
    date DATE NOT NULL,
    moyenne NUMERIC(4, 1) NOT NULL,
    mini NUMERIC(4, 1),
    maxi NUMERIC(4, 1),
    prevision BOOLEAN NOT NULL DEFAULT false,
    maj_le TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (lieu, date)
);
