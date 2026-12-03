// Les routes de connexion sont communes au site, les autres appartiennent à Énergie.
export async function appeler(chemin, methode = "GET", corps) {
  const adresse = chemin.startsWith("/") ? chemin : `/energie/api/${chemin}`;
  let reponse;
  try {
    reponse = await fetch(adresse, { method: methode, headers: corps && { "Content-Type": "application/json" }, body: corps && JSON.stringify(corps) });
  } catch {
    throw new Error("Connexion instable, réessayer");
  }
  const donnees = await reponse.json().catch(() => ({}));
  if (!reponse.ok) throw Object.assign(new Error(donnees.erreur ?? "Une erreur est survenue, réessayer"), { champ: donnees.champ, statut: reponse.status });
  return donnees;
}
