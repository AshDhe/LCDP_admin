import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync(new URL("../ESPACE-ADMIN/B_ADMIN/rubriques-admin.js", import.meta.url), "utf8");
const fin = code.indexOf("  initialiserPage().catch(");
assert.ok(fin > 0);
function element(tag) {
  return {
    tag, children: [], textContent: "",
    appendChild(child) { this.children.push(child); return child; },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; }
  };
}
const contexte = { document: { createElement: element } };
vm.runInNewContext(code.slice(0, fin) + "globalThis.outils = { CATEGORIES, rubriquesPour, afficherCategorie, descriptionRubrique };\n})();", contexte);
const { CATEGORIES, rubriquesPour, afficherCategorie, descriptionRubrique } = contexte.outils;
const normaliser = valeur => JSON.parse(JSON.stringify(valeur));
const slot = (cat, position, label, href) => ({ cat, position, label, href, disponible: true });

test("les quatre catégories du damier utilisent les identifiants du serveur", () => {
  assert.deepEqual(normaliser(CATEGORIES.map(c => c.cat)), ["Admin", "Parcs", "Membres", "Coachs"]);
});

test("l'inventaire reprend 48 positions, les vides sans libellé ni description, dans chaque catégorie", () => {
  const menu = { slots: [
    slot("Admin", 2, ["Rubriques"], "/ESPACE-ADMIN/B_ADMIN/rubriques-admin.html"),
    slot("Parcs", 41, ["Planning", "parc"], "/ESPACE-ADMIN/B_PARCS/planning-parc.html"),
    slot("Membres", 14, ["Boutique"], "/ESPACE-ADMIN/C_MEMBRES/Boutique.html"),
    slot("Coachs", 9, ["VT Abo"], "/ESPACE-ADMIN/D_COACHS/VentesAboCoachs.html?vue=quantites"),
    { cat: "Parcs", position: 11, label: ["Parc 11"], disponible: false, href: null, message: "Cette fonction n’est pas encore disponible." }
  ], buttons: [{ cat: "Membres", position: 41, label: "Ancienne position" }] };
  for (const cat of CATEGORIES) {
    const lignes = rubriquesPour(cat.cat, menu);
    assert.deepEqual(normaliser(lignes.map(l => l.position)), Array.from({length: 48}, (_, i) => i + 1));
    assert.deepEqual(normaliser(lignes[0]), {position: 1, label: "", description: ""});
  }
  assert.equal(rubriquesPour("Parcs", menu)[40].label, "Planning parc");
  assert.equal(rubriquesPour("Parcs", menu)[10].label, "");
  assert.equal(rubriquesPour("Membres", menu)[13].label, "Boutique");
  assert.equal(rubriquesPour("Membres", menu)[40].label, "");
  assert.equal(rubriquesPour("Coachs", menu)[8].label, "VT Abo");
});

test("la description suit la route et non l'emplacement ; une route inconnue ne reçoit pas de description inventée", () => {
  const href = "/ESPACE-ADMIN/C_MEMBRES/Boutique.html";
  const a = rubriquesPour("Membres", { slots: [slot("Membres", 14, "Boutique", href)] })[13];
  const b = rubriquesPour("Membres", { slots: [slot("Membres", 41, "Boutique", href)] })[40];
  assert.ok(a.description.includes("articles"));
  assert.equal(a.description, b.description);
  assert.notEqual(descriptionRubrique("/ESPACE-ADMIN/C_MEMBRES/VentesAbo.html?vue=euros"), descriptionRubrique("/ESPACE-ADMIN/C_MEMBRES/VentesAbo.html?vue=quantites"));
  assert.equal(descriptionRubrique("/ESPACE-ADMIN/inconnue.html"), "Description non renseignée.");
});

test("un bouton masqué par les autorisations n'est pas présenté comme un slot vide", () => {
  const r = rubriquesPour("Admin", { slots: [{cat: "Admin", position: 3, label: ["Admin 3"], disponible: false, message: "Cette fonction n’est pas accessible avec votre profil ou n’est pas encore autorisée."}] })[2];
  assert.equal(r.label, "Rubrique non accessible");
  assert.ok(r.description);
});

test("les deux tableaux s'affichent même sans rubrique, avec exactement trois colonnes", () => {
  for (const cat of CATEGORIES) {
    const zone = element("div");
    afficherCategorie(zone, cat.cat, { slots: [] });
    assert.equal(zone.children.length, 2);
    const limite = cat.cat === "Parcs" ? 24 : 16;
    const tables = zone.children.map(section => section.children[1].children[0].children[0]);
    assert.deepEqual(tables.map(table => table.children[1].children.length), [limite, 48-limite]);
    for (const table of tables) {
      assert.deepEqual(table.children[0].children[0].children.map(th => th.textContent), ["Position", "Rubrique", "Description fonctionnelle"]);
      assert.ok(table.children[1].children.every(tr => tr.children.length === 3 && tr.children[1].textContent === "" && tr.children[2].textContent === ""));
    }
  }
});
