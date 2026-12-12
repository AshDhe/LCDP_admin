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
      script.onerror = () => reject(new Error("Module indisponible : " + cle));
      document.body.appendChild(script);
    });
  }

  async function chargerBandeau() {
    const slot = $("lcdp-bandeau-slot");
    slot.replaceChildren(await chargerFragment(urlAdmin("/ESPACE-ADMIN/A_STRUCTURE/box-bandeau-nav-admin.html"),"Bandeau"));
    slot.querySelectorAll("[data-site-href]").forEach(el => {
      const chemin = el.dataset.siteHref || "";
      el.href = el.dataset.space === "admin" ? urlAdmin(chemin) : urlPublic(chemin);
    });
    slot.querySelectorAll("[data-site-src]").forEach(el => {
      el.src = urlObjet(String(el.dataset.siteSrc || "").replace(/^\/?OBJET\/?/, "/"));
    });
  }

  let operationApercu=0,tableInitialisee=false,controleurFiche=null;
  function libererFiche(){controleurFiche?.detruire?.();controleurFiche=null;}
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
      url.searchParams.delete("idparc");history.replaceState(null,"",url);
    }
    if(!tableInitialisee){tableInitialisee=true;await initialiserTable();}
    $(LISTE_ID).scrollIntoView({block:"start"});
  }

  async function afficherFiche(row) {
    const idparc=String(row?.idparc||"").trim();
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idparc))throw Error("Identifiant de parc invalide.");
    const u=new URL(location.href);
    if(u.searchParams.get("idparc")!==idparc){
      u.searchParams.set("idparc",idparc);
      history.pushState({...history.state,lcdpRetourVue:true},"",u.href);
    }
    const operation=++operationApercu;
    libererFiche();
    const contenu=$("lcdp-ficheparc-contenu"),lien=$("lcdp-ficheparc-ouvrir"),statut=$("lcdp-ficheparc-apercu-statut");
    contenu.replaceChildren();lien.hidden=true;lien.removeAttribute("href");
    statut.textContent="";statut.hidden=true;
    $(APERCU_ID).hidden=true;$(APERCU_ID).classList.add("lcdp-hidden");
    function afficherApercu(){
      $(LISTE_ID).hidden=true;
      $(APERCU_ID).hidden=false;$(APERCU_ID).classList.remove("lcdp-hidden");
    }
    try{
      const endpoint=String(config.workerParcAdminUrl||config.WORKER_PARC_ADMIN_URL||window.ADMIN_CONFIG?.API_PARC_ADMIN||"").replace(/\/+$/,"");
      if(!endpoint)throw Error("Service administrateur indisponible.");
      const r=await fetch(endpoint+"/edition-parc?idparc="+encodeURIComponent(idparc),{credentials:"include",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(20000)});
      const d=await r.json().catch(()=>null);
      if(operation!==operationApercu)return;
      if(!r.ok||d?.success!==true||d.parc?.idparc!==idparc)throw Error(d?.message||"Accès à la fiche administrative refusé.");
      const p=d.parc;
      window.SITE_BASE=String(config.publicBaseUrl||config.PUBLIC_BASE||"").replace(/\/+$/,"");
      // Le moteur public ne doit pas démarrer sa propre page dans l’espace ADMIN.
      // Le slot générique est monté uniquement après son chargement et DOMContentLoaded.
      if(document.readyState==="loading")await new Promise(resolve=>document.addEventListener("DOMContentLoaded",resolve,{once:true}));
      if(operation!==operationApercu)return;
      await chargerScript(urlObjet("/JSBASE/03-galerie.js"),"galerie-officielle");
      await chargerScript(urlPublic("/ESPACE-PUBLIC/fiche-parc.js"),"fiche-commune");
      if(operation!==operationApercu)return;
      const module=window.LCDP_FicheParc;
      if(typeof module?.monterPageDansConteneur!=="function"&&typeof module?.monterDansConteneur!=="function")throw Error("Contrôleur commun de fiche indisponible.");
      // L'aperçu administratif n'est pas conditionné au statut de publication.
      // Seuls les trois textes autorisés pour la fiche sont transmis au moteur.
      const fichePubliqueDisponible=["enligne","prepa"].includes(p.statut);
      const accesfiche={};
      const clefsAcces=["entree","zonereservee1","zonereservee2"];
      if(p.accesfiche && typeof p.accesfiche==="object"&&!Array.isArray(p.accesfiche)){
        for(const cle of clefsAcces)if(typeof p.accesfiche[cle]==="string")accesfiche[cle]=p.accesfiche[cle];
      }else{
        let detail=p.accesdetail;
        if(!detail||typeof detail!=="object"||Array.isArray(detail)){
          const lecture=await fetch(endpoint+"/accesdetail?idparc="+encodeURIComponent(idparc),{credentials:"include",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(20000)});
          if(operation!==operationApercu)return;
          if(lecture.status===403)detail={};
          else{
            const reponse=await lecture.json().catch(()=>null);
            if(!lecture.ok||reponse?.success!==true||reponse.parc?.idparc!==idparc)throw Error("Impossible de lire les textes d’accès autorisés.");
            detail=reponse.parc.accesdetail||{};
          }
        }
        for(const cle of clefsAcces)if(typeof detail?.[cle]?.texte==="string")accesfiche[cle]=detail[cle].texte;
      }
      const parc={idparc:p.idparc,nom:p.nom,dptmt:p.dptmt,prez:p.prez,exterieur:p.exterieur,texteOuvertureMois:p.texteOuvertureMois,latparc:p.latparc,lngparc:p.lngparc,localite:p.localite,latloc:p.latloc,lngloc:p.lngloc,validcarte:p.validcarte,statut:p.statut,photoseditorial:p.photoseditorial,accesfiche};
      const slot=document.createElement("div");slot.id="lcdp-fiche-parc-slot";
      // L'Admin fournit les données autorisées, pas une composition de fiche.
      const optionsFiche={
        vueInitiale:"fiche",
        sansSubstitution:true,
        partageAutorise:false,
        masquerFermeture:true,
        construireUrlObjet:urlObjet,
        chargerFragmentObjet:chemin=>chargerFragment(urlObjet(chemin),"Objet fiche parc"),
        chargerFicheParc:identifiant=>{
          if(identifiant!==idparc)throw Error("Identifiant de fiche inattendu.");
          return {parc};
        },
        onErreur:message=>{
          if(operation===operationApercu){statut.textContent=message;statut.hidden=false;}
        }
      };
      let controleur;
      if(typeof module.monterPageDansConteneur==="function"){
        controleur=await module.monterPageDansConteneur(slot,parc,optionsFiche);
      }else{
        // Compatibilité avec le contrôleur commun déjà publié lorsque les
        // déploiements Public et Admin ne sont pas simultanés.
        // Aucun gabarit ni moteur de fiche local : même objet Shift et contrôleur.
        const fragment=await optionsFiche.chargerFragmentObjet("/HTMLBASE/04-shift-detail-parc.html");
        if(operation!==operationApercu)return;
        const shift=fragment.querySelector("[data-lcdp-box-shift-detail-parc]");
        const hote=fragment.querySelector("[data-lcdp-shift-detail-parc-content]");
        if(!shift||!hote)throw Error("Enveloppe commune de fiche indisponible.");
        shift.classList.add("lcdp-box-shift-detail-parc--page");
        shift.dataset.lcdpShiftVue="fiche";
        shift.removeAttribute("role");shift.removeAttribute("aria-modal");
        shift.querySelector("[data-lcdp-shift-detail-parc-close]")?.remove();
        slot.replaceChildren(shift);
        controleur=await module.monterDansConteneur(hote,parc,{
          ...optionsFiche,
          modeUsage:"consultation-admin",
          onPartager:()=>{},
          onPlanning:()=>{},
          onReserver:()=>{},
          onReserverParc:()=>{},
          onVueChange:vue=>{
            shift.dataset.lcdpShiftVue=vue;
            // Le module antérieur ne connaît pas les options de partage ni
            // la politique sans substitution de la vue Carte dédiée.
            hote.querySelectorAll("[data-lcdp-fiche-parc-action-partager],[data-lcdp-fiche-parc-action-carte],[data-lcdp-fiche-parc-action-planning],[data-lcdp-fiche-parc-action-planifier]").forEach(n=>n.remove());
          }
        });
      }
      if(operation!==operationApercu){controleur?.detruire?.();return;}
      controleurFiche=controleur;
      contenu.replaceChildren(slot);
      if(fichePubliqueDisponible){
        lien.href=urlPublic("/ESPACE-PUBLIC/fiche-parc.html?idparc="+encodeURIComponent(idparc));lien.hidden=false;
      }
      afficherApercu();
    }catch(e){if(operation===operationApercu){contenu.replaceChildren();statut.textContent=e.message||"Impossible de charger l’aperçu.";statut.hidden=false;afficherApercu();}}
  }

  function installerPictogrammes(tableSlot) {
    const tbody = tableSlot.querySelector("[data-lcdp-table-lecture-admin-body]");
    if (!tbody) return;
    const dessiner = () => {
      tbody.querySelectorAll(".lcdp-table-lecture-admin__cell-action").forEach(bouton => {
        if (bouton.dataset.ficheparcIcone === "oui") return;
        const nom = bouton.closest("tr")?.cells?.[1]?.textContent?.trim() || "sélectionné";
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
      onCellActivate: ({row}) => afficherFiche(row)
    });
    installerPictogrammes(slot);
  }

  async function demarrer() {
    const garde = window.LCDP_GUARD_ADMIN;
    if (!garde || typeof garde.verifierAccesPageAdmin !== "function")
      throw new Error("Contrôle d’accès administrateur indisponible.");
    if (!await garde.verifierAccesPageAdmin()) return;
    const menu = window.LCDP_MENU_GAUCHE_ADMIN;
    if (!menu || typeof menu.initialiser !== "function")
      throw new Error("Menu administrateur indisponible.");

    await Promise.all([
      chargerBandeau(),
      menu.initialiser({slotId:"lcdp-menu-gauche-admin-slot",categorieActive:"parcs"})
    ]);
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
    const main = $("lcdp-main-admin");
    if (main) main.hidden = false;
    const page=$("lcdp-ficheparc-page");if(page){page.hidden=false;page.classList.remove("lcdp-hidden");}
    const slot = $(TABLE_ID);
    if (slot) {
      slot.replaceChildren();
      const message = document.createElement("p");
      message.setAttribute("role","alert");
      message.textContent = String(error?.message || "Impossible de charger la liste des parcs.");
      slot.appendChild(message);
    }
  });
})();
