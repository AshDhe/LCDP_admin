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

// La navigation et le titre appartiennent au gabarit ; les modules métier
// conservent leurs nœuds, identifiants, classes et éventuelles sous-sections.
const bandeaux = new WeakMap();
const montages = new WeakMap();

function urlEspace(espace, chemin) {
  const config = window.SITE_CONFIG || {};
  const nom = espace === "admin" ? "adminUrl" : espace === "objet" ? "objetUrl" : "publicUrl";
  const facade = espace === "admin" ? "LCDP_urlAdmin" : espace === "objet" ? "LCDP_urlObjet" : "LCDP_urlPublic";
  return typeof config[nom] === "function" ? config[nom](chemin) :
    typeof window[facade] === "function" ? window[facade](chemin) : chemin;
}

export function appliquerRoutesAdmin(racine) {
  racine.querySelectorAll("[data-site-href]").forEach(element => {
    const chemin = element.dataset.siteHref;
    if (chemin) element.setAttribute("href", urlEspace(element.dataset.space === "admin" ? "admin" : "public", chemin));
  });
  racine.querySelectorAll("[data-site-src]").forEach(element => {
    const chemin = String(element.dataset.siteSrc || "").replace(/^\/?OBJET\/?/, "/");
    if (chemin) element.setAttribute("src", urlEspace("objet", chemin));
  });
}

export function initialiserBandeauAdmin(doc = document) {
  const slot = doc.getElementById("lcdp-bandeau-slot") || doc.getElementById("bandeau");
  if (!slot) return Promise.reject(new Error("Emplacement du bandeau ADMIN absent."));
  if (bandeaux.has(slot)) return bandeaux.get(slot);
  const chargement = (async () => {
    const response = await fetch(urlEspace("admin", "/ESPACE-ADMIN/A_STRUCTURE/box-bandeau-nav-admin.html"), {
      credentials: "same-origin", cache: "no-cache", signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error("Bandeau ADMIN indisponible.");
    const template = doc.createElement("template");
    template.innerHTML = (await response.text()).trim();
    if (!template.content.querySelector("[data-lcdp-box-bandeau-nav]")) throw new Error("Structure du bandeau ADMIN incomplète.");
    appliquerRoutesAdmin(template.content);
    slot.replaceChildren(template.content);
    return slot;
  })().catch(error => { bandeaux.delete(slot); throw error; });
  bandeaux.set(slot, chargement);
  return chargement;
}

export function categoriePageAdmin(chemin) {
  const categorie = chemin.match(/^\/ESPACE-ADMIN\/([BCD]_[^/]+)\//i)?.[1]?.toUpperCase();
  return {"B_ADMIN":"admin","B_PARCS":"parcs","C_MEMBRES":"membres","D_COACHS":"coachs"}[categorie] || "";
}

export async function initialiserNavigationAdmin(chemin, doc = document) {
  const travaux = [initialiserBandeauAdmin(doc)];
  const slot = doc.getElementById("lcdp-menu-gauche-admin-slot");
  // L'accueil utilise les mêmes fragments et catégories avec son mode damier.
  if (slot && chemin !== "/ESPACE-ADMIN/accueil-admin.html") {
    const menu = window.LCDP_MENU_GAUCHE_ADMIN;
    if (!menu?.initialiser) throw new Error("Menu gauche ADMIN indisponible.");
    travaux.push(menu.initialiser({slotId: slot.id, categorieActive: categoriePageAdmin(chemin)}));
  }
  await Promise.all(travaux);
}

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
  if (montages.has(main)) {
    const montage = montages.get(main);
    if (montage.titre.parentElement !== main.firstElementChild ||
        montage.titre.parentElement.parentElement !== main ||
        montage.titre.hidden || montage.titre.parentElement.hidden) {
      throw new Error("Gabarit ADMIN incohérent.");
    }
    return montage;
  }
  const secours = titreDepuisMetadonnees(doc.title);
  if (!secours) throw new Error("Métadonnée de titre ADMIN absente.");
  const contenu = [...main.children];
  if (!contenu.length) throw new Error("Contenu du gabarit ADMIN absent.");
  const titresLocaux = [...main.querySelectorAll("h1")];
  if (titresLocaux.length > 1) throw new Error("Plusieurs titres principaux ADMIN : les titres métier doivent être des h2.");
  const entete = doc.createElement("header");
  entete.className = "lcdp-page-container";
  entete.setAttribute("data-lcdp-entete-page-admin", "");
  // Un h1 historique est adopté, et non dupliqué. Son identité DOM, ses classes
  // et son ID sont conservés pour les scripts et attributs ARIA existants.
  const titre = titresLocaux[0] || doc.createElement("h1");
  if (!titre.id) titre.id = "lcdp-titre-page-admin";
  titre.setAttribute("data-lcdp-titre-page-admin", "");
  titre.hidden = false;
  titre.textContent = String(titre.textContent || "").trim() || secours;
  entete.append(titre);
  contenu.forEach(element => {
    if (element !== titre) element.setAttribute("data-lcdp-contenu-page-admin", "");
  });
  main.prepend(entete);
  main.setAttribute("data-lcdp-gabarit-admin", "");
  main.setAttribute("aria-labelledby", titre.id);
  const actualisation = chemin === "/ESPACE-ADMIN/accueil-admin.html" ? Promise.resolve() :
    Promise.resolve().then(chargerCatalogue).then(slots => {
      const libelle = libellePageAdmin(slots, adresse, normaliserCheminPage);
      if (libelle && titre.isConnected) titre.textContent = libelle;
    }).catch(error => console.warn("Catalogue des titres ADMIN indisponible.", error));
  const montage = {titre, actualisation};
  montages.set(main, montage);
  return montage;
}
