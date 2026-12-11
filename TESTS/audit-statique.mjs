#!/usr/bin/env node
// ADMIN 13 — audit statique multi-dépôts. Ne fait aucun appel Stripe, Supabase ou Resend.
import { existsSync, readFileSync, readdirSync, statSync, appendFileSync } from "node:fs";
import { resolve, join, dirname, sep } from "node:path";
import { spawnSync } from "node:child_process";

const depot = process.argv[2];
const racine = resolve(process.argv[3] || "./verification");
const attendus = Object.freeze({
  LCDP_public: "ESPACE-PUBLIC/hello.html",
  LCDP_membre: "ESPACE-MEMBRE/accueil-membre.html",
  LCDP_parc: "ESPACE-PARC",
  LCDP_coach: "ESPACE-COACH",
  LCDP_admin: "ESPACE-ADMIN/accueil-admin.html"
});
if (!Object.hasOwn(attendus, depot)) {
  console.error("Dépôt non reconnu.");
  process.exit(2);
}
const erreurs = [];
const compteurs = { javascript: 0, html: 0, liensScripts: 0, structure: 0 };
function controle(condition, description) {
  if (!condition) erreurs.push(description);
}
function explorer(dossier, resultats = []) {
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    if ([".git", "node_modules", "dist", ".next"].includes(entree.name)) continue;
    const nom = join(dossier, entree.name);
    if (entree.isDirectory()) explorer(nom, resultats);
    else if (entree.isFile()) resultats.push(nom);
  }
  return resultats;
}
for (const chemin of ["config.js", "index.html", attendus[depot]]) {
  compteurs.structure++;
  controle(existsSync(join(racine, chemin)), "Fichier ou répertoire attendu absent : " + chemin);
}
if (!existsSync(racine) || !statSync(racine).isDirectory()) {
  console.error("Dossier de vérification absent.");
  process.exit(2);
}
for (const fichier of explorer(racine)) {
  if (fichier.endsWith(".js") || fichier.endsWith(".mjs") || fichier.endsWith(".cjs")) {
    compteurs.javascript++;
    const resultat = spawnSync(process.execPath, ["--check", fichier], {
      encoding: "utf8", timeout: 20000, maxBuffer: 1024 * 256
    });
    if (resultat.status !== 0) {
      erreurs.push("Syntaxe JS : " + fichier.slice(racine.length + 1) +
        " — " + String(resultat.stderr || resultat.error?.message || "erreur").slice(0, 220));
    }
  }
  if (!fichier.endsWith(".html")) continue;
  compteurs.html++;
  const contenu = readFileSync(fichier, "utf8");
  const pattern = /<script\b[^>]*\bsrc\s*=\s*(["'])([^"']+)\1/gi;
  for (const correspondance of contenu.matchAll(pattern)) {
    const src = correspondance[2].split(/[?#]/)[0];
    if (!src.startsWith("./") && !src.startsWith("../")) continue;
    if (src.includes("{{") || src.includes("\${")) continue;
    const local = resolve(dirname(fichier), src);
    compteurs.liensScripts++;
    controle(local.startsWith(racine + sep) && existsSync(local),
      "Script local absent : " + fichier.slice(racine.length + 1) + " → " + src);
  }
}
controle(compteurs.javascript > 0, "Aucun fichier JavaScript vérifié.");
controle(compteurs.html > 0, "Aucun fichier HTML vérifié.");
async function verifierRegressionsMembre(lire) {
  const resultats=[];
  const verifier=async (nom,fn)=>{try{await fn();resultats.push({nom,ok:true});}catch(e){resultats.push({nom,ok:false,erreur:String(e?.message||e)});}};
  const exige=(condition,message)=>{if(!condition)throw Error(message);};
  const plan=lire("reserver-membre.js");
  const compte=lire("mes-informations.js");
  const acces=lire("planning-membre.js");
  const extrait=(debut,fin)=>{
    const a=plan.indexOf(debut),b=plan.indexOf(fin,a+debut.length);
    exige(a>=0&&b>a,"Fonction métier introuvable : "+debut);
    return plan.slice(a,b);
  };
  const compiler=(code,env,nom)=>new Function(...Object.keys(env),code+"\nreturn "+nom+";")(...Object.values(env));
  const choixCode=extrait("  async function afficherDialogueAbonnementPlanning(","  async function requeteDuoActif(");
  const situations=[
    ["DA absente : demande",null,"jour",true,"demande",false],
    ["DA absente : DUO",null,"jour",false,"invitation",false],
    ["DA en cours : DUO","encours","jour","invitation","invitation",true],
    ["DA refusée : DUO sans rappel du refus","non","jour","invitation","invitation",false],
    ["DA valide : abonnement","oui","jour",true,"abonnement",true],
    ["DA valide : DUO même avec abonnement","oui","jour",false,"invitation",true],
    ["DA absente : horizon",null,"mois","demande","demande",false],
    ["DA en cours : horizon","encours","mois","fermer",null,false],
    ["DA refusée : horizon","non","mois","fermer",null,false],
    ["DA valide : horizon","oui","mois","abonnement","abonnement",true],
    ["DA valide : fermeture sans action","oui","jour",null,null,true],
    ["Plafond absolu M+9","oui","mois","fermer",null,true,{moisCible:"2027-09"}],
    ["Compte suspendu : horizon M+2","oui","mois","fermer",null,true,{},true]
  ];
  for(const [nom,statut,type,ret,attendu,avecParc,contexte={},suspendu=false] of situations){
    await verifier(nom,async()=>{
      const dialogues=[],actions=[];
      const parc=avecParc?{idparc:"parc-test"}:null;
      const env={
        etatPage:{calendrierMoisActif:{parc}},statutDaPourPlanning:()=>statut,
        afficherDialogueInformationPlanifier:async o=>{dialogues.push(o);return ret;},
        afficherChoixPlanifier:async (message,o)=>{dialogues.push({...o,message});return ret;},
        ouvrirDialogueBoutonsSuperpose:async o=>{dialogues.push(o);const valeur=type==="jour"?(ret===true?(statut==="oui"?"abonnement":"demande"):ret===false?"invitation":ret):ret;const bouton=o.boutons.find(b=>b.valeur===valeur);if(bouton?.ouvrir)await bouton.ouvrir(()=>{});return valeur;},
        ouvrirDemandeAbonnementDepuisPlanning:async()=>actions.push("demande"),
        proposerDuoActif:async()=>actions.push("invitation"),
        ouvrirAbonnementDepuisPlanning:async o=>{actions.push("abonnement");if(type==="mois")exige(o.dureeMinimumMois===3,"Minimum d'extension modifié");}
      };
      await compiler(choixCode,env,"afficherDialogueAbonnementPlanning")(type,{
        moisMaximum:"2027-01",moisMaximumAbsolu:"2027-08",compteSuspendu:suspendu,
        abonnements:statut==="oui"?[{idabo:"test"}]:[]
      },{dateIso:type==="jour"?"2026-12-15":"",moisCible:type==="mois"?"2027-02":"",...contexte});
      exige(actions.length===(attendu?1:0)&&(!attendu||actions[0]===attendu),"Action inattendue : "+actions.join(", "));
      const dialogue=dialogues[0]||{};
      const boutons=dialogue.boutons?.map(b=>b.label)||[dialogue.libelleAction,dialogue.libelleAnnuler,dialogue.libelleConfirmer];
      if(type==="mois")exige(!boutons.includes("Demande DUO ACTIF"),"DUO proposé sans journée");
      if(type==="jour"&&statut==="non")exige(!boutons.includes("Faire ma demande")&&!/refus/i.test(dialogue.texte||dialogue.message||""),"DA refusée exposée ou redemandée");
      if(type==="jour"){exige(boutons.at(-1)==="Fermer"&&boutons.at(-2)==="Demande DUO ACTIF","DUO ne figure pas en dernier parmi les actions métier");exige(boutons.length===(statut===null||statut==="oui"?3:2),"Action non autorisée ou absente");}
      if(contexte.moisCible==="2027-09")exige(/M\+9/.test(dialogue.message),"Plafond absent");
      if(suspendu)exige(/M\+2/.test(dialogue.message),"Limitation suspension absente");
    });
  }
  const duoCode=extrait("  let choixParcDuoActif = false;","  let modeCoachPlanifierActif");
  const mois=["2026-11","2026-12","2027-01"];
  const parcours=[
    {nom:"DUO : sélection parc général",general:true},
    {nom:"DUO : annulation du mois",choix:null},
    {nom:"DUO : confirmation refusée",choix:mois[1],confirme:false},
    {nom:"DUO : M",choix:mois[0],confirme:true},
    {nom:"DUO : M+1",choix:mois[1],confirme:true},
    {nom:"DUO : M+2 et passage d’année",choix:mois[2],confirme:true},
    {nom:"DUO : mois hors horizon",choix:"2027-02",confirme:true},
    {nom:"DUO : refus habilitation au POST malgré la vérification",choix:mois[0],confirme:true,erreur:"DUO_HABILITATION"},
    {nom:"DUO : habilitation refusée avant ouverture",blocageInitial:true},
    {nom:"DUO : habilitation retirée avant POST",choix:mois[0],confirme:true,blocageFinal:true},
    {nom:"DUO : session expirée avant ouverture",sessionInitiale:true},
    {nom:"DUO : session expirée après confirmation",choix:mois[0],confirme:true,sessionFinale:true},
    {nom:"DUO : quota refusé",choix:mois[0],confirme:true,erreur:"DUO_QUOTA"},
    {nom:"DUO : doublon refusé",choix:mois[0],confirme:true,erreur:"DUO_DOUBLON"},
    {nom:"DUO : ancien Worker incompatible",ancien:true},
    {nom:"DUO : confirmation serveur du mois incorrecte",choix:mois[0],confirme:true,incoherent:true},
    {nom:"DUO : session expirée",choix:mois[0],confirme:true,erreur:"session"}
  ];
  for(const c of parcours)await verifier(c.nom,async()=>{
    const journal={ouvertures:0,verifications:0,post:[],information:[],confirmation:[],erreurs:[],filtre:0,connexion:0};
    const env={
      etatPage:{calendrierMoisActif:{parc:c.general?null:{idparc:"parc-test"}}},
      filtreParcOuvert:false,ouvrirFiltreParcPlanifier:async()=>{journal.filtre++;},
      window:{LCDP_chargerControleOuverture:async()=>({ouvrir:async options=>{journal.ouvertures++;exige(options.fonctionnalite==="duo-actif"&&options.retourSessionInactive===true,"Contrôle commun non raccordé");if(c.sessionInitiale)return "non_connecte";if(c.blocageInitial)return "bloque";if(c.ancien)throw Error("Service DUO ACTIF en cours de mise à jour");await options.afficher({data:{moisAutorises:mois,habilitation:{eligible:true}},onAffiche:()=>{},signal:{aborted:false}});return "autorise";},verifierDuoActif:async()=>{journal.verifications++;if(c.sessionFinale)throw Object.assign(Error("Session expirée"),{code:"SESSION_INACTIVE"});if(c.blocageFinal)throw Object.assign(Error("Habilitation retirée"),{code:"DUO_HABILITATION",profil:"information"});return {moisAutorises:mois};}})},
      requeteDuoActif:async(methode="GET",corps)=>{
        exige(methode==="POST","Lecture directe contournant le contrôle commun");exige(journal.verifications===1,"Droits non revérifiés avant le POST");
        journal.post.push(corps);
        if(c.erreur){const e=Error("Refus test");e.code=c.erreur;e.sessionExpiree=c.erreur==="session";throw e;}
        return {demande:{mois_cible:(c.incoherent?"2027-02":corps.mois)+"-01"}};
      },
      afficherDialogueInformationPlanifier:async o=>{journal.information.push(o);return c.choix;},
      afficherChoixPlanifier:async (message,o)=>{journal.confirmation.push({message,...o});return c.confirme;},
      retourPlanifier:async (error,defaut,o)=>journal.erreurs.push({message:error.message||defaut,...o}),
      afficherErreurPlanifier:async (message,o)=>journal.erreurs.push({message,...o}),
      redirigerConnexionMembre:()=>{journal.connexion++;}
    };
    await compiler(duoCode,env,"proposerDuoActif")();
    exige(journal.ouvertures===1,"Contrôle commun non appelé");
    if(c.general){exige(journal.filtre===1&&journal.verifications===0&&journal.post.length===0,"Sélecteur de parc contourné");return;}
    if(c.ancien){exige(journal.post.length===0&&journal.erreurs.length===1,"Ancien Worker non bloqué");return;}
    if(c.blocageInitial){exige(journal.post.length===0&&journal.information.length===0&&journal.verifications===0,"Refus initial contourné");return;}
    if(c.sessionInitiale){exige(journal.connexion===1&&journal.post.length===0,"Session inactive initiale ignorée");return;}
    if(c.sessionFinale||c.blocageFinal){exige(journal.verifications===1&&journal.post.length===0&&(c.sessionFinale?journal.connexion===1:journal.erreurs[0]?.lienInvitation===true),"Refus de la revérification contourné");return;}
    const info=journal.information[0];
    exige(info?.message==="Pour quel mois demandez-vous une invitation ?","Libellé modifié");
    exige(JSON.stringify(info.actions?.map(a=>a.label))===JSON.stringify(["Ce mois-ci","Le mois prochain","Janvier"]),"Choix des mois incorrect");
    const depot=mois.includes(c.choix)&&c.confirme===true;
    exige(journal.post.length===(depot?1:0),"POST inattendu ou manquant");
    if(depot)exige(journal.post[0].mois===c.choix&&journal.post[0].idparc==="parc-test","Mois ou parc transmis incorrect");
    if(c.erreur==="session"){exige(journal.connexion===1&&journal.information.length===1,"Session expirée mal gérée");return;}
    if(c.erreur||c.incoherent){
      exige(journal.erreurs.length===1&&journal.information.length===1,"Faux succès ou refus non affiché");
      exige(journal.erreurs[0].lienInvitation===(c.erreur==="DUO_HABILITATION"),"Lien Invitation incorrect");
    }else exige(journal.information.length===(depot?2:1),"Confirmation de succès incorrecte");
  });
  await verifier("Mon compte : pictogrammes imbriqués",()=>{const a=compte.indexOf("  function ajouterPictoModificationDansChamp("),b=compte.indexOf("  function ajouterBadgeInformationDansChamp(",a);exige(a>=0&&b>a,"Fonction pictogramme absente");const src=compte.slice(a,b);exige(/zoneControl\.appendChild\(bouton\)/.test(src)&&src.includes("[data-lcdp-champ-control]")&&!/champ\.appendChild\(bouton\)/.test(src),"Pictogramme non ancré dans le contrôle générique");});
  await verifier("Mon compte : mois cible affiché",()=>exige(compte.includes("demande.mois_cible")&&compte.includes("nomParc+\" — \"+mois"),"Affichage du mois absent"));
  await verifier("Mes accès : demandes séparées",()=>exige(acces.includes("chargerDemandesDuoActifMesAcces")&&acces.includes('ENDPOINT_MON_COMPTE_MEMBRE+"/duoactif"')&&acces.includes("etat.slotPlanning.before(section)"),"Section DUO ACTIF absente"));
  await verifier("Planifier : lien règlement au singulier",()=>exige(plan.includes("Règlement de l'application — Invitation")&&plan.includes("/ESPACE-PUBLIC/reglement-app.html"),"Lien réglementaire absent"));
  return resultats;
}
async function verifierAbonnementCompte(compte){
  const a=compte.indexOf("  function libelleCompteurCompte("),b=compte.indexOf("  // Deux raccourcis dans Statut membre",a);
  if(a<0||b<a)throw Error("Fonctions Abonnement introuvables");
  const results=[], test=async(nom,fn)=>{try{await fn();results.push({nom,ok:true});}catch(e){results.push({nom,ok:false,erreur:String(e.message||e)});}};
  const exige=(v,m)=>{if(!v)throw Error(m);};
  const cas=[
    {nom:"DA valide sans abonnement",da:"oui",abonnements:[]},
    {nom:"DA absente",da:null,abonnements:[]},
    {nom:"DA en cours",da:"encours",abonnements:[]},
    {nom:"DA refusée",da:"non",abonnements:[]},
    {nom:"Abonnement existant",da:"oui",abonnements:[{enCoursOuAvenir:true}],count:1},
    {nom:"Historique indisponible",da:"oui",echec:true},
    {nom:"Abonnement ancien ou annulé exclu",da:"oui",abonnements:[{enCoursOuAvenir:false},{enCoursOuAvenir:true,statutabo:"cancd"}]},
    {nom:"Historique encore accessible sans DA",da:"non",abonnements:[{enCoursOuAvenir:true}],count:1},
    {nom:"Session expirée",session:true}
  ];
  for(const c of cas)await test("Abonnement : "+c.nom,async()=>{
    const noeud=()=>{const classes=new Set();return {classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),toggle(k,v){if(v)classes.add(k);else classes.delete(k);}},replaceChildren(){}};};
    const resume=noeud(),bouton=noeud(),nombre=noeud(),action=noeud(),liste=noeud();
    const map={"#lcdp-compte-abonnement-resume":resume,"#lcdp-compte-abonnement-nombre":nombre,"#lcdp-compte-abonnement-compteur":bouton,"#lcdp-compte-abonnement-liste":liste,"#lcdp-compte-abonnement-action":action};
    const section={isConnected:true,querySelector:k=>map[k]};
    let fetches=0,history=0,repli=0,connexion=0;
    const annuleA=compte.indexOf("  function abonnementAnnuleCompte("),annuleB=compte.indexOf("\n  function ",annuleA+1);
    exige(annuleA>=0&&annuleB>annuleA,"Filtre des abonnements annulés absent");
    const annule=new Function(compte.slice(annuleA,annuleB)+"\nreturn abonnementAnnuleCompte;")();
    const env={document:{getElementById:()=>section},normaliserStatudaCompte:x=>String(x||"").trim().toLowerCase(),ENDPOINT_ABONNEMENTS_COMPTE:"https://test.invalid",fetch:async(url,opt)=>{fetches++;exige(url.endsWith("/mes-abonnements")&&opt.credentials==="include","Historique non authentifié");return {status:c.session?401:c.echec?503:200,ok:!c.echec&&!c.session,json:async()=>c.echec?{}:{ok:true,statuda:c.da,abonnements:c.abonnements}};},trierAbonnementsCompte:x=>x,rangAbonnementCompte:()=>2,abonnementAnnuleCompte:annule,basculerAbonnementsCompte:(s,ouvert)=>{exige(s===section&&ouvert===true,"Repli incorrect");repli++;},remplirHistoriqueAbonnementsCompte:async(l,visibles)=>{history++;exige(l===liste&&visibles.length===c.count,"Historique incorrect");},redirigerConnexionMembre:()=>connexion++,console:{error(){}}};
    const fn=new Function(...Object.keys(env),"let versionChargementAbonnementsCompte=0;\n"+compte.slice(a,b)+"\nreturn actualiserBlocAbonnementCompte;")(...Object.values(env));
    await fn({statuda:c.da});
    exige(section.hidden===false&&fetches===1&&repli>=1,"Consultation de l’historique incorrecte");
    if(c.session){exige(connexion===1&&bouton.disabled===true&&history===0,"Session expirée mal traitée");return;}
    if(c.echec){exige(resume.textContent==="Impossible de charger les abonnements."&&nombre.textContent==="–"&&bouton.disabled===true&&history===0,"Faux succès de consultation");return;}
    exige(action.classList.contains("lcdp-ui-badge--neutral")===(c.da!=="oui"),"Couleur du droit d’abonnement incorrecte");
    exige(nombre.textContent===String(c.count||0)&&bouton.disabled===!c.count&&history===(c.count?1:0),"Compteur ou historique incorrect");
    exige(c.count?resume.hidden===true:resume.textContent==="Aucun abonnement en cours ou à venir."&&resume.hidden===false,"État vide ou compteur incorrect");
    exige(compte.includes('fonctionnalite:"abonnement"')&&compte.includes('?mode=aboreza&origine=mon-compte'),"Action de souscription non soumise au contrôle commun");
  });
  function serviceTest(options={}) {
    const noeud=tag=>({tag,children:[],listeners:{},disabled:false,append(...n){this.children.push(...n);},appendChild(n){this.children.push(n);},replaceChildren(...n){this.children=n;},addEventListener(k,f){this.listeners[k]=f;}});
    const liste=noeud("div"),entete=noeud("div"), journal={actions:0,erreurs:[],routes:[]};
    entete.querySelector=()=>entete.children.find(n=>n.className==="lcdp-ui-badge--action")||null;
    liste.closest=()=>({querySelector:sel=>sel.includes(" > ")?entete.querySelector():entete});
    const document={createElement:noeud,getElementById:id=>id==="lcdp-compte-alertes-liste"?liste:null};
    const extrait=(debut,fin)=>{const a=compte.indexOf(debut),b=compte.indexOf(fin,a+debut.length);if(a<0||b<=a)throw Error("Fonction service absente : "+debut);return compte.slice(a,b);};
    const code=extrait("  function afficherSlotService(","  // Les refus restent dans la vue source.")+extrait("  async function chargerAlertesCompte(","  // Duo Actif :");
    const fn=new Function("document","apiAlertesCompte","creerAlerteDepuisCompte","afficherAlerte",code+"\nreturn {afficherSlotService,chargerAlertesCompte};")(
      document,async route=>{journal.routes.push(route);return {alertes:[]};},
      async()=>{journal.actions++;if(options.echec)throw Error("Échec simulé");},
      async msg=>journal.erreurs.push(msg));
    return {liste,entete,journal,...fn};
  }
  await test("Services : typographie commune du statut",()=>{
    const t=serviceTest();t.afficherSlotService(t.liste,"Chargement…");
    const n=t.liste.children[0];
    exige(n?.className==="lcdp-text-muted"&&n.textContent==="Chargement…","Mention commune absente.");
  });
  await test("Services : alerte vide et action Créer une recherche",async()=>{
    const t=serviceTest();await t.chargerAlertesCompte();
    const [mention]=t.liste.children,[bouton]=t.entete.children;
    exige(t.journal.routes.join()==="/alertes"&&mention?.className==="lcdp-text-muted"&&mention.textContent==="Aucune recherche enregistrée"&&bouton?.textContent==="Créer une recherche"&&bouton.className.includes("lcdp-ui-badge--action"),"État vide ou action incorrecte.");
    await bouton.listeners.click();exige(t.journal.actions===1&&!bouton.disabled,"Action non exécutée ou bouton bloqué.");
    exige(compte.includes('fonctionnalite:idalerte?"recherche-modification":"recherche-nouvelle"'),"Ouverture de recherche non contrôlée");
  });
  await test("Services : échec de création et déverrouillage",async()=>{
    const t=serviceTest({echec:true});await t.chargerAlertesCompte();const bouton=t.entete.children[0];
    await bouton.listeners.click();exige(t.journal.erreurs[0]==="Échec simulé"&&!bouton.disabled,"Erreur non affichée ou bouton bloqué.");
  });
  return results;
}

async function verifierRetractationPaiement(lire) {
  const paiement=lire("paiement-membre.js"), compte=lire("mes-informations.js");
  const resultats=[];
  const test=(nom,fn)=>{try{fn();resultats.push({nom,ok:true});}catch(e){resultats.push({nom,ok:false,erreur:String(e.message||e)});}};
  const exige=(condition,message)=>{if(!condition)throw Error(message);};
  const extrait=(source,debut,fin)=>{
    const a=source.indexOf(debut), b=source.indexOf(fin,a+debut.length);
    exige(a>=0&&b>a,"Fonction de rétractation introuvable");
    return source.slice(a,b);
  };
  const cas=[
    ["1J : régime propre","1J","2026-12-01","jour"],
    ["1M : dans le délai","1M","2026-12-01","pendant"],
    ["3M : J+14 inclus","3M","2026-12-08","pendant"],
    ["5M : J+15 hors délai","5M","2026-12-09","apres"],
    ["12M : début après le délai","12M","2027-01-01","apres"],
    ["Date absente","3M","","invalide"]
  ];
  for(const [nom,formule,debut,attendu] of cas) test("Rétractation Paiement : "+nom,()=>{
    class DateFixe extends Date {constructor(...args){super(...(args.length?args:["2026-11-24T12:00:00Z"]));}}
    const fn=new Function("Date",extrait(paiement,"  function chevaucheRetractation(","  function dateCourteJJMMAAAA(")+"\nreturn chevaucheRetractation;")(DateFixe);
    exige((fn(formule,debut)??"invalide")===attendu,"Profil de rétractation inattendu");
  });
  test("Rétractation Paiement : souscription sans option obsolète",()=>{
    const expression=paiement.match(/apiPaiement\('\/valider',\s*\{method:'POST',\s*body:JSON\.stringify\((\{[^}]+\})\)/);
    exige(expression,"Corps de souscription introuvable");
    const body=new Function("panier","echeancier","return "+expression[1])({idpanier:"test"},"echeances");
    exige(Object.keys(body).sort().join(",")==="echeancier,idpanier"&&body.idpanier==="test"&&body.echeancier==="echeances","Choix obsolète ou contrat altéré");
  });
  test("Rétractation Paiement : information pivot 1M sans extension",()=>{
    exige(paiement.includes("1M standard, sans extension")&&paiement.includes("Votre formule complète s’applique ensuite"),"Mention contractuelle absente");
  });
  for(const [nom,instant,possible,attendu] of [
    ["J+14","2026-12-08T22:59:59Z",true,0],
    ["J+15","2026-12-08T23:00:00Z",true,null],
    ["Droit refusé par serveur","2026-11-25T12:00:00Z",false,null]
  ])test("Rétractation Mon compte : "+nom,()=>{
    const fn=new Function(extrait(compte,"  function joursRestantsRetractationCompte(","  function libellesExtensionsCompte(")+"\nreturn joursRestantsRetractationCompte;")();
    exige(fn({dateSouscription:"2026-11-24T10:00:00Z",retractationPossible:possible},new Date(instant))===attendu,"Décompte erroné");
  });
  return resultats;
}

function verifierAvoirComptable(lire) {
  const source=lire("avoir-abonnement.js");
  const resultats=[];
  const test=(nom,fn)=>{try{fn();resultats.push({nom:"Avoir : "+nom,ok:true});}catch(e){resultats.push({nom:"Avoir : "+nom,ok:false,erreur:String(e.message||e)});}};
  const exige=(v,m)=>{if(!v)throw Error(m);};
  const a=source.indexOf("  function construireLignesComptablesAvoir(");
  const b=source.indexOf("  function creerBlocComptableAvoir(",a);
  const fn=()=>{exige(a>=0&&b>a,"Fonction comptable introuvable");return new Function("formaterMontant",source.slice(a,b)+"\nreturn construireLignesComptablesAvoir;")(v=>Number(v).toFixed(2));};
  const arrondi=v=>Math.round(v*100)/100;
  for(const [jours,consomme,encaisse,net] of [[0,0,200,-200],[1,90,200,-110],[2,180,200,-20],[3,190,200,-10],[10,190,190,0],[0,0,0,0]]){
    test(jours+" jour(s), encaissement "+encaisse,()=>{
      const ht=arrondi(consomme/1.10),tva=arrondi(consomme-ht);
      const blocs=fn()({joursConsommes:jours,tarif:{quantite:jours<=2?jours:1,prix_unitaire_ttc:jours<=2?90:190,reference:jours<=2?"1J":"1M"},
        annulation:{ttc:-390,ht:-354.55,tva:-35.45},consommation:{ttc:consomme,ht,tva},
        net:{ttc:consomme-390,ht:arrondi(ht-354.55),tva:arrondi(tva-35.45)},
        remboursement:{encaisse_commande_ttc:-encaisse,facture_retractation_ttc:consomme,net_ttc:net}});
      exige(blocs.length===4,"Ordre des blocs incomplet");
      exige(blocs.slice(0,3).every(b=>b.lignes.map(x=>x[0]).join(",")==="Montant TTC,Montant HT,TVA"),"Ventilation absente");
      exige(Number(blocs[0].lignes[0][1])===-390&&Number(blocs[1].lignes[0][1])===consomme&&Number(blocs[2].lignes[0][1])===consomme-390,"Avoir comptable incorrect");
      exige(Number(blocs[3].lignes[0][1])===-encaisse&&Number(blocs[3].lignes[1][1])===consomme&&Number(blocs[3].lignes[2][1])===net,"Remboursement incorrect");
      exige(net===0?blocs[3].mention==="Aucun remboursement dû.":blocs[3].mention.includes("14 jours calendaires"),"Mention de remboursement incorrecte");
    });
  }
  test("Net positif bloqué",()=>{
    let bloque=false;try{fn()({joursConsommes:0,remboursement:{net_ttc:1}});}catch(e){bloque=/positif/.test(e.message);}
    exige(bloque,"Remboursement positif accepté");
  });
  test("Projet non émis identifié",()=>exige(source.includes("PROJET D’AVOIR — NON ÉMIS"),"Projet non identifié"));
  return resultats;
}

async function verifierJournalDocuments(source) {
  const tests=[];const test=async(nom,fn)=>{try{await fn();tests.push({nom:"Archives : "+nom,ok:true});}catch(e){tests.push({nom:"Archives : "+nom,ok:false,erreur:String(e.message||e)});}};
  const exige=(v,m)=>{if(!v)throw Error(m);};
  const extrait=(a,b)=>{const x=source.indexOf(a),y=source.indexOf(b,x+a.length);exige(x>=0&&y>x,"Fonction d’archive absente : "+a);return source.slice(x,y);};
  const code=extrait("  async function initialiserListe(","  function trouverFacture(")+extrait("  function documentDeTest(","  async function chargerReferenceArchive(")+extrait("  function formaterMontantDocument(","  let archiveFinanciereEnCours")+extrait("  function nombreOuNull(","  function urlPublic(");
  function noeud(){const nodes=new Map();return {hidden:true,children:[],events:{},setAttribute(k,v){this[k]=v;},addEventListener(k,fn){this.events[k]=fn;},replaceChildren(...n){this.children=n;},querySelector(k){if(!nodes.has(k))nodes.set(k,noeud());return nodes.get(k);}};}
  function front(){
    const liste=noeud(),message=noeud(),zone=noeud(),requetes=[],consultations=[];
    zone.querySelector=()=>({setAttribute(){},querySelector:k=>k.includes("message")?message:liste});
    const modeles={};for(const type of ["avoir","facture"])modeles[type]={cloneNode:noeud};
    const env={ENDPOINT_FACTUPAIEMENT:"https://test.invalid",AbortSignal:{timeout:()=>undefined},fetch:async(url,opt)=>{requetes.push({url,opt});return {ok:true,headers:{get:()=>"text/html"},text:async()=>"<html>Archive test</html>"};},chargerFragmentObjet:async()=>({}),urlMembre:x=>x,formaterDate:x=>x,chargerReferenceArchive:async()=>"",chargerResumeFacture:async()=>null,ouvrirArchiveFinanciere:async(type,id)=>consultations.push({type,id}),gererErreurDocument:()=>{},console:{warn(){}}};
    const fn=new Function(...Object.keys(env),code+"\nreturn {initialiserListe,construireLignesDocuments,initialiserLienDocumentArchive,chargerHtmlArchive,remplirCardFinanciere};")(...Object.values(env));
    return {...fn,liste,message,zone,modeles,requetes,consultations};
  }
  const facture={typeDocument:"facture",orderid:"CMD-TEST",numeroDocument:"F-TEST",dateDocument:"2026-11-10",etat:"emise",montantTtc:390,documentDisponible:true};
  const avoir={typeDocument:"avoir",orderid:"CMD-TEST",idavoir:"AV-TEST",numeroDocument:"A-TEST",dateDocument:"2026-11-20",etat:"emise",montantTtc:-210,documentDisponible:true};
  await test("Tri commun et montant signé",async()=>{const f=front(),l=f.construireLignesDocuments({documents:[facture,avoir]});exige(l.length===2&&l[1].montant===-210,"Montant signé incorrect");const vue=await f.initialiserListe(f.zone,"Test",f.modeles);vue.afficher(l,"Vide");const refs=f.liste.children.map(n=>n.querySelector("[data-lcdp-financier-card-reference]").textContent);exige(refs.join("|")==="A-TEST|F-TEST","Tri de la liste incorrect");exige(f.liste.children[0].querySelector("[data-lcdp-financier-card-montant]").textContent.includes("-"),"Avoir sans signe négatif");});
  await test("Liens vers les HTML archivés",async()=>{const f=front(),l=noeud(),m=noeud();f.initialiserLienDocumentArchive(l,avoir);f.initialiserLienDocumentArchive(m,facture);exige(!l.hidden&&!m.hidden&&l.href.endsWith("/avoir-abonnement.html?idavoir=AV-TEST")&&m.href.endsWith("/facture-abonnement.html?orderid=CMD-TEST"),"Routes de consultation incorrectes");await f.chargerHtmlArchive(avoir);await f.chargerHtmlArchive(facture);exige(f.requetes.length===2&&f.requetes[0].url.endsWith("/avoir-document?idavoir=AV-TEST")&&f.requetes[1].url.endsWith("/facture-document?orderid=CMD-TEST")&&f.requetes.every(r=>r.opt.credentials==="include"&&r.opt.headers.Accept==="text/html"),"Archives non authentifiées ou route HTML incorrecte");});
  await test("Documents test identifiés",async()=>{const f=front(),d={...avoir,etat:"test",numeroDocument:null},l=f.construireLignesDocuments({documents:[d]});const card=f.remplirCardFinanciere(l[0],f.modeles);exige(card.querySelector("[data-lcdp-financier-card-reference]").textContent==="Document test — non émis","Test présenté comme émis");exige(card.querySelector("[data-lcdp-financier-card-voir]").hidden&&await f.chargerHtmlArchive(d)===""&&!f.requetes.length,"Test ouvert comme archive officielle");});
  await test("Document non archivé non ouvrable",async()=>{const f=front(),l=noeud(),d={...avoir,documentDisponible:false};f.initialiserLienDocumentArchive(l,d);exige(l.hidden&&!l.href&&await f.chargerHtmlArchive(d)===""&&!f.requetes.length,"Document non archivé ouvrable");});
  return tests;
}
function verifierJournalComptableAdmin(source) {
  const tests=[];const test=(nom,fn)=>{try{fn();tests.push({nom:"Journal comptable : "+nom,ok:true});}catch(e){tests.push({nom:"Journal comptable : "+nom,ok:false,erreur:String(e.message||e)});}};
  const exige=(v,m)=>{if(!v)throw Error(m);};
  const a=source.indexOf("  const colonnesDeclaratif ="),b=source.indexOf("  async function chargerDeclaratif(",a);
  const fn=()=>{exige(a>=0&&b>a,"Tableau comptable introuvable");return new Function(source.slice(a,b)+"\nreturn lignesDeclaratif;")();};
  const l={mois:"2026-11-01",taux:10,ca_facture_ht:163.64,ca_annule_ht:354.55,tva_facturee:16.36,tva_deduite_avoir:35.45,ca_net_ht:-190.91,tva_nette:-19.09,total_net_ttc:-210};
  test("CA et TVA séparés, signes préservés",()=>{const x=fn()([l])[0];exige(x.join("|")==="2026-11|10|163.64|354.55|16.36|35.45|-190.91|-19.09|-210","Montants incorrects");});
  test("Absence de documents émis",()=>exige(fn()([]).length===0,"Écriture inventée"));
  test("Montant manquant refusé",()=>{let bloque=false;try{fn()([{...l,tva_facturee:null}]);}catch(e){bloque=true;}exige(bloque,"Montant non vérifié");});
  return tests;
}

async function verifierRemboursementsAdmin(lire) {
  const resultats=[],test=async(nom,fn)=>{try{await fn();resultats.push({nom:"ADMIN 15 : "+nom,ok:true});}catch(e){resultats.push({nom:"ADMIN 15 : "+nom,ok:false,erreur:String(e.message||e)});}};
  const exige=(v,m)=>{if(!v)throw Error(m);};
  const js=lire("ESPACE-ADMIN/C_MEMBRES/Remboursements.js");
  const partie=(source,a,b)=>{const x=source.indexOf(a),y=b?source.indexOf(b,x+a.length):source.length;exige(x>=0&&y>x,"Fonction absente : "+a);return source.slice(x,y);};
  const row={idavoir:"00000000-0000-4000-8000-000000000002",statutremboursement:"a_payer",environnement:"direct",mode_initial:"stripe",montant_ttc:20,manuel_autorise:true,stripe_autorise:true};
  function front(options={}) {
    const journal={posts:[],confirmations:[],statuts:[],verrous:[],recharges:0};
    const zones=new Map();
    const noeud=tag=>({tag,children:[],dataset:{},listeners:{},disabled:false,append(...n){this.children.push(...n);},appendChild(n){this.children.push(n);},replaceChildren(...n){this.children=n;},setAttribute(){},addEventListener(k,f){this.listeners[k]=f;}});
    const $=id=>{if(!zones.has(id))zones.set(id,noeud("div"));return zones.get(id);};
    const env={
      document:{createElement:noeud},$,euro:new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR"}),
      date:v=>String(v||"—"),statutFinalEchec:s=>s==="failed"||s==="canceled",
      libellesStripe:{pending:"En cours",failed:"Échec définitif",canceled:"Annulé"},
      cellule:(tag,v)=>Object.assign(noeud(tag),{textContent:String(v??"—")}),
      etat:(id,v,erreur)=>journal.statuts.push({id,v,erreur}),
      api:async(query,opts,route)=>{journal.posts.push({query,route,method:opts.method,body:JSON.parse(opts.body)});if(options.echec)throw Error("Refus simulé");},
      verrouiller:actif=>journal.verrous.push(actif),
      charger:async()=>{journal.recharges++;},
      window:{LCDP_DIALOGUES_ADMIN:{confirmer:async msg=>{journal.confirmations.push(msg);return options.confirmer ? await options.confirmer() : options.confirme!==false;}}},
      capacites:{manuel:true,stripe:true,suiviStripe:true,environnementStripe:"direct",...options.capacites},
      occupe:!!options.occupe,suivi:options.suivi||[]
    };
    const source=partie(js,"  function valide(","  function verrouiller(")+partie(js,"  async function confirmer(","  function activer(");
    const f=new Function(...Object.keys(env),source+"\nreturn {valide,selectionManuelle,boutonStripe,rendreFaire,rendreSuivi,confirmer};")(...Object.values(env));
    return {...f,journal,$};
  }
  await test("Remboursement manuel : montant exact affiché, confirmation et accord",async()=>{
    const f=front();await f.confirmer(row,"manuel");
    const p=f.journal.posts[0];
    exige(f.journal.confirmations[0]?.includes("20,00")&&f.journal.confirmations[0]?.includes("changement de moyen"),"Montant ou accord non présenté");
    exige(f.journal.posts.length===1&&p.route==="/v2"&&p.method==="POST"&&p.body.idavoir===row.idavoir&&p.body.action==="confirmer_manuel"&&p.body.confirmation===true&&p.body.accord_confirme===true&&!Object.hasOwn(p.body,"montant"),"Commande manuelle incorrecte : le montant doit rester côté serveur");
    exige(f.journal.recharges===1,"Liste non actualisée");
  });
  await test("Confirmation asynchrone : aucune commande avant validation explicite",async()=>{
    let repondre;
    const attente=new Promise(resolve=>{repondre=resolve;});
    const f=front({confirmer:()=>attente});
    const operation=f.confirmer(row,"manuel");
    exige(f.journal.confirmations.length===1&&f.journal.posts.length===0,"Commande avant validation");
    repondre(false);
    await operation;
    exige(f.journal.posts.length===0,"Commande après refus");
  });
  await test("Stripe : déclenchement distinct du virement",async()=>{
    const f=front();await f.confirmer(row,"stripe");const p=f.journal.posts[0];
    exige(f.journal.posts.length===1&&p.body.action==="declencher_stripe"&&p.body.accord_confirme===false&&p.body.confirmation===true&&p.body.idavoir===row.idavoir,"Déclenchement Stripe incorrect");
  });
  for(const [nom,r,mode,options] of [
    ["Test interdit en manuel",{...row,environnement:"test"},"manuel",{}],
    ["Stripe test interdit en production",{...row,environnement:"test"},"stripe",{}],
    ["Stripe réel interdit en environnement test",row,"stripe",{capacites:{environnementStripe:"test"}}],
    ["Montant absent",{...row,montant_ttc:null},"manuel",{}],
    ["Montant nul",{...row,montant_ttc:0},"stripe",{}],
    ["Montant négatif",{...row,montant_ttc:-20},"manuel",{}],
    ["Identifiant absent",{...row,idavoir:null},"stripe",{}],
    ["Manuel non autorisé",{...row,manuel_autorise:false},"manuel",{}],
    ["Stripe non autorisé",{...row,stripe_autorise:false},"stripe",{}],
    ["Worker manuel non raccordé",row,"manuel",{capacites:{manuel:false}}],
    ["Worker Stripe non raccordé",row,"stripe",{capacites:{stripe:false}}],
    ["Annulation de la confirmation",row,"manuel",{confirme:false}],
    ["Opération déjà en cours",row,"stripe",{occupe:true}]
  ])await test(nom,async()=>{const f=front(options);const select={value:"oui"};await f.confirmer(r,mode,select);exige(f.journal.posts.length===0&&select.value==="non","Opération indûment envoyée");});
  await test("Stripe TEST explicite et limité",async()=>{
    const f=front({capacites:{environnementStripe:"test"}});await f.confirmer({...row,environnement:"test"},"stripe");
    exige(f.journal.posts.length===1&&f.journal.confirmations[0]?.includes("TEST, aucun mouvement réel"),"Mode TEST non identifié");
  });
  await test("Refus du Worker : pas de faux succès",async()=>{
    const f=front({echec:true});const select={value:"oui"};await f.confirmer(row,"manuel",select);
    exige(f.journal.posts.length===1&&f.journal.recharges===0&&select.value==="non"&&f.journal.statuts.some(s=>s.erreur&&s.v.includes("Refus simulé"))&&f.journal.verrous.at(-1)===false,"Erreur non traitée");
  });
  await test("Suivi Stripe : manuel uniquement après échec définitif",()=>{
    const f=front();for(const statut of ["pending","requires_action","inconnu"])exige(f.selectionManuelle({...row,statut_stripe:statut},true).textContent==="Bloqué","Virement autorisé pendant un remboursement Stripe");
    for(const statut of ["failed","canceled"])exige(f.selectionManuelle({...row,statut_stripe:statut},true).tag==="select","Virement de secours indisponible");
  });
  await test("Liste vide : aucune ligne de remboursement",()=>{
    const f=front();f.rendreFaire([]);exige(f.$("lignes-faire").children.length===0&&f.journal.statuts.at(-1)?.v==="Aucun remboursement à effectuer.","État vide incorrect");
  });
  await test("Suivi Stripe : exclure les remboursements payés",()=>{
    const f=front({suivi:[{...row,statut_stripe:"succeeded"},{...row,statutremboursement:"paye",statut_stripe:"pending"},{...row,statut_stripe:"pending"}]});
    f.$("filtre-stripe").value="tous";f.rendreSuivi();exige(f.$("lignes-stripe").children.length===1,"Dossier remboursé encore présent");
  });
  await test("Interface actuelle : onglets et garde root",()=>{
    const html=lire("ESPACE-ADMIN/C_MEMBRES/Remboursements.html");
    exige(html.includes('id="remb-tab-faire"')&&html.includes('id="remb-tab-stripe"')&&html.includes('id="remb-lignes-faire"')&&html.includes('id="remb-lignes-stripe"')&&js.includes('window.LCDP_ADMIN_AUTORISATION?.admin?.type!=="root"'),"Onglets ou restriction root absents");
  });
  // Les workers sont conservés hors GitHub et testés séparément avant livraison.
  const ventes=lire("ESPACE-ADMIN/C_MEMBRES/VentesAbo.js");
  await test("Cumul annuel comptable",()=>{const fn=new Function(partie(ventes,"  const colonnesDeclaratif =","  async function chargerDeclaratif(")+"return lignesDeclaratifAnnuel;")();const l={annee:2026,taux:10,ca_facture_ht:100,ca_annule_ht:80,tva_facturee:10,tva_deduite_avoir:8,ca_net_ht:20,tva_nette:2,total_net_ttc:22};exige(fn([l])[0].join("|")==="2026|10|100|80|10|8|20|2|22","Cumul non réconcilié");});
  return resultats;
}
function verifierControleDuo(source){
  const tests=[],test=(nom,fn)=>{try{fn();tests.push({nom:"Contrôle DUO : "+nom,ok:true});}catch(e){tests.push({nom:"Contrôle DUO : "+nom,ok:false,erreur:String(e.message||e)});}};
  const exige=(v,m)=>{if(!v)throw Error(m);};
  const a=source.indexOf("  const normaliser ="),b=source.indexOf("  const aborter =",a),c=source.indexOf("  function refusDuoActif("),d=source.indexOf("  const dateDebut =",c);
  exige(a>=0&&b>a&&c>=0&&d>c,"Contrôle DUO commun absent");
  const fn=new Function(source.slice(a,b)+source.slice(c,d)+"\nreturn refusDuoActif;")();
  const data={habilitation:{eligible:true},demandes:[],moisAutorises:["2026-11","2026-12","2027-01"]},etat={abonne:false};
  test("Habilitation et horizon valides",()=>exige(fn(data,etat)===null,"Droit valide refusé"));
  test("Habilitation refusée",()=>exige(fn({...data,habilitation:{eligible:false}},etat)?.code==="DUO_HABILITATION","Habilitation non vérifiée"));
  test("Majorité requise",()=>exige(fn({...data,habilitation:{eligible:false,reason:"majority_required"}},etat)?.code==="DUO_MAJORITE","Majorité non vérifiée"));
  test("Abonnement en cours",()=>exige(fn(data,{abonne:true})?.code==="DUO_ABONNEMENT","Abonnement en cours autorisé"));
  test("Quota atteint",()=>exige(fn({...data,quota:{encours:2}},etat)?.code==="DUO_QUOTA","Quota ignoré"));
  test("Ancien worker sans horizon",()=>{let refuse=false;try{fn({...data,moisAutorises:undefined},etat);}catch{refuse=true;}exige(refuse,"Horizon absent accepté");});
  test("Horizon dupliqué",()=>{let refuse=false;try{fn({...data,moisAutorises:["2026-11","2026-11","2027-01"]},etat);}catch{refuse=true;}exige(refuse,"Mois dupliqué accepté");});
  test("Habilitation inconnue",()=>{let refuse=false;try{fn({...data,habilitation:{}},etat);}catch{refuse=true;}exige(refuse,"Habilitation inconnue acceptée");});
  return tests;
}

const regressions = depot === "LCDP_membre"
  ? [...await verifierRegressionsMembre(nom => readFileSync(join(racine,"ESPACE-MEMBRE",nom),"utf8")), ...await verifierAbonnementCompte(readFileSync(join(racine,"ESPACE-MEMBRE","mes-informations.js"),"utf8")), ...await verifierRetractationPaiement(nom => readFileSync(join(racine,"ESPACE-MEMBRE",nom),"utf8")), ...verifierAvoirComptable(nom => readFileSync(join(racine,"ESPACE-MEMBRE",nom),"utf8")), ...await verifierJournalDocuments(readFileSync(join(racine,"ESPACE-MEMBRE","mes-factures-membre.js"),"utf8"))]
  : depot === "LCDP_admin" ? [...verifierJournalComptableAdmin(readFileSync(join(racine,"ESPACE-ADMIN","C_MEMBRES","VentesAbo.js"),"utf8")), ...await verifierRemboursementsAdmin(nom => readFileSync(join(racine,nom),"utf8"))] : depot === "LCDP_public" ? verifierControleDuo(readFileSync(join(racine,"OBJET/JSBASE/04-controle-ouverture.js"),"utf8")) : [];
compteurs.regressionsMetier = regressions.length;
for (const test of regressions) {
  console.log((test.ok ? "OK " : "ECHEC ") + test.nom + (test.ok ? "" : " : " + test.erreur));
  controle(test.ok, "Régression métier : " + test.nom + " — " + (test.erreur || ""));
}
const date = new Date().toISOString();
const resultat = {
  depot, date, statut: erreurs.length ? "echec" : "reussi",
  compteurs, regressions, anomalies: erreurs
};
console.log(JSON.stringify(resultat, null, 2));
const resume = [
  "### " + depot + " — " + (erreurs.length ? "Échec" : "Succès"),
  "Audit statique et scénarios métier simulés dans les espaces concernés. Aucun appel aux services de production ; pas de validation Cloudflare, Supabase, Stripe ou Resend.",
  "",
  "| Contrôle | Nombre |", "| --- | ---: |",
  "| Fichiers JS analysés | " + compteurs.javascript + " |",
  "| Pages HTML inspectées | " + compteurs.html + " |",
  "| Références de scripts vérifiées | " + compteurs.liensScripts + " |",
  "| Éléments structurels vérifiés | " + compteurs.structure + " |",
  "| Scénarios métier simulés | " + regressions.filter(t=>t.ok).length + " / " + regressions.length + " |",
  "| Anomalies | " + erreurs.length + " |",
  ...regressions.map(t => "- " + (t.ok ? "OK : " : "Échec : ") + t.nom),
  "",
  ...erreurs.slice(0, 30).map(e => "- " + e),
  ""
].join("\n");
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, resume + "\n");
}
if (erreurs.length) process.exitCode = 1;
