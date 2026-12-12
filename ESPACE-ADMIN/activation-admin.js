(() => {
  "use strict";
  const form = document.getElementById("lcdp-activation-form");
  const statut = document.getElementById("lcdp-activation-statut");
  const fields = form.querySelector("[data-lcdp-formulaire-fields]");
  const actions = form.querySelector("[data-lcdp-formulaire-actions]");
  const passwd = document.getElementById("lcdp-activation-pwd");
  const confirmation = document.getElementById("lcdp-activation-confirm");
  const submit = document.getElementById("lcdp-activation-submit");
  const connexion = document.getElementById("lcdp-activation-connexion");
  const config = window.SITE_CONFIG || {};
  const endpoint = String(config.workerAdminComptesUrl ||
    config.WORKER_ADMIN_COMPTES_URL || window.ADMIN_CONFIG?.API_ADMIN_COMPTES || "").replace(/\/+$/, "");
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token") || "";

  function informer(message, erreur = false) {
    statut.hidden = !message;
    statut.textContent = message;
    statut.setAttribute("role", erreur ? "alert" : "status");
  }

  async function initialiserBandeau() {
    const { initialiserBandeauAdmin } = await import("./A_STRUCTURE/gabarit-page-admin.js");
    return initialiserBandeauAdmin();
  }

  initialiserBandeau().catch(error => console.error("Chargement du bandeau admin impossible :", error));

  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !endpoint) {
    informer(!endpoint ? "Service d’activation non configuré." :
      "Lien d’activation absent ou invalide. Rouvre le lien original reçu par e-mail.", true);
    return;
  }
  let envoi = false;
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (envoi) return;
    if (passwd.value !== confirmation.value) {
      informer("La confirmation ne correspond pas au mot de passe.", true);
      return;
    }
    if (passwd.value.length < 12 || passwd.value.length > 128) {
      informer("Le mot de passe doit comprendre entre 12 et 128 caractères.", true);
      return;
    }
    envoi = true;
    submit.disabled = true;
    informer("Activation en cours…");
    try {
      const response = await fetch(endpoint + "/admin/activate", {
        method: "POST", credentials: "include",
        headers: {"Content-Type": "application/json", "Accept": "application/json"},
        body: JSON.stringify({token, password: passwd.value})
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.success !== true) throw new Error(data?.message || "Impossible d’activer le compte.");
      passwd.value = confirmation.value = "";
      fields.hidden = true;
      submit.hidden = true;
      connexion.hidden = false;
      informer("Ton mot de passe est défini.");
    } catch (error) {
      informer(error?.message || "Erreur technique pendant l’activation.", true);
      submit.disabled = false;
      envoi = false;
    }
  });
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  passwd.disabled = confirmation.disabled = submit.disabled = false;
  fields.hidden = actions.hidden = false;
  informer("");
})();
