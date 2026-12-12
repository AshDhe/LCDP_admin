(() => {
  "use strict";
  const config = window.SITE_CONFIG || {};
  const urlObjet = path => config.objetUrl(path);
  const urlPublic = path => config.publicUrl(path);
  const endpointParc = () => String(config.workerParcAdminUrl || config.WORKER_PARC_ADMIN_URL ||
    window.ADMIN_CONFIG?.API_PARC_ADMIN || "").replace(/\/+$/, "");
  async function chargerFragmentObjet(chemin) {
    const response = await fetch(urlObjet(chemin), {credentials:"same-origin",cache:"no-cache"});
    if (!response.ok) throw Error("Objet fiche parc indisponible : " + chemin);
    const template = document.createElement("template");
    template.innerHTML = (await response.text()).trim();
    return template.content.cloneNode(true);
  }
  function chargerScript(url) {
    return new Promise((resolve,reject) => {
      const script = document.createElement("script");
      script.src = url;
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(Error("Module de fiche parc indisponible.")); };
      document.head.append(script);
    });
  }
  let composants;
  function chargerComposants() {
    if (!composants) composants = (async () => {
      const ancienneBase = window.SITE_BASE;
      window.SITE_BASE = String(config.publicBaseUrl || config.PUBLIC_BASE || "").replace(/\/+$/, "");
      try {
        if (!window.LCDP_FicheParc) {
          await chargerScript(urlObjet("/JSBASE/03-galerie.js"));
          await chargerScript(urlPublic("/ESPACE-PUBLIC/fiche-parc.js"));
        }
      } finally { window.SITE_BASE = ancienneBase; }
      if (typeof window.LCDP_FicheParc?.monterDansConteneur !== "function")
        throw Error("Constructeur commun de fiche indisponible.");
      return window.LCDP_FicheParc;
    })().catch(e => { composants = null; throw e; });
    return composants;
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


  // La présentation administrative utilise uniquement le parc déjà lu via
  // /edition-parc. Aucune condition de diffusion, aucune requête fiche publique.
  async function monter(slot, parcAdmin, options = {}) {
    const [module, fiche, fragment] = await Promise.all([
      chargerComposants(), chargerFicheAutorisee(parcAdmin),
      chargerFragmentObjet("/HTMLBASE/04-shift-detail-parc.html")
    ]);
    const shift = fragment.querySelector("[data-lcdp-box-shift-detail-parc]");
    const hote = fragment.querySelector("[data-lcdp-shift-detail-parc-content]");
    if (!shift || !hote) throw Error("Enveloppe commune de fiche indisponible.");
    shift.classList.add("lcdp-box-shift-detail-parc--page");
    shift.dataset.lcdpShiftVue = "fiche";
    shift.removeAttribute("role");
    shift.removeAttribute("aria-modal");
    const fermer = shift.querySelector("[data-lcdp-shift-detail-parc-close]");
    if (typeof options.onFermer === "function") fermer?.addEventListener("click", options.onFermer);
    else fermer?.remove();
    const controleur = await module.monterDansConteneur(hote, fiche.parc, {
      modeUsage:"consultation-admin",
      vueInitiale:"fiche",
      sansSubstitution:true,
      partageAutorise:false,
      construireUrlObjet:urlObjet,
      chargerFragmentObjet,
      appliquerRoutes:racine=>window.LCDP_GABARIT_ADMIN.appliquerRoutesAdmin(racine),
      chargerFicheParc:identifiant=>{
        if (identifiant !== fiche.parc.idparc) throw Error("Identifiant de fiche inattendu.");
        return fiche;
      },
      onErreur:options.onErreur,
      onVueChange:vue=>{shift.dataset.lcdpShiftVue=vue;}
    });
    slot.replaceChildren(shift);
    return controleur;
  }
  window.LCDP_APERCU_PARC_ADMIN = Object.freeze({monter});
})();
