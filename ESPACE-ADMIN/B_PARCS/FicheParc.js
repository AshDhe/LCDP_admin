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

  const urlMembre = path => typeof config.membreUrl === "function" ? config.membreUrl(path) :
    String(config.membreBaseUrl || config.MEMBRE_BASE || "").replace(/\/+$/, "") + path;
  const endpointParc = () => String(config.workerParcAdminUrl || config.WORKER_PARC_ADMIN_URL ||
    window.ADMIN_CONFIG?.API_PARC_ADMIN || "").replace(/\/+$/, "");
  const endpointData = () => String(config.workerAdminDataUrl || config.WORKER_ADMIN_DATA_URL ||
    window.ADMIN_CONFIG?.API_ADMIN_DATA || "").replace(/\/+$/, "");
  const elem = (tag, texte) => {
    const n = document.createElement(tag);
    if (texte !== undefined) n.textContent = texte;
    return n;
  };
  let operationApercu=0, tableInitialisee=false;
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
        await chargerScript(urlMembre("/ESPACE-PARC/rubrique-parc.js"),"rubriques-parc-communes");
        await chargerScript(urlObjet("/JSBASE/05-wraper-onglets.js"),"onglets");
      } finally { window.SITE_BASE = ancienneBase; }
      if (!window.LCDP_RUBRIQUES_PARC?.rendreVue || !window.LCDP_WRAPER_ONGLETS?.initialiser)
        throw Error("Moteur des rubriques Parc indisponible.");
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

  async function afficherConvention(zone, parc) {
    if(window.LCDP_ADMIN_AUTORISATION?.admin?.type!=="root")
      throw Error("La consultation des conventions est réservée à l’administrateur principal.");
    const base=endpointData(), query="?idparc="+encodeURIComponent(parc.idparc);
    const data=await lireJson(base,"/parcs/signatures/suivi"+query);
    if(data.rows?.length!==1||data.rows[0].idparc!==parc.idparc||!Array.isArray(data.rows[0].composants))
      throw Error("Convention du parc non confirmée.");
    const composants=data.rows[0].composants;
    await chargerScript(urlPublic("/ESPACE-PUBLIC/faq-accordeon.js"),"faq-commune");
    for(const [code,label] of [["cp","Conditions particulières"],["annexes","Annexes"],["cg","Conditions générales"]]){
      const section=elem("section"),titre=elem("h3",label);
      section.className="lcdp-stack";section.append(titre);zone.append(section);
      const c=composants.find(item=>item.code==="convention-parc-"+code);
      if(!c) {section.append(elem("p","Document non confirmé."));continue;}
      const v=c.acceptee;
      if(!v){section.append(elem("p","Aucune version acceptée pour ce parc."));continue;}
      const bouton=elem("button","Consulter la révision "+v.revision);bouton.type="button";bouton.className="lcdp-button lcdp-button-secondary";
      const detail=elem("div");section.append(bouton,detail);
      bouton.addEventListener("click",async()=>{
        bouton.disabled=true;detail.replaceChildren(elem("p","Chargement…"));
        try{
          const d=(await lireJson(base,"/parcs/signatures/suivi"+query+"&idversion="+encodeURIComponent(v.id))).document;
          if(d?.id!==v.id||d.idparc!==parc.idparc||d.document_code!==c.code||!Array.isArray(d.contenu?.blocs))
            throw Error("Archive non confirmée.");
          window.LCDP_FAQ.afficher(detail,d.contenu.blocs);
          if(d.pdf_base64&&d.empreinte_pdf){
            const pdf=elem("button","Télécharger le PDF accepté");pdf.type="button";pdf.className="lcdp-button lcdp-button-secondary";
            pdf.addEventListener("click",async()=>{
              pdf.disabled=true;
              try{
                const bytes=Uint8Array.from(atob(d.pdf_base64),x=>x.charCodeAt(0));
                const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
                if(hash!==d.empreinte_pdf||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")throw Error("Intégrité du PDF non confirmée.");
                const u=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"})),a=elem("a");
                a.href=u;a.download=c.code+".pdf";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);
              }catch(e){detail.append(elem("p",e.message));}finally{pdf.disabled=false;}
            });
            detail.prepend(pdf);
          }
        }catch(e){detail.replaceChildren(elem("p",e.message));}finally{bouton.disabled=false;}
      });
    }
  }

  async function afficherFiche(row) {
    const idparc=String(row?.idparc||"").trim();
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idparc))throw Error("Identifiant de parc invalide.");
    const u=new URL(location.href);
    if(u.searchParams.get("idparc")!==idparc){
      u.searchParams.set("idparc",idparc);u.searchParams.delete("vue");
      history.pushState({...history.state,lcdpRetourVue:true},"",u.href);
    }
    const operation=++operationApercu;
    const contenu=$("lcdp-ficheparc-contenu"),lien=$("lcdp-ficheparc-ouvrir"),statut=$("lcdp-ficheparc-apercu-statut"),nom=$("lcdp-ficheparc-nom");
    contenu.replaceChildren();lien.hidden=true;lien.removeAttribute("href");nom.textContent="";
    statut.textContent="Chargement des vues du parc…";statut.hidden=false;
    $(LISTE_ID).hidden=true;$(APERCU_ID).hidden=false;$(APERCU_ID).classList.remove("lcdp-hidden");
    try{
      const data=await lireJson(endpointParc(),"/edition-parc?idparc="+encodeURIComponent(idparc));
      if(operation!==operationApercu)return;
      if(data.parc?.idparc!==idparc)throw Error("Identifiant du parc retourné non conforme.");
      const p=data.parc;
      nom.textContent=String(p.nom||"Parc");
      if(["enligne","prepa"].includes(p.statut)){
        lien.href=urlPublic("/ESPACE-PUBLIC/fiche-parc.html?idparc="+encodeURIComponent(idparc));lien.hidden=false;
      }
      await chargerComposantsParc();
      const fragment=await chargerFragment(urlObjet("/HTMLBASE/05-wraper-onglets.html"),"Navigation des vues Parc");
      if(operation!==operationApercu)return;
      const module=window.LCDP_RUBRIQUES_PARC;
      contenu.replaceChildren(fragment);
      const vue=new URLSearchParams(location.search).get("vue")||"presentation";
      const tabs=window.LCDP_WRAPER_ONGLETS.initialiser({
        racine:contenu.querySelector("[data-lcdp-wraper-onglets]"),
        idPrefix:"lcdp-ficheparc-vues",ariaLabel:"Vues de l’espace Parc",onglets:module.vues,actif:vue
      });
      const nav={objet:urlObjet,publicUrl:urlPublic,fragment:url=>chargerFragment(url,"Composant Parc"),
        appliquerRoutes:racine=>window.LCDP_GABARIT_ADMIN.appliquerRoutesAdmin(racine)};
      let promesseFiche;
      const chargerFiche=parc=>{
        if(parc.idparc!==idparc)throw Error("Parc inattendu.");
        if(!promesseFiche)promesseFiche=chargerFicheAutorisee(p).catch(e=>{promesseFiche=null;throw e;});
        return promesseFiche;
      };
      const parc={idparc,nom:p.nom,dptmt:p.dptmt};
      const terminees=new Set(),enCours=new Set();
      async function selectionner(){
        if(operation!==operationApercu)return;
        const cle=tabs.boutons.find(b=>b.getAttribute("aria-selected")==="true")?.dataset.lcdpOnglet;
        if(!cle||!tabs.zones[cle])return;
        const adresse=new URL(location.href);
        if(cle==="presentation")adresse.searchParams.delete("vue");else adresse.searchParams.set("vue",cle);
        history.replaceState(history.state,"",adresse);
        if(terminees.has(cle)||enCours.has(cle))return;
        enCours.add(cle);
        const zone=tabs.zones[cle],cible=elem("div");
        zone.replaceChildren(elem("p","Chargement…"));
        try{
          if(cle==="convention")await afficherConvention(cible,parc);
          else {
            const rendu=await module.rendreVue(cle,{parc,contenu:cible,nav,chargerFiche,optionsFiche:{
              modeUsage:"consultation-admin",sansSubstitution:true,partageAutorise:false,
              masquerBoutonFermer:true
            }});
            if(!rendu)cible.append(elem("p","Cette rubrique ne contient actuellement aucun contenu dans l’espace Parc."));
          }
          if(operation===operationApercu){zone.replaceChildren(cible);terminees.add(cle);}
        }catch(e){if(operation===operationApercu)zone.replaceChildren(elem("p",e.message||"Vue indisponible."));}
        finally{enCours.delete(cle);}
      }
      tabs.boutons.forEach(b=>{
        b.addEventListener("click",()=>void selectionner());
        b.addEventListener("keydown",()=>void selectionner());
      });
      statut.hidden=true;
      await selectionner();
    }catch(e){if(operation===operationApercu){contenu.replaceChildren();statut.textContent=e.message||"Impossible de charger les vues.";statut.hidden=false;}}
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
