export function retourConnexion(adresse) {
  if (typeof adresse !== "string" || !adresse.startsWith("/")) return "/";
  const origine = "http://cdt.local";
  if (!URL.canParse(adresse, origine)) return "/";
  const url = new URL(adresse, origine);
  if (url.origin !== origine) return "/";
  if (url.pathname === "/" || url.pathname === "/index.html") return "/" + url.search;
  if (/^\/energie(?:\/(?:chauffage|eau|releves|index\.html))?\/?$/.test(url.pathname)) {
    return url.pathname.replace(/\/index\.html$/, "") + url.search;
  }
  return "/";
}

const LOGO = `<rect x="30" y="30" width="60" height="60" fill="#24503B"/><path class="losange" d="M60 17.6 102.4 60 60 102.4 17.6 60Z" fill="#B8863B"/><g class="porte"><circle cx="60" cy="60" r="25" fill="#FBF5EC"/><path d="M49 78V60C49 52 54 46 60 42 66 46 71 52 71 60V78Z" fill="#6B4226"/></g>`;
const ICONE = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="16 16 88 88">${LOGO}</svg>`);

// Chow dort au repos et met environ cinq secondes à répondre : cette page le réveille avant d'y aller.
export function pageAttente(destination) {
  const adresse = destination.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f5f0e8">
<title>Family Hub</title>
<link rel="icon" type="image/svg+xml" href="${ICONE}">
<noscript><meta http-equiv="refresh" content="0;url=${adresse}"></noscript>
<style>
html, body { height: 100%; margin: 0; }
body { display: flex; align-items: center; justify-content: center; background: #f5f0e8 radial-gradient(ellipse at 82% 12%, #f8d7b8, transparent 52%); }
svg { width: 132px; height: 132px; }
.losange, .porte { transform-origin: 60px 60px; }
.losange { animation: etoile .6s cubic-bezier(.2, .8, .2, 1) both, tourne 1.8s 1s cubic-bezier(.77, 0, .175, 1) infinite; }
.porte { animation: porte .35s .36s cubic-bezier(.2, .8, .2, 1) both; }
@keyframes etoile { from { transform: rotate(-45deg); } to { transform: rotate(0deg); } }
@keyframes tourne { from { transform: rotate(0deg); } 70%, to { transform: rotate(90deg); } }
@keyframes porte { from { opacity: 0; transform: scale(.8); } to { opacity: 1; transform: scale(1); } }
@media (prefers-reduced-motion: reduce) { .losange, .porte { animation: none; } }
</style>
</head>
<body>
<svg viewBox="16 16 88 88" role="img" aria-label="Ouverture de Family Hub">${LOGO}</svg>
<a id="suite" href="${adresse}" hidden></a>
<script>
var suite = document.getElementById("suite").href;
var calme = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
var debut = Date.now(), parti = false;
// Safari fige l'animation au changement de page, alors on part quand le logo est droit.
function partir() {
  if (parti) return;
  parti = true;
  var passe = Date.now() - debut, tour = (passe - 1000) % 1800;
  var pause = calme ? 0 : passe < 1000 ? 1000 - passe : tour < 1300 ? 1300 - tour : 0;
  setTimeout(function () { location.replace(suite); }, pause);
}
var reveil = new Image();
reveil.onload = reveil.onerror = partir;
reveil.src = new URL(suite).origin + "/family-hub.svg?" + debut;
setTimeout(partir, 12000);
</script>
</body>
</html>`;
}
