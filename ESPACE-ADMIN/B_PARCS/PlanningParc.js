(() => {
  "use strict";

  const config = window.SITE_CONFIG || {};
  const TABLE_SLOT_ID = "lcdp-planning-parc-table-slot";
  const RESOURCE_CODE = "parcs-planning-lecture";

  let templateJourMois = null;
  let templateHeureJour = null;
  let planningOuvert = null;
  let avecOuverturesSeulement = true;
  let categorieSelectionnee = "total";
  const moisSelectionne = (() => {
    const parties = new Intl.DateTimeFormat("en-CA", {timeZone:"Europe/Paris",year:"numeric",month:"2-digit"}).formatToParts(new Date());
    return {annee:Number(parties.find(p=>p.type==="year").value),mois:Number(parties.find(p=>p.type==="month").value)};
  })();
  function cleMoisSelectionne() { return String(moisSelectionne.annee)+"-"+String(moisSelectionne.mois).padStart(2,"0"); }
  function initialiserNavigationMois() {
    const precedent=document.querySelector("[data-planning-mois-prev]");
    const suivant=document.querySelector("[data-planning-mois-next]");
    const titre=document.querySelector("[data-planning-mois-label]");
    const actualiser=()=> { titre.textContent=new Intl.DateTimeFormat("fr-FR",{month:"long",year:"numeric"}).format(new Date(moisSelectionne.annee,moisSelectionne.mois-1,1)); };
    const changer=async(delta)=> {
      const date=new Date(moisSelectionne.annee,moisSelectionne.mois-1+delta,1);
      moisSelectionne.annee=date.getFullYear();moisSelectionne.mois=date.getMonth()+1;
      actualiser();precedent.disabled=true;suivant.disabled=true;
      try { await window.LCDP_TABLE_LECTURE_ADMIN.premierePage(TABLE_SLOT_ID); }
      finally {precedent.disabled=false;suivant.disabled=false;}
    };
    precedent.addEventListener("click",()=>changer(-1).catch(console.error));
    suivant.addEventListener("click",()=>changer(1).catch(console.error));
    actualiser();
  }


  function urlAdmin(path) {
    return typeof window.LCDP_urlAdmin === "function"
      ? window.LCDP_urlAdmin(path)
      : path;
  }

  function urlPublic(path) {
    return typeof window.LCDP_urlPublic === "function"
      ? window.LCDP_urlPublic(path)
      : path;
  }

  function urlObjet(path) {
    return typeof window.LCDP_urlObjet === "function"
      ? window.LCDP_urlObjet(path)
      : path;
  }

  function endpointAdminData() {
    const configure =
      config.workerAdminDataUrl ||
      config.WORKER_ADMIN_DATA_URL ||
      window.ADMIN_CONFIG?.API_ADMIN_DATA ||
      "";

    if (configure) {
      return String(configure).replace(/\/+$/, "");
    }

    if (typeof config.apiUrl === "function") {
      return String(
        config.apiUrl("admin-data-api")
      ).replace(/\/+$/, "");
    }

    return "https://admin-data-api.lacleduparc.fr";
  }

  function appliquerRoutes(racine = document) {
    racine.querySelectorAll("[data-site-href]").forEach((element) => {
      const path = element.dataset.siteHref || "";
      const space = element.dataset.space || "public";

      element.setAttribute(
        "href",
        space === "admin" ? urlAdmin(path) : urlPublic(path)
      );
    });

    racine.querySelectorAll("[data-site-src]").forEach((element) => {
      const path = String(element.dataset.siteSrc || "")
        .replace(/^\/?OBJET\/?/, "/");

      element.setAttribute("src", urlObjet(path));
    });
  }

  async function chargerFragment(url, libelle) {
    const response = await fetch(url, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-cache"
    });

    if (!response.ok) {
      throw new Error(libelle + " introuvable.");
    }

    const template = document.createElement("template");
    template.innerHTML = (await response.text()).trim();

    return template.content.cloneNode(true);
  }

  function chargerFragmentAdmin(path) {
    return chargerFragment(
      urlAdmin(path),
      "Fragment ADMIN " + path
    );
  }

  function chargerFragmentObjet(path) {
    if (path === "/HTMLBASE/02-alerte.html") {
      return chargerFragment(urlObjet(path), "Fragment OBJET " + path)
        .catch(() => {
          const template = document.createElement("template");
          template.innerHTML = `<div class="lcdp-box-alerte" role="alertdialog" aria-modal="true" data-lcdp-box-alerte>
            <div class="lcdp-box-alerte__card">
              <button class="lcdp-box-alerte__close" type="button" aria-label="Fermer" data-lcdp-alerte-close>×</button>
              <p class="lcdp-box-alerte__message" data-lcdp-alerte-message></p>
              <button class="lcdp-button lcdp-button-primary" type="button" data-lcdp-alerte-ok>OK</button>
            </div>
          </div>`;
          return template.content.cloneNode(true);
        });
    }
    return chargerFragment(
      urlObjet(path),
      "Fragment OBJET " + path
    );
  }

  function chargerScriptUneFois(src, attribut, valeur) {
    if (document.querySelector(`script[${attribut}="${valeur}"]`)) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.defer = true;
      script.setAttribute(attribut, valeur);
      script.onload = resolve;
      script.onerror = () => reject(
        new Error("Script introuvable : " + valeur)
      );
      document.body.appendChild(script);
    });
  }

  function chargerScriptAdminUneFois(path) {
    return chargerScriptUneFois(
      urlAdmin(path),
      "data-lcdp-script-admin",
      path
    );
  }

  function chargerScriptPublicUneFois(path) {
    return chargerScriptUneFois(
      urlPublic(path),
      "data-lcdp-script-public",
      path
    );
  }

  async function initialiserBandeau() {
    return window.LCDP_GABARIT_ADMIN.initialiserBandeauAdmin();
  }

  async function initialiserMenuGauche() {
    const moduleMenu = window.LCDP_MENU_GAUCHE_ADMIN;

    if (!moduleMenu || typeof moduleMenu.initialiser !== "function") {
      throw new Error("Menu gauche admin centralisé indisponible.");
    }

    await moduleMenu.initialiser({
      slotId: "lcdp-menu-gauche-admin-slot",
      categorieActive: "parcs"
    });
  }

  async function initialiserTable() {
    const slot = document.getElementById(TABLE_SLOT_ID);

    if (!slot) {
      throw new Error("Slot de la table Planning Parc introuvable.");
    }

    slot.innerHTML = "";
    slot.appendChild(
      await chargerFragmentAdmin(
        "/ESPACE-ADMIN/A_STRUCTURE/table-lecture-admin.html"
      )
    );

    await chargerScriptAdminUneFois(
      "/ESPACE-ADMIN/A_STRUCTURE/table-lecture-admin.js"
    );

    const table = window.LCDP_TABLE_LECTURE_ADMIN;

    if (!table || typeof table.initialiser !== "function") {
      throw new Error("Objet table lecture admin indisponible.");
    }

    await chargerScriptUneFois(urlObjet("/JSBASE/07-diginum.js"), "data-lcdp-script-objet", "diginum");
    const sessionId = window.LCDP_ADMIN_AUTORISATION?.sessionId;
    const storageKey = "lcdp-planning-parc-filtres";
    let initialFilters = { statut: "enligne" };
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (sessionId && saved?.sessionId === sessionId) initialFilters = saved.filters || initialFilters;
      else localStorage.removeItem(storageKey);
    } catch (_) {}
    await table.initialiser({
      initialFilters,
      multipleFilterColumns: ["dptmt"],
      onFiltersChange: filters => {
        if (sessionId) {
          try { localStorage.setItem(storageKey, JSON.stringify({ sessionId, filters })); } catch (_) {}
        }
      },
          filterOpeners: {
            dptmt: () => window.LCDP_diginum.ouvrir({
              titre: "Ajouter un département",
              placeholder: "exemple 08",
              longueurMax: 3,
              autoValider: code => (code.length === 2 && !code.startsWith("97")) ||
                (code.length === 3 && code.startsWith("97")),
              verifier: code => /^(?:0[1-9]|1[0-9]|2[1-9]|[3-8][0-9]|9[0-5]|97[1-6])$/.test(code)
                ? null : "Code de département invalide. Exemple : 08."
            })
          },
          filterOptions: {
            statut: [
              { value: "", label: "Tous" },
              { value: "1-basebrute", label: "1-basebrute" },
              { value: "2-aqualifier", label: "2-aqualifier" },
              { value: "2-ademarcher", label: "2-ademarcher" },
              { value: "3-nonqualifié", label: "3-nonqualifié" },
              { value: "3-encours", label: "3-encours" },
              { value: "3-refus", label: "3-refus" },
              { value: "prepa", label: "prepa" },
              { value: "enligne", label: "enligne" },
              { value: "horsligne", label: "horsligne" }
            ]
          },

      slotId: TABLE_SLOT_ID,
      endpoint: endpointAdminData(),
      resource: RESOURCE_CODE,
      extraParams: () => ({ categorie: categorieSelectionnee, mois: cleMoisSelectionne(), avec_ouvertures: avecOuverturesSeulement ? "1" : "0" }),
      interactiveColumns: ["nom"],
      onCellActivate: ({ row }) => {
        ouvrirPlanningParc(row).catch(console.error);
      }
    });
    const tableau = slot.querySelector(".lcdp-table-lecture-admin__table");
    if (tableau) tableau.dataset.lcdpFrozenColumns = "2";
  }

  async function initialiserObjetsPlanning() {
    await chargerScriptPublicUneFois(
      "/ESPACE-PUBLIC/fiche-parc.js"
    );

    if (
      !window.LCDP_FicheParc ||
      typeof window.LCDP_FicheParc.rendrePlanningDansConteneur !==
        "function"
    ) {
      throw new Error("Constructeur du planning du parc indisponible.");
    }

    const [fragmentJour, fragmentHeure] = await Promise.all([
      chargerFragmentObjet(
        "/HTMLBASE/04-card-jour-in-calendrier-mois.html"
      ),
      chargerFragmentObjet(
        "/HTMLBASE/04-card-heure-in-calendrier-jour.html"
      )
    ]);

    templateJourMois = fragmentJour.querySelector(
      "[data-lcdp-card-jour-mois]"
    );
    templateHeureJour = fragmentHeure.querySelector(
      "[data-lcdp-card-heure-jour]"
    );

    if (!templateJourMois || !templateHeureJour) {
      throw new Error("Templates du planning introuvables.");
    }
  }

  async function ouvrirPlanningParc(row) {
    const idparc = String(row?.idparc || "").trim();
    const nom = String(row?.nom || "Parc").trim() || "Parc";
    const dptmt = String(row?.dptmt || "").trim();
    if (!idparc) throw new Error("Identifiant du parc absent de la ligne.");

    fermerPlanningParc();
    const slot = document.getElementById("lcdp-lightbox-slot");
    if (!slot) throw new Error("Slot du planning introuvable.");

    // Le calendrier commun est lui-même le dialogue. Ne pas l'imbriquer dans un Shift Fiche Parc.
    const contenu = document.createElement("div");
    const focusInitial = document.activeElement;
    const fermer = () => {
      if (planningOuvert?.contenu === contenu) fermerPlanningParc();
    };
    const gererEchap = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        fermer();
      }
    };
    contenu.addEventListener("click", (event) => {
      if (event.target.matches("[data-lcdp-box-calendrier-mois]") &&
          !contenu.querySelector(".lcdp-fiche-parc__planning-jour-overlay")) {
        fermer();
      }
    });
    document.addEventListener("keydown", gererEchap);
    planningOuvert = { contenu, gererEchap, focusInitial };
    slot.replaceChildren(contenu);

    try {
      await window.LCDP_FicheParc.rendrePlanningDansConteneur(
        contenu,
        { idparc, nom, dptmt },
        {
          modeUsage: "consultation-admin",
          chargerFragmentObjet,
          construireUrlObjet: urlObjet,
          appliquerRoutes,
          templateJourMois,
          templateHeureJour,
          chargerDroitsPlanning,
          chargerPlanningMois,
          chargerPlanningJour,
          onFermerPlanning: fermer,
          onInformation: (message) => afficherMessagePlanning(contenu, message),
          onErreur: (message) => afficherMessagePlanning(contenu, message),
          onRetourPresentation: () => {},
          onPartager: () => {},
          onReserver: () => {}
        }
      );
      if (planningOuvert?.contenu === contenu) {
        contenu.querySelector("[data-lcdp-calendrier-mois-close]")?.focus({preventScroll: true});
      }
    } catch (error) {
      await afficherMessagePlanning(contenu, String(error?.message || error || "Impossible de charger le planning."));
      throw error;
    }
  }

  function fermerPlanningParc() {
    const ancien = planningOuvert;
    if (!ancien) return;
    ancien.contenu.querySelector(".lcdp-fiche-parc__planning-jour-overlay")?._lcdpFermerJour?.();
    document.removeEventListener("keydown", ancien.gererEchap);
    planningOuvert = null;
    ancien.contenu.remove();
    if (ancien.focusInitial?.isConnected) ancien.focusInitial.focus({preventScroll: true});
  }

  async function afficherMessagePlanning(contenu, message) {
    if (planningOuvert?.contenu !== contenu) return;
    const zone = contenu.querySelector("[data-lcdp-calendrier-mois-message]");
    if (zone) {
      zone.textContent = String(message || "");
      zone.hidden = false;
      return;
    }
    const fragment = await chargerFragmentObjet("/HTMLBASE/02-alerte.html");
    if (planningOuvert?.contenu !== contenu) return;
    const alerte = fragment.querySelector("[data-lcdp-box-alerte]");
    const texte = alerte?.querySelector("[data-lcdp-alerte-message]");
    if (!alerte || !texte) throw new Error(String(message || "Planning indisponible."));
    texte.textContent = String(message || "");
    alerte.hidden = false;
    alerte.querySelectorAll("[data-lcdp-alerte-close], [data-lcdp-alerte-ok]").forEach(
      bouton => bouton.addEventListener("click", fermerPlanningParc)
    );
    contenu.replaceChildren(alerte);
  }

  async function chargerDroitsPlanning(parc) {
    const data = await lireApiPlanning(
      "/droits-planning?idparc=" +
      encodeURIComponent(String(parc?.idparc || ""))
    );

    return data.droitsPlanning;
  }

  async function chargerPlanningMois(etatPlanning) {
    const idparc = String(
      etatPlanning?.parc?.idparc || ""
    ).trim();
    const data = await lireApiPlanning(
      "/planning-parc-mois?idparc=" +
      encodeURIComponent(idparc) +
      "&annee=" +
      encodeURIComponent(String(etatPlanning.annee)) +
      "&mois=" +
      encodeURIComponent(String(etatPlanning.mois))
    );

    return Array.isArray(data.planning)
      ? data.planning
      : [];
  }

  async function chargerPlanningJour(etatPlanning, dateIso) {
    const idparc = String(
      etatPlanning?.parc?.idparc || ""
    ).trim();
    const data = await lireApiPlanning(
      "/planning-parc-jour?idparc=" +
      encodeURIComponent(idparc) +
      "&date=" +
      encodeURIComponent(dateIso)
    );

    return data.jour || {
      date: dateIso,
      ouvert: false,
      segments: []
    };
  }

  async function lireApiPlanning(path) {
    const endpoint = endpointAdminData();

    if (!endpoint) {
      throw new Error("Le service Admin Data n’est pas configuré.");
    }

    const response = await fetch(endpoint + path, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: {
        Accept: "application/json"
      }
    });
    const data = await response.json().catch(() => null);

    if (response.status === 401 || response.status === 403) {
      redirigerConnexion();
      throw new Error("Session administrateur inactive.");
    }

    if (
      !response.ok ||
      !data ||
      (data.success !== true && data.ok !== true)
    ) {
      throw new Error(
        data?.message ||
        data?.detail ||
        "Impossible de lire le planning du parc."
      );
    }

    return data;
  }

  function redirigerConnexion() {
    const path = "/ESPACE-ADMIN/connexion-admin.html";

    window.location.replace(
      typeof config.adminUrl === "function"
        ? config.adminUrl(path)
        : urlAdmin(path)
    );
  }

  async function verifierAcces() {
    const guard = window.LCDP_GUARD_ADMIN;

    if (!guard || typeof guard.verifierAccesPageAdmin !== "function") {
      throw new Error("Garde admin centralisé indisponible.");
    }

    return guard.verifierAccesPageAdmin();
  }

  async function initialiserPage() {
    const autorise = await verifierAcces();

    if (!autorise) return;

    await Promise.all([
      initialiserBandeau(),
      initialiserMenuGauche(),
      initialiserObjetsPlanning()
    ]);

    initialiserNavigationMois();
    document.querySelectorAll("[data-planning-categorie]").forEach(bouton => {
      bouton.addEventListener("click", async () => {
        const categorie = bouton.dataset.planningCategorie;
        if (categorie === categorieSelectionnee) return;
        categorieSelectionnee = categorie;
        document.querySelectorAll("[data-planning-categorie]").forEach(b => {
          const actif = b.dataset.planningCategorie === categorie;
          b.setAttribute("aria-pressed", String(actif));
          b.classList.toggle("lcdp-button--foret", actif);
          b.classList.toggle("lcdp-button--neutre", !actif);
        });
        await window.LCDP_TABLE_LECTURE_ADMIN.premierePage(TABLE_SLOT_ID);
      });
    });
    const filtreOuvertures = document.querySelector("[data-planning-avec-ouvertures]");
    filtreOuvertures?.addEventListener("change", async () => {
      avecOuverturesSeulement = Boolean(filtreOuvertures.checked);
      await window.LCDP_TABLE_LECTURE_ADMIN.premierePage(TABLE_SLOT_ID);
    });
    await initialiserTable();

    const main = document.getElementById("lcdp-main-admin");

    if (main) {
      main.hidden = false;
    }
  }

  initialiserPage().catch((error) => {
    console.error("Erreur Planning Parc admin :", error);
  });
})();
