(() => {
  "use strict";
  if (window.LCDP_DIALOGUES_ADMIN_MOTEUR) {
    window.LCDP_DIALOGUES_ADMIN ??= window.LCDP_DIALOGUES_ADMIN_MOTEUR;
    return;
  }
  const config = window.SITE_CONFIG;
  const modeles = {
    question: "/HTMLBASE/02-dialogue-question-choix.html",
    information: "/HTMLBASE/02-dialogue-reference-information.html",
    erreur: "/HTMLBASE/02-dialogue-reference-erreur.html",
    saisie: "/HTMLBASE/04-dialogue-champ.html"
  };
  let actif = false;
  let styles;
  function chargerScript(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = config.objetUrl(path);
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(new Error("Chargeur de styles LCDP indisponible.")); };
      document.head.append(script);
    });
  }
  async function chargerStyles() {
    if (!styles) styles = (async () => {
      if (!window.LCDP_CSS_PROPRIETAIRES) await chargerScript("/JSBASE/chargement-css-proprietaires.js");
      const css = window.LCDP_CSS_PROPRIETAIRES;
      // Sur les pages sans index central, charger exclusivement les propriétaires utiles.
      const central = [...document.querySelectorAll('link[rel="stylesheet"]')].some(l => new URL(l.href, document.baseURI).pathname.endsWith("/lcdp-central-mobile-first.css"));
      if (!central) {
        const base = [...document.querySelectorAll('link[rel="stylesheet"]')].some(l => /\/(?:cssbase|lcdp-fondations)\.css$/.test(new URL(l.href, document.baseURI).pathname));
        if (!base) await css.chargerCssProprietaireUneFois(config.objetUrl("/CSSBASE/lcdp-fondations.css"));
        await css.chargerCssProprietaireUneFois(config.objetUrl("/CSSBASE/lcdp-box-texte.css"));
        await css.chargerCssProprietaireUneFois(config.objetUrl("/CSSBASE/lcdp-formulaire.css"));
      }
      await css.chargerCssDialogueUneFois(config.objetUrl("/CSSBASE/lcdp-boite-dialogue.css"));
    })().catch(e => { styles = null; throw e; });
    return styles;
  }
  async function fragment(path) {
    const response = await fetch(config.objetUrl(path), {cache:"no-cache", credentials:"same-origin", signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error("Objet dialogue LCDP indisponible.");
    const template = document.createElement("template");
    template.innerHTML = (await response.text()).trim();
    return template.content;
  }
  function signaler(message) {
    let note = document.getElementById("lcdp-dialogue-admin-indisponible");
    if (!note) {
      note = document.createElement("p");
      note.id = "lcdp-dialogue-admin-indisponible";
      note.className = "lcdp-box-formulaire__note";
      note.setAttribute("role", "alert");
      (document.querySelector("dialog[open]") || document.querySelector("main:not([hidden])") || document.body).prepend(note);
    }
    note.hidden = false;
    note.textContent = String(message || "Dialogue LCDP indisponible.");
  }
  async function ouvrir(type, message, options = {}) {
    const annulation = type === "saisie" ? null : false;
    if (actif) return annulation;
    actif = true;
    const precedent = document.activeElement;
    const hote = [...document.querySelectorAll("dialog[open]")].at(-1) || document.body;
    let dialogue, clavier, restauration = [];
    try {
      await chargerStyles();
      const objet = await fragment(modeles[type]);
      dialogue = objet.querySelector(type === "saisie" ? "[data-lcdp-box-dialogue-champ]" : "[data-lcdp-dialogue-reference]");
      if (!dialogue) throw new Error("Structure du dialogue LCDP incomplète.");
      let champ, formulaire, boutonAnnuler, boutonValider, boutons;
      if (type === "saisie") {
        const titre = dialogue.querySelector("[data-lcdp-dialogue-champ-title]");
        formulaire = dialogue.querySelector("[data-lcdp-dialogue-champ-form]");
        const contenu = dialogue.querySelector("[data-lcdp-dialogue-champ-content]");
        boutonAnnuler = dialogue.querySelector("[data-lcdp-dialogue-champ-cancel]");
        boutonValider = dialogue.querySelector("[data-lcdp-dialogue-champ-submit]");
        const modeleChamp = await fragment("/HTMLBASE/03-champ-formulaire.html");
        const zone = modeleChamp.querySelector("[data-lcdp-champ-control]");
        if (!titre || !formulaire || !contenu || !zone || !boutonAnnuler || !boutonValider) throw new Error("Dialogue de saisie incomplet.");
        titre.textContent = String(message || "Saisie");
        champ = document.createElement("input");
        champ.type = "text";
        champ.className = "lcdp-box-champ-formulaire__input";
        champ.setAttribute("aria-label", titre.textContent);
        champ.value = String(options.valeur ?? "");
        champ.readOnly = options.lectureSeule === true;
        zone.append(champ);
        contenu.append(modeleChamp);
        if (champ.readOnly) boutonValider.textContent = "Fermer";
        boutons = [boutonValider, boutonAnnuler];
      } else {
        const texte = dialogue.querySelector("[data-lcdp-dialogue-message]");
        const titre = dialogue.querySelector("[data-lcdp-dialogue-titre]");
        boutons = [...dialogue.querySelectorAll("[data-lcdp-dialogue-action]")];
        boutonAnnuler = boutons.find(b => b.dataset.lcdpDialogueAction === "annuler");
        boutonValider = boutons.find(b => b.dataset.lcdpDialogueAction === "confirmer");
        if (!texte || !titre || !boutons.length || (type === "question" && (!boutonAnnuler || !boutonValider))) throw new Error("Dialogue LCDP incomplet.");
        texte.textContent = String(message ?? "");
        if (options.titre) titre.textContent = options.titre;
      }
      document.getElementById("lcdp-dialogue-admin-indisponible")?.remove();
      restauration = [...hote.children].filter(e => !["SCRIPT","STYLE","LINK"].includes(e.tagName)).map(e => [e, e.inert]);
      restauration.forEach(([e]) => { e.inert = true; });
      hote.append(dialogue);
      return await new Promise(resolve => {
        let termine = false;
        const finir = valeur => { if (!termine) { termine = true; resolve(valeur); } };
        if (formulaire) {
          formulaire.addEventListener("submit", e => { e.preventDefault(); finir(champ.value); });
          boutonAnnuler.addEventListener("click", () => finir(null));
          dialogue.querySelector("[data-lcdp-dialogue-champ-close]")?.addEventListener("click", () => finir(null));
        } else {
          boutons.forEach(b => b.addEventListener("click", () => finir(b.dataset.lcdpDialogueAction !== "annuler")));
        }
        clavier = e => {
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finir(annulation); return; }
          if (e.key !== "Tab") return;
          const cibles = [...dialogue.querySelectorAll('button:not([disabled]):not([hidden]),input:not([disabled]),a[href]:not([hidden])')];
          const premier = cibles[0], dernier = cibles.at(-1);
          if (e.shiftKey && document.activeElement === premier) { e.preventDefault(); dernier?.focus(); }
          else if (!e.shiftKey && document.activeElement === dernier) { e.preventDefault(); premier?.focus(); }
        };
        dialogue.addEventListener("keydown", clavier);
        (champ || boutonAnnuler || boutons[0]).focus();
        champ?.select();
      });
    } catch (e) {
      console.error("Dialogue ADMIN :", e);
      signaler(type === "question" || type === "saisie" ? "Dialogue indisponible. Action annulée. " + String(message || "") : message);
      return annulation;
    } finally {
      if (clavier) dialogue?.removeEventListener("keydown", clavier);
      dialogue?.remove();
      restauration.forEach(([e, etat]) => { e.inert = etat; });
      if (precedent?.isConnected && !precedent.disabled) precedent.focus({preventScroll:true});
      actif = false;
    }
  }
  window.LCDP_DIALOGUES_ADMIN_MOTEUR = Object.freeze({
    confirmer: (message, options) => ouvrir("question", message, options),
    informer: (message, options) => ouvrir(options?.type === "erreur" ? "erreur" : "information", message, options),
    saisir: (message, valeur, options) => ouvrir("saisie", message, {...options, valeur})
  });
  // Chargement explicite : même API si le config.js en cache ne fournit pas encore la façade.
  window.LCDP_DIALOGUES_ADMIN ??= window.LCDP_DIALOGUES_ADMIN_MOTEUR;
})();
