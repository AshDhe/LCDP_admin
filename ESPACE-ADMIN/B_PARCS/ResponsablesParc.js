(() => {
  "use strict";

  const ressource = "parcs-responsables";
  const cfg = window.SITE_CONFIG || {};
  const base = String(cfg.workerAdminDataUrl || cfg.WORKER_ADMIN_DATA_URL ||
    window.ADMIN_CONFIG?.API_ADMIN_DATA || "").replace(/\/+$/, "");
  const adm = path => typeof window.LCDP_urlAdmin === "function"
    ? window.LCDP_urlAdmin(path) : path;
  const pub = path => typeof window.LCDP_urlPublic === "function"
    ? window.LCDP_urlPublic(path) : path;
  const obj = path => typeof window.LCDP_urlObjet === "function"
    ? window.LCDP_urlObjet(path) : path;
  const parId = nom => document.getElementById("lcdp-responsablesparc-" + nom);

  const colonnes = [
    ["dptmt","Dptmt"], ["parc","Parc"], ["nomresp","Nom"],
    ["prenomresp","Prénom"], ["emailresp","Email"], ["telresp","Téléphone"],
    ["origine","Origine"], ["email_valide","Email validé"],
    ["statut","Statut"], ["parc_attribue","Parc attribué"],
    ["datecreation","Création"], ["dateemailvalid","Validation"]
  ];

  let toutes = [], activationDisponible = false, activationEnCours = false;
  let tableau=null, fiche=null, ficheOccupee=false, ficheRetour=null, ficheTicket=0;
  const estRoot = () => window.LCDP_ADMIN_AUTORISATION?.admin?.type === "root";
  function texte(v) {
    return v == null || String(v).trim() === "" ? "—" : String(v).trim();
  }
  const dateFormat=new Intl.DateTimeFormat("fr-FR",{
    timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"
  });
  const dates=new Map();
  function formaterDate(v) {
    if (!v) return "—";
    if(dates.has(v))return dates.get(v);
    const d=new Date(v), texte=Number.isNaN(d.getTime())?"—":dateFormat.format(d);
    dates.set(v,texte);
    return texte;
  }
  function valeur(r, cle) {
    if (cle === "activation") {
      const email=String(r.emailresp||"").trim();
      const emailUtilisable=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&!/@a-completer\.fr$/i.test(email);
      const renvoi=r.origine==="contact"&&r.statut==="actif"&&r.email_valide==="Non";
      const eligible=(r.origine==="contact"&&r.statut==="contact")||
        (r.origine==="liste"&&[null,"","—","liste","contact"].includes(r.statut))||
        (r.origine==="data"&&r.statut==="data"&&r.email_valide==="Non");
      if(emailUtilisable&&(eligible||renvoi))return renvoi?"Relancer":"Activer";
      return r.statut==="actif"?"Actif":"—";
    }
    if (cle === "datecreation" || cle === "dateemailvalid") return formaterDate(r[cle]);
    return texte(r[cle]);
  }
  function afficherStatut(message, erreur = false) {
    const el = parId("statut");
    el.textContent = message;
    el.setAttribute("role", erreur ? "alert" : "status");
  }

  async function chargerBandeau() {
    return window.LCDP_GABARIT_ADMIN.initialiserBandeauAdmin();
  }

  async function chargerMenu() {
    const menu = window.LCDP_MENU_GAUCHE_ADMIN;
    if (!menu || typeof menu.initialiser !== "function")
      throw Error("Menu administrateur indisponible.");
    await menu.initialiser({
      slotId: "lcdp-menu-gauche-admin-slot", categorieActive: "parcs"
    });
  }

  async function lirePage(offset, snapshot=false) {
    if (!base) throw Error("Service de données administrateur non configuré.");
    const url = new URL(base + "/read");
    url.searchParams.set("resource", ressource);
    url.searchParams.set("limit", "200");
    url.searchParams.set("offset", String(offset));
    if(snapshot)url.searchParams.set("snapshot","1");
    const r = await fetch(url.toString(), {
      method: "GET", credentials: "include", cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(snapshot?45000:20000)
    });
    const data = await r.json().catch(() => null);
    if (r.status === 401) {
      window.location.replace(adm("/ESPACE-ADMIN/connexion-admin.html"));
      throw Error("Session administrateur inactive.");
    }
    if (!r.ok || data?.success !== true || !Array.isArray(data.rows))
      throw Error(data?.message || data?.detail || "Liste des responsables de parc indisponible.");
    return data;
  }

  async function verifierActivation() {
    if (!estRoot() || !base) return false;
    try {
      const r=await fetch(base+"/parcs/responsables/activation",{credentials:"include",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});
      const d=await r.json().catch(()=>null);
      return r.ok&&d?.success===true&&d.activation===true;
    } catch { return false; }
  }

  async function confirmerActivation(item, renvoi) {
    const r=await fetch(obj("/HTMLBASE/02-dialogue-information-choix.html"),{cache:"no-cache",signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error("Boîte de confirmation indisponible.");
    const t=document.createElement("template");t.innerHTML=(await r.text()).trim();
    const zone=document.createElement("div");zone.append(t.content.cloneNode(true));
    const dialogue=zone.querySelector('[data-lcdp-dialogue-reference="information-actions"]');
    const titre=zone.querySelector("[data-lcdp-dialogue-titre]");
    const message=zone.querySelector("[data-lcdp-dialogue-message]");
    const oui=zone.querySelector('[data-lcdp-dialogue-action="confirmer"]');
    const non=zone.querySelector('[data-lcdp-dialogue-action="annuler"]');
    if(!dialogue||!titre||!message||!oui||!non)throw Error("Boîte de confirmation incomplète.");
    titre.textContent=renvoi?"Renvoyer l’invitation":"Activer le compte PARC";
    message.textContent=(renvoi?"Voulez-vous renvoyer l’invitation de connexion ?":"Voulez-vous activer ce compte ?")+" "+[item.prenomresp,item.nomresp].filter(Boolean).join(" ")+" ("+item.emailresp+").";
    oui.textContent="Oui";non.textContent="Non";
    const focus=document.activeElement;document.body.append(zone);
    return new Promise(resolve=>{
      let termine=false;
      const fin=v=>{if(termine)return;termine=true;document.removeEventListener("keydown",clavier);zone.remove();if(focus?.isConnected)focus.focus();resolve(v);};
      const clavier=e=>{if(e.key==="Escape"){e.preventDefault();fin(false);}else if(e.key==="Tab"){e.preventDefault();(document.activeElement===non?oui:non).focus();}};
      oui.addEventListener("click",()=>fin(true));non.addEventListener("click",()=>fin(false));
      dialogue.addEventListener("click",e=>{if(e.target===dialogue)fin(false);});
      document.addEventListener("keydown",clavier);non.focus();
    });
  }

  async function afficherResultatInvitation(message, erreur=false) {
    afficherStatut(message, erreur);
    const profil=erreur?"erreur":"information";
    try{
      const r=await fetch(obj("/HTMLBASE/02-dialogue-reference-"+profil+".html"),{cache:"no-cache",signal:AbortSignal.timeout(10000)});
      if(!r.ok)throw Error("Dialogue indisponible.");
      const t=document.createElement("template");t.innerHTML=(await r.text()).trim();
      const zone=document.createElement("div");zone.append(t.content.cloneNode(true));
      const dialogue=zone.querySelector('[data-lcdp-dialogue-reference="'+profil+'"]');
      const titre=zone.querySelector("[data-lcdp-dialogue-titre]");
      const texte=zone.querySelector("[data-lcdp-dialogue-message]");
      const bouton=zone.querySelector('[data-lcdp-dialogue-action="'+(erreur?"fermer":"compris")+'"]');
      if(!dialogue||!titre||!texte||!bouton)throw Error("Dialogue incomplet.");
      titre.textContent=erreur?"Envoi non confirmé":"Invitation envoyée";
      texte.textContent=message;bouton.textContent="Fermer";
      const focus=document.activeElement;document.body.append(zone);
      await new Promise(resolve=>{
        const fermer=()=>{document.removeEventListener("keydown",clavier);zone.remove();if(focus?.isConnected)focus.focus();resolve();};
        const clavier=e=>{if(e.key==="Escape"){e.preventDefault();fermer();}};
        bouton.addEventListener("click",fermer,{once:true});dialogue.addEventListener("click",e=>{if(e.target===dialogue)fermer();});document.addEventListener("keydown",clavier);bouton.focus();
      });
    }catch{ /* Le statut visible reste la solution de repli. */ }
  }

  async function activer(item,renvoi) {
    if(activationEnCours||!activationDisponible||!estRoot())return;
    activationEnCours=true;rendre();
    try {
      if(!await confirmerActivation(item,renvoi))return;
      afficherStatut("Envoi de l’invitation de connexion…");
      const r=await fetch(base+"/parcs/responsables/activation",{method:"POST",credentials:"include",cache:"no-store",headers:{Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify({idresp:item.idresp,email_attendu:item.emailresp,confirmation:true}),signal:AbortSignal.timeout(40000)});
      const d=await r.json().catch(()=>null);
      if(!r.ok||d?.success!==true||d.statut!=="actif")throw Error(d?.message||"Activation non confirmée. Actualisez la liste.");
      await actualiser();
      await afficherResultatInvitation(d.message||"Invitation acceptée par le service d’envoi. Nouveau lien valable 48 heures.");
    } catch(e) { await afficherResultatInvitation(e.message||"Activation non confirmée.",true); }
    finally {activationEnCours=false;rendre();}
  }

  async function lireToutes() {
    const premiere=await lirePage(0,true);
    const total=premiere.total;
    if(!Number.isSafeInteger(total)||total<0)throw Error("Total des responsables non confirmé.");
    const resultats=[],ids=new Set(), verifierIds=estRoot();
    function ajouter(page) {
      if(page.total!==total||resultats.length+page.rows.length>total)throw Error("Liste modifiée pendant le chargement. Actualisez.");
      for(const row of page.rows){
        if(verifierIds&&(!row.idresp||ids.has(row.idresp)))throw Error("Pagination non confirmée (identifiant manquant ou en double). Actualisez ou déployez le worker optimisé.");
        if(verifierIds)ids.add(row.idresp);
        resultats.push(row);
      }
    }
    ajouter(premiere);
    if(premiere.snapshot===true){
      if(resultats.length!==total)throw Error("Liste complète non confirmée.");
      return resultats;
    }
    // Compatibilité avec le worker précédent, jusqu'à son remplacement.
    if(total>30000)throw Error("Liste trop longue : déployez le worker optimisé.");
    while(resultats.length<total){
      const page=await lirePage(resultats.length);
      if(!page.rows.length)throw Error("Pagination incomplète.");
      ajouter(page);
    }
    return resultats;
  }

  const tableSlot = () => document.getElementById("lcdp-table-lecture-admin-slot");
  const tablePart = nom => tableSlot().querySelector("[data-lcdp-table-lecture-admin-"+nom+"]");
  async function chargerFragment(url, slot) {
    const r=await fetch(url,{credentials:"same-origin",cache:"no-cache",signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error("Objet commun indisponible.");
    const t=document.createElement("template");t.innerHTML=(await r.text()).trim();
    slot.replaceChildren(t.content.cloneNode(true));
  }
  async function chargerFooter() {
    const slot=document.getElementById("lcdp-footer-slot");
    await chargerFragment(obj("/HTMLBASE/02-footer.html"),slot);
    slot.querySelectorAll("[data-site-href]").forEach(n=>n.href=n.dataset.space==="admin"?adm(n.dataset.siteHref):pub(n.dataset.siteHref));
  }
  async function chargerTable() {
    await chargerFragment(adm("/ESPACE-ADMIN/A_STRUCTURE/table-lecture-admin.html"),tableSlot());
    const scroll=tablePart("scroll");
    scroll.tabIndex=0;scroll.setAttribute("role","region");
    scroll.setAttribute("aria-label","Responsables de parc, deux premières colonnes figées");
  }
  function afficherEntetes() {
    if(tableau){tableau.actualiser();return;}
    tablePart("scroll").hidden=false;
    const schema=(estRoot()?[["activation","Activation"],...colonnes]:colonnes).map(([key,label])=>({key,label}));
    tableau=window.LCDP_TABLE_LECTURE_ADMIN.initialiserLocale({
      head:tablePart("head"),sortsRow:tablePart("sorts"),filtersRow:tablePart("filters"),
      resource:ressource,columns:schema,getRows:()=>toutes,getValue:valeur,
      sortValue:(r,k)=>k==="datecreation"||k==="dateemailvalid"?(Date.parse(r[k])||0):valeur(r,k),
      scrollTop:true,frozenColumns:2,pagination:true,pageSize:100,floatingMulti:true,rememberFilters:true,
      renderRows:afficherLignes
    });
  }
  function rendre(){tableau?.rendre();}
  function afficherLignes(lignes, schema) {
    const fragment=document.createDocumentFragment();
    for(const item of lignes){
      const tr=document.createElement("tr");
      for(const {key:cle} of schema){
        const td=document.createElement("td");
        if(cle==="activation"){
          const libelle=valeur(item,cle),renvoi=libelle==="Relancer";
          if(renvoi||libelle==="Activer"){
            const bouton=document.createElement("button");bouton.type="button";bouton.className="lcdp-button lcdp-button-secondary";
            bouton.textContent=libelle;bouton.title=renvoi?"Renvoyer l’invitation":"Activer le compte";
            bouton.disabled=activationEnCours||!activationDisponible||!item.idresp;
            if(!activationDisponible)bouton.title="Service d’invitation indisponible.";
            bouton.addEventListener("click",()=>activer(item,renvoi));td.append(bouton);
          }else td.textContent=libelle;
        }else if(cle==="emailresp"&&(item.emailresp||(estRoot()&&item.idresp))){
          const bouton=document.createElement("button");bouton.type="button";bouton.className="lcdp-table-lecture-admin__cell-action";
          bouton.textContent=item.emailresp?valeur(item,cle):"Compléter";bouton.setAttribute("aria-label","Ouvrir la fiche RESPARC "+[item.prenomresp,item.nomresp,item.parc].filter(Boolean).join(" "));
          bouton.addEventListener("click",()=>ouvrirFiche(item,bouton));td.append(bouton);
        }else td.textContent=valeur(item,cle);
        tr.append(td);
      }
      fragment.append(tr);
    }
    tablePart("body").replaceChildren(fragment);tablePart("empty").hidden=lignes.length>0;
  }
  function statutFiche(message,erreur=false){
    const n=parId("fiche-statut");n.textContent=message;n.setAttribute("role",erreur?"alert":"status");
  }
  async function appelFiche(body){
    if(!base)throw Error("Service de données non configuré.");
    const r=await fetch(base+"/parcs/responsables/fiche",{method:"POST",credentials:"include",cache:"no-store",headers:{Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
    const d=await r.json().catch(()=>null);
    if(r.status===401){window.location.replace(adm("/ESPACE-ADMIN/connexion-admin.html"));throw Error("Session expirée.");}
    if(!r.ok||d?.success!==true||d.fiche?.idresp!==body.idresp)throw Error(d?.message||(r.status===404?"Déploiement du worker w-admin-data nécessaire.":"Fiche RESPARC indisponible."));
    return d.fiche;
  }
  const champsFiche={nom:"nomresp",prenom:"prenomresp",email:"emailresp",tel:"telresp"};
  function droitsFiche(editable){
    for(const cle of Object.keys(champsFiche))parId("fiche-"+cle).readOnly=!editable||(cle!=="tel"&&fiche?.identite_modifiable!==true);
    parId("fiche-enregistrer").disabled=!editable;
  }
  function afficherFiche(d,editable){
    fiche=d;
    parId("fiche-identite").textContent=([d.prenomresp,d.nomresp].filter(Boolean).join(" ")||"Responsable")+" — "+texte(d.emailresp);
    parId("fiche-parcs").textContent="Parc(s) : "+(Array.isArray(d.parcs)?d.parcs.map(p=>p.nom).join(", ")||"Non attribué":texte(d.parc));
    for(const [cle,champ] of Object.entries(champsFiche))parId("fiche-"+cle).value=d[champ]??"";
    droitsFiche(editable&&(typeof d.identite_modifiable==="boolean"||!!d.emailresp));
  }
  async function ouvrirFiche(item,bouton,restauration=false){
    if(ficheOccupee)return;
    if(!restauration&&item.idresp&&history.state?.lcdpResparc!==item.idresp)history.pushState({...history.state,lcdpResparc:item.idresp,lcdpRetourVue:true},"");
    const ticket=++ficheTicket;
    ficheRetour=bouton;fiche=null;
    parId("liste").hidden=true;parId("fiche").hidden=false;
    afficherFiche(item,false);statutFiche("Chargement de la fiche…");
    parId("retour").focus();
    if(!estRoot()||!item.idresp){statutFiche("Fiche en lecture seule.");return;}
    try{
      const d=await appelFiche({idresp:item.idresp,action:"lire"});
      if(ticket!==ficheTicket)return;
      afficherFiche(d,true);
      statutFiche(typeof d.identite_modifiable!=="boolean"?"Mise à jour du Worker w-admin-data nécessaire.":d.identite_modifiable?"":"Identité protégée : seul le téléphone est modifiable.");
    }catch(e){if(ticket===ficheTicket)statutFiche(e.message,true);}
  }
  function fermerFiche(restauration=false){
    if(ficheOccupee&&restauration!==true)return;
    if(restauration!==true&&history.state?.lcdpResparc){history.back();return;}
    ficheTicket++;fiche=null;parId("fiche").hidden=true;parId("liste").hidden=false;
    if(ficheRetour?.isConnected)ficheRetour.focus();else parId("actualiser").focus();
  }
  async function enregistrerFiche(e){
    e.preventDefault();
    if(ficheOccupee||!fiche?.idresp||!estRoot()||parId("fiche-tel").readOnly)return;
    const idresp=fiche.idresp,attendu={},coordonnees={};
    for(const [cle,champ] of Object.entries(champsFiche)){
      const input=parId("fiche-"+cle),initial=fiche[champ]??null;
      attendu[cle]=initial;
      coordonnees[cle]=input.readOnly||input.value===(initial??"")?initial:input.value;
    }
    ficheOccupee=true;droitsFiche(false);parId("retour").disabled=true;
    statutFiche("Enregistrement…");
    try{
      const d=await appelFiche(typeof fiche.identite_modifiable==="boolean"?{idresp,action:"enregistrer",attendu,coordonnees}:{idresp,action:"enregistrer",email_attendu:fiche.emailresp,tel_attendu:fiche.telresp??null,telephone:coordonnees.tel??""});
      if(fiche?.idresp===d.idresp&&!parId("fiche").hidden){afficherFiche(d,true);statutFiche("Coordonnées enregistrées.");}
      for(const r of toutes)if(r.idresp===d.idresp)for(const champ of Object.values(champsFiche))r[champ]=d[champ];
      tableau?.actualiser();
    }catch(error){if(fiche?.idresp===idresp)statutFiche(error.message||"Enregistrement non confirmé.",true);}
    finally{ficheOccupee=false;parId("retour").disabled=false;if(fiche?.idresp===idresp&&!parId("fiche").hidden)droitsFiche(typeof fiche.identite_modifiable==="boolean"||!!fiche.emailresp);}
  }

  async function actualiser(preparation=null) {
    const btn = parId("actualiser");
    btn.disabled = true;
    afficherStatut("Chargement des responsables de parc…");
    try {
      const [lignes,disponible]=await (preparation||Promise.all([lireToutes(),verifierActivation()]));
      toutes=lignes;activationDisponible=disponible;dates.clear();
      toutes.sort((a, b) =>
        (Date.parse(b.datecreation) || 0) - (Date.parse(a.datecreation) || 0)
        || String(a.nomresp || "").localeCompare(String(b.nomresp || ""), "fr")
      );
      afficherEntetes();
      afficherStatut(toutes.length + " responsable(s) · "+toutes.filter(r=>r.parc_attribue==="Oui").length+" avec parc · "+toutes.filter(r=>r.parc_attribue==="Non").length+" sans parc · "+toutes.filter(r=>r.email_valide==="Oui").length+" e-mails validés."+(estRoot()&&!activationDisponible?" Service d’invitation indisponible.":""));
    } catch (erreur) {
      console.error("Administration ResponsablesParc", erreur);
      afficherStatut(String(erreur?.message || "Lecture impossible."), true);
    } finally { btn.disabled = false; }
  }

  async function demarrer() {
    const guard = window.LCDP_GUARD_ADMIN;
    if (!guard || typeof guard.verifierAccesPageAdmin !== "function")
      throw Error("Contrôle d'accès administrateur indisponible.");
    if (!await guard.verifierAccesPageAdmin()) return;
    const preparation=Promise.all([lireToutes(),verifierActivation()]);
    preparation.catch(()=>{}); // Le résultat est traité par actualiser après le montage du tableau.
    await Promise.all([chargerBandeau(), chargerMenu(), chargerTable(), chargerFooter()]);
    document.getElementById("lcdp-main-admin").hidden = false;
    parId("actualiser").addEventListener("click", ()=>actualiser());
    parId("retour").addEventListener("click",fermerFiche);
    parId("fiche-form").addEventListener("submit",enregistrerFiche);
    await actualiser(preparation);
    const restaurer=()=>{const item=toutes.find(x=>x.idresp===history.state?.lcdpResparc);if(item)void ouvrirFiche(item,null,true);else fermerFiche(true);};
    window.addEventListener("popstate",restaurer);
    if(history.state?.lcdpResparc)restaurer();
  }
  demarrer().catch(erreur => {
    console.error("Administration ResponsablesParc", erreur);
    const main = document.getElementById("lcdp-main-admin");
    if (main) main.hidden = false;
    if (parId("statut")) afficherStatut(String(erreur?.message || "Page indisponible."), true);
  });
})();
