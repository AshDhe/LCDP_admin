import fs from "node:fs";
import path from "node:path";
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
