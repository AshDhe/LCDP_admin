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
        const gabarit = await import("./gabarit-page-admin.js");
        window.LCDP_GABARIT_ADMIN = gabarit;
        const cheminPage = normaliserCheminPage(window.location.pathname);
        if (gabarit.estPageAdminInterieure(cheminPage)) {
          gabarit.monterGabaritPageAdmin({ normaliserCheminPage });
          await gabarit.initialiserNavigationAdmin(cheminPage);
        }
      } catch (error) {
        console.error("Gabarit ADMIN indisponible.", error);
        afficherAccesIndisponible("Le gabarit de cette page ADMIN est indisponible. Réessayez.");
        return false;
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
