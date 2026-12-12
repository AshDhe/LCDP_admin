(() => {
  "use strict";

  const config = window.SITE_CONFIG || {};
  const CONVENTION_CP = document.body.hasAttribute("data-lcdp-convention-cp");
  const CONVENTION_ANNEXES = document.body.hasAttribute("data-lcdp-convention-annexes");
  const CONVENTION_CG = document.body.hasAttribute("data-lcdp-convention-cg");
  const CONDITIONS_PARC = document.body.hasAttribute("data-lcdp-conditions-parc");
  const CG_PARAMS=CONVENTION_CG?new URLSearchParams(location.search):null;
  const CG_PARC=CG_PARAMS?.get("idparc")||"";
  const CP_PARAMS=CONVENTION_CP?new URLSearchParams(location.search):null;
  const CP_INDIVIDUEL=CP_PARAMS?.has("idparc")===true;
  const ANNEXES_PARC=CONVENTION_ANNEXES?(new URLSearchParams(location.search).get("idparc")||""):"";
  const DOCUMENT_INDIVIDUEL=CP_INDIVIDUEL||CONVENTION_ANNEXES;
  const PARC_DOCUMENT=CG_PARC||(CP_PARAMS?.get("idparc")||"")||ANNEXES_PARC;
  const LIBELLE_REVISION=CONVENTION_ANNEXES?"Révision des annexes":CP_INDIVIDUEL?"Révision CP":"Révision CG";
  const CG_REFERENCE=CONVENTION_CG&&!CG_PARC&&CG_PARAMS.get("referentiel")==="1";
  const CG_LISTE=CONVENTION_CG&&!CG_PARC&&!CG_REFERENCE;
  const CG_UUID=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  let parcCgChoisi=null, listeCgOccupee=false, propositionCg=null;
  function cheminEditing(path){
    if(!CG_PARC&&!DOCUMENT_INDIVIDUEL)return path;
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
    const slot = document.getElementById("lcdp-bandeau-slot");

    if (!slot) return;

    slot.innerHTML = "";
    const fragment = await chargerFragmentAdmin(
      "/ESPACE-ADMIN/A_STRUCTURE/box-bandeau-nav-admin.html"
    );

    slot.appendChild(fragment);
    appliquerRoutes(slot);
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
    boutonVersion.textContent = DOCUMENT_INDIVIDUEL ? "Publier une version officielle" : CG_PARC ? "Enregistrer et envoyer pour validation" : CG_REFERENCE ? "Archiver une version du référentiel" : "Créer une version";
    boutonVersion.disabled = true;
    barreVersion.append(espace,boutonVersion);
    racine.prepend(barreVersion);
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
      box.append(titre,texte); contenu.append(box);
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
  function afficherListeCgv(data) {
    if(PARC_DOCUMENT){afficherVersionsCgParc(data);return;}
    const liste=parCgv("[data-cgv-versions-liste]");
    liste.replaceChildren();
    const etat=parCgv("[data-cgv-versions-etat]");
    etat.textContent=CG_REFERENCE?(data.versions.length?"Archives du référentiel commun — aucune ne constitue une convention signée.":"Aucune version du référentiel archivée."):data.versions.length?(data.applicable?"Version applicable désignée.":"Aucune version applicable sélectionnée."):"Aucune version officielle créée.";
    for(const v of data.versions){
      const card=elementCgv("article","lcdp-editeur-contenu__bloc");
      const actif=!CG_REFERENCE&&v.id===data.applicable;
      card.append(elementCgv("h2","lcdp-boxtext__title",v.nom),elementCgv("p","lcdp-editeur-contenu__aide",dateCgv(v.datecreation)+(actif?" — Version applicable":"")));
      const label=elementCgv("label","lcdp-editeur-contenu__titre-zone");
      label.append(elementCgv("span","lcdp-editeur-contenu__label","Nom de la version"));
      const input=elementCgv("input","lcdp-editeur-contenu__titre");input.type="text";input.maxLength=160;input.value=v.nom;label.append(input);
      const actions=elementCgv("div","lcdp-editeur-contenu__ordre");
      actions.append(
        boutonCgv("Renommer",()=>operationCgv(async()=>{const nom=input.value.trim();if(!nom)throw new Error("Nom de version obligatoire.");await appelerJson(cgvBase+"/"+v.id+"/renommer",{method:"POST",body:{nom}});await actualiserVersionsCgv();})),
        boutonCgv("Consulter",()=>operationCgv(()=>consulterVersionCgv(v.id)))
      );
      if (CONDITIONS_PARC || CONVENTION_CG || CONVENTION_CP) actions.append(boutonCgv("PDF",()=>operationCgv(async()=>{
        const res = await fetch(endpointEditingAdmin()+cgvBase+"/"+encodeURIComponent(v.id)+"/pdf",{credentials:"include",cache:"no-store"});
        if (!res.ok || !String(res.headers.get("Content-Type")||"").startsWith("application/pdf")) throw new Error("Export PDF indisponible.");
        const blob = await res.blob();
        if (!blob.size) throw new Error("PDF vide.");
        const url = URL.createObjectURL(blob);
        const lien = document.createElement("a");
        lien.href=url; lien.download=CONVENTION_CP ? "convention-parc-cp.pdf" : CONVENTION_CG ? "convention-parc-cg.pdf" : "conditions-utilisation-parc.pdf";
        document.body.append(lien); lien.click(); lien.remove();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      })));
      if(!CG_REFERENCE&&!actif)actions.append(boutonCgv("Rendre applicable",()=>operationCgv(async()=>{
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
        afficherListeCgv(data);
        if(DOCUMENT_INDIVIDUEL){
          propositionCg=data.versions.find(v=>!v.valide_le&&!v.remplace_le)||null;
          rendreDisponibiliteCgv(true);
        }else if(CG_PARC){
          propositionCg=data.versions.find(v=>!v.valide_le&&!v.remplace_le)||null;
          const disponible=parcCgChoisi?.eligible===true;
          const b=parCgv("[data-cgv-creer-version]");
          if(b)b.textContent=propositionCg?"Remplacer et envoyer pour validation":"Enregistrer et envoyer pour validation";
          rendreDisponibiliteCgv(disponible,!disponible?"Le responsable maître n’est pas encore éligible à l’envoi.":propositionCg?"Une proposition reste à valider. Enregistrez une rédaction modifiée pour la remplacer, ou relancez le lien depuis la liste des parcs.":"");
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
    if(CG_PARC){await creerVersionCgParc();return;}
    verrouillerActions(true);
    try{
      lireDocumentLocal();
      if(!await demanderConfirmationVersion(CG_REFERENCE?"Archiver le référentiel commun ?":"Créer une version de ce document ?",CG_REFERENCE?"Le brouillon est archivé sans envoyer de demande de signature et sans modifier les conventions des parcs.":"Le contenu de la rédaction est archivé dans une version indépendante. Il ne devient pas automatiquement applicable."))return;
      if(!await synchroniserBrouillon())return;
      const d=await appelerJson(cgvBase,{method:"POST",body:{version:documentCharge.version}});
      if(!d.id)throw new Error("Création de la version non confirmée.");
      await actualiserVersionsCgv();
      const message=CG_REFERENCE?"Version du référentiel archivée.":"Version officielle créée.";
      afficherStatus(message,"saved");
      await afficherAlerte(message);
    }catch(error){afficherStatus(String(error?.message||error),"error");await afficherAlerte(String(error?.message||error));}
    finally{verrouillerActions(false);}
  }

  async function previsualiser() {
    try {
      if (!controleurEditeur) throw new Error("Éditeur non initialisé.");
      if (!window.LCDP_APERCU_DOCUMENT_LEGAL?.ouvrir) throw new Error("Module de prévisualisation indisponible.");
      await window.LCDP_APERCU_DOCUMENT_LEGAL.ouvrir(CODE_DOCUMENT, {
        blocs: controleurEditeur.lireBrouillon()
      });
    } catch (error) {
      afficherStatus(String(error?.message || error || ""), "error");
    }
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
  function maitreCg(p){
    if(p?.eligible!==true||p.responsables?.length!==1)return null;
    const m=p.responsables[0];
    return CG_UUID(m?.idresp)&&typeof m.emailresp==="string"&&m.emailresp?m:null;
  }
  const dateHeureCg=v=>v?formaterDateHeure(v):"";
  async function envoyerCg(p,idversion){
    const m=maitreCg(p);
    if(!m||!CG_UUID(idversion))throw Error("Responsable maître ou proposition non éligible.");
    return appelerAdminCg({idparc:p.idparc,idversion,idresp:m.idresp,email_attendu:m.emailresp,confirmation:true});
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
      const etats={preparation:"Envoi en cours",envoyee:"En attente de validation",expiree:"Lien expiré",echec:"Envoi non confirmé"};
      suivi.append(elementCgv("p","",v?(i?etats[i.statut]||i.statut:"À transmettre"):"—"));
      if(i?.statut==="envoyee"&&i.expire_le)suivi.append(elementCgv("p","","Lien valable jusqu’au "+dateHeureCg(i.expire_le)));
      if(p.delai_grace?.grace_expiree)suivi.append(elementCgv("p","","Délai de grâce initial expiré."));
      if(!maitreCg(p))suivi.append(elementCgv("p","","Responsable maître non éligible à l’envoi."));
      if(v&&maitreCg(p)&&!["preparation","envoyee"].includes(i?.statut)){
        const bouton=boutonCgv(i?"Renvoyer l’invitation":"Envoyer l’invitation",async()=>{
          if(listeCgOccupee)return;
          listeCgOccupee=true;bouton.disabled=true;const m=maitreCg(p);
          try{
            if(!await demanderConfirmationVersion("Envoyer une invitation CG ?","Révision "+v.revision+" du parc "+p.parc+" à "+m.emailresp+". Le lien est valable 48 heures. Une relance ne renouvelle pas le délai de grâce initial."))return;
            const d=await envoyerCg(p,v.id);await actualiserListeCg(true);document.getElementById("lcdp-cg-etat").textContent=d.message;
          }catch(e){try{await actualiserListeCg(true);}catch{}document.getElementById("lcdp-cg-etat").textContent=e.message||"Invitation non confirmée.";}
          finally{listeCgOccupee=false;bouton.disabled=false;}
        });
        suivi.append(bouton);
      }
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
  function afficherVersionsCgParc(data){
    const liste=parCgv("[data-cgv-versions-liste]");liste.replaceChildren();
    parCgv("[data-cgv-versions-etat]").textContent=data.versions.length?"Révisions archivées pour "+parcCgChoisi.parc+".":"Aucune révision officielle pour ce parc.";
    for(const v of data.versions){
      const card=elementCgv("article","lcdp-editeur-contenu__bloc");
      card.append(elementCgv("h2","lcdp-boxtext__title",LIBELLE_REVISION+" "+v.revision),elementCgv("p","lcdp-editeur-contenu__aide",dateCgv(v.datecreation)+(v.valide_le?" — Acceptée le "+dateHeureCg(v.valide_le):v.remplace_le?" — Remplacée le "+dateHeureCg(v.remplace_le):" — À valider")));
      const actions=elementCgv("div","lcdp-editeur-contenu__ordre");
      actions.append(boutonCgv("Consulter",()=>operationCgv(()=>consulterVersionCgv(v.id))));
      actions.append(boutonCgv("PDF",()=>operationCgv(async()=>{
        const res=await fetch(endpointEditingAdmin()+cheminEditing(cgvBase+"/"+encodeURIComponent(v.id)+"/pdf"),{credentials:"include",cache:"no-store"});
        if(!res.ok||!String(res.headers.get("Content-Type")||"").startsWith("application/pdf"))throw Error("PDF indisponible.");
        const blob=await res.blob();if(!blob.size)throw Error("PDF vide.");
        const u=URL.createObjectURL(blob),a=elementCgv("a");a.href=u;a.download=CODE_DOCUMENT+".pdf";
        document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);
      })));
      card.append(actions);liste.append(card);
    }
    if(data.suite)liste.append(elementCgv("p","","Les 100 révisions les plus récentes sont affichées."));
  }
  async function publierVersionDocumentParc(){
    verrouillerActions(true);
    try{
      lireDocumentLocal();
      if(!await demanderConfirmationVersion("Publier une version officielle ?","La publication concerne uniquement ce document du parc "+parcCgChoisi.parc+". La rédaction seule ne modifie aucun statut."))return;
      if(!await synchroniserBrouillon())return;
      const d=await appelerJson(cgvBase,{method:"POST",body:{version:documentCharge.version,...(propositionCg?{remplacer_id:propositionCg.id}:{})}});
      if(!CG_UUID(d.id)||d.idparc!==PARC_DOCUMENT||d.document_code!==CODE_DOCUMENT)throw Error("Publication du document du parc non confirmée.");
      await actualiserVersionsCgv();
      const msg=d.deja_creee?"Version officielle inchangée.":"Version officielle enregistrée.";
      afficherStatus(msg,"saved");await afficherAlerte(msg);
    }catch(error){const msg=String(error?.message||error);afficherStatus(msg,"error");await afficherAlerte(msg);}
    finally{verrouillerActions(false);}
  }
  async function creerVersionCgParc(){
    verrouillerActions(true);
    let id=null;
    try{
      lireDocumentLocal();
      const p=parcCgChoisi,m=maitreCg(p);
      if(!m)throw Error("Le responsable maître n’est pas éligible à l’envoi.");
      const precedente=propositionCg;
      if(!await demanderConfirmationVersion(precedente?"Remplacer la proposition CG ?":"Enregistrer et transmettre les CG ?",precedente?"La révision "+precedente.revision+" de "+p.parc+" est remplacée si son contenu change. L’ancien lien est invalidé. Les acceptations strictement inchangées sont reportées pour le même responsable. Le nouveau lien est valable 48 heures sans prolonger le délai de grâce initial.":"Une révision propre au parc "+p.parc+" est archivée puis transmise à "+m.emailresp+". Le lien est valable 48 heures."))return;
      if(!await synchroniserBrouillon())return;
      const d=await appelerJson(cgvBase,{method:"POST",body:{version:documentCharge.version,...(precedente?{remplacer_id:precedente.id}:{})}});
      if(!CG_UUID(d.id)||d.idparc!==CG_PARC)throw Error("Création non confirmée.");
      id=d.id;
      if(d.deja_creee){await actualiserVersionsCgv();afficherStatus("Proposition inchangée. Utilisez la liste des parcs pour relancer le lien si nécessaire.","saved");return;}
      const envoi=await envoyerCg(p,id);
      await actualiserVersionsCgv();
      afficherStatus("Révision CG enregistrée et invitation envoyée.","saved");
      await afficherAlerte(envoi.message||"Invitation envoyée.");
    }catch(error){
      const msg=(id?"Révision CG archivée. Invitation non confirmée : ":"")+String(error?.message||error);
      if(id)await actualiserVersionsCgv();
      afficherStatus(msg,"error");await afficherAlerte(msg+(id?" Utilisez le suivi du parc pour renvoyer le lien si nécessaire.":""));
    }finally{verrouillerActions(false);}
  }
  async function initialiserPage() {
    const autorise = await verifierAcces();

    if (!autorise) return;

    if(CONVENTION_CG){
      if(CG_LISTE){
        await Promise.all([initialiserBandeau(),initialiserMenuGauche()]);
        document.getElementById("lcdp-cg-liste").hidden=false;
        document.getElementById("lcdp-main-admin").hidden=false;
        document.getElementById("lcdp-cg-actualiser").addEventListener("click",()=>actualiserListeCg());
        await actualiserListeCg();
        return;
      }
      document.getElementById("lcdp-cg-editeur").hidden=false;
      const contexte=document.getElementById("lcdp-cg-contexte");
      if(CG_PARC){
        if(!CG_UUID(CG_PARC))throw Error("Identifiant de parc invalide.");
        const parcs=await chargerParcsCg();
        parcCgChoisi=parcs.find(p=>p.idparc===CG_PARC);
        if(!parcCgChoisi)throw Error("Ce parc n’est pas rattaché à un responsable maître.");
        contexte.textContent="Parc : "+parcCgChoisi.parc+" — CG individualisées.";
        document.querySelector("#lcdp-cgv-redaction .lcdp-mentions-admin__explication").textContent="La rédaction est sauvegardée automatiquement pour ce parc. Enregistrer une révision déclenche une invitation à valider les articles. La version globale de la convention reste distincte.";
        document.querySelector("#lcdp-cgv-versions .lcdp-mentions-admin__explication").textContent="Historique des révisions propres au parc. Une révision CG est acceptée lorsque tous les articles présentés sont validés.";
      }else{
        contexte.textContent="Référentiel commun de rédaction — aucune demande de signature n’est déclenchée ici.";
        document.querySelector("#lcdp-cgv-versions .lcdp-mentions-admin__explication").textContent="Archives du référentiel commun. Elles ne constituent ni une convention signée ni une version applicable à un parc.";
        document.querySelector('[data-cgv-onglet="versions"]').textContent="Versions archivées";
        document.querySelector("#lcdp-cgv-redaction .lcdp-mentions-admin__explication").textContent="Ce brouillon commun sert de base à la première ouverture de l’éditeur de chaque parc. Sa modification n’écrase pas les brouillons individualisés.";
      }
    }

    if(DOCUMENT_INDIVIDUEL){
      // Les CP et les annexes utilisent le même éditeur individualisé.
      if(CP_INDIVIDUEL){
        document.querySelector('[aria-label="Convention CP"]').hidden=true;
        document.getElementById("lcdp-cp-membres").hidden=true;
        document.getElementById("lcdp-cp-editeur").hidden=false;
      }
      if(!CG_UUID(PARC_DOCUMENT))throw Error("Identifiant de parc invalide.");
      const parcs=await chargerParcsCg();
      parcCgChoisi=parcs.find(p=>p.idparc===PARC_DOCUMENT);
      if(!parcCgChoisi)throw Error("Ce parc n’est pas rattaché à un responsable maître.");
      document.querySelector("#lcdp-cgv-redaction .lcdp-mentions-admin__titre").textContent=TITRE_DOCUMENT+" — "+parcCgChoisi.parc;
      document.querySelector("#lcdp-cgv-redaction .lcdp-mentions-admin__explication").textContent="La rédaction est sauvegardée automatiquement pour ce parc. Seule la publication explicite crée une version officielle.";
      document.querySelector("#lcdp-cgv-versions .lcdp-mentions-admin__explication").textContent="Historique des versions officielles propres à ce parc.";
    }else if(CONVENTION_CP){
      if(typeof window.LCDP_SIGNATURE_PARC?.initialiserCP!=="function")throw Error("Module de signatures CP indisponible.");
      window.LCDP_SIGNATURE_PARC.initialiserCP();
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
    void actualiserVersionsCgv();

    actualiserMeta();
    afficherEtatBrouillonLocal();
    installerSauvegardeAuto();
    document.getElementById("lcdp-main-admin").hidden = false;
  }

  window.addEventListener("beforeunload", (event) => {
    if (!modificationsLocales && !sauvegardeEnCours) return;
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

    if(CG_LISTE){const etat=document.getElementById("lcdp-cg-etat");if(etat){document.getElementById("lcdp-cg-liste").hidden=false;etat.textContent=String(error?.message||"Liste indisponible.");}}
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
