(() => {
  "use strict";
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  const config = window.SITE_CONFIG || {};
  const endpoint = String(config.workerAdminComptesUrl ||
    config.WORKER_ADMIN_COMPTES_URL || window.ADMIN_CONFIG?.API_ADMIN_COMPTES || "").replace(/\/+$/, "");
  const urlAdmin = window.LCDP_urlAdmin;
  const urlObjet = window.LCDP_urlObjet;

  async function initialiserBandeau() {
    const response = await fetch(urlAdmin("/ESPACE-ADMIN/A_STRUCTURE/box-bandeau-nav-admin.html"), {
      credentials: "same-origin", cache: "no-cache"
    });
    if (!response.ok) throw new Error("Bandeau ADMIN indisponible.");
    const template = document.createElement("template");
    template.innerHTML = (await response.text()).trim();
    const slot = document.getElementById("lcdp-bandeau-slot");
    slot.appendChild(template.content);
    slot.querySelectorAll("[data-site-href]").forEach(element => {
      element.href = urlAdmin(element.dataset.siteHref);
    });
    slot.querySelectorAll("[data-site-src]").forEach(element => {
      element.src = urlObjet(element.dataset.siteSrc.replace(/^\/?OBJET\/?/, "/"));
    });
  }

  async function initialiserFormulaire() {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = urlObjet("/JSBASE/03-formulaire.js");
      script.onload = resolve;
      script.onerror = () => reject(new Error("Formulaire indisponible."));
      document.body.appendChild(script);
    });
    const form = await window.LCDP_creerFormulaire("lcdp-formulaire-activation-admin-slot", {
      id: "lcdp-activation-form",
      ariaLabel: "Activation du compte administrateur",
      titre: "Définir mon mot de passe",
      validationNative: true,
      reutiliserModeleChamp: true,
      champs: [
        {label: "Mot de passe (12 caractères minimum)", type: "password", id: "lcdp-activation-pwd",
          name: "password", autocomplete: "new-password", required: true, validationNative: true, maxlength: 128},
        {label: "Confirmer le mot de passe", type: "password", id: "lcdp-activation-confirm",
          name: "confirm", autocomplete: "new-password", required: true, validationNative: true, maxlength: 128}
      ],
      bouton: {id: "lcdp-activation-submit", type: "submit", label: "Activer mon compte", style: "lcdp-button-primary"}
    });
    if (!form) throw new Error("Formulaire indisponible.");
    const statut = form.querySelector("[data-lcdp-formulaire-note]");
    const fields = form.querySelector("[data-lcdp-formulaire-fields]");
    const actions = form.querySelector("[data-lcdp-formulaire-actions]");
    const passwd = document.getElementById("lcdp-activation-pwd");
    const confirmation = document.getElementById("lcdp-activation-confirm");
    const submit = document.getElementById("lcdp-activation-submit");
    passwd.minLength = confirmation.minLength = 12;
    function informer(message, erreur = false) {
      statut.hidden = false;
      statut.textContent = message;
      statut.setAttribute("role", erreur ? "alert" : "status");
    }
    if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !endpoint) {
      fields.hidden = true;
      actions.hidden = true;
      informer(!endpoint ? "Service d’activation non configuré." :
        "Ce lien d’activation est invalide. Demande au root de renvoyer une invitation.", true);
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
        submit.remove();
        const connexion = document.createElement("a");
        connexion.className = "lcdp-button lcdp-button-primary";
        connexion.href = urlAdmin("/ESPACE-ADMIN/connexion-admin.html");
        connexion.textContent = "Accéder à la connexion";
        actions.appendChild(connexion);
        informer("Ton mot de passe est défini.");
      } catch (error) {
        informer(error?.message || "Erreur technique pendant l’activation.", true);
        submit.disabled = false;
        envoi = false;
      }
    });
  }

  initialiserBandeau().catch(error => console.error("Chargement du bandeau admin impossible :", error));
  initialiserFormulaire().catch(error => {
    const statut = document.getElementById("lcdp-activation-erreur");
    statut.hidden = false;
    statut.textContent = error?.message || "Formulaire indisponible.";
  });
})();
