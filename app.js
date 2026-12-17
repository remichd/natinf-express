"use strict";
(async () => {
  const loadJson = async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Impossible de charger ${url} (HTTP ${response.status}).`);
    return response.json();
  };
  const [DATA, searchIndex, taxonomy, CIRCUMSTANCES, SEARCH_CONCEPTS] = await Promise.all([
    loadJson("/natinf-data.json"),
    loadJson("/natinf-search-index.json"),
    loadJson("/natinf-taxonomy.json"),
    loadJson("/data/aggravantes.json"),
    loadJson("/data/search-concepts.json")
  ]);
  const SYNONYMS = window.NATINF_SYNONYMS;
  const engine = window.NATINF_LOCAL_SEARCH.createSearchEngine(DATA, SYNONYMS, CIRCUMSTANCES, searchIndex, taxonomy, SEARCH_CONCEPTS);
  document.getElementById("startup-status")?.classList.add("hidden");
  const $ = (id) => document.getElementById(id);
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const storageRead = (key, fallback) => {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "null");
      return value ?? fallback;
    } catch (error) {
      console.warn(`Donnée locale illisible (${key}).`, error);
      return fallback;
    }
  };
  const storageWrite = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.warn(`Impossible d'enregistrer localement (${key}).`, error);
    }
  };
  const codeOf = (record) => String(record?.natinf || "");
  const natureLabel = (nature) => {
    const key = engine.natureKey(nature);
    if (key === "delit") return String(nature || "Délit");
    if (key === "crime") return "Crime";
    const contravention = key.match(/^contravention-([1-5])$/);
    if (contravention) return `Contravention de ${contravention[1]}${contravention[1] === "1" ? "re" : "e"} classe`;
    return String(nature || "Nature non renseignée");
  };

  let activeTab = "keywords";
  let results = DATA.map((record) => ({ ...record, score: 0, matchedTerms: [] }));
  let favorites = storageRead("natinf-express-favorites", []);
  let history = storageRead("natinf-search-history", []);
  let favoritesOnly = false;
  let selectedRecordCode = "";
  let checkedCircumstances = new Map();
  let showAggravatedQualification = false;
  let debounceTimer;
  let queryGeneration = 0;
  let deferredInstall;
  if (!Array.isArray(favorites)) favorites = [];
  if (!Array.isArray(history)) history = [];

  function currentQuery() {
    return activeTab === "describe" ? $("facts").value : $("query").value;
  }

  function selectedFilterValues() {
    return {
      category: $("category-filter").value,
      nature: $("nature-filter").value,
      limit: 10
    };
  }

  function recordHistory(query) {
    const value = query.trim().replace(/\s+/g, " ");
    if (value.length < 2) return;
    history = [value, ...history.filter((entry) => entry.toLowerCase() !== value.toLowerCase())].slice(0, 8);
    storageWrite("natinf-search-history", history);
    renderHistory();
  }

  function renderHistory() {
    $("search-history").innerHTML = history.map((entry) =>
      `<button type="button" data-history="${escapeHtml(entry)}">${escapeHtml(entry)}</button>`
    ).join("");
    $("search-history").classList.toggle("hidden", history.length === 0);
  }

  function highlightText(text, terms) {
    const source = String(text || "");
    const expression = /[\p{L}\p{N}]+/gu;
    let output = "";
    let offset = 0;
    for (const match of source.matchAll(expression)) {
      output += escapeHtml(source.slice(offset, match.index));
      const token = engine.normalize(match[0]);
      const isMatch = terms.some((term) => {
        const normalizedTerm = engine.normalize(term);
        return token === normalizedTerm ||
          engine.tokenize(token).some((part) => engine.tokenize(normalizedTerm).some((queryPart) =>
            part === queryPart || part.startsWith(queryPart) || queryPart.startsWith(part)
          ));
      });
      output += isMatch ? `<mark>${escapeHtml(match[0])}</mark>` : escapeHtml(match[0]);
      offset = match.index + match[0].length;
    }
    return output + escapeHtml(source.slice(offset));
  }

  function resolveAggravation(record) {
    const code = codeOf(record);
    const config = CIRCUMSTANCES[code];
    const selected = new Set(checkedCircumstances.get(code) || []);
    if (!config || !selected.size) return { record, config, selected, mapped: false, warning: "" };
    const resolution = engine.resolveAggravation(record, [...selected]);
    return { ...resolution, config, selected };
  }

  function renderCard(result, { allowCircumstances = true } = {}) {
    const resolved = allowCircumstances
      ? resolveAggravation(result)
      : { record: result, config: null, selected: new Set(), mapped: false, warning: "" };
    const record = result;
    const code = codeOf(record);
    const isFavorite = favorites.some((favorite) => codeOf(favorite) === code);
    const terms = result.matchedTerms || [];
    const article = record.texte_incrimination || record.texte || "";
    const repression = record.texte_repression || "";
    const penalties = record.peines || "";
    const checked = (id) => resolved.selected.has(id) ? "checked" : "";
    const circumstanceMarkup = resolved.config?.circumstances?.length
      ? `<details class="circumstance-picker" open>
          <summary>3. Circonstances aggravantes documentées pour cette infraction</summary>
          <p class="subtitle">Coche uniquement les circonstances établies par les faits. Une qualification aggravée n'est proposée que si une correspondance exacte existe dans le référentiel local.</p>
          <div class="circumstance-list">${resolved.config.circumstances.map((item) =>
            `<label class="circumstance-option"><input type="checkbox" data-record-circumstance="${escapeHtml(code)}" data-circumstance="${escapeHtml(item.id)}" ${checked(item.id)}><span>${escapeHtml(item.label)}</span></label>`
          ).join("")}</div>
          ${resolved.warning ? `<p class="aggravation-note" role="status">${escapeHtml(resolved.warning)}</p>` : ""}
          ${resolved.mapped ? `<div class="aggravation-note">
            <strong>Qualification aggravée proposée — à vérifier</strong>
            <p><span class="code">${escapeHtml(codeOf(resolved.record))}</span> ${escapeHtml(resolved.record.libelle)}</p>
            <button class="history-button" type="button" data-show-aggravated>${showAggravatedQualification ? "Masquer et revenir à l'infraction initiale" : "Afficher cette qualification aggravée"}</button>
            ${showAggravatedQualification ? `<div class="legal-details">
              <p><strong>Articles définissant :</strong> ${escapeHtml(resolved.record.texte_incrimination || resolved.record.texte || "Non renseignés dans le fichier open data.")}</p>
              <p><strong>Articles réprimant :</strong> ${escapeHtml(resolved.record.texte_repression || "Non renseignés dans le fichier open data.")}</p>
              <p><strong>Peines :</strong> ${escapeHtml(resolved.record.peines || "Non renseignées dans le fichier open data.")}</p>
            </div>` : ""}
          </div>` : ""}
        </details>`
      : "";

    return `<article class="card">
      <div class="card-top">
        <div><span class="code">${escapeHtml(code)}</span><span class="nature">${escapeHtml(natureLabel(record.nature))}</span></div>
        <button class="favorite" type="button" data-favorite="${escapeHtml(code)}" aria-label="${isFavorite ? "Retirer des" : "Ajouter aux"} favoris">${isFavorite ? "★" : "☆"}</button>
      </div>
      <h2>${highlightText(record.libelle, terms)}</h2>
      ${terms.length ? `<p class="matched-terms"><strong>Termes trouvés :</strong> ${terms.map((term) => `<mark>${escapeHtml(term)}</mark>`).join(" ")}</p>` : ""}
      <div class="card-meta">
        ${record.categorie ? `<span>${escapeHtml(record.categorie)}</span>` : ""}
        ${Number(record.points) > 0 ? `<span>${escapeHtml(record.points)} point${Number(record.points) > 1 ? "s" : ""}</span>` : ""}
      </div>
      <div class="legal-details">
        <p><strong>Articles définissant :</strong> ${escapeHtml(article || "Non renseignés dans le fichier open data.")}</p>
        <p><strong>Articles réprimant :</strong> ${escapeHtml(repression || "Non renseignés dans le fichier open data.")}</p>
        <p><strong>Peines :</strong> ${escapeHtml(penalties || "Non renseignées dans le fichier open data.")}</p>
      </div>
      ${circumstanceMarkup || (allowCircumstances ? '<p class="aggravation-note">Aucune circonstance aggravante n’est documentée localement pour cette infraction.</p>' : "")}
    </article>`;
  }

  function render() {
    const hasFilters = Boolean($("category-filter").value || $("nature-filter").value);
    const displayItems = !currentQuery() && !hasFilters && !favoritesOnly
      ? []
      : favoritesOnly
      ? results.filter((item) => favorites.some((favorite) => codeOf(favorite) === codeOf(item)))
      : results;
    $("count").textContent = String(displayItems.length);
    const filterLabels = [
      $("category-filter").value,
      $("nature-filter").value ? natureLabel($("nature-filter").value) : "",
      favoritesOnly ? "Favoris" : ""
    ].filter(Boolean);
    $("filter-label").textContent = filterLabels.length ? ` · ${filterLabels.join(" · ")}` : "";
    $("reset").classList.toggle("hidden", !currentQuery() && !filterLabels.length);

    const selector = $("offense-selector");
    const select = $("offense-select");
    const canSelect = !favoritesOnly && displayItems.length > 0;
    selector.classList.toggle("hidden", !canSelect);
    if (canSelect) {
      select.innerHTML = '<option value="">Choisir une infraction parmi les résultats…</option>' +
        displayItems.map((item) => `<option value="${escapeHtml(codeOf(item))}" ${codeOf(item) === selectedRecordCode ? "selected" : ""}>${escapeHtml(codeOf(item))} — ${escapeHtml(item.libelle)}</option>`).join("");
    } else {
      select.innerHTML = '<option value="">Choisir une infraction parmi les résultats…</option>';
    }

    if (favoritesOnly) {
      $("results").innerHTML = displayItems.length
        ? displayItems.map((item) => renderCard(item, { allowCircumstances: false })).join("")
        : '<div class="empty">Aucun résultat parmi les favoris.</div>';
      return;
    }
    const selectedRecord = displayItems.find((item) => codeOf(item) === selectedRecordCode);
    $("results").innerHTML = selectedRecord
      ? renderCard(selectedRecord)
      : displayItems.length
        ? '<div class="empty">Sélectionne une infraction dans le menu ci-dessus pour consulter sa fiche et ses circonstances aggravantes éventuelles.</div>'
        : `<div class="empty">${currentQuery() || hasFilters ? "Aucune infraction pertinente trouvée avec ces termes et filtres." : "Saisis des mots-clés ou décris les faits pour afficher des résultats."}</div>`;
  }

  function performSearch({ save = false } = {}) {
    const query = currentQuery();
    const response = engine.search(query, selectedFilterValues());
    results = response.results;
    selectedRecordCode = "";
    checkedCircumstances.clear();
    showAggravatedQualification = false;
    favoritesOnly = false;
    $("source").textContent = `ministère de la Justice · ${engine.size.toLocaleString("fr-FR")} NATINF`;
    const messages = [];
    if (response.ignoredTerms.length) {
      messages.push(`Terme ignoré${response.ignoredTerms.length > 1 ? "s" : ""} : ${response.ignoredTerms.join(", ")}`);
    }
    if (response.fellBackToOr) {
      messages.push("Aucun résultat ne correspond à tous les termes; résultats classés selon les termes trouvés.");
    } else if (response.lowScore) {
      messages.push("Correspondance faible; vérifie les suggestions et les textes officiels.");
    }
    $("results-message").textContent = messages.join(" · ");
    $("search-suggestions").innerHTML = response.suggestions
      .map((suggestion) => `<span class="suggestion">${escapeHtml(suggestion)}</span>`)
      .join("");
    if (save) recordHistory(query);
    render();
  }

  function scheduleSearch({ save = false } = {}) {
    clearTimeout(debounceTimer);
    const generation = ++queryGeneration;
    debounceTimer = setTimeout(() => {
      if (generation === queryGeneration) performSearch({ save });
    }, 250);
  }

  function populateFilters() {
    const categories = [...new Set(DATA.map((record) => record.categorie).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "fr"));
    if (!categories.length) $("category-filter-field").classList.add("hidden");
    $("category-filter").innerHTML += categories.map((category) =>
      `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`
    ).join("");


  }

  function toggleFavorites() {
    favoritesOnly = !favoritesOnly;
    if (favoritesOnly && !currentQuery()) {
      results = DATA.filter((record) => favorites.some((favorite) => codeOf(favorite) === codeOf(record)));
    } else if (!favoritesOnly && !currentQuery()) {
      performSearch();
      return;
    }
    $("favorites-toggle").textContent = favoritesOnly ? "★" : "☆";
    $("favorites-toggle").setAttribute("aria-label", favoritesOnly ? "Masquer les favoris" : "Afficher les favoris");
    render();
  }

  function showTab(tab) {
    activeTab = tab;
    document.querySelectorAll(".tab").forEach((button) => button.classList.toggle("active", button.dataset.tab === tab));
    $("keyword-panel").classList.toggle("hidden", tab !== "keywords");
    $("describe-panel").classList.toggle("hidden", tab !== "describe");
    performSearch();
  }

  populateFilters();
  renderHistory();
  document.querySelectorAll(".tab").forEach((button) =>
    button.addEventListener("click", () => showTab(button.dataset.tab))
  );
  $("query").addEventListener("input", () => {
    $("clear").classList.toggle("hidden", !$("query").value);
    scheduleSearch();
  });
  $("query").addEventListener("change", () => scheduleSearch({ save: true }));
  $("query").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      clearTimeout(debounceTimer);
      performSearch({ save: true });
    }
  });
  $("facts").addEventListener("input", () => scheduleSearch());
  $("facts").addEventListener("change", () => scheduleSearch({ save: true }));
  $("category-filter").addEventListener("change", () => performSearch());
  $("nature-filter").addEventListener("change", () => performSearch());
  $("clear").addEventListener("click", () => {
    $("query").value = "";
    $("clear").classList.add("hidden");
    performSearch();
    $("query").focus();
  });
  $("search-history").addEventListener("click", (event) => {
    const button = event.target.closest("[data-history]");
    if (!button) return;
    const value = button.dataset.history;
    if (activeTab === "describe") $("facts").value = value;
    else {
      $("query").value = value;
      $("clear").classList.remove("hidden");
    }
    performSearch();
  });
  $("results").addEventListener("change", (event) => {
    const checkbox = event.target.closest("[data-record-circumstance]");
    if (!checkbox || checkbox.dataset.recordCircumstance !== selectedRecordCode) return;
    const code = checkbox.dataset.recordCircumstance;
    const selected = checkedCircumstances.get(code) || new Set();
    if (checkbox.checked) selected.add(checkbox.dataset.circumstance);
    else selected.delete(checkbox.dataset.circumstance);
    if (selected.size) checkedCircumstances.set(code, selected);
    else checkedCircumstances.delete(code);
    showAggravatedQualification = false;
    render();
  });
  $("results").addEventListener("click", (event) => {
    const qualificationButton = event.target.closest("[data-show-aggravated]");
    if (qualificationButton) {
      showAggravatedQualification = !showAggravatedQualification;
      render();
      return;
    }
    const button = event.target.closest("[data-favorite]");
    if (!button) return;
    const code = button.dataset.favorite;
    const index = favorites.findIndex((favorite) => codeOf(favorite) === code);
    if (index >= 0) favorites.splice(index, 1);
    else {
      const record = DATA.find((item) => codeOf(item) === code);
      if (record) favorites.unshift(record);
    }
    storageWrite("natinf-express-favorites", favorites);
    render();
  });
  $("offense-select").addEventListener("change", () => {
    selectedRecordCode = $("offense-select").value;
    checkedCircumstances.clear();
    showAggravatedQualification = false;
    render();
  });
  $("favorites-toggle").addEventListener("click", toggleFavorites);
  $("reset").addEventListener("click", () => {
    $("query").value = "";
    $("facts").value = "";
    $("category-filter").value = "";
    $("nature-filter").value = "";
    $("clear").classList.add("hidden");
    selectedRecordCode = "";
    checkedCircumstances.clear();
    showAggravatedQualification = false;
    favoritesOnly = false;
    $("favorites-toggle").textContent = "☆";
    $("favorites-toggle").setAttribute("aria-label", "Afficher les favoris");
    performSearch();
  });

  const savedTheme = localStorage.getItem("natinf-express-theme");
  if (savedTheme === "light") document.documentElement.classList.add("light");
  $("theme-toggle").addEventListener("click", () => {
    document.documentElement.classList.toggle("light");
    localStorage.setItem("natinf-express-theme", document.documentElement.classList.contains("light") ? "light" : "dark");
  });
  $("install-open").addEventListener("click", () => $("install-modal").classList.remove("hidden"));
  $("install-close").addEventListener("click", () => $("install-modal").classList.add("hidden"));
  $("install-modal").addEventListener("click", (event) => {
    if (event.target === $("install-modal")) $("install-modal").classList.add("hidden");
  });
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstall = event;
    $("native-install").classList.remove("hidden");
    $("ios-install").classList.add("hidden");
  });
  $("install-button").addEventListener("click", async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    $("install-modal").classList.add("hidden");
  });
  $("share-button").addEventListener("click", async () => {
    try {
      if (navigator.share) await navigator.share({ title: document.title, url: location.href });
      else {
        await navigator.clipboard.writeText(location.href);
        $("share-button").textContent = "Lien copié !";
      }
    } catch (error) {
      if (error.name !== "AbortError") console.warn("Partage indisponible.", error);
    }
  });

  performSearch();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    const registerServiceWorker = () =>
      navigator.serviceWorker.register("/sw.js", { scope: "/" })
        .catch((error) => console.warn("Service worker indisponible.", error));
    if (document.readyState === "complete") registerServiceWorker();
    else window.addEventListener("load", registerServiceWorker, { once: true });
  }
})().catch((error) => {
  console.error("Chargement des données NATINF impossible.", error);
  const message = document.getElementById("startup-error");
  if (message) {
    document.getElementById("startup-status")?.classList.add("hidden");
    message.textContent = "Les données locales n'ont pas pu être chargées. Connecte-toi une première fois pour télécharger le catalogue, puis réessaie.";
    message.classList.remove("hidden");
  }
});
