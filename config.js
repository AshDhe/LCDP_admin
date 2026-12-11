(function () {
  "use strict";

  const host = window.location.hostname;

  const isGithub =
    host === "ashdhe.github.io" ||
    host === "huguespavret.github.io";

  const githubOwner = host === "huguespavret.github.io"
    ? "huguespavret"
    : "ashdhe";

  const CONFIG = {
    github: {
      publicBase: "https://" + githubOwner + ".github.io/LCDP_public",
      membreBase: "https://" + githubOwner + ".github.io/LCDP_membre",
      parcBase: "https://" + githubOwner + ".github.io/LCDP_parc",
      coachBase: "https://" + githubOwner + ".github.io/LCDP_coach",
      adminBase: "https://" + githubOwner + ".github.io/LCDP_admin"
    },

    production: {
      publicBase: "https://lacleduparc.fr",
      membreBase: "https://membre.lacleduparc.fr",
      parcBase: "https://parc.lacleduparc.fr",
      coachBase: "https://coach.lacleduparc.fr",
      adminBase: "https://admin.lacleduparc.fr"
    }
  };

  const active = isGithub ? CONFIG.github : CONFIG.production;

  const WORKERS = {
    logSessAdmin: "https://ad-log-sess-api.lacleduparc.fr",
    adminData: "https://admin-data-api.lacleduparc.fr",
    adminComptes: "https://admin-comptes-api.lacleduparc.fr",
    parcAdmin: "https://parc-admin-api.lacleduparc.fr",
    parcPlanning: "https://parc-planning-api.lacleduparc.fr",
    parcPlanningAdmin: "https://parc-planning-api.lacleduparc.fr",
    insertFamilleAdmin: "https://insert-famille-api.lacleduparc.fr",
    ajustFamilleAdmin: "https://ajust-famille-api.lacleduparc.fr",
    ajustCoachAdmin: "https://ajust-coach-api.lacleduparc.fr",
    ajustDuoAdmin: "https://ajust-duo-api.lacleduparc.fr",
    privatisationAdmin: "https://privatisation-api.lacleduparc.fr",

    creaParc: "https://crea-parc-api.lacleduparc.fr",
    dashboardParc: "https://dashboard-parc-api.lacleduparc.fr",
    dashboardCapacite: "https://dashboard-capacite-api.lacleduparc.fr",

    autocompleteParc: "https://autocomplete-parc-api.lacleduparc.fr",
    editingAdmin: "https://editing-admin-api.lacleduparc.fr",
    aboAdmin: "https://abo-admin-api.lacleduparc.fr",
    suiviPaiementsAdmin: "https://ad-suivi-paiements-api.lacleduparc.fr",
    laCleDuParc: "https://la-cle-du-parc-api.lacleduparc.fr"

  };

  function buildUrl(base, path) {
    return String(base || "").replace(/\/+$/, "") + "/" + String(path || "").replace(/^\/+/, "");
  }

  const objetBase = buildUrl(active.publicBase, "/OBJET");

  window.SITE_BASE = active.adminBase;

  window.SITE_CONFIG = {
    publicBaseUrl: active.publicBase,
    membreBaseUrl: active.membreBase,
    parcBaseUrl: active.parcBase,
    coachBaseUrl: active.coachBase,
    adminBaseUrl: active.adminBase,

    objetBaseUrl: objetBase,

    siteBase: active.adminBase,

    workerLogSessAdminUrl: WORKERS.logSessAdmin,
    workerAdminDataUrl: WORKERS.adminData,
    workerAdminComptesUrl: WORKERS.adminComptes,
    workerParcAdminUrl: WORKERS.parcAdmin,
    workerParcPlanningUrl: WORKERS.parcPlanning,
    workerParcPlanningAdminUrl: WORKERS.parcPlanningAdmin,
    workerInsertFamilleAdminUrl: WORKERS.insertFamilleAdmin,
    workerAjustFamilleAdminUrl: WORKERS.ajustFamilleAdmin,
    workerAjustCoachAdminUrl: WORKERS.ajustCoachAdmin,
    workerAjustDuoAdminUrl: WORKERS.ajustDuoAdmin,
    workerPrivatisationAdminUrl: WORKERS.privatisationAdmin,

    workerCreaParcUrl: WORKERS.creaParc,
    workerDashboardParcUrl: WORKERS.dashboardParc,
    workerDashboardCapaciteUrl: WORKERS.dashboardCapacite,

    workerAutocompleteParcUrl: WORKERS.autocompleteParc,
    workerEditingAdminUrl: WORKERS.editingAdmin,
    workerAboAdminUrl: WORKERS.aboAdmin,
    workerSuiviPaiementsAdminUrl: WORKERS.suiviPaiementsAdmin,
    workerLaCleDuParcUrl: WORKERS.laCleDuParc,
    WORKER_LA_CLE_DU_PARC_URL: WORKERS.laCleDuParc,

    PUBLIC_BASE: active.publicBase,
    MEMBRE_BASE: active.membreBase,
    PARC_BASE: active.parcBase,
    COACH_BASE: active.coachBase,
    ADMIN_BASE: active.adminBase,
    OBJET_BASE: objetBase,

    WORKER_LOG_SESS_ADMIN_URL: WORKERS.logSessAdmin,
    WORKER_ADMIN_DATA_URL: WORKERS.adminData,
    WORKER_ADMIN_COMPTES_URL: WORKERS.adminComptes,
    WORKER_PARC_ADMIN_URL: WORKERS.parcAdmin,
    WORKER_PARC_PLANNING_URL: WORKERS.parcPlanning,
    WORKER_PARC_PLANNING_ADMIN_URL: WORKERS.parcPlanningAdmin,
    WORKER_INSERT_FAMILLE_ADMIN_URL: WORKERS.insertFamilleAdmin,
    WORKER_AJUST_FAMILLE_ADMIN_URL: WORKERS.ajustFamilleAdmin,
    WORKER_AJUST_COACH_ADMIN_URL: WORKERS.ajustCoachAdmin,
    WORKER_AJUST_DUO_ADMIN_URL: WORKERS.ajustDuoAdmin,
    WORKER_PRIVATISATION_ADMIN_URL: WORKERS.privatisationAdmin,

    WORKER_CREA_PARC_URL: WORKERS.creaParc,
    WORKER_DASHBOARD_PARC_URL: WORKERS.dashboardParc,
    WORKER_DASHBOARD_CAPACITE_URL: WORKERS.dashboardCapacite,

    WORKER_AUTOCOMPLETE_PARC_URL: WORKERS.autocompleteParc,
    WORKER_EDITING_ADMIN_URL: WORKERS.editingAdmin,
    WORKER_ABO_ADMIN_URL: WORKERS.aboAdmin,
    WORKER_SUIVI_PAIEMENTS_ADMIN_URL: WORKERS.suiviPaiementsAdmin,

    publicUrl(path) {
      return buildUrl(active.publicBase, path);
    },

    membreUrl(path) {
      return buildUrl(active.membreBase, path);
    },

    parcUrl(path) {
      return buildUrl(active.parcBase, path);
    },

    coachUrl(path) {
      return buildUrl(active.coachBase, path);
    },

    adminUrl(path) {
      return buildUrl(active.adminBase, path);
    },

    objetUrl(path) {
      return buildUrl(objetBase, path);
    },

    apiUrl(workerSubdomain) {
      return "https://" + workerSubdomain + ".lacleduparc.fr";
    }
  };

  window.ADMIN_CONFIG = {
    ADMIN_BASE_URL: active.adminBase,

    API_LOG_SESS_AD: WORKERS.logSessAdmin,
    API_ADMIN_DATA: WORKERS.adminData,
    API_ADMIN_COMPTES: WORKERS.adminComptes,
    API_PARC_ADMIN: WORKERS.parcAdmin,
    API_PARC_PLANNING: WORKERS.parcPlanning,
    API_PARC_PLANNING_ADMIN: WORKERS.parcPlanningAdmin,
    API_INSERT_FAMILLE_ADMIN: WORKERS.insertFamilleAdmin,
    API_AJUST_FAMILLE_ADMIN: WORKERS.ajustFamilleAdmin,
    API_AJUST_COACH_ADMIN: WORKERS.ajustCoachAdmin,
    API_AJUST_DUO_ADMIN: WORKERS.ajustDuoAdmin,
    API_PRIVATISATION_ADMIN: WORKERS.privatisationAdmin,

    API_CREA_PARC: WORKERS.creaParc,
    API_DASHBOARD_PARC: WORKERS.dashboardParc,
    API_DASHBOARD_CAPACITE: WORKERS.dashboardCapacite,

    API_AUTOCOMPLETE_PARC: WORKERS.autocompleteParc,
    API_EDITING_ADMIN: WORKERS.editingAdmin,
    API_ABO_ADMIN: WORKERS.aboAdmin,
    API_SUIVI_PAIEMENTS_ADMIN: WORKERS.suiviPaiementsAdmin

  };
})();


// Contrôleur d’infobulles commun, sans style local ni duplication.
(() => {
  "use strict";
  if (window.LCDPInfobulles || document.querySelector("script[data-lcdp-infobulles]")) return;
  const script = document.createElement("script");
  script.src = window.SITE_CONFIG.objetUrl("/JSBASE/lcdp-tooltip.js");
  script.setAttribute("data-lcdp-infobulles", "");
  script.addEventListener("error", () => { script.remove(); console.error("Contrôleur d’infobulles indisponible."); }, {once:true});
  document.head.appendChild(script);
})();

// Retour contextuel : objet commun, URL canonique.
(() => {
  const script=document.createElement("script");
  script.src=window.SITE_CONFIG.objetUrl("/JSBASE/lcdp-navigation-retour.js");
  script.async=false;
  document.head.appendChild(script);
})();


// Point d’entrée unique des dialogues ADMIN (chargement à la demande).
(() => {
  "use strict";
  let chargement;
  function moteur() {
    if (window.LCDP_DIALOGUES_ADMIN_MOTEUR) return Promise.resolve(window.LCDP_DIALOGUES_ADMIN_MOTEUR);
    if (!chargement) chargement = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = window.SITE_CONFIG.adminUrl("/ESPACE-ADMIN/A_STRUCTURE/dialogues-admin.js");
      script.onload = () => window.LCDP_DIALOGUES_ADMIN_MOTEUR ? resolve(window.LCDP_DIALOGUES_ADMIN_MOTEUR) : reject(new Error("Contrôleur de dialogues incomplet."));
      script.onerror = () => { script.remove(); reject(new Error("Contrôleur de dialogues indisponible.")); };
      document.head.append(script);
    }).catch(e => { chargement = null; throw e; });
    return chargement;
  }
  async function appeler(action, message, ...args) {
    try { return await (await moteur())[action](message, ...args); }
    catch (e) {
      console.error(e);
      const note = document.createElement("p");
      note.className = "lcdp-box-formulaire__note";
      note.setAttribute("role","alert");
      note.textContent = (action === "informer" ? "" : "Action annulée. ") + String(message || e.message);
      (document.querySelector("main:not([hidden])") || document.body).prepend(note);
      return action === "saisir" ? null : false;
    }
  }
  window.LCDP_DIALOGUES_ADMIN = Object.freeze({
    confirmer: (message, options) => appeler("confirmer", message, options),
    informer: (message, options) => appeler("informer", message, options),
    saisir: (message, valeur, options) => appeler("saisir", message, valeur, options)
  });
})();
