(() => {
  "use strict";
  const cfg=window.SITE_CONFIG||{}, route="/ESPACE-ADMIN/C_MEMBRES/MembreBienfaiteur.html";
  const endpoint=String(cfg.workerAdminDataUrl||cfg.WORKER_ADMIN_DATA_URL||"").replace(/\/+$/,"");
  const q=id=>document.getElementById(id);
  const el=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=String(text);return e;};
  const form=q("bienfaiteur-form"), add=q("bienfaiteur-ajouter"), body=q("bienfaiteur-lignes");
  const status=(message,error=false)=>{const e=q("lcdp-membres-page-statut");e.textContent=message;e.setAttribute("role",error?"alert":"status");};
  const date=v=>v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat("fr-FR",{timeZone:"Europe/Paris"}).format(new Date(v)):"";
  let busy=false,ready=false,rows=[],filtre="tous";
  const onglets=[...document.querySelectorAll("[data-bienfaiteur-filtre]")];
  const dateCivile=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||"")?v.split("-").reverse().join("/"):"";
  const daAFaire=r=>Boolean(r.date_souscription)&&r.da_active!==true;
  async function api(data){
    if(!endpoint)throw Error("Worker admin-data non configuré.");
    const r=await fetch(endpoint+"/membres/bienfaiteurs",{method:data?"POST":"GET",credentials:"include",cache:"no-store",headers:{Accept:"application/json",...(data?{"Content-Type":"application/json"}:{})},...(data?{body:JSON.stringify(data)}:{})});
    const d=await r.json().catch(()=>null);
    if(!r.ok||d?.success!==true)throw Error(d?.message||"Service Bienfaiteurs indisponible.");
    return d;
  }
  function verrou(v){busy=v;add.disabled=v||!ready;form.querySelectorAll("input,button").forEach(e=>e.disabled=v||!ready);body.querySelectorAll("button").forEach(e=>e.disabled=v||!ready||e.dataset.bloque==="1");onglets.forEach(e=>e.disabled=v||!ready);}
  function poubelle(r){
    const b=el("button");b.type="button";b.className="lcdp-button lcdp-button-secondary bienfaiteur-poubelle";b.setAttribute("aria-label","Supprimer "+r.emailmembre);b.setAttribute("data-lcdp-tooltip", "Supprimer");
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("width","18");svg.setAttribute("height","18");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","1.7");svg.setAttribute("stroke-linecap","round");svg.setAttribute("stroke-linejoin","round");svg.setAttribute("aria-hidden","true");
    const p=document.createElementNS(svg.namespaceURI,"path");p.setAttribute("d","M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7m4-7v7");svg.append(p);b.append(svg);b.addEventListener("click",()=>supprimer(r));return b;
  }
  async function charger(){
    const d=await api();if(!Array.isArray(d.rows))throw Error("Réponse Bienfaiteurs invalide.");
    rows=d.rows;ready=true;afficher();
  }
  function afficher(){
    for(const b of onglets){
      const f=b.dataset.bienfaiteurFiltre;
      const n=f==="tous"?rows.length:f==="souscrit"?rows.filter(r=>r.date_souscription).length:rows.filter(daAFaire).length;
      b.textContent=({tous:"Tous",souscrit:"Souscrit",da:"DA à faire"})[f]+" ("+n+")";
      b.setAttribute("aria-pressed",String(f===filtre));
    }
    const visibles=rows.filter(r=>filtre==="tous"||(filtre==="souscrit"&&r.date_souscription)||(filtre==="da"&&daAFaire(r)));
    body.replaceChildren();
    for(const r of visibles){
      const tr=el("tr"), da=el("td");
      const libelle=r.da_active===true?"DA actif":r.statuda==="encours"?"En cours":r.statuda==="non"?"Non retenu":r.statuda==="oui"?"À régulariser":"Sans DA";
      da.append(el("div",libelle),boutonDA(r));tr.append(da);
      for(const v of [r.dptmtmembre,r.emailmembre,r.nommembre,r.prenommembre,date(r.date_invite),date(r.date_souscription),date(r.datepaiement),r.code_souscription,dateCivile(r.date_fin_validite_code)])tr.append(el("td",v??""));
      const invite=el("td");invite.append(boutonInvitation(r));tr.append(invite);
      const td=el("td");td.append(poubelle(r));tr.append(td);body.append(tr);
    }
    verrou(busy);
  }
  for(const b of onglets)b.addEventListener("click",()=>{if(busy||!ready)return;filtre=b.dataset.bienfaiteurFiltre;afficher();});
  function boutonDA(r){
    const b=el("button","Régulariser");b.type="button";b.className="lcdp-button lcdp-button-secondary";
    if(!daAFaire(r)){b.dataset.bloque="1";b.disabled=true;b.setAttribute("data-lcdp-tooltip", r.da_active===true?"DA déjà actif":"Souscription non enregistrée");}
    b.addEventListener("click",()=>regulariserDA(r));return b;
  }
  async function regulariserDA(r){
    if(busy||!ready||!daAFaire(r))return;
    if(!await window.LCDP_DIALOGUES_ADMIN.confirmer("Attribuer un DA à "+r.emailmembre+" ? Confirmez uniquement si vous avez vérifié sa majorité."))return;
    verrou(true);status("");let confirme=false;
    try{const d=await api({action:"regulariser_da",idbienfaiteur:r.idbienfaiteur,confirmation:true,majorite_verifiee:true});if(!d.idda)throw Error("Régularisation non confirmée.");confirme=true;await charger();status("DA régularisé.");}
    catch(e){status((confirme?"DA régularisé. Actualisation impossible : ":"")+e.message,true);try{await charger();}catch{}}
    finally{verrou(false);}
  }
  function boutonInvitation(r){
    const b=el("button",r.date_invite?"Renvoyer":"Inviter");b.type="button";b.className="lcdp-button lcdp-button-secondary";
    if(r.date_souscription){b.dataset.bloque="1";b.disabled=true;b.setAttribute("data-lcdp-tooltip", "Souscription déjà enregistrée");}
    b.addEventListener("click",()=>inviter(r));return b;
  }
  async function inviter(r){
    if(busy||!ready||r.date_souscription)return;
    const renvoi=Boolean(r.date_invite);
    if(!await window.LCDP_DIALOGUES_ADMIN.confirmer((renvoi?"Renvoyer l’invitation à ":"Envoyer l’invitation à ")+r.emailmembre+" ? "+(renvoi?"Le précédent lien est invalidé après confirmation de l’envoi.":"Le lien personnel est valable 30 jours.")))return;
    verrou(true);status("");let envoye=false;
    try{const d=await api({action:renvoi?"renvoyer":"inviter",idbienfaiteur:r.idbienfaiteur,date_invite:r.date_invite||null,confirmation:true});if(!d.date_invite)throw Error("Envoi non confirmé.");envoye=true;await charger();status(renvoi?"Invitation renvoyée.":"Invitation envoyée.");}
    catch(e){status((envoye?"Invitation envoyée. Actualisation impossible : ":"")+e.message,true);try{await charger();}catch{}}
    finally{verrou(false);}
  }
  function fermer(){form.reset();form.hidden=true;add.focus();}
  add.onclick=()=>{if(busy||!ready)return;form.hidden=false;q("bienfaiteur-dpt").focus();};
  q("bienfaiteur-annuler").onclick=fermer;
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(busy||!ready)return;
    const payload={action:"creer",email:q("bienfaiteur-email").value.trim(),dptmt:q("bienfaiteur-dpt").value.trim().toUpperCase(),code:q("bienfaiteur-code").value,utiliser_existant:false};
    verrou(true);status("");let enregistre=false;
    try{let d=await api(payload);if(d.existant===true){const adresse=d.email;if(!adresse)throw Error("Adresse existante indisponible.");if(!await window.LCDP_DIALOGUES_ADMIN.confirmer("Cette adresse existe déjà dans la table membres : "+adresse+". Utiliser cette adresse existante sans créer de nouveau compte ?")){status("Adresse déjà enregistrée dans la table membres.");return;}d=await api({...payload,email:adresse,utiliser_existant:true});}if(!d.idbienfaiteur)throw Error("Enregistrement non confirmé.");enregistre=true;form.reset();form.hidden=true;await charger();status("Bienfaiteur enregistré.");}catch(err){status((enregistre?"Bienfaiteur enregistré. Actualisation impossible : ":"")+err.message,true);}finally{verrou(false);}
  });
  async function supprimer(r){if(busy||!ready)return;if(!await window.LCDP_DIALOGUES_ADMIN.confirmer("Supprimer "+r.emailmembre+" de la liste des bienfaiteurs ? Son compte membre et ses paiements restent conservés."))return;verrou(true);let supprime=false;try{await api({action:"supprimer",idbienfaiteur:r.idbienfaiteur});supprime=true;await charger();status("Bienfaiteur supprimé.");}catch(e){status((supprime?"Bienfaiteur supprimé. Actualisation impossible : ":"")+e.message,true);}finally{verrou(false);}}
  async function init(){
    if(!await window.LCDP_GUARD_ADMIN.verifierAccesPageAdmin({path:route}))return;
    const r=await fetch(window.LCDP_urlAdmin("/ESPACE-ADMIN/A_STRUCTURE/box-bandeau-nav-admin.html"),{credentials:"same-origin",cache:"no-cache"});if(!r.ok)throw Error("Bandeau administrateur indisponible.");
    const t=el("template");t.innerHTML=await r.text();const slot=q("lcdp-bandeau-slot");slot.replaceChildren(t.content);slot.querySelectorAll("[data-site-href]").forEach(e=>e.href=e.dataset.space==="admin"?window.LCDP_urlAdmin(e.dataset.siteHref):window.LCDP_urlPublic(e.dataset.siteHref));slot.querySelectorAll("[data-site-src]").forEach(e=>e.src=window.LCDP_urlObjet(String(e.dataset.siteSrc||"").replace(/^\/?OBJET\/?/,"/")));
    await window.LCDP_MENU_GAUCHE_ADMIN.initialiser({slotId:"lcdp-menu-gauche-admin-slot",categorieActive:"membres"});
    q("lcdp-main-admin").hidden=false;verrou(true);try{await charger();status("");}finally{verrou(false);}
  }
  init().catch(e=>{status(e.message,true);verrou(false);});
})();