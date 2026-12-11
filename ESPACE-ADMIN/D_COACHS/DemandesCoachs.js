(() => {
  "use strict";

  const ressource = "coachs-demandes";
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
    ["dptmt","Dptmt"], ["metiercoach","Activité"], ["specialites","Spécialités"], ["nomcoach","Nom"],
    ["prenomcoach","Prénom"], ["emailcoach","Email"], ["telcoach","Téléphone"],
    ["origine","Origine"], ["email_valide","Email validé"],
    ["statut","Statut"],
    ["datecreation","Création"], ["dateemailvalid","Validation"]
  ];

  let toutes = [], activationDisponible = false, activationEnCours = false;
  const estRoot = () => window.LCDP_ADMIN_AUTORISATION?.admin?.type === "root";
  function texte(v) {
    return v == null || String(v).trim() === "" ? "—" : String(v).trim();
  }
  function normaliser(v) {
    return String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("fr").trim();
  }
  function formaterDate(v) {
    if (!v) return "—";
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? "—"
      : new Intl.DateTimeFormat("fr-FR", {
        timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit"
      }).format(d);
  }
  function valeur(r, cle) {
    if (cle === "datecreation" || cle === "dateemailvalid") return formaterDate(r[cle]);
    return texte(r[cle]);
  }
  function afficherStatut(message, erreur = false) {
    const el = parId("statut");
    el.textContent = message;
    el.setAttribute("role", erreur ? "alert" : "status");
  }

  async function chargerBandeau() {
    const r = await fetch(adm("/ESPACE-ADMIN/A_STRUCTURE/box-bandeau-nav-admin.html"), {
      credentials: "same-origin", cache: "no-cache"
    });
    if (!r.ok) throw Error("Bandeau administrateur indisponible.");
    const template = document.createElement("template");
    template.innerHTML = (await r.text()).trim();
    const zone = document.getElementById("lcdp-bandeau-slot");
    zone.replaceChildren(template.content.cloneNode(true));
    zone.querySelectorAll("[data-site-href]").forEach(el => {
      const destination = el.dataset.siteHref || "";
      el.href = el.dataset.space === "admin" ? adm(destination) : pub(destination);
    });
    zone.querySelectorAll("[data-site-src]").forEach(el => {
      el.src = obj(String(el.dataset.siteSrc || "").replace(/^\/?OBJET\/?/, "/"));
    });
  }

  async function chargerMenu() {
    const menu = window.LCDP_MENU_GAUCHE_ADMIN;
    if (!menu || typeof menu.initialiser !== "function")
      throw Error("Menu administrateur indisponible.");
    await menu.initialiser({
      slotId: "lcdp-menu-gauche-admin-slot", categorieActive: "coachs"
    });
  }

  async function lirePage(offset) {
    if (!base) throw Error("Service de données administrateur non configuré.");
    const url = new URL(base + "/read");
    url.searchParams.set("resource", ressource);
    url.searchParams.set("limit", "200");
    url.searchParams.set("offset", String(offset));
    const r = await fetch(url.toString(), {
      method: "GET", credentials: "include", cache: "no-store",
      headers: { Accept: "application/json" }
    });
    const data = await r.json().catch(() => null);
    if (r.status === 401) {
      window.location.replace(adm("/ESPACE-ADMIN/connexion-admin.html"));
      throw Error("Session administrateur inactive.");
    }
    if (!r.ok || data?.success !== true || !Array.isArray(data.rows))
      throw Error(data?.message || data?.detail || "Liste des coachs indisponible.");
    return data;
  }

  async function verifierActivation() {
    if (!estRoot() || !base) return false;
    try {
      const r=await fetch(base+"/coachs/demandes/activation",{credentials:"include",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});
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
    titre.textContent=renvoi?"Renvoyer l’invitation":"Activer le compte COACH";
    message.textContent=(renvoi?"Voulez-vous renvoyer l’invitation de connexion ?":"Voulez-vous activer ce compte ?")+" "+[item.prenomcoach,item.nomcoach].filter(Boolean).join(" ")+" ("+item.emailcoach+").";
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
      const r=await fetch(base+"/coachs/demandes/activation",{method:"POST",credentials:"include",cache:"no-store",headers:{Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify({idcoach:item.idcoach,email_attendu:item.emailcoach,confirmation:true}),signal:AbortSignal.timeout(40000)});
      const d=await r.json().catch(()=>null);
      if(!r.ok||d?.success!==true||d.statut!=="actif")throw Error(d?.message||"Activation non confirmée. Actualisez la liste.");
      await actualiser();
      await afficherResultatInvitation(d.message||"Invitation acceptée par le service d’envoi. Nouveau lien valable 48 heures.");
    } catch(e) { await afficherResultatInvitation(e.message||"Activation non confirmée.",true); }
    finally {activationEnCours=false;rendre();}
  }

  async function lireToutes() {
    const resultats = [];
    for (let offset = 0; offset < 10000; offset += 200) {
      const page = await lirePage(offset);
      resultats.push(...page.rows);
      if (page.rows.length === 0 ||
          resultats.length >= Number(page.total ?? resultats.length)) return resultats;
    }
    throw Error("Liste trop longue : pagination incomplète.");
  }

  function rafraichirDepartements() {
    const select = parId("departement");
    const ancien = select.value;
    select.querySelectorAll("option:not(:first-child)").forEach(el => el.remove());
    const departements = [...new Set(toutes.map(r => String(r.dptmt || "").trim())
      .filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr", {numeric:true}));
    for (const dpt of departements) {
      const option = document.createElement("option");
      option.value = dpt; option.textContent = dpt;
      select.appendChild(option);
    }
    if (departements.includes(ancien)) select.value = ancien;
  }

  function compte(libelle, nombre) {
    const el = document.createElement("div");
    const label = document.createElement("span");
    const valeur = document.createElement("strong");
    label.textContent = libelle;
    valeur.textContent = new Intl.NumberFormat("fr-FR").format(nombre);
    el.append(label, valeur);
    return el;
  }

  function rafraichirChiffres() {
    const zone = parId("chiffres");
    const nombre = critere => toutes.filter(critere).length;
    zone.replaceChildren(
      compte("Demandes reçues", toutes.length),
      compte("Contacts à traiter", nombre(r => r.statut === "contact")),
      compte("Comptes activés", nombre(r => r.statut === "actif")),
      compte("Email validé", nombre(r => r.email_valide === "Oui"))
    );
    zone.hidden = false;
  }

  function afficherEntetes() {
    const tr = parId("entetes");
    const fragment = document.createDocumentFragment();
    for (const [, libelle] of colonnes) {
      const th = document.createElement("th");
      th.scope = "col"; th.textContent = libelle;
      fragment.appendChild(th);
    }
    if(estRoot()){const th=document.createElement("th");th.scope="col";th.textContent="Activation";fragment.appendChild(th);}
    tr.replaceChildren(fragment);
  }

  function rendre() {
    const dpt = parId("departement").value;
    const saisie = normaliser(parId("recherche").value);
    const lignes = toutes.filter(r =>
      (!dpt || String(r.dptmt || "") === dpt)
      && (!saisie || normaliser([
        r.nomcoach, r.prenomcoach, r.emailcoach,
        r.metiercoach, r.specialites, r.origine, r.statut
      ].join(" ")).includes(saisie))
    );
    const fragment = document.createDocumentFragment();
    for (const item of lignes) {
      const tr = document.createElement("tr");
      for (const [cle] of colonnes) {
        const td = document.createElement("td");
        td.textContent = valeur(item, cle);
        tr.appendChild(td);
      }
      if(estRoot()){
        const td=document.createElement("td");
        const renvoi=item.statut==="actif"&&item.email_valide==="Non";
        const eligible=item.origine==="contact"&&(item.statut==="contact"||renvoi);
        if(eligible){
          const bouton=document.createElement("button");
          bouton.type="button";bouton.className="lcdp-button lcdp-button-secondary";
          bouton.textContent=renvoi?"Renvoyer l’invitation":"Activer le compte";
          bouton.disabled=activationEnCours||!activationDisponible||!item.idcoach;
          if(!activationDisponible)bouton.title="Service d’invitation indisponible.";
          bouton.addEventListener("click",()=>activer(item,renvoi));td.append(bouton);
        }else td.textContent=item.statut==="actif"?"Actif":"—";
        tr.append(td);
      }
      fragment.appendChild(tr);
    }
    parId("lignes").replaceChildren(fragment);
    parId("vide").hidden = lignes.length > 0;
  }

  async function actualiser() {
    const btn = parId("actualiser");
    btn.disabled = true;
    afficherStatut("Chargement des demandes COACH…");
    try {
      const [lignes,disponible]=await Promise.all([lireToutes(),verifierActivation()]);
      toutes=lignes;activationDisponible=disponible;
      toutes.sort((a, b) =>
        (Date.parse(b.datecreation) || 0) - (Date.parse(a.datecreation) || 0)
        || String(a.nomcoach || "").localeCompare(String(b.nomcoach || ""), "fr")
      );
      afficherEntetes(); rafraichirDepartements();
      rafraichirChiffres(); rendre();
      afficherStatut(toutes.length + " demande(s) consultable(s)."+(estRoot()&&!activationDisponible?" Service d’invitation indisponible.":""));
    } catch (erreur) {
      console.error("Administration DemandesCoachs", erreur);
      afficherStatut(String(erreur?.message || "Lecture impossible."), true);
    } finally { btn.disabled = false; }
  }

  async function demarrer() {
    const guard = window.LCDP_GUARD_ADMIN;
    if (!guard || typeof guard.verifierAccesPageAdmin !== "function")
      throw Error("Contrôle d'accès administrateur indisponible.");
    if (!await guard.verifierAccesPageAdmin()) return;
    await Promise.all([chargerBandeau(), chargerMenu()]);
    document.getElementById("lcdp-main-admin").hidden = false;
    parId("actualiser").addEventListener("click", actualiser);
    parId("departement").addEventListener("change", rendre);
    parId("recherche").addEventListener("input", rendre);
    await actualiser();
  }
  demarrer().catch(erreur => {
    console.error("Administration DemandesCoachs", erreur);
    const main = document.getElementById("lcdp-main-admin");
    if (main) main.hidden = false;
    if (parId("statut")) afficherStatut(String(erreur?.message || "Page indisponible."), true);
  });
})();
