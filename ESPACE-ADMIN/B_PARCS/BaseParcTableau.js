(() => {
  "use strict";
  const schema=[
    ["dptmt","Département"],["nom","Nom du parc"],["ficheparc","Fiche parc"],["arrdmt","Arrondissement"],["statut","Statut"],["datestatut","Date du statut"],
    ["emailresp","E-mail RESPARC"],["nomresp","Nom RESPARC"],["prenomresp","Prénom RESPARC"],["nomparccontact","Nom du parc (RESPARC)"],["tiktok","TikTok"],["abbaye","Abbaye"]
  ].map(([key,label])=>key==="ficheparc"
    ?{key,label,sortable:false,filterable:false}
    :{key,label});
  const statuts=Object.freeze([
    {key:"enligne",label:"En ligne",statut:"enligne"},
    {key:"prepa",label:"En prépa",statut:"prepa"},
    {key:"encours",label:"En cours",statut:"3-encours"},
    {key:"ademarcher",label:"À démarcher",statut:"2-ademarcher"},
    {key:"aqualifier",label:"À qualifier",statut:"2-aqualifier"},
    {key:"basebrute",label:"Base brute",statut:"1-basebrute"},
    {key:"nonqualifie",label:"Non qualifiés",statut:"3-nonqualifié"},
    {key:"tous",label:"Tous les parcs",statut:null}
  ].map(item=>Object.freeze(item)));
  let lignes=[],config=null,chargement=null,identitesAutorisees=false;
  let revision=0, indexParc=new Map(), lignesStatut=new Map();
  const controleurs=new Map(), revisionsControleurs=new Map();
  const dateFormat=new Intl.DateTimeFormat("fr-FR",{timeZone:"Europe/Paris",day:"2-digit",month:"2-digit",year:"numeric"});
  const dates=new Map();
  const texte=(row,key)=>{
    const v=row[key];
    if(v===null||v===undefined||v==="")return "—";
    if(key==="tiktok"||key==="abbaye")return v===true?"Oui":v===false?"Non":String(v);
    if(key==="datestatut"){if(dates.has(v))return dates.get(v);const d=new Date(v);if(!Number.isNaN(d.getTime())){const t=dateFormat.format(d);dates.set(v,t);return t;}}
    return String(v);
  };
  function afficher(slot,rows,cols){
    const body=slot.querySelector("[data-lcdp-table-lecture-admin-body]"),f=document.createDocumentFragment();
    for(const row of rows){
      const tr=document.createElement("tr");
      for(const {key:k} of cols){
        const td=document.createElement("td");
        if(k==="nom"){
          const b=document.createElement("button");b.type="button";b.className="lcdp-table-lecture-admin__cell-action";b.textContent=texte(row,k);
          b.setAttribute("aria-label","Ouvrir la fiche administrative du parc "+texte(row,k));b.addEventListener("click",()=>config.ouvrir(row));td.append(b);
        }else if(k==="ficheparc"){
          const lien=document.createElement("a");lien.className="lcdp-ui-badge--action";
          lien.href=window.LCDP_urlAdmin("/ESPACE-ADMIN/B_PARCS/FicheParc.html?idparc="+encodeURIComponent(row.idparc));lien.textContent="Voir fiche";lien.title="Ouvrir l’aperçu administratif du parc";lien.setAttribute("aria-label","Voir la fiche du parc "+texte(row,"nom"));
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
    slot.querySelector("[data-lcdp-table-lecture-admin-empty]").hidden=rows.length!==0;
  }
  function ongletActif(){
    return config?.boutons?.find(b=>b.getAttribute("aria-selected")==="true")?.dataset.lcdpOnglet
      || statuts[0].key;
  }
  function afficherOngletActif(){
    if(!config||!revision)return;
    const key=ongletActif(), statut=statuts.find(s=>s.key===key)?.statut;
    const slot=config.zones[key];
    if(!slot)return;
    const resource="parcs-base:"+key;
    slot.querySelector("[data-lcdp-table-lecture-admin-scroll]").hidden=false;
    if(!controleurs.has(key)){
      // Insère les nouvelles colonnes sans réinitialiser l'ordre personnalisé.
      try{
        const cle="lcdp-admin-columns:"+resource;
        const sauvegarde=JSON.parse(window.localStorage.getItem(cle)||window.localStorage.getItem("lcdp-admin-columns:parcs-base")||"null");
        if(Array.isArray(sauvegarde)&&sauvegarde.length){
          const ordre=[...new Set(sauvegarde.filter(k=>schema.some(c=>c.key===k)))];
          for(const c of schema)if(c.key!=="ficheparc"&&c.key!=="nomparccontact"&&!ordre.includes(c.key))ordre.push(c.key);
          if(!ordre.includes("ficheparc"))ordre.splice(ordre.indexOf("nom")+1,0,"ficheparc");
          if(!ordre.includes("nomparccontact"))ordre.splice(ordre.indexOf("prenomresp")+1,0,"nomparccontact");
          window.localStorage.setItem(cle,JSON.stringify(ordre));
        }
      }catch(_){}
      const controleur=window.LCDP_TABLE_LECTURE_ADMIN.initialiserLocale({
        resource,columns:schema,head:slot.querySelector("[data-lcdp-table-lecture-admin-head]"),
        sortsRow:slot.querySelector("[data-lcdp-table-lecture-admin-sorts]"),filtersRow:slot.querySelector("[data-lcdp-table-lecture-admin-filters]"),
        getRows:()=>statut===null?lignes:(lignesStatut.get(statut)||[]),getValue:texte,renderRows:(rows,cols)=>afficher(slot,rows,cols),sortValue:(row,key)=>key==="datestatut"?(Date.parse(row[key])||0):texte(row,key),
        scrollTop:true,frozenColumns:2,pagination:true,pageSize:100,floatingMulti:true,rememberFilters:true
      });
      controleurs.set(key,controleur);
    }else if(revisionsControleurs.get(key)!==revision)controleurs.get(key).actualiser();
    revisionsControleurs.set(key,revision);

  }
  function actualiser(){
    if(!config)return Promise.resolve();
    if(chargement)return chargement;
    chargement=chargerDonnees().finally(()=>{chargement=null;});
    return chargement;
  }
  async function chargerDonnees(){
    const erreurs=Object.values(config.zones).map(slot=>slot.querySelector("[data-lcdp-table-lecture-admin-error]"));
    const afficherErreur=message=>erreurs.forEach(error=>{error.textContent=message;error.hidden=false;});
    try{
      erreurs.forEach(error=>{error.hidden=true;});
      const r=await fetch(config.endpoint+"/parcs/base",{credentials:"include",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(45000)});
      const d=await r.json().catch(()=>null);
      if(r.status===401){location.replace(window.LCDP_urlAdmin("/ESPACE-ADMIN/connexion-admin.html"));return;}
      if(!r.ok||d?.success!==true||!Array.isArray(d.rows)||d.rows.length!==d.total)throw Error(r.status===404?"Base Parc : déploiement du worker w-admin-data nécessaire.":d?.message||"Base Parc indisponible.");
      const ids=new Set(d.rows.map(row=>row.idparc));if(ids.size!==d.total||ids.has(undefined)||ids.has(null))throw Error("Référentiel non confirmé.");
      lignes=d.rows;identitesAutorisees=d.identites_autorisees===true;
      indexParc=new Map();lignesStatut=new Map();dates.clear();
      for(const row of lignes){
        indexParc.set(row.idparc,row);
        if(!lignesStatut.has(row.statut))lignesStatut.set(row.statut,[]);
        lignesStatut.get(row.statut).push(row);
      }
      revision++;
      afficherOngletActif();
      if(!identitesAutorisees)afficherErreur("Identités RESPARC réservées à l’administrateur principal.");
    }catch(e){afficherErreur(e.message||"Impossible de charger Base Parc.");}
  }
  async function initialiser(options){
    config=options;if(!config.endpoint)throw Error("Service de données non configuré.");
    for(const {key,label} of statuts){
      const scroll=config.zones?.[key]?.querySelector("[data-lcdp-table-lecture-admin-scroll]");
      if(!scroll)throw Error("Tableau du statut "+label+" indisponible.");
      scroll.tabIndex=0;scroll.setAttribute("role","region");scroll.setAttribute("aria-label",label+", deux premières colonnes figées");
    }
    const observateur=new MutationObserver(afficherOngletActif);
    for(const bouton of config.boutons||[])observateur.observe(bouton,{attributes:true,attributeFilter:["aria-selected"]});
    await actualiser();
  }
  window.LCDP_BASE_PARC_TABLEAU=Object.freeze({statuts,initialiser,actualiser,trouver:id=>indexParc.get(id)});
})();