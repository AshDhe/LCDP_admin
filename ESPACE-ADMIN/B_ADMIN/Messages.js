(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const config = window.SITE_CONFIG || {};
  const endpoint = String(config.workerAdminDataUrl || config.WORKER_ADMIN_DATA_URL || "").replace(/\/+$/, "");
  const premiere = {id:"inscription-membre",label:"INSCRIPTION (MEMBRE)",adresse:"inscriptionmembre@lacleduparc.fr"};
  const contacts = [
    {id:"contact-parc",label:"CONTACT PARC",adresse:"contactparc@lacleduparc.fr",ligne:1,configure:false},
    {id:"contact-coach",label:"CONTACT COACH",adresse:"contactcoach@lacleduparc.fr",ligne:1,configure:false}
  ];
  let boites = [premiere,...contacts], active = premiere.id, offset = 0, generation = 0, valide = false;
  let ouvert = null;
  const date = value => Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat("fr-FR",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Paris"}).format(new Date(value)) : "—";
  const statut = (s, erreur=false) => { $("messages-status").textContent=s; $("messages-status").setAttribute("role",erreur?"alert":"status"); };
  const choisir = () => boites.find(b=>b.id===active) || premiere;
  const viderDetail = () => {
    $("messages-detail").hidden=true; $("messages-texte").value="";
    const boutonEtat=$("messages-etat");
    if(boutonEtat){boutonEtat.hidden=true;boutonEtat.disabled=true;boutonEtat.onclick=null;}
    for(const id of ["objet","from","to","date","pieces","detail-note"]) $("messages-"+id).textContent="";
  };
  const vider = () => {
    viderDetail(); $("messages-liste").hidden=true; $("messages-rows").replaceChildren();
    $("messages-prev").disabled=true; $("messages-next").disabled=true;
  };
  async function api(params, mutation) {
    if(!endpoint) throw Error("Service Messages non configuré.");
    const options={credentials:"include",cache:"no-store",headers:{Accept:"application/json"}};
    if(mutation!==undefined){
      options.method="POST";
      options.headers["Content-Type"]="application/json";
      options.body=JSON.stringify(mutation);
    }
    const r=await fetch(endpoint+"/admin/messages?"+new URLSearchParams(params),options);
    const data=await r.json().catch(()=>null);
    if(!r.ok||data?.success!==true) throw Error(data?.message||"Consultation indisponible.");
    return data;
  }
  function onglets(){
    const nav=$("messages-boites"); nav.replaceChildren();
    for(let ligne=1;ligne<=5;ligne++){
      const groupe=document.createElement("div");
      groupe.setAttribute("role","group");
      groupe.setAttribute("aria-label","Ligne "+ligne+" de boîtes de messagerie");
      for(const b of boites.filter(b=>(b.ligne||1)===ligne)){
        const btn=document.createElement("button");btn.type="button";
        btn.className="lcdp-button "+(b.id===active?"lcdp-button-primary":"lcdp-button-secondary");
        btn.setAttribute("aria-pressed",String(b.id===active));
        // Le statut est celui de la boîte IMAP entière, jamais de la page courante.
        btn.textContent=b.label;
        if(b.nonLu===true){
          const libelle=document.createElement("span");
          libelle.textContent=b.label;
          const badge=document.createElement("span");
          badge.className="lcdp-ui-badge lcdp-ui-badge--amber lcdp-ui-badge--compact";
          badge.textContent="NON LU";
          libelle.append(document.createElement("br"),badge);
          btn.replaceChildren(libelle);
        }else if(b.nonLu===null){
          btn.append(document.createTextNode(" — état indisponible"));
        }
        btn.title=b.configure===false?"Boîte non configurée":b.nonLu===true?"Au moins un message non lu":b.nonLu===false?"Aucun message non lu":"État des messages non lus non confirmé";
        btn.addEventListener("click",()=>{active=b.id;offset=0;ouvert=null;onglets();liste();});
        groupe.append(btn,document.createTextNode(" "));
      }
      if(groupe.childElementCount)nav.append(groupe);
    }
    $("messages-adresse").textContent=choisir().adresse;
  }
  function cellule(row,texte){const td=row.insertCell();td.textContent=texte||"—";return td;}
  async function liste(){
    const g=++generation;vider();
    if(!valide){statut("Raccordement messagerie non configuré ou indisponible.",true);return;}
    if(choisir().configure===false){statut("Boîte à configurer sur le serveur de messagerie.");return;}
    statut("Lecture de la boîte de réception…");
    try{
      const data=await api({action:"liste",boite:active,offset:String(offset)});
      if(g!==generation)return;
      if(!Array.isArray(data.messages)||!Number.isInteger(data.total)||!Number.isInteger(data.validite)||!Number.isInteger(data.limite)||data.limite<1)throw Error("Réponse messagerie invalide.");
      for(const m of data.messages){
        const row=$("messages-rows").insertRow();
        cellule(row,date(m.recu));cellule(row,m.expediteur);
        const td=row.insertCell(), b=document.createElement("button");
        b.type="button";b.className="lcdp-table-lecture-admin__cell-action";b.textContent=m.objet||"(Sans objet)";
        b.addEventListener("click",()=>detail(m.uid,data.validite,b,m.lu));td.append(b);
        const etat=cellule(row,m.lu===true?"Lu":m.lu===false?"Non lu":"État indisponible");
        const boite=choisir();
        const modifiable=boite.lectureModifiable===true&&typeof m.lu==="boolean"&&Number.isSafeInteger(m.uid)&&m.uid>0&&Number.isSafeInteger(data.validite)&&data.validite>0;
        if(modifiable){
          const boutonEtat=document.createElement("button");
          boutonEtat.type="button";
          boutonEtat.className="lcdp-ui-badge lcdp-ui-badge--action lcdp-ui-badge--compact "+(m.lu?"lcdp-ui-badge--neutral":"lcdp-ui-badge--amber");
          boutonEtat.textContent=m.lu?"Lu":"Non lu";
          boutonEtat.title=m.lu?"Marquer comme non lu":"Marquer comme lu";
          boutonEtat.setAttribute("aria-label",boutonEtat.title+" : "+(m.objet||"(Sans objet)"));
          boutonEtat.dataset.messagesEtatUid=String(m.uid);
          boutonEtat.addEventListener("click",async()=>{
            if(g!==generation||boutonEtat.disabled)return;
            const boutons=Array.from($("messages-rows").querySelectorAll("button[data-messages-etat-uid]"));
            boutons.forEach(el=>{el.disabled=true;});
            statut("Mise à jour de l’état du message…");
            try{
              const reponse=await api({action:"etat",boite:boite.id},{uid:m.uid,validite:data.validite,lu:!m.lu});
              if(reponse.lu!==!m.lu)throw Error("État du message non confirmé.");
              if(g===generation){
                await actualiser(true);
                if(active===boite.id)$("messages-rows").querySelector('button[data-messages-etat-uid="'+m.uid+'"]')?.focus();
              }
            }catch(e){if(g===generation){statut(e.message||"État du message non confirmé.",true);boutons.forEach(el=>{el.disabled=false;});}}
          });
          etat.replaceChildren(boutonEtat);
        }else if(m.lu===false){
          const badge=document.createElement("span");
          badge.className="lcdp-ui-badge lcdp-ui-badge--amber";
          badge.textContent="Non lu";
          etat.replaceChildren(badge);
        }
      }
      $("messages-liste").hidden=false;
      $("messages-prev").disabled=offset===0;
      $("messages-next").disabled=offset+data.limite>=data.total;
      $("messages-page").textContent=data.total?((offset+1)+"–"+Math.min(offset+data.limite,data.total)+" sur "+data.total):"0 message";
      $("messages-prev").onclick=()=>{offset=Math.max(0,offset-data.limite);liste();};
      $("messages-next").onclick=()=>{offset+=data.limite;liste();};
      statut(data.total===0?"Aucun message dans la boîte de réception.":"");
    }catch(e){if(g===generation)statut(e.message||"Messagerie indisponible.",true);}
  }
  async function detail(uid,validite,bouton,luListe){
    const g=++generation;viderDetail();ouvert=bouton;
    statut("Lecture du message…");
    try{
      const data=await api({action:"detail",boite:active,uid:String(uid),validite:String(validite)});
      if(g!==generation)return;
      const m=data.message;
      $("messages-objet").textContent=m.objet||"(Sans objet)";
      $("messages-from").textContent="De : "+(m.expediteur||"—");
      $("messages-to").textContent="À : "+(m.destinataire||choisir().adresse);
      $("messages-date").textContent="Reçu le : "+date(m.recu);
      $("messages-texte").value=m.texte;
      $("messages-pieces").textContent=Array.isArray(m.pieces)&&m.pieces.length?"Pièces jointes : "+m.pieces.join(", ")+" (à ouvrir dans Thunderbird).":"";
      $("messages-detail-note").textContent=m.note||"";
      $("messages-liste").hidden=true;$("messages-detail").hidden=false;
      const boite=choisir(),lu=typeof m.lu==="boolean"?m.lu:luListe;
      const boutonEtat=$("messages-etat");
      // Ne proposer une mutation que si l'API annonce explicitement sa prise en charge.
      if(boite.lectureModifiable===true&&typeof lu==="boolean"&&Number.isSafeInteger(uid)&&uid>0&&Number.isSafeInteger(validite)&&validite>0){
        boutonEtat.textContent=lu?"Marquer comme non lu":"Marquer comme lu";
        boutonEtat.hidden=false;boutonEtat.disabled=false;
        boutonEtat.onclick=async()=>{
          if(g!==generation||boutonEtat.disabled)return;
          boutonEtat.disabled=true;statut("Mise à jour de l’état du message…");
          try{
            const reponse=await api({action:"etat",boite:boite.id},{uid,validite,lu:!lu});
            if(reponse.lu!==!lu)throw Error("État du message non confirmé.");
            if(g===generation)await actualiser();
          }catch(e){if(g===generation){statut(e.message||"État du message non confirmé.",true);boutonEtat.disabled=false;}}
        };
      }
      $("messages-close").focus();statut("");
    }catch(e){if(g===generation)statut(e.message||"Message indisponible.",true);}
  }
  async function actualiser(conserverPage=false){
    const boiteInitiale=active,offsetInitial=offset;
    const g=++generation;valide=false;vider();statut("Connexion à la messagerie…");
    try{
      const data=await api({action:"boites"});
      if(g!==generation)return;
      const autres=data.boites.filter(b=>b&&typeof b.id==="string"&&typeof b.label==="string"&&typeof b.adresse==="string"&&b.id!==premiere.id);
      if(!data.boites.some(b=>b.id===premiere.id&&b.adresse===premiere.adresse))throw Error("Boîte INSCRIPTION (MEMBRE) non configurée.");
      const p=data.boites.find(b=>b.id===premiere.id);
      const adresseNormalisee = b => b.adresse.trim().toLowerCase();
      const contactsServeur = contacts.map(contact => {
        const boite = autres.find(b => adresseNormalisee(b)===contact.adresse);
        return boite ? {...contact,id:boite.id,configure:boite.configure!==false,nonLu:boite.nonLu,lectureModifiable:boite.lectureModifiable===true} : contact;
      });
      const restantes = autres.filter(b=>!contacts.some(contact=>adresseNormalisee(b)===contact.adresse) && !contactsServeur.some(contact=>contact.id===b.id));
      const autresLignes = restantes.map(b=>({...b,ligne:Number.isInteger(b.ligne)&&b.ligne>=1&&b.ligne<=5?b.ligne:1}));
      boites=[{...premiere,ligne:1,configure:p.configure!==false,nonLu:p.nonLu,lectureModifiable:p.lectureModifiable===true},...autresLignes.filter(b=>b.ligne===1),...contactsServeur,...autresLignes.filter(b=>b.ligne!==1)];
      if(!boites.some(b=>b.id===active))active=premiere.id;
      valide=true;offset=conserverPage===true&&active===boiteInitiale?offsetInitial:0;onglets();await liste();
    }catch(e){if(g===generation){onglets();statut(e.message||"Messagerie indisponible.",true);}}
  }
  async function bandeau(){
    const r=await fetch(window.LCDP_urlAdmin("/ESPACE-ADMIN/A_STRUCTURE/box-bandeau-nav-admin.html"),{credentials:"same-origin",cache:"no-cache"});
    if(!r.ok)throw Error("Bandeau indisponible.");
    const t=document.createElement("template");t.innerHTML=(await r.text()).trim();
    const slot=$("lcdp-bandeau-slot");slot.replaceChildren(t.content.cloneNode(true));
    slot.querySelectorAll("[data-site-href]").forEach(el=>{el.href=el.dataset.space==="admin"?window.LCDP_urlAdmin(el.dataset.siteHref):window.LCDP_urlPublic(el.dataset.siteHref);});
    slot.querySelectorAll("[data-site-src]").forEach(el=>{el.src=window.LCDP_urlObjet(String(el.dataset.siteSrc||"").replace(/^\/?OBJET\/?/,"/"));});
  }
  async function initialiser(){
    if(!await window.LCDP_GUARD_ADMIN.verifierAccesPageAdmin())return;
    if(window.LCDP_ADMIN_AUTORISATION?.admin?.type!=="root"||window.LCDP_ADMIN_AUTORISATION?.permission!=="admin.messages.read")return;
    $("lcdp-main-admin").hidden=false;onglets();
    $("messages-refresh").addEventListener("click",actualiser);
    $("messages-close").addEventListener("click",()=>{++generation;viderDetail();$("messages-liste").hidden=false;statut("");ouvert?.focus();});
    await Promise.allSettled([bandeau(),window.LCDP_MENU_GAUCHE_ADMIN.initialiser({slotId:"lcdp-menu-gauche-admin-slot",categorieActive:"admin"}),actualiser()]);
  }
  window.addEventListener("pagehide",()=>{++generation;vider();});
  window.addEventListener("pageshow",e=>{if(e.persisted)window.location.reload();});
  initialiser().catch(()=>statut("Initialisation de Messages impossible.",true));
})();
