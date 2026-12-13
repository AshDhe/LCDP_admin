import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import vm from "node:vm";

// Évalue le vrai script avec le DOM en attente pour isoler ses utilitaires d'URL.
const racine = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const code = readFileSync(resolve(racine, "ESPACE-ADMIN/connexion-admin.js"), "utf8");

function chargerConnexion(configuration = {}) {
  const contexte = {
    document: { readyState: "loading", addEventListener() {} },
    window: { SITE_CONFIG: configuration }
  };
  vm.runInNewContext(code, contexte, { filename: "connexion-admin.js" });
  return contexte;
}

test("ADMIN : suppression des séparateurs finaux de la base", () => {
  const { nettoyerBaseUrl } = chargerConnexion();
  assert.equal(nettoyerBaseUrl("https://admin.example///"), "https://admin.example");
  assert.equal(nettoyerBaseUrl(null), "");
});

test("ADMIN : la base configurée produit une URL interne stable", () => {
  const { construireUrlAdmin } = chargerConnexion({ adminBaseUrl: "https://admin.example///" });
  assert.equal(construireUrlAdmin("/ESPACE-ADMIN/accueil-admin.html"), "https://admin.example/ESPACE-ADMIN/accueil-admin.html");
  assert.equal(construireUrlAdmin("ESPACE-ADMIN/accueil-admin.html"), "https://admin.example/ESPACE-ADMIN/accueil-admin.html");
});

test("ADMIN : la fonction de configuration est prioritaire", () => {
  const { construireUrlAdmin } = chargerConnexion({
    adminBaseUrl: "https://autre.example",
    adminUrl: chemin => "https://admin.example" + chemin
  });
  assert.equal(construireUrlAdmin("/ESPACE-ADMIN/accueil-admin.html"), "https://admin.example/ESPACE-ADMIN/accueil-admin.html");
});

test("ADMIN : ancres et protocoles explicitement reconnus sont préservés", () => {
  const { construireUrlAdmin } = chargerConnexion({ adminBaseUrl: "https://admin.example" });
  for (const valeur of ["#haut", "mailto:test@example.org", "tel:+33123456789", "https://exemple.org/page", "http://exemple.org"]) {
    assert.equal(construireUrlAdmin(valeur), valeur);
  }
});

test("ADMIN : sans base, le chemin reste interne", () => {
  const { construireUrlAdmin } = chargerConnexion();
  assert.equal(construireUrlAdmin("ESPACE-ADMIN/accueil-admin.html"), "/ESPACE-ADMIN/accueil-admin.html");
  assert.equal(construireUrlAdmin("/ESPACE-ADMIN/accueil-admin.html"), "/ESPACE-ADMIN/accueil-admin.html");
});
