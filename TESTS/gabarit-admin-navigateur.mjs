import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFileSync,readdirSync,statSync,existsSync} from "node:fs";
import {resolve,join,extname,basename} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const root=resolve(fileURLToPath(new URL("..",import.meta.url)));
const espace=join(root,"ESPACE-ADMIN");
const publicRoot=join(root,"public-verification");
const fragment="/ESPACE-ADMIN/A_STRUCTURE/";
const types={".js":"text/javascript",".html":"text/html",".css":"text/css",".svg":"image/svg+xml",".webp":"image/webp",".png":"image/png",".jpg":"image/jpeg",".woff2":"font/woff2"};
const pages=["accueil-admin.html"];
for(const dossier of ["B_ADMIN","B_PARCS","C_MEMBRES","D_COACHS"]){
  for(const name of readdirSync(join(espace,dossier))){
    if(!name.endsWith(".html"))continue;
    const rel=dossier+"/"+name,source=readFileSync(join(espace,rel),"utf8");
    if(/<main\b[^>]*\bid=["']lcdp-main-admin["']/i.test(source))pages.push(rel);
  }
}
function titreFixture(page){return "Titre catalogue "+page.replace(/\.html$/i,"").split("/").at(-1);}
const datePlanningTest=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
const moisPlanningTest=datePlanningTest.slice(0,7);
const server=createServer((req,res)=>{
  const u=new URL(req.url,"http://127.0.0.1");
  const referer=new URL(req.headers.referer||"http://127.0.0.1/");
  const send=(status,body,type="text/plain")=>{res.writeHead(status,{"Content-Type":type+"; charset=utf-8","Cache-Control":"no-store"});res.end(body);};
  if(u.pathname==="/test-auth/authorize"){
    if(referer.searchParams.has("refus"))return send(403,JSON.stringify({success:false}),"application/json");
    return send(200,JSON.stringify({success:true,sessionId:"test",admin:{type:"root"},route:{},permission:{}}),"application/json");
  }
  if(u.pathname==="/test-data/menu"){
    if(referer.searchParams.has("catalogue-indisponible"))return send(503,JSON.stringify({success:false}),"application/json");
    const rel=referer.pathname.replace(/^\/ESPACE-ADMIN\//,"");
    const slots=Array.from({length:192},()=>({disponible:false}));
    slots[0]={disponible:true,href:referer.pathname,label:[titreFixture(rel)]};
    return send(200,JSON.stringify({success:true,slots}),"application/json");
  }
  const idFicheTest="11111111-2222-4333-8444-555555555555";
  if(u.pathname==="/test-data/read" && u.searchParams.get("resource")==="parcs-fiches"){
    const columns=[{key:"dptmt",label:"Département"},{key:"nom",label:"Nom du parc"},{key:"localite",label:"Localité"},{key:"statut",label:"Statut"},{key:"fiche",label:"Fiche"}];
    // Contrat de la vue réelle : UUID dans fiche, pas de colonne idparc dans la réponse.
    return send(200,JSON.stringify({success:true,columns,rows:[{dptmt:"49",nom:"BOUMOIS TEST",localite:"Angers",statut:"2-aqualifier",fiche:idFicheTest}],total:1}),"application/json");
  }
  if(u.pathname==="/test-public/fiche-parc" || u.pathname==="/test-parc/photoeditorial-public")return send(404,JSON.stringify({success:false,message:"Parc introuvable."}),"application/json");
  if(u.pathname==="/test-parc/edition-parc"){
    if(u.searchParams.get("idparc")!==idFicheTest)return send(400,JSON.stringify({success:false,message:"Identifiant invalide"}),"application/json");
    return send(200,JSON.stringify({success:true,parc:{idparc:idFicheTest,nom:"BOUMOIS TEST",dptmt:"49",statut:"2-aqualifier",prez:"Présentation de test du parc.",exterieur:"Description de test des extérieurs.",accesfiche:{entree:"Entrée de test."},photoseditorial:{}}}),"application/json");
  }
  if(u.pathname==="/test-data/read" && u.searchParams.get("resource")==="parcs-planning-lecture"){
    const columns=[{key:"dptmt",label:"Dptmt"},{key:"nom",label:"Parc"}];
    return send(200,JSON.stringify({success:true,columns,rows:[{idparc:"parc-test",dptmt:"49",nom:"PARC TEST CALENDRIER"}],total:1}),"application/json");
  }
  if(u.pathname==="/test-data/droits-planning")return send(200,JSON.stringify({success:true,droitsPlanning:{moisMinimum:moisPlanningTest,moisMaximum:moisPlanningTest}}),"application/json");
  if(u.pathname==="/test-data/planning-parc-mois")return send(200,JSON.stringify({success:true,planning:[{date:datePlanningTest,ouvert:true,plages:{plage1:{ouverte:true,categories:["DUO","COACH"],jauge:60}}}]}),"application/json");
  if(u.pathname==="/test-data/planning-parc-jour")return send(200,JSON.stringify({success:true,jour:{date:datePlanningTest,ouvert:true,segments:[{debut:"08:00",fin:"10:00",categories:["DUO","COACH"],jauge:60}]}}),"application/json");
  if(u.pathname==="/test-data/parcs/signatures/suivi"){
    const composants=["cg","cp","annexes"].map(k=>({code:"convention-parc-"+k,statut:"en_cours",proposition:k==="cg"?{id:"revision-test",revision:1,invitation:{statut:"a_envoyer"},articles_acceptes:0,articles_total:1,articles_restants:[]}:null}));
    const row={idparc:"parc-test",parc:"BOUMOIS TEST",dptmt:"49",statut:"prepa",statut_convention:"en_cours",signataire:{nature:"physique",nom:"Test",prenom:"Test"},responsables:[],composants};
    return send(200,JSON.stringify({success:true,total:1,rows:[row]}),"application/json");
  }
  if(pages.some(p=>u.pathname==="/ESPACE-ADMIN/"+p))return send(200,"<!doctype html><html><head></head><body></body></html>","text/html");
  let file=resolve(root,"."+u.pathname);
  if(u.pathname.startsWith("/CSSBASE/")||u.pathname.startsWith("/HTMLBASE/")||u.pathname.startsWith("/IMAG/")||u.pathname.startsWith("/JSBASE/"))file=resolve(publicRoot,"OBJET","."+u.pathname);
  else if(u.pathname.startsWith("/OBJET/")||u.pathname.startsWith("/ESPACE-PUBLIC/"))file=resolve(publicRoot,"."+u.pathname);
  if(!file.startsWith(root+"/")||!existsSync(file)||!statSync(file).isFile())return send(404,"Non trouvé");
  return send(200,readFileSync(file),types[extname(file)]||"application/octet-stream");
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1440,height:900}});
await context.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
const page=await context.newPage();
async function preparer(rel,query=""){
  await page.setViewportSize({width:1440,height:900});
  await page.goto(origin+"/ESPACE-ADMIN/"+rel+query);
  const html=readFileSync(join(espace,rel),"utf8");
  await page.evaluate(({html,origin})=>{
    const doc=new DOMParser().parseFromString(html,"text/html");
    const css=[];
    for(const script of doc.querySelectorAll("script")){
      const type=script.getAttribute("type")||"";
      if(!script.src && (!type||type==="text/javascript"||type==="application/javascript"))new Function(script.textContent);
      for(const match of script.textContent.matchAll(/["'](\/(?:OBJET\/)?CSSBASE\/[^"'<>\s]+\.css|\/ESPACE-ADMIN\/[^"'<>\s]+\.css)["']/g)){
        if(!css.includes(match[1]))css.push(match[1]);
      }
      script.remove();
    }
    for(const attr of doc.documentElement.attributes)document.documentElement.setAttribute(attr.name,attr.value);
    for(const link of doc.querySelectorAll('link[rel="stylesheet"]')){
      const h=link.getAttribute("href")||"";
      if(/^https?:\/\//i.test(h))link.remove();
    }
    document.head.replaceChildren(...Array.from(doc.head.childNodes,n=>document.importNode(n,true)));
    document.body.replaceWith(document.importNode(doc.body,true));
    for(const path of css){
      const link=document.createElement("link");link.rel="stylesheet";link.href=origin+path;document.head.append(link);
    }
    window.SITE_CONFIG={
      adminUrl:p=>origin+"/"+String(p).replace(/^\/+/,""),
      publicUrl:p=>origin+"/"+String(p).replace(/^\/+/,""),
      objetUrl:p=>origin+"/OBJET/"+String(p).replace(/^\/+/,""),
      workerLogSessAdminUrl:origin+"/test-auth",
      workerAdminDataUrl:origin+"/test-data"
    };
    window.__titreHistorique=document.querySelector("#lcdp-main-admin h1");
  },{html,origin});
  await page.addScriptTag({url:origin+fragment+"menu-gauche-admin.js"});
  await page.addScriptTag({url:origin+fragment+"guard-admin.js"});
}
let verifies=0;
try{
  for(const rel of pages){
    await preparer(rel);
    const resultat=await page.evaluate(async()=>{
      const main=document.getElementById("lcdp-main-admin");
      const section=main.firstElementChild;
      if(!main.hidden)throw Error("Le contenu est exposé avant autorisation");
      const autorise=await window.LCDP_GUARD_ADMIN.verifierAccesPageAdmin();
      if(!autorise)throw Error("Le garde refuse le montage du gabarit en session simulée");
      const g=window.LCDP_GABARIT_ADMIN;
      const normaliserCheminPage=window.LCDP_GUARD_ADMIN.normaliserCheminPage;
      const montage=g.monterGabaritPageAdmin({normaliserCheminPage});
      await montage.actualisation;
      const titre=montage.titre;
      const b=await g.initialiserBandeauAdmin(),fragment=b.firstElementChild;
      if((await g.initialiserBandeauAdmin()).firstElementChild!==fragment)throw Error("Bandeau reconstruit");
      const menu=document.getElementById("lcdp-menu-gauche-admin-slot");
      if(menu){
        const m=window.LCDP_MENU_GAUCHE_ADMIN;
        if(location.pathname.endsWith("/accueil-admin.html")){
          const a=await m.preparer({slotId:menu.id}),b=await m.preparer({slotId:menu.id});
          if(a.liste!==b.liste||m.getCategories().length!==4)throw Error("Socle du damier non partagé");
        }else{
          const lien=menu.querySelector("a");
          await m.initialiser({slotId:menu.id,categorieActive:g.categoriePageAdmin(normaliserCheminPage(location.pathname))});
          if(menu.querySelectorAll("a").length!==4||menu.querySelector("a")!==lien)throw Error("Menu reconstruit ou incomplet");
        }
      }
      if(window.__titreHistorique&&titre!==window.__titreHistorique)throw Error("Titre historique dupliqué");
      if(main.firstElementChild.tagName!=="HEADER"||titre.parentElement!==main.firstElementChild||main.querySelectorAll("h1").length!==1)throw Error("Titre principal non unique");
      if(!main.contains(section))throw Error("Contenu métier perdu");
      if(main.getAttribute("aria-labelledby")!==titre.id)throw Error("Titre accessible non raccordé");
      // Simule uniquement la restitution du contenu autorisé, sans lancer les appels métier.
      for(let node=main;node;node=node.parentElement){node.hidden=false;node.classList.remove("lcdp-hidden");}
      return {titre:titre.textContent,bandeaux:b.querySelectorAll("[data-lcdp-box-bandeau-nav]").length};
    });
    assert.equal(resultat.bandeaux,1,rel);
    if(rel==="accueil-admin.html")assert.ok(resultat.titre.trim(),rel);
    else assert.equal(resultat.titre,titreFixture(rel),rel);
    const titre=page.locator("[data-lcdp-titre-page-admin]");
    await titre.waitFor({state:"visible",timeout:5000});
    await page.setViewportSize({width:390,height:844});
    await titre.waitFor({state:"visible",timeout:5000});
    verifies++;
  }
  // Lecture diagnostique non bloquante de l'asset public : aucun accès authentifié.
  try{
    const live=await fetch("https://admin.lacleduparc.fr/ESPACE-ADMIN/B_PARCS/SignatureParcSuivi.js",{headers:{"Cache-Control":"no-cache"},signal:AbortSignal.timeout(10000)});
    const source=await live.text();
    console.log("Signature déployée : HTTP "+live.status+" ; contenu identique au dépôt : "+(source===readFileSync(join(espace,"B_PARCS/SignatureParcSuivi.js"),"utf8"))+" ; alerte présente : "+source.includes("actionConventionRequise")+" ; ancien libellé présent : "+source.includes("Envoyer l’invitation"));
  }catch(e){console.log("Lecture de l’asset public indisponible : "+e.message);}
  // Vérification métier : la proposition publiée non expédiée signale une action au niveau Convention uniquement.
  await preparer("B_PARCS/SignatureParc.html");
  await page.evaluate(({origin})=>{
    window.LCDP_urlAdmin=p=>new URL(String(p),origin+"/").href;
    window.LCDP_urlPublic=window.LCDP_urlAdmin;
    window.LCDP_urlObjet=p=>origin+"/OBJET/"+String(p).split("/").filter(Boolean).join("/");
  },{origin});
  await page.addScriptTag({url:origin+fragment+"table-lecture-admin.js"});
  await page.addScriptTag({url:origin+"/ESPACE-ADMIN/B_PARCS/SignatureParcSuivi.js"});
  const alerte=page.getByRole("button",{name:"Action requise — convention de BOUMOIS TEST",exact:true});
  await alerte.waitFor({state:"visible",timeout:10000});
  assert.equal(await alerte.textContent(),"⚠ Action requise");
  const cellule=alerte.locator("..");
  assert.equal(await cellule.locator("a").count(),0);
  const ligne=cellule.locator("..");
  assert.equal(await ligne.getByRole("link",{name:/Éditer les .* de BOUMOIS TEST — En cours/}).count(),3);
  assert.ok(await alerte.evaluate(n=>getComputedStyle(n).backgroundColor!=="rgba(0, 0, 0, 0)"));
  await alerte.click();
  const relance=page.getByRole("button",{name:/Relancer l’envoi de la révision publiée/});
  await relance.waitFor({state:"visible",timeout:10000});
  assert.equal(await relance.textContent(),"Relancer l’envoi");
  console.log("Signature : alerte Convention visible, CG/CP/Annexes inchangées, accès à la relance vérifié.");
  // Vérifier également les ressources servies, distinctes du navigateur sur fichiers du dépôt.
  for (const [nom,url,local,marqueur] of [
    ["HTML ADMIN","https://admin.lacleduparc.fr/ESPACE-ADMIN/B_PARCS/PlanningParc.html",join(espace,"B_PARCS/PlanningParc.html"),"lcdp-card-jour.css"],
    ["JS ADMIN","https://admin.lacleduparc.fr/ESPACE-ADMIN/B_PARCS/PlanningParc.js",join(espace,"B_PARCS/PlanningParc.js"),"LCDP_PlanningPresentation"],
    ["JS commun","https://lacleduparc.fr/OBJET/JSBASE/04-planning-presentation.js",join(publicRoot,"OBJET/JSBASE/04-planning-presentation.js"),"function preparerCalendrierMois"]
  ]) {
    try {
      const rep=await fetch(url,{headers:{"Cache-Control":"no-cache"},signal:AbortSignal.timeout(10000)});
      const source=await rep.text();
      const destination=new URL(rep.url);
      const accesProtege=destination.origin!==new URL(url).origin;
      console.log("Planning production",JSON.stringify({nom,status:rep.status,destination:destination.origin+destination.pathname,accesProtege,identique:accesProtege?null:source===readFileSync(local,"utf8"),marqueur:accesProtege?null:source.includes(marqueur),ancienConstructeur:accesProtege?null:source.includes("LCDP_FicheParc"),cache:rep.headers.get("cf-cache-status"),age:rep.headers.get("age"),etag:rep.headers.get("etag"),lastModified:rep.headers.get("last-modified")}));
    } catch(e) {console.log("Planning production",nom,String(e));}
  }
  // Régression Fiche Parc : véritable bouton du tableau, réponse identique à la projection API.
  await preparer("B_PARCS/FicheParc.html");
  await page.evaluate(({origin})=>{
    window.LCDP_urlAdmin=p=>new URL(String(p),origin+"/").href;
    window.LCDP_urlPublic=window.LCDP_urlAdmin;
    window.LCDP_urlObjet=p=>origin+"/OBJET/"+String(p).split("/").filter(Boolean).join("/");
    window.SITE_CONFIG.workerParcAdminUrl=origin+"/test-parc";
    window.SITE_CONFIG.workerFicheParcUrl=origin+"/test-public";
    window.SITE_CONFIG.membreUrl=window.LCDP_urlAdmin;
  },{origin});
  const appelsPublicsFiche=[];
  const releverPublicFiche=req=>{if(/\/test-public\/fiche-parc|\/test-parc\/photoeditorial-public|\/ESPACE-PUBLIC\/fiche-parc\.html/.test(req.url()))appelsPublicsFiche.push(req.url());};
  page.on("request",releverPublicFiche);
  await page.addScriptTag({url:origin+"/ESPACE-ADMIN/B_PARCS/FicheParc.js"});
  const ouvrirFiche=page.getByRole("button",{name:"Afficher la fiche du parc BOUMOIS TEST",exact:true});
  await ouvrirFiche.waitFor({state:"visible",timeout:10000});
  assert.equal(await ouvrirFiche.locator("img").count(),1);
  assert.match(await ouvrirFiche.locator("img").getAttribute("src"),/picto-presentation\.svg$/);
  const lectureFiche=page.waitForResponse(r=>r.url().includes("/test-parc/edition-parc?")&&r.status()===200,{timeout:10000});
  await ouvrirFiche.click();
  const repFiche=await lectureFiche;
  assert.equal(new URL(repFiche.url()).searchParams.get("idparc"),"11111111-2222-4333-8444-555555555555");
  const ficheCommune=page.locator("#lcdp-ficheparc-contenu [data-lcdp-box-fiche-parc]");
  await ficheCommune.waitFor({state:"visible",timeout:20000});
  assert.match(await ficheCommune.locator("[data-lcdp-fiche-parc-title]").textContent(),/BOUMOIS TEST/i);
  assert.match(await ficheCommune.locator("[data-lcdp-fiche-parc-presentation]").textContent(),/Présentation de test du parc/);
  assert.equal(await page.locator("#lcdp-ficheparc-contenu [data-lcdp-wraper-onglets], #lcdp-ficheparc-contenu [role=tablist], #lcdp-ficheparc-contenu [role=tab]").count(),0);
  assert.equal(await ficheCommune.locator("[data-lcdp-fiche-parc-action-planifier], [data-lcdp-fiche-parc-action-partager]").count(),0);
  assert.equal(await page.locator("#lcdp-ficheparc-liste").isVisible(),false);
  assert.equal(new URL(page.url()).searchParams.get("idparc"),"11111111-2222-4333-8444-555555555555");
  assert.equal(await page.locator("#lcdp-ficheparc-ouvrir, #lcdp-ficheparc-retour").count(),0);
  assert.equal(await page.locator("#lcdp-ficheparc-apercu.lcdp-admin-page-content").count(),0);
  assert.equal(new URL(page.url()).origin,origin);
  assert.equal(await page.locator("#lcdp-ficheparc-apercu [data-lcdp-shift-detail-parc-close]").count(),1);
  await page.locator("#lcdp-ficheparc-apercu [data-lcdp-shift-detail-parc-close]").click();
  await ouvrirFiche.waitFor({state:"visible",timeout:10000});
  assert.equal(await ficheCommune.count(),0);
  assert.deepEqual(appelsPublicsFiche,[], "Un parc de statut 2 ne doit jamais solliciter le service PUBLIC");
  const sourceMiseAJour=readFileSync(join(espace,"B_PARCS/MiseAJourParc.html"),"utf8");
  assert.ok(sourceMiseAJour.includes("LCDP_APERCU_PARC_ADMIN.monter"));
  assert.ok(!sourceMiseAJour.includes('urlPublic("/ESPACE-PUBLIC/fiche-parc.html'));
  await preparer("B_PARCS/FicheParc.html","?idparc=11111111-2222-4333-8444-555555555555");
  await page.evaluate(({origin})=>{
    window.LCDP_urlAdmin=p=>new URL(String(p),origin+"/").href;
    window.LCDP_urlPublic=window.LCDP_urlAdmin;
    window.LCDP_urlObjet=p=>origin+"/OBJET/"+String(p).split("/").filter(Boolean).join("/");
    window.SITE_CONFIG.workerParcAdminUrl=origin+"/test-parc";
    window.SITE_CONFIG.workerFicheParcUrl=origin+"/test-public";
  },{origin});
  await page.addScriptTag({url:origin+"/ESPACE-ADMIN/B_PARCS/FicheParc.js"});
  await ficheCommune.waitFor({state:"visible",timeout:20000});
  assert.match(await ficheCommune.locator("[data-lcdp-fiche-parc-title]").textContent(),/BOUMOIS TEST/i);
  assert.deepEqual(appelsPublicsFiche,[], "Le lien ADMIN direct ne doit pas consulter PUBLIC");
  page.off("request",releverPublicFiche);
  console.log("Fiche Parc : statut 2, clic direct et URL directe sans consultation publique, fermeture native vérifiés.");
  try {
    const rep=await fetch("https://admin.lacleduparc.fr/ESPACE-ADMIN/B_PARCS/FicheParc.js",{headers:{"Cache-Control":"no-cache"},signal:AbortSignal.timeout(10000)});
    const source=await rep.text(),destination=new URL(rep.url);
    console.log("Fiche Parc production",JSON.stringify({status:rep.status,destination:destination.origin+destination.pathname,contentType:rep.headers.get("content-type"),identique:source===readFileSync(join(espace,"B_PARCS/FicheParc.js"),"utf8"),constructeurCommun:source.includes("LCDP_APERCU_PARC_ADMIN.monter"),onglets:source.includes("05-wraper-onglets"),cache:rep.headers.get("cf-cache-status"),age:rep.headers.get("age")}));
  } catch(e) {console.log("Fiche Parc production : "+e.message);}
  // Régression Planning Parc : ouverture réelle via la ligne de tableau, avec données de test.
  await preparer("B_PARCS/PlanningParc.html");
  await page.evaluate(({origin})=>{
    window.LCDP_urlAdmin=p=>new URL(String(p),origin+"/").href;
    window.LCDP_urlPublic=window.LCDP_urlAdmin;
    window.LCDP_urlObjet=p=>origin+"/OBJET/"+String(p).split("/").filter(Boolean).join("/");
  },{origin});
  await page.addScriptTag({url:origin+"/ESPACE-ADMIN/B_PARCS/PlanningParc.js"});
  const parcPlanning=page.getByRole("button",{name:/PARC TEST CALENDRIER/});
  await parcPlanning.waitFor({state:"visible",timeout:10000});
  const tablePlanning=page.locator("#lcdp-planning-parc-table-slot");
  const tableauAvant=await tablePlanning.boundingBox();
  await parcPlanning.click();
  const mois=page.locator("#lcdp-planifier-calendrier-slot [data-lcdp-box-calendrier-mois]");
  await mois.waitFor({state:"visible",timeout:10000});
  assert.equal(await mois.getAttribute("role"),"region");
  const dialogue=page.getByRole("dialog",{name:"Consultation du planning du parc"});
  assert.equal(await dialogue.count(),1);
  assert.equal(await tablePlanning.isVisible(),true,"Le tableau ADMIN doit rester visible");
  assert.equal(await page.locator("#lcdp-main-admin").evaluate(n=>n.closest(".lcdp-site-page").inert),true);
  const tableauPendant=await tablePlanning.boundingBox();
  assert.ok(tableauAvant&&tableauPendant&&Math.abs(tableauAvant.x-tableauPendant.x)<2&&Math.abs(tableauAvant.y-tableauPendant.y)<2&&Math.abs(tableauAvant.width-tableauPendant.width)<2,"Le tableau ne doit pas être déplacé par PLANIFIER");
  assert.equal(await dialogue.evaluate(n=>getComputedStyle(n).position),"fixed");
  assert.match(await dialogue.evaluate(n=>getComputedStyle(n).backgroundColor),/^rgba\(/);
  assert.equal(await dialogue.evaluate(n=>document.elementFromPoint(10,10)===n),true,"Le calque doit couvrir le tableau sans le masquer");
  assert.equal(await page.locator("[data-lcdp-box-shift-detail-parc]").count(),0);
  assert.equal(await page.locator(".lcdp-planifier-wrapper").count(),1);
  assert.equal(await mois.locator(".lcdp-planifier-entete-photo[data-lcdp-parc-selectionne] img").count(),1);
  assert.equal(await mois.locator(".lcdp-planifier-navigation-carrousel").count(),1);
  assert.equal(await mois.locator(".lcdp-planifier-date-abonnement").count(),1);
  assert.equal(await mois.locator(".lcdp-planifier-filtre-categorie").count(),4);
  assert.equal(await mois.locator(".lcdp-planifier-cadre-grille-mois").count(),1);
  assert.equal(await mois.locator(".lcdp-planifier-legende-planning .lcdp-box-legende__item").count(),1);
  assert.equal(await mois.locator("button[aria-label='Fermer']:visible").count(),1);
  const cadre=await page.locator(".lcdp-planifier-wrapper").boundingBox();
  assert.ok(cadre && Math.abs(cadre.x+cadre.width/2-720)<5,"Wrapper PLANIFIER non centré");
  const jour=mois.locator("[data-date='"+datePlanningTest+"']");
  const plage=jour.locator("[data-lcdp-card-jour-mois-slot='plage1']");
  await plage.waitFor({state:"visible",timeout:10000});
  assert.ok((await plage.getAttribute("class")).includes("lcdp-planifier-plage--coach"));
  assert.equal(await plage.evaluate(n=>getComputedStyle(n).backgroundImage),"linear-gradient(to left, rgb(255, 255, 255) 60%, rgb(229, 152, 52) 60%)");
  const libelleFiltre=mois.getByRole("button",{name:"Filtres invités (accès parc)"});
  assert.equal(await libelleFiltre.getAttribute("aria-expanded"),"true");
  await libelleFiltre.click();
  assert.equal(await libelleFiltre.getAttribute("aria-expanded"),"false");
  await libelleFiltre.click();
  const filtre=mois.locator("input[value='coach']");
  await filtre.locator("..").click();
  assert.equal(await filtre.isChecked(),false);
  assert.ok((await plage.getAttribute("class")).includes("lcdp-planifier-plage--masquee"));
  await filtre.locator("..").click();
  assert.equal(await filtre.isChecked(),true);
  await jour.click();
  const detail=page.locator("#lcdp-planifier-jour-overlay-slot [data-lcdp-box-calendrier-jour]");
  await detail.waitFor({state:"visible",timeout:10000});
  assert.equal(await mois.isVisible(),false);
  assert.equal(await tablePlanning.isVisible(),true);
  assert.equal(await detail.locator(".lcdp-planifier-entete-photo img").count(),1);
  const horaire=detail.locator("[data-lcdp-card-heure-jour]");
  assert.equal(await horaire.count(),1);
  assert.equal(await horaire.evaluate(n=>n.tagName),"DIV");
  assert.equal(await horaire.evaluate(n=>getComputedStyle(n).backgroundImage),"linear-gradient(to left, rgb(255, 255, 255) 60%, rgb(255, 249, 236) 60%)");
  assert.match(await horaire.textContent(),/08h00 – 10h00/);
  assert.equal(await horaire.getAttribute("aria-disabled"),"true");
  await page.keyboard.press("Escape");
  assert.equal(await detail.count(),0);
  assert.equal(await mois.isVisible(),true);
  await mois.locator("[data-lcdp-calendrier-mois-close]").click();
  assert.equal(await mois.count(),0);
  assert.equal(await parcPlanning.isVisible(),true);
  assert.equal(await dialogue.count(),0);
  assert.equal(await page.locator("#lcdp-main-admin").evaluate(n=>n.closest(".lcdp-site-page").inert),false);
  assert.equal(await parcPlanning.evaluate(n=>document.activeElement===n),true);
  await parcPlanning.click();
  await mois.waitFor({state:"visible"});
  await page.keyboard.press("Escape");
  assert.equal(await dialogue.count(),0);
  console.log("Planning Parc : objets PLANIFIER inchangés, tableau visible en arrière-plan, fermeture et restitution du focus vérifiées.");
  const rel="B_PARCS/statutparc.html";
  await preparer(rel);
  await page.addScriptTag({url:origin+"/OBJET/JSBASE/05-wraper-onglets.js"});
  await page.addScriptTag({url:origin+"/ESPACE-ADMIN/B_PARCS/BaseParcTableau.js"});
  await page.evaluate(async()=>{
    if(!await window.LCDP_GUARD_ADMIN.verifierAccesPageAdmin())throw Error("Accès Base Parc simulé refusé");
    const racine=document.getElementById("lcdp-table-lecture-admin-slot");
    window.LCDP_WRAPER_ONGLETS.initialiser({
      racine,idPrefix:"lcdp-statutparc",
      onglets:window.LCDP_BASE_PARC_TABLEAU.statuts.map(({key,label})=>({key,label}))
    });
    document.getElementById("lcdp-main-admin").hidden=false;
  });
  const mesurerOnglets=()=>page.locator("#lcdp-table-lecture-admin-slot").evaluate(racine=>{
    const nav=racine.querySelector("[data-lcdp-wraper-onglets-navigation]");
    const boutons=[...nav.querySelectorAll('[role="tab"]')];
    const contenu=racine.querySelector(".lcdp-wraper-onglets__contenu");
    const positions=boutons.map(b=>b.getBoundingClientRect());
    return {nombre:boutons.length,largeur:nav.getBoundingClientRect().width,largeurTableau:contenu.getBoundingClientRect().width,
      rangees:new Set(positions.map(b=>Math.round(b.top))).size,scrollWidth:nav.scrollWidth,clientWidth:nav.clientWidth,
      flow:getComputedStyle(nav).gridAutoFlow};
  });
  const pc=await mesurerOnglets();
  console.log("Onglets Base Parc PC",JSON.stringify(pc));
  assert.equal(pc.nombre,8);assert.equal(pc.rangees,1);assert.ok(Math.abs(pc.largeur-pc.largeurTableau)<=1);assert.equal(pc.flow,"column");
  assert.deepEqual(await page.locator("#lcdp-table-lecture-admin-slot [role=tab]").allTextContents(),["En ligne","En prépa","En cours","À démarcher","À qualifier","Base brute","Non qualifiés","Tous les parcs"]);
  await page.setViewportSize({width:390,height:844});
  const mobile=await mesurerOnglets();
  console.log("Onglets Base Parc mobile",JSON.stringify(mobile));
  assert.equal(mobile.nombre,8);assert.equal(mobile.rangees,1);assert.ok(Math.abs(mobile.largeur-mobile.largeurTableau)<=1);assert.ok(mobile.scrollWidth>mobile.clientWidth);
  await preparer(rel,"?catalogue-indisponible=1");
  const secours=await page.evaluate(async()=>{
    {
      if(!await window.LCDP_GUARD_ADMIN.verifierAccesPageAdmin())return "";
      const m=window.LCDP_GABARIT_ADMIN.monterGabaritPageAdmin({normaliserCheminPage:window.LCDP_GUARD_ADMIN.normaliserCheminPage});
      await m.actualisation;return m.titre.textContent;
    }
  });
  assert.equal(secours,"Base Parc");
  await preparer(rel,"?refus=1");
  assert.equal(await page.evaluate(()=>window.LCDP_GUARD_ADMIN.verifierAccesPageAdmin()),false);
  assert.equal(await page.locator("[data-lcdp-titre-page-admin]").count(),0);
  assert.equal(await page.locator("#lcdp-main-admin").isVisible(),false);
  assert.ok(verifies>0);
  console.log(verifies+" pages ADMIN : titre unique visible sur PC et mobile, bandeau et menu communs, session simulée ; refus et secours testés.");
}finally{await browser.close();await new Promise(r=>server.close(r));}
