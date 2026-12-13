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
    ["annexes","convention-parc-annexes","Annexes"]
  ];
  const classeActionRequise="lcdp-ui-badge lcdp-ui-badge--compact lcdp-ui-badge--action lcdp-ui-badge--amber";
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
    const [,code]=definition;
    const matches=p.composants.filter(c=>c.code===code);
    return matches.length===1?matches[0]:null;
  }
  function libelleStatutDocumentaire(v){
    if(v==="en_cours")return "En cours";
    if(v==="valide")return "Validé";
    throw Error("Statut documentaire serveur non confirmé.");
  }
  function etatDocument(c){return libelleStatutDocumentaire(c?.statut);}
  function actionConventionRequise(p){return p.composants?.some(c=>["echec","expiree"].includes(c.proposition?.invitation?.statut)||(c.code!=="convention-parc-annexes"&&c.proposition?.invitation?.statut==="a_envoyer"))===true;}
  function etatConvention(p){return libelleStatutDocumentaire(p.statut_convention);}
  function verifierLigne(p){
    if(!p?.idparc||typeof p.statut!=="string"||!p.statut.trim())throw Error("Statut du parc non confirmé.");
    if(!Array.isArray(p.composants)||p.composants.length!==documents.length)throw Error("Les trois documents du parc ne sont pas confirmés.");
    etatConvention(p);
    for(const [k] of documents)etatDocument(composant(p,k));
  }
  function valeur(p,k){
    if(["nomresp","prenomresp","emailresp"].includes(k))return responsables(p).map(r=>texte(r[k])).join(" / ")||"—";
    if(k==="signataire")return p.signataire?nomSignataire(p.signataire):"Renseigner";
    if(k==="convention")return actionConventionRequise(p)?"Action requise":etatConvention(p);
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
  async function bandeau() {
    return window.LCDP_GABARIT_ADMIN.initialiserBandeauAdmin();
  }
  async function footer(){
    const slot=document.getElementById("lcdp-footer-slot");
    slot.replaceChildren(await fragment(window.LCDP_urlObjet("/HTMLBASE/02-footer.html")));
    slot.querySelectorAll("[data-site-href]").forEach(n=>n.href=n.dataset.space==="admin"?adm(n.dataset.siteHref):window.LCDP_urlPublic(n.dataset.siteHref));
  }
  function action(t,fn,libelle,classe="lcdp-table-lecture-admin__cell-action"){const b=elem("button",t,classe);b.type="button";if(libelle)b.setAttribute("aria-label",libelle);b.addEventListener("click",fn);return b;}
  function afficherLignes(rows,cols){
    const body=document.querySelector("#lcdp-table-lecture-admin-slot [data-lcdp-table-lecture-admin-body]"),f=document.createDocumentFragment();
    for(const p of rows){
      const tr=elem("tr");
      for(const {key:k} of cols){
        const td=elem("td");
        if(documents.some(d=>d[0]===k)){
          const lien=elem("a",valeur(p,k),"lcdp-table-lecture-admin__cell-action");
          lien.href=adm("/ESPACE-ADMIN/B_PARCS/convention-"+k+"-admin.html?idparc="+encodeURIComponent(p.idparc));
          const libelle=documents.find(d=>d[0]===k)[2].toLowerCase();
          lien.setAttribute("aria-label","Éditer les "+libelle+" de "+p.parc+" — "+valeur(p,k));
          td.append(lien);
        }else if(k==="convention"&&actionConventionRequise(p)){
          const b=elem("button","⚠ Action requise",classeActionRequise);
          b.type="button";b.setAttribute("aria-label","Action requise — convention de "+p.parc);b.addEventListener("click",()=>ouvrir(p,b));td.append(b);
        }else if(k==="signataire"){
          const b=p.signataire?action(valeur(p,k),()=>ouvrirSignataire(p.idparc,b),"Fiche signataire de "+p.parc):elem("a","Renseigner","lcdp-link-secondary");
          if(!p.signataire){b.href="#lcdp-signature-signataire-zone";b.setAttribute("aria-label","Renseigner le signataire de "+p.parc);b.addEventListener("click",e=>{e.preventDefault();void ouvrirSignataire(p.idparc,b);});}
          b.dataset.signataireParc=p.idparc;td.append(b);
        }else if(k==="parc"){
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
        for(const p of d.rows){verifierLigne(p);if(ids.has(p.idparc))throw Error("Doublon de parc dans le suivi.");ids.add(p.idparc);rows.push(p);}
        if(rows.length>=d.total||!d.rows.length){lignes=rows;tableau.actualiser();statut(rows.length+" parc(s) rattaché(s).");return;}
      }
      throw Error("Liste trop volumineuse.");
    }catch(e){lignes=[];tableau.actualiser();statut(e.message,true);}
    finally{occupe=false;el("actualiser").disabled=false;}
  }
  // Le serveur reste la seule référence de la fiche et de sa date de modification.
  let ficheDate=null,ficheParc=null,ficheTicket=0,ficheOccupee=false,ficheDepuisDetail=false,ficheRetour=null;
  function fermerSignataire(restaurer=false){
    const p=ficheParc,detail=ficheDepuisDetail,retour=ficheRetour;
    ficheTicket++;ficheParc=null;ficheDate=null;ficheOccupee=false;ficheDepuisDetail=false;ficheRetour=null;
    el("signataire-zone").hidden=true;el("signataire-slot").replaceChildren();
    if(restaurer!==true)return;
    el("detail").hidden=!detail;el("liste").hidden=detail;
    if(retour?.isConnected)retour.focus();
    else if(detail)el("signataire-ouvrir").focus();
    else (Array.from(el("liste").querySelectorAll("[data-signataire-parc]")).find(n=>n.dataset.signataireParc===p)||el("actualiser")).focus();
  }
  function ficheEtat(msg,erreur=false){const n=el("signataire-etat");n.textContent=msg;n.setAttribute("role",erreur?"alert":"status");}
  async function appelSignataire(body){
    if(!window.LCDP_FICHE_SIGNATAIRE)throw Error("Formulaire Signataire indisponible.");
    return window.LCDP_FICHE_SIGNATAIRE.appel(api,body,()=>location.replace(adm("/ESPACE-ADMIN/connexion-admin.html")));
  }
  async function afficherFiche(s,t){
    const verrouille=lignes.find(x=>x.idparc===ficheParc)?.statut_convention==="valide";
    const conteneur=elem("div");
    const form=await window.LCDP_FICHE_SIGNATAIRE.monter(conteneur,{signataire:s,parc:texte(lignes.find(x=>x.idparc===ficheParc)?.parc),verrouille});
    if(t!==ficheTicket||!ficheParc)return false;
    if(!verrouille)form.addEventListener("submit",enregistrerSignataire);
    form.querySelector("#lcdp-signature-signataire-fermer").addEventListener("click",()=>fermerSignataire(true));
    ficheDate=s?.datemaj??null;
    el("signataire-slot").replaceChildren(...conteneur.childNodes);
    return true;
  }
  async function ouvrirSignataire(p=parcChoisi,retour=el("signataire-ouvrir")){
    if(!p||ficheOccupee||ficheParc)return;
    const t=++ficheTicket;ficheParc=p;ficheOccupee=false;ficheDepuisDetail=parcChoisi===p&&!el("detail").hidden;ficheRetour=retour;
    el("detail").hidden=true;el("liste").hidden=true;el("signataire-zone").hidden=false;el("signataire-slot").replaceChildren();ficheEtat("Chargement…");
    try{
      const suivi=await appel({idparc:p});
      if(t!==ficheTicket||ficheParc!==p)return;
      if(suivi.rows?.length!==1||suivi.rows[0].idparc!==p)throw Error("Parc introuvable.");
      verifierLigne(suivi.rows[0]);lignes=lignes.map(x=>x.idparc===p?suivi.rows[0]:x);
      const d=await appelSignataire({idparc:p,action:"lire"});
      if(t!==ficheTicket||ficheParc!==p)return;
      if(!await afficherFiche(d.signataire,t))return;
      ficheEtat(lignes.find(x=>x.idparc===p)?.statut_convention==="valide"?"Convention validée — fiche verrouillée.":"");
      el("signataire-form").elements.namedItem("nature")?.focus();
    }catch(e){if(t===ficheTicket){ficheEtat(e.message,true);const fermer=elem("button","Fermer","lcdp-button lcdp-button-secondary");fermer.type="button";fermer.addEventListener("click",()=>fermerSignataire(true));el("signataire-slot").replaceChildren(fermer);}}
  }
  async function enregistrerSignataire(e){
    e.preventDefault();if(ficheOccupee||!ficheParc)return;
    const p=ficheParc,t=ficheTicket,form=el("signataire-form");
    if(!form.reportValidity())return;
    const donnees=window.LCDP_FICHE_SIGNATAIRE.lireDonnees(form);
    ficheOccupee=true;const submit=form.querySelector('[type="submit"]'),fermer=el("signataire-fermer");submit.disabled=true;fermer.disabled=true;
    ficheEtat("Enregistrement en cours…");
    try{
      const d=await appelSignataire({idparc:p,action:"enregistrer",donnees,datemaj:ficheDate});
      if(!d.signataire?.idsignataire||!d.signataire.datemaj)throw Error("Enregistrement non confirmé.");
      lignes=lignes.map(x=>x.idparc===p?{...x,signataire:d.signataire}:x);
      tableau?.actualiser();
      if(t!==ficheTicket||ficheParc!==p)return;
      const row=lignes.find(x=>x.idparc===p),detail=ficheDepuisDetail;
      if(detail&&row)afficherDetail(row);
      fermerSignataire(true);
      if(detail)note("Signataire enregistré.");
      else statut("Signataire enregistré.");
    }catch(error){if(t===ficheTicket)ficheEtat(error.message,true);}
    finally{if(t===ficheTicket){ficheOccupee=false;submit.disabled=false;fermer.disabled=false;}}
  }
  let reemissionEnCours=false;
  async function reemettreLien(p,c,b){
    if(reemissionEnCours||parcChoisi!==p.idparc)return;
    const v=c.proposition;
    if(!v||!["expiree","a_envoyer"].includes(v.invitation?.statut))return;
    const premierEnvoi=v.invitation.statut==="a_envoyer";
    reemissionEnCours=true;b.disabled=true;
    const t=ticket;
    note(premierEnvoi?"Envoi de la révision publiée au responsable maître du parc…":"Réémission du lien au responsable maître du parc…");
    try{
      const payload={idparc:p.idparc,idversion:v.id,document_code:c.code};
      const r=await fetch(api+"/parcs/signatures/"+(premierEnvoi&&c.code!=="convention-parc-annexes"?"envoi":"renvoi"),{method:"POST",credentials:"include",cache:"no-store",headers:{Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(60000)});
      const d=await r.json().catch(()=>null);
      if(r.status===401){location.replace(adm("/ESPACE-ADMIN/connexion-admin.html"));throw Error("Session expirée.");}
      if(!r.ok||d?.success!==true)throw Error(d?.message||"Réémission non confirmée.");
      if(d.idparc!==payload.idparc||d.idversion!==payload.idversion||d.document_code!==payload.document_code)throw Error("Périmètre du renvoi non confirmé.");
      const actualise=await appel({idparc:p.idparc});
      if(actualise.rows?.length!==1||actualise.rows[0].idparc!==p.idparc)throw Error("Actualisation du suivi non confirmée.");
      const ligne=actualise.rows[0];verifierLigne(ligne);
      lignes=lignes.map(x=>x.idparc===ligne.idparc?ligne:x);tableau?.actualiser();
      if(t!==ticket||parcChoisi!==p.idparc)return;
      afficherDetail(ligne);
      const suivi=ligne.composants.find(x=>x.code===c.code)?.proposition;
      if(d.statut!=="envoyee"||suivi?.id!==v.id||suivi.invitation?.statut!=="envoyee"||(!premierEnvoi&&d.expedition!==true)){note("Envoi non confirmé. Vérifiez le suivi avant une nouvelle action.",true);return;}
      note(premierEnvoi?"Invitation envoyée au responsable maître, valable 72 heures. Révision inchangée.":"Nouveau lien envoyé au responsable maître, valable 72 heures. Les choix enregistrés sont conservés.");
    }catch(e){if(t===ticket&&parcChoisi===p.idparc)note(e.message+" Actualisez le suivi avant toute nouvelle tentative.",true);}
    finally{reemissionEnCours=false;b.disabled=false;}
  }
  const libelleEnvoi={a_preparer:"À préparer",preparation:"En cours d’envoi",envoyee:"Envoi confirmé",echec:"Échec d’envoi",incertain:"Envoi non confirmé"};
  const nomPDF={
    "convention-parc-cg":"LCDP_Conditions_generales.pdf",
    "convention-parc-cp":"LCDP_Conditions_particulieres.pdf",
    "convention-parc-annexes":"LCDP_Annexes.pdf"
  };
  const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  function tableauDossier(zone,colonnes){
    const cadre=elem("div",undefined,"lcdp-table-lecture-admin");
    const scroll=elem("div",undefined,"lcdp-table-lecture-admin__scroll"),table=elem("table",undefined,"lcdp-table-lecture-admin__table");
    const head=elem("thead"),tr=elem("tr"),body=elem("tbody");
    for(const nom of colonnes){const th=elem("th",nom);th.scope="col";tr.append(th);}
    head.append(tr);table.append(head,body);scroll.append(table);cadre.append(scroll);zone.append(cadre);
    return body;
  }
  async function telechargerDossier(p,v,code,b,mode="document"){
    if(b.disabled||parcChoisi!==p.idparc)return;
    const t=ticket;b.disabled=true;
    try{
      const d=(await appel({idparc:p.idparc,idversion:v.id})).document;
      if(t!==ticket||parcChoisi!==p.idparc)return;
      if(d?.id!==v.id||d.idparc!==p.idparc||!d.valide_le)throw Error("Archive contractuelle non confirmée.");
      if(mode==="evolutions"){
        await telechargerOctetsPDF(d.pdf_evolutions_base64,d.empreinte_pdf_evolutions,"LCDP_Releve_des_evolutions.pdf");
      }else{
        if(d.document_code!==code||d.valide_le!==v.valide_le)throw Error("Révision applicable non confirmée.");
        if(d.pdf_nature!=="valide")throw Error("Le PDF de validation n’est pas encore archivé. Le PDF de proposition reste consultable dans le suivi.");
        await telechargerOctetsPDF(d.pdf_base64,d.empreinte_pdf,nomPDF[code]);
      }
    }catch(e){if(t===ticket&&parcChoisi===p.idparc)note(e.message,true);}
    finally{b.disabled=false;}
  }
  function afficherUnDossier(p,dossier,zone){
    if(!uuid(dossier?.idversion_cloture)||!Number.isFinite(Date.parse(dossier.valide_le))||
      !dossier.documents||Object.keys(dossier.documents).length!==3||
      documents.some(([,code])=>!uuid(dossier.documents[code]?.id)||!Number.isInteger(dossier.documents[code].revision)||!Number.isFinite(Date.parse(dossier.documents[code].valide_le))))throw Error("Dossier contractuel non confirmé.");
    zone.append(elem("p","Validation intégrale le "+date(dossier.valide_le)+" — "+(libelleEnvoi[dossier.statut_envoi]||"État d’envoi non confirmé")+(dossier.envoye_le?" le "+date(dossier.envoye_le):"")));
    const body=tableauDossier(zone,["Document","Révision","Validation","Consultation","PDF"]);
    for(const [,code,libelle] of documents){
      const v=dossier.documents[code],tr=elem("tr"),consultation=elem("td"),pdf=elem("td");
      consultation.append(action("Consulter",()=>lireArchive(p,v,libelle),"Consulter "+libelle+" — révision "+v.revision));
      const b=action("PDF validé",()=>telechargerDossier(p,v,code,b),"Télécharger "+libelle+" — révision "+v.revision);
      pdf.append(b);tr.append(elem("td",libelle),elem("td",String(v.revision)),elem("td",date(v.valide_le)),consultation,pdf);body.append(tr);
    }
    if(dossier.type==="convention_actualisee"){
      const ligne=elem("p","Relevé des évolutions : "+dossier.nombre_evolutions+" article(s) ou rubrique(s). ");
      if(dossier.pdf_evolutions_disponible){
        const b=action("PDF",()=>telechargerDossier(p,{id:dossier.idversion_cloture},null,b,"evolutions"),"Télécharger le relevé des évolutions");ligne.append(b);
      }else ligne.append(document.createTextNode("PDF non encore archivé."));
      zone.append(ligne);
    }
  }
  function afficherDossiers(p){
    const zone=el("dossier-contenu");zone.replaceChildren();
    if(p.convention_applicable)afficherUnDossier(p,p.convention_applicable,zone);
    else zone.append(elem("p",Object.hasOwn(p,"convention_applicable")?"Aucune convention intégralement validée.":"Dossier applicable non confirmé par le serveur."));
    const archives=el("dossiers-archives-contenu");archives.replaceChildren();
    const anciens=Array.isArray(p.conventions_archivees)?p.conventions_archivees:[];
    el("dossiers-archives").hidden=!anciens.length;
    for(const d of anciens){const s=elem("section");afficherUnDossier(p,d,s);archives.append(s);}
    const confirmations=el("confirmations-contenu");confirmations.replaceChildren();
    const liste=Array.isArray(p.confirmations_documentaires)?p.confirmations_documentaires:[];
    el("confirmations").hidden=!liste.length;
    if(liste.length){
      const body=tableauDossier(confirmations,["Confirmation","Validation","État de l’envoi","Date d’envoi"]);
      for(const c of liste){
        const libelle=c.type==="document"?(documents.find(([,code])=>code===c.document_code)?.[2]||"Document")+" — Rév. "+c.revision:c.type==="convention_initiale"?"Convention initiale":"Convention actualisée";
        const tr=elem("tr");tr.append(elem("td",libelle),elem("td",date(c.valide_le)),elem("td",libelleEnvoi[c.statut_envoi]||"Non confirmé"),elem("td",c.envoye_le?date(c.envoye_le):"—"));body.append(tr);
      }
    }
  }
  function afficherDetail(p){
    el("detail-titre").textContent=p.parc+" — Suivi de la convention";
    el("detail-identite").textContent="Département : "+texte(p.dptmt)+" · Signataire : "+nomSignataire(p.signataire);
    note("Convention : "+etatConvention(p)+". "+(p.signataire?"":"Signataire non renseigné. "));
    afficherDossiers(p);
    const body=el("documents");body.replaceChildren();
    for(const [k,,libelle] of documents){
      const c=composant(p,k);
      if(!c)throw Error("Document du parc non confirmé.");
      const v=c.proposition||c.acceptee,tr=elem("tr"),etat=elem("td"),consulter=elem("td");
      tr.append(elem("td",libelle),elem("td",v?"Rév. "+v.revision:"—"));
      etat.append(elem("strong",etatDocument(c)));
      if(c.proposition){
        const a=c.proposition;etat.append(elem("p",a.articles_acceptes+" / "+a.articles_total+" articles acceptés"));
        if(a.invitation)etat.append(elem("p",a.invitation.statut==="a_envoyer"&&k==="annexes"?"Version officielle enregistrée — non envoyée":({a_envoyer:"Envoi à traiter",preparation:"Envoi en préparation",envoyee:"Lien actif",expiree:"Lien expiré",echec:"Envoi non confirmé",annulee:"Lien annulé"})[a.invitation.statut]||a.invitation.statut));
        else etat.append(elem("p","Proposition non envoyée"));
        if(a.invitation?.statut==="a_envoyer"&&p.signataire){const titre=k==="annexes"?"Envoyer au parc":"Relancer l’envoi";const b=action(titre,()=>reemettreLien(p,c,b),k==="annexes"?"Envoyer les annexes de "+p.parc+" au parc":"Relancer l’envoi de la révision publiée des "+libelle.toLowerCase()+" de "+p.parc,k==="annexes"?undefined:classeActionRequise);etat.append(b);}
        if(a.invitation?.statut==="expiree"&&p.signataire){const b=action("Réémettre le lien",()=>reemettreLien(p,c,b),"Réémettre le lien expiré des "+libelle.toLowerCase()+" de "+p.parc);etat.append(elem("p","Les choix déjà enregistrés restent acquis pour cette version."),b);}
        const list=elem("ul");for(const x of a.articles_restants||[])list.append(elem("li",x.titre+" — "+x.nature));if(list.children.length)etat.append(list);
      }else if(c.acceptee){etat.append(elem("p","Articles acceptés le "+date(c.acceptee.valide_le))); }
      else etat.append(elem("p","Aucune version officielle publiée."));
      if(c.brouillon)etat.append(elem("p","Brouillon sans effet sur le statut."));
      if(v)consulter.append(action("Consulter la révision "+v.revision,()=>lireArchive(p,v,c.libelle)));
      if(c.acceptee&&c.proposition)consulter.append(elem("p","Révision précédente :"),action("Rév. "+c.acceptee.revision,()=>lireArchive(p,c.acceptee,c.libelle)));
      if(documents.some(d=>d[0]===k)){const lien=elem("a","Éditeur "+(k==="annexes"?"des annexes":k.toUpperCase())+" du parc");lien.href=adm("/ESPACE-ADMIN/B_PARCS/convention-"+k+"-admin.html?idparc="+encodeURIComponent(p.idparc));consulter.append(elem("p"),lien);}
      tr.append(etat,consulter);body.append(tr);
    }
  }
  async function ouvrir(p,b,restauration=false){
    if(restauration!==true&&history.state?.lcdpSignatureParc!==p.idparc)history.pushState({...history.state,lcdpSignatureParc:p.idparc,lcdpRetourVue:true},"");
    fermerSignataire();const t=++ticket;parcChoisi=p.idparc;retourFocus=b;archive=null;el("archive").hidden=true;el("pdf").disabled=true;el("liste").hidden=true;el("detail").hidden=false;el("retour").focus();afficherDetail(p);
    try{const d=await appel({idparc:p.idparc});if(t!==ticket)return;if(d.rows?.length!==1||d.rows[0].idparc!==p.idparc)throw Error("Parc introuvable.");verifierLigne(d.rows[0]);lignes=lignes.map(x=>x.idparc===p.idparc?d.rows[0]:x);afficherDetail(d.rows[0]);}catch(e){if(t===ticket)note(e.message,true);}
  }
  function fermer(restauration=false){if(restauration!==true&&history.state?.lcdpSignatureParc){history.back();return;}fermerSignataire();ticket++;parcChoisi=null;archive=null;el("archive").hidden=true;el("detail").hidden=true;el("liste").hidden=false;tableau?.actualiser();if(retourFocus?.isConnected)retourFocus.focus();else el("actualiser").focus();}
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
      archive=d;el("pdf").textContent=d.pdf_nature==="valide"?"PDF validé":"PDF de proposition";el("pdf").disabled=!d.pdf_base64||!d.empreinte_pdf;el("archive").scrollIntoView({block:"start"});
    }catch(e){if(t===ticket)el("archive-contenu").replaceChildren(elem("p",e.message));}
  }
  async function telechargerOctetsPDF(base64,empreinte,nom){
    if(typeof base64!=="string"||!base64||typeof empreinte!=="string")throw Error("PDF non archivé.");
    const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
    if(hash!==empreinte||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")throw Error("Intégrité de l’archive non confirmée.");
    const u=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"})),a=elem("a");a.href=u;a.download=nom;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);
  }
  async function pdf(){
    const d=archive;if(!d)return;el("pdf").disabled=true;
    try{await telechargerOctetsPDF(d.pdf_base64,d.empreinte_pdf,nomPDF[d.document_code]||"LCDP_Convention réseau parc.pdf");}
    catch(e){note(e.message,true);}finally{if(archive===d)el("pdf").disabled=false;}
  }
  async function demarrer(){
    if(!await window.LCDP_GUARD_ADMIN.verifierAccesPageAdmin())return;
    if(window.LCDP_ADMIN_AUTORISATION?.admin?.type!=="root")throw Error("Accès réservé à l’administrateur principal.");
    await Promise.all([bandeau(),footer(),window.LCDP_MENU_GAUCHE_ADMIN.initialiser({slotId:"lcdp-menu-gauche-admin-slot",categorieActive:"parcs"}),table()]);
    document.getElementById("lcdp-signature-initialisation").hidden=true;document.getElementById("lcdp-main-admin").hidden=false;
    el("actualiser").addEventListener("click",actualiser);el("retour").addEventListener("click",fermer);el("pdf").addEventListener("click",pdf);el("signataire-ouvrir").addEventListener("click",()=>ouvrirSignataire());await actualiser();
    const restaurer=()=>{const p=lignes.find(x=>x.idparc===history.state?.lcdpSignatureParc);if(p)void ouvrir(p,null,true);else fermer(true);};
    window.addEventListener("popstate",restaurer);
    if(history.state?.lcdpSignatureParc)restaurer();
  }
  demarrer().catch(e=>{const n=document.getElementById("lcdp-signature-initialisation");n.hidden=false;n.setAttribute("role","alert");n.textContent=e.message;});
})();