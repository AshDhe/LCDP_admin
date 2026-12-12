// Gabarit transversal de l'espace ADMIN. Les modules métier conservent leurs
// conteneurs et leurs identifiants ; le titre appartient exclusivement au gabarit.
let catalogueEnCours;

export function estPageAdminInterieure(chemin) {
  return /^\/ESPACE-ADMIN\/(?!A_STRUCTURE\/)(?!connexion-admin\.html$)(?!activation-admin\.html$).+\.html$/i.test(chemin);
}

export function chargerCatalogueAdmin() {
  if (catalogueEnCours) return catalogueEnCours;
  catalogueEnCours = (async () => {
    const config = window.SITE_CONFIG || {};
    const endpoint = String(config.workerAdminDataUrl ||
      config.WORKER_ADMIN_DATA_URL || window.ADMIN_CONFIG?.API_ADMIN_DATA || "").replace(/\/+$/, "");
    if (!endpoint) throw new Error("Endpoint admin data non configuré.");
    const response = await fetch(endpoint + "/menu", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: { Accept: "application/json" }
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.success !== true) {
      throw new Error(data?.message || data?.detail || "Impossible de charger le menu admin.");
    }
    if (!Array.isArray(data.slots) || data.slots.length !== 192) {
      throw new Error("Le catalogue du menu ADMIN est indisponible.");
    }
    return data.slots;
  })().catch(error => {
    catalogueEnCours = undefined;
    throw error;
  });
  return catalogueEnCours;
}

export function libellePageAdmin(slots, adresse, normaliserCheminPage) {
  const courante = new URL(adresse);
  const chemin = normaliserCheminPage(courante.pathname);
  const correspondances = [];
  for (const slot of slots) {
    if (slot?.disponible !== true || typeof slot.href !== "string" ||
        !slot.href.startsWith("/ESPACE-ADMIN/") || !Array.isArray(slot.label)) continue;
    const cible = new URL(slot.href, courante.origin);
    if (normaliserCheminPage(cible.pathname) !== chemin) continue;
    const parametres = [...cible.searchParams];
    if (!parametres.every(([nom, valeur]) => courante.searchParams.getAll(nom).includes(valeur))) continue;
    const libelle = slot.label.map(ligne => String(ligne)).join(" ").trim();
    if (libelle) correspondances.push({libelle, precision: parametres.length});
  }
  const precision = Math.max(-1, ...correspondances.map(item => item.precision));
  const libelles = new Set(correspondances.filter(item => item.precision === precision).map(item => item.libelle));
  return libelles.size === 1 ? [...libelles][0] : "";
}

export function titreDepuisMetadonnees(titre) {
  return String(titre || "").replace(/\s*[-—]\s*(?:Administration\s*(?:[-—]\s*)?)?La Clé du Parc(?:,\s*administration)?\s*$/i, "").trim();
}

// Le gabarit est monté avant que le garde ne rende la main au module métier.
// Le titre est le premier élément du main, jamais dans un panneau fonctionnel.
export function monterGabaritPageAdmin({
  document: doc = document,
  adresse = window.location.href,
  normaliserCheminPage,
  chargerCatalogue = chargerCatalogueAdmin
}) {
  const chemin = normaliserCheminPage(new URL(adresse).pathname);
  if (!estPageAdminInterieure(chemin)) return null;
  const main = doc.getElementById("lcdp-main-admin");
  if (!main || main.tagName !== "MAIN") throw new Error("Racine du gabarit ADMIN absente.");
  if (main.hasAttribute("data-lcdp-gabarit-admin")) {
    const titre = doc.getElementById("lcdp-titre-page-admin");
    if (!titre || titre.parentElement !== main.firstElementChild ||
        titre.parentElement.parentElement !== main || titre.hidden || titre.parentElement.hidden) {
      throw new Error("Gabarit ADMIN incohérent.");
    }
    return {titre, actualisation: Promise.resolve()};
  }
  const secours = titreDepuisMetadonnees(doc.title);
  if (!secours) throw new Error("Métadonnée de titre ADMIN absente.");
  const contenu = [...main.children];
  if (!contenu.length) throw new Error("Contenu du gabarit ADMIN absent.");
  const entete = doc.createElement("header");
  entete.className = "lcdp-page-container";
  entete.setAttribute("data-lcdp-entete-page-admin", "");
  const titre = doc.createElement("h1");
  titre.id = "lcdp-titre-page-admin";
  titre.setAttribute("data-lcdp-titre-page-admin", "");
  titre.textContent = secours;
  entete.append(titre);
  // Les nœuds existants ne sont ni copiés ni déplacés : formulaires, tableaux,
  // navigation et dialogues conservent leurs références et leur CSS.
  contenu.forEach(element => element.setAttribute("data-lcdp-contenu-page-admin", ""));
  main.prepend(entete);
  main.setAttribute("data-lcdp-gabarit-admin", "");
  main.setAttribute("aria-labelledby", titre.id);
  const actualisation = chemin === "/ESPACE-ADMIN/accueil-admin.html" ? Promise.resolve() :
    Promise.resolve().then(chargerCatalogue).then(slots => {
      const libelle = libellePageAdmin(slots, adresse, normaliserCheminPage);
      if (libelle && titre.isConnected) titre.textContent = libelle;
    }).catch(error => console.warn("Catalogue des titres ADMIN indisponible.", error));
  return {titre, actualisation};
}
