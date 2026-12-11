import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import vm from "node:vm";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
function* parcourir(dossier){
  for(const entry of fs.readdirSync(dossier,{withFileTypes:true})){
    const f=path.join(dossier,entry.name);
    if(entry.isDirectory())yield* parcourir(f);
    else if(/\.(?:html|js|mjs)$/i.test(f))yield f;
  }
}
const fichiers=[path.join(root,"config.js"),...parcourir(path.join(root,"ESPACE-ADMIN"))];
const violations=[];
const natif=/\b(?:confirm|alert|prompt)\s*\(|\b(?:window|globalThis|self)\s*\[\s*["'](?:confirm|alert|prompt)["']\s*\]/g;
for(const f of fichiers){
  const code=fs.readFileSync(f,"utf8");
  for(const m of code.matchAll(natif)){
    const ligne=code.slice(0,m.index).split("\n").length;
    violations.push(path.relative(root,f)+":"+ligne+" : "+m[0]);
  }
}
if(violations.length){
  console.error(violations.join("\n"));
  process.exitCode=1;
}
console.log(fichiers.length+" fichiers contrôlés ; "+violations.length+" appel(s) natif(s).");

// Régression : accès direct depuis la liste, même avec une configuration antérieure
// ne fournissant pas la façade. Aucun dialogue ni appel métier au chargement.
const moteurSource = fs.readFileSync(path.join(root,"ESPACE-ADMIN/A_STRUCTURE/dialogues-admin.js"),"utf8");
const pageBaseParc = fs.readFileSync(path.join(root,"ESPACE-ADMIN/B_PARCS/statutparc.html"),"utf8");
assert.match(pageBaseParc, /<script src="\.\.\/A_STRUCTURE\/dialogues-admin\.js"><\/script>/);
for (const facade of [undefined, Object.freeze({confirmer(){},informer(){},saisir(){}})]) {
  const window = {SITE_CONFIG:{}, LCDP_DIALOGUES_ADMIN:facade};
  const contexte = vm.createContext({window});
  vm.runInContext(moteurSource, contexte);
  for (const action of ["confirmer","informer","saisir"]) assert.equal(typeof window.LCDP_DIALOGUES_ADMIN[action],"function");
  assert.equal(window.LCDP_DIALOGUES_ADMIN, facade ?? window.LCDP_DIALOGUES_ADMIN_MOTEUR);
  const initial = window.LCDP_DIALOGUES_ADMIN_MOTEUR;
  vm.runInContext(moteurSource, contexte);
  assert.equal(window.LCDP_DIALOGUES_ADMIN_MOTEUR,initial);
  delete window.LCDP_DIALOGUES_ADMIN;
  vm.runInContext(moteurSource, contexte);
  assert.equal(window.LCDP_DIALOGUES_ADMIN,initial);
}
console.log("Base Parc : dialogue commun disponible avec ou sans façade préchargée.");
