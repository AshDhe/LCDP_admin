(() => {
  "use strict";
  const cfg=window.SITE_CONFIG||{};
  const api=String(cfg.workerAdminDataUrl||cfg.WORKER_ADMIN_DATA_URL||window.ADMIN_CONFIG?.API_ADMIN_DATA||"").replace(/\/+$/,"");
  const adm=p=>window.LCDP_urlAdmin(p);
  const el=id=>document.getElementById("lcdp-signature-"+id);
  const elem=(tag,texte,classe)=>{const n=document.createElement(tag);if(texte!==undefined)n.textContent=texte;if(classe)n.className=classe;return n;};
  const texte=v=>v==null||String(v).trim()===""?"—":String(v);
  const statut=(t,err=false)=>{el("statut").textContent=t;el("statut").setAttribute("role",err?"alert":"status");};
  const note=(t,err=false)=>{el("detail-etat").textContent=t;el("detail-etat").setAttribute("role",err?"alert":"status");};
  const date=v=>v?new Intl.DateTimeFormat("fr-FR",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Paris"}).format(new Date(v)):"";
  const documents=[
    ["cg","convention-parc-cg","Conditions générales"],
    ["cp","convention-parc-cp","Conditions particulières"],
    ["annexes",null,"Annexes"]
  ];
  const schema=[
    ["parc","Parc"],["convention","Convention"],["cg","CG"],["cp","CP"],["annexes","Annexes"],["statut","Statut du parc"],
    ["signataire","Signataire"],["nomresp","Nom RESPARC"],["prenomresp","Prénom RESPARC"],["emailresp","E-mail RESPARC"],["dptmt","Département"]
  ].map(([key,label])=>({key,label}));
  let lignes=[],tableau=null,occupe=false,parcChoisi=null,retourFocus=null,ticket=0,archive=null;
  function responsables(p){const a=Array.isArray(p.responsables)?p.responsables:[];const m=a.filter(r=>r.compte_maitre===true);return m.length?m:a;}
  function nomSignataire(s){return !s?"Non renseigné":s.nature==="morale"?texte(s.raison_sociale)+" — "+[s.prenom,s.nom].filter(Boolean).join(" "):[s.prenom,s.nom].filter(Boolean).join(" ");}
  function composant(p,k){
    const definition=documents.find(d=>d[0]===k);
    if(!definition||!Array.isArray(p.composants))return null;
    const [,code,libelle]=definition;
    const matches=p.composants.filter(c=>code?c.code===code:String(c.libelle||"").trim().toLowerCase()===libelle.toLowerCase());
    return matches.length===1?matches[0]:null;
  }
  function etatDocument(c){
    if(!c)return "En cours";
    // Le brouillon ne constitue jamais une publication officielle.
    // Une proposition archivée non acceptée prévaut sur la dernière version acceptée.
    if(c.proposition)return "En cours";
    if(c.acceptee?.id&&c.acceptee?.valide_le)return "Validé";
    return "En cours";
  }
  function etatConvention(p){
    return documents.every(([k])=>etatDocument(composant(p,k))==="Validé")?"Validée":"En cours";
  }
  function valeur(p,k){
    if(["nomresp","prenomresp","emailresp"].includes(k))return responsables(p).map(r=>texte(r[k])).join(" / ")||"—";
    if(k==="signataire")return nomSignataire(p.signataire);
    if(k==="convention")return etatConvention(p);
    if(documents.some(d=>d[0]===k))return etatDocument(composant(p,k));
    if(k==="statut")return ({"3-encours":"3 – En cours",prepa:"2 – Prépa",enligne:"1 – En ligne"})[p.statut]||texte(p.statut);
    return texte(p[k]);
  }
  async function appel(params={}){
    if(!api)throw Error("Service administrateur non configuré.");
    const u=new URL(api+"/parcs/signatures/suivi");for(const [k,v] of Object.entries(params))if(v!=null)u.searchParams.set(k,String(v));
    const r=await fetch(u,{credentials:"include",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(25000)});
    const d=await r.json().catch(()=>null);
    if(r.status===401){location.replace(adm("/ESPACE-ADMIN/connexion-admin.html"));throw Error("Session expirée.");}
    if(!r.ok||d?.success!==true)throw Error(r.status===404?"Suivi indisponible : vérifiez le déploiement de w-admin-data.":d?.message||"Lecture des conventions indisponible.");
    return d;
  }
  async function fragment(url){
    const r=await fetch(url,{credentials:"same-origin",cache:"no-cache",signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error("Composant indisponible : "+new URL(url,location.href).pathname);
    const t=document.createElement("template");t.innerHTML=(await r.text()).trim();return t.content.cloneNode(true);
  }
  async function bandeau(){
    const slot=document.getElementById("lcdp-bandeau-slot");slot.replaceChildren(await fragment(adm("/ESPACE-ADMIN/A_STRUCTURE/box-bandeau-nav-admin.html")));
    slot.querySelectorAll("[data-site-href]").forEach(n=>n.href=n.dataset.space==="admin"?adm(n.dataset.siteHref):window.LCDP_urlPublic(n.dataset.siteHref));
    slot.querySelectorAll("[data-site-src]").forEach(n=>n.src=window.LCDP_urlObjet(String(n.dataset.siteSrc||"").replace(/^\/?OBJET\/?/,"/")));
  }
  async function footer(){
    const slot=document.getElementById("lcdp-footer-slot");
    slot.replaceChildren(await fragment(window.LCDP_urlObjet("/HTMLBASE/02-footer.html")));
    slot.querySelectorAll("[data-site-href]").forEach(n=>n.href=n.dataset.space==="admin"?adm(n.dataset.siteHref):window.LCDP_urlPublic(n.dataset.siteHref));
  }
  function action(t,fn,libelle){const b=elem("button",t,"lcdp-table-lecture-admin__cell-action");b.type="button";if(libelle)b.setAttribute("aria-label",libelle);b.addEventListener("click",fn);return b;}
  function afficherLignes(rows,cols){
    const body=document.querySelector("#lcdp-table-lecture-admin-slot [data-lcdp-table-lecture-admin-body]"),f=document.createDocumentFragment();
    for(const p of rows){
      const tr=elem("tr");
      for(const {key:k} of cols){
        const td=elem("td");
        if(k==="cg"||k==="cp"){
          const lien=elem("a",valeur(p,k),"lcdp-table-lecture-admin__cell-action");
          lien.href=adm("/ESPACE-ADMIN/B_PARCS/convention-"+k+"-admin.html?idparc="+encodeURIComponent(p.idparc));
          const libelle=k==="cg"?"conditions générales":"conditions particulières";
          lien.setAttribute("aria-label","Éditer les "+libelle+" de "+p.parc+" — "+valeur(p,k));
          td.append(lien);
        }else if(k==="parc"||k==="convention"||documents.some(d=>d[0]===k)){
          const libelle=schema.find(c=>c.key===k)?.label||k;
          const b=action(valeur(p,k),()=>ouvrir(p,b),"Consulter "+p.parc+" — "+libelle+" : "+valeur(p,k));td.append(b);
        }else td.textContent=valeur(p,k);
        tr.append(td);
      }
      f.append(tr);
    }
    body.replaceChildren(f);
    document.querySelector("#lcdp-table-lecture-admin-slot [data-lcdp-table-lecture-admin-empty]").hidden=rows.length>0;
  }
  async function table(){
    const slot=document.getElementById("lcdp-table-lecture-admin-slot");slot.replaceChildren(await fragment(adm("/ESPACE-ADMIN/A_STRUCTURE/table-lecture-admin.html")));
    const scroll=slot.querySelector("[data-lcdp-table-lecture-admin-scroll]");
    scroll.hidden=false;scroll.tabIndex=0;scroll.setAttribute("role","region");scroll.setAttribute("aria-label","Conventions par parc, deux premières colonnes figées");
    const resource="parcs-signatures-suivi";
    // Remplace une seule fois l'ancien ordre des colonnes, sans changer la clé de stockage.
    try{
      const cle="lcdp-admin-columns:"+resource;
      const ordre=JSON.parse(window.localStorage.getItem(cle)||"[]");
      if(Array.isArray(ordre)&&ordre.some(k=>["valide","encours","envoyer"].includes(k))){
        window.localStorage.setItem(cle,JSON.stringify(schema.map(c=>c.key)));
      }
    }catch(_){}
    tableau=window.LCDP_TABLE_LECTURE_ADMIN.initialiserLocale({resource,columns:schema,
      head:slot.querySelector("[data-lcdp-table-lecture-admin-head]"),sortsRow:slot.querySelector("[data-lcdp-table-lecture-admin-sorts]"),filtersRow:slot.querySelector("[data-lcdp-table-lecture-admin-filters]"),
      getRows:()=>lignes,getValue:valeur,renderRows:afficherLignes,scrollTop:true,frozenColumns:2,pagination:true,pageSize:100,floatingMulti:true,rememberFilters:true});
  }
  async function actualiser(){
    if(occupe)return;occupe=true;el("actualiser").disabled=true;
    try{
      statut("Chargement…");const rows=[];const ids=new Set();
      for(let offset=0;offset<=100000;offset+=100){
        const d=await appel({offset});if(!Array.isArray(d.rows)||!Number.isInteger(d.total))throw Error("Liste inexploitable.");
        for(const p of d.rows){if(!p.idparc||ids.has(p.idparc))throw Error("Doublon de parc dans le suivi.");ids.add(p.idparc);rows.push(p);}
        if(rows.length>=d.total||!d.rows.length){lignes=rows;tableau.actualiser();statut(rows.length+" parc(s) rattaché(s).");return;}
      }
      throw Error("Liste trop volumineuse.");
    }catch(e){statut(e.message,true);}
    finally{occupe=false;el("actualiser").disabled=false;}
  }
  function afficherDetail(p){
    el("detail-titre").textContent=p.parc+" — Suivi de la convention";
    el("detail-identite").textContent="Département : "+texte(p.dptmt)+" · Signataire : "+nomSignataire(p.signataire);
    const manquants=documents.filter(([k])=>!composant(p,k)).map(d=>d[2]);
    note("Convention : "+etatConvention(p)+". "+(p.signataire?"":"Signataire non renseigné. ")+(manquants.length?"Suivi non raccordé : "+manquants.join(", ")+". ":"")+"Le statut du parc et l'envoi automatique dépendent du service serveur.");
    const body=el("documents");body.replaceChildren();
    for(const [k,,libelle] of documents){
      const c=composant(p,k);
      if(!c){const tr=elem("tr");tr.append(elem("td",libelle),elem("td","—"),elem("td",etatDocument(c)),elem("td","—"));body.append(tr);continue;}
      const v=c.proposition||c.acceptee,tr=elem("tr"),etat=elem("td"),consulter=elem("td");
      tr.append(elem("td",libelle),elem("td",v?"Rév. "+v.revision:"—"));
      etat.append(elem("strong",etatDocument(c)));
      if(c.proposition){
        const a=c.proposition;etat.append(elem("p",a.articles_acceptes+" / "+a.articles_total+" articles acceptés"));
        if(a.invitation)etat.append(elem("p",({preparation:"Envoi en préparation",envoyee:"Lien actif",expiree:"Lien expiré",echec:"Envoi non confirmé",annulee:"Lien annulé"})[a.invitation.statut]||a.invitation.statut));
        else etat.append(elem("p","Proposition non envoyée"));
        const list=elem("ul");for(const x of a.articles_restants||[])list.append(elem("li",x.titre+" — "+x.nature));if(list.children.length)etat.append(list);
      }else if(c.acceptee){etat.append(elem("p","Articles acceptés le "+date(c.acceptee.valide_le)));if(c.code==="convention-parc-cp"&&c.acceptee.cg_id!==(p.composants.find(x=>x.code==="convention-parc-cg")?.acceptee?.id||null))etat.append(elem("p","Rattachement aux CG à actualiser."));}
      else etat.append(elem("p","Aucune version officielle publiée."));
      if(c.brouillon)etat.append(elem("p","Brouillon sans effet sur le statut."));
      if(v)consulter.append(action("Consulter la révision "+v.revision,()=>lireArchive(p,v,c.libelle)));
      if(c.acceptee&&c.proposition)consulter.append(elem("p","Révision précédente :"),action("Rév. "+c.acceptee.revision,()=>lireArchive(p,c.acceptee,c.libelle)));
      if(k==="cg"||k==="cp"){const lien=elem("a","Éditeur "+k.toUpperCase()+" du parc");lien.href=adm("/ESPACE-ADMIN/B_PARCS/convention-"+k+"-admin.html?idparc="+encodeURIComponent(p.idparc));consulter.append(elem("p"),lien);}
      tr.append(etat,consulter);body.append(tr);
    }
  }
  async function ouvrir(p,b,restauration=false){
    if(restauration!==true&&history.state?.lcdpSignatureParc!==p.idparc)history.pushState({...history.state,lcdpSignatureParc:p.idparc,lcdpRetourVue:true},"");
    const t=++ticket;parcChoisi=p.idparc;retourFocus=b;archive=null;el("archive").hidden=true;el("pdf").disabled=true;el("liste").hidden=true;el("detail").hidden=false;el("retour").focus();afficherDetail(p);
    try{const d=await appel({idparc:p.idparc});if(t!==ticket)return;if(d.rows?.length!==1||d.rows[0].idparc!==p.idparc)throw Error("Parc introuvable.");afficherDetail(d.rows[0]);}catch(e){if(t===ticket)note(e.message,true);}
  }
  function fermer(restauration=false){if(restauration!==true&&history.state?.lcdpSignatureParc){history.back();return;}ticket++;parcChoisi=null;archive=null;el("archive").hidden=true;el("detail").hidden=true;el("liste").hidden=false;tableau?.actualiser();if(retourFocus?.isConnected)retourFocus.focus();else el("actualiser").focus();}
  // Lecture sûre : conservation de la structure textuelle, sans scripts, liens actifs ni HTML arbitraire.
  function contenuSur(html){
    const source=new DOMParser().parseFromString(String(html||""),"text/html"),frag=document.createDocumentFragment();
    const permis=new Set(["P","H1","H2","H3","H4","H5","H6","DIV","SPAN","STRONG","B","EM","I","U","S","BR","UL","OL","LI","BLOCKQUOTE","TABLE","THEAD","TBODY","TR","TH","TD","HR"]);
    function copier(node,parent){
      if(node.nodeType===3){parent.append(document.createTextNode(node.textContent));return;}
      if(node.nodeType!==1||["SCRIPT","STYLE","IFRAME","OBJECT","EMBED","SVG","MATH","NOSCRIPT","TEMPLATE"].includes(node.tagName))return;
      const out=permis.has(node.tagName)?elem(node.tagName.toLowerCase()):parent;
      if(out!==parent)parent.append(out);for(const n of node.childNodes)copier(n,out);
    }
    for(const n of source.body.childNodes)copier(n,frag);return frag;
  }
  async function lireArchive(p,v,libelle){
    const t=++ticket;archive=null;el("archive").hidden=false;el("archive-titre").textContent=libelle+" — Révision "+v.revision;el("archive-contenu").replaceChildren(elem("p","Chargement…"));el("pdf").disabled=true;
    try{
      const d=(await appel({idparc:p.idparc,idversion:v.id})).document;
      if(t!==ticket||parcChoisi!==p.idparc)return;
      if(d?.id!==v.id||d.idparc!==p.idparc||!Array.isArray(d.contenu?.blocs))throw Error("Archive non confirmée.");
      const zone=el("archive-contenu");zone.replaceChildren();
      for(const b of d.contenu.blocs){const box=elem("section",undefined,"lcdp-component lcdp-boxtext"),titre=elem("h2",b.titre,"lcdp-boxtext__title"),texte=elem("div",undefined,"lcdp-boxtext__content");texte.append(contenuSur(b.html));box.append(titre,texte);zone.append(box);}
      archive=d;el("pdf").disabled=!d.pdf_base64||!d.empreinte_pdf;el("archive").scrollIntoView({block:"start"});
    }catch(e){if(t===ticket)el("archive-contenu").replaceChildren(elem("p",e.message));}
  }
  async function pdf(){
    const d=archive;if(!d)return;el("pdf").disabled=true;
    try{
      const bytes=Uint8Array.from(atob(d.pdf_base64),c=>c.charCodeAt(0));
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
      if(hash!==d.empreinte_pdf||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")throw Error("Intégrité de l’archive non confirmée.");
      const u=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"})),a=elem("a");a.href=u;a.download=d.document_code+".pdf";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);
    }catch(e){note(e.message,true);}finally{if(archive===d)el("pdf").disabled=false;}
  }
  async function demarrer(){
    if(!await window.LCDP_GUARD_ADMIN.verifierAccesPageAdmin())return;
    if(window.LCDP_ADMIN_AUTORISATION?.admin?.type!=="root")throw Error("Accès réservé à l’administrateur principal.");
    await Promise.all([bandeau(),footer(),window.LCDP_MENU_GAUCHE_ADMIN.initialiser({slotId:"lcdp-menu-gauche-admin-slot",categorieActive:"parcs"}),table()]);
    document.getElementById("lcdp-signature-initialisation").hidden=true;document.getElementById("lcdp-main-admin").hidden=false;
    el("actualiser").addEventListener("click",actualiser);el("retour").addEventListener("click",fermer);el("pdf").addEventListener("click",pdf);await actualiser();
    const restaurer=()=>{const p=lignes.find(x=>x.idparc===history.state?.lcdpSignatureParc);if(p)void ouvrir(p,null,true);else fermer(true);};
    window.addEventListener("popstate",restaurer);
    if(history.state?.lcdpSignatureParc)restaurer();
  }
  demarrer().catch(e=>{const n=document.getElementById("lcdp-signature-initialisation");n.hidden=false;n.setAttribute("role","alert");n.textContent=e.message;});
})();