(() => {
  "use strict";
  const CHEMIN = "/ESPACE-ADMIN/C_MEMBRES/Police.html";
  const onglets = [
    { key: "nav-pc", label: "NAV PC" },
    { key: "maj-mdp", label: "MAJ MDP" },
    { key: "coda-bloc", label: "CODA BLOC" },
    { key: "codr-bloc", label: "CODR BLOC" },
    { key: "sess-x", label: "SESS.X" },
    { key: "maj-iban", label: "MAJ IBAN" }
  ];
  const statut = document.getElementById("lcdp-police-statut");
  async function fragment(path) {
    const r = await fetch(window.LCDP_urlAdmin(path), { credentials: "same-origin", cache: "no-cache" });
    if (!r.ok) throw new Error("Bandeau indisponible.");
    const t = document.createElement("template");
    t.innerHTML = (await r.text()).trim();
    return t.content.cloneNode(true);
  }
  async function bandeau() {
    const slot = document.getElementById("lcdp-bandeau-slot");
    slot.replaceChildren(await fragment("/ESPACE-ADMIN/A_STRUCTURE/box-bandeau-nav-admin.html"));
    slot.querySelectorAll("[data-site-href]").forEach(el => {
      el.href = el.dataset.space === "admin" ? window.LCDP_urlAdmin(el.dataset.siteHref) : window.LCDP_urlPublic(el.dataset.siteHref);
    });
    slot.querySelectorAll("[data-site-src]").forEach(el => {
      el.src = window.LCDP_urlObjet(String(el.dataset.siteSrc || "").replace(/^\/?OBJET\/?/, "/"));
    });
  }
  async function moduleOnglets() {
    if (window.LCDP_WRAPER_ONGLETS) return;
    await new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = window.LCDP_urlObjet("/JSBASE/05-wraper-onglets.js");
      s.onload = resolve;
      s.onerror = () => reject(new Error("Navigation par onglets indisponible."));
      document.body.appendChild(s);
    });
  }
  async function initialiser() {
    if (!await window.LCDP_GUARD_ADMIN.verifierAccesPageAdmin({ path: CHEMIN })) return;
    if (window.LCDP_ADMIN_AUTORISATION?.admin?.type !== "root") return;
    document.getElementById("lcdp-main-admin").hidden = false;
    await Promise.all([
      bandeau(),
      window.LCDP_MENU_GAUCHE_ADMIN.initialiser({ slotId: "lcdp-menu-gauche-admin-slot", categorieActive: "membres" }),
      moduleOnglets()
    ]);
    const navigation = window.LCDP_WRAPER_ONGLETS.initialiser({
      racine: document.querySelector("[data-lcdp-wraper-onglets]"),
      idPrefix: "lcdp-police",
      ariaLabel: "Suivis Police",
      onglets
    });
    const zone = navigation.zones["maj-iban"];
    const description = document.createElement("p");
    description.textContent = "Modifications de l’IBAN depuis le compte membre, hors demande de DA.";
    const info = document.createElement("p");
    info.setAttribute("role", "status");
    info.textContent = "Suivi non raccordé : le journal des modifications du compte membre n’est pas encore disponible.";
    zone.append(description, info);
  }
  initialiser().catch(error => {
    console.error("Police admin :", error);
    statut.textContent = error?.message || "Page indisponible.";
    statut.setAttribute("role", "alert");
  });
})();
