const MINUTE_EN_MS = 60000;

// === Dates & fuseau horaire (Europe/Paris) ===

function obtenirPartiesDateParis(date = new Date()) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Paris",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .filter(({ type }) => type !== "literal")
      .map(({ type, value }) => [type, Number(value)]),
  );
}

function obtenirOffsetParis(date) {
  const offset = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Paris",
    timeZoneName: "longOffset",
  })
    .formatToParts(date)
    .find(({ type }) => type === "timeZoneName")
    ?.value.match(/GMT([+-])(\d{2}):(\d{2})/);

  return offset
    ? (Number(offset[2]) * 60 + Number(offset[3])) * (offset[1] === "+" ? 1 : -1)
    : 0;
}

function creerDateParis(year, month, day, hour, minute, second = 0) {
  const dateUTC = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const offsetEnMinutes = obtenirOffsetParis(dateUTC);

  return new Date(dateUTC.getTime() - offsetEnMinutes * MINUTE_EN_MS);
}

function dateLocaleParis(realHeure) {
  const { year, month, day } = obtenirPartiesDateParis();
  const [hour, minute] = realHeure.split("h").map(Number);
  return creerDateParis(year, month, day, hour, minute);
}

export function dateISOParis(iso) {
  const [date, heure] = iso.split("T");
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute, second] = heure.split(":").map(Number);
  return creerDateParis(year, month, day, hour, minute, second);
}

export function dateAujourdhuiParis() {
  const { year, month, day } = obtenirPartiesDateParis();
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function jourSemaineParis(date) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Paris",
    weekday: "short",
  }).format(date);
}

export function estDimancheParis(date = new Date()) {
  return jourSemaineParis(date) === "Sun";
}

export function estWeekendParis(date = new Date()) {
  const jour = jourSemaineParis(date);
  return jour === "Sat" || jour === "Sun";
}

// === Départs trains Ligne P & perturbations trafic ===

export function extraireHoraires(visite) {
  const trajet = visite?.MonitoredVehicleJourney?.MonitoredCall;
  const estUnDepart = Boolean(trajet?.ExpectedDepartureTime);

  return {
    heure:
      trajet?.ExpectedDepartureTime ??
      trajet?.ExpectedArrivalTime,
    heurePrevue: estUnDepart
      ? trajet?.AimedDepartureTime
      : trajet?.AimedArrivalTime,
  };
}

// Nettoie le HTML/entités du texte de perturbation IDFM en texte lisible.
function nettoyerMessageTrafic(message) {
  const entites = {
    amp: "&",
    apos: "'",
    quot: '"',
    lt: "<",
    gt: ">",
    nbsp: " ",
    agrave: "à",
    acirc: "â",
    eacute: "é",
    egrave: "è",
    ecirc: "ê",
    euml: "ë",
    icirc: "î",
    iuml: "ï",
    ocirc: "ô",
    ugrave: "ù",
    uuml: "ü",
    ccedil: "ç",
  };

  return String(message)
    .replace(/<\s*br\s*\/?>/giu, "\n")
    .replace(/<\/p\s*>/giu, "\n\n")
    .replace(/<p(?:\s[^>]*)?>/giu, "")
    .replace(/<li(?:\s[^>]*)?>/giu, "• ")
    .replace(/<\/li\s*>/giu, "\n")
    .replace(/<[^>]*>/gu, "")
    .replace(/&#x([0-9a-f]+);/giu, (_, valeur) =>
      String.fromCodePoint(Number.parseInt(valeur, 16)),
    )
    .replace(/&#(\d+);/gu, (_, valeur) =>
      String.fromCodePoint(Number.parseInt(valeur, 10)),
    )
    .replace(/&([a-z]+);/giu, (_, nom) => entites[nom.toLowerCase()] ?? `&${nom};`)
    .replace(/[ \t]+\n/gu, "\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

function construireDateLocale(realHeure) {
  return dateLocaleParis(realHeure);
}

export function extraireMessages(data) {
  const disruptions = data?.disruptions ?? [];

  return disruptions
    .filter((d) => {
      // Garde uniquement les perturbations Ligne P.
      const sections = d.impactedSections ?? [];

      return sections.some(
        (s) => s.lineId?.toLowerCase() === "line:idfm:c01730",
      );
    })
    .filter((d) => d.applicationPeriods?.length > 0)
    .map((d) => {
      const section = d.impactedSections?.[0];

      return {
        texte: d.title || d.shortMessage || "Perturbation sur la ligne P",
        details:
          nettoyerMessageTrafic(
            d.description ||
              d.longMessage ||
              d.message ||
              d.shortMessage ||
              d.title ||
              "Aucun détail supplémentaire n'est disponible.",
          ),
        severity: d.severity,
        cause: d.cause,

        estAujourdhui: estActiveAujourdhui(d.applicationPeriods),
        concerneMonTrajet: concerneTrajet(d),

        debut: d.applicationPeriods[0].begin,
        fin: d.applicationPeriods[d.applicationPeriods.length - 1].end,

        trajet:
          section?.from?.name && section?.to?.name
            ? `${nettoyerNomArret(section.from.name)} ↔ ${nettoyerNomArret(section.to.name)}`
            : null,
      };
    });
}

export function destinationVisite(visite) {
  return visite?.MonitoredVehicleJourney?.DestinationName?.[0]?.value
    ?.replace(/Ch.teau-Thierry/u, "Château-Thierry")
    ?.replace(/La Fert.-Milon/u, "La Ferté-Milon");
}

export function extraireDeparts(data) {
  const source = data?.source ?? "live";
  const estime = source === "estimated";
  return extraireVisites(data).map((visite) => {
    const { heure, heurePrevue: heureReference } = extraireHoraires(visite);
    const heurePrevue = estime ? undefined : heureReference;
    const ecartMinutes =
      heure && heurePrevue
        ? Math.round(
            (new Date(heure).getTime() - new Date(heurePrevue).getTime()) /
              MINUTE_EN_MS,
          )
        : undefined;
    const dansXMin = heure ? minutesAvantDepart(heure) : undefined;
    const destination = destinationVisite(visite);

    return {
      source,
      dernierLive: data?.dernierLive ?? null,
      estime,
      destination,
      destinationCourte: raccourcirDestination(destination),
      direction: visite?.MonitoredVehicleJourney?.DirectionRef?.value,
      heure,
      heureFormatee: heure ? formaterHeure(heure) : undefined,
      heurePrevue,
      heurePrevueFormatee: heurePrevue
        ? formaterHeure(heurePrevue)
        : undefined,
      ecartMinutes,
      // Statut IDFM du passage (onTime, delayed, cancelled…).
      statut: estime ? undefined : statutVisite(visite),
      ponctualiteLibelle:
        ecartMinutes === undefined
          ? undefined
          : ecartMinutes > 0
            ? `+${ecartMinutes}min`
            : ecartMinutes < 0
              ? `${Math.abs(ecartMinutes)} min d’avance`
              : "à l’heure",
      ponctualiteClasse:
        estime ? undefined : ecartMinutes > 0
          ? "retard"
          : ecartMinutes < 0
            ? "avance"
            : "a-heure",
      // 5–9 min ambre, 10 min et plus rouge.
      retardNiveau:
        ecartMinutes >= 10 ? "fort" : ecartMinutes >= 5 ? "moyen" : undefined,
      dansXMin,
      compteAReboursFormate:
        dansXMin === undefined
          ? undefined
          : formaterCompteARebours(dansXMin),
    };
  });
}

// === Bus Hayette — données de référence (lignes, quais, arrêts, marche) ===

const LIGNES_BUS_HAYETTE = {
  C00637: { nom: "7718", couleur: "#3c91dc", texte: "#ffffff", duree: 5 },
  C00914: { nom: "2319", couleur: "#f79036", texte: "#000000", duree: 8 },
  C00949: { nom: "2311", couleur: "#6fa8dc", texte: "#000000", duree: 12 },
  C00900: { nom: "2306", couleur: "#722671", texte: "#ffffff", duree: 10 },
  C00961: { nom: "7709", couleur: "#3c91dc", texte: "#ffffff", duree: 5 },
  C02069: { nom: "2403", couleur: "#dc9600", texte: "#000000", duree: 6 },
  C02070: { nom: "2411", couleur: "#d2d200", texte: "#000000", duree: 10 },
  C01820: { nom: "7702", couleur: "#3c91dc", texte: "#ffffff", duree: 10 },
  C02230: { nom: "2326", couleur: "#640082", texte: "#ffffff", duree: 7 },
  C02252: { nom: "2331", couleur: "#a3c2e6", texte: "#000000", duree: 12 },
};

// Quai de départ à Gare de Meaux par ligne. 2306/2311 utilisent le quai 3 —
// confirmé par corrélation d'identifiant de trajet, pas par la donnée live.
export const QUAI_PAR_LIGNE = {
  7718: "A",
  2319: "B",
  2306: "3",
  2311: "3",
  7709: "C",
  2403: "E",
  2411: "E",
  7702: "1",
};

// Arrêt d'On Air utilisé par ligne, dans les deux directions, et marche associée.
// Un passage vu à un autre arrêt (ex. 2306 à Cornillon) est ignoré.
export const DESCENTE_PAR_LIGNE = {
  7718: { nom: "La Hayette", minutes: 9 },
  2319: { nom: "La Hayette", minutes: 9 },
  2311: { nom: "Les Fauvettes", minutes: 1 },
  2306: { nom: "Saints Pères", minutes: 5 },
  7709: { nom: "La Hayette", minutes: 9 },
  2403: { nom: "La Hayette", minutes: 9 },
  2411: { nom: "Saints Pères", minutes: 5 },
  7702: { nom: "La Hayette", minutes: 9 },
  2326: { nom: "Les Fauvettes", minutes: 1 },
  2331: { nom: "Les Fauvettes", minutes: 1 },
};

// Rangement matériel/casier/sac/sortie de la salle, avant même de commencer
// la marche vers l'arrêt de bus (compte à rebours "Partir de la salle").
const BUFFER_ARRET_ENTRAINEMENT_MINUTES = 5;

// La marche de la salle vers l'arrêt prend une minute de plus qu'à l'aller.
const MARCHE_RETOUR_EN_PLUS_MINUTES = 1;

// StopPoint IDFM de chaque quai de départ à Gare de Meaux, pour la
// direction Meaux → On Air.
export const STOPPOINTS_QUAIS_MEAUX = {
  A: "STIF:StopPoint:Q:15378:",
  B: "STIF:StopPoint:Q:19844:",
  3: "STIF:StopPoint:Q:493639:",
  C: "STIF:StopPoint:Q:493642:",
  E: "STIF:StopPoint:Q:6439:",
  1: "STIF:StopPoint:Q:19837:",
};

// Un bus parti depuis plus d'une minute n'est plus proposé (sauf s'il est choisi).
const DELAI_BUS_PARTI_MS = MINUTE_EN_MS;

function estAVenir(depart, maintenant) {
  return new Date(depart).getTime() >= maintenant - DELAI_BUS_PARTI_MS;
}

export function extraireVisites(data) {
  return (data?.Siri?.ServiceDelivery?.StopMonitoringDelivery ?? []).flatMap(
    (livraison) => livraison?.MonitoredStopVisit ?? [],
  );
}

function statutVisite(visite) {
  const appel = visite?.MonitoredVehicleJourney?.MonitoredCall;
  return appel?.DepartureStatus ?? appel?.ArrivalStatus;
}

export function horairesFuturs(visites, maintenant = Date.now()) {
  return visites.filter((visite) =>
    Date.parse(extraireHoraires(visite).heure) > maintenant &&
    !["cancelled", "missed", "noReport"].includes(statutVisite(visite)),
  );
}

// === Bus Hayette — Rentre (On Air → Meaux) ===

// Associe chaque bus entre son arrêt de départ (Fauvettes, Saints Pères
// ou La Hayette) et son arrivée à Meaux.
export function construireBusRetour(donneesDeparts, dataMeaux, trainsRetour = []) {
  const arriveesParTrajet = new Map();
  extraireVisites(dataMeaux).forEach((visite) => {
    const trajet = visite?.MonitoredVehicleJourney?.FramedVehicleJourneyRef
      ?.DatedVehicleJourneyRef;
    if (trajet) arriveesParTrajet.set(trajet, visite);
  });

  const maintenant = Date.now();
  const sources = Array.isArray(donneesDeparts)
    ? donneesDeparts
    : [{ data: donneesDeparts }];
  const visitesDepart = sources.flatMap(({ data }) => extraireVisites(data).map((visite) => ({
    visite, source: data?.source ?? "live", dernierLive: data?.dernierLive ?? null,
  })));
  const buses = visitesDepart
    .map(({ visite, source, dernierLive }) => {
      const estime = source === "estimated";
      const parcours = visite?.MonitoredVehicleJourney;
      const appel = parcours?.MonitoredCall;
      const code = parcours?.LineRef?.value?.match(/C\d+/u)?.[0];
      const ligne = LIGNES_BUS_HAYETTE[code];
      const destination = appel?.DestinationDisplay?.[0]?.value ?? "";
      const arret = appel?.StopPointName?.[0]?.value ?? "";
      const depart = appel?.ExpectedDepartureTime ?? appel?.ExpectedArrivalTime;
      const departPrevu = estime ? undefined : appel?.AimedDepartureTime ?? appel?.AimedArrivalTime;
      if (!ligne || !/Gare de Meaux/iu.test(destination) || !depart) return null;
      const descente = DESCENTE_PAR_LIGNE[ligne.nom];
      if (arret !== descente?.nom) return null;

      const trajet = parcours?.FramedVehicleJourneyRef?.DatedVehicleJourneyRef;
      const visiteMeaux = trajet ? arriveesParTrajet.get(trajet) : null;
      const appelMeaux = visiteMeaux?.MonitoredVehicleJourney?.MonitoredCall;
      const dureeMs = ligne.duree * MINUTE_EN_MS;
      const arriveeEstimee = dataMeaux?.source === "estimated" || !appelMeaux?.ExpectedArrivalTime;
      const arriveePrevue = arriveeEstimee ? undefined : appelMeaux?.AimedArrivalTime;
      const arrivee =
        appelMeaux?.ExpectedArrivalTime ??
        (estime ? null : new Date(new Date(depart).getTime() + dureeMs).toISOString());
      const train = arrivee && trainsRetour.find(
        (candidat) => new Date(candidat.heure).getTime() >= new Date(arrivee).getTime(),
      );
      const attenteTrain = train
        ? Math.round((new Date(train.heure).getTime() - new Date(arrivee).getTime()) / MINUTE_EN_MS)
        : null;
      const retardHayette = departPrevu
        ? Math.round((new Date(depart).getTime() - new Date(departPrevu).getTime()) / MINUTE_EN_MS)
        : undefined;
      const retardMeaux = arriveePrevue
        ? Math.round((new Date(arrivee).getTime() - new Date(arriveePrevue).getTime()) / MINUTE_EN_MS)
        : undefined;
      const departOnAir = new Date(new Date(depart).getTime() - 13 * MINUTE_EN_MS);
      const dansXMin = Math.round((new Date(depart).getTime() - maintenant) / MINUTE_EN_MS);
      // 5–9 min ambre, 10 min et plus rouge (mêmes seuils que les trains).
      const retardNiveau =
        retardMeaux >= 10 ? "fort" : retardMeaux >= 5 ? "moyen" : undefined;

      const marcheMinutes = descente.minutes + MARCHE_RETOUR_EN_PLUS_MINUTES;
      // Vrai quand la marche jusqu'à l'arrêt dure plus longtemps que le
      // temps restant avant le départ du bus : impossible à attraper à
      // pied, signal visuel urgent (voir bus-vers-onair-marche-temps /
      // bus-vers-onair-compte, main.css).
      const marcheDepassee = marcheMinutes > Math.max(0, dansXMin);
      const momentArretSalle = new Date(
        new Date(depart).getTime() -
          (BUFFER_ARRET_ENTRAINEMENT_MINUTES + marcheMinutes) * MINUTE_EN_MS,
      ).toISOString();

      return {
        id: `${ligne.nom}-${trajet ?? depart}`,
        trajet,
        source,
        dernierLive,
        arriveeEstimee,
        ligne: ligne.nom,
        quai: QUAI_PAR_LIGNE[ligne.nom] ?? null,
        arret,
        marcheMinutes,
        marcheDepassee,
        momentArretSalle,
        couleur: ligne.couleur,
        couleurTexte: ligne.texte,
        retardNiveau,
        dansXMin: Math.max(0, dansXMin),
        departOnAirFormate: formaterHeure(departOnAir),
        depart,
        departFormate: formaterHeure(depart),
        departPrevu,
        departPrevuFormate: departPrevu ? formaterHeure(departPrevu) : null,
        retardHayette,
        arrivee,
        arriveeFormatee: arrivee ? formaterHeure(arrivee) : null,
        arriveePrevue,
        arriveePrevueFormatee: arriveePrevue ? formaterHeure(arriveePrevue) : null,
        arriveeLive: !arriveeEstimee,
        retardMeaux,
        train: train?.heureFormatee ?? null,
        attenteTrain,
      };
    })
    .filter((bus) => bus && new Date(bus.arrivee ?? bus.depart).getTime() >= maintenant - 2 * MINUTE_EN_MS)
    .sort((a, b) => new Date(a.depart) - new Date(b.depart));

  // Les bus déjà partis restent envoyés tant qu'ils roulent, le client ne les
  // affiche que si leur ligne est ouverte (bus choisi), sans prendre de place
  // parmi les 8 prochains.
  const partis = buses.filter((bus) => !estAVenir(bus.depart, maintenant));
  const aVenir = buses.filter((bus) => estAVenir(bus.depart, maintenant));
  return [...partis, ...aVenir.slice(0, 8)];
}

// === Bus Sortie — Église / Trilport → Georges Claude et Gare de Meaux ===

// Quai d'Église / Trilport côté Meaux (l'autre quai, 4953, part vers La Ferté et Germigny).
export const STOPPOINT_EGLISE_TRILPORT = "STIF:StopPoint:Q:4954:";

// Lignes qui passent par Georges Claude, avec la durée théorique depuis Église.
// 2333 et 2335 ne roulent que quelques jours en période scolaire.
const LIGNES_SORTIE = {
  C00941: { nom: "2406", couleur: "#ff1400", texte: "#ffffff", vers: "Gare de Meaux", duree: 15 },
  C00898: { nom: "2315", couleur: "#3c91dc", texte: "#ffffff", vers: "Georges Claude", duree: 5 },
  C02232: { nom: "2333", couleur: "#00643c", texte: "#ffffff", vers: "Georges Claude", duree: 5 },
  C00899: { nom: "2335", couleur: "#3c91dc", texte: "#ffffff", vers: "Georges Claude", duree: 5 },
};

// Lignes mises en avant, une colonne chacune.
const LIGNES_SORTIE_PRINCIPALES = ["2406", "2315"];

function versBusSortie(data) {
  const visites = extraireVisites(data);
  return extraireDeparts(data).map((depart, index) => {
    const code = visites[index]?.MonitoredVehicleJourney?.LineRef?.value?.match(/C\d+/u)?.[0];
    const ligne = LIGNES_SORTIE[code];
    if (!ligne || !depart.heure) return null;
    return {
      ...depart,
      id: `${ligne.nom}-${depart.heurePrevue ?? depart.heure}`,
      destination: ligne.vers,
      ligne: ligne.nom,
      couleur: ligne.couleur,
      couleurTexte: ligne.texte,
      arriveeFormatee: formaterHeure(new Date(new Date(depart.heure).getTime() + ligne.duree * MINUTE_EN_MS)),
    };
  }).filter(Boolean);
}

// Le direct ne voit qu'environ 40 min devant : la grille complète la suite, ligne par ligne.
export function construireBusSortie(data, theorique = null, limite = 8) {
  const direct = versBusSortie(data);
  const dernierDirect = new Map();
  direct.forEach((bus) => {
    const t = new Date(bus.heure).getTime();
    dernierDirect.set(bus.ligne, Math.max(dernierDirect.get(bus.ligne) ?? 0, t));
  });
  const suite = versBusSortie(theorique).filter(
    (bus) => new Date(bus.heure).getTime() > (dernierDirect.get(bus.ligne) ?? 0) + 2 * MINUTE_EN_MS,
  );
  const tous = [...direct, ...suite]
    .filter((bus) => bus.dansXMin >= -1)
    .sort((a, b) => new Date(a.heure) - new Date(b.heure));

  const principaux = LIGNES_SORTIE_PRINCIPALES.map((nom) => {
    const ligne = Object.values(LIGNES_SORTIE).find((l) => l.nom === nom);
    return tous.find((bus) => bus.ligne === nom) ?? {
      id: `${nom}-aucun`, ligne: nom, couleur: ligne.couleur, couleurTexte: ligne.texte, destination: ligne.vers, vide: true,
    };
  });
  return { principaux, liste: tous.slice(0, limite) };
}

// === Bus Hayette — Meaux → On Air ===

// Chaque passage est filtré par son code de ligne réel, pas seulement par
// quai, car un quai peut mélanger des lignes non pertinentes (ex. le quai 1
// dessert aussi une ligne vers Villenoy).
export function construireBusVersOnAir(donneesParQuai, maintenant = Date.now()) {
  return donneesParQuai
    .flatMap(({ quai, data }) =>
      extraireVisites(data).map((visite) => {
        const source = data?.source ?? "live";
        const estime = source === "estimated";
        const parcours = visite?.MonitoredVehicleJourney;
        const appel = parcours?.MonitoredCall;
        const code = parcours?.LineRef?.value?.match(/C\d+/u)?.[0];
        const ligne = LIGNES_BUS_HAYETTE[code];
        const depart = appel?.ExpectedDepartureTime ?? appel?.ExpectedArrivalTime;
        const departPrevu = estime ? undefined : appel?.AimedDepartureTime ?? appel?.AimedArrivalTime;
        if (!ligne || QUAI_PAR_LIGNE[ligne.nom] !== quai || !depart) return null;
        if (estime && /Gare de Meaux/iu.test(appel?.DestinationDisplay?.[0]?.value ?? "")) return null;

        const retard = departPrevu
          ? Math.round((new Date(depart).getTime() - new Date(departPrevu).getTime()) / MINUTE_EN_MS)
          : undefined;
        const dansXMin = Math.round((new Date(depart).getTime() - maintenant) / MINUTE_EN_MS);

        const descente = DESCENTE_PAR_LIGNE[ligne.nom];
        // Durée de trajet estimée à partir de `ligne.duree` (mesurée sur
        // Hayette↔Meaux), une approximation plutôt qu'une heure live.
        const arriveeStop = descente && !estime
          ? new Date(new Date(depart).getTime() + ligne.duree * MINUTE_EN_MS)
          : null;
        const arriveeGym = arriveeStop
          ? new Date(arriveeStop.getTime() + descente.minutes * MINUTE_EN_MS)
          : null;

        return {
          id: `${ligne.nom}-${parcours?.FramedVehicleJourneyRef?.DatedVehicleJourneyRef ?? depart}`,
          source,
          dernierLive: data?.dernierLive ?? null,
          ligne: ligne.nom,
          quai,
          arretDescente: descente?.nom ?? null,
          marcheMinutes: descente?.minutes ?? null,
          arriveeStop: arriveeStop ? arriveeStop.toISOString() : null,
          arriveeStopFormatee: arriveeStop ? formaterHeure(arriveeStop) : null,
          arriveeGymFormatee: arriveeGym ? formaterHeure(arriveeGym) : null,
          couleur: ligne.couleur,
          couleurTexte: ligne.texte,
          depart,
          departFormate: formaterHeure(depart),
          retard,
          retardNiveau: retard >= 10 ? "fort" : retard >= 5 ? "moyen" : undefined,
          dansXMin: Math.max(0, dansXMin),
          compteARebours: `${Math.max(0, dansXMin)} min`,
        };
      }),
    )
    .filter(
      (bus) =>
        bus &&
        (estAVenir(bus.depart, maintenant) ||
          new Date(bus.arriveeStop ?? bus.depart).getTime() >= maintenant),
    )
    .sort((a, b) => new Date(a.depart) - new Date(b.depart));
}

// === Formatage heures, comptes à rebours & pluie ===

export function formaterHeure(iso) {
  return new Date(iso).toLocaleTimeString("fr-FR", {
    timeZone: "Europe/Paris",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function minutesAvantDepart(iso) {
  const depart = new Date(iso);
  return Math.round((depart.getTime() - Date.now()) / MINUTE_EN_MS);
}

export function formaterCompteARebours(minutes) {
  if (minutes < 0) return `il y a ${Math.abs(minutes)} min`;
  if (minutes === 0) return "maintenant";
  return `dans ${minutes} min`;
}

// Formate les délais réels et de démonstration de façon identique.
export function formaterDelaiPluie(minutes, debut) {
  const dateExacte = debut.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

  if (minutes < 60) {
    return { resume: `Dans ${minutes} min`, dateExacte };
  }

  if (minutes < 24 * 60) {
    const heures = Math.floor(minutes / 60);
    const minutesRestantes = minutes % 60;
    return {
      resume:
        minutesRestantes === 0
          ? `Dans ${heures} h`
          : `Dans ${heures} h ${minutesRestantes} min`,
      dateExacte,
    };
  }

  const jours = Math.ceil(minutes / (24 * 60));
  return {
    resume: `Dans ${jours} jour${jours > 1 ? "s" : ""}`,
    dateExacte,
  };
}

export function trouverProchainePluie(prevision, maintenant = new Date()) {
  // Vérifie d'abord le relevé "current" (quasi temps réel) avant la grille
  // "hourly" (modèle prévisionnel par heure pleine) — les deux sources
  // d'Open-Meteo peuvent diverger sur l'heure en cours (une averse qui
  // démarre localement, captée par current.precipitation, avant que le
  // modèle horaire plus grossier ne s'aligne). Sans ce test, la scène météo
  // (pilotée par current.weather_code, voir sceneMeteo) pouvait afficher la
  // pluie pendant que ce texte ignorait le relevé actuel et cherchait
  // uniquement la prochaine case "hourly" au-dessus du seuil, parfois des
  // jours plus tard.
  if ((prevision?.current?.precipitation ?? 0) >= 0.1) {
    return {
      resume: "Pluie en cours",
      dateExacte: null,
    };
  }

  const heures = prevision?.hourly?.time ?? [];
  const precipitations = prevision?.hourly?.precipitation ?? [];

  for (let index = 0; index < heures.length; index += 1) {
    if ((precipitations[index] ?? 0) < 0.1) continue;

    const debut = dateISOParis(heures[index]);
    const fin = new Date(debut.getTime() + 60 * MINUTE_EN_MS);

    if (maintenant >= debut && maintenant < fin) {
      return {
        resume: "Pluie en cours",
        dateExacte: null,
      };
    }

    if (debut > maintenant) {
      const minutes = Math.max(
        1,
        Math.round((debut.getTime() - maintenant.getTime()) / MINUTE_EN_MS),
      );

      return formaterDelaiPluie(minutes, debut);
    }
  }

  return {
    resume: "Pas de pluie prévue",
    dateExacte: null,
  };
}

export function raccourcirDestination(dest) {
  const raccourcis = {
    "Château-Thierry": "Ch.-Thierry",
    "La Ferté-Milon": "La Ferté",
  };
  return raccourcis[dest] ?? dest;
}

export function filtrerDeparts(trains, destinations, limite = null) {
  const resultat = trains
    .filter(
      (train) =>
        destinations.includes(train.destination) && train.dansXMin >= -2,
    )
    .sort((a, b) => new Date(a.heure) - new Date(b.heure));
  return limite ? resultat.slice(0, limite) : resultat;
}

// === Météo — score & évaluation ===

// Score horaire, pluie double et froid simple, le plus bas gagne.
export function evaluerConditionsMeteo({
  precipitation,
  weatherCode,
  cloudCover,
  temperature,
  estJour,
}) {
  const parapluie = precipitation > 0 || weatherCode >= 51;
  const lunettes = cloudCover < 30 && estJour;
  const couche = temperature < 15;
  const score = Number(parapluie) * 2 + Number(couche);

  let resume;
  if (parapluie && couche) resume = "🌧️🥶 Défavorable";
  else if (parapluie) resume = "🌧️ Parapluie !";
  else if (couche) resume = "🥶 Couvre-toi";
  else if (lunettes) resume = "☀️ Lunettes !";
  else resume = "✅ Tranquille";

  return {
    verdicts: { parapluie, lunettes, couche },
    resume,
    resumeSansEmoji: resume.replace(/^\S+\s*/u, ""),
    score,
  };
}

function formaterCibleHoraire(date) {
  const { year, month, day, hour } = obtenirPartiesDateParis(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00`;
}

// Prévision de Meaux à l'heure exacte du trajet.
function meteoAHeure(contexte, date) {
  if (!contexte) return null;
  const { prevision, sunrise, sunset } = contexte;
  const cible = formaterCibleHoraire(date);
  const index = prevision.hourly.time.findIndex((t) => t === cible);
  if (index === -1) return null;

  const dateMs = date.getTime();
  const estJour = dateMs >= sunrise * 1000 && dateMs <= sunset * 1000;

  return evaluerConditionsMeteo({
    precipitation: prevision.hourly.precipitation[index],
    weatherCode: prevision.hourly.weather_code[index],
    cloudCover: prevision.hourly.cloud_cover[index],
    temperature: prevision.hourly.temperature_2m[index],
    estJour,
  });
}

// === Trajets Gym ===

function formaterDureeGym(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const heures = Math.floor(minutes / 60);
  const reste = minutes % 60;
  return reste === 0 ? `${heures} h` : `${heures} h ${reste}`;
}

// Arrondi à la dizaine inférieure, plus lisible qu'un "xh22" exact.
function arrondirALaDizaineInferieure(date) {
  const d = new Date(date);
  d.setMinutes(Math.floor(d.getMinutes() / 10) * 10, 0, 0);
  return d;
}

// Repli utilisé quand l'horizon temps réel IDFM ne couvre pas encore
// l'heure demandée. Marqué `estime: true`.
const MINUTES_ALLER_ATTENDUES = [30, 38];

function creerTrainsAttendus(borneMinMs, borneMaxMs, minutesAttendues) {
  const trains = [];
  const debutHeure = new Date(borneMinMs);
  debutHeure.setMinutes(0, 0, 0);

  for (
    let heureMs = debutHeure.getTime();
    heureMs <= borneMaxMs;
    heureMs += 60 * MINUTE_EN_MS
  ) {
    for (const minute of minutesAttendues) {
      const d = new Date(heureMs);
      d.setMinutes(minute, 0, 0);
      if (d.getTime() >= borneMinMs && d.getTime() <= borneMaxMs) {
        trains.push({
          heure: d.toISOString(),
          heureFormatee: formaterHeure(d.toISOString()),
          estime: true,
        });
      }
    }
  }

  return trains;
}

// Grille réelle mesurée, pas une formule — ne jamais extrapoler au-delà
// (un "21h45" fabriqué n'existe pas, trou entre 21h15 et 22h15).
const HORAIRES_RETOUR_SEMAINE = [
  [17, 15],
  [17, 45],
  [18, 15],
  [18, 30],
  [18, 45],
  [19, 15],
  [19, 45],
  [20, 15],
  [20, 45],
  [21, 15],
  [22, 15],
  [22, 45],
];

// Le week-end, fréquence réduite à un train par heure, à :15.
function creerTrainsRetourAttendus(borneMinMs, estWeekend) {
  const horaires = estWeekend
    ? Array.from({ length: 24 }, (_, h) => [h, 15])
    : HORAIRES_RETOUR_SEMAINE;

  const { year, month, day } = obtenirPartiesDateParis(new Date(borneMinMs));

  return horaires
    .map(([heure, minute]) => creerDateParis(year, month, day, heure, minute))
    .filter((d) => d.getTime() >= borneMinMs)
    .map((d) => ({
      heure: d.toISOString(),
      heureFormatee: formaterHeure(d.toISOString()),
      estime: true,
    }));
}

// Regroupe les variantes d'une même heure (:30/:38) pour l'effet horloge
// digitale côté vue, au lieu de les traiter comme des fenêtres séparées.
function grouperAllersParHeure(allers) {
  const groupes = new Map();
  for (const aller of allers) {
    const { year, month, day, hour } = obtenirPartiesDateParis(
      new Date(aller.heure),
    );
    const cle = `${year}-${month}-${day}-${hour}`;
    if (!groupes.has(cle)) groupes.set(cle, []);
    groupes.get(cle).push(aller);
  }
  return [...groupes.values()].map((groupe) =>
    [...groupe].sort((a, b) => new Date(a.heure) - new Date(b.heure)),
  );
}

// Le live (retards compris) a priorité sur un créneau attendu proche (10 min).
function fusionnerAvecAttendus(trainsLive, trainsAttendus) {
  const proches = (a, b) =>
    Math.abs(new Date(a.heure).getTime() - new Date(b.heure).getTime()) <=
    10 * MINUTE_EN_MS;

  const complements = trainsAttendus.filter(
    (attendu) => !trainsLive.some((live) => proches(live, attendu)),
  );

  return [...trainsLive, ...complements].sort(
    (a, b) => new Date(a.heure) - new Date(b.heure),
  );
}

export function construireTrajetsGym(
  departsAller,
  departsRetour,
  meteoMeaux = null,
  options = {},
) {
  const {
    scooterMinutes = 8,
    retourMinutes = 15,
    dureeMinGymMinutes = 60,
    dureeMaxGymMinutes = 120,
    heureMin = "17h20",
    // Ne pas couper à 20h30, un train de 20h38 peut encore permettre un
    // retour réel à 22h15 ou 22h45 (la grille des retours borne la fin utile).
    heureMax = "23h59",
    // Désactivé en démo, la fenêtre y est élargie à la journée entière.
    avecAttendus = true,
    // Heure prévue du seul train aller proposé (null pour tous).
    allerCible = null,
  } = options;

  const scooterMs = scooterMinutes * MINUTE_EN_MS;
  const retourMs = retourMinutes * MINUTE_EN_MS;
  const dureeMinGymMs = dureeMinGymMinutes * MINUTE_EN_MS;
  const borneMin = construireDateLocale(heureMin).getTime();
  const borneMax = construireDateLocale(heureMax).getTime();
  // Un aller déjà parti disparaît au prochain rafraîchissement (60s).
  const borneMinEffective = Math.max(borneMin, Date.now());

  const allersLive = departsAller.filter((train) => {
    const t = new Date(train.heure).getTime();
    return t >= borneMinEffective && t <= borneMax;
  });
  const allersAttendus = avecAttendus
    ? creerTrainsAttendus(borneMinEffective, borneMax, MINUTES_ALLER_ATTENDUES)
    : [];
  const cibleMs = allerCible ? construireDateLocale(allerCible).getTime() : null;
  const allersViables = fusionnerAvecAttendus(allersLive, allersAttendus).filter(
    (aller) =>
      cibleMs === null ||
      Math.abs(new Date(aller.heurePrevue ?? aller.heure).getTime() - cibleMs) < MINUTE_EN_MS,
  );

  const retoursAttendus = avecAttendus
    ? creerTrainsRetourAttendus(borneMin, estWeekendParis(new Date(borneMin)))
    : [];
  const retoursTries = fusionnerAvecAttendus(departsRetour, retoursAttendus);

  const allersParHeure = grouperAllersParHeure(allersViables);
  const groupes = [];

  for (const allersDuGroupe of allersParHeure) {
    const meteo = meteoAHeure(meteoMeaux, new Date(allersDuGroupe[0].heure));
    if (!meteo) continue;

    const sousCreneaux = [];

    // Produit cartésien, chaque aller de l'heure × chaque retour valide
    // dans la fourchette 1h-2h (pas un seul retour par aller).
    for (const aller of allersDuGroupe) {
      const arriveeGymMs = new Date(aller.heure).getTime() + scooterMs;
      const departMaisonMs = arrondirALaDizaineInferieure(
        new Date(new Date(aller.heure).getTime() - scooterMs),
      ).getTime();
      const depart = {
        heure: new Date(departMaisonMs).toISOString(),
        heureFormatee: formaterHeure(new Date(departMaisonMs).toISOString()),
        estime: aller.estime,
      };

      const departSallesVus = new Set();

      for (const retour of retoursTries) {
        const departSalleMsBrut = new Date(retour.heure).getTime() - retourMs;
        const dureeMinutes = Math.round(
          (departSalleMsBrut - arriveeGymMs) / MINUTE_EN_MS,
        );
        if (
          dureeMinutes < dureeMinGymMinutes ||
          dureeMinutes > dureeMaxGymMinutes
        ) {
          continue;
        }

        const departSalleMs = arrondirALaDizaineInferieure(
          new Date(departSalleMsBrut),
        ).getTime();
        if (departSallesVus.has(departSalleMs)) continue;
        departSallesVus.add(departSalleMs);

        sousCreneaux.push({
          aller,
          retour,
          depart,
          arriveeGymFormatee: formaterHeure(
            new Date(arriveeGymMs).toISOString(),
          ),
          departSalleHeure: new Date(departSalleMs).toISOString(),
          departSalleFormatee: formaterHeure(
            new Date(departSalleMs).toISOString(),
          ),
          dureeMinutes,
          dureeFormatee: formaterDureeGym(dureeMinutes),
          meteo,
          estime: Boolean(aller.estime || retour.estime),
          procheDuMax: dureeMinutes >= dureeMaxGymMinutes - 30,
        });
      }
    }

    if (sousCreneaux.length === 0) continue;
    // Dernier "quitter la salle" possible du groupe, sert de date
    // d'expiration à une sélection verrouillée côté client.
    const expirationMs = Math.max(
      ...sousCreneaux.map((s) => new Date(s.departSalleHeure).getTime()),
    );
    groupes.push({
      ...sousCreneaux[0],
      sousCreneaux,
      expirationHeure: new Date(expirationMs).toISOString(),
    });
  }

  groupes.sort((a, b) => {
    const scoreA = a.meteo?.score ?? 0;
    const scoreB = b.meteo?.score ?? 0;
    return scoreA - scoreB || new Date(a.aller.heure) - new Date(b.aller.heure);
  });

  return groupes;
}

// === Traduction météo & perturbations trafic ===

export function traduireCodeMeteo(code) {
  const descriptions = {
    0: "☀️ ensoleillé",
    1: "🌤️ peu nuageux",
    2: "⛅ partiellement nuageux",
    3: "☁️ couvert",
    45: "🌫️ brouillard",
    48: "🌫️❄️ brouillard givrant",
    51: "🌦️ bruine légère",
    53: "🌦️ bruine",
    55: "🌧️ bruine dense",
    61: "🌧️ pluie légère",
    63: "🌧️🌧️ pluie",
    65: "🌧️🌧️🌧️ forte pluie",
    71: "🌨️ neige légère",
    73: "🌨️🌨️ neige",
    75: "❄️❄️❄️ forte neige",
    80: "🌦️ averses légères",
    81: "🌧️ averses",
    82: "⛈️ fortes averses",
    95: "⛈️ orage",
    96: "⛈️🌨️ orage avec grêle",
    99: "⛈️⛈️ orage violent",
  };
  return descriptions[code] ?? "conditions variables";
}

// Retire l'emoji de tête de traduireCodeMeteo().
export function texteMeteo(code) {
  return traduireCodeMeteo(code).replace(/^\S+\s*/u, "");
}

// Formate une date IDFM (YYYYMMDDTHHMMSS) dans le fuseau de Paris.
export function formaterDatePerturbation(date) {
  if (!date) return null;

  const correspondance = date.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/);
  if (!correspondance) return date;

  const [, year, month, day, hour, minute] = correspondance.map(Number);
  return creerDateParis(year, month, day, hour, minute).toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

// Le terminus Paris-Est seul ne suffit pas à identifier cette branche.
const ARRETS_TRAJET = ["meaux", "trilport", "château-thierry", "la ferté-milon"];

function estActiveAujourdhui(periodes) {
  const aujourdhui = dateAujourdhuiParis().replace(/-/g, "");
  return periodes.some((p) => {
    const debut = p.begin?.slice(0, 8) ?? "00000000";
    const fin = p.end?.slice(0, 8) ?? "99999999";
    return debut <= aujourdhui && fin >= aujourdhui;
  });
}

function concerneTrajet(disruption) {
  const texte = JSON.stringify(disruption.impactedSections ?? []).toLowerCase();
  return ARRETS_TRAJET.some((arret) => texte.includes(arret));
}

function nettoyerNomArret(nom) {
  return nom?.replace(/\s*\(.*?\)/g, "").trim();
}
