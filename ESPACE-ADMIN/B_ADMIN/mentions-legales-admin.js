(() => {
  "use strict";

  const config = window.SITE_CONFIG || {};
  const CONVENTION_CP = document.body.hasAttribute("data-lcdp-convention-cp");
  const CONVENTION_ANNEXES = document.body.hasAttribute("data-lcdp-convention-annexes");
  const CONVENTION_CG = document.body.hasAttribute("data-lcdp-convention-cg");
  const CONDITIONS_PARC = document.body.hasAttribute("data-lcdp-conditions-parc");
  const CG_PARAMS=CONVENTION_CG?new URLSearchParams(location.search):null;
  const CG_INDIVIDUEL=CG_PARAMS?.has("idparc")===true;
  const CG_PARC=CG_PARAMS?.get("idparc")||"";
  const CP_PARAMS=CONVENTION_CP?new URLSearchParams(location.search):null;
  const CP_INDIVIDUEL=CP_PARAMS?.has("idparc")===true;
  const ANNEXES_PARAMS=CONVENTION_ANNEXES?new URLSearchParams(location.search):null;
  const ANNEXES_INDIVIDUEL=ANNEXES_PARAMS?.has("idparc")===true;
  const ANNEXES_PARC=ANNEXES_PARAMS?.get("idparc")||"";
  const DOCUMENT_INDIVIDUEL=CG_INDIVIDUEL||CP_INDIVIDUEL||ANNEXES_INDIVIDUEL;
  const PARC_DOCUMENT=CG_PARC||(CP_PARAMS?.get("idparc")||"")||ANNEXES_PARC;
  const LIBELLE_REVISION=CONVENTION_ANNEXES?"Révision des annexes":CP_INDIVIDUEL?"Révision CP":"Révision CG";
  const MODELE_CONVENTION=(CONVENTION_CG||CONVENTION_CP||CONVENTION_ANNEXES)&&!DOCUMENT_INDIVIDUEL;
  const LIBELLE_MODELE=CONVENTION_ANNEXES?"Modèle Annexes":CONVENTION_CP?"Modèle CP":"Modèle CG";
  const CG_UUID=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  let parcCgChoisi=null, listeCgOccupee=false, propositionCg=null;
  function cheminEditing(path){
    if(!DOCUMENT_INDIVIDUEL)return path;
    if(!CG_UUID(PARC_DOCUMENT))throw Error("Identifiant de parc invalide.");
    const base="/admin/"+CODE_DOCUMENT;
    if(path!==base&&!path.startsWith(base+"/"))throw Error("Chemin documentaire invalide.");
    const u=new URL(path.replace(base,base+"/parc"),"https://admin.lacleduparc.fr");
    u.searchParams.set("idparc",PARC_DOCUMENT);return u.pathname+u.search;
  }
  const CODE_DOCUMENT = CONVENTION_ANNEXES ? "convention-parc-annexes" : CONVENTION_CP ? "convention-parc-cp" : CONVENTION_CG ? "convention-parc-cg" : CONDITIONS_PARC ? "conditions-utilisation-parc" : "mentions-legales";
  const TITRE_DOCUMENT = CONVENTION_ANNEXES ? "Convention — Annexes" : CONVENTION_CP ? "Convention — Conditions particulières" : CONVENTION_CG ? "Convention — Conditions générales" : CONDITIONS_PARC ? "Conditions d’utilisation" : "Mentions légales";
  const CHEMIN_ROUTE = CONVENTION_ANNEXES ? "/ESPACE-ADMIN/B_PARCS/convention-annexes-admin.html" : CONVENTION_CP ? "/ESPACE-ADMIN/B_PARCS/convention-cp-admin.html" : CONVENTION_CG ? "/ESPACE-ADMIN/B_PARCS/convention-cg-admin.html" : CONDITIONS_PARC
    ? "/ESPACE-ADMIN/B_PARCS/conditions-utilisation-parc-admin.html"
    : "/ESPACE-ADMIN/B_ADMIN/mentions-legales-admin.html";

  let controleurEditeur = null;
  let documentCharge = null;
  let modificationsLocales = false;
  let requeteEnCours = false;
  const DELAI_AUTO = 900, INTERVALLE_AUTO = 4000;
  let revisionLocale = 0, sauvegardeEnCours = null, minuteurAuto = null;
  let conflitVersion = false, prochaineTentative = 0;
  let versionnementDisponible = false, chargementVersions = null;

  function annulerMinuteur() {
    if (minuteurAuto !== null) { clearTimeout(minuteurAuto); minuteurAuto = null; }
  }
  function planifierSauvegarde() {
    annulerMinuteur();
    if (!modificationsLocales || conflitVersion) return;
    minuteurAuto = setTimeout(() => { minuteurAuto = null; void tenterSauvegardeAuto(); }, DELAI_AUTO);
  }
  function tenterSauvegardeAuto(force = false) {
    if (!modificationsLocales || requeteEnCours || sauvegardeEnCours || conflitVersion ||
        (!force && Date.now() < prochaineTentative)) return;
    return sauvegarderUneFois();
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

  function endpointEditingAdmin() {
    return String(
      config.workerEditingAdminUrl ||
      config.WORKER_EDITING_ADMIN_URL ||
      window.ADMIN_CONFIG?.API_EDITING_ADMIN ||
      ""
    ).replace(/\/+$/, "");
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
    return chargerFragment(
      urlObjet(path),
      "Fragment OBJET " + path
    );
  }

  function chargerScriptAdminUneFois(path) {
    if (
      document.querySelector(
        `script[data-lcdp-script-admin="${path}"]`
      )
    ) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = urlAdmin(path);
      script.defer = true;
      script.dataset.lcdpScriptAdmin = path;
      script.onload = resolve;
      script.onerror = () => reject(
        new Error("Script ADMIN introuvable : " + path)
      );
      document.body.appendChild(script);
    });
  }

  function chargerScriptObjetUneFois(path) {
    if (
      document.querySelector(
        `script[data-lcdp-script-objet="${path}"]`
      )
    ) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = urlObjet(path);
      script.defer = true;
      script.dataset.lcdpScriptObjet = path;
      script.onload = resolve;
      script.onerror = () => reject(
        new Error("Script OBJET introuvable : " + path)
      );
      document.body.appendChild(script);
    });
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
      categorieActive: (CONDITIONS_PARC || CONVENTION_CG || CONVENTION_CP || CONVENTION_ANNEXES) ? "parcs" : "admin"
    });
  }

  async function appelerJson(path, options = {}) {
    const endpoint = endpointEditingAdmin();

    if (!endpoint) {
      throw new Error(
        "Endpoint editing-admin-api non configuré."
      );
    }

    let response;

    try {
      response = await fetch(endpoint + cheminEditing(path), {
        method: options.method || "GET",
        credentials: "include",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          ...(options.body !== undefined
            ? { "Content-Type": "application/json" }
            : {})
        },
        body: options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined
      });
    } catch (_) {
      throw new Error(
        "Impossible de joindre editing-admin-api.lacleduparc.fr."
      );
    }

    const data = await response.json().catch(() => null);

    if (response.status === 401) {
      if (!modificationsLocales && !sauvegardeEnCours) redirigerConnexion();
      const erreur = new Error("Session administrateur expirée.");
      erreur.status = 401;
      throw erreur;
    }

    if (response.status === 403) {
      throw new Error(
        data?.message ||
        "Permission administrateur insuffisante."
      );
    }

    if (!response.ok || !data || data.success !== true) {
      const erreur = new Error(
        data?.message ||
        data?.detail ||
        "Réponse du worker editing-admin inexploitable."
      );
      erreur.status = response.status;
      throw erreur;
    }

    return data;
  }

  async function chargerDocument() {
    const d=await appelerJson("/admin/" + CODE_DOCUMENT, PARC_DOCUMENT ? {method:"POST",body:{}} : {});
    if(DOCUMENT_INDIVIDUEL&&(d.idparc!==PARC_DOCUMENT||d.code!==CODE_DOCUMENT||!Array.isArray(d.brouillon?.blocs)))throw Error("Brouillon du parc non confirmé. Aucune édition du référentiel commun.");
    return d;
  }

  async function initialiserEditeur(data) {
    const slot = document.querySelector(
      "[data-lcdp-mentions-editeur-slot]"
    );

    if (!slot) {
      throw new Error("Slot de l’éditeur introuvable.");
    }

    slot.innerHTML = "";

    const fragment = await chargerFragmentAdmin(
      "/ESPACE-ADMIN/A_STRUCTURE/box-editeur-contenu.html"
    );

    slot.appendChild(fragment);

    await chargerScriptAdminUneFois(
      "/ESPACE-ADMIN/A_STRUCTURE/box-editeur-contenu.js"
    );

    const moduleEditeur = window.LCDP_EDITEUR_CONTENU;
    const racine = slot.querySelector(
      "[data-lcdp-editeur-contenu]"
    );

    if (
      !moduleEditeur ||
      typeof moduleEditeur.initialiser !== "function" ||
      !racine
    ) {
      throw new Error("Objet éditeur de contenu indisponible.");
    }

    controleurEditeur = await moduleEditeur.initialiser({
      root: racine,
      blocs: data?.brouillon?.blocs,
      identifiantsStables: DOCUMENT_INDIVIDUEL||MODELE_CONVENTION,
      brouillon: { code: PARC_DOCUMENT ? CODE_DOCUMENT+":"+PARC_DOCUMENT : CODE_DOCUMENT, version: data.version, sauvegardeAuto: true },
      onChange: signalerModificationLocale
    });

    const barreVersion = document.createElement("div");
    barreVersion.className = "lcdp-editeur-contenu__entete";
    const espace = document.createElement("p");
    espace.className = "lcdp-editeur-contenu__aide";
    espace.setAttribute("aria-hidden","true");
    const boutonVersion = document.createElement("button");
    boutonVersion.type = "button";
    boutonVersion.className = "lcdp-button lcdp-button-orange";
    boutonVersion.setAttribute("data-cgv-creer-version","");
    boutonVersion.textContent = (DOCUMENT_INDIVIDUEL||MODELE_CONVENTION) ? "Publier une version officielle" : "Créer une version";
    boutonVersion.disabled = true;
    barreVersion.append(espace,boutonVersion);
    if(DOCUMENT_INDIVIDUEL){
      const comparer=boutonCgv("Comparer avec le modèle officiel actuel",ouvrirRapprochement);
      const pdf=boutonCgv("Télécharger le PDF en projet",previsualiserPdfConvention);
      barreVersion.append(comparer,pdf);
      const reference=elementCgv("p","lcdp-editeur-contenu__aide","Référence du modèle : lecture en cours…");reference.setAttribute("data-cgv-source-modele","");reference.setAttribute("role","status");
      const panneau=elementCgv("section","lcdp-editeur-contenu__bloc");panneau.setAttribute("data-cgv-rapprochement","");panneau.hidden=true;
      racine.prepend(barreVersion,reference,panneau);
      if(ANNEXES_INDIVIDUEL){
        const dossier=elementCgv("section");
        dossier.setAttribute("aria-label","Dossier numérique des annexes");
        dossier.hidden=true;
        const enteteRedaction=racine.querySelector("[data-lcdp-editeur-ajouter]")?.parentElement;
        const blocsRedaction=racine.querySelector("[data-lcdp-editeur-blocs]");
        if(!enteteRedaction||!blocsRedaction)throw Error("Structure de rédaction indisponible.");
        const commandesRedaction=elementCgv("div","lcdp-box-formulaire__actions lcdp-box-formulaire__actions--horizontales");
        const contenuDossier=elementCgv("div");
        const commandesPublication=elementCgv("div","lcdp-box-formulaire__actions lcdp-box-formulaire__actions--horizontales");
        commandesPublication.hidden=true;
        commandesPublication.classList.add("lcdp-hidden");
        barreVersion.className="lcdp-stack-large";
        barreVersion.replaceChildren(commandesRedaction);
        dossier.append(contenuDossier,commandesPublication);
        const afficherRedaction=visible=>{
          for(const n of [enteteRedaction,blocsRedaction,comparer]){n.hidden=!visible;n.classList.toggle("lcdp-hidden",!visible);}
        };
        const ouvrirDossier=async()=>{
          if(ouvrir.disabled||requeteEnCours)return;
          if(!dossier.hidden){
            if(controleurDossierAnnexes&&!controleurDossierAnnexes.peutQuitter())return;
            dossier.hidden=true;afficherRedaction(true);
            controleurDossierAnnexes=null;
            commandesPublication.hidden=true;commandesPublication.classList.add("lcdp-hidden");
            ouvrir.textContent="Dossier numérique des annexes";
            return;
          }
          ouvrir.disabled=true;
          try{
            if(!await synchroniserBrouillon())return;
            panneau.hidden=true;afficherRedaction(false);
            dossier.hidden=false;ouvrir.textContent="Retour à la rédaction";
            controleurDossierAnnexes=null;
            commandesPublication.hidden=true;commandesPublication.classList.add("lcdp-hidden");
            controleurDossierAnnexes=await monterDossierAnnexesAdmin(contenuDossier);
            commandesPublication.hidden=false;commandesPublication.classList.remove("lcdp-hidden");
          }catch(e){contenuDossier.textContent=e.message||"Dossier indisponible.";afficherStatus(contenuDossier.textContent,"error");}finally{ouvrir.disabled=false;}
        };
        const ouvrir=boutonCgv("Dossier numérique des annexes",ouvrirDossier,true);
        ouvrirDossierAnnexesInitial=ouvrirDossier;
        commandesRedaction.append(ouvrir,comparer);
        commandesPublication.append(pdf,boutonVersion);
        racine.insertBefore(dossier,panneau);
      }
    }else racine.prepend(barreVersion);
    slot.hidden = false;
  }

  function signalerModificationLocale(sauvegardeLocale) {
    modificationsLocales = true;
    revisionLocale++;
    afficherStatus(
      conflitVersion ? "Conflit de version : la copie locale reste conservée, recharge la page pour réconcilier les versions."
        : sauvegardeLocale ? "Modifications en cours — sauvegarde automatique…"
          : "Copie locale indisponible. Sauvegarde en base en attente.",
      conflitVersion || !sauvegardeLocale ? "error" : "dirty"
    );
    planifierSauvegarde();
  }

  function afficherEtatBrouillonLocal() {
    if (controleurEditeur?.brouillonRestaure) {
      signalerModificationLocale(controleurEditeur.sauvegarderBrouillon());
      afficherStatus("Brouillon local restauré — sauvegarde automatique en attente.", "dirty");
    } else if (!controleurEditeur?.protectionDisponible()) {
      afficherStatus("Stockage de secours local indisponible.", "error");
    } else {
      afficherStatus("Sauvegarde automatique active.", "ready");
    }
  }

  function lireDocumentLocal() {
    if (!controleurEditeur) {
      throw new Error("Éditeur non initialisé.");
    }

    if (!controleurEditeur.valider()) {
      throw new Error(
        "Complète le titre et le contenu de chaque section."
      );
    }

    return {
      titre: TITRE_DOCUMENT,
      blocs: controleurEditeur.lire()
    };
  }

  function afficherStatus(message, etat = "") {
    const status = document.querySelector(
      "[data-lcdp-mentions-status]"
    );

    if (!status) return;

    const suivi = document.querySelector("[data-faq-suivi]");
    if (suivi) {
      suivi.hidden = !message;
      suivi.dataset.state = etat;
    }
    if (status.textContent !== (message || "")) status.textContent = message || "";
    status.dataset.state = etat;
  }

  function actualiserMeta() {
    const meta = document.querySelector(
      "[data-lcdp-mentions-meta]"
    );

    if (!meta || !documentCharge) return;

    const morceaux = [];

    if (documentCharge.datemaj) {
      morceaux.push(
        "Brouillon enregistré : " +
        formaterDateHeure(documentCharge.datemaj)
      );
    }

    if(DOCUMENT_INDIVIDUEL&&documentCharge.source_modele_id)morceaux.push("Copie du modèle officiel, personnalisable pour ce parc");
    meta.textContent = morceaux.join(" — ");
    afficherHeureSauvegarde(documentCharge.datemaj);
  }

  function afficherHeureSauvegarde(value) {
    const cible = document.querySelector("[data-faq-suivi-heure]");
    if (!cible) return;
    const date = value ? new Date(value) : null;
    const texte = date && !Number.isNaN(date.getTime())
      ? "Dernière sauvegarde en base : " + new Intl.DateTimeFormat("fr-FR", {
          timeZone: "Europe/Paris", day: "2-digit", month: "2-digit",
          hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
        }).format(date)
      : "Aucun horaire de sauvegarde confirmé.";
    if (cible.textContent !== texte) cible.textContent = texte;
  }

  function verrouillerActions(verrouiller) {
    requeteEnCours = verrouiller === true;

    document
      .querySelectorAll(
        "[data-lcdp-mentions-actions] button"
      )
      .forEach((bouton) => {
        bouton.disabled = requeteEnCours;
      });
    const editeur = document.querySelector("[data-lcdp-mentions-editeur-slot]");
    if (editeur) editeur.inert = requeteEnCours;
    document.querySelectorAll("[data-cgv-onglet]").forEach(b => b.disabled = requeteEnCours);
    const panneau = document.getElementById("lcdp-cgv-versions");
    if (panneau) panneau.inert = requeteEnCours;
    const creer = document.querySelector("[data-cgv-creer-version]");
    if (creer) creer.disabled = requeteEnCours || !versionnementDisponible;
  }

  function sauvegarderUneFois() {
    if (sauvegardeEnCours) return sauvegardeEnCours;
    if (!modificationsLocales) return Promise.resolve(true);
    if (conflitVersion || !documentCharge || !controleurEditeur) return Promise.resolve(false);
    annulerMinuteur();
    const version = Number(documentCharge.version), revision = revisionLocale;
    const travail = (async () => {
      try {
        if (!Number.isFinite(version)) throw new Error("Version du brouillon inconnue.");
        const blocs = controleurEditeur.lireBrouillon();
        afficherStatus("Sauvegarde automatique en base…", "dirty");
        const data = await appelerJson("/admin/" + CODE_DOCUMENT + "/brouillon", {
          method: "POST", body: { version, titre: TITRE_DOCUMENT, blocs }
        });
        if (DOCUMENT_INDIVIDUEL&&(data.idparc!==PARC_DOCUMENT||data.code!==CODE_DOCUMENT))throw Error("Sauvegarde du document du parc non confirmée.");
        if (Number(data.version) !== version + 1 || !Array.isArray(data.brouillon?.blocs) ||
            JSON.stringify(data.brouillon.blocs.map(b => b.id)) !== JSON.stringify(blocs.map(b => b.id))) {
          throw new Error("Le Worker ne confirme pas la totalité du brouillon.");
        }
        documentCharge = data;
        modificationsLocales = revisionLocale !== revision;
        const secours = controleurEditeur.confirmerBrouillon(data.version, modificationsLocales);
        prochaineTentative = 0;
        actualiserMeta();
        afficherStatus(modificationsLocales
          ? secours ? "Sauvegarde effectuée — nouvelles modifications en attente…" : "Sauvegarde effectuée — copie locale indisponible."
          : "Sauvegarde automatique effectuée.", modificationsLocales ? secours ? "dirty" : "error" : "saved");
        return true;
      } catch (error) {
        conflitVersion = error?.status === 409;
        prochaineTentative = Date.now() + 5000;
        const secours = controleurEditeur?.sauvegarderBrouillon();
        afficherStatus("Sauvegarde en base non confirmée : " + String(error?.message || error) +
          (secours ? " Copie locale conservée." : " ATTENTION : copie locale indisponible."), "error");
        return false;
      }
    })();
    sauvegardeEnCours = travail.finally(() => {
      sauvegardeEnCours = null;
      if (modificationsLocales && !conflitVersion) planifierSauvegarde();
    });
    return sauvegardeEnCours;
  }

  async function synchroniserBrouillon() {
    annulerMinuteur();
    if (sauvegardeEnCours && !await sauvegardeEnCours) return false;
    while (modificationsLocales) {
      if (!await sauvegarderUneFois()) return false;
    }
    return true;
  }

  const cgvBase = "/admin/" + CODE_DOCUMENT + "/versions";
  const parCgv = s => document.querySelector(s);
  const dateCgv = value => new Intl.DateTimeFormat("fr-FR", {timeZone:"Europe/Paris",dateStyle:"long"}).format(new Date(value));
  function elementCgv(tag, classe, texte) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texte !== undefined) e.textContent = texte;
    return e;
  }
  function boutonCgv(texte, action, primaire=false) {
    const b=elementCgv("button","lcdp-button "+(primaire?"lcdp-button-primary":"lcdp-button-secondary")+" lcdp-editeur-contenu__petit-bouton",texte);
    b.type="button"; b.addEventListener("click",action); return b;
  }
  function montrerOngletCgv(onglet) {
    if(ANNEXES_INDIVIDUEL&&onglet==="versions"&&controleurDossierAnnexes?.peutQuitter()===false){void afficherAlerte("Enregistrez ou annulez les saisies en attente dans le dossier avant de consulter les versions.");return;}
    document.getElementById("lcdp-cgv-redaction").hidden=onglet!=="redaction";
    document.getElementById("lcdp-cgv-versions").hidden=onglet!=="versions";
    document.querySelectorAll("[data-cgv-onglet]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.cgvOnglet===onglet)));
    if(onglet==="versions")void actualiserVersionsCgv();
  }
  function rendreDisponibiliteCgv(disponible, message="") {
    versionnementDisponible=disponible;
    const b=parCgv("[data-cgv-creer-version]");
    if(b)b.disabled=!disponible||requeteEnCours;
    const m=parCgv("[data-cgv-disponibilite]");
    if(m)m.textContent=message;
  }
  async function consulterVersionCgv(id) {
    const d=await appelerJson(cgvBase+"/"+encodeURIComponent(id));
    const v=d.version, contenu=parCgv("[data-cgv-archive-contenu]");
    if(!v||!Array.isArray(v.contenu?.blocs))throw new Error("Archive officielle inexploitable.");
    if(DOCUMENT_INDIVIDUEL&&(v.id!==id||v.idparc!==PARC_DOCUMENT||v.document_code!==CODE_DOCUMENT))throw Error("Archive du document du parc non confirmée.");
    contenu.replaceChildren();
    for(const bloc of v.contenu.blocs){
      const box=elementCgv("section","lcdp-component lcdp-boxtext");
      const titre=elementCgv("h2","lcdp-boxtext__title",bloc.titre);
      const texte=elementCgv("div","lcdp-boxtext__content");
      texte.innerHTML=nettoyerHtmlPourApercu(bloc.html);
      box.append(titre,texte);
      if(ANNEXES_INDIVIDUEL&&Array.isArray(bloc.pieces)&&bloc.pieces.length){
        await chargerModuleAnnexes();
        const pieces=elementCgv("div","lcdp-boxtext__content");
        window.LCDP_ANNEXES_DOSSIER.listePieces(pieces,bloc.pieces,p=>requeteAnnexes({action:"piece",piece:p.id,idversion:v.id}));
        box.append(pieces);
      }
      contenu.append(box);
    }
    appliquerRoutes(contenu);
    parCgv("[data-cgv-archive-titre]").textContent=(PARC_DOCUMENT?LIBELLE_REVISION+" "+v.revision:v.nom)+" — "+dateCgv(v.datecreation);
    const panneau=parCgv("[data-cgv-archive]");panneau.hidden=false;
    panneau.scrollIntoView({behavior:"smooth",block:"start"});
  }
  async function operationCgv(action) {
    if(requeteEnCours)return;
    verrouillerActions(true);
    try { await action(); }
    catch(error){const m=String(error?.message||error); afficherStatus(m,"error");parCgv("[data-cgv-versions-etat]").textContent=m;}
    finally{verrouillerActions(false);}
  }
  function tableauVersions(liste,colonnes){
    const cadre=elementCgv("div","lcdp-table-lecture-admin");
    const scroll=elementCgv("div","lcdp-table-lecture-admin__scroll");
    const table=elementCgv("table","lcdp-table-lecture-admin__table");
    table.setAttribute("aria-label","Versions officielles");
    const head=elementCgv("thead"),ligne=elementCgv("tr"),body=elementCgv("tbody");
    for(const nom of colonnes){const th=elementCgv("th","",nom);th.scope="col";ligne.append(th);}
    head.append(ligne);table.append(head,body);scroll.append(table);cadre.append(scroll);liste.append(cadre);
    return body;
  }
  function commandeVersion(texte,action){
    const b=elementCgv("button","lcdp-ui-badge--action",texte);
    b.type="button";b.addEventListener("click",action);return b;
  }
  function afficherModelesConvention(data,liste){
    if(!data.versions.length)return;
    const body=tableauVersions(liste,["Nom de la version","Date de création","Statut","Renommer","Consulter","PDF"]);
    for(const v of data.versions){
      const tr=elementCgv("tr");
      const nom=elementCgv("td");
      const libelle=elementCgv("span","",v.nom);
      const input=elementCgv("input","lcdp-editeur-contenu__titre");
      input.type="text";input.maxLength=160;input.value=v.nom;input.hidden=true;input.setAttribute("aria-label","Nom de la version");
      nom.append(libelle,input);
      const renommer=elementCgv("td"),consulter=elementCgv("td"),pdf=elementCgv("td");
      const ouvrir=commandeVersion("Renommer",()=>{libelle.hidden=true;input.hidden=false;ouvrir.hidden=true;enregistrer.hidden=false;annuler.hidden=false;input.focus();});
      const enregistrer=commandeVersion("Enregistrer",()=>operationCgv(async()=>{
        const nom=input.value.trim();if(!nom)throw Error("Nom de version obligatoire.");
        await appelerJson(cgvBase+"/"+v.id+"/renommer",{method:"POST",body:{nom}});await actualiserVersionsCgv();
      }));
      const annuler=commandeVersion("Annuler",()=>{input.value=v.nom;input.hidden=true;libelle.hidden=false;enregistrer.hidden=true;annuler.hidden=true;ouvrir.hidden=false;ouvrir.focus();});
      enregistrer.hidden=true;annuler.hidden=true;
      renommer.append(ouvrir,enregistrer,annuler);
      consulter.append(commandeVersion("Consulter",()=>operationCgv(()=>consulterVersionCgv(v.id))));
      pdf.append(commandeVersion("PDF",()=>operationCgv(async()=>{
        const res=await fetch(endpointEditingAdmin()+cgvBase+"/"+encodeURIComponent(v.id)+"/pdf",{credentials:"include",cache:"no-store"});
        if(!res.ok||!String(res.headers.get("Content-Type")||"").startsWith("application/pdf"))throw Error("Export PDF indisponible.");
        const blob=await res.blob();if(!blob.size)throw Error("PDF vide.");
        const url=URL.createObjectURL(blob),lien=elementCgv("a");lien.href=url;lien.download=CODE_DOCUMENT+".pdf";
        document.body.append(lien);lien.click();lien.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      })));
      tr.append(nom,elementCgv("td","",dateCgv(v.datecreation)),elementCgv("td","",v.id===data.applicable?"Modèle officiel actuel":"Archivé"),renommer,consulter,pdf);body.append(tr);
    }
  }
  function afficherListeCgv(data) {
    if(PARC_DOCUMENT){afficherVersionsCgParc(data);return;}
    const liste=parCgv("[data-cgv-versions-liste]");
    liste.replaceChildren();
    const etat=parCgv("[data-cgv-versions-etat]");
    etat.textContent=MODELE_CONVENTION?(data.applicable?"Modèle officiel disponible pour les nouvelles initialisations et les rapprochements volontaires.":"Aucun modèle officiel publié."):data.versions.length?(data.applicable?"Version applicable désignée.":"Aucune version applicable sélectionnée."):"Aucune version officielle créée.";
    if(MODELE_CONVENTION){afficherModelesConvention(data,liste);return;}
    for(const v of data.versions){
      const card=elementCgv("article","lcdp-editeur-contenu__bloc");
      const actif=v.id===data.applicable;
      card.append(elementCgv("h2","lcdp-boxtext__title",v.nom),elementCgv("p","lcdp-editeur-contenu__aide",dateCgv(v.datecreation)+(actif?(MODELE_CONVENTION?" — Modèle officiel actuel":" — Version applicable"):"")));
      const label=elementCgv("label","lcdp-editeur-contenu__titre-zone");
      label.append(elementCgv("span","lcdp-editeur-contenu__label","Nom de la version"));
      const input=elementCgv("input","lcdp-editeur-contenu__titre");input.type="text";input.maxLength=160;input.value=v.nom;label.append(input);
      const actions=elementCgv("div","lcdp-editeur-contenu__ordre");
      actions.append(
        boutonCgv("Renommer",()=>operationCgv(async()=>{const nom=input.value.trim();if(!nom)throw new Error("Nom de version obligatoire.");await appelerJson(cgvBase+"/"+v.id+"/renommer",{method:"POST",body:{nom}});await actualiserVersionsCgv();})),
        boutonCgv("Consulter",()=>operationCgv(()=>consulterVersionCgv(v.id)))
      );
      if (CONDITIONS_PARC || MODELE_CONVENTION) actions.append(boutonCgv("PDF",()=>operationCgv(async()=>{
        const res = await fetch(endpointEditingAdmin()+cgvBase+"/"+encodeURIComponent(v.id)+"/pdf",{credentials:"include",cache:"no-store"});
        if (!res.ok || !String(res.headers.get("Content-Type")||"").startsWith("application/pdf")) throw new Error("Export PDF indisponible.");
        const blob = await res.blob();
        if (!blob.size) throw new Error("PDF vide.");
        const url = URL.createObjectURL(blob);
        const lien = document.createElement("a");
        lien.href=url; lien.download=CODE_DOCUMENT+".pdf";
        document.body.append(lien); lien.click(); lien.remove();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      })));
      if(!MODELE_CONVENTION&&!actif)actions.append(boutonCgv("Rendre applicable",()=>operationCgv(async()=>{
        if(!await demanderConfirmationVersion("Rendre cette version applicable ?",CONVENTION_CP ? "Cette version devient le cadre type de référence interne à l’administration." : "Cette version devient celle consultable sur le site."))return;
        await appelerJson(cgvBase+"/"+v.id+"/activer",{method:"POST",body:{}});
        await actualiserVersionsCgv();
      }),true));
      card.append(label,actions);liste.append(card);
    }
  }
  function actualiserVersionsCgv() {
    if(chargementVersions)return chargementVersions;
    const travail=(async()=>{
      try{
        let data=await appelerJson(cgvBase);
        if(DOCUMENT_INDIVIDUEL&&(data.idparc!==PARC_DOCUMENT||data.document_code!==CODE_DOCUMENT))throw Error("Historique du document du parc non confirmé.");
        if(!DOCUMENT_INDIVIDUEL&&data.initialisationNecessaire){
          // Reprendre à l'identique l'ancienne publication, pas le brouillon courant.
          await appelerJson(cgvBase+"/initialiser",{method:"POST",body:{}});
          data=await appelerJson(cgvBase);
        }
        if(!Array.isArray(data.versions))throw new Error("Inventaire des versions inexploitable.");
        if(ANNEXES_INDIVIDUEL){
          suiviAnnexesPublication=null;
          try{const suivi=await chargerParcSignature(PARC_DOCUMENT);parcCgChoisi=suivi;suiviAnnexesPublication=suivi.composants?.find(c=>c.code===CODE_DOCUMENT)?.proposition||null;}catch{/* L’historique reste consultable si le suivi des envois est indisponible. */}
        }
        afficherListeCgv(data);
        if(DOCUMENT_INDIVIDUEL){
          propositionCg=data.versions.find(v=>!v.valide_le&&!v.remplace_le)||null;
          rendreDisponibiliteCgv(true);
        }else rendreDisponibiliteCgv(true);
        return true;
      }catch(e){
        const msg=e?.status===404?"Versionnement indisponible : mise à jour du Worker editing-admin nécessaire.":String(e?.message||e);
        rendreDisponibiliteCgv(false,msg);
        parCgv("[data-cgv-versions-etat]").textContent=msg;
        parCgv("[data-cgv-versions-liste]").replaceChildren();
        return false;
      }
    })();
    chargementVersions=travail.finally(()=>{chargementVersions=null;});
    return chargementVersions;
  }
  async function creerVersionCgv() {
    if(requeteEnCours||!documentCharge||!versionnementDisponible)return;
    if(DOCUMENT_INDIVIDUEL){await publierVersionDocumentParc();return;}
    verrouillerActions(true);
    try{
      lireDocumentLocal();
      if(!await demanderConfirmationVersion(MODELE_CONVENTION?"Publier le modèle officiel ?":"Créer une version de ce document ?",MODELE_CONVENTION?"Cette publication rend le modèle disponible pour les nouvelles initialisations et les rapprochements volontaires. Elle ne modifie aucun dossier de parc, statut ou invitation.":"Le contenu de la rédaction est archivé dans une version indépendante. Il ne devient pas automatiquement applicable."))return;
      if(!await synchroniserBrouillon())return;
      const d=await appelerJson(cgvBase,{method:"POST",body:{version:documentCharge.version}});
      if(!d.id)throw new Error("Création de la version non confirmée.");
      await actualiserVersionsCgv();
      const message=MODELE_CONVENTION?"Modèle officiel publié. Aucun dossier de parc modifié.":"Version officielle créée.";
      afficherStatus(message,"saved");
      await afficherAlerte(message);
    }catch(error){afficherStatus(String(error?.message||error),"error");await afficherAlerte(String(error?.message||error));}
    finally{verrouillerActions(false);}
  }

  let controleurDossierAnnexes=null, ouvrirDossierAnnexesInitial=null, suiviAnnexesPublication=null;
  async function monterDossierAnnexesAdmin(zone){
    if(!ANNEXES_INDIVIDUEL||!CG_UUID(PARC_DOCUMENT))throw Error("Dossier individuel non confirmé.");
    await chargerModuleAnnexes();
    if(!window.LCDP_creerFormulaire)await chargerScriptObjetUneFois("/JSBASE/03-formulaire.js");
    if(!window.LCDP_FICHE_SIGNATAIRE)await chargerScriptAdminUneFois("/ESPACE-ADMIN/B_PARCS/fiche-signataire.js");
    const fiche=window.LCDP_FICHE_SIGNATAIRE;
    if(!fiche||!window.LCDP_creerFormulaire)throw Error("Formulaire Signataire indisponible.");
    const api=String(config.workerAdminDataUrl||config.WORKER_ADMIN_DATA_URL||window.ADMIN_CONFIG?.API_ADMIN_DATA||"").replace(/\/+$/,"");
    const appel=body=>fiche.appel(api,{idparc:PARC_DOCUMENT,...body},redirigerConnexion);
    const zoneFiche=elementCgv("div"),zoneForm=elementCgv("div"),etat=elementCgv("p","lcdp-note");
    const zoneRubriques=elementCgv("div");
    let controleurRubriques=null;
    etat.setAttribute("role","status");etat.setAttribute("aria-live","polite");
    let signataire=null,occupe=false;
    const ouvrir=boutonCgv("Renseigner le signataire",()=>void afficherFiche());
    const commandesFiche=elementCgv("div");
    const actionsFiche=elementCgv("div","lcdp-box-formulaire__actions lcdp-box-formulaire__actions--horizontales");
    actionsFiche.append(ouvrir);commandesFiche.append(actionsFiche);
    zoneFiche.append(commandesFiche,zoneForm);
    zone.replaceChildren(etat,zoneFiche,zoneRubriques);
    async function lireFiche(){
      const suivi=await chargerParcSignature(PARC_DOCUMENT);
      const d=await appel({action:"lire"});
      parcCgChoisi=suivi;signataire=d.signataire;
      ouvrir.textContent=signataire?"Fiche signataire":"Renseigner le signataire";
      return signataire;
    }
    async function afficherRubriques(){
      if(!signataire){zoneRubriques.replaceChildren();return;}
      zoneFiche.hidden=true;zoneRubriques.hidden=false;
      try{controleurRubriques=await window.LCDP_ANNEXES_DOSSIER.monter({zone:zoneRubriques,admin:true,requete:requeteAnnexes,ouvrirSignataire:afficherFiche});}
      catch(e){zoneRubriques.textContent=e.message||"Dossier indisponible.";zoneFiche.hidden=false;commandesFiche.hidden=false;}
    }
    async function afficherFiche(){
      if(occupe||requeteEnCours||controleurRubriques?.peutQuitter?.()===false)return;
      occupe=true;ouvrir.disabled=true;etat.textContent="Chargement du signataire…";
      try{
        await lireFiche();
        const verrouille=parcCgChoisi.statut_convention==="valide";
        const conteneur=elementCgv("div");
        const form=await fiche.monter(conteneur,{signataire,parc:parcCgChoisi.parc,verrouille,compact:false});
        zoneForm.replaceChildren(...conteneur.childNodes);
        zoneRubriques.hidden=true;zoneFiche.hidden=false;commandesFiche.hidden=true;
        etat.textContent=verrouille?"Convention validée — fiche verrouillée.":"";
        const fermer=form.querySelector("#lcdp-signature-signataire-fermer");
        fermer.addEventListener("click",()=>{
          if(occupe)return;
          zoneForm.replaceChildren();commandesFiche.hidden=false;zoneFiche.hidden=Boolean(signataire);zoneRubriques.hidden=!signataire;
          etat.textContent=signataire?"":"Renseignez le signataire pour constituer le dossier.";
          if(signataire)zoneRubriques.querySelector("h2")?.focus({preventScroll:true});else ouvrir.focus();
        });
        if(!verrouille)form.addEventListener("submit",async e=>{
          e.preventDefault();
          if(occupe||requeteEnCours||!form.reportValidity())return;
          const donnees=fiche.lireDonnees(form);
          occupe=true;verrouillerActions(true);etat.textContent="Enregistrement du signataire…";
          let sauvegarde=false;
          try{
            const d=await appel({action:"enregistrer",donnees,datemaj:signataire?.datemaj??null});
            if(!CG_UUID(d.signataire?.idsignataire)||!d.signataire.datemaj)throw Error("Enregistrement non confirmé.");
            signataire=d.signataire;parcCgChoisi={...parcCgChoisi,signataire};
            zoneForm.replaceChildren();commandesFiche.hidden=false;ouvrir.textContent="Fiche signataire";
            zoneFiche.hidden=true;zoneRubriques.hidden=false;etat.textContent="Signataire enregistré. La rubrique Signataire du dossier est actualisée.";
            sauvegarde=true;
          }catch(e){etat.textContent=e.message||"Enregistrement non confirmé.";}
          finally{occupe=false;verrouillerActions(false);}
          if(sauvegarde)await afficherRubriques();
        });
      }catch(e){etat.textContent=e.message||"Formulaire indisponible.";}
      finally{occupe=false;ouvrir.disabled=false;}
    }
    await lireFiche();
    if(signataire){await afficherRubriques();}
    else await afficherFiche();
    function peutQuitter(){
      if(occupe){etat.textContent="Enregistrement en cours.";return false;}
      if(zoneForm.childNodes.length){etat.textContent="Enregistrez ou fermez le formulaire Signataire.";return false;}
      return controleurRubriques?.peutQuitter?.()!==false;
    }
    return Object.freeze({peutQuitter,async peutPublier(){
      if(occupe||zoneForm.childNodes.length){etat.textContent="Enregistrez ou fermez le formulaire Signataire.";return false;}
      if(!signataire||!controleurRubriques||zoneRubriques.hidden){
        etat.textContent="Renseignez le signataire et ouvrez les rubriques du dossier avant publication.";
        return false;
      }
      return typeof controleurRubriques.preparerPublication==="function"?await controleurRubriques.preparerPublication():peutQuitter();
    }});
  }

  let moduleAnnexes=null;
  function chargerModuleAnnexes(){
    if(window.LCDP_ANNEXES_DOSSIER)return Promise.resolve();
    if(!moduleAnnexes)moduleAnnexes=new Promise((ok,ko)=>{const s=document.createElement("script");s.src=urlObjet("/JSBASE/annexes-dossier.js");s.onload=()=>window.LCDP_ANNEXES_DOSSIER?ok():ko(Error("Dossier commun indisponible."));s.onerror=()=>ko(Error("Dossier commun indisponible."));document.head.append(s);}).catch(e=>{moduleAnnexes=null;throw e;});
    return moduleAnnexes;
  }
  async function requeteAnnexes(body){
    if(body.action!=="piece"&&!await synchroniserBrouillon())throw Error("Enregistrez le brouillon avant de traiter les annexes.");
    return appelerJson("/admin/"+CODE_DOCUMENT+"/dossier",{method:"POST",body});
  }
  async function chargerContenuContractuel(){
    const d=await appelerJson("/admin/"+CODE_DOCUMENT+"/contenu-contractuel");
    if(d.idparc!==PARC_DOCUMENT||d.code!==CODE_DOCUMENT||d.version!==documentCharge.version||!Array.isArray(d.contenu?.blocs)||!CG_UUID(d.contenu.identite_contractuelle?.signataire?.id)||typeof d.contenu.identite_contractuelle?.lcdp?.demo!=="boolean"||! /^[0-9a-f]{64}$/.test(d.empreinte_identite||""))throw Error("Document contractuel ou identité non confirmé.");
    if(ANNEXES_INDIVIDUEL&&(d.contenu.type_dossier!=="annexes_composites"||! /^[a-f0-9]{64}$/.test(d.empreinte_dossier||"")))throw Error("Dossier documentaire non confirmé.");
    return d;
  }
  async function previsualiser() {
    if(requeteEnCours)return;
    if(ANNEXES_INDIVIDUEL&&controleurDossierAnnexes&&!await controleurDossierAnnexes.peutPublier()){await afficherAlerte("Enregistrez les saisies et ajoutez les fichiers sélectionnés avant la prévisualisation.");return;}
    if(DOCUMENT_INDIVIDUEL)verrouillerActions(true);
    try {
      if (!controleurEditeur) throw new Error("Éditeur non initialisé.");
      if (!window.LCDP_APERCU_DOCUMENT_LEGAL?.ouvrir) throw new Error("Module de prévisualisation indisponible.");
      let blocs=controleurEditeur.lireBrouillon();
      if(DOCUMENT_INDIVIDUEL){
        if(!await synchroniserBrouillon())return;
        blocs=(await chargerContenuContractuel()).contenu.blocs;
      }
      await window.LCDP_APERCU_DOCUMENT_LEGAL.ouvrir(CODE_DOCUMENT,{blocs});
    } catch (error) {
      afficherStatus(String(error?.message || error || ""), "error");
      if(DOCUMENT_INDIVIDUEL)await afficherAlerte(String(error?.message||error));
    }finally{if(DOCUMENT_INDIVIDUEL)verrouillerActions(false);}
  }
  async function previsualiserPdfConvention(){
    if(requeteEnCours||!DOCUMENT_INDIVIDUEL)return;
    if(ANNEXES_INDIVIDUEL&&(!controleurDossierAnnexes||!await controleurDossierAnnexes.peutPublier())){await afficherAlerte("Enregistrez les saisies et ajoutez les fichiers sélectionnés avant la prévisualisation.");return;}
    verrouillerActions(true);
    try{
      if(!await synchroniserBrouillon())return;
      const d=await appelerJson("/admin/"+CODE_DOCUMENT+"/apercu-pdf");
      if(d.idparc!==PARC_DOCUMENT||d.code!==CODE_DOCUMENT||d.version!==documentCharge.version||typeof d.pdf_base64!=="string"||!d.pdf_base64.startsWith("JVBERi0"))throw Error("PDF en projet non confirmé.");
      const bytes=Uint8Array.from(atob(d.pdf_base64),x=>x.charCodeAt(0));
      const u=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"})),a=elementCgv("a");
      a.href=u;a.download="LCDP_Convention réseau parc - projet.pdf";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);
    }catch(error){afficherStatus(String(error?.message||error),"error");await afficherAlerte(String(error?.message||error));}
    finally{verrouillerActions(false);}
  }

  function nettoyerHtmlPourApercu(value) {
    const moduleEditeur = window.LCDP_EDITEUR_CONTENU;

    return typeof moduleEditeur?.nettoyerHtml === "function"
      ? moduleEditeur.nettoyerHtml(value)
      : "";
  }

  async function afficherAlerte(message) {
    const slot = document.getElementById(
      "lcdp-lightbox-slot"
    );

    if (!slot) {
      await window.LCDP_DIALOGUES_ADMIN.informer(message || "");
      return;
    }

    slot.innerHTML = "";
    const fragment = await chargerFragmentObjet(
      "/HTMLBASE/02-alerte.html"
    );

    slot.appendChild(fragment);

    const texte = slot.querySelector(
      "[data-lcdp-alerte-message]"
    );
    const fermer = slot.querySelector(
      "[data-lcdp-alerte-close]"
    );
    const ok = slot.querySelector(
      "[data-lcdp-alerte-ok]"
    );

    if (!texte || !ok) {
      slot.innerHTML = "";
      await window.LCDP_DIALOGUES_ADMIN.informer(message || "");
      return;
    }

    texte.textContent = message || "";

    if (fermer) {
      fermer.hidden = true;
    }

    await new Promise((resolve) => {
      ok.addEventListener("click", () => {
        slot.innerHTML = "";
        resolve();
      }, { once: true });
    });
  }

  async function demanderConfirmationVersion(titre, message) {
    if (true) {
      const slotChoix = document.getElementById('lcdp-lightbox-slot');
      if (!slotChoix) return false;
      const hrefCss = typeof window.LCDP_urlObjet === 'function'
        ? window.LCDP_urlObjet('/CSSBASE/lcdp-boite-dialogue.css')
        : null;
      if (!hrefCss) return false;
      if (!Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some(l => l.href === hrefCss)) {
        await new Promise((resolve, reject) => {
          const lien = document.createElement('link');
          lien.rel = 'stylesheet';
          lien.href = hrefCss;
          lien.onload = resolve;
          lien.onerror = () => { lien.remove(); reject(new Error('CSS CHOIX indisponible.')); };
          document.head.appendChild(lien);
        });
      }
      slotChoix.replaceChildren();
      try {
        slotChoix.appendChild(await chargerFragmentObjet('/HTMLBASE/02-dialogue-question-choix.html'));
        const dialogue = slotChoix.querySelector('[data-lcdp-dialogue-reference="choix"]');
        const heading = slotChoix.querySelector('[data-lcdp-dialogue-titre]');
        const texte = slotChoix.querySelector('[data-lcdp-dialogue-message]');
        const non = slotChoix.querySelector('[data-lcdp-dialogue-action="annuler"]');
        const oui = slotChoix.querySelector('[data-lcdp-dialogue-action="confirmer"]');
        if (!dialogue || !heading || !texte || !non || !oui) throw new Error('Structure CHOIX incomplète.');
        heading.textContent = titre;
        texte.textContent = message;
        non.textContent = 'Non';
        oui.textContent = 'Oui';
        return await new Promise(resolve => {
          let termine = false;
          function fermer(valeur) {
            if (termine) return;
            termine = true;
            document.removeEventListener('keydown', onEscape);
            slotChoix.replaceChildren();
            resolve(valeur);
          }
          function onEscape(e) { if(e.key === 'Escape') {e.preventDefault(); fermer(false);} }
          document.addEventListener('keydown', onEscape);
          non.addEventListener('click', () => fermer(false), {once:true});
          oui.addEventListener('click', () => fermer(true), {once:true});
          dialogue.addEventListener('click', e => {if(e.target===dialogue)fermer(false);});
          dialogue.tabIndex=-1;dialogue.focus({preventScroll:true});
        });
      } catch (error) {
        slotChoix.replaceChildren();
        throw error;
      }
    }

  }

  function formaterDateHeure(value) {
    if (!value) return "";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return String(value);
    }

    return new Intl.DateTimeFormat("fr-FR", {
      timeZone: "Europe/Paris",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(date);
  }

  function redirigerConnexion() {
    const path = "/ESPACE-ADMIN/connexion-admin.html";

    if (typeof config.adminUrl === "function") {
      window.location.replace(config.adminUrl(path));
      return;
    }

    window.location.replace(urlAdmin(path));
  }

  async function verifierAcces() {
    const guard = window.LCDP_GUARD_ADMIN;

    if (
      !guard ||
      typeof guard.verifierAccesPageAdmin !== "function"
    ) {
      throw new Error("Garde admin centralisé indisponible.");
    }

    return guard.verifierAccesPageAdmin();
  }

  function installerSauvegardeAuto() {
    setInterval(() => { void tenterSauvegardeAuto(); }, INTERVALLE_AUTO);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && modificationsLocales) {
        controleurEditeur?.sauvegarderBrouillon();
        void tenterSauvegardeAuto(true);
      }
    });
    window.addEventListener("online", () => {
      prochaineTentative = 0;
      void tenterSauvegardeAuto(true);
    });
    window.addEventListener("pagehide", () => {
      if (modificationsLocales) controleurEditeur?.sauvegarderBrouillon();
    });
    document.addEventListener("click", async event => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
          event.metaKey || event.shiftKey || event.altKey) return;
      const lien = event.target.closest?.("a[href]");
      if (!lien || (lien.target && lien.target !== "_self") || lien.hasAttribute("download")) return;
      if (lien.closest("[data-lcdp-mentions-editeur-slot], [data-lcdp-reglement-club-editeur-slot], [data-lcdp-reglement-app-editeur-slot]")) return;
      let url;
      try { url = new URL(lien.href, window.location.href); } catch (_) { return; }
      if (!["http:", "https:"].includes(url.protocol) ||
          (url.origin === location.origin && url.pathname === location.pathname &&
           url.search === location.search && url.hash)) return;
      if(ANNEXES_INDIVIDUEL&&controleurDossierAnnexes?.peutQuitter()===false){event.preventDefault();event.stopImmediatePropagation();void afficherAlerte("Enregistrez ou annulez les saisies en attente avant de quitter le dossier.");return;}
      if (!modificationsLocales && !sauvegardeEnCours && !requeteEnCours) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (requeteEnCours) return;
      verrouillerActions(true);
      try {
        if (await synchroniserBrouillon()) window.location.assign(url.href);
      } catch (error) {
        afficherStatus(String(error?.message || error), "error");
      } finally {
        verrouillerActions(false);
      }
    }, true);
  }


  // Slot 41 : liste par parc, rédaction isolée et suivi des invitations.
  async function appelerAdminCg(body=null,offset=0){
    const base=String(config.workerAdminDataUrl||config.WORKER_ADMIN_DATA_URL||window.ADMIN_CONFIG?.API_ADMIN_DATA||"").replace(/\/+$/,"");
    if(!base)throw Error("Service de suivi administratif non configuré.");
    const u=new URL(base+"/parcs/convention-cg");
    if(!body)u.searchParams.set("offset",String(offset));
    const r=await fetch(u.href,{method:body?"POST":"GET",credentials:"include",cache:"no-store",headers:{Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(body?60000:15000)});
    const d=await r.json().catch(()=>null);
    if(r.status===401){redirigerConnexion();throw Error("Session administrateur expirée.");}
    if(!r.ok||d?.success!==true)throw Error(d?.message||(r.status===404?"Mise à jour des workers nécessaire. Le référentiel reste accessible.":"Suivi CG indisponible."));
    return d;
  }
  async function chargerParcsCg(){
    const lignes=[],ids=new Set();
    for(let offset=0;offset<=100000;offset+=100){
      const d=await appelerAdminCg(null,offset);
      if(d.document_code!=="convention-parc-cg"||!Array.isArray(d.rows)||!Number.isInteger(d.total)||d.total<0)throw Error("Liste des parcs inexploitable.");
      for(const p of d.rows){if(!CG_UUID(p.idparc)||ids.has(p.idparc)||!Array.isArray(p.responsables))throw Error("Périmètre des parcs incohérent.");ids.add(p.idparc);lignes.push(p);}
      if(lignes.length>=d.total||!d.rows.length){if(lignes.length!==d.total)throw Error("Liste modifiée pendant le chargement. Actualisez.");return lignes;}
    }
    throw Error("Liste des parcs trop volumineuse.");
  }
  const dateHeureCg=v=>v?formaterDateHeure(v):"";
  async function chargerParcSignature(id){
    if(!CG_UUID(id))throw Error("Identifiant de parc invalide.");
    const base=String(config.workerAdminDataUrl||config.WORKER_ADMIN_DATA_URL||window.ADMIN_CONFIG?.API_ADMIN_DATA||"").replace(/\/+$/,"");
    if(!base)throw Error("Service de suivi administratif non configuré.");
    const u=new URL(base+"/parcs/signatures/suivi");u.searchParams.set("idparc",id);
    const r=await fetch(u.href,{credentials:"include",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)});
    const d=await r.json().catch(()=>null);
    if(r.status===401){redirigerConnexion();throw Error("Session administrateur expirée.");}
    if(!r.ok||d?.success!==true||d.rows?.length!==1||d.rows[0].idparc!==id||typeof d.rows[0].parc!=="string")throw Error(d?.message||"Parc non confirmé par Signature.");
    return d.rows[0];
  }
  function afficherParcsCg(lignes){
    const frag=document.createDocumentFragment();
    for(const p of lignes){
      const tr=elementCgv("tr"),parc=elementCgv("td"),responsables=elementCgv("td"),signee=elementCgv("td"),proposition=elementCgv("td"),suivi=elementCgv("td");
      const lien=elementCgv("a","lcdp-link-secondary",p.parc);
      lien.href=urlAdmin(CHEMIN_ROUTE)+"?idparc="+encodeURIComponent(p.idparc);parc.append(lien);
      for(const m of p.responsables)responsables.append(elementCgv("p","",([m.prenomresp,m.nomresp].filter(Boolean).join(" ")||"Responsable maître")+(m.emailresp?" — "+m.emailresp:"")));
      if(p.derniere_validee)signee.append(elementCgv("strong","","Révision CG "+p.derniere_validee.revision),elementCgv("p","","Acceptée le "+dateHeureCg(p.derniere_validee.valide_le)));
      else signee.textContent="Aucune CG intégralement validée";
      const v=p.proposition,i=v?.invitation;
      if(v)proposition.append(elementCgv("strong","","Révision CG "+v.revision),elementCgv("p","",v.articles_acceptes+" / "+v.articles_a_valider+" article(s) accepté(s)"));
      else proposition.textContent="Aucune proposition en attente";
      const etats={a_envoyer:"Envoi à traiter",preparation:"Envoi en cours",envoyee:"En attente de validation",expiree:"Lien expiré",echec:"Envoi non confirmé"};
      suivi.append(elementCgv("p","",v?(i?etats[i.statut]||i.statut:"À transmettre"):"—"));
      if(i?.statut==="envoyee"&&i.expire_le)suivi.append(elementCgv("p","","Lien valable jusqu’au "+dateHeureCg(i.expire_le)));
      if(p.delai_grace?.grace_expiree)suivi.append(elementCgv("p","","Délai de grâce initial expiré."));
      const lienSuivi=elementCgv("a","lcdp-link-secondary","Suivi Signature");
      lienSuivi.href=urlAdmin("/ESPACE-ADMIN/B_PARCS/SignatureParc.html");suivi.append(lienSuivi);
      tr.append(parc,responsables,signee,proposition,suivi);frag.append(tr);
    }
    document.getElementById("lcdp-cg-lignes").replaceChildren(frag);
  }
  async function actualiserListeCg(force=false){
    if(listeCgOccupee&&!force)return;
    const etat=document.getElementById("lcdp-cg-etat"),b=document.getElementById("lcdp-cg-actualiser");
    if(!force)listeCgOccupee=true;b.disabled=true;etat.textContent="Chargement…";
    try{const lignes=await chargerParcsCg();afficherParcsCg(lignes);etat.textContent=lignes.length+" parc(s) rattaché(s) à un responsable maître.";}
    catch(e){document.getElementById("lcdp-cg-lignes").replaceChildren();etat.textContent=e.message||"Liste indisponible.";}
    finally{if(!force)listeCgOccupee=false;b.disabled=false;}
  }
  async function envoyerVersionAnnexes(v){
    if(!ANNEXES_INDIVIDUEL||!CG_UUID(v?.id))throw Error("Version des annexes non confirmée.");
    const suivi=await chargerParcSignature(PARC_DOCUMENT);
    const proposition=suivi.composants?.find(c=>c.code===CODE_DOCUMENT)?.proposition;
    if(proposition?.id!==v.id||proposition.invitation?.statut!=="a_envoyer")throw Error("Cette version n’est plus en attente d’envoi. Actualisez les versions.");
    if(!await demanderConfirmationVersion("Envoyer les annexes au parc ?","La version officielle "+v.revision+" du dossier de "+suivi.parc+" est transmise au responsable maître pour validation."))return;
    const api=String(config.workerAdminDataUrl||config.WORKER_ADMIN_DATA_URL||window.ADMIN_CONFIG?.API_ADMIN_DATA||"").replace(/\/+$/,"");
    if(!api)throw Error("Service d’envoi indisponible.");
    const res=await fetch(api+"/parcs/signatures/renvoi",{method:"POST",credentials:"include",cache:"no-store",headers:{Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify({idparc:PARC_DOCUMENT,idversion:v.id,document_code:CODE_DOCUMENT}),signal:AbortSignal.timeout(60000)});
    const d=await res.json().catch(()=>null);
    if(res.status===401){redirigerConnexion();throw Error("Session expirée.");}
    if(!res.ok||d?.success!==true||d.idparc!==PARC_DOCUMENT||d.idversion!==v.id||d.document_code!==CODE_DOCUMENT)throw Error(d?.message||"Envoi non confirmé.");
    await actualiserVersionsCgv();
    if(d.statut!=="envoyee"||d.expedition!==true||suiviAnnexesPublication?.id!==v.id||suiviAnnexesPublication.invitation?.statut!=="envoyee")throw Error("Envoi non confirmé. Consultez Signature avant une nouvelle tentative.");
    afficherStatus("Version envoyée au responsable maître.","saved");await afficherAlerte("Version officielle des annexes envoyée au responsable maître du parc pour validation.");
  }
  function afficherVersionsCgParc(data){
    const liste=parCgv("[data-cgv-versions-liste]");liste.replaceChildren();
    parCgv("[data-cgv-versions-etat]").textContent=data.versions.length?"Révisions archivées pour "+parcCgChoisi.parc+".":"Aucune révision officielle publiée pour ce parc. Le modèle commun ne constitue pas une révision du parc.";
    if(CG_INDIVIDUEL){
      const lien=elementCgv("a","lcdp-link-secondary","Consulter les versions officielles du modèle CG commun");
      lien.href=urlAdmin(CHEMIN_ROUTE)+"?referentiel=1#lcdp-cgv-versions";
      lien.target="_blank";lien.rel="noopener noreferrer";
      const acces=elementCgv("p");acces.append(lien);liste.append(acces);
    }
    if(data.versions.length){
      const body=tableauVersions(liste,["Révision","Date de création","Statut","Consulter","PDF"]);
      for(const v of data.versions){
        const tr=elementCgv("tr"),consulter=elementCgv("td"),pdf=elementCgv("td");
        consulter.append(commandeVersion("Consulter",()=>operationCgv(()=>consulterVersionCgv(v.id))));
        pdf.append(commandeVersion("PDF",()=>operationCgv(async()=>{
          const res=await fetch(endpointEditingAdmin()+cheminEditing(cgvBase+"/"+encodeURIComponent(v.id)+"/pdf"),{credentials:"include",cache:"no-store"});
          if(!res.ok||!String(res.headers.get("Content-Type")||"").startsWith("application/pdf"))throw Error("PDF indisponible.");
          const blob=await res.blob();if(!blob.size)throw Error("PDF vide.");
          const u=URL.createObjectURL(blob),a=elementCgv("a");a.href=u;a.download="LCDP_Convention réseau parc.pdf";
          document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);
        })));
        let statut=v.valide_le?"Acceptée le "+dateHeureCg(v.valide_le):v.remplace_le?"Remplacée le "+dateHeureCg(v.remplace_le):"À valider";
        if(ANNEXES_INDIVIDUEL&&!v.valide_le&&!v.remplace_le){
          const invitation=suiviAnnexesPublication?.id===v.id?suiviAnnexesPublication.invitation:null;
          if(invitation?.statut==="a_envoyer"){
            statut="Enregistrée — non envoyée";
            consulter.append(commandeVersion("Envoyer au parc",()=>operationCgv(()=>envoyerVersionAnnexes(v))));
          }else if(invitation?.statut==="envoyee")statut="Envoyée — en attente de validation";
          else if(invitation?.statut==="preparation")statut="Envoi en cours";
          else if(invitation?.statut==="echec")statut="Échec d’envoi";
          else if(invitation?.statut==="expiree")statut="Lien expiré";
          else statut="Suivi de l’envoi à vérifier dans Signature";
        }
        tr.append(elementCgv("td","",LIBELLE_REVISION+" "+v.revision),elementCgv("td","",dateCgv(v.datecreation)),elementCgv("td","",statut),consulter,pdf);body.append(tr);
      }
    }
    if(data.suite)liste.append(elementCgv("p","","Les 100 révisions les plus récentes sont affichées."));
  }
  const cheminRapprochement=()=>"/admin/"+CODE_DOCUMENT+"/rapprochement";
  async function chargerRapprochement(){
    const d=await appelerJson(cheminRapprochement());
    if(d.idparc!==PARC_DOCUMENT||d.code!==CODE_DOCUMENT||d.origine?.id!==documentCharge?.source_modele_id||![d.origine,d.base,d.modele].every(r=>CG_UUID(r?.id)&&typeof r.nom==="string")||!Number.isInteger(d.version)||!Array.isArray(d.differences)||!Array.isArray(d.ordre_modele)||!Array.isArray(d.ordre_parc)||typeof d.ordre_modifie!=="boolean")throw Error("Références du rapprochement non confirmées.");
    return d;
  }
  function afficherReferenceModele(d){
    const n=parCgv("[data-cgv-source-modele]");if(!n)return;
    n.textContent="Modèle d’origine : "+d.origine.nom+" — "+dateCgv(d.origine.datecreation)+". Modèle officiel actuel : "+d.modele.nom+(d.base.id!==d.origine.id?" — Dernier modèle examiné : "+d.base.nom:"")+". "+(d.base.id===d.modele.id?"Aucune évolution du modèle en attente.":"Des évolutions du modèle restent à examiner.");
  }
  async function actualiserReferenceModele(){
    try{afficherReferenceModele(await chargerRapprochement());}
    catch(e){const n=parCgv("[data-cgv-source-modele]");if(n)n.textContent="Référence du modèle non confirmée : "+String(e.message||e)+". Le brouillon du parc reste indépendant.";}
  }
  function afficherRapprochement(d){
    const panneau=parCgv("[data-cgv-rapprochement]");panneau.replaceChildren();panneau.hidden=false;
    const fermer=boutonCgv("Fermer",()=>{panneau.hidden=true;panneau.replaceChildren();});
    panneau.append(elementCgv("h2","lcdp-boxtext__title","Rapprochement avec le modèle officiel"),elementCgv("p","","Modèle examiné : "+d.base.nom+" — Modèle actuel : "+d.modele.nom),fermer);
    if(d.base.id===d.modele.id){panneau.append(elementCgv("p","","Aucune nouvelle évolution du modèle. La rédaction propre au parc reste intacte."));return;}
    panneau.append(elementCgv("p","","Pour chaque évolution, choisissez de conserver la rédaction du parc ou d’intégrer le contenu du modèle. Aucun autre article n’est remplacé."));
    const choix=[];
    const libelles={ajout:"Ajout",suppression:"Suppression",modification:"Modification"};
    for(const diff of d.differences){
      if(!diff||typeof diff.id!=="string"||!Object.hasOwn(libelles,diff.type))throw Error("Évolution non reconnue.");
      const carte=elementCgv("article","lcdp-editeur-contenu__bloc");
      carte.append(elementCgv("h3","lcdp-boxtext__title",libelles[diff.type]+" — "+(diff.apres?.titre||diff.avant?.titre||diff.id)));
      if(diff.deja_conforme)carte.append(elementCgv("p","","Le parc présente déjà le contenu du nouveau modèle."));
      else if(diff.personnalise)carte.append(elementCgv("p","","Attention : article personnalisé, absent ou ajouté dans le parc. Intégrer remplace uniquement cet article."));
      const details=elementCgv("details");details.append(elementCgv("summary","","Comparer les trois contenus"));
      for(const [titre,article] of [["Modèle examiné",diff.avant],["Rédaction du parc",diff.parc],["Nouveau modèle",diff.apres]]){
        const zone=elementCgv("section","lcdp-boxtext");
        zone.append(elementCgv("h4","lcdp-boxtext__title",titre));
        if(!article)zone.append(elementCgv("p","","Article absent"));
        else {zone.append(elementCgv("p","",article.titre));const contenu=elementCgv("div","lcdp-boxtext__content");contenu.innerHTML=nettoyerHtmlPourApercu(article.html);appliquerRoutes(contenu);zone.append(contenu);}
        details.append(zone);
      }
      const label=elementCgv("label","lcdp-editeur-contenu__titre-zone");
      label.append(elementCgv("span","lcdp-editeur-contenu__label","Décision"));
      const select=elementCgv("select","lcdp-editeur-contenu__titre");
      for(const [value,texte] of [["","Choisir une action"],["conserver","Conserver la rédaction du parc"],["integrer",diff.type==="suppression"?"Supprimer cet article du parc":"Intégrer cet article du modèle"]]){const opt=elementCgv("option","",texte);opt.value=value;select.append(opt);}
      label.append(select);carte.append(details,label);panneau.append(carte);choix.push({id:diff.id,select});
    }
    let accordOrdre=null;
    if(d.ordre_modifie){
      const label=elementCgv("label","");accordOrdre=elementCgv("input");accordOrdre.type="checkbox";
      label.append(accordOrdre,document.createTextNode(" Le modèle change l’ordre des articles. Je conserve l’ordre du parc et l’ajuste manuellement si nécessaire."));panneau.append(label);
    }
    if(!d.differences.length&&!d.ordre_modifie)panneau.append(elementCgv("p","","Le contenu du modèle ne présente aucune différence. Vous pouvez marquer cette version comme examinée."));
    const valider=boutonCgv("Enregistrer mes choix",()=>enregistrerRapprochement(d,choix,accordOrdre),true);
    const etat=elementCgv("p","");etat.setAttribute("role","status");etat.setAttribute("data-cgv-rapprochement-etat","");
    panneau.append(etat,valider);
  }
  async function ouvrirRapprochement(){
    if(requeteEnCours||!DOCUMENT_INDIVIDUEL||!documentCharge||!controleurEditeur)return;
    verrouillerActions(true);
    try{
      if(!await synchroniserBrouillon())return;
      const d=await chargerRapprochement();
      if(d.version!==documentCharge.version)throw Error("Le brouillon a changé. Rechargez la page.");
      afficherReferenceModele(d);afficherRapprochement(d);
    }catch(e){afficherStatus(String(e.message||e),"error");await afficherAlerte(String(e.message||e));}
    finally{verrouillerActions(false);}
  }
  async function enregistrerRapprochement(d,choix,accordOrdre){
    if(requeteEnCours)return;
    const etat=parCgv("[data-cgv-rapprochement-etat]");
    const decisions=choix.map(c=>({id:c.id,action:c.select.value}));
    if(decisions.some(c=>!["integrer","conserver"].includes(c.action))||(accordOrdre&&!accordOrdre.checked)){etat.textContent="Examinez chaque évolution et choisissez une action.";return;}
    verrouillerActions(true);
    try{
      if(!await synchroniserBrouillon())return;
      if(d.version!==documentCharge.version)throw Error("La rédaction a changé depuis la comparaison. Relancez le rapprochement.");
      if(!await demanderConfirmationVersion("Enregistrer le rapprochement ?","Les choix sont enregistrés pour ce document du parc. Seuls les articles explicitement sélectionnés sont modifiés. Les signatures et les versions publiées restent inchangées."))return;
      const r=await appelerJson(cheminRapprochement(),{method:"POST",body:{version:d.version,base_id:d.base.id,modele_id:d.modele.id,choix:decisions,ordre:"conserver"}});
      if(r.idparc!==PARC_DOCUMENT||r.code!==CODE_DOCUMENT||r.version!==d.version+1||r.source_modele_id!==d.origine.id||r.modele_examine_id!==d.modele.id||!Array.isArray(r.brouillon?.blocs))throw Error("Rapprochement non confirmé. Rechargez la page avant toute modification.");
      annulerMinuteur();documentCharge=r;modificationsLocales=false;conflitVersion=false;prochaineTentative=0;
      controleurEditeur.definirBlocs(r.brouillon.blocs);
      const secours=controleurEditeur.confirmerBrouillon(r.version,false);
      const panneau=parCgv("[data-cgv-rapprochement]");panneau.hidden=true;panneau.replaceChildren();
      actualiserMeta();await actualiserReferenceModele();
      afficherStatus(secours?"Rapprochement enregistré. Aucune publication individuelle.":"Rapprochement enregistré en base ; stockage de secours local indisponible.",secours?"saved":"error");
    }catch(e){if(etat?.isConnected)etat.textContent=String(e.message||e);afficherStatus(String(e.message||e),"error");await afficherAlerte(String(e.message||e));}
    finally{verrouillerActions(false);}
  }
  async function publierVersionDocumentParc(){
    if(ANNEXES_INDIVIDUEL){
      if(!controleurDossierAnnexes){await afficherAlerte("Ouvrez le dossier numérique des annexes pour publier.");return;}
      if(!await controleurDossierAnnexes.peutPublier()){await afficherAlerte("Enregistrez les saisies et ajoutez les fichiers sélectionnés avant de publier le dossier.");return;}
    }
    verrouillerActions(true);
    try{
      if(!ANNEXES_INDIVIDUEL)lireDocumentLocal();
      if(!await synchroniserBrouillon())return;
      const contrat=await chargerContenuContractuel(),identite=contrat.contenu.identite_contractuelle,s=identite.signataire;
      const nom=[s.prenom,s.nom].filter(Boolean).join(" ");
      const avertissement=identite.lcdp.demo?" ATTENTION : les données juridiques de LCDP sont en mode démonstration ; ce document n’est pas destiné à une contractualisation réelle.":"";
      const messagePublication=ANNEXES_INDIVIDUEL
        ?"La version officielle du dossier numérique des annexes de "+parcCgChoisi.parc+" est enregistrée avec les textes et les pièces associées. Aucun envoi automatique. Le bouton Envoyer au parc reste disponible dans Versions officielles."
        :"La publication concerne uniquement ce document du parc "+parcCgChoisi.parc+". Elle incorpore les deux parties, dont "+nom+", et transmet la demande de validation au responsable maître du parc.";
      if(!await demanderConfirmationVersion("Publier une version officielle ?",messagePublication+avertissement))return;
      const d=await appelerJson(cgvBase,{method:"POST",body:{version:documentCharge.version,empreinte_identite:contrat.empreinte_identite,...(ANNEXES_INDIVIDUEL?{empreinte_dossier:contrat.empreinte_dossier}:{}),...(propositionCg?{remplacer_id:propositionCg.id}:{})}});
      if(!CG_UUID(d.id)||d.idparc!==PARC_DOCUMENT||d.document_code!==CODE_DOCUMENT)throw Error("Publication du document du parc non confirmée.");
      await actualiserVersionsCgv();
      const base=d.deja_creee?"Version officielle inchangée.":"Version officielle enregistrée.";
      if(ANNEXES_INDIVIDUEL){
        const statut=suiviAnnexesPublication?.id===d.id?suiviAnnexesPublication.invitation?.statut:null;
        const msg=base+(statut==="a_envoyer"?" Aucun envoi au parc. Tu peux envoyer cette version depuis Versions officielles.":statut==="envoyee"?" Cette version est déjà envoyée au parc.":" Consultez Versions officielles ou Signature pour le suivi de l’envoi.");
        afficherStatus(msg,statut==="a_envoyer"||statut==="envoyee"?"saved":"error");await afficherAlerte(msg);return;
      }
      const envoi=d.envoi==="envoyee"?" Invitation acceptée par le service d’envoi.":d.envoi==="echec"?" Échec d’envoi enregistré. Consultez Signature.":d.envoi==="preparation"?" Envoi en cours de traitement.":d.envoi==="expiree"?" Invitation expirée. Consultez Signature.":" Envoi non confirmé. Consultez Signature.";
      const msg=base+envoi;
      afficherStatus(msg,d.envoi==="envoyee"?"saved":"error");await afficherAlerte(msg);
    }catch(error){const msg=String(error?.message||error);afficherStatus(msg,"error");await afficherAlerte(msg);}
    finally{verrouillerActions(false);}
  }
  async function initialiserPage() {
    const autorise = await verifierAcces();

    if (!autorise) return;

    if(CONVENTION_CG)document.getElementById("lcdp-cg-editeur").hidden=false;
    if(CONVENTION_CP){
      document.querySelector('[aria-label="Convention CP"]').hidden=true;
      document.getElementById("lcdp-cp-membres").hidden=true;
      document.getElementById("lcdp-cp-editeur").hidden=false;
    }
    if(DOCUMENT_INDIVIDUEL){
      if(!CG_UUID(PARC_DOCUMENT))throw Error("Identifiant de parc invalide.");
      parcCgChoisi=await chargerParcSignature(PARC_DOCUMENT);
      if(CG_INDIVIDUEL)document.getElementById("lcdp-cg-contexte").textContent="Parc : "+parcCgChoisi.parc+" — CG individualisées.";
      document.querySelector("#lcdp-cgv-redaction .lcdp-mentions-admin__titre").textContent=TITRE_DOCUMENT+" — "+parcCgChoisi.parc;
      document.querySelector("#lcdp-cgv-redaction .lcdp-mentions-admin__explication").textContent=ANNEXES_INDIVIDUEL
        ?"Renseignez les textes et ajoutez les pièces dans le dossier numérique. Publiez une version officielle, puis envoyez-la au parc depuis Versions officielles lorsque vous le souhaitez."
        :"La première ouverture initialise le brouillon depuis le modèle officiel. La rédaction reste propre à ce parc. Les deux parties enregistrées sont intégrées automatiquement dans l’aperçu et le PDF. Seule la publication déclenche une demande de validation.";
      document.querySelector("#lcdp-cgv-versions .lcdp-mentions-admin__explication").textContent="Historique des versions officielles propres à ce parc.";
    }else if(MODELE_CONVENTION){
      document.title=LIBELLE_MODELE+" - Administration - La Clé du Parc";
      if(CONVENTION_CG)document.getElementById("lcdp-cg-contexte").textContent="Modèle autonome — aucune demande de signature n’est déclenchée ici.";
      document.querySelector("#lcdp-cgv-redaction .lcdp-mentions-admin__titre").textContent=LIBELLE_MODELE;
      document.querySelector("#lcdp-cgv-redaction .lcdp-mentions-admin__explication").textContent="La publication rend le modèle officiel disponible. Elle ne modifie aucun parc ni dossier Signature.";
      document.querySelector("#lcdp-cgv-versions .lcdp-mentions-admin__titre").textContent=LIBELLE_MODELE+" — Versions officielles";
      document.querySelector("#lcdp-cgv-versions .lcdp-mentions-admin__explication").textContent="Historique autonome du modèle. La version officielle actuelle sert aux premières initialisations et aux rapprochements volontaires.";
    }

    const [data] = await Promise.all([
      chargerDocument(),
      initialiserBandeau(),
      initialiserMenuGauche()
    ]);

    documentCharge = data;
    await initialiserEditeur(data);

    const loading = document.querySelector(
      "[data-lcdp-mentions-loading]"
    );
    const actions = document.querySelector(
      "[data-lcdp-mentions-actions]"
    );

    loading.hidden = true;
    actions.hidden = false;

    document
      .querySelector("[data-lcdp-mentions-previsualiser]")
      ?.addEventListener("click", previsualiser);

    document.querySelector("[data-cgv-creer-version]")?.addEventListener("click", creerVersionCgv);
    document.querySelectorAll("[data-cgv-onglet]").forEach(b=>b.addEventListener("click",()=>montrerOngletCgv(b.dataset.cgvOnglet)));
    if(CONVENTION_CG&&!DOCUMENT_INDIVIDUEL&&location.hash==="#lcdp-cgv-versions")montrerOngletCgv("versions");
    else void actualiserVersionsCgv();

    actualiserMeta();
    afficherEtatBrouillonLocal();
    if(DOCUMENT_INDIVIDUEL)void actualiserReferenceModele();
    installerSauvegardeAuto();
    document.getElementById("lcdp-main-admin").hidden = false;
    if(ANNEXES_INDIVIDUEL&&ouvrirDossierAnnexesInitial)await ouvrirDossierAnnexesInitial();
  }

  window.addEventListener("beforeunload", (event) => {
    const dossierEnAttente=ANNEXES_INDIVIDUEL&&controleurDossierAnnexes?.peutQuitter()===false;
    if (!modificationsLocales && !sauvegardeEnCours && !dossierEnAttente) return;
    if (modificationsLocales) controleurEditeur?.sauvegarderBrouillon();
    event.preventDefault();
    event.returnValue = "";
  });

  initialiserPage().catch(async (error) => {
    console.error(error);

    const loading = document.querySelector(
      "[data-lcdp-mentions-loading]"
    );

    if(CONVENTION_CP){
      const etat=document.getElementById("lcdp-signature-statut");
      if(etat&&etat.textContent==="Chargement…")etat.textContent=String(error?.message||"Initialisation CP indisponible.");
    }

    if (loading) {
      loading.textContent = String(
        error?.message ||
        error ||
        "Impossible d’initialiser l’éditeur."
      );
    }

    const main = document.getElementById("lcdp-main-admin");

    if (main) {
      main.hidden = false;
    }
  });
})();
