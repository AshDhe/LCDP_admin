(() => {
  "use strict";

  const CATEGORIES = Object.freeze([
    Object.freeze({
      id: "admin",
      label: "Admin",
      cat: "Admin",
      fallback: "Admin"
    }),
    Object.freeze({
      id: "parcs",
      label: "Parcs",
      cat: "Parcs",
      fallback: "Parc"
    }),
    Object.freeze({
      id: "membres",
      label: "Membres",
      cat: "Membres",
      fallback: "Membres"
    }),
    Object.freeze({
      id: "coachs",
      label: "Coach",
      cat: "Coachs",
      fallback: "Coach"
    })
  ]);

  // Limites de couleur du damier, partagées avec l’inventaire des rubriques.
  const PREMIER_ORANGE = Object.freeze({ Admin: 17, Parcs: 25, Membres: 35, Coachs: 25 });

  function estSlotOrange(cat, position) {
    return Number(position) >= (PREMIER_ORANGE[cat] ?? Infinity);
  }

  function adminUrl(path) {
    const config = window.SITE_CONFIG || {};

    if (typeof config.adminUrl === "function") {
      return config.adminUrl(path);
    }

    return path;
  }

  function objetUrl(path) {
    const config = window.SITE_CONFIG || {};

    if (typeof config.objetUrl === "function") {
      return config.objetUrl(path);
    }

    return path;
  }

  async function chargerFragment(url, libelle) {
    const response = await fetch(url, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-cache"
    });

    if (!response.ok) {
      throw new Error(libelle + " introuvable.");
    }

    const template = document.createElement("template");
    template.innerHTML = (await response.text()).trim();

    return template.content.cloneNode(true);
  }

  const preparations = new WeakMap();
  const rendus = new WeakMap();

  function preparer(options = {}) {
    const slot = document.getElementById(String(options.slotId || ""));
    if (!slot) return Promise.reject(new Error("Slot du menu gauche admin introuvable."));
    if (preparations.has(slot)) return preparations.get(slot);
    const travail = (async () => {
      const [menuGauche, menuBouton] = await Promise.all([
        chargerFragment(adminUrl("/ESPACE-ADMIN/A_STRUCTURE/menu-gauche-admin.html"), "Menu gauche admin"),
        chargerFragment(objetUrl("/HTMLBASE/02-menu-bouton.html"), "Menu bouton générique")
      ]);
      slot.replaceChildren(menuGauche);
      const emplacement = slot.querySelector("[data-lcdp-menu-gauche-admin-slot]");
      if (!emplacement) throw new Error("Structure du menu gauche admin incomplète.");
      emplacement.appendChild(menuBouton);
      const nav = emplacement.querySelector("[data-lcdp-box-menu-bouton]");
      const liste = emplacement.querySelector("[data-lcdp-menu-bouton-list]");
      if (!nav || !liste) throw new Error("Objet 02-box-menu-bouton incomplet.");
      nav.setAttribute("aria-label", "Catégories de l’espace admin");
      return {nav, liste};
    })().catch(error => { preparations.delete(slot); throw error; });
    preparations.set(slot, travail);
    return travail;
  }

  async function initialiser(options = {}) {
    const slot = document.getElementById(String(options.slotId || ""));
    const categorieActive = String(options.categorieActive || "");
    const {liste} = await preparer(options);
    if (!rendus.has(slot)) {
      rendus.set(slot, CATEGORIES.map(categorie => {
        const lien = document.createElement("a");
        lien.className = "lcdp-button lcdp-button-primary";
        lien.textContent = categorie.label;
        lien.href = adminUrl("/ESPACE-ADMIN/accueil-admin.html?categorie=" + encodeURIComponent(categorie.id));
        liste.appendChild(lien);
        return {id: categorie.id, lien};
      }));
    }
    for (const {id, lien} of rendus.get(slot)) {
      const active = id === categorieActive;
      lien.classList.remove("lcdp-button-primary", "lcdp-button-orange");
      lien.classList.add(active ? "lcdp-button-orange" : "lcdp-button-primary");
      if (active) lien.setAttribute("aria-current", "page");
      else lien.removeAttribute("aria-current");
    }
    return true;
  }

  function getCategories() {
    return CATEGORIES.map((categorie) => ({ ...categorie }));
  }

  window.LCDP_MENU_GAUCHE_ADMIN = Object.freeze({
    preparer,
    initialiser,
    getCategories,
    estSlotOrange
  });
})();
