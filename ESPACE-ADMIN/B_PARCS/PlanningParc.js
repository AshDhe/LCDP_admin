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
      // Même commande de position des colonnes que dans Base Parc.
      reorderableColumns: true,
      pageSize: 100,
      columnLabels: {
        dptmt: "Département",
        nom: "Nom du parc",
        statut: "Statut",
        plage1: "Plage 1 (6h–10h)",
        plage2: "Plage 2 (10h–13h)",
        plage3: "Plage 3 (13h–17h)",
        plage4: "Plage 4 (17h–21h)",
        plage5: "Plage 5 (21h–2h)",
        total_plages: "Total plages ouvertes",
        taux_ouverture: "Taux d’ouverture P2–P3 (%)",
        datemajhoraire: "Date MAJ synthèse"
      },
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
    await Promise.all([
      chargerScriptUneFois(urlObjet("/JSBASE/04-planning-presentation.js"), "data-lcdp-script-objet", "planning-presentation"),
      chargerScriptUneFois(urlObjet("/JSBASE/03-formulaire.js"), "data-lcdp-script-objet", "formulaire"),
      chargerScriptUneFois(urlObjet("/JSBASE/03-galerie.js"), "data-lcdp-script-objet", "galerie")
    ]);
    if (!window.LCDP_PlanningPresentation || !window.LCDP_rendreZoneRepliable) {
      throw new Error("Objets de présentation PLANIFIER indisponibles.");
    }
    const [fragmentJour, fragmentHeure] = await Promise.all([
      chargerFragmentObjet("/HTMLBASE/04-card-jour-in-calendrier-mois.html"),
      chargerFragmentObjet("/HTMLBASE/04-card-heure-in-calendrier-jour.html")
    ]);
    templateJourMois = fragmentJour.querySelector("[data-lcdp-card-jour-mois]");
    templateHeureJour = fragmentHeure.querySelector("[data-lcdp-card-heure-jour]");
    if (!templateJourMois || !templateHeureJour) throw new Error("Templates PLANIFIER introuvables.");
  }

  const classesCssPlanifier = "c085 c034 c037 c046 c075 c076 c077 c033 c036 c066 c071";
  const presentation = () => window.LCDP_PlanningPresentation;
  const dateIsoParis = () => new Intl.DateTimeFormat("en-CA", { timeZone:"Europe/Paris", year:"numeric", month:"2-digit", day:"2-digit" }).format(new Date());
  const moisValide = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ""));
  function decalerMois(mois, delta) {
    const [a,m] = mois.split("-").map(Number);
    const date = new Date(Date.UTC(a,m-1+delta,1));
    return date.toISOString().slice(0,7);
  }
  function decalerJour(date, delta) {
    const d = new Date(date+"T12:00:00Z");
    d.setUTCDate(d.getUTCDate()+delta);
    return d.toISOString().slice(0,10);
  }
  function element(tag, classes, texte) {
    const n = document.createElement(tag);
    if (classes) n.className = classes;
    if (texte !== undefined) n.textContent = texte;
    return n;
  }

  // Les anciennes couleurs peuvent encore être fournies par Admin Data.
  // Les catégories explicites sont prioritaires ; sinon reprendre la légende historique documentée.
  function normaliserAutorisations(plage) {
    if (!plage || Array.isArray(plage.categories)) return plage;
    const correspondance = {"bleu-fonce":["DUO"], "violet":["COACH"], "orange-fonce":["FAMILLE"],
      "bleu-clair":["DUO","COACH"], "orange-clair":["DUO","COACH","FAMILLE"]};
    const couleurs = Array.isArray(plage.couleurs) ? plage.couleurs : [plage.couleur];
    const codes = couleurs.map(c => String(c || "").trim().toLowerCase().replaceAll("_","-"));
    if (!codes.length || codes.some(c => !correspondance[c])) return plage;
    return {...plage, categories:[...new Set(codes.flatMap(c => correspondance[c]))]};
  }

  function construireEntetePlanning(parc, boutonFermer, estJour) {
    const entete = element("header", estJour ? "lcdp-planifier-entete-photo" : "lcdp-page-header");
    const titre = element("h2", "lcdp-boxtext__title lcdp-boxtext__title--center lcdp-planifier-titre-page", "PLANIFIER");
    const statut = element("p", "lcdp-mention-connexion", "CONSULTATION ADMIN");
    if (estJour) statut.classList.add("lcdp-planifier-jour-statut");
    const ligne = element("div", "lcdp-planifier-ligne-parc lcdp-planifier-actions-filtres");
    const nom = presentation().nomParcAvecDepartementPlanifier(parc);
    ligne.append(element("p","lcdp-planifier-parc-en-tete",window.LCDP_nomParcPhoto ? window.LCDP_nomParcPhoto(nom) : nom));
    presentation().composerEntetePhotoPlanning(entete,titre,statut,ligne,boutonFermer,urlObjet)(parc);
    return entete;
  }

  async function construireFiltres(etat, entete, estJour = false) {
    const fragment = await chargerFragmentObjet("/HTMLBASE/04-legende.html");
    const {legende,contenuLegende,titreFiltres} = presentation().construireFiltresInvites(fragment,etat.filtres,()=>actualiserFiltres(etat));
    presentation().relierLabelFiltresPlanifier(titreFiltres,window.LCDP_rendreZoneRepliable(contenuLegende,titreFiltres,{deployee:true,libelle:"les filtres"}));
    entete.classList.add("lcdp-planifier-entete-avec-parc");
    if(estJour)entete.classList.add("lcdp-planifier-entete-jour");
    entete.prepend(legende);
    return entete;
  }

  function appliquerFiltrePlage(etat, slot, autorisation) {
    slot.classList.toggle("lcdp-planifier-plage--masquee",autorisation!=="duo"&&!etat.filtres.has(autorisation));
  }
  function actualiserFiltres(etat) {
    etat.contenu.querySelectorAll(".lcdp-planifier-filtre-categorie__input").forEach(i=>i.checked=i.value==="duo"||etat.filtres.has(i.value));
    etat.mensuel.querySelectorAll("[data-lcdp-card-jour-mois-slot][data-autorisation]").forEach(s=>appliquerFiltrePlage(etat,s,s.dataset.autorisation));
    etat.journalier.querySelectorAll("[data-lcdp-planifier-autorisation-jour]").forEach(c=>{
      const a=c.dataset.lcdpPlanifierAutorisationJour;
      c.hidden=!c.dataset.indisponible&&a!=="duo"&&!etat.filtres.has(a);
    });
  }

  async function construireLegendeFermeture(estJour=false) {
    const fragment=await chargerFragmentObjet("/HTMLBASE/04-legende.html");
    const {legendePlanning}=presentation().construireLegendePlanning(fragment,{avecEtatsMembre:false});
    if(estJour)legendePlanning.classList.add("lcdp-planifier-legende-horaires");
    return legendePlanning;
  }

  async function ouvrirPlanningParc(row) {
    const parc={idparc:String(row?.idparc||"").trim(),nom:String(row?.nom||"Parc").trim()||"Parc",dptmt:String(row?.dptmt||"").trim()};
    if (!parc.idparc) throw new Error("Identifiant du parc absent de la ligne.");
    fermerPlanningParc();
    const admin=document.getElementById("lcdp-main-admin").closest(".lcdp-site-page");
    const calque=element("div","lcdp-box-dialogue-bouton");
    calque.setAttribute("role","dialog");
    calque.setAttribute("aria-modal","true");
    calque.setAttribute("aria-label","Consultation du planning du parc");
    calque.tabIndex=-1;
    const contenu=element("div","lcdp-site-page lcdp-app-wrapper lcdp-planifier-wrapper");
    calque.append(contenu);
    contenu.innerHTML='<main class="lcdp-site-main"><section class="lcdp-page-section lcdp-box-workflow-planning" aria-label="Consultation du planning du parc" data-lcdp-workflow-planning><div class="lcdp-page-container"><div class="lcdp-page-content lcdp-page-content--avec-entete lcdp-stack-large"><div id="lcdp-planifier-calendrier-slot" aria-label="Planning mensuel"></div><div id="lcdp-planifier-jour-overlay-slot" aria-label="Horaires du parc" hidden></div></div></div></section></main>';
    const etat={parc,admin,calque,contenu,adminInert:admin.inert,mensuel:contenu.querySelector("#lcdp-planifier-calendrier-slot"),journalier:contenu.querySelector("#lcdp-planifier-jour-overlay-slot"),
      focusInitial:document.activeElement,bodyClasses:document.body.className,cssAttribut:document.documentElement.getAttribute("data-lcdp-css"),
      pretInitial:document.documentElement.classList.contains("lcdp-planifier-pret"),
      scroll:window.scrollY,filtres:new Set(presentation().definitionsAutorisationsPlanifier().map(d=>d[0])),generation:0,jours:[]};
    etat.gererEchap=event=>{
      if(event.key==="Escape"){event.preventDefault();if(!etat.journalier.hidden)fermerVueJour(etat);else fermerPlanningParc();return;}
      if(event.key!=="Tab")return;
      const actifs=Array.from(calque.querySelectorAll("button:not(:disabled),input:not(:disabled),a[href],[tabindex='0']")).filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=="hidden");
      if(!actifs.length){event.preventDefault();calque.focus();return;}
      const premier=actifs[0],dernier=actifs.at(-1),focus=document.activeElement;
      if(!actifs.includes(focus)||(event.shiftKey&&focus===premier)||(!event.shiftKey&&focus===dernier)){event.preventDefault();(event.shiftKey?dernier:premier).focus();}
    };
    calque.addEventListener("click",event=>{if(event.target===calque)fermerPlanningParc();});
    planningOuvert=etat;
    admin.inert=true;
    document.body.classList.add("lcdp-page-reserver");
    document.documentElement.setAttribute("data-lcdp-css",classesCssPlanifier);
    etat.mensuel.append(element("p","lcdp-boxtext__paragraph","Chargement du planning…"));
    document.body.append(calque);
    calque.focus({preventScroll:true});
    document.documentElement.classList.add("lcdp-planifier-pret");
    document.addEventListener("keydown",etat.gererEchap);
    try {
      const [fragment,droits]=await Promise.all([chargerFragmentObjet("/HTMLBASE/04-calendrier-mois.html"),chargerDroitsPlanning(parc)]);
      if(planningOuvert!==etat)return;
      if(!moisValide(droits?.moisMinimum)||!moisValide(droits?.moisMaximum)||droits.moisMinimum>droits.moisMaximum)throw new Error("Bornes de consultation indisponibles.");
      etat.min=droits.moisMinimum;etat.max=droits.moisMaximum;
      const selection=cleMoisSelectionne();
      etat.mois=selection<etat.min?etat.min:selection>etat.max?etat.max:selection;
      const calendrier=fragment.querySelector("[data-lcdp-box-calendrier-mois]");
      const {grille,fermer,precedent,suivant,carteMois,enteteFiltres,courant} = presentation().preparerCalendrierMois(calendrier);
      await construireFiltres(etat,enteteFiltres);
      fermer.addEventListener("click",fermerPlanningParc);
      carteMois.prepend(construireEntetePlanning(parc,fermer,false));
      presentation().habillerNavigationPlanning(precedent.parentElement);
      const mention=element("p","lcdp-planifier-mention-abonnement-mois");
      mention.hidden=true;
      presentation().associerMentionAbonnementDate(courant,mention);
      presentation().installerCadreGrilleMois(grille,await construireLegendeFermeture());
      if(planningOuvert!==etat)return;
      etat.mensuel.replaceChildren(calendrier);
      etat.message=calendrier.querySelector("[data-lcdp-calendrier-mois-message]");
      precedent.addEventListener("click",()=>changerMoisConsultation(etat,-1));
      suivant.addEventListener("click",()=>changerMoisConsultation(etat,1));
      await afficherMoisConsultation(etat);
      if(planningOuvert===etat)fermer.focus({preventScroll:true});
    } catch(error) {
      if(planningOuvert!==etat)return;
      afficherErreurPlanning(etat,error);
    }
  }

  function afficherErreurPlanning(etat,error,zone=etat.message) {
    if(planningOuvert!==etat)return;
    const texte=String(error?.message||error||"Planning indisponible.");
    if(zone){zone.textContent=texte;zone.hidden=false;return;}
    const panneau=element("div","lcdp-boxtext");
    const fermer=element("button","lcdp-button lcdp-button-secondary","Retour au tableau");
    fermer.type="button";fermer.addEventListener("click",fermerPlanningParc);
    panneau.append(element("p","lcdp-boxtext__paragraph",texte),fermer);
    etat.mensuel.replaceChildren(panneau);
  }

  function changerMoisConsultation(etat,delta) {
    const mois=decalerMois(etat.mois,delta);
    if(mois<etat.min||mois>etat.max)return;
    etat.mois=mois;void afficherMoisConsultation(etat);
  }

  async function afficherMoisConsultation(etat) {
    const generation=++etat.generation;
    const mois=etat.mois;
    const [annee,m]=mois.split("-").map(Number);
    const calendrier=etat.mensuel.querySelector("[data-lcdp-box-calendrier-mois]");
    const grille=calendrier.querySelector("[data-lcdp-calendrier-mois-grid]");
    calendrier.querySelector("[data-lcdp-calendrier-mois-current]").textContent=presentation().formaterMoisAnnee(annee,m);
    calendrier.querySelector("[data-lcdp-calendrier-mois-prev]").disabled=mois<=etat.min;
    calendrier.querySelector("[data-lcdp-calendrier-mois-next]").disabled=mois>=etat.max;
    etat.message.hidden=false;etat.message.textContent="Chargement du planning…";grille.setAttribute("aria-busy","true");grille.replaceChildren();
    try {
      const jours=await chargerPlanningMois({parc:etat.parc,annee,mois:m});
      if(planningOuvert!==etat||etat.generation!==generation)return;
      etat.jours=jours;
      presentation().remplirGrilleCalendrier(grille,{parc:etat.parc,annee,mois:m,modePlanning:"lecture"},jours,templateJourMois,{
        aujourdhui:dateIsoParis(),
        normaliserPlage:normaliserAutorisations,
        autorisationInconnue:plage=>plage?.ouverte===true&&!Array.isArray(plage.categories),
        appliquerVisibiliteCategorie:(slot,autorisation)=>appliquerFiltrePlage(etat,slot,autorisation),
        onCard:(card,date)=>{if(!card.disabled)card.addEventListener("click",()=>void ouvrirVueJour(etat,date,card));}
      });
      etat.message.hidden=true;actualiserFiltres(etat);
    }catch(error){if(etat.generation===generation)afficherErreurPlanning(etat,error);}
    finally{if(etat.generation===generation)grille.removeAttribute("aria-busy");}
  }

  async function ouvrirVueJour(etat,date,declencheur=null) {
    if(planningOuvert!==etat||date<dateIsoParis()||date.slice(0,7)<etat.min||date.slice(0,7)>etat.max)return;
    const generation=++etat.generation;
    if(declencheur)etat.focusJour=declencheur;
    try{
      const [fragment,jour]=await Promise.all([chargerFragmentObjet("/HTMLBASE/04-calendrier-jour.html"),chargerPlanningJour({parc:etat.parc},date)]);
      if(planningOuvert!==etat||etat.generation!==generation)return;
      const calendrier=fragment.querySelector("[data-lcdp-box-calendrier-jour]");
      const {titre,meta,grille,message,boutonFermer:fermer,header,listeHoraires}=presentation().preparerCalendrierJour(calendrier);
      fermer.addEventListener("click",()=>fermerVueJour(etat));
      const filtres=await construireFiltres(etat,element("div","lcdp-planifier-entete-filtres"),true);
      header.replaceChildren(construireEntetePlanning(etat.parc,fermer,true),filtres,meta);
      const modeleNavigation=etat.mensuel.querySelector(".lcdp-planifier-navigation-carrousel .lcdp-box-carousel__navigation");
      const {precedent,suivant,date:libelle}=presentation().installerNavigationJour(modeleNavigation,meta);
      libelle.textContent=new Intl.DateTimeFormat("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Europe/Paris"}).format(new Date(date+"T12:00:00Z"));
      libelle.textContent=libelle.textContent.charAt(0).toUpperCase()+libelle.textContent.slice(1);
      const mention=element("p","lcdp-planifier-mention-abonnement-jour");mention.hidden=true;
      presentation().associerMentionAbonnementDate(libelle,mention);
      const avant=decalerJour(date,-1),apres=decalerJour(date,1);
      precedent.disabled=avant<dateIsoParis()||avant.slice(0,7)<etat.min;suivant.disabled=apres.slice(0,7)>etat.max;
      precedent.addEventListener("click",()=>void ouvrirVueJour(etat,avant));suivant.addEventListener("click",()=>void ouvrirVueJour(etat,apres));
      const segments=Array.isArray(jour?.segments)?jour.segments:[];
      // Les heures exactes (hiver, demi-plages, privatisations) viennent de l'API ADMIN.
      for(const segment of segments)grille.append(creerCarteHoraireConsultation(etat,date,segment));
      message.hidden=segments.length>0;
      message.textContent=segments.length?"":jour?.ouvert===false?"Accès au parc clos":"Aucun horaire disponible pour cette journée.";
      listeHoraires.after(await construireLegendeFermeture(true));
      if(planningOuvert!==etat||etat.generation!==generation)return;
      etat.journalier.replaceChildren(calendrier);etat.journalier.hidden=false;
      document.body.classList.add("lcdp-planifier-vue-jour-active");actualiserFiltres(etat);
      etat.contenu.querySelector(".lcdp-site-main").scrollTop=0;fermer.focus({preventScroll:true});
    }catch(error){if(etat.generation===generation){
      const zone=etat.journalier.hidden?etat.message:etat.journalier.querySelector("[data-lcdp-calendrier-jour-message]");
      afficherErreurPlanning(etat,error,zone);
    }}
  }

  function creerCarteHoraireConsultation(etat,date,segment) {
    const data=normaliserAutorisations(segment);
    const plage={nom:data?.nom||data?.plagebookd||"",debut:data?.debut,fin:data?.fin,
      ouverte:data?.ouverte!==false,autorisation:Array.isArray(data?.categories)?presentation().determinerAutorisationPlage(data):null,data};
    return presentation().creerCardHeure(templateHeureJour,{parc:etat.parc,dateIso:date},plage.debut,plage,null,{lectureSeule:true});
  }

  function fermerVueJour(etat) {
    ++etat.generation;etat.journalier.replaceChildren();etat.journalier.hidden=true;
    document.body.classList.remove("lcdp-planifier-vue-jour-active");
    actualiserFiltres(etat);etat.focusJour?.focus({preventScroll:true});
  }
  function fermerPlanningParc() {
    const etat=planningOuvert;if(!etat)return;
    ++etat.generation;planningOuvert=null;
    document.removeEventListener("keydown",etat.gererEchap);etat.calque.remove();
    document.body.className=etat.bodyClasses;
    if(etat.cssAttribut===null)document.documentElement.removeAttribute("data-lcdp-css");
    else document.documentElement.setAttribute("data-lcdp-css",etat.cssAttribut);
    document.documentElement.classList.toggle("lcdp-planifier-pret",etat.pretInitial);
    etat.admin.inert=etat.adminInert;
    window.scrollTo(0,etat.scroll);etat.focusInitial?.focus({preventScroll:true});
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
