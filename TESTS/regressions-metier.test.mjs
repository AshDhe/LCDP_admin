import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import vm from "node:vm";

// Les validations de redirection sont exécutées depuis le vrai script ADMIN.
const racine = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const code = readFileSync(resolve(racine, "ESPACE-ADMIN/connexion-admin.js"), "utf8");
const debut = code.indexOf("  function destinationConnexion(){");
const fin = code.indexOf("  let envoiEnCours", debut);
assert.ok(debut >= 0 && fin > debut, "Contrôle de retour ADMIN introuvable");
const fonction = code.slice(debut, fin);
const base = "https://admin.lacleduparc.fr/ESPACE-ADMIN/accueil-admin.html";
const pageValide = "https://admin.lacleduparc.fr/ESPACE-ADMIN/B_ADMIN/tableau.html";

function redirection(retour = "", referrer = "") {
  const cible = "https://admin.lacleduparc.fr/ESPACE-ADMIN/connexion-admin.html";
  const recherche = retour ? "?retour=" + encodeURIComponent(retour) : "";
  const contexte = {
    URL, URLSearchParams,
    location: { search: recherche, href: cible + recherche },
    document: { referrer }
  };
  vm.runInNewContext("const urlAccueilAdmin = " + JSON.stringify(base) + ";\n" + fonction +
    "\nglobalThis.destination = destinationConnexion;", contexte);
  return contexte.destination();
}

test("ADMIN : l'URL de retour autorisée mène à la page demandée", () => {
  assert.equal(redirection(pageValide), pageValide);
});
test("ADMIN : le fragment d'un retour autorisé est supprimé", () => {
  assert.equal(redirection(pageValide + "?filtre=oui#secret"), pageValide + "?filtre=oui");
});
test("ADMIN : un retour externe est refusé", () => {
  assert.equal(redirection("https://evil.example/ESPACE-ADMIN/B_ADMIN/tableau.html"), base);
});
test("ADMIN : les protocoles non autorisés ne permettent pas de redirection", () => {
  assert.equal(redirection("javascript:alert(1)"), base);
  assert.equal(redirection("data:text/html,test"), base);
});
test("ADMIN : les identifiants dans l'URL sont refusés", () => {
  assert.equal(redirection("https://user:secret@admin.lacleduparc.fr/ESPACE-ADMIN/B_ADMIN/tableau.html"), base);
});
test("ADMIN : une destination hors de l'espace ADMIN est refusée", () => {
  assert.equal(redirection("https://admin.lacleduparc.fr/ESPACE-PUBLIC/hello.html"), base);
});
test("ADMIN : une destination non HTML est refusée", () => {
  assert.equal(redirection("https://admin.lacleduparc.fr/ESPACE-ADMIN/B_ADMIN/tableau.js"), base);
});
test("ADMIN : les pages de connexion et d'activation sont exclues des retours", () => {
  assert.equal(redirection("https://admin.lacleduparc.fr/ESPACE-ADMIN/connexion-admin.html"), base);
  assert.equal(redirection("https://admin.lacleduparc.fr/ESPACE-ADMIN/activation-admin.html"), base);
});
test("ADMIN : les paramètres de session et secrets invalident le retour", () => {
  for (const nom of ["token", "session", "secret", "password"]) {
    assert.equal(redirection(pageValide + "?" + nom + "=essai"), base);
  }
});
test("ADMIN : le referrer interne légitime est pris en compte sans retour explicite", () => {
  assert.equal(redirection("", pageValide), pageValide);
});
test("ADMIN : un referrer externe est refusé", () => {
  assert.equal(redirection("", "https://evil.example/page.html"), base);
});
test("ADMIN : sans destination valable, l'accueil reste la destination", () => {
  assert.equal(redirection(), base);
});

const debutDialogue = code.indexOf("async function afficherInformation(");
assert.ok(debutDialogue >= 0, "Dialogue ADMIN introuvable");
function dialogue(options = {}) {
  const appels = [];
  const contexte = {
    window: {
      LCDP_afficherAlerte: options.alerte,
      LCDP_DIALOGUES_ADMIN: { informer: async message => { appels.push(["fallback", message]); } },
      location: { href: "" }
    },
    console: { error() {} }
  };
  vm.runInNewContext(code.slice(debutDialogue) + "\nglobalThis.informer = afficherInformation;", contexte);
  return { informer: contexte.informer, appels, location: contexte.window.location };
}
test("ADMIN : le dialogue partagé valide évite l'affichage de repli", async () => {
  const c = dialogue({ alerte: async()=>true });
  await c.informer("Information", "Message");
  assert.equal(c.appels.length, 0);
});
test("ADMIN : un dialogue non pris en charge utilise le composant de repli", async () => {
  const c = dialogue({ alerte: async()=>false });
  await c.informer("Information", "Message");
  assert.deepEqual(c.appels, [["fallback", "Message"]]);
});
test("ADMIN : un refus de dialogue partagé reste récupérable", async () => {
  const c = dialogue({ alerte: async()=>{ throw Error("non disponible"); } });
  await c.informer("Erreur", "Message", "erreur");
  assert.deepEqual(c.appels, [["fallback", "Message"]]);
});
