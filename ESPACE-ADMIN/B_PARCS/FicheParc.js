(() => {
  "use strict";

  const config = window.SITE_CONFIG || {};
  const LISTE_ID = "lcdp-ficheparc-liste";
  const TABLE_ID = "lcdp-table-lecture-admin-slot";
  const APERCU_ID = "lcdp-ficheparc-apercu";
  const $ = id => document.getElementById(id);

  const urlAdmin = path => typeof window.LCDP_urlAdmin === "function" ? window.LCDP_urlAdmin(path) : path;
  const urlPublic = path => typeof window.LCDP_urlPublic === "function" ? window.LCDP_urlPublic(path) : path;
  const urlObjet = path => typeof window.LCDP_urlObjet === "function" ? window.LCDP_urlObjet(path) : path;

  async function chargerFragment(url, titre) {
    const response = await fetch(url, {method:"GET",credentials:"same-origin",cache:"no-cache"});
    if (!response.ok) throw new Error(titre + " indisponible.");
    const template = document.createElement("template");
    template.innerHTML = (await response.text()).trim();
    return template.content.cloneNode(true);
  }

  function chargerScript(url, cle) {
    if (document.querySelector('script[data-ficheparc-module="' + cle + '"]')) return Promise.resolve();
    return new Promise((resolve,reject) => {
      const script = document.createElement("script");
      script.src = url;
      script.defer = true;
      script.dataset.ficheparcModule = cle;
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(new Error("Module indisponible : " + cle)); };
      document.body.appendChild(script);
    });
  }

  async function initialiserFooter() {
    const slot = $("lcdp-footer-slot");
    slot.replaceChildren(await chargerFragment(urlObjet("/HTMLBASE/02-footer.html"), "Footer"));
    window.LCDP_GABARIT_ADMIN.appliquerRoutesAdmin(slot);
  }

  const endpointParc = () => String(config.workerParcAdminUrl || config.WORKER_PARC_ADMIN_URL ||
    window.ADMIN_CONFIG?.API_PARC_ADMIN || "").replace(/\/+$/, "");
  let operationApercu=0, tableInitialisee=false, controleurFiche=null;
  function libererFiche(){controleurFiche?.detruire?.();controleurFiche=null;}
  async function lireJson(endpoint, chemin) {
    if (!endpoint) throw Error("Service administrateur indisponible.");
    const r = await fetch(endpoint + chemin, {credentials:"include",cache:"no-store",
      headers:{Accept:"application/json"},signal:AbortSignal.timeout(20000)});
    const d = await r.json().catch(()=>null);
    if (!r.ok || d?.success !== true) throw Error(d?.message || "Lecture refusée (HTTP " + r.status + ").");
    return d;
  }
  async function retourListe(restauration=false) {
    if(restauration!==true&&new URLSearchParams(location.search).has("idparc")&&window.LCDP_NAVIGATION_RETOUR?.precedente()){
      window.LCDP_NAVIGATION_RETOUR.retourner();return;
    }
    operationApercu++;
    libererFiche();
    $("lcdp-ficheparc-contenu").replaceChildren();
    $(APERCU_ID).hidden=true;$(APERCU_ID).classList.add("lcdp-hidden");
    $(LISTE_ID).hidden=false;
    const url=new URL(location.href);
    if(url.searchParams.has("idparc")){
      url.searchParams.delete("idparc");url.searchParams.delete("vue");history.replaceState(null,"",url);
    }
    if(!tableInitialisee){await initialiserTable();tableInitialisee=true;}
    $(LISTE_ID).scrollIntoView({block:"start"});
  }

  let composantsEnCours;
  function chargerComposantsParc() {
    if(composantsEnCours)return composantsEnCours;
    composantsEnCours=(async()=>{
      const ancienneBase = window.SITE_BASE;
      window.SITE_BASE = String(config.publicBaseUrl || config.PUBLIC_BASE || "").replace(/\/+$/, "");
      try {
        await chargerScript(urlObjet("/JSBASE/03-galerie.js"),"galerie-officielle");
        await chargerScript(urlPublic("/ESPACE-PUBLIC/fiche-parc.js"),"fiche-commune");
      } finally { window.SITE_BASE = ancienneBase; }
      if (typeof window.LCDP_FicheParc?.monterPageDansConteneur!=="function")
        throw Error("Constructeur commun de fiche indisponible.");
    })().catch(e=>{composantsEnCours=null;throw e;});
    return composantsEnCours;
  }

  async function chargerFicheAutorisee(p) {
    const idparc = p.idparc;
    const accesfiche = {};
    const cles = ["entree","zonereservee1","zonereservee2"];
    if (p.accesfiche && typeof p.accesfiche==="object"&&!Array.isArray(p.accesfiche)) {
      for(const cle of cles) if(typeof p.accesfiche[cle]==="string") accesfiche[cle]=p.accesfiche[cle];
    } else {
      let detail = p.accesdetail;
      if (!detail || typeof detail!=="object" || Array.isArray(detail)) {
        const r = await fetch(endpointParc()+"/accesdetail?idparc="+encodeURIComponent(idparc),{
          credentials:"include",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(20000)});
        if(r.status===403) detail={};
        else {
          const d=await r.json().catch(()=>null);
          if(!r.ok||d?.success!==true||d.parc?.idparc!==idparc) throw Error("Impossible de lire les textes d’accès autorisés.");
          detail=d.parc.accesdetail||{};
        }
      }
      for(const cle of cles) if(typeof detail?.[cle]?.texte==="string") accesfiche[cle]=detail[cle].texte;
    }
    const parc = {idparc,nom:p.nom,dptmt:p.dptmt,prez:p.prez,exterieur:p.exterieur,
      texteOuvertureMois:p.texteOuvertureMois,latparc:p.latparc,lngparc:p.lngparc,
      localite:p.localite,latloc:p.latloc,lngloc:p.lngloc,validcarte:p.validcarte,
      statut:p.statut,photoseditorial:p.photoseditorial,accesfiche};
    return {parc,nomDepartement:p.nomDepartement||p.nomdepartement||""};
  }

  async function afficherFiche(row) {
    const idparc=String(row?.idparc||"").trim();
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idparc))throw Error("Identifiant de parc invalide.");
    const u=new URL(location.href);
    if(u.searchParams.get("idparc")!==idparc){
      u.searchParams.set("idparc",idparc);u.searchParams.delete("vue");
      history.pushState({...history.state,lcdpRetourVue:true},"",u.href);
    }else if(u.searchParams.has("vue")){
      u.searchParams.delete("vue");history.replaceState(history.state,"",u.href);
    }
    const operation=++operationApercu;
    libererFiche();
    const contenu=$("lcdp-ficheparc-contenu"),lien=$("lcdp-ficheparc-ouvrir"),statut=$("lcdp-ficheparc-apercu-statut");
    contenu.replaceChildren();lien.hidden=true;lien.removeAttribute("href");
    statut.textContent="Chargement de la fiche du parc…";statut.hidden=false;
    $(LISTE_ID).hidden=true;$(APERCU_ID).hidden=false;$(APERCU_ID).classList.remove("lcdp-hidden");
    try{
      const data=await lireJson(endpointParc(),"/edition-parc?idparc="+encodeURIComponent(idparc));
      if(operation!==operationApercu)return;
      if(data.parc?.idparc!==idparc)throw Error("Identifiant du parc retourné non conforme.");
      const p=data.parc;
      await chargerComposantsParc();
      const fiche=await chargerFicheAutorisee(p);
      if(operation!==operationApercu)return;
      // Le constructeur PUBLIC reste l'unique source de composition de la fiche.
      // Les données proviennent exclusivement du service ADMIN déjà autorisé.
      const slot=document.createElement("div");
      const controleur=await window.LCDP_FicheParc.monterPageDansConteneur(slot,fiche.parc,{
        vueInitiale:"fiche",
        sansSubstitution:true,
        partageAutorise:false,
        masquerFermeture:true,
        construireUrlObjet:urlObjet,
        chargerFragmentObjet:chemin=>chargerFragment(urlObjet(chemin),"Objet fiche parc"),
        appliquerRoutes:racine=>window.LCDP_GABARIT_ADMIN.appliquerRoutesAdmin(racine),
        chargerFicheParc:identifiant=>{
          if(identifiant!==idparc)throw Error("Identifiant de fiche inattendu.");
          return fiche;
        },
        onErreur:message=>{
          if(operation===operationApercu){statut.textContent=message;statut.hidden=false;}
        }
      });
      if(operation!==operationApercu){controleur?.detruire?.();return;}
      controleurFiche=controleur;
      contenu.replaceChildren(slot);
      if(["enligne","prepa"].includes(p.statut)){
        lien.href=urlPublic("/ESPACE-PUBLIC/fiche-parc.html?idparc="+encodeURIComponent(idparc));lien.hidden=false;
      }
      statut.hidden=true;
    }catch(e){if(operation===operationApercu){contenu.replaceChildren();statut.textContent=e.message||"Impossible de charger la fiche.";statut.hidden=false;}}
  }

  function installerPictogrammes(tableSlot) {
    const tbody = tableSlot.querySelector("[data-lcdp-table-lecture-admin-body]");
    if (!tbody) return;
    const dessiner = () => {
      tbody.querySelectorAll(".lcdp-table-lecture-admin__cell-action").forEach(bouton => {
        if (bouton.dataset.ficheparcIcone === "oui") return;
        const entetes = tableSlot.querySelector("[data-lcdp-table-lecture-admin-head]");
        const indexNom = Array.from(entetes?.cells || []).findIndex(cellule =>
          (cellule.querySelector("span")?.textContent || cellule.textContent).trim() === "Nom du parc");
        const nom = bouton.closest("tr")?.cells?.[indexNom]?.textContent?.trim() || "sélectionné";
        const icone = document.createElement("img");
        icone.src = urlObjet("/IMAG/PICTO/picto-presentation.svg");
        icone.alt = "";
        icone.width = 24;
        icone.height = 24;
        bouton.replaceChildren(icone);
        bouton.dataset.ficheparcIcone = "oui";
        bouton.setAttribute("data-lcdp-tooltip", "Afficher la fiche du parc " + nom);
        bouton.setAttribute("aria-label", bouton.getAttribute("data-lcdp-tooltip"));
      });
    };
    new MutationObserver(dessiner).observe(tbody, {childList:true,subtree:true});
    dessiner();
  }

  async function initialiserTable() {
    const slot = $(TABLE_ID);
    slot.replaceChildren(await chargerFragment(
      urlAdmin("/ESPACE-ADMIN/A_STRUCTURE/table-lecture-admin.html"),"Tableau des parcs"));

    const scroll = slot.querySelector("[data-lcdp-table-lecture-admin-scroll]");
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", "Fiche Parc, deux premières colonnes figées");
    scroll.querySelector("table").dataset.lcdpFrozenColumns = "2";

    await chargerScript(urlAdmin("/ESPACE-ADMIN/A_STRUCTURE/table-lecture-admin.js"),"table-lecture");
    await chargerScript(urlObjet("/JSBASE/07-diginum.js"),"diginum");

    const tableau = window.LCDP_TABLE_LECTURE_ADMIN;
    if (!tableau || typeof tableau.initialiser !== "function")
      throw new Error("Table de lecture administrative indisponible.");

    const endpoint = String(config.workerAdminDataUrl || config.WORKER_ADMIN_DATA_URL ||
      window.ADMIN_CONFIG?.API_ADMIN_DATA || "").replace(/\/+$/, "");
    if (!endpoint) throw new Error("Service de données administrateur non configuré.");

    await tableau.initialiser({
      slotId: TABLE_ID,
      endpoint,
      resource: "parcs-fiches",
      sessionStateKey: "lcdp-ficheparc-filtres",
      pageSize: 100,
      reorderableColumns: true,
      interactiveColumns: ["fiche"],
      interactiveLabel: "Afficher la fiche du parc",
      hiddenFilterColumns: ["fiche"],
      hiddenSortColumns: ["fiche"],
      initialSortKey: "nom",
      initialSortDirection: "asc",
      multipleFilterColumns: ["dptmt"],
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
          {value:"",label:"Tous"},
          {value:"1-basebrute",label:"1-basebrute"},
          {value:"2-aqualifier",label:"2-aqualifier"},
          {value:"2-ademarcher",label:"2-ademarcher"},
          {value:"3-nonqualifié",label:"3-nonqualifié"},
          {value:"3-encours",label:"3-encours"},
          {value:"3-refus",label:"3-refus"},
          {value:"prepa",label:"prepa"},
          {value:"enligne",label:"enligne"},
          {value:"horsligne",label:"horsligne"}
        ]
      },
      onCellActivate: async ({row, value}) => {
        try {
          const idparc = [row?.idparc, value].find(v =>
            typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.trim()));
          if(!idparc) throw Error("Identifiant du parc absent de la réponse du service de lecture.");
          await afficherFiche({...row, idparc:idparc.trim()});
        } catch(e) {
          const erreur=slot.querySelector("[data-lcdp-table-lecture-admin-error]");
          if(erreur){erreur.textContent=e.message||"Impossible d’ouvrir la fiche du parc.";erreur.hidden=false;}
          else throw e;
        }
      }
    });
    installerPictogrammes(slot);
  }

  async function demarrer() {
    const garde = window.LCDP_GUARD_ADMIN;
    if (!garde || typeof garde.verifierAccesPageAdmin !== "function")
      throw new Error("Contrôle d’accès administrateur indisponible.");
    if (!await garde.verifierAccesPageAdmin()) return;
    // Le garde initialise le titre, le bandeau et le menu via le gabarit commun.
    await initialiserFooter();
    $("lcdp-ficheparc-retour").addEventListener("click",()=>void retourListe());
    const idparc=new URLSearchParams(location.search).get("idparc");
    if(idparc){await afficherFiche({idparc});}else{tableInitialisee=true;await initialiserTable();}
    $("lcdp-main-admin").hidden=false;
    $("lcdp-ficheparc-page").hidden=false;
    $("lcdp-ficheparc-page").classList.remove("lcdp-hidden");
    window.addEventListener("popstate",()=>{
      const id=new URLSearchParams(location.search).get("idparc");
      if(id)void afficherFiche({idparc}).catch(console.error);else void retourListe(true).catch(console.error);
    });
  }

  demarrer().catch(error => {
    console.error("Fiche parc admin",error);
    const page = $("lcdp-ficheparc-page");
    const message = document.createElement("p");
    message.className = "lcdp-page-container";
    message.setAttribute("role", "alert");
    message.textContent = "Impossible de charger la page Fiche Parc. Rechargez la page. Si le problème persiste, reconnectez-vous à l’espace admin.";
    page?.before(message);
  });
})();
