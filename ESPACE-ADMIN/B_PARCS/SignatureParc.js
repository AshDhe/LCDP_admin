(() => {
  "use strict";
  const cfg=window.SITE_CONFIG||{};
  const cp=document.body.hasAttribute("data-lcdp-convention-cp");
  const documentCode=cp?"convention-parc-cp":"convention-parc-cg";
  const api=String(cfg.workerAdminDataUrl||cfg.WORKER_ADMIN_DATA_URL||window.ADMIN_CONFIG?.API_ADMIN_DATA||"").replace(/\/+$/,"");
  const el=id=>document.getElementById("lcdp-signature-"+id);
  const elem=(tag,texte,classe)=>{const n=document.createElement(tag);if(texte!==undefined)n.textContent=texte;if(classe)n.className=classe;return n;};
  const statut=(texte,erreur=false)=>{el("statut").textContent=texte;el("statut").setAttribute("role",erreur?"alert":"status");};
  const date=v=>v?new Intl.DateTimeFormat("fr-FR",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Paris"}).format(new Date(v)):"";
  let lignes=[],versions=[],occupe=false;
  async function appel(path,body) {
    if(!api)throw Error("Service administrateur non configuré.");
    const url=new URL(api+"/parcs/signatures"+path);
    if(cp)url.searchParams.set("document",documentCode);
    let r;
    try { r=await fetch(url.href,{method:body?"POST":"GET",credentials:"include",cache:"no-store",headers:{Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(body?60000:15000)}); }
    catch(e) { throw Error(body?"Envoi non confirmé. Actualisez la liste avant de réessayer.":"Impossible de joindre le service des signatures Parc.",{cause:e}); }
    const d=await r.json().catch(()=>null);
    if(r.status===401){location.replace(window.LCDP_urlAdmin("/ESPACE-ADMIN/connexion-admin.html"));throw Error("Session expirée.");}
    if(!r.ok||d?.success!==true)throw Error(d?.message||"Service Signature parc indisponible.");
    if(cp&&!body&&d.document_code!==documentCode)throw Error("Service CP non raccordé : aucune invitation possible.");
    return d;
  }
  async function fragment(url) {
    let r;
    try { r=await fetch(url,{credentials:"same-origin",cache:"no-cache",signal:AbortSignal.timeout(10000)}); }
    catch (e) { throw Error("Impossible de charger le composant "+new URL(url,location.href).pathname+".",{cause:e}); }
    if(!r.ok)throw Error("Composant indisponible : "+new URL(url,location.href).pathname+" (HTTP "+r.status+").");
    const t=document.createElement("template");t.innerHTML=(await r.text()).trim();return t.content.cloneNode(true);
  }
  async function confirmer(item,v) {
    const slot=document.getElementById("lcdp-lightbox-slot");
    slot.replaceChildren(await fragment(window.LCDP_urlObjet("/HTMLBASE/02-dialogue-information-choix.html")));
    const d=slot.querySelector('[data-lcdp-dialogue-reference="information-actions"]'),titre=slot.querySelector("[data-lcdp-dialogue-titre]"),message=slot.querySelector("[data-lcdp-dialogue-message]"),oui=slot.querySelector('[data-lcdp-dialogue-action="confirmer"]'),non=slot.querySelector('[data-lcdp-dialogue-action="annuler"]');
    if(!d||!titre||!message||!oui||!non){slot.replaceChildren();throw Error("Confirmation indisponible.");}
    titre.textContent="Inviter à signer";
    message.textContent="Envoyer les "+(cp?"CP":"CG")+" « "+v.nom+" » (référence "+v.id+") à "+[item.prenomresp,item.nomresp].filter(Boolean).join(" ")+" ("+item.emailresp+") pour "+(item.parc||"le compte sans parc défini")+" ? Le PDF exact est joint au mail et le lien est valable cinq jours.";
    oui.textContent="Confirmer";non.textContent="Annuler";
    const focus=document.activeElement;
    return new Promise(resolve=>{
      let termine=false;
      const fin=val=>{if(termine)return;termine=true;document.removeEventListener("keydown",clavier);slot.replaceChildren();if(focus?.isConnected)focus.focus();resolve(val);};
      const clavier=e=>{if(e.key==="Escape"){e.preventDefault();fin(false);}else if(e.key==="Tab"){e.preventDefault();(document.activeElement===non?oui:non).focus();}};
      oui.addEventListener("click",()=>fin(true));non.addEventListener("click",()=>fin(false));d.addEventListener("click",e=>{if(e.target===d)fin(false);});document.addEventListener("keydown",clavier);non.focus();
    });
  }
  function historique(item){
    return Array.isArray(item.historique)?item.historique:[];
  }
  const libelles={preparation:"Envoi en cours",envoyee:"En attente de signature",signee:"Signé",expiree:"Expiré",echec:"Envoi non confirmé"};
  function ajouterHistorique(zone,history){
    if(!history.length)return;
    const details=elem("details");details.append(elem("summary","Historique ("+history.length+")"));
    const liste=elem("ul");for(const h of history)liste.append(elem("li",h.nom_version+" — "+(libelles[h.statut]||h.statut)+" — "+date(h.signe_le||h.envoye_le||h.cree_le)));
    details.append(liste);zone.append(details);
  }
  async function telechargerCP(signature,bouton){
    if(!signature?.idversion||occupe)return;
    bouton.disabled=true;
    try{
      const base=String(cfg.workerEditingAdminUrl||cfg.WORKER_EDITING_ADMIN_URL||cfg.API_EDITING_ADMIN||"").replace(/\/+$/,"");
      if(!base)throw Error("Service documentaire indisponible.");
      const r=await fetch(base+"/admin/"+documentCode+"/versions/"+encodeURIComponent(signature.idversion)+"/pdf",{credentials:"include",cache:"no-store",signal:AbortSignal.timeout(20000)});
      if(!r.ok||!String(r.headers.get("Content-Type")||"").startsWith("application/pdf"))throw Error("PDF indisponible.");
      const bytes=new Uint8Array(await r.arrayBuffer());
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
      if(hash!==signature.empreinte_pdf||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")throw Error("Intégrité du PDF accepté non confirmée.");
      const url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
      const lien=elem("a");lien.href=url;lien.download="convention-parc-cp.pdf";
      document.body.append(lien);lien.click();lien.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){statut(e.message||"PDF indisponible.",true);}
    finally{bouton.disabled=false;}
  }
  function ligneCP(item){
    const tr=elem("tr"),responsable=elem("td"),actuelle=elem("td"),proposee=elem("td"),actions=elem("td");
    responsable.append(elem("strong",[item.prenomresp,item.nomresp].filter(Boolean).join(" ")||"Membre Parc"),elem("p",item.emailresp));
    const history=historique(item),signature=item.derniere_signature,version=versions[0];
    if(signature){
      actuelle.append(elem("strong",signature.nom_version),elem("p","Acceptée le "+date(signature.signe_le)));
      const pdf=elem("button","PDF accepté","lcdp-button lcdp-button-secondary");pdf.type="button";pdf.disabled=occupe;
      pdf.addEventListener("click",()=>telechargerCP(signature,pdf));actuelle.append(pdf);
    }else actuelle.append(elem("p","Aucune CP acceptée"));
    const enCours=history.find(h=>["preparation","envoyee"].includes(h.statut));
    const derniereDemande=version&&history.find(h=>h.idversion===version.id);
    const aJour=!!version&&signature?.idversion===version.id;
    if(version)proposee.append(elem("strong",version.nom),elem("p",date(version.datecreation)));
    else proposee.append(elem("p","Aucune version officielle"));
    let etat=!version?"Aucune mise à jour disponible":aJour?"À jour":enCours?(libelles[enCours.statut]+(enCours.expire_le?" — jusqu’au "+date(enCours.expire_le):"")):derniereDemande&&["expiree","echec"].includes(derniereDemande.statut)?libelles[derniereDemande.statut]:"À transmettre";
    if(item.eligible!==true)etat+=" — Compte non éligible à l’envoi";
    actions.append(elem("p",etat));
    const dejaSignee=!!version&&history.some(h=>h.idversion===version.id&&h.statut==="signee");
    if(version&&!aJour&&!dejaSignee){
      const bouton=elem("button",derniereDemande&&["expiree","echec"].includes(derniereDemande.statut)?"Renvoyer l’invitation":"Inviter à signer","lcdp-button lcdp-button-secondary");
      bouton.type="button";bouton.disabled=occupe||!!enCours||item.eligible!==true;
      bouton.addEventListener("click",()=>inviter(item,version));actions.append(bouton);
    }
    ajouterHistorique(actions,history);
    tr.append(responsable,elem("td",item.parc||"Parc non défini"),actuelle,proposee,actions);
    return tr;
  }
  function afficher(){
    const frag=document.createDocumentFragment();
    for(const item of lignes){
      if(cp){frag.append(ligneCP(item));continue;}
      const tr=elem("tr"),responsable=elem("td");
      responsable.append(elem("strong",[item.prenomresp,item.nomresp].filter(Boolean).join(" ")||"Responsable"),elem("p",item.emailresp),elem("p",item.idresp));
      const cg=elem("td"),select=elem("select");select.setAttribute("aria-label","Version des CG à signer");
      select.append(elem("option","Choisir une version"));
      select.firstElementChild.value="";
      for(const v of versions){const o=elem("option",v.nom+" — "+date(v.datecreation));o.value=v.id;select.append(o);}
      const bouton=elem("button","Inviter","lcdp-button lcdp-button-secondary");bouton.type="button";
      const etat=elem("p");
      const history=historique(item);
      const enCours=history.some(h=>["preparation","envoyee"].includes(h.statut));
      function actualiserChoix(){
        const h=history.find(x=>x.idversion===select.value)||history[0];
        etat.textContent=h?libelles[h.statut]+(h.signe_le?" — "+date(h.signe_le):h.expire_le&&h.statut==="envoyee"?" — jusqu’au "+date(h.expire_le):""):"Aucune invitation";
        bouton.disabled=occupe||!select.value||enCours||history.some(h=>h.idversion===select.value&&h.statut==="signee");
        select.disabled=occupe||!versions.length;
      }
      select.addEventListener("change",actualiserChoix);
      bouton.addEventListener("click",()=>inviter(item,versions.find(v=>v.id===select.value)));
      cg.append(select,bouton,etat);
      if(!versions.length)cg.append(elem("p","Créez une version officielle au slot 41."));
      ajouterHistorique(cg,history);
      actualiserChoix();tr.append(responsable,elem("td",item.parc||"Parc non défini"),cg,elem("td","Non raccordé"),elem("td","Non raccordé"));frag.append(tr);
    }
    el("lignes").replaceChildren(frag);
  }
  async function charger(){
    const resultats=[];let listeVersions=[];
    for(let offset=0;offset<=100000;offset+=100){const d=await appel("?offset="+offset);if(!Array.isArray(d.rows)||!Array.isArray(d.versions))throw Error("Liste inexploitable.");resultats.push(...d.rows);listeVersions=d.versions;if(resultats.length>=d.total||!d.rows.length){lignes=resultats;versions=listeVersions;return;}}
    throw Error("Liste trop volumineuse.");
  }
  async function actualiser(){
    if(occupe)return;occupe=true;el("actualiser").disabled=true;afficher();statut("Chargement…");
    try{await charger();statut((cp?new Set(lignes.map(x=>x.idresp)).size+" membre(s) Parc — ":"")+lignes.length+" compte(s)/parc(s)."+(!versions.length?" Aucune version officielle "+(cp?"CP":"CG")+".":""));}catch(e){lignes=[];versions=[];statut(e.message,true);}finally{occupe=false;el("actualiser").disabled=false;afficher();}
  }
  async function inviter(item,v){
    if(occupe||!v)return;
    occupe=true;el("actualiser").disabled=true;
    try{if(!await confirmer(item,v))return;afficher();statut("Envoi en cours…");const d=await appel("",{idresp:item.idresp,idparc:item.idparc??null,idversion:v.id,email_attendu:item.emailresp,confirmation:true});await charger();statut(d.message);}
    catch(e){statut(e.message,true);try{await charger();}catch{}}
    finally{occupe=false;el("actualiser").disabled=false;afficher();}
  }
  async function chargerBandeau(){
    const slot=document.getElementById("lcdp-bandeau-slot");
    slot.replaceChildren(await fragment(window.LCDP_urlAdmin("/ESPACE-ADMIN/A_STRUCTURE/box-bandeau-nav-admin.html")));
    slot.querySelectorAll("[data-site-href]").forEach(n=>n.href=n.dataset.space==="admin"?window.LCDP_urlAdmin(n.dataset.siteHref):window.LCDP_urlPublic(n.dataset.siteHref));
    slot.querySelectorAll("[data-site-src]").forEach(n=>n.src=window.LCDP_urlObjet(String(n.dataset.siteSrc||"").replace(/^\/?OBJET\/?/,"/")));
  }
  async function chargerTable(){
    const slot=document.getElementById("lcdp-table-lecture-admin-slot");
    slot.replaceChildren(await fragment(window.LCDP_urlAdmin("/ESPACE-ADMIN/A_STRUCTURE/table-lecture-admin.html")));
    const table=slot.querySelector("[data-lcdp-table-lecture-admin]");
    const head=slot.querySelector("[data-lcdp-table-lecture-admin-head]");
    const tbody=slot.querySelector("[data-lcdp-table-lecture-admin-body]");
    const scroll=slot.querySelector("[data-lcdp-table-lecture-admin-scroll]");
    if(!table||!head||!tbody||!scroll)throw Error("Structure de la table ADMIN incomplète.");
    table.setAttribute("aria-label","Signatures des conventions Parc");
    for(const label of ["Responsable","Parc","CG","CP","Annexes"]){
      const th=elem("th",label);th.scope="col";head.append(th);
    }
    tbody.id="lcdp-signature-lignes";
    // Le contrôleur générique /read ne gère pas les invitations et historiques imbriqués.
    // On réutilise son fragment et son CSS, en conservant le rendu métier des cellules.
    for(const selector of ["[data-lcdp-table-lecture-admin-sorts]","[data-lcdp-table-lecture-admin-filters]"]){
      const row=slot.querySelector(selector);if(row)row.hidden=true;
    }
    scroll.hidden=false;
  }
  async function demarrer(){
    if(!await window.LCDP_GUARD_ADMIN.verifierAccesPageAdmin())return;
    if(window.LCDP_ADMIN_AUTORISATION?.admin?.type!=="root")throw Error("Accès réservé à l’administrateur principal.");
    // Comme StatutParc, le contenu ne s’affiche qu’après chargement du contexte commun.
    await Promise.all([
      chargerBandeau(),
      window.LCDP_MENU_GAUCHE_ADMIN.initialiser({slotId:"lcdp-menu-gauche-admin-slot",categorieActive:"parcs"}),
      chargerTable()
    ]);
    document.getElementById("lcdp-signature-initialisation").hidden=true;
    document.getElementById("lcdp-main-admin").hidden=false;
    el("actualiser").addEventListener("click",actualiser);await actualiser();
  }
  function initialiserCP(){
    if(!cp||window.LCDP_ADMIN_AUTORISATION?.admin?.type!=="root")throw Error("Accès réservé à l’administrateur principal.");
    const boutons=[...document.querySelectorAll("[data-lcdp-cp-onglet]")];
    function montrer(onglet){
      document.getElementById("lcdp-cp-membres").hidden=onglet!=="membres";
      document.getElementById("lcdp-cp-editeur").hidden=onglet!=="editeur";
      boutons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.lcdpCpOnglet===onglet)));
      if(onglet==="membres")void actualiser();
    }
    boutons.forEach(b=>b.addEventListener("click",()=>montrer(b.dataset.lcdpCpOnglet)));
    el("actualiser").addEventListener("click",actualiser);
    montrer("membres");
  }
  if(cp)window.LCDP_SIGNATURE_PARC=Object.freeze({initialiserCP});
  else demarrer().catch(e=>{
    console.error("Initialisation SignatureParc",e);
    const note=document.getElementById("lcdp-signature-initialisation");
    note.hidden=false;note.setAttribute("role","alert");
    note.textContent=e.message||"Signature parc indisponible. Rechargez la page.";
  });
})();