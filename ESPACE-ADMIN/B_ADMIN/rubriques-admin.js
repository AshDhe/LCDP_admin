(() => {
  "use strict";

  // Catégories du damier ADMIN, avec les mêmes identifiants que /menu.
  const CATEGORIES = Object.freeze([
    { key: "admin", label: "Admin", cat: "Admin" },
    { key: "parc", label: "Parc", cat: "Parcs" },
    { key: "membre", label: "Membre", cat: "Membres" },
    { key: "coach", label: "Coach", cat: "Coachs" }
  ]);

  // Descriptions des pages vérifiées, liées à leur route et non à leur position.
  const DESCRIPTIONS = Object.freeze({
    "B_ADMIN/rubriques-admin.html": "Inventaire des positions et des fonctions des quatre damiers administratifs.",
    "B_ADMIN/ConnexionAdmin.html": "Statistiques et historique des ouvertures de session par administrateur.",
    "B_ADMIN/AffichageLegal.html": "Compteurs de consultation des pages réglementaires et contractuelles.",
    "B_ADMIN/AffichageNav.html": "Compteurs de consultation des pages de navigation publique.",
    "B_ADMIN/Messages.html": "Consultation des boîtes de messagerie et lecture des messages.",
    "B_ADMIN/SuiviAbo.html": "Synthèse des abonnements en cours et à venir par formule et type.",
    "B_ADMIN/TestsRegressions.html": "Résultats et historique des contrôles GitHub Actions des cinq espaces.",
    "B_ADMIN/listadmin.html": "Liste et gestion des comptes administrateurs ; invitation et suppression.",
    "B_ADMIN/FixCodaCodr.html": "Déblocage et redéfinition des codes de sécurité des membres.",
    "B_ADMIN/mentions-legales-admin.html": "Rédaction, prévisualisation et publication des mentions légales.",
    "B_ADMIN/reglement-club-admin.html": "Rédaction, prévisualisation et publication du règlement du club.",
    "B_ADMIN/reglement-app-admin.html": "Rédaction, prévisualisation et publication du règlement de l’application.",
    "B_ADMIN/formulaire-da-admin.html": "Édition, prévisualisation et publication du formulaire de droit d’abonnement.",
    "B_ADMIN/cgv-admin.html": "Rédaction et gestion des versions officielles des conditions générales de vente.",
    "B_ADMIN/Cle.html": "Administration des clés de parc et des bracelets membres.",
    "B_ADMIN/statut-admin.html": "Édition et publication du statut de l’association.",
    "B_ADMIN/carrousels-admin.html": "Création et gestion des carrousels d’images.",
    "B_ADMIN/bandeau-image-admin.html": "Gestion des images de la galerie et du bandeau défilant public.",
    "B_ADMIN/a-propos-admin.html": "Gestion des titres diffusés dans le bandeau À propos.",
    "B_ADMIN/faq-admin.html": "Édition et publication des FAQ publiques et membres.",
    "B_ADMIN/admin-actualite.html": "Gestion et diffusion des actualités, de leurs images et emplacements de publication.",
    "B_ADMIN/temoignages-admin.html": "Ajout et gestion des témoignages par catégorie.",
    "B_ADMIN/UploadImage.html": "Import et suivi des fichiers images dans les dossiers GitHub.",
    "B_ADMIN/ReglesAdmin.html": "Gestion des règles métier et de leurs versions actives.",
    "B_ADMIN/PrixAbo.html": "Administration des formules et des prix des abonnements.",
    "B_ADMIN/ListPoints.html": "Gestion des événements de points.",
    "B_ADMIN/CalculPoints.html": "Calcul manuel des points et des seuils de référence.",
    "C_MEMBRES/pages-vues.html": "Page réservée aux pages vues, sans contenu fonctionnel à ce stade.",
    "C_MEMBRES/inscrit.html": "Consultation de la liste des membres inscrits.",
    "C_MEMBRES/SuiviDA.html": "Suivi des droits d’abonnement des membres.",
    "C_MEMBRES/invitations-membres.html": "Consultation des invitations envoyées et des filleuls.",
    "C_MEMBRES/SuiviPaiements.html": "Contrôle des paiements Stripe, confirmations et incidents Supabase.",
    "C_MEMBRES/VentesAbo.html": "Synthèse mensuelle et annuelle des ventes d’abonnements par formule.",
    "C_MEMBRES/VentesAbo.html?vue=quantites": "Volumes mensuels et annuels des abonnements vendus, par formule.",
    "C_MEMBRES/VentesAbo.html?vue=euros": "Montants mensuels et annuels des ventes d’abonnements, par formule.",
    "C_MEMBRES/Majorite.html": "Consultation des statuts de majorité des membres inscrits.",
    "C_MEMBRES/SuiviDFA.html": "Suivi des dotations financières annuelles individuelles et de leurs incidents.",
    "C_MEMBRES/Boutique.html": "Création et gestion des articles, prix, photos et publication en boutique.",
    "C_MEMBRES/Remboursements.html": "Suivi des remboursements à effectuer et des règlements Stripe ou manuels.",
    "C_MEMBRES/Resiliations.html": "Suivi des demandes de résiliation, décisions, échéances et remboursements.",
    "C_MEMBRES/ConnexionsMembres.html": "Statistiques et historique des connexions authentifiées des membres.",
    "C_MEMBRES/AffichageInscription.html": "Compteurs de consultation des pages du parcours d’inscription.",
    "C_MEMBRES/AffichageMonCompte.html": "Compteurs de consultation des pages de l’espace Mon compte.",
    "C_MEMBRES/AffichageVTABO.html": "Compteurs de consultation des étapes du parcours de vente d’abonnement.",
    "C_MEMBRES/AffichageInvitation.html": "Compteurs de consultation des pages du parcours d’invitation.",
    "C_MEMBRES/AffichageCLE.html": "Compteurs de consultation de la page Ma clé du parc.",
    "C_MEMBRES/Origine.html": "Suivi du premier département renseigné par les membres.",
    "C_MEMBRES/Police.html": "Suivi administratif de comportements spécifiques des membres.",
    "C_MEMBRES/MembreBienfaiteur.html": "Gestion des bienfaiteurs, codes de souscription et suivi du droit d’abonnement.",
    "C_MEMBRES/Benevolat.html": "Programmation et suivi des journées de bénévolat dans les parcs.",
    "C_MEMBRES/suspension-membres.html": "Consultation des suspensions de membres.",
    "B_PARCS/statutparc.html": "Consultation et gestion du référentiel des parcs.",
    "B_PARCS/photosparc.html": "Contrôle des fichiers images des parcs.",
    "B_PARCS/CarteParc.html": "Consultation de la carte administrative des parcs.",
    "B_PARCS/CardParc.html": "Contrôle des cartes de présentation des parcs par département.",
    "B_PARCS/FicheParc.html": "Liste des parcs et consultation de leurs fiches.",
    "B_PARCS/FrequentationParc.html": "Synthèse mensuelle des réservations et des passages enregistrés par parc.",
    "B_PARCS/PlanningParc.html": "Consultation des plannings et ouvertures des parcs.",
    "B_PARCS/ResponsablesParc.html": "Liste et consultation des fiches des responsables de parc.",
    "B_PARCS/SignatureParc.html": "Suivi des signatures, révisions et archives des conventions de parc.",
    "B_PARCS/ConnexionsParc.html": "Statistiques et historique des connexions des responsables de parc.",
    "B_PARCS/DeclarationsParc.html": "Suivi des réclamations, sinistres et transmissions par e-mail.",
    "B_PARCS/conditions-utilisation-parc-admin.html": "Édition et publication des conditions d’utilisation.",
    "B_PARCS/NouveauParc.html": "Création progressive de nouvelles fiches de parc.",
    "B_PARCS/MiseAJourParc.html": "Mise à jour des fiches de parc et aperçu de leur présentation publique.",
    "B_PARCS/AccesDetail.html": "Édition des accès, parcours et règlements associés aux parcs.",
    "B_PARCS/convention-cg-admin.html": "Édition, publication et suivi de l’acceptation des conditions générales des conventions.",
    "B_PARCS/convention-cp-admin.html": "Édition et suivi des conditions particulières des conventions par membre parc.",
    "B_PARCS/convention-annexes-admin.html": "Édition et publication des annexes des conventions.",
    "B_PARCS/TexteParc.html": "Inventaire des textes de présentation des parcs.",
    "B_PARCS/ImagParc.html": "Inventaire des images de présentation des parcs.",
    "B_PARCS/AccesParc.html": "Inventaire des informations d’accès aux parcs.",
    "B_PARCS/InvitationsMensuelles.html": "Nombre d’invitations envoyées par membre et par mois.",
    "B_PARCS/planning-parc.html": "Définition de la trame d’ouverture et modifications des mois du planning d’un parc.",
    "B_PARCS/accueil-ia.html": "Préparation par dictée des boosts de capacité et des privatisations d’un parc.",
    "D_COACHS/InscritsCoachs.html": "Consultation des fiches des coachs inscrits.",
    "D_COACHS/InvitationsCoachs.html": "Suivi de l’origine des comptes coachs et des données d’invitation disponibles.",
    "D_COACHS/VentesAboCoachs.html": "Suivi prévu des ventes d’abonnements Coach ; données de vente non identifiées.",
    "D_COACHS/VentesAboCoachs.html?vue=quantites": "Suivi prévu des volumes de ventes Coach ; données non identifiées.",
    "D_COACHS/VentesAboCoachs.html?vue=euros": "Suivi prévu des montants de ventes Coach ; données non identifiées.",
    "D_COACHS/SuiviPaiementsCoachs.html": "Consultation des écritures comptables liées aux coachs et contrôle Stripe.",
    "D_COACHS/BoutiqueCoachs.html": "Rubrique prévue pour le catalogue et les commandes Coach, sans interface de gestion à ce jour.",
    "D_COACHS/DemandesCoachs.html": "Suivi des demandes de contact et d’inscription Coach.",
    "D_COACHS/PlanningCoach.html": "Emplacement dédié au planning Coach ; aucun contenu fonctionnel défini.",
    "D_COACHS/ConnexionsCoachs.html": "Statistiques et historique des connexions authentifiées des coachs.",
    "D_COACHS/InviteCoach.html": "Emplacement dédié à l’invité Coach ; aucun contenu fonctionnel défini."
  });

  function urlAdmin(path) {
    const config = window.SITE_CONFIG || {};
    return typeof config.adminUrl === "function" ? config.adminUrl(path) : path;
  }

  function urlObjet(path) {
    const config = window.SITE_CONFIG || {};
    return typeof config.objetUrl === "function" ? config.objetUrl(path) : path;
  }

  async function fragment(url, libelle) {
    const response = await fetch(url, {
      credentials: "same-origin",
      cache: "no-cache"
    });
    if (!response.ok) throw new Error(libelle + " indisponible.");
    const template = document.createElement("template");
    template.innerHTML = (await response.text()).trim();
    return template.content.cloneNode(true);
  }

  async function script(path) {
    const src = path.startsWith("/JSBASE/") ? urlObjet(path) : urlAdmin(path);
    const existing = [...document.scripts].find(el => el.src === src);
    if (existing) return;
    await new Promise((resolve, reject) => {
      const element = document.createElement("script");
      element.src = src;
      element.onload = resolve;
      element.onerror = () => reject(new Error("Script indisponible : " + path));
      document.body.appendChild(element);
    });
  }

  async function afficherBandeau() {
    return window.LCDP_GABARIT_ADMIN.initialiserBandeauAdmin();
  }

  async function afficherMenu() {
    const module = window.LCDP_MENU_GAUCHE_ADMIN;
    if (!module?.initialiser) throw new Error("Menu latéral admin indisponible.");
    await module.initialiser({
      slotId: "lcdp-menu-gauche-admin-slot",
      categorieActive: "admin"
    });
  }

  function afficherStatut(message, erreur = false) {
    const p = document.getElementById("lcdp-rubriques-statut");
    p.textContent = message || "";
    p.hidden = !message;
    p.setAttribute("role", erreur ? "alert" : "status");
  }

  async function chargerRubriques() {
    const cfg = window.SITE_CONFIG || {};
    const base = String(cfg.workerAdminDataUrl || cfg.WORKER_ADMIN_DATA_URL ||
      window.ADMIN_CONFIG?.API_ADMIN_DATA || "").replace(/\/+$/, "");
    if (!base) throw new Error("Service du menu admin non configuré.");
    const response = await fetch(base + "/menu", {
      credentials: "include",
      cache: "no-store",
      headers: { Accept: "application/json" }
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.success !== true || !Array.isArray(data.buttons) || !Array.isArray(data.slots)) {
      throw new Error(data?.message || "Impossible de récupérer les rubriques du menu.");
    }
    return data;
  }

  function descriptionRubrique(href) {
    const route = String(href || "").split("#")[0];
    const prefixe = "/ESPACE-ADMIN/";
    if (!route.startsWith(prefixe)) return "Description non renseignée.";
    const relatif = route.slice(prefixe.length);
    const chemin = relatif.split("?")[0];
    if (Object.hasOwn(DESCRIPTIONS, relatif)) return DESCRIPTIONS[relatif];
    if (Object.hasOwn(DESCRIPTIONS, chemin)) return DESCRIPTIONS[chemin];
    return "Description non renseignée.";
  }

  function rubriquesPour(cat, menu) {
    // Comme le damier d'accueil, l'inventaire lit les slots effectifs du serveur,
    // et non les positions brutes des boutons avant les réagencements.
    return Array.from({ length: 48 }, (_, index) => {
      const position = index + 1;
      const slot = menu.slots.find(item => item?.cat === cat && Number(item.position) === position);
      if (slot?.disponible === true) {
        const label = (Array.isArray(slot.label) ? slot.label.join(" ") : String(slot.label || "")).trim();
        if (label) return { position, label, description: descriptionRubrique(slot.href) };
      }
      // Le serveur peut masquer une rubrique configurée selon le profil.
      // Ne pas faire passer une restriction d'accès pour un emplacement libre.
      if (slot?.disponible === false && /profil|autorisée/i.test(String(slot.message || ""))) {
        return { position, label: "Rubrique non accessible", description: "Non accessible avec le profil actuel ou non autorisée." };
      }
      return { position, label: "", description: "" };
    });
  }

  function estSlotOrange(cat, position) {
    // Les slots Membres 33 et 34 restent verts même avec le seuil précédent en cache.
    if (cat === "Membres" && Number(position) >= 33 && Number(position) <= 34) return false;
    const regle = window.LCDP_MENU_GAUCHE_ADMIN?.estSlotOrange;
    if (typeof regle === "function") return regle(cat, position);
    // Compatibilité avec un menu JavaScript antérieur conservé en cache.
    const premierOrange = { Admin: 17, Parcs: 25, Membres: 35, Coachs: 25 };
    return Number(position) >= (premierOrange[cat] ?? Infinity);
  }

  function construireListe(cat, positions) {
    const cadre = document.createElement("div");
    cadre.className = "lcdp-table-lecture-admin";
    const table = document.createElement("table");
    table.className = "lcdp-table-lecture-admin__table";
    const head = document.createElement("thead");
    const tr = document.createElement("tr");
    ["Couleur", "N°", "Rubrique", "Description fonctionnelle"].forEach(texte => {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = texte;
      tr.appendChild(th);
    });
    head.appendChild(tr);
    const body = document.createElement("tbody");
    positions.forEach(item => {
      const line = document.createElement("tr");
      const couleur = document.createElement("td");
      const orange = estSlotOrange(cat, item.position);
      const picto = document.createElement("span");
      picto.textContent = orange ? "🟠" : "🟢";
      picto.setAttribute("role", "img");
      picto.setAttribute("aria-label", orange ? "Orange" : "Vert");
      picto.title = orange ? "Orange" : "Vert";
      couleur.appendChild(picto);
      const position = document.createElement("td");
      position.textContent = String(item.position);
      const nom = document.createElement("td");
      nom.textContent = item.label;
      const description = document.createElement("td");
      description.textContent = item.description;
      line.append(couleur, position, nom, description);
      body.appendChild(line);
    });
    table.append(head, body);
    const scroll = document.createElement("div");
    scroll.className = "lcdp-table-lecture-admin__scroll";
    scroll.appendChild(table);
    cadre.appendChild(scroll);
    return cadre;
  }

  function afficherCategorie(zone, cat, menu) {
    const items = rubriquesPour(cat, menu);
    zone.replaceChildren(construireListe(cat, items));
  }

  async function afficherRubriques() {
    await script("/JSBASE/05-wraper-onglets.js");
    const module = window.LCDP_WRAPER_ONGLETS;
    if (typeof module?.initialiser !== "function") {
      throw new Error("Navigation par onglets indisponible.");
    }
    const onglets = module.initialiser({
      racine: document.querySelector("[data-lcdp-wraper-onglets]"),
      idPrefix: "lcdp-rubriques-admin",
      ariaLabel: "Sous-espaces de l'administration",
      onglets: CATEGORIES.map(({ key, label }) => ({ key, label }))
    });
    // Les quatre onglets restent présents, même si le service est indisponible.
    const menu = await chargerRubriques();
    CATEGORIES.forEach(item => {
      afficherCategorie(onglets.zones[item.key], item.cat, menu);
    });
    afficherStatut("");
  }

  async function initialiserPage() {
    const gardien = window.LCDP_GUARD_ADMIN;
    if (!gardien?.verifierAccesPageAdmin) {
      throw new Error("Contrôle d'accès admin indisponible.");
    }
    if (!await gardien.verifierAccesPageAdmin()) return;

    document.getElementById("lcdp-main-admin").hidden = false;
    const resultats = await Promise.allSettled([
      afficherBandeau(),
      afficherMenu(),
      afficherRubriques()
    ]);
    const erreurs = resultats.filter(x => x.status === "rejected")
      .map(x => x.reason?.message || "Composant indisponible.");
    if (erreurs.length) afficherStatut(erreurs.join(" ; "), true);
  }

  initialiserPage().catch(error => {
    console.error("Erreur Rubriques :", error);
    const main = document.getElementById("lcdp-main-admin");
    if (main) main.hidden = false;
    afficherStatut(error?.message || "Rubriques indisponibles.", true);
  });
})();
