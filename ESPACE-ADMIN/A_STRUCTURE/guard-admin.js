(() => {
  "use strict";

  const config = window.SITE_CONFIG || {};

  function nettoyerBaseUrl(value) {
    return String(value || "").replace(/\/+$/, "");
  }

  function construireUrlAdmin(path) {
    const valeur = String(path || "");

    if (typeof config.adminUrl === "function") {
      return config.adminUrl(valeur);
    }

    const base = nettoyerBaseUrl(
      config.adminBaseUrl ||
      config.ADMIN_BASE ||
      config.siteBase ||
      window.ADMIN_CONFIG?.ADMIN_BASE_URL ||
      ""
    );

    return base + "/" + valeur.replace(/^\/+/, "");
  }

  function normaliserCheminPage(pathname) {
    let chemin = String(pathname || "").trim();

    const marqueur = "/ESPACE-ADMIN/";
    const indexMarqueur = chemin.indexOf(marqueur);

    if (indexMarqueur >= 0) {
      chemin = chemin.slice(indexMarqueur);
    }

    chemin = "/" + chemin.replace(/^\/+/, "");
    chemin = chemin.replace(/\/{2,}/g, "/");

    if (chemin.length > 1) {
      chemin = chemin.replace(/\/+$/, "");
    }

    return chemin;
  }

  function endpointAutorisation() {
    return nettoyerBaseUrl(
      config.workerLogSessAdminUrl ||
      config.WORKER_LOG_SESS_ADMIN_URL ||
      window.ADMIN_CONFIG?.API_LOG_SESS_AD ||
      ""
    );
  }


  // Les intitulés proviennent du même catalogue serveur que le damier ADMIN.
  async function chargerBoutonsAdmin() {
    const endpoint = nettoyerBaseUrl(
      config.workerAdminDataUrl ||
      config.WORKER_ADMIN_DATA_URL ||
      window.ADMIN_CONFIG?.API_ADMIN_DATA ||
      ""
    );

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
  }

  function libellePageAdmin(slots, adresse) {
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
      if (libelle) correspondances.push({ libelle, precision: parametres.length });
    }

    const precision = Math.max(-1, ...correspondances.map(item => item.precision));
    const libelles = new Set(correspondances.filter(item => item.precision === precision).map(item => item.libelle));
    return libelles.size === 1 ? [...libelles][0] : "";
  }

  function afficherTitrePageAdmin() {
    const chemin = normaliserCheminPage(window.location.pathname);
    if (!/^\/ESPACE-ADMIN\/[BCD]_[^/]+\/[^/]+\.html$/i.test(chemin)) return;
    const main = document.getElementById("lcdp-main-admin");
    const titreHtml = main?.querySelector("[data-lcdp-titre-page-admin]");
    const estDansPanneauMasque = element => {
      for (let noeud = element; noeud && noeud !== main; noeud = noeud.parentElement) {
        if (noeud.hidden) return true;
      }
      return false;
    };
    const contenu = (titreHtml && !estDansPanneauMasque(titreHtml) ? titreHtml.parentElement : null) ||
      [...(main?.querySelectorAll(".lcdp-admin-page-content") || [])]
        .find(element => !estDansPanneauMasque(element)) ||
      main?.querySelector(".lcdp-page-container");
    if (!contenu) return;

    const titreSecours = document.title
      .replace(/\s*[-—]\s*(?:Administration\s*(?:[-—]\s*)?)?La Clé du Parc\s*$/i, "")
      .trim();
    const premier = contenu.firstElementChild;
    const candidat = premier?.matches("h1") ? premier :
      premier?.matches("header") ? premier.querySelector("h1") : null;
    // Un titre de rubrique dynamique ou situé dans un panneau masquable reste intact.
    // Le titre HTML de secours existe dès le chargement, même si le script est en cache.
    // Le catalogue du damier reste la source de l'intitulé de référence.
    let titre = contenu.querySelector("[data-lcdp-titre-page-admin]") ||
      (candidat && !candidat.id && !candidat.hidden && !candidat.children.length
        ? candidat : null);

    if (!titre) {
      titre = document.createElement("h1");
      titre.textContent = titreSecours;
      contenu.prepend(titre);
    } else if (!titre.textContent.trim()) {
      titre.textContent = titreSecours;
    }
    titre.setAttribute("data-lcdp-titre-page-admin", "");

    // Un échec du catalogue ne bloque ni l'accès ni le fonctionnement de la page.
    chargerBoutonsAdmin().then(slots => {
      const libelle = libellePageAdmin(slots, window.location.href);
      if (libelle && titre.isConnected) titre.textContent = libelle;
    }).catch(error => console.warn("Titre de page ADMIN : catalogue indisponible.", error));
  }

  function retourSession(){
    const u=new URL(window.location.href);
    const chemin=normaliserCheminPage(u.pathname);
    if(!/^\/ESPACE-ADMIN\/.*\.html$/i.test(chemin)||/\/(?:connexion|activation)-admin\.html$/i.test(chemin))return "";
    if([...u.searchParams.keys()].some(k=>/token|secret|password|session/i.test(k)))return "";
    u.hash="";
    return u.href;
  }

  function afficherAccesIndisponible(message){
    window.LCDP_ADMIN_AUTORISATION=null;
    const main=document.getElementById("lcdp-main-admin");
    if(main)main.hidden=true;
    document.getElementById("lcdp-garde-admin-message")?.remove();
    const zone=document.createElement("section");zone.id="lcdp-garde-admin-message";zone.className="lcdp-page-container";
    const p=document.createElement("p");p.setAttribute("role","alert");p.textContent=message;
    const retour=document.createElement("button");retour.type="button";retour.className="lcdp-button lcdp-button-secondary";retour.textContent="Retour";
    retour.addEventListener("click",()=>{const destination=construireUrlAdmin("/ESPACE-ADMIN/accueil-admin.html");if(!window.LCDP_NAVIGATION_RETOUR?.retourner(destination))window.location.assign(destination);});
    const retry=document.createElement("button");retry.type="button";retry.className="lcdp-button lcdp-button-secondary";retry.textContent="Réessayer";retry.addEventListener("click",()=>window.location.reload());
    zone.append(p,retour,retry);
    if(main)main.before(zone);else document.body.append(zone);
  }

  function redirigerConnexion(reason) {
    const url = new URL(
      construireUrlAdmin("/ESPACE-ADMIN/connexion-admin.html")
    );

    if (reason) {
      url.searchParams.set("reason", reason);
    }

    const retour=retourSession();
    if(retour)url.searchParams.set("retour",retour);
    window.location.replace(url.toString());
  }

  async function verifierAccesPageAdmin(options = {}) {
    const endpoint = endpointAutorisation();

    if (!endpoint) {
      redirigerConnexion("configuration");
      return false;
    }

    const chemin = normaliserCheminPage(
      options.path || window.location.pathname
    );

    try {
      const response = await fetch(
        endpoint + "/authorize?path=" + encodeURIComponent(chemin),
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
          headers: {
            "Accept": "application/json"
          }
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok || !data || data.success !== true) {
        const reason = response.status === 403
          ? "acces-refuse"
          : "session";

        if (response.status === 401) redirigerConnexion(reason);
        else afficherAccesIndisponible(response.status===403?"Vous ne disposez pas des droits nécessaires pour cette page.":"Le contrôle d’accès administrateur est indisponible. Réessayez.");
        return false;
      }

      window.LCDP_ADMIN_AUTORISATION = Object.freeze({
        sessionId: data.sessionId,
        admin: data.admin,
        route: data.route,
        permission: data.permission
      });

      try {
        afficherTitrePageAdmin();
      } catch (error) {
        console.warn("Titre de page ADMIN indisponible.", error);
      }
      return true;
    } catch (error) {
      console.error("Erreur garde admin :", error);
      afficherAccesIndisponible("Le contrôle d’accès administrateur est indisponible. Réessayez.");
      return false;
    }
  }

  window.LCDP_GUARD_ADMIN = Object.freeze({
    verifierAccesPageAdmin,
    normaliserCheminPage,
    redirigerConnexion
  });
})();
