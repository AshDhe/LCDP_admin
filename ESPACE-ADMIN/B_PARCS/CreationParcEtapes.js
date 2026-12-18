(() => {
  "use strict";

  const config = window.SITE_CONFIG || {};
  const ETAPES = [
    { key: "inscription", label: "Inscription" },
    { key: "localisation", label: "Localisation" },
    { key: "qualification", label: "Qualification" },
    { key: "card1", label: "Card1" },
    { key: "photos", label: "Photos" },
    { key: "finalisation", label: "Finalisation" }
  ];
  let onglets = null;
  let operationEnCours = false;

  function urlObjet(path) {
    return typeof window.LCDP_urlObjet === "function"
      ? window.LCDP_urlObjet(path) : path;
  }

  function urlAdmin(path) {
    return typeof window.LCDP_urlAdmin === "function"
      ? window.LCDP_urlAdmin(path) : path;
  }

  function endpointParcAdmin() {
    return String(
      config.workerParcAdminUrl ||
      config.WORKER_PARC_ADMIN_URL ||
      window.ADMIN_CONFIG?.API_PARC_ADMIN ||
      window.ADMIN_CONFIG?.API_PARC_ADMIN_URL || ""
    ).replace(/\/+$/, "");
  }

  function chargerScriptUneFois(src, marqueur) {
    if (document.querySelector('script[data-lcdp-creation-module="' + marqueur + '"]')) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.defer = true;
      script.dataset.lcdpCreationModule = marqueur;
      if (marqueur === "formulaire") script.dataset.lcdpScriptObjet = "/JSBASE/03-formulaire.js";
      if (marqueur === "onglets") script.dataset.lcdpScriptObjet = "/JSBASE/05-wraper-onglets.js";
      script.addEventListener("load", resolve, { once: true });
      script.addEventListener("error", () => reject(new Error("Module indisponible : " + marqueur)), { once: true });
      document.body.appendChild(script);
    });
  }

  function normaliserDepartement(value) {
    const texte = String(value || "").trim().toUpperCase();
    if (/^\d{1,2}$/.test(texte)) return texte.padStart(2, "0");
    if (/^\d{3}$/.test(texte) || texte === "2A" || texte === "2B") return texte;
    return "";
  }

  function afficherCompteRendu(status, data, type, dptmt, limit) {
    const mesures = {
      localisation: [["traites", "Parcs traités"], ["modifies", "Parcs modifiés"], ["erreurs", "Erreurs"]],
      qualification: [["traites", "Parcs traités"], ["qualifies", "Parcs qualifiés"], ["passesPrepa", "Passés en prépa"], ["passesNonConforme", "Non conformes"], ["erreurs", "Erreurs"]],
      card1: [["traites", "Parcs traités"], ["stagings", "Brouillons créés"], ["ignores", "Ignorés"], ["erreurs", "Erreurs"]]
    }[type] || [];
    const lignes = [data.message || "Opération terminée.", "Département : " + dptmt,
      "Limite : " + String(data.limite ?? limit)];
    for (const [cle, libelle] of mesures) lignes.push(libelle + " : " + String(data[cle] ?? 0));
    status.textContent = lignes.join("\n");
    status.dataset.state = Number(data.erreurs || 0) > 0 ? "warning" : "success";
  }

  async function initialiserEtapeAutomatique(key, titre) {
    const zone = onglets.zones[key];
    const champSlot = document.createElement("div");
    champSlot.id = "lcdp-creation-" + key + "-form-slot";
    zone.appendChild(champSlot);

    const form = await window.LCDP_creerFormulaire(champSlot.id, {
      id: "lcdp-creation-" + key + "-form",
      titre,
      ariaLabel: titre,
      champs: [
        { label: "Département", name: "dptmt", id: "lcdp-creation-" + key + "-dptmt",
          type: "text", required: true, autocomplete: "off" },
        { label: "Nombre maximum de parcs (1 à 50)", name: "limit",
          id: "lcdp-creation-" + key + "-limit", type: "number", required: true }
      ],
      bouton: {
        id: "lcdp-creation-" + key + "-executer",
        type: "submit", label: "Lancer " + titre.toLowerCase(),
        style: "lcdp-button-primary"
      }
    });
    if (!form) throw new Error("Formulaire " + titre + " indisponible.");
    const limiteChamp = form.elements.namedItem("limit");
    limiteChamp.value = "10";
    limiteChamp.min = "1";
    limiteChamp.max = "50";
    limiteChamp.step = "1";

    const avertissement = document.createElement("p");
    avertissement.textContent = "Traitement par lot : tous les parcs éligibles de ce département peuvent être concernés, pas seulement ceux qui viennent d’être inscrits.";
    avertissement.className = "lcdp-box-formulaire__note";
    avertissement.hidden = false;
    form.querySelector("[data-lcdp-formulaire-fields]")?.prepend(avertissement);

    const statut = document.createElement("p");
    statut.role = "status";
    statut.setAttribute("aria-live", "polite");
    statut.style.whiteSpace = "pre-line";
    zone.appendChild(statut);

    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (operationEnCours) return;
      const dptmt = normaliserDepartement(form.elements.namedItem("dptmt").value);
      const limit = Number(limiteChamp.value);
      if (!dptmt || !Number.isInteger(limit) || limit < 1 || limit > 50) {
        statut.textContent = "Département ou limite invalide (1 à 50).";
        statut.dataset.state = "error";
        return;
      }
      const endpoint = endpointParcAdmin();
      if (!endpoint) {
        statut.textContent = "Endpoint du worker parc admin non configuré.";
        statut.dataset.state = "error";
        return;
      }
      operationEnCours = true;
      const boutons = Array.from(document.querySelectorAll(
        "[data-lcdp-wraper-onglets] button[type='submit']"
      ));
      boutons.forEach(b => b.disabled = true);
      statut.textContent = "Traitement en cours pour le département " + dptmt + "…";
      statut.dataset.state = "";
      try {
        const reponse = await fetch(endpoint + "/" + key, {
          method: "POST", credentials: "include", cache: "no-store",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ dptmt, limit })
        });
        const data = await reponse.json().catch(() => null);
        if (reponse.status === 401 || reponse.status === 403) {
          window.location.replace(urlAdmin("/ESPACE-ADMIN/connexion-admin.html"));
          return;
        }
        if (!reponse.ok || !data) {
          throw new Error(data?.message || data?.detail || "Traitement impossible.");
        }
        afficherCompteRendu(statut, data, key, dptmt, limit);
      } catch (erreur) {
        statut.textContent = String(erreur?.message || erreur);
        statut.dataset.state = "error";
      } finally {
        operationEnCours = false;
        boutons.forEach(b => b.disabled = false);
      }
    });
  }


  async function initialiserQualification() {
    const zone=onglets.zones.qualification;
    const slot=document.createElement("div");slot.id="lcdp-creation-qualification-form-slot";zone.append(slot);
    const statuts=[
      ["1-basebrute","Base brute"],["2-aqualifier","À qualifier"],["2-ademarcher","À démarcher"],
      ["3-encours","En cours"],["3-nonqualifié","Non qualifiés"],["3-refus","Refus"],["prepa","En prépa"],
      ["enligne","En ligne"],["horsligne","Hors ligne"],["","Sans statut"]
    ];
    const libelleStatut=v=>statuts.find(s=>s[0]===(v??""))?.[1]||String(v??"");
    const form=await window.LCDP_creerFormulaire(slot.id,{
      id:"lcdp-creation-qualification-form",titre:"Qualification",ariaLabel:"Qualification",
      champs:[
        {label:"Département",name:"dptmt",id:"lcdp-creation-qualification-dptmt",type:"text",required:true,autocomplete:"off"},
        {label:"Statut des parcs",name:"statut",id:"lcdp-creation-qualification-statut",type:"select",options:statuts.map(([value,label])=>({value,label})),value:"1-basebrute"}
      ],
      boutons:[
        {id:"lcdp-creation-qualification-executer",type:"submit",label:"Afficher les parcs",style:"lcdp-button-primary"},
        {id:"lcdp-qualification-completer",type:"button",label:"Compléter",style:"lcdp-button-primary",disabled:true},
        {id:"lcdp-qualification-requalifier",type:"button",label:"Requalifier",style:"lcdp-button-secondary",disabled:true}
      ]
    });
    if(!form)throw Error("Formulaire de qualification indisponible.");
    const dpt=form.elements.namedItem("dptmt"),filtre=form.elements.namedItem("statut");
    filtre.value="1-basebrute";
    const charger=form.querySelector("#lcdp-creation-qualification-executer"),completer=form.querySelector("#lcdp-qualification-completer"),requalifier=form.querySelector("#lcdp-qualification-requalifier");
    if(!dpt||!filtre||!charger||!completer||!requalifier)throw Error("Commandes de qualification incomplètes.");
    const aide=document.createElement("p");aide.className="lcdp-box-formulaire__note";aide.textContent="Sélectionnez 1 à 5 parcs. Compléter conserve les critères déjà renseignés ; Requalifier les réévalue.";aide.hidden=false;
    const liste=document.createElement("fieldset");liste.className="lcdp-box-formulaire__fields";liste.hidden=true;
    const legende=document.createElement("legend");legende.textContent="Parcs à traiter";
    const compteur=document.createElement("p");compteur.setAttribute("role","status");compteur.className="lcdp-box-formulaire__note";
    const lignes=document.createElement("div");lignes.className="lcdp-box-formulaire__fields";liste.append(legende,compteur,lignes);
    const note=document.createElement("p");note.className="lcdp-box-formulaire__note";note.setAttribute("role","status");note.setAttribute("aria-live","polite");note.hidden=false;
    const rapport=document.createElement("ul");rapport.setAttribute("aria-label","Résultats de qualification");rapport.hidden=true;
    const champs=form.querySelector("[data-lcdp-formulaire-fields]");
    if(!champs)throw Error("Champs de qualification indisponibles.");
    champs.append(aide,liste,note,rapport);
    let parcs=[],selection=new Set(),contexte=null,confirmation=false,occupe=false;
    const resetConfirmation=()=>{confirmation=false;requalifier.textContent="Requalifier";};
    function controles() {
      const n=selection.size;
      compteur.textContent=n+" / 5 sélectionnés — "+parcs.length+" parc(s) dans la liste";
      dpt.disabled=occupe;filtre.disabled=occupe;charger.disabled=occupe;
      completer.disabled=occupe||!contexte||n<1||n>5;
      requalifier.disabled=completer.disabled;
      for(const input of lignes.querySelectorAll("input[type=checkbox]"))input.disabled=occupe||(!input.checked&&n>=5);
    }
    function vider() {
      contexte=null;parcs=[];selection.clear();lignes.replaceChildren();liste.hidden=true;resetConfirmation();controles();
    }
    function invalider() {if(occupe)return;vider();rapport.replaceChildren();rapport.hidden=true;note.textContent="Affichez la liste pour ce département et ce statut.";}
    dpt.addEventListener("input",invalider);dpt.addEventListener("change",invalider);filtre.addEventListener("change",invalider);
    async function appel(method,params) {
      const endpoint=endpointParcAdmin();if(!endpoint)throw Error("Endpoint du worker parc admin non configuré.");
      const url=new URL(endpoint+"/qualification");
      if(method==="GET")for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
      const r=await fetch(url,{method,credentials:"include",cache:"no-store",headers:method==="POST"?{"Content-Type":"application/json",Accept:"application/json"}:{Accept:"application/json"},body:method==="POST"?JSON.stringify(params):undefined});
      const data=await r.json().catch(()=>null);
      if(r.status===401||r.status===403){window.location.replace(urlAdmin("/ESPACE-ADMIN/connexion-admin.html"));throw Error("Autorisation requise.");}
      if(!r.ok||!data)throw Error(data?.message||"Service qualification indisponible. Vérifiez le worker parc admin.");
      return data;
    }
    async function afficherListe(conserverRapport=false) {
      const dptmt=normaliserDepartement(dpt.value),statut=filtre.value;
      vider();
      if(!conserverRapport){rapport.replaceChildren();rapport.hidden=true;}
      if(!dptmt){note.textContent="Département invalide.";return;}
      try{
        const data=await appel("GET",{dptmt,statut});
        if(data.success!==true||data.dptmt!==dptmt||data.statut!==statut||!Array.isArray(data.parcs))throw Error("Inventaire de qualification non reconnu.");
        parcs=data.parcs;contexte={dptmt,statut};
        for(const parc of parcs) {
          const label=document.createElement("label");label.className="lcdp-box-champ-formulaire__checkbox-line";
          const input=document.createElement("input");input.type="checkbox";input.value=parc.idparc;
          const texte=document.createElement("span");texte.textContent=String(parc.nom||"Parc sans nom")+" — "+parc.criteres+"/5 critères renseignés"+(parc.localisationComplete?"":" — localisation incomplète");
          label.append(input,texte);lignes.append(label);
          input.addEventListener("change",()=>{
            if(input.checked){if(selection.size>=5){input.checked=false;}else selection.add(parc.idparc);}
            else selection.delete(parc.idparc);
            resetConfirmation();note.textContent="";controles();
          });
        }
        liste.hidden=false;
        if(!conserverRapport)note.textContent=parcs.length?"Cochez les parcs à traiter.":"Aucun parc pour ce département et ce statut.";
      }catch(e){note.textContent=String(e?.message||e);}
      finally{controles();}
    }
    form.addEventListener("submit",async e=>{
      e.preventDefault();if(operationEnCours)return;
      operationEnCours=true;occupe=true;controles();note.textContent="Chargement des parcs…";
      try{await afficherListe();}finally{occupe=false;operationEnCours=false;controles();}
    });
    async function traiter(mode) {
      if(operationEnCours||!contexte||selection.size<1||selection.size>5)return;
      if(contexte.dptmt!==normaliserDepartement(dpt.value)||contexte.statut!==filtre.value){invalider();return;}
      if(mode==="requalifier"&&!confirmation) {
        confirmation=true;requalifier.textContent="Confirmer la requalification";
        note.textContent="Confirmez la réévaluation des critères de "+parcs.filter(p=>selection.has(p.idparc)).map(p=>p.nom).join(", ")+".";
        return;
      }
      const payload={...contexte,ids:[...selection],mode,confirmation:mode==="requalifier"&&confirmation};
      operationEnCours=true;occupe=true;controles();resetConfirmation();
      note.textContent="Qualification des "+payload.ids.length+" parcs sélectionnés…";
      rapport.replaceChildren();rapport.hidden=true;
      try{
        const data=await appel("POST",payload);
        if(!Array.isArray(data.details)||data.traites!==payload.ids.length||data.details.some(p=>!payload.ids.includes(p.idparc)))throw Error("Compte rendu non reconnu. Actualisez la liste.");
        const noms={parcprive:"Caractère privé",parcpleinair:"Plein air",pleinairexception:"Plein air exceptionnel",notoriete:"Notoriété",qualifmotif:"Motif",statut:"Statut",datestatut:"Date du statut",gpeprio:"Priorité"};
        for(const detail of data.details){
          const li=document.createElement("li");
          li.textContent=detail.nom+" : "+(detail.success?(detail.champs_modifies.length?"modifié ("+detail.champs_modifies.map(c=>noms[c]||c).join(", ")+")":"aucune modification")+" — "+libelleStatut(detail.statut):"erreur — "+detail.message);
          rapport.append(li);
        }
        rapport.hidden=false;
        note.textContent=data.message+" "+data.modifies+" modifié(s), "+data.ignores+" inchangé(s), "+data.erreurs+" erreur(s).";
        await afficherListe(true);
      }catch(e){note.textContent=String(e?.message||e)+" Actualisez la liste avant de relancer.";vider();}
      finally{occupe=false;operationEnCours=false;controles();}
    }
    completer.addEventListener("click",()=>void traiter("completer"));
    requalifier.addEventListener("click",()=>void traiter("requalifier"));
    controles();
  }

  function creerBouton(texte, action) {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "lcdp-button lcdp-button-primary";
    bouton.textContent = texte;
    bouton.addEventListener("click", action);
    return bouton;
  }

  function initialiserEtapePhotos() {
    const zone = onglets.zones.photos;
    const aide = document.createElement("p");
    aide.textContent = "Importer jusqu’à six images pour un parc en statut prépa ou en ligne, avec l’outil UploadIMG existant.";
    zone.appendChild(aide);
    zone.appendChild(creerBouton("Importer des photographies", async () => {
      try {
        if (operationEnCours) return;
        await chargerScriptUneFois(
          urlAdmin("/ESPACE-ADMIN/B_PARCS/upload-img-admin.js"), "upload-img-admin"
        );
        if (typeof window.LCDP_UPLOAD_IMG_ADMIN?.ouvrirWorkflow !== "function") {
          throw new Error("Outil UploadIMG indisponible.");
        }
        await window.LCDP_UPLOAD_IMG_ADMIN.ouvrirWorkflow();
      } catch (erreur) {
        const erreurElt = document.createElement("p");
        erreurElt.role = "alert";
        erreurElt.textContent = String(erreur?.message || erreur);
        zone.appendChild(erreurElt);
      }
    }));
  }

  function initialiserFinalisation() {
    const zone = onglets.zones.finalisation;
    const texte = document.createElement("p");
    texte.textContent =
      "Les étapes précédentes n’entraînent pas automatiquement la mise en ligne du parc. " +
      "La fiche et son statut restent à contrôler avant publication.";
    zone.appendChild(texte);
    const lien = document.createElement("a");
    lien.href = urlAdmin("/ESPACE-ADMIN/B_PARCS/MiseAJourParc.html");
    lien.className = "lcdp-button lcdp-button-primary";
    lien.textContent = "Consulter ou modifier une fiche Parc";
    zone.appendChild(lien);
  }

  async function initialiser() {
    const slot = document.getElementById("lcdp-creation-onglets-slot");
    const menu = document.getElementById("lcdp-nouveauparc-menu-slot");
    const formulaire = document.getElementById("lcdp-nouveauparc-form-slot");
    const statut = document.getElementById("lcdp-nouveauparc-status");
    if (!slot || !menu || !formulaire || !statut) {
      throw new Error("Structure des étapes Création Parc incomplète.");
    }
    await Promise.all([
      chargerScriptUneFois(urlObjet("/JSBASE/05-wraper-onglets.js"), "onglets"),
      chargerScriptUneFois(urlObjet("/JSBASE/03-formulaire.js"), "formulaire")
    ]);

    slot.innerHTML = '<section class="lcdp-wraper-onglets" data-lcdp-wraper-onglets>' +
      '<div class="lcdp-wraper-onglets__navigation" data-lcdp-wraper-onglets-navigation></div>' +
      '<div class="lcdp-wraper-onglets__contenu"></div></section>';
    const racine = slot.querySelector("[data-lcdp-wraper-onglets]");
    onglets = window.LCDP_WRAPER_ONGLETS.initialiser({
      racine, onglets: ETAPES, idPrefix: "lcdp-creation-parc",
      ariaLabel: "Étapes de création du parc"
    });
    onglets.zones.inscription.append(menu, formulaire, statut);

    await initialiserEtapeAutomatique("localisation", "Localisation");
    await initialiserQualification();
    await initialiserEtapeAutomatique("card1", "Card1");
    initialiserEtapePhotos();
    initialiserFinalisation();

    const bouton = menu.querySelector("button");
    if (bouton) bouton.click();
  }

  function apresInscription(parcs, resultat) {
    if (!onglets || Number(resultat?.inserted || 0) < 1) return;
    const departements = [...new Set(
      (Array.isArray(parcs) ? parcs : []).map(p => normaliserDepartement(p?.dptmt)).filter(Boolean)
    )];
    if (departements.length === 1) {
      for (const key of ["localisation", "qualification", "card1"]) {
        const input = onglets.zones[key].querySelector('input[name="dptmt"]');
        if (input) {input.value = departements[0];if(key==="qualification")input.dispatchEvent(new Event("change"));}
      }
      onglets.activer("localisation");
    }
  }

  window.LCDP_INITIALISER_CREATION_PARC = initialiser;
  window.LCDP_CREATION_PARC_ENREGISTRE = apresInscription;
})();