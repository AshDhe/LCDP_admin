(() => {
  "use strict";
  const schema=[
    ["dptmt","Département"],["nom","Nom du parc"],["ficheparc","Fiche parc"],["arrdmt","Arrondissement"],["statut","Statut"],["datestatut","Date du statut"],
    ["emailresp","E-mail RESPARC"],["nomresp","Nom RESPARC"],["prenomresp","Prénom RESPARC"],["nomparccontact","Nom du parc (RESPARC)"],["tiktok","TikTok"],["abbaye","Abbaye"]
  ].map(([key,label])=>key==="ficheparc"
    // Réutilise le gabarit de largeur de la colonne d'action existante (88 px).
    ?{key,label,layoutKey:"parc_attribue",sortable:false,filterable:false}
    :{key,label});
  let lignes=[],controleur=null,config=null,chargement=false,identitesAutorisees=false;
  const texte=(row,key)=>{
    const v=row[key];
    if(v===null||v===undefined||v==="")return "—";
    if(key==="tiktok"||key==="abbaye")return v===true?"Oui":v===false?"Non":String(v);
    if(key==="datestatut"){const d=new Date(v);if(!Number.isNaN(d.getTime()))return new Intl.DateTimeFormat("fr-FR",{timeZone:"Europe/Paris",day:"2-digit",month:"2-digit",year:"numeric"}).format(d);}
    return String(v);
  };
  function afficher(rows,cols){
    const body=config.slot.querySelector("[data-lcdp-table-lecture-admin-body]"),f=document.createDocumentFragment();
    for(const row of rows){
      const tr=document.createElement("tr");
      for(const {key:k,layoutKey} of cols){
        const td=document.createElement("td");td.dataset.resparcCol=layoutKey||k;
        if(k==="nom"){
          const b=document.createElement("button");b.type="button";b.className="lcdp-table-lecture-admin__cell-action";b.textContent=texte(row,k);
          b.setAttribute("aria-label","Ouvrir la fiche administrative du parc "+texte(row,k));b.addEventListener("click",()=>config.ouvrir(row));td.append(b);
        }else if(k==="ficheparc"){
          const lien=document.createElement("a");lien.className="lcdp-ui-badge--action";
          lien.href=window.LCDP_urlAdmin("/ESPACE-ADMIN/B_PARCS/FicheParc.html?idparc="+encodeURIComponent(row.idparc));lien.target="_blank";lien.rel="noopener noreferrer";lien.textContent="Voir fiche";lien.title="Ouvrir l’aperçu administratif du parc";lien.setAttribute("aria-label","Voir la fiche du parc "+texte(row,"nom"));
          td.append(lien);
        }else if(k==="emailresp"&&identitesAutorisees&&row.emailresp===null){
          const b=document.createElement("button");b.type="button";b.className="lcdp-ui-badge--action";b.textContent="+ Ajouter";
          b.setAttribute("aria-label","Attribuer un responsable au parc "+texte(row,"nom"));b.addEventListener("click",()=>config.attribuer(row));td.append(b);
        }else td.textContent=texte(row,k);
        tr.append(td);
      }
      f.append(tr);
    }
    body.replaceChildren(f);
    config.slot.querySelector("[data-lcdp-table-lecture-admin-empty]").hidden=rows.length!==0;
  }
  async function actualiser(){
    if(!config||chargement)return;
    chargement=true;
    const error=config.slot.querySelector("[data-lcdp-table-lecture-admin-error]");
    try{
      error.hidden=true;
      const r=await fetch(config.endpoint+"/parcs/base",{credentials:"include",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(45000)});
      const d=await r.json().catch(()=>null);
      if(r.status===401){location.replace(window.LCDP_urlAdmin("/ESPACE-ADMIN/connexion-admin.html"));return;}
      if(!r.ok||d?.success!==true||!Array.isArray(d.rows)||d.rows.length!==d.total)throw Error(r.status===404?"Base Parc : déploiement du worker w-admin-data nécessaire.":d?.message||"Base Parc indisponible.");
      const ids=new Set(d.rows.map(row=>row.idparc));if(ids.size!==d.total||ids.has(undefined)||ids.has(null))throw Error("Référentiel non confirmé.");
      lignes=d.rows;identitesAutorisees=d.identites_autorisees===true;
      config.slot.querySelector("[data-lcdp-table-lecture-admin-scroll]").hidden=false;
      if(!controleur){
        // Insère les nouvelles colonnes sans réinitialiser l'ordre personnalisé.
        try{
          const cle="lcdp-admin-columns:parcs-base";
          const sauvegarde=JSON.parse(window.localStorage.getItem(cle)||"null");
          if(Array.isArray(sauvegarde)&&sauvegarde.length){
            const ordre=[...new Set(sauvegarde.filter(k=>schema.some(c=>c.key===k)))];
            for(const c of schema)if(c.key!=="ficheparc"&&c.key!=="nomparccontact"&&!ordre.includes(c.key))ordre.push(c.key);
            if(!ordre.includes("ficheparc"))ordre.splice(ordre.indexOf("nom")+1,0,"ficheparc");
            if(!ordre.includes("nomparccontact"))ordre.splice(ordre.indexOf("prenomresp")+1,0,"nomparccontact");
            window.localStorage.setItem(cle,JSON.stringify(ordre));
          }
        }catch(_){}
        controleur=window.LCDP_TABLE_LECTURE_ADMIN.initialiserLocale({
          resource:"parcs-base",columns:schema,head:config.slot.querySelector("[data-lcdp-table-lecture-admin-head]"),
          sortsRow:config.slot.querySelector("[data-lcdp-table-lecture-admin-sorts]"),filtersRow:config.slot.querySelector("[data-lcdp-table-lecture-admin-filters]"),
          getRows:()=>lignes,getValue:texte,renderRows:afficher,sortValue:(row,key)=>key==="datestatut"?(Date.parse(row[key])||0):texte(row,key),
          scrollTop:true,pagination:true,pageSize:100,floatingMulti:true,rememberFilters:true
        });
      }else controleur.actualiser();
      if(d.identites_autorisees!==true){error.textContent="Identités RESPARC réservées à l’administrateur principal.";error.hidden=false;}
    }catch(e){error.textContent=e.message||"Impossible de charger Base Parc.";error.hidden=false;}
    finally{chargement=false;}
  }
  async function initialiser(options){
    config=options;if(!config.endpoint)throw Error("Service de données non configuré.");
    const scroll=config.slot.querySelector("[data-lcdp-table-lecture-admin-scroll]");
    scroll.querySelector("table").id="lcdp-baseparc-table";
    scroll.tabIndex=0;scroll.setAttribute("role","region");scroll.setAttribute("aria-label","Base Parc, deux premières colonnes figées");
    await actualiser();
  }
  window.LCDP_BASE_PARC_TABLEAU=Object.freeze({initialiser,actualiser});
})();