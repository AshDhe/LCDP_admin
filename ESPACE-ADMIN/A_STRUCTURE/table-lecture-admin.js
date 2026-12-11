(() => {
  "use strict";

  const DELAI_FILTRAGE_MS = 350;
  const TAILLE_PAGE_DEFAUT = 100;
  const CONTROLEURS = new Map();

  // Une seule barre horizontale, au-dessus des en-têtes du tableau.
  // Le tableau conserve son défilement natif (tactile et clavier).
  function initialiserDefilementHorizontal(scroll) {
    const haut = document.createElement("div");
    const espace = document.createElement("div");
    haut.className = "lcdp-table-lecture-admin__scroll-top";
    haut.setAttribute("role", "region");
    haut.setAttribute("aria-label", "Défilement horizontal du tableau");
    haut.tabIndex = 0;
    haut.hidden = true;
    espace.className = "lcdp-table-lecture-admin__scroll-spacer";
    espace.setAttribute("aria-hidden", "true");
    haut.appendChild(espace);
    scroll.before(haut);

    // En cas de CSS ancien ou absent, conserver la barre native.
    if (window.getComputedStyle(haut).overflowX !== "scroll") {
      haut.remove();
      return { actualiser() {}, detruire() {} };
    }

    scroll.classList.add("lcdp-table-lecture-admin__scroll--haut");

    function actualiser() {
      const largeurVisible = scroll.clientWidth;
      const excedent = scroll.scrollWidth - largeurVisible;
      haut.hidden = scroll.hidden || largeurVisible === 0 || excedent <= 0;
      if (haut.hidden) return;
      espace.style.width = (haut.clientWidth + excedent) + "px";
      if (haut.scrollLeft !== scroll.scrollLeft) haut.scrollLeft = scroll.scrollLeft;
    }

    function depuisHaut() {
      if (!haut.hidden && scroll.scrollLeft !== haut.scrollLeft) {
        scroll.scrollLeft = haut.scrollLeft;
      }
    }

    function depuisTableau() {
      if (!haut.hidden && haut.scrollLeft !== scroll.scrollLeft) {
        haut.scrollLeft = scroll.scrollLeft;
      }
    }

    haut.addEventListener("scroll", depuisHaut, { passive: true });
    scroll.addEventListener("scroll", depuisTableau, { passive: true });
    window.addEventListener("resize", actualiser, { passive: true });

    // Surveille notamment les onglets masqués puis réaffichés et les colonnes redimensionnées.
    const observateur = typeof ResizeObserver === "function"
      ? new ResizeObserver(actualiser) : null;
    if (observateur) {
      observateur.observe(scroll);
      const table = scroll.querySelector("table");
      if (table) observateur.observe(table);
    }

    actualiser();
    return {
      actualiser,
      detruire() {
        observateur?.disconnect();
        window.removeEventListener("resize", actualiser);
        haut.removeEventListener("scroll", depuisHaut);
        scroll.removeEventListener("scroll", depuisTableau);
        scroll.classList.remove("lcdp-table-lecture-admin__scroll--haut");
        haut.remove();
      }
    };
  }

  async function initialiser(options = {}) {
    const slotId = String(options.slotId || "");
    const endpoint = nettoyerBaseUrl(options.endpoint);
    const resource = String(options.resource || "").trim();
    const interactiveColumns = new Set(
      Array.isArray(options.interactiveColumns)
        ? options.interactiveColumns
            .map((value) => String(value || "").trim())
            .filter(Boolean)
        : []
    );
    const onCellActivate =
      typeof options.onCellActivate === "function"
        ? options.onCellActivate
        : null;
    const interactiveLabel = String(
      options.interactiveLabel ||
      "Ouvrir la fiche du parc"
    ).trim();
    const interactiveLabels =
      options.interactiveLabels &&
      typeof options.interactiveLabels === "object"
        ? { ...options.interactiveLabels }
        : {};
    const initialFilters =
      options.initialFilters &&
      typeof options.initialFilters === "object"
        ? Object.fromEntries(
            Object.entries(options.initialFilters)
              .map(([key, value]) => [
                String(key || "").trim(),
                String(value ?? "").trim()
              ])
              .filter(([key]) => Boolean(key))
          )
        : {};
    const filterOptions = normaliserOptionsFiltres(
      options.filterOptions
    );
    const multiSelectFilters = new Set(Array.isArray(options.multiSelectFilterColumns)
      ? options.multiSelectFilterColumns.map(String) : []);
    const colonnesSansFiltre = new Set(
      Array.isArray(options.hiddenFilterColumns) ? options.hiddenFilterColumns.map(String) : []
    );
    const choixMulti = new Map();
    const cleSession = typeof options.sessionStateKey === "string"
      ? options.sessionStateKey.trim() : "";
    let etatMemorise = {};
    if (cleSession) {
      try {
        const donnees = JSON.parse(window.sessionStorage.getItem(cleSession) || "{}");
        if (donnees && typeof donnees === "object" && !Array.isArray(donnees)) {
          etatMemorise = donnees;
        }
      } catch (_) { /* Fonctionne aussi sans stockage de session. */ }
    }
    const colonnesSansTri = new Set(
      Array.isArray(options.hiddenSortColumns) ? options.hiddenSortColumns.map(String) : []
    );
    const ordreStockage = options.reorderableColumns === true
      ? "lcdp-admin-columns:" + resource : null;
    let ordreColonnes = [];
    if (ordreStockage) {
      try {
        const memorise = JSON.parse(window.localStorage.getItem(ordreStockage) || "[]");
        if (Array.isArray(memorise)) ordreColonnes = memorise.filter(x => typeof x === "string");
      } catch (_) { /* Le tableau reste utilisable sans stockage local. */ }
    }
    const initialSortKey = String(
      options.initialSortKey || ""
    ).trim();
    const initialSortDirection =
      String(options.initialSortDirection || "asc")
        .trim()
        .toLowerCase() === "desc"
        ? "desc"
        : "asc";

    const slot = document.getElementById(slotId);

    if (!slot) {
      throw new Error("Slot de table admin introuvable.");
    }

    if (!endpoint) {
      throw new Error("Endpoint admin data manquant.");
    }

    if (!resource) {
      throw new Error("Code ressource admin manquant.");
    }

    const loading = slot.querySelector(
      "[data-lcdp-table-lecture-admin-loading]"
    );

    const scroll = slot.querySelector(
      "[data-lcdp-table-lecture-admin-scroll]"
    );

    const head = slot.querySelector(
      "[data-lcdp-table-lecture-admin-head]"
    );

    const sortsRow = slot.querySelector(
      "[data-lcdp-table-lecture-admin-sorts]"
    );

    const filtersRow = slot.querySelector(
      "[data-lcdp-table-lecture-admin-filters]"
    );

    const body = slot.querySelector(
      "[data-lcdp-table-lecture-admin-body]"
    );

    const empty = slot.querySelector(
      "[data-lcdp-table-lecture-admin-empty]"
    );

    const errorBox = slot.querySelector(
      "[data-lcdp-table-lecture-admin-error]"
    );

    const pagination = slot.querySelector(
      "[data-lcdp-table-lecture-admin-pagination]"
    );

    const paginationInfo = slot.querySelector(
      "[data-lcdp-table-lecture-admin-pagination-info]"
    );

    const paginationPage = slot.querySelector(
      "[data-lcdp-table-lecture-admin-page]"
    );

    const boutonPrecedent = slot.querySelector(
      "[data-lcdp-table-lecture-admin-previous]"
    );

    const boutonSuivant = slot.querySelector(
      "[data-lcdp-table-lecture-admin-next]"
    );

    if (
      !scroll ||
      !head ||
      !sortsRow ||
      !filtersRow ||
      !body ||
      !empty ||
      !errorBox ||
      !pagination ||
      !paginationInfo ||
      !paginationPage ||
      !boutonPrecedent ||
      !boutonSuivant
    ) {
      throw new Error("Structure de table admin incomplète.");
    }

    CONTROLEURS.get(slotId)?.detruireDefilement?.();
    const defilement = initialiserDefilementHorizontal(scroll);

    const etat = {
      columns: [],
      filters: {
        ...initialFilters,
        ...(etatMemorise.filters && typeof etatMemorise.filters === "object"
          && !Array.isArray(etatMemorise.filters)
          ? Object.fromEntries(Object.entries(etatMemorise.filters)
              .filter(([cle, valeur]) => typeof cle === "string" && typeof valeur === "string"))
          : {})
      },
      sortKey: typeof etatMemorise.sortKey === "string"
        ? etatMemorise.sortKey : initialSortKey,
      sortDirection: etatMemorise.sortDirection === "asc" || etatMemorise.sortDirection === "desc"
        ? etatMemorise.sortDirection : initialSortDirection,
      filtreTimer: null,
      structureRendue: false,
      limit: normaliserTaillePage(options.pageSize),
      offset: Number.isInteger(etatMemorise.offset) && etatMemorise.offset >= 0
        ? etatMemorise.offset : 0,
      total: 0,
      chargement: false
    };

    // Un ancien filtre mémorisé ne doit pas continuer d'agir après retrait du contrôle.
    for (const cle of colonnesSansFiltre) delete etat.filters[cle];

    function memoriserEtat() {
      if (!cleSession) return;
      try {
        window.sessionStorage.setItem(cleSession, JSON.stringify({
          filters: etat.filters,
          sortKey: etat.sortKey,
          sortDirection: etat.sortDirection,
          offset: etat.offset
        }));
      } catch (_) { /* Stockage indisponible : la table reste fonctionnelle. */ }
    }

    if (loading) {
      loading.hidden = true;
      loading.setAttribute("aria-hidden", "true");
    }

    async function chargerDonnees() {
      if (etat.chargement) {
        etat.rechargementDemande = true;
        return false;
      }

      etat.chargement = true;
      boutonPrecedent.disabled = true;
      boutonSuivant.disabled = true;

      try {
        errorBox.hidden = true;

        const requestUrl = new URL(endpoint + "/read");

        requestUrl.searchParams.set("resource", resource);
        requestUrl.searchParams.set("limit", String(etat.limit));
        requestUrl.searchParams.set("offset", String(etat.offset));

        if (etat.sortKey) {
          requestUrl.searchParams.set("sort", etat.sortKey);
          requestUrl.searchParams.set(
            "direction",
            etat.sortDirection === "desc" ? "desc" : "asc"
          );
        }

        Object.entries(etat.filters).forEach(([key, value]) => {
          const texte = String(value || "").trim();

          if (texte) {
            requestUrl.searchParams.set("filter_" + key, texte);
          }
        });

        // Paramètres contextuels propres à la page (mois, ouvertures, etc.).
        const paramsSupplementaires = typeof options.extraParams === "function"
          ? options.extraParams()
          : (options.extraParams || {});
        for (const [cle, valeur] of Object.entries(paramsSupplementaires || {})) {
          if (valeur !== null && valeur !== undefined && String(valeur) !== "") {
            requestUrl.searchParams.set(cle, String(valeur));
          }
        }

        const response = await fetch(requestUrl.toString(), {
          method: "GET",
          credentials: "include",
          cache: "no-store",
          headers: {
            Accept: "application/json"
          }
        });

        const data = await response.json().catch(() => null);

        if (response.status === 401) {
          redirigerConnexion();
          return false;
        }

        if (response.status === 403) {
          throw new Error(
            data?.message ||
            "Permission administrateur insuffisante."
          );
        }

        if (!response.ok || !data || data.success !== true) {
          throw new Error(
            data?.message ||
            data?.detail ||
            "Impossible de charger les données."
          );
        }

        const columnLabels = options.columnLabels &&
          typeof options.columnLabels === "object"
            ? options.columnLabels
            : {};
        const columnsSource = Array.isArray(data.columns)
          ? data.columns.map((column) => {
              const renommee = Object.prototype.hasOwnProperty.call(columnLabels, column.key)
                ? { ...column, label: String(columnLabels[column.key]) }
                : column;
              return colonnesSansFiltre.has(column.key)
                ? { ...renommee, filterable: false }
                : renommee;
            })
          : [];
        const columns = ordreStockage
          ? [...columnsSource].sort((a, b) => {
              const ia = ordreColonnes.indexOf(a.key);
              const ib = ordreColonnes.indexOf(b.key);
              return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib);
            })
          : columnsSource;

        const rows = Array.isArray(data.rows)
          ? data.rows
          : [];

        etat.columns = columns;
        for (const column of columns) {
          if (!multiSelectFilters.has(column.key)) continue;
          if (!choixMulti.has(column.key)) choixMulti.set(column.key, new Set());
          for (const row of rows) {
            const valeur = row?.[column.key];
            choixMulti.get(column.key).add(valeur === null || valeur === undefined || valeur === "" ? "null" : String(valeur));
          }
        }
        etat.total = normaliserEntierPositif(data.total, rows.length);
        etat.limit = normaliserEntierPositif(
          data.limit,
          etat.limit
        );
        etat.offset = normaliserEntierPositif(
          data.offset,
          etat.offset
        );

        if (
          etat.total > 0 &&
          rows.length === 0 &&
          etat.offset >= etat.total
        ) {
          etat.offset =
            Math.floor((etat.total - 1) / etat.limit) *
            etat.limit;
          etat.chargement = false;
          return chargerDonnees();
        }

        if (!etat.structureRendue) {
          rendreEntete(head, columns, ordreStockage ? (cle, position) => {
            const cles = columns.map(col => col.key);
            const avant = cles.indexOf(cle);
            if (avant < 0) return;
            cles.splice(avant, 1);
            cles.splice(position, 0, cle);
            ordreColonnes = cles;
            try { window.localStorage.setItem(ordreStockage, JSON.stringify(cles)); }
            catch (_) { /* L'ordre reste actif pour cette session. */ }
            etat.structureRendue = false;
            chargerDonnees();
          } : null);
          rendreTris(
            sortsRow,
            columns,
            etat,
            chargerDonnees,
            colonnesSansTri,
            memoriserEtat
          );
          rendreFiltres(
            filtersRow,
            columns,
            etat,
            chargerDonnees,
            filterOptions,
            options,
            multiSelectFilters,
            choixMulti,
            memoriserEtat
          );
          etat.structureRendue = true;
        }

        actualiserEtatTris(sortsRow, etat);
        memoriserEtat();

        rendreLignes(
          body,
          columns,
          rows,
          interactiveColumns,
          onCellActivate,
          interactiveLabel,
          interactiveLabels
        );

        actualiserPagination(
          pagination,
          paginationInfo,
          paginationPage,
          boutonPrecedent,
          boutonSuivant,
          etat,
          rows.length
        );

        errorBox.hidden = true;
        empty.hidden = rows.length > 0;

        /*
         * Les filtres restent visibles même sans résultat.
         * Lorsque plusieurs filtres sont renseignés, ils sont transmis
         * ensemble au worker et combinés avec l'opérateur logique ET.
         */
        scroll.hidden = columns.length === 0;
        defilement.actualiser();

        return true;
      } catch (error) {
        console.error("Erreur table lecture admin :", error);

        scroll.hidden = true;
        defilement.actualiser();
        pagination.hidden = true;
        empty.hidden = true;
        errorBox.textContent = String(
          error?.message || error || "Erreur de chargement."
        );
        errorBox.hidden = false;

        return false;
      } finally {
        etat.chargement = false;
        if (etat.rechargementDemande) {
          etat.rechargementDemande = false;
          chargerDonnees();
        }
      }
    }

    boutonPrecedent.addEventListener("click", () => {
      if (etat.offset <= 0 || etat.chargement) {
        return;
      }

      etat.offset = Math.max(0, etat.offset - etat.limit);
      memoriserEtat();
      chargerDonnees();
    });

    boutonSuivant.addEventListener("click", () => {
      if (
        etat.chargement ||
        etat.offset + etat.limit >= etat.total
      ) {
        return;
      }

      etat.offset += etat.limit;
      memoriserEtat();
      chargerDonnees();
    });

    CONTROLEURS.set(slotId, {
      detruireDefilement: defilement.detruire,
      recharger: chargerDonnees,
      premierePage: () => { etat.offset = 0; memoriserEtat(); return chargerDonnees(); }
    });

    return chargerDonnees();
  }

  function rendreEntete(head, columns, deplacerColonne = null) {
    head.innerHTML = "";

    columns.forEach((column) => {
      const cellule = document.createElement("th");
      cellule.scope = "col";
      const label = String(column.label || column.key || "");
      if (deplacerColonne) {
        const titre = document.createElement("span");
        titre.textContent = label;
        const select = document.createElement("select");
        select.className = "lcdp-table-lecture-admin__column-position";
        select.setAttribute("aria-label", "Position de la colonne " + label);
        select.setAttribute("data-lcdp-tooltip", "Déplacer la colonne " + label);
        columns.forEach((_, position) => {
          const option = document.createElement("option");
          option.value = String(position);
          option.textContent = String(position + 1);
          select.appendChild(option);
        });
        select.value = String(columns.indexOf(column));
        select.addEventListener("change", () => deplacerColonne(column.key, Number(select.value)));
        cellule.append(titre, select);
      } else {
        cellule.textContent = label;
      }
      head.appendChild(cellule);
    });
  }


  function rendreTris(
    sortsRow,
    columns,
    etat,
    chargerDonnees,
    colonnesSansTri = new Set(),
    memoriserEtat = () => {}
  ) {
    sortsRow.innerHTML = "";

    columns.forEach((column) => {
      const cellule = document.createElement("th");
      const sortable = column.sortable === true && !colonnesSansTri.has(column.key);
      const label = String(column.label || column.key || "");

      cellule.scope = "col";

      if (!sortable) {
        cellule.setAttribute("aria-hidden", "true");
        sortsRow.appendChild(cellule);
        return;
      }

      const actions = document.createElement("div");
      actions.className = "lcdp-table-lecture-admin__sort-actions";

      [
        {
          direction: "asc",
          texte: "↑",
          libelle: "Classer " + label + " par ordre ascendant"
        },
        {
          direction: "desc",
          texte: "↓",
          libelle: "Classer " + label + " par ordre descendant"
        }
      ].forEach((action) => {
        const bouton = document.createElement("button");

        bouton.type = "button";
        bouton.className = "lcdp-table-lecture-admin__sort-button";
        bouton.textContent = action.texte;
        bouton.dataset.lcdpTableSortKey = String(column.key || "");
        bouton.dataset.lcdpTableSortDirection = action.direction;
        bouton.setAttribute("aria-label", action.libelle);
        bouton.setAttribute("aria-pressed", "false");
        bouton.setAttribute("data-lcdp-tooltip", action.libelle);

        bouton.addEventListener("click", () => {
          etat.sortKey = String(column.key || "");
          etat.sortDirection = action.direction;
          etat.offset = 0;
          memoriserEtat();
          actualiserEtatTris(sortsRow, etat);
          chargerDonnees();
        });

        actions.appendChild(bouton);
      });

      cellule.appendChild(actions);
      sortsRow.appendChild(cellule);
    });
  }

  function actualiserEtatTris(sortsRow, etat) {
    sortsRow
      .querySelectorAll("[data-lcdp-table-sort-key]")
      .forEach((bouton) => {
        const actif =
          bouton.dataset.lcdpTableSortKey === etat.sortKey &&
          bouton.dataset.lcdpTableSortDirection === etat.sortDirection;

        bouton.setAttribute("aria-pressed", String(actif));
      });
  }

  function rendreFiltres(
    filtersRow,
    columns,
    etat,
    chargerDonnees,
    filterOptions,
    options = {},
    multiSelectFilters = new Set(),
    choixMulti = new Map(),
    memoriserEtat = () => {}
  ) {
    filtersRow.innerHTML = "";

    columns.forEach((column) => {
      const cellule = document.createElement("th");
      const filterable = column.filterable === true;

      cellule.scope = "col";

      if (!filterable) {
        cellule.setAttribute("aria-hidden", "true");
        filtersRow.appendChild(cellule);
        return;
      }

      const label = String(column.label || column.key || "");
      if (multiSelectFilters.has(column.key)) {
        const valeurs = choixMulti.get(column.key) || new Set();
        const flottant = options.floatingMulti === true && typeof HTMLElement !== "undefined" && typeof HTMLElement.prototype.showPopover === "function";
        cellule.appendChild(flottant
          ? creerFiltreFlottant(column, etat, chargerDonnees, valeurs, memoriserEtat)
          : creerFiltreMultiselection(column, etat, chargerDonnees, valeurs, memoriserEtat, options.lazyMulti===true));
        filtersRow.appendChild(cellule);
        return;
      }
      const choix = filterOptions.get(
        String(column.key || "")
      );
      const controle = choix
        ? creerFiltreListe(label, choix)
        : estColonneBooleenne(column)
          ? creerFiltreBooleen(label)
          : creerFiltreStandard(column, label);

      controle.value = String(
        etat.filters[column.key] || ""
      );

      controle.addEventListener(
        controle.tagName === "SELECT" ? "change" : "input",
        () => {
          etat.filters[column.key] = controle.value;
          etat.offset = 0;
          memoriserEtat();
          if (typeof options.onFiltersChange === "function") {
            options.onFiltersChange({ ...etat.filters });
          }

          window.clearTimeout(etat.filtreTimer);

          etat.filtreTimer = window.setTimeout(() => {
            chargerDonnees();
          }, DELAI_FILTRAGE_MS);
        }
      );

      const ouvrir = options.filterOpeners?.[column.key];
      if (typeof ouvrir === "function") {
        controle.readOnly = true;
        controle.type = "text";
        const multiple = (options.multipleFilterColumns || []).includes(column.key);
        controle.placeholder = multiple ? "Ajouter un département" : "Choisir un département";
        const selection = document.createElement("div");
        const codes = () => [...new Set(String(controle.value || "").split(",").map(x => x.trim()).filter(Boolean))];
        const rendreSelection = () => {
          selection.replaceChildren();
          if (!multiple) return;
          codes().forEach(code => {
            const retirer = document.createElement("button");
            retirer.type = "button";
            retirer.className = "lcdp-table-lecture-admin__pagination-button";
            retirer.textContent = code + " ×";
            retirer.setAttribute("aria-label", "Retirer le département " + code);
            retirer.addEventListener("click", () => {
              controle.value = codes().filter(x => x !== code).join(",");
              rendreSelection();
              controle.dispatchEvent(new Event("input"));
            });
            selection.appendChild(retirer);
          });
        };
        const choisir = async () => {
          try {
            const valeur = await ouvrir(controle.value);
            if (valeur === null || valeur === undefined) return;
            const nouvelleValeur = multiple
              ? [...new Set([...codes(), String(valeur)])].join(",")
              : String(valeur);
            if (nouvelleValeur === controle.value) return;
            controle.value = nouvelleValeur;
            rendreSelection();
            controle.dispatchEvent(new Event("input"));
          } catch (error) {
            await window.LCDP_DIALOGUES_ADMIN.informer(error?.message || "Impossible d’ouvrir le filtre.");
          }
        };
        if (multiple) {
          controle.type = "hidden";
          controle.hidden = true;
          controle.className = "";
          const ajouter = document.createElement("button");
          ajouter.type = "button";
          ajouter.className = "lcdp-table-lecture-admin__pagination-button";
          ajouter.textContent = "Ajouter un département";
          ajouter.addEventListener("click", choisir);
          cellule.appendChild(ajouter);
          cellule.appendChild(selection);
          rendreSelection();
        }
        controle.addEventListener("click", choisir);
        controle.addEventListener("keydown", event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            choisir();
          }
        });
      }
      cellule.appendChild(controle);
      filtersRow.appendChild(cellule);
    });
  }


  // Popover natif : couche supérieure, hors découpage des conteneurs défilants.
  // Les modifications sont provisoires jusqu'à Valider ; un clic extérieur les annule.
  function creerFiltreFlottant(column, etat, chargerDonnees, valeurs, memoriserEtat) {
    const conteneur=document.createElement("div");
    conteneur.className="lcdp-table-lecture-admin__multi";
    const bouton=document.createElement("button");
    bouton.type="button";bouton.className="lcdp-table-lecture-admin__multi-resume lcdp-table-lecture-admin__floating-trigger";
    const nom=String(column.label||column.key);
    bouton.setAttribute("aria-label","Filtrer "+nom);
    bouton.setAttribute("aria-expanded","false");
    const panneau=document.createElement("div");
    panneau.className="lcdp-table-lecture-admin__floating-panel";
    panneau.setAttribute("popover","auto");
    panneau.setAttribute("role","dialog");
    panneau.setAttribute("aria-label","Filtrer par "+nom);
    bouton.popoverTargetElement=panneau;
    const titre=document.createElement("h3");titre.className="lcdp-table-lecture-admin__floating-title";titre.textContent="Filtrer par "+nom;
    const chercher=document.createElement("input");chercher.type="search";chercher.placeholder="Rechercher…";chercher.className="lcdp-table-lecture-admin__floating-search";chercher.setAttribute("aria-label","Rechercher dans "+nom);
    const liste=document.createElement("div");liste.className="lcdp-table-lecture-admin__floating-options";
    const info=document.createElement("p");info.className="lcdp-table-lecture-admin__floating-info";info.setAttribute("aria-live","polite");
    const actions=document.createElement("div");actions.className="lcdp-table-lecture-admin__floating-actions";
    const effacer=document.createElement("button");effacer.type="button";effacer.className="lcdp-table-lecture-admin__floating-clear";effacer.textContent="Tout effacer";
    const valider=document.createElement("button");valider.type="button";valider.className="lcdp-button lcdp-button-primary lcdp-table-lecture-admin__floating-apply";valider.textContent="Valider";
    const selection=()=>Array.from(new Set(String(etat.filters[column.key]||"").split("|").filter(Boolean)));
    let provisoire=new Set();
    function actualiserBouton(){
      const n=selection().length;
      bouton.textContent=n?n+" choix":"Sélectionner";
      bouton.title=n?selection().join(", "):"Choisir plusieurs valeurs";
      bouton.dataset.filtreActif=String(n>0);
      bouton.setAttribute("aria-label","Filtrer "+nom+" — "+(n?n+" valeurs sélectionnées":"aucune sélection"));
    }
    const normaliser=v=>String(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("fr");
    function actualiserInfo(){const n=provisoire.size;info.textContent=n+" valeur"+(n===1?"":"s")+" sélectionnée"+(n===1?"":"s");effacer.disabled=n===0;}
    function afficher(){
      liste.replaceChildren();const q=normaliser(chercher.value.trim());
      const choix=[...new Set([...valeurs,...provisoire])].sort((a,b)=>a.localeCompare(b,"fr",{numeric:true,sensitivity:"base"}));
      const f=document.createDocumentFragment();let n=0;
      for(const v of choix){
        const libelle=v==="null"?"— (vide)":v;
        if(q&&!normaliser(libelle).includes(q))continue;
        const ligne=document.createElement("label");ligne.className="lcdp-table-lecture-admin__floating-choice";
        const box=document.createElement("input");box.type="checkbox";box.checked=provisoire.has(v);
        const texte=document.createElement("span");texte.textContent=libelle;
        box.addEventListener("change",()=>{if(box.checked)provisoire.add(v);else provisoire.delete(v);actualiserInfo();});
        ligne.append(box,texte);f.append(ligne);n++;
      }
      if(!n){const p=document.createElement("p");p.textContent="Aucune valeur.";f.append(p);}
      liste.append(f);actualiserInfo();
    }
    panneau.addEventListener("beforetoggle",e=>{
      const ouvert=e.newState==="open";bouton.setAttribute("aria-expanded",String(ouvert));
      if(ouvert){provisoire=new Set(selection());chercher.value="";afficher();}
    });
    panneau.addEventListener("toggle",e=>{if(e.newState==="open")chercher.focus({preventScroll:true});});
    chercher.addEventListener("input",afficher);
    effacer.addEventListener("click",()=>{provisoire.clear();afficher();});
    valider.addEventListener("click",()=>{
      etat.filters[column.key]=[...provisoire].join("|");etat.offset=0;
      memoriserEtat();actualiserBouton();panneau.hidePopover();bouton.focus({preventScroll:true});chargerDonnees();
    });
    actions.append(effacer,valider);panneau.append(titre,chercher,liste,info,actions);conteneur.append(bouton,panneau);actualiserBouton();return conteneur;
  }

  function creerFiltreMultiselection(column, etat, chargerDonnees, valeurs, memoriserEtat = () => {}, lazy = false) {
    const conteneur = document.createElement("details");
    conteneur.className = "lcdp-table-lecture-admin__multi";
    const resume = document.createElement("summary");
    resume.className = "lcdp-table-lecture-admin__multi-resume";
    const panneau = document.createElement("div");
    panneau.className = "lcdp-table-lecture-admin__multi-panel";
    const chercher = document.createElement("input");
    chercher.type = "search";
    chercher.placeholder = "Rechercher une valeur";
    chercher.className = "lcdp-table-lecture-admin__filter-input";
    chercher.setAttribute("aria-label", "Chercher dans " + (column.label || column.key));
    const liste = document.createElement("div");
    liste.className = "lcdp-table-lecture-admin__multi-options";
    const tout = document.createElement("button");
    tout.type = "button";
    tout.textContent = "Tout effacer";
    tout.className = "lcdp-table-lecture-admin__multi-clear";
    const valeursChoisies = new Set(String(etat.filters[column.key] || "").split("|").filter(Boolean));
    const trier = (a, b) => a.localeCompare(b, "fr", { numeric: true, sensitivity: "base" });
    const afficher = () => {
      const n = valeursChoisies.size;
      resume.textContent = n ? n + " valeur" + (n > 1 ? "s" : "") + " sélectionnée" + (n > 1 ? "s" : "") : "Sélectionner";
      resume.setAttribute("data-lcdp-tooltip", n ? [...valeursChoisies].join(", ") : "Choisir plusieurs valeurs");
      liste.replaceChildren();
      tout.disabled = n === 0;
      if(lazy&&!conteneur.open)return;
      const recherche = chercher.value.trim().toLocaleLowerCase("fr");
      const options = [...new Set([...valeurs, ...valeursChoisies])].sort(trier);
      for (const valeur of options) {
        const libelle = valeur === "null" ? "— (vide)" : valeur;
        if (recherche && !libelle.toLocaleLowerCase("fr").includes(recherche)) continue;
        const ligne = document.createElement("label");
        ligne.className = "lcdp-table-lecture-admin__multi-choice";
        const caseCocher = document.createElement("input");
        caseCocher.type = "checkbox";
        caseCocher.checked = valeursChoisies.has(valeur);
        caseCocher.addEventListener("change", () => {
          if (caseCocher.checked) valeursChoisies.add(valeur);
          else valeursChoisies.delete(valeur);
          etat.filters[column.key] = [...valeursChoisies].join("|");
          etat.offset = 0;
          memoriserEtat();
          afficher();
          chargerDonnees();
        });
        ligne.append(caseCocher, document.createTextNode(" " + libelle));
        liste.appendChild(ligne);
      }
      tout.disabled = n === 0;
    };
    chercher.addEventListener("input", afficher);
    if(lazy)conteneur.addEventListener("toggle",afficher);
    tout.addEventListener("click", () => {
      valeursChoisies.clear();
      etat.filters[column.key] = "";
      etat.offset = 0;
      memoriserEtat();
      afficher();
      chargerDonnees();
    });
    // Le panneau reste dans le flux de la cellule : ni débordement ni recouvrement
    // des lignes du tableau à l'intérieur du conteneur horizontal défilant.
    panneau.append(chercher, liste, tout);
    conteneur.append(resume, panneau);
    afficher();
    return conteneur;
  }

  function creerFiltreStandard(column, label) {
    const input = document.createElement("input");

    input.className =
      "lcdp-table-lecture-admin__filter-input";
    input.type = estColonneDate(column) ? "date" : "search";
    input.placeholder = estColonneDate(column)
      ? "AAAA-MM-JJ"
      : "Filtrer";
    input.setAttribute("aria-label", "Filtrer " + label);
    input.autocomplete = "off";

    return input;
  }

  function creerFiltreBooleen(label) {
    return creerFiltreListe(label, [
      { value: "", label: "Tous" },
      { value: "true", label: "TRUE" },
      { value: "false", label: "FALSE" }
    ]);
  }

  function creerFiltreListe(label, choix) {
    const select = document.createElement("select");

    select.className =
      "lcdp-table-lecture-admin__filter-input";
    select.setAttribute("aria-label", "Filtrer " + label);

    choix.forEach((item) => {
      const option = document.createElement("option");
      option.value = item.value;
      option.textContent = item.label;
      select.appendChild(option);
    });

    return select;
  }

  function normaliserOptionsFiltres(value) {
    const resultat = new Map();

    if (!value || typeof value !== "object") {
      return resultat;
    }

    Object.entries(value).forEach(([key, choix]) => {
      const nomColonne = String(key || "").trim();

      if (!nomColonne || !Array.isArray(choix)) {
        return;
      }

      const options = choix
        .map((item) => {
          if (!item || typeof item !== "object") {
            return null;
          }

          return {
            value: String(item.value ?? ""),
            label: String(item.label ?? item.value ?? "")
          };
        })
        .filter(Boolean);

      if (options.length > 0) {
        resultat.set(nomColonne, options);
      }
    });

    return resultat;
  }

  function rendreLignes(
    body,
    columns,
    rows,
    interactiveColumns,
    onCellActivate,
    interactiveLabel,
    interactiveLabels
  ) {
    body.innerHTML = "";

    rows.forEach((row) => {
      const ligne = document.createElement("tr");

      columns.forEach((column) => {
        const cellule = document.createElement("td");
        const valeur = row?.[column.key];
        const texte = formaterValeur(column, valeur);
        const interactive =
          interactiveColumns.has(String(column.key || "")) &&
          onCellActivate;

        if (interactive) {
          const bouton = document.createElement("button");

          bouton.type = "button";
          bouton.className =
            "lcdp-table-lecture-admin__cell-action";
          bouton.textContent = texte;
          const libelleBase = String(
            interactiveLabels?.[column.key] ||
            interactiveLabel
          ).trim();
          const libelleAction =
            libelleBase + " " + texte;

          bouton.setAttribute("data-lcdp-tooltip", libelleAction);
          bouton.setAttribute(
            "aria-label",
            libelleAction
          );

          bouton.addEventListener("click", () => {
            Promise.resolve(
              onCellActivate({
                row,
                column,
                value: valeur
              })
            ).catch((error) => {
              console.error(
                "Erreur action cellule table admin :",
                error
              );
            });
          });

          cellule.appendChild(bouton);
        } else {
          cellule.textContent = texte;
          if (column.key === "horaire" && texte !== "—") {
            cellule.setAttribute("data-lcdp-tooltip", texte);
          }
        }

        ligne.appendChild(cellule);
      });

      body.appendChild(ligne);
    });
  }

  function formaterValeur(column, valeur) {
    if (
      valeur === null ||
      valeur === undefined ||
      valeur === ""
    ) {
      return "—";
    }

    if (estColonneDate(column)) {
      const date = new Date(valeur);

      if (!Number.isNaN(date.getTime())) {
        return new Intl.DateTimeFormat("fr-CA", {
          timeZone: "Europe/Paris",
          year: "numeric",
          month: "2-digit",
          day: "2-digit"
        }).format(date);
      }
    }

    if (column.format === "pourcentage") return String(valeur) + " %";
    return String(valeur);
  }

  function estColonneDate(column) {
    const key = String(column?.key || "").toLowerCase();

    return (
      key === "date" ||
      key.startsWith("date") ||
      key.endsWith("_date") ||
      key.endsWith("date") ||
      key === "created_at" ||
      key === "updated_at" ||
      key.endsWith("_at")
    );
  }

  function estColonneBooleenne(column) {
    const key = String(column?.key || "").toLowerCase();

    return (
      key === "tiktok" ||
      key === "abbaye" ||
      key === "active" ||
      key === "actif"
    );
  }

  function actualiserPagination(
    pagination,
    paginationInfo,
    paginationPage,
    boutonPrecedent,
    boutonSuivant,
    etat,
    nombreLignes
  ) {
    if (etat.total < 1) {
      pagination.hidden = true;
      paginationInfo.textContent = "";
      paginationPage.textContent = "";
      boutonPrecedent.disabled = true;
      boutonSuivant.disabled = true;
      return;
    }

    const pageCourante =
      Math.floor(etat.offset / etat.limit) + 1;
    const totalPages = Math.max(
      1,
      Math.ceil(etat.total / etat.limit)
    );
    const debut = etat.offset + 1;
    const fin = Math.min(
      etat.offset + nombreLignes,
      etat.total
    );

    paginationInfo.textContent =
      "Résultats " +
      formaterNombre(debut) +
      " à " +
      formaterNombre(fin) +
      " sur " +
      formaterNombre(etat.total);

    paginationPage.textContent =
      "Page " +
      formaterNombre(pageCourante) +
      " sur " +
      formaterNombre(totalPages);

    boutonPrecedent.disabled = pageCourante <= 1;
    boutonSuivant.disabled = pageCourante >= totalPages;
    pagination.hidden = false;
  }

  function formaterNombre(value) {
    return new Intl.NumberFormat("fr-FR").format(
      Number(value) || 0
    );
  }

  function normaliserTaillePage(value) {
    const nombre = Number(value);

    if (!Number.isInteger(nombre)) {
      return TAILLE_PAGE_DEFAUT;
    }

    return Math.min(200, Math.max(1, nombre));
  }

  function normaliserEntierPositif(value, fallback) {
    const nombre = Number(value);

    if (!Number.isInteger(nombre) || nombre < 0) {
      return fallback;
    }

    return nombre;
  }

  function redirigerConnexion() {
    const config = window.SITE_CONFIG || {};
    const path = "/ESPACE-ADMIN/connexion-admin.html";

    if (typeof config.adminUrl === "function") {
      window.location.replace(config.adminUrl(path));
      return;
    }

    window.location.replace(path);
  }

  function nettoyerBaseUrl(value) {
    return String(value || "").replace(/\/+$/, "");
  }

  function recharger(slotId) {
    const controleur = CONTROLEURS.get(String(slotId || ""));

    if (!controleur || typeof controleur.recharger !== "function") {
      return Promise.resolve(false);
    }

    return controleur.recharger();
  }

  function premierePage(slotId) {
    const controleur = CONTROLEURS.get(slotId);
    return controleur?.premierePage ? controleur.premierePage() : Promise.resolve(false);
  }


  // Mode local pour les tableaux dont toutes les lignes sont déjà chargées.
  // Réutilise les mêmes contrôles de colonnes, tris et filtres que le mode serveur.
  function initialiserLocale(options) {
    const {head, sortsRow, filtersRow, resource, getRows, getFilteredRows, getValue, renderRows} = options;
    if(!head||!sortsRow||!filtersRow||!resource||typeof getRows!=="function"||typeof getValue!=="function"||typeof renderRows!=="function")throw Error("Table locale incomplète.");
    const table=head.closest("table");
    if(options.frozenColumns===2 && table)table.dataset.lcdpFrozenColumns="2";
    const cle="lcdp-admin-columns:"+resource;
    const scroll=options.scrollTop===true?head.closest("table")?.closest(".lcdp-table-lecture-admin__scroll"):null;
    const defilement=scroll?initialiserDefilementHorizontal(scroll):null;
    const source=options.columns.map(c=>({...c,filterable:c.filterable!==false,sortable:c.sortable!==false}));
    let ordre=[];
    try{const x=JSON.parse(window.localStorage.getItem(cle)||"[]");if(Array.isArray(x))ordre=[...new Set(x.filter(k=>source.some(c=>c.key===k)))];}catch(_){}
    const pagination=options.pagination===true?head.closest("[data-lcdp-table-lecture-admin]"):null;
    const nav=pagination?.querySelector("[data-lcdp-table-lecture-admin-pagination]");
    const info=pagination?.querySelector("[data-lcdp-table-lecture-admin-pagination-info]");
    const page=pagination?.querySelector("[data-lcdp-table-lecture-admin-page]");
    const precedent=pagination?.querySelector("[data-lcdp-table-lecture-admin-previous]");
    const suivant=pagination?.querySelector("[data-lcdp-table-lecture-admin-next]");
    const paginer=!!(nav&&info&&page&&precedent&&suivant);
    let columns=[], etat={filters:{},sortKey:"",sortDirection:"asc",offset:0,filtreTimer:null,limit:normaliserTaillePage(options.pageSize),total:0};
    const multi=new Set(source.filter(c=>c.filterable).map(c=>c.key));
    const cleVue="lcdpTableVue:"+resource;
    const vue=window.history.state?.[cleVue];
    if(paginer&&Number.isSafeInteger(vue?.offset)&&vue.offset>=0)etat.offset=vue.offset;
    function memoriserVue(){
      try{window.history.replaceState({...window.history.state,[cleVue]:{offset:etat.offset,scrollLeft:scroll?.scrollLeft||0}},"");}catch(_){}
    }
    const compte=window.LCDP_ADMIN_AUTORISATION?.admin;
    const identite=String(compte?.id||compte?.idadmin||window.LCDP_ADMIN_AUTORISATION?.sessionId||"");
    const cleFiltres=options.rememberFilters===true&&identite?"lcdp-admin-table-filtres:"+encodeURIComponent(identite)+":"+resource:"";
    if(cleFiltres){
      try{
        const saved=JSON.parse(window.localStorage.getItem(cleFiltres)||"null");
        if(saved&&typeof saved==="object"){
          for(const c of source)if(c.filterable&&typeof saved.filters?.[c.key]==="string"&&saved.filters[c.key].length<=500000)etat.filters[c.key]=saved.filters[c.key];
          if(source.some(c=>c.sortable&&c.key===saved.sortKey)){etat.sortKey=saved.sortKey;etat.sortDirection=saved.sortDirection==="desc"?"desc":"asc";}
        }
      }catch(_){}
    }
    function memoriser(){
      if(!cleFiltres)return;
      try{window.localStorage.setItem(cleFiltres,JSON.stringify({filters:etat.filters,sortKey:etat.sortKey,sortDirection:etat.sortDirection}));}catch(_){}
    }
    const cleValeur=(row,col)=>{const v=getValue(row,col.key);return v===null||v===undefined||v===""||v==="—"?"null":String(v);};
    const comparer=(a,b)=>a.localeCompare(b,"fr",{numeric:true,sensitivity:"base"});
    function rendre(){
      const lignes=(typeof getFilteredRows==="function"?getFilteredRows():getRows()).filter(row=>columns.every(col=>{
        const filtre=String(etat.filters[col.key]||"");return !filtre||filtre.split("|").includes(cleValeur(row,col));
      }));
      if(etat.sortKey){
        const c=columns.find(x=>x.key===etat.sortKey);
        if(c)lignes.sort((a,b)=>{
          const av=typeof options.sortValue==="function"?options.sortValue(a,c.key):cleValeur(a,c);
          const bv=typeof options.sortValue==="function"?options.sortValue(b,c.key):cleValeur(b,c);
          const sens=etat.sortDirection==="desc"?-1:1;
          return sens*(typeof av==="number"&&typeof bv==="number"?av-bv:comparer(String(av??""),String(bv??"")));
        });
      }
      etat.total=lignes.length;
      if(paginer&&etat.offset>=etat.total)etat.offset=Math.max(0,Math.floor((etat.total-1)/etat.limit)*etat.limit);
      const visibles=paginer?lignes.slice(etat.offset,etat.offset+etat.limit):lignes;
      actualiserEtatTris(sortsRow,etat);renderRows(visibles,columns);
      if(paginer)actualiserPagination(nav,info,page,precedent,suivant,etat,visibles.length);
      defilement?.actualiser();
      memoriserVue();
    }
    function actualiser(){
      columns=[...source].sort((a,b)=>{
        const ia=ordre.indexOf(a.key),ib=ordre.indexOf(b.key);
        return (ia<0?Infinity:ia)-(ib<0?Infinity:ib);
      });
      const choix=new Map(columns.filter(c=>c.filterable).map(c=>[c.key,new Set(getRows().map(r=>cleValeur(r,c)))]));
      rendreEntete(head,columns,(key,pos)=>{
        const cles=columns.map(c=>c.key),index=cles.indexOf(key);
        if(index<0||!Number.isInteger(pos)||pos<0||pos>=cles.length)return;
        cles.splice(index,1);cles.splice(pos,0,key);ordre=cles;
        try{window.localStorage.setItem(cle,JSON.stringify(ordre));}catch(_){}
        actualiser();
      });
      rendreTris(sortsRow,columns,etat,rendre,new Set(),memoriser);
      rendreFiltres(filtersRow,columns,etat,rendre,new Map(),{lazyMulti:paginer,floatingMulti:options.floatingMulti===true},multi,choix,memoriser);
      for(const row of [head,sortsRow,filtersRow])Array.from(row.children).forEach((cell,i)=>{cell.dataset.resparcCol=columns[i].layoutKey||columns[i].key;});
      rendre();
    }
    if(paginer){
      precedent.addEventListener("click",()=>{etat.offset=Math.max(0,etat.offset-etat.limit);rendre();});
      suivant.addEventListener("click",()=>{if(etat.offset+etat.limit<etat.total){etat.offset+=etat.limit;rendre();}});
    }
    actualiser();
    if(scroll){
      if(Number.isFinite(vue?.scrollLeft))scroll.scrollLeft=Math.max(0,vue.scrollLeft);
      scroll.addEventListener("scroll",memoriserVue,{passive:true});
    }
    memoriserVue();
    return {actualiser,rendre};
  }
  window.LCDP_TABLE_LECTURE_ADMIN = Object.freeze({
    initialiser,
    initialiserLocale,
    recharger,
    premierePage
  });
})();
