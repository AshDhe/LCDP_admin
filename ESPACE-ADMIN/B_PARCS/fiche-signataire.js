(() => {
  "use strict";
  if(window.LCDP_FICHE_SIGNATAIRE)return;
  const champsSignataire=[
    ["nature","Nature",true,0],["nom","Nom",true,150],["prenom","Prénom",true,150],
    ["raison_sociale","Raison sociale",false,250],["forme_juridique","Forme juridique",false,150],["qualite","Qualité / mandat",false,150],
    ["adresse1","Adresse",true,250],["adresse2","Complément d’adresse",false,250],["code_postal","Code postal",true,20],["ville","Ville",true,150],["pays","Pays",true,100],
    ["siret","SIRET",false,14],["tva","N° TVA",false,22]
  ];

  async function appel(api,body,sessionExpiree){
    if(!api)throw Error("Service administrateur non configuré.");
    const r=await fetch(api+"/parcs/signatures/signataire",{method:"POST",credentials:"include",cache:"no-store",headers:{Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
    const d=await r.json().catch(()=>null);
    if(r.status===401){sessionExpiree?.();throw Error("Session expirée.");}
    if(!r.ok||d?.success!==true)throw Error(d?.message||"Service signataire indisponible.");
    if(d.idparc!==body.idparc||(d.signataire!==null&&d.signataire?.idparc!==body.idparc))throw Error("Fiche du parc non confirmée.");
    return d;
  }
  async function monter(conteneur,{signataire:s,parc,verrouille=false,compact=true}){
    if(typeof window.LCDP_creerFormulaire!=="function")throw Error("Générateur de formulaire commun indisponible.");
    const champs=champsSignataire.filter(([key])=>!verrouille||s?.nature==="morale"||!["raison_sociale","forme_juridique"].includes(key)).map(([key,label,requis,max])=>({
      id:"lcdp-signataire-"+key,name:key,label,required:!verrouille&&requis,validationNative:true,
      type:key==="nature"&&!verrouille?"select":"text",maxlength:max||undefined,autocomplete:"off",
      value:verrouille?(key==="nature"?(s?.nature==="morale"?"Personne morale":"Personne physique"):String(s?.[key]??"")):s?.[key]??(key==="nature"?"physique":key==="pays"?"France":""),
      options:key==="nature"?[{value:"physique",label:"Personne physique"},{value:"morale",label:"Personne morale"}]:undefined
    }));
    const form=await window.LCDP_creerFormulaire(conteneur,{
      id:"lcdp-signature-signataire-form",ariaLabel:"Signataire contractuel",mode:verrouille?"lecture":"saisie",validationNative:true,reutiliserModeleChamp:true,
      formClassName:verrouille?"lcdp-box-formulaire--lecture-compacte":"",
      titre:"Signataire contractuel — "+parc,champs,
      boutons:[...(!verrouille?[{type:"submit",label:"Enregistrer",style:"lcdp-button-primary"}]:[]),{id:"lcdp-signature-signataire-fermer",type:"button",label:"Fermer",style:"lcdp-button-secondary"}]
    });
    if(!form)throw Error("Formulaire commun indisponible.");
    if(compact)conteneur.querySelector("[data-lcdp-box-formulaire-page]")?.classList.add("lcdp-box-formulaire-page--compact");
    else{
      const titre=conteneur.querySelector("[data-lcdp-formulaire-title]");
      if(titre?.tagName==="H1"){
        const h=document.createElement("h2");
        for(const a of titre.attributes)h.setAttribute(a.name,a.value);
        h.textContent=titre.textContent;titre.replaceWith(h);
      }
    }
    if(!verrouille){
      const nature=form.elements.namedItem("nature");
      form.elements.namedItem("siret").pattern="[0-9]{14}";
      function adapter(){const morale=nature.value==="morale";for(const k of ["raison_sociale","forme_juridique"]){const n=form.elements.namedItem(k);n.disabled=!morale;n.closest("[data-lcdp-box-champ-formulaire]").hidden=!morale;n.required=morale&&k==="raison_sociale";}form.elements.namedItem("qualite").required=morale;}
      nature.addEventListener("change",adapter);adapter();
    }
    return form;
  }
  function lireDonnees(form){
    return Object.fromEntries(champsSignataire.map(([k])=>{const n=form.elements.namedItem(k);return [k,n.disabled?null:n.value.trim()||null];}));
  }
  window.LCDP_FICHE_SIGNATAIRE=Object.freeze({monter,lireDonnees,appel});
})();
