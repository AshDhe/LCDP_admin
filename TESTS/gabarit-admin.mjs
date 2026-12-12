import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { estPageAdminInterieure, libellePageAdmin, titreDepuisMetadonnees, monterGabaritPageAdmin, chargerCatalogueAdmin } from "../ESPACE-ADMIN/A_STRUCTURE/gabarit-page-admin.js";

const racine = resolve(fileURLToPath(new URL("..", import.meta.url)));
const espace = join(racine, "ESPACE-ADMIN");
const exceptions = new Map([
  ["B_PARCS/AjustCoach.html", "planning-parc.html"],
  ["B_PARCS/AjustDuo.html", "planning-parc.html"],
  ["B_PARCS/AjustFamille.html", "planning-parc.html"],
  ["B_PARCS/InsertFamille.html", "planning-parc.html"],
  ["B_PARCS/ParcsFrance.html", "FrequentationParc.html"],
  ["B_PARCS/privatisation.html", "accueil-ia.html"]
]);
function* pages(dossier, prefixe = "") {
  for (const entree of readdirSync(dossier, {withFileTypes: true})) {
    if (entree.name === "A_STRUCTURE") continue;
    const relatif = prefixe + entree.name;
    if (entree.isDirectory()) yield* pages(join(dossier, entree.name), relatif + "/");
    else if (entree.name.endsWith(".html")) yield relatif;
  }
}
let total = 0;
for (const page of pages(espace)) {
  if (!estPageAdminInterieure("/ESPACE-ADMIN/" + page)) continue;
  const html = readFileSync(join(espace, page), "utf8");
  if (exceptions.has(page)) {
    assert.ok(html.includes("location.replace") && html.includes(exceptions.get(page)), page + " : redirection modifiée");
    continue;
  }
  if (page === "B_PARCS/Card1.html" && html.trim() === "xx") continue;
  assert.match(html, /<script\b[^>]*\bsrc=["'][^"']*\/guard-admin\.js["']/i, page + " : garde commun obligatoire");
  const main = html.match(/<main\b[^>]*\bid=["']lcdp-main-admin["'][^>]*>/i);
  assert.ok(main && /\bhidden\b/i.test(main[0]), page + " : main ADMIN initialement masqué obligatoire");
  const titre = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  assert.ok(titre && titreDepuisMetadonnees(titre[1]), page + " : titre documentaire obligatoire");
  assert.doesNotMatch(html, /data-lcdp-titre-page-admin|data-lcdp-entete-page-admin|id=["']lcdp-titre-page-admin["']/i, page + " : ne pas recréer le titre commun localement");
  assert.match(html, /\bid=["'](?:lcdp-bandeau-slot|bandeau)["']/i, page + " : emplacement du bandeau commun absent");
  if (/\bid=["']lcdp-menu-gauche-admin-slot["']/i.test(html)) {
    assert.match(html, /<script\b[^>]*\bsrc=["'][^"']*\/menu-gauche-admin\.js["']/i, page + " : module commun du menu absent");
  }
  const mainHTML = html.slice(main.index, html.indexOf("</main>", main.index));
  assert.ok((mainHTML.match(/<h1\b/gi)||[]).length <= 1, page + " : plusieurs titres principaux locaux");
  total++;
}
assert.ok(total > 0);
const garde = readFileSync(join(espace, "A_STRUCTURE/guard-admin.js"), "utf8");
assert.match(garde, /await import\("\.\/gabarit-page-admin\.js"\)/);
assert.match(garde, /monterGabaritPageAdmin\(\{ normaliserCheminPage \}\)/);
assert.match(garde, /await gabarit\.initialiserNavigationAdmin\(cheminPage\)/);
assert.match(garde, /monterGabaritPageAdmin[\s\S]*?return false;[\s\S]*?return true;/);
const accueil = readFileSync(join(espace, "accueil-admin.html"), "utf8");
assert.match(accueil, /return chargerCatalogueAdmin\(\)/);
assert.match(accueil, /LCDP_MENU_GAUCHE_ADMIN\.preparer\(/);
assert.match(accueil, /LCDP_MENU_GAUCHE_ADMIN\.getCategories\(\)/);
function* sources(dossier) {
  for (const e of readdirSync(dossier,{withFileTypes:true})) {
    const f=join(dossier,e.name);
    if(e.isDirectory()) yield* sources(f);
    else if(/\.(?:html|js|mjs)$/i.test(e.name)) yield f;
  }
}
for(const fichier of sources(espace)){
  if(fichier.endsWith("/A_STRUCTURE/gabarit-page-admin.js") || fichier.endsWith("/connexion-admin.html") || fichier.endsWith("/activation-admin.html")) continue;
  assert.doesNotMatch(readFileSync(fichier,"utf8"), /box-bandeau-nav-admin\.html/i, fichier + " : chargement local du bandeau interdit");
}

// Contrat de montage isolé : conserve l'identité des nœuds historiques.
class Element {
  constructor(tagName) { this.tagName = tagName.toUpperCase(); this.children=[]; this.attributes=new Map(); this.hidden=false; this.isConnected=true; this.textContent=""; }
  detach(element) { if(element.parentElement) element.parentElement.children=element.parentElement.children.filter(x=>x!==element); }
  append(element) { this.detach(element); element.parentElement=this; this.children.push(element); }
  prepend(element) { this.detach(element); element.parentElement=this; this.children.unshift(element); }
  setAttribute(n,v) { this.attributes.set(n,v); }
  hasAttribute(n) { return this.attributes.has(n); }
  querySelectorAll(tag) { return this.children.flatMap(x=>[...(x.tagName===tag.toUpperCase()?[x]:[]),...x.querySelectorAll(tag)]); }
  get firstElementChild() { return this.children[0] || null; }
}
const normaliser = p => p.slice(p.indexOf("/ESPACE-ADMIN/"));
const adresse = "https://admin.example/ESPACE-ADMIN/B_PARCS/planning-parc.html?onglet=coach&idparc=123";
const slots = [
  {disponible:true,href:"/ESPACE-ADMIN/B_PARCS/planning-parc.html",label:["Planning"]},
  {disponible:true,href:"/ESPACE-ADMIN/B_PARCS/planning-parc.html?onglet=coach",label:["Planning","coach"]},
  {disponible:false,href:"/ESPACE-ADMIN/B_PARCS/planning-parc.html?onglet=coach",label:["Non autorisé"]}
];
assert.equal(libellePageAdmin(slots,adresse,normaliser),"Planning coach");
assert.equal(libellePageAdmin([...slots,{disponible:true,href:slots[1].href,label:["Autre"]}],adresse,normaliser),"");
assert.equal(titreDepuisMetadonnees("Boutique — La Clé du Parc, administration"),"Boutique");
assert.equal(estPageAdminInterieure("/ESPACE-ADMIN/connexion-admin.html"),false);
assert.equal(estPageAdminInterieure("/ESPACE-ADMIN/A_STRUCTURE/menu-centre-admin.html"),false);
function documentTest() {
  const main=new Element("main"), section=new Element("section"), panneau=new Element("div");
  main.hidden=true; panneau.hidden=true; section.append(panneau); main.append(section);
  const doc={title:"PlanningParc - La Clé du Parc",createElement:t=>new Element(t),
    getElementById(id){if(id==="lcdp-main-admin")return main; return main.firstElementChild?.children.find(x=>x.id===id)||null;}};
  return {main,section,panneau,doc};
}
const {main,section,panneau,doc}=documentTest();
const montage=monterGabaritPageAdmin({document:doc,adresse,normaliserCheminPage:normaliser,chargerCatalogue:async()=>slots});
assert.equal(montage.titre.textContent,"PlanningParc");
assert.equal(main.firstElementChild.tagName,"HEADER");
assert.equal(montage.titre.parentElement,main.firstElementChild);
assert.equal(main.children[1],section);
assert.equal(section.firstElementChild,panneau);
assert.equal(panneau.hidden,true);
assert.equal(main.hidden,true);
await montage.actualisation;
assert.equal(montage.titre.textContent,"Planning coach");
assert.equal(monterGabaritPageAdmin({document:doc,adresse,normaliserCheminPage:normaliser}).titre,montage.titre);
assert.equal(main.children.length,2);
assert.equal(main.querySelectorAll("h1").length,1);
const adoption=documentTest();
const ancien=new Element("h1");ancien.id="titre-metier";ancien.textContent="Titre historique";adoption.panneau.append(ancien);
const adopte=monterGabaritPageAdmin({document:adoption.doc,adresse,normaliserCheminPage:normaliser,chargerCatalogue:async()=>slots});
assert.equal(adopte.titre,ancien);
assert.equal(adopte.titre.id,"titre-metier");
assert.equal(adoption.main.querySelectorAll("h1").length,1);
assert.equal(adoption.panneau.children.length,0);
assert.equal(adoption.main.attributes.get("aria-labelledby"),"titre-metier");
await adopte.actualisation;
const multiple=documentTest();multiple.panneau.append(new Element("h1"));multiple.panneau.append(new Element("h1"));
assert.throws(()=>monterGabaritPageAdmin({document:multiple.doc,adresse,normaliserCheminPage:normaliser}),/Plusieurs titres/);
const erreur=documentTest();
const secours=monterGabaritPageAdmin({document:erreur.doc,adresse,normaliserCheminPage:normaliser,chargerCatalogue:async()=>{throw Error("Test hors ligne");}});
await secours.actualisation;
assert.equal(secours.titre.textContent,"PlanningParc");
const vide=documentTest();vide.doc.title="";
assert.throws(()=>monterGabaritPageAdmin({document:vide.doc,adresse,normaliserCheminPage:normaliser}),/titre ADMIN absente/);
globalThis.window={SITE_CONFIG:{workerAdminDataUrl:"https://admin-data.example"}};
let appels=0;
globalThis.fetch=async (url,options)=>{
  appels++;
  assert.equal(url,"https://admin-data.example/menu");
  assert.equal(options.credentials,"include");
  return {ok:true,json:async()=>({success:true,slots:Array.from({length:192},()=>({}))})};
};
assert.equal(await chargerCatalogueAdmin(),await chargerCatalogueAdmin());
assert.equal(appels,1);
console.log(total+" pages ADMIN raccordées au gabarit commun ; tests de montage et de catalogue réussis.");
