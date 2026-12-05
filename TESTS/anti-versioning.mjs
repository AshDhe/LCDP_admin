#!/usr/bin/env node
// Référentiel LCDP : une ressource, un chemin stable, aucun suffixe de version.
// Ce contrôle lit uniquement les fichiers suivis par Git. Il n'exécute pas le code inspecté.
import { execFileSync } from "node:child_process";
import { readFileSync, lstatSync } from "node:fs";
import { resolve, extname } from "node:path";
import { strict as assert } from "node:assert";

function detect(source) {
  const rules = [
    ["paramètre de version dans une URL", /(?:[?&]|&amp;|&#38;|&#x26;|%3[fF]|%26)(?:v|ver|version|rev|revision|cache[-_]?bust(?:er)?|cache[-_]?key|asset[-_]?version|_t|_lcdp)(?:\s*=|%3[dD])/gi],
    ["paramètre de version construit par concaténation", /["'`][?&]["'`]\s*\+\s*["'`](?:v|ver|version|rev|revision|cache[-_]?bust(?:er)?|cache[-_]?key|asset[-_]?version|_t|_lcdp)\s*=/gi],
    ["paramètre de version via URLSearchParams", /\b(?:searchParams|params|query|queryParams)\s*\.\s*(?:set|append)\s*\(\s*["'`](?:v|ver|version|rev|revision|cache[-_]?bust(?:er)?|cache[-_]?key|asset[-_]?version|_t|_lcdp)["'`]/gi],
    ["paramètre de version via un objet URLSearchParams", /\b(?:new\s+)?URLSearchParams\s*\(\s*\{[^{}]{0,1000}?(?:^|[,{\s])["'`]?(?:v|ver|version|rev|revision|cache[-_]?bust(?:er)?|cache[-_]?key|asset[-_]?version|_t|_lcdp)["'`]?\s*:/gim],
    ["horodatage ou hash ajouté à une ressource", /\.(?:css|m?js|cjs|html?|json|svg|webp|png|jpe?g|gif|avif|ico|woff2?|ttf|otf|pdf|mp4)(?:\?[^"'`\s<>]{0,400}&|[?])(?:t|ts|timestamp|hash|sha|_|cb)\s*=/gi],
    ["horodatage dynamique ajouté à une URL", /["'`][?&](?:t|ts|timestamp|hash|sha|_|cb)=["'`]\s*\+\s*(?:Date\s*\.\s*now\s*\(|new\s+Date\b|Math\s*\.\s*random\s*\(|(?:encodeURIComponent\s*\(\s*)?(?:sha|hash|timestamp|revision|version)\b)/gi]
  ];
  const hits=[];
  for(const [reason,regex] of rules) for(const m of source.matchAll(regex)) hits.push({index:m.index,reason});
  return hits.sort((a,b)=>a.index-b.index);
}

if (process.argv[2] === "--self-test") {
  const invalides = [
  "href=\"formulaire.css?v=20261205\"",
  "src=\"formulaire.js?version=2\"",
  "url + \"?v=\" + Date.now()",
  "url + \"?v=\" + sha",
  "@import url(\"base.css?v=2\")",
  "page.html?mode=creation&amp;v=42",
  "window.LCDP_urlObjet(path) + \"?v=1\"",
  "params.set(\"version\", valeur)",
  "new URLSearchParams({ mode: \"a\", version: 2 })",
  "url + \"?\"+ \"v=\" + x",
  "image.webp?timestamp=3",
  "url + \"?t=\" + Date.now()",
  "data.json%3Fv%3D2",
  "inventaireUrl.searchParams.set('_lcdp',String(Date.now()))"
];
  const valides = [
  "href=\"formulaire.css\"",
  "page.html?mode=creation",
  "inviter.html?interface=spinner-officiel&formulaire=inviter-invites",
  "u.searchParams.set(\"vue\", d.vue)",
  "actions/checkout@v4",
  "const version = \"1.0\";",
  "fetch(url, {cache:\"no-cache\"})",
  "data-lcdp-css=\"c085 c034\""
];
  for (const cas of invalides) assert.ok(detect(cas).length, "Non détecté : " + cas);
  for (const cas of valides) assert.equal(detect(cas).length, 0, "Faux positif : " + cas);
  console.log("Autotests anti-versioning : " + (invalides.length + valides.length) + " réussis.");
  process.exit(0);
}

const root = resolve(process.argv[2] || ".");
const extensions = new Set([".html",".htm",".js",".mjs",".cjs",".jsx",".ts",".tsx",".css",".scss",".sass",".less",".svg",".json",".geojson",".yml",".yaml",".vue",".svelte",".php",".sql",".xml"]);
const fichiers = execFileSync("git", ["ls-files", "-z"], {
  cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024
}).split("\0").filter(Boolean);
const escapeAnnotation = s => String(s).replace(/%/g,"%25").replace(/\r/g,"%0D").replace(/\n/g,"%0A").replace(/,/g,"%2C").replace(/:/g,"%3A");
let examines = 0, erreurs = 0;
for (const fichier of fichiers) {
  if (!extensions.has(extname(fichier).toLowerCase())) continue;
  // Le détecteur contient les motifs interdits et les exemples des autotests.
  if (fichier === "TESTS/anti-versioning.mjs") continue;
  const chemin = resolve(root, fichier);
  if (!lstatSync(chemin).isFile()) {
    console.error("Fichier source non régulier : " + fichier);
    erreurs++;
    continue;
  }
  const contenu = readFileSync(chemin, "utf8");
  examines++;
  for (const hit of detect(contenu)) {
    const ligne = contenu.slice(0, hit.index).split("\n").length;
    console.error(fichier + ":" + ligne + " — " + hit.reason);
    console.error("::error file=" + escapeAnnotation(fichier) + ",line=" + ligne + "::LCDP — " + hit.reason + ". Utiliser le chemin stable sans suffixe.");
    erreurs++;
  }
}
if (!examines) throw Error("Aucun fichier source examiné.");
console.log(examines + " fichiers examinés ; " + erreurs + " non-conformité(s).");
if (erreurs) process.exitCode = 1;
