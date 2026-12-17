(function (root, factory) {
  const searchApi = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = searchApi;
  if (root) root.NATINF_LOCAL_SEARCH = searchApi;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STOP_WORDS = new Set([
    "alors", "au", "aucun", "aussi", "autre", "aux", "avec", "avoir", "bon", "car",
    "ce", "cela", "ces", "ceux", "chaque", "ci", "comme", "comment", "dans", "de",
    "des", "du", "elle", "elles", "en", "encore", "est", "et", "eu", "fait", "faire",
    "fois", "font", "hors", "ici", "il", "ils", "je", "juste", "la", "le", "les",
    "leur", "lui", "ma", "mais", "me", "meme", "mes", "moi", "mon", "ne", "ni",
    "nos", "notre", "nous", "on", "ou", "par", "pas", "peu", "pour", "quand", "que",
    "qui", "sa", "se", "ses", "si", "son", "sont", "sous", "sur", "ta", "tandis",
    "te", "tes", "toi", "ton", "tous", "tout", "tres", "tu", "un", "une", "vos",
    "votre", "vous", "y"
  ]);
  const IRREGULAR_STEMS = new Map([
    ["conduit", "condu"], ["conduite", "condu"], ["conduire", "condu"],
    ["conduis", "condu"], ["conduisent", "condu"], ["conduisait", "condu"],
    ["vole", "vol"], ["voler", "vol"], ["voles", "vol"], ["volaient", "vol"],
    ["conduite", "condu"], ["stationner", "station"], ["stationne", "station"],
    ["stationnement", "station"], ["stationnee", "station"], ["stationnes", "station"],
    ["violence", "viol"], ["violences", "viol"], ["violent", "viol"],
    ["volontaire", "volont"], ["volontaires", "volont"]
  ]);

  function normalize(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .replace(/[’']/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .replace(/\s+/g, " ");
  }

  function stem(token) {
    if (IRREGULAR_STEMS.has(token)) return IRREGULAR_STEMS.get(token);
    if (token.length < 5) return token;
    for (const suffix of ["issements", "issement", "atrices", "ateurs", "ations", "ation", "ements", "ement", "iques", "ique", "euses", "euse", "trices", "tion", "ées", "es", "s", "ée", "ée", "és", "ent", "er", "ir", "re", "e"]) {
      if (token.endsWith(suffix) && token.length - suffix.length >= 4) {
        return token.slice(0, -suffix.length);
      }
    }
    return token;
  }

  function tokenize(value, { includeStopWords = false } = {}) {
    const words = normalize(value).split(" ").filter(Boolean);
    return words.filter((word) => includeStopWords || word.length > 1 && !STOP_WORDS.has(word));
  }

  function canonicalReference(value) {
    return normalize(value).replace(/\s/g, "");
  }

  function referenceDigits(reference) {
    return reference.replace(/^[a-z]/, "");
  }

  function extractReferences(value) {
    const text = String(value || "").normalize("NFD").replace(/\p{Diacritic}/gu, "");
    const matches = text.match(/(?:^|[^a-z0-9])(?:[rlda]\s*\d{4,}|[rlda]\s*\.?\s*\d{1,4}(?:(?:\s*[-.]\s*|\s+)\d{1,4}){0,3}|(?:\d{1,4}(?:(?:\s*[-.]\s*|\s+)\d{1,4}){1,3}))/gi) || [];
    const references = new Set(matches.map(canonicalReference).filter(Boolean));
    const digitsOnly = normalize(value).replace(/\s/g, "");
    if (/^\d{3,6}$/.test(digitsOnly)) references.add(digitsOnly);
    return [...references];
  }

  function editDistanceAtMost(left, right, limit) {
    if (Math.abs(left.length - right.length) > limit) return limit + 1;
    let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
    for (let row = 1; row <= left.length; row++) {
      const current = [row];
      let minimum = row;
      for (let column = 1; column <= right.length; column++) {
        current[column] = Math.min(
          current[column - 1] + 1,
          previous[column] + 1,
          previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1)
        );
        minimum = Math.min(minimum, current[column]);
      }
      if (minimum > limit) return limit + 1;
      previous = current;
    }
    return previous[right.length];
  }

  function tokenMatch(queryToken, fieldTokens) {
    const queryStem = stem(queryToken);
    let best = 0;
    for (const candidate of fieldTokens) {
      if (candidate === queryToken || stem(candidate) === queryStem) best = Math.max(best, 1);
      else if (queryToken.length >= 4 && candidate.startsWith(queryToken)) best = Math.max(best, 0.72);
      else if (/^[0-9]+$/.test(queryToken)) continue;
      else if (queryToken.length >= 5 && editDistanceAtMost(queryToken, candidate, queryToken.length >= 8 ? 2 : 1) <= (queryToken.length >= 8 ? 2 : 1)) {
        best = Math.max(best, 0.48);
      }
    }
    return best;
  }

  function natureKey(value) {
    const normalized = normalize(value);
    if (normalized === "crime") return "crime";
    if (normalized === "delit" || normalized === "delits" || normalized === "delit douanier" || normalized === "delit fiscal") return "delit";
    const contravention = normalized.match(/^(?:c|contravention(?: de)?(?: classe)? )?([1-5])(?:e|ere)?(?: classe)?$/);
    if (contravention) return `contravention-${contravention[1]}`;
    if (/^c[1-5]$/.test(normalized)) return `contravention-${normalized[1]}`;
    return normalized;
  }

  function codeList(synonym) {
    if (Array.isArray(synonym)) return synonym.map(String);
    return Array.isArray(synonym?.natinf) ? synonym.natinf.map(String) : [];
  }

  function canonicalText(synonym) {
    if (typeof synonym === "string") return synonym;
    return String(synonym?.canonical || "");
  }

  function resolveAggravation(record, selectedIds, records, circumstanceData) {
    const config = circumstanceData[String(record?.natinf)] || null;
    const selected = [...new Set((selectedIds || []).map(String))].sort();
    if (!config || !selected.length) return { record, mapped: false, warning: "" };

    const mappings = config.mappings || [];
    const exact = mappings.find((mapping) =>
      [...mapping.circumstances].sort().join("|") === selected.join("|")
    );
    if (exact) {
      const mappedRecord = records.find((item) => String(item.natinf) === String(exact.natinf)) || {
        ...record,
        natinf: String(exact.natinf),
        libelle: exact.libelle || record.libelle
      };
      return { record: mappedRecord, mapped: true, warning: "" };
    }

    const closest = mappings
      .map((mapping) => ({
        mapping,
        overlap: mapping.circumstances.filter((id) => selected.includes(id)).length
      }))
      .sort((a, b) => b.overlap - a.overlap)[0]?.mapping;
    if (closest) {
      return {
        record: records.find((item) => String(item.natinf) === String(closest.natinf)) || record,
        mapped: true,
        warning: `Aucun NATINF local ne correspond exactement à cette combinaison; affichage de la qualification aggravée locale la plus proche (NATINF ${closest.natinf}).`
      };
    }
    return {
      record,
      mapped: false,
      warning: `Aucun NATINF aggravé validé dans les données locales pour cette combinaison; le NATINF de base ${record.natinf} est conservé.`
    };
  }

  function fingerprint(data, synonyms) {
    const source = JSON.stringify([data, synonyms]);
    let hash = 2166136261;
    for (let index = 0; index < source.length; index++) {
      hash ^= source.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function createSearchEngine(data, synonyms = {}, circumstances = {}, prebuiltIndex = null, globalSynonyms = []) {
    const records = Array.isArray(data) ? data : [];
    const byCode = new Map(records.map((record) => [String(record.natinf), record]));
    const sourceFingerprint = fingerprint(records, synonyms);
    const synonymsByCode = new Map();
    Object.entries(synonyms).forEach(([alias, synonym]) => {
      codeList(synonym).forEach((code) => {
        const entries = synonymsByCode.get(code) || [];
        entries.push({ alias, canonical: canonicalText(synonym) });
        synonymsByCode.set(code, entries);
      });
    });

    function buildDocument(record) {
      const code = String(record.natinf);
      const label = tokenize(record.libelle);
      const keywordText = [
        ...(Array.isArray(record.mots_cles) ? record.mots_cles : []),
        ...(Array.isArray(record.keywords) ? record.keywords : [])
      ].join(" ");
      const entries = synonymsByCode.get(code) || [];
      const synonymText = entries.map((entry) => entry.alias).join(" ");
      const canonical = entries.map((entry) => entry.canonical).join(" ");
      const text = `${record.texte || ""} ${record.texte_incrimination || ""} ${record.texte_repression || ""}`;
      const fields = {
        code: tokenize(code),
        label,
        keyword: tokenize(`${keywordText} ${canonical}`),
        synonym: tokenize(`${synonymText} ${canonical}`),
        category: tokenize(record.categorie),
        text: tokenize(text)
      };
      return {
        natinf: code,
        record,
        fields,
        references: extractReferences(text),
        category: normalize(record.categorie),
        nature: natureKey(record.nature),
        aliases: entries,
        canonicalTokens: tokenize(canonical)
      };
    }

    const documents = Array.isArray(prebuiltIndex)
      ? prebuiltIndex.map((stored) => {
        const record = byCode.get(String(stored.natinf));
        return record ? { ...stored, record } : null;
      }).filter(Boolean)
      : records.map(buildDocument);
    const vocabulary = new Set();
    const postings = new Map();
    const articlePostings = new Map();
    const codes = new Map();
    documents.forEach((document, documentIndex) => {
      codes.set(document.natinf, documentIndex);
      Object.entries(document.fields).forEach(([field, tokens]) => tokens.forEach((token) => {
        vocabulary.add(token);
        const fieldKey = `${field}:${token}`;
        if (!postings.has(fieldKey)) postings.set(fieldKey, new Set());
        postings.get(fieldKey).add(documentIndex);
      }));
      document.references.forEach((reference) => {
        if (!articlePostings.has(reference)) articlePostings.set(reference, new Set());
        articlePostings.get(reference).add(documentIndex);
      });
    });
    const sortedVocabulary = [...vocabulary].sort();
    const vocabularyByStem = new Map();
    const vocabularyByGram = new Map();
    for (const token of sortedVocabulary) {
      const tokenStem = stem(token);
      if (!vocabularyByStem.has(tokenStem)) vocabularyByStem.set(tokenStem, []);
      vocabularyByStem.get(tokenStem).push(token);
      if (token.length >= 5) {
        for (let i = 0; i <= token.length - 3; i++) {
          const gram = token.slice(i, i + 3);
          if (!vocabularyByGram.has(gram)) vocabularyByGram.set(gram, new Set());
          vocabularyByGram.get(gram).add(token);
        }
      }
    }

    function matchingTokens(queryToken) {
      const matches = new Set([queryToken, ...(vocabularyByStem.get(stem(queryToken)) || [])]);
      if (queryToken.length >= 4) {
        let low = 0;
        let high = sortedVocabulary.length;
        while (low < high) {
          const middle = (low + high) >>> 1;
          if (sortedVocabulary[middle] < queryToken) low = middle + 1;
          else high = middle;
        }
        for (let i = low; i < sortedVocabulary.length && sortedVocabulary[i].startsWith(queryToken); i++) matches.add(sortedVocabulary[i]);
      }
      if (queryToken.length >= 5) {
        const fuzzyLimit = queryToken.length >= 8 ? 2 : 1;
        const candidates = new Set();
        for (let i = 0; i <= queryToken.length - 3; i++) {
          for (const candidate of vocabularyByGram.get(queryToken.slice(i, i + 3)) || []) candidates.add(candidate);
        }
        for (const candidate of candidates) {
          if (Math.abs(candidate.length - queryToken.length) <= fuzzyLimit &&
              editDistanceAtMost(queryToken, candidate, fuzzyLimit) <= fuzzyLimit) matches.add(candidate);
        }
      }
      return [...matches];
    }

    function matchingDocumentsForTerm(term) {
      const matches = new Set();
      const termMatches = matchingTokens(term);
      for (const token of termMatches) {
        for (const field of ["label", "keyword", "synonym", "code", "category", "text"]) {
          const found = postings.get(`${field}:${token}`);
          if (found) found.forEach((index) => matches.add(index));
        }
      }
      return matches;
    }

    function matchesSynonymAlias(document, query) {
      const normalizedQuery = ` ${normalize(query)} `;
      const queryTerms = tokenize(query);
      return document.aliases.some((entry) => {
        const alias = normalize(entry.alias);
        if (alias && normalizedQuery.includes(` ${alias} `)) return true;
        if (queryTerms.length === 1 && queryTerms[0].length >= 4 &&
            tokenize(entry.alias).some((aliasTerm) => aliasTerm.startsWith(queryTerms[0]))) return true;
        const remaining = [...queryTerms];
        for (const aliasTerm of tokenize(entry.alias)) {
          const index = remaining.findIndex((queryTerm) => tokenMatch(queryTerm, [aliasTerm]) > 0);
          if (index < 0) return false;
          remaining.splice(index, 1);
        }
        return true;
      });
    }

    function exactSynonymAliasMatch(document, query) {
      const normalizedQuery = ` ${normalize(query)} `;
      return document.aliases.some((entry) => {
        const alias = normalize(entry.alias);
        return alias && normalizedQuery.includes(` ${alias} `);
      });
    }

    function expandQueryTerms(query) {
      const normalizedQuery = normalize(query);
      let terms = tokenize(query);
      for (const item of globalSynonyms) {
        const definition = String(item?.definition || "").trim();
        const aliases = Array.isArray(item?.synonyms) ? item.synonyms : [];
        for (const alias of aliases) {
          const normalizedAlias = normalize(alias);
          if (!definition || !normalizedAlias || !(` ${normalizedQuery} `).includes(` ${normalizedAlias} `)) continue;
          const aliasTerms = tokenize(alias);
          const remaining = [...terms];
          for (const aliasTerm of aliasTerms) {
            const index = remaining.indexOf(aliasTerm);
            if (index >= 0) remaining.splice(index, 1);
          }
          terms = [...new Set([...remaining, ...tokenize(definition)])];
          break;
        }
      }
      return terms;
    }

    function matchesFilters(document, filters) {
      if (filters.category && document.category !== normalize(filters.category)) return false;
      if (filters.nature && document.nature !== natureKey(filters.nature)) return false;
      const selectedCircumstances = (filters.circumstances || []).map(String);
      if (selectedCircumstances.length) {
        const config = circumstances[document.natinf];
        const available = config?.circumstances || config?.circonstances || [];
        if (!selectedCircumstances.every((id) => available.some((item) => item.id === id))) return false;
      }
      const keywordTerms = tokenize(filters.keywords || "");
      if (keywordTerms.some((term) => !tokenMatch(term, [...document.fields.keyword, ...document.fields.synonym, ...document.fields.label]))) {
        return false;
      }
      return true;
    }

    function findSuggestions(queryTerms, query, filters, hasArticleReference = false) {
      const suggestions = [];
      if (hasArticleReference) return ["Aucun NATINF des données locales ne référence exactement cet article."];
      const corrections = queryTerms.map((term) => {
        if (vocabulary.has(term)) return term;
        const near = matchingTokens(term)
          .filter((candidate) => candidate.length >= 4 && Math.abs(candidate.length - term.length) <= 2)
          .map((candidate) => ({ candidate, distance: editDistanceAtMost(term, candidate, 2) }))
          .filter(({ distance }) => distance > 0 && distance <= 2)
          .sort((a, b) => a.distance - b.distance || a.candidate.localeCompare(b.candidate))[0];
        return near?.candidate || term;
      });
      if (corrections.some((term, index) => term !== queryTerms[index])) {
        suggestions.push(`Vouliez-vous dire « ${corrections.join(" ")} » ?`);
      }
      if (filters.category || filters.nature || (filters.circumstances || []).length) {
        suggestions.push("Essayez d'assouplir les filtres sélectionnés.");
      }
      if (!suggestions.length && query) {
        const terms = queryTerms.filter((term) => !STOP_WORDS.has(term)).slice(0, 3);
        if (terms.length) suggestions.push(`Essayez une recherche avec : ${terms.join(" ")}`);
        const categories = [...new Set(records.map((record) => record.categorie).filter(Boolean))].slice(0, 3);
        if (categories.length) suggestions.push(`Catégories locales : ${categories.join(", ")}.`);
      }
      return suggestions;
    }

    function search(query, filters = {}) {
      const rawQuery = String(query || "").trim();
      const queryTerms = expandQueryTerms(rawQuery);
      const queryReferences = extractReferences(rawQuery);
      const exactNatinf = /^\d{1,8}$/.test(rawQuery) ? rawQuery : "";
      const hasSearch = Boolean(rawQuery || queryTerms.length || queryReferences.length);

      const candidateIndexes = new Set();
      if (!hasSearch) {
        for (let i = 0; i < documents.length; i++) candidateIndexes.add(i);
      } else {
        if (exactNatinf && codes.has(exactNatinf)) candidateIndexes.add(codes.get(exactNatinf));
        queryTerms.forEach((term) => matchingDocumentsForTerm(term).forEach((index) => candidateIndexes.add(index)));
        queryReferences.forEach((reference) => {
          (articlePostings.get(reference) || []).forEach((index) => candidateIndexes.add(index));
          if (!/^[a-z]/.test(reference)) {
            for (const [candidate, indexes] of articlePostings) {
              if (referenceDigits(candidate) === reference) indexes.forEach((index) => candidateIndexes.add(index));
            }
          }
        });
      }
      let scored = [...candidateIndexes]
        .map((index) => documents[index])
        .filter((document) => matchesFilters(document, filters))
        .map((document) => {
          const exactCode = exactNatinf && document.natinf === exactNatinf;
          const articleMatch = queryReferences.some((reference) =>
            document.references.some((candidate) => candidate === reference ||
              !/^[a-z]/.test(reference) && referenceDigits(candidate) === reference)
          );
          const perTerm = queryTerms.map((term) => {
            const fieldWeights = { label: 100, keyword: 68, synonym: 55, code: 120, category: 34, text: 18 };
            const matches = Object.entries(document.fields).map(([field, tokens]) => ({
              field,
              value: tokenMatch(term, tokens) * fieldWeights[field]
            }));
            return matches.sort((a, b) => b.value - a.value)[0] || { field: "", value: 0 };
          });
          const matched = perTerm.filter((item) => item.value > 0);
          const isAndMatch = queryTerms.length > 0 && matched.length === queryTerms.length;
          const score = (exactCode ? 10000 : 0) +
            (articleMatch ? 1400 : 0) +
            matched.reduce((sum, item) => sum + item.value, 0) +
            (isAndMatch ? 40 : 0) +
            (rawQuery && normalize(document.record.libelle).includes(normalize(rawQuery)) ? 80 : 0) +
            (exactSynonymAliasMatch(document, rawQuery) ? 1200 : 0) +
            (matchesSynonymAlias(document, rawQuery) ? 160 : 0);
          const canonicalHighlights = document.canonicalTokens.filter((token) =>
            document.fields.label.includes(token) && queryTerms.some((term) => tokenMatch(term, document.fields.synonym) > 0)
          );
          const matchedTerms = [...new Set([
            ...queryTerms.filter((term, index) => perTerm[index].value > 0),
            ...canonicalHighlights
          ])];
          return { ...document.record, score, matchedTerms, isAndMatch, articleMatch, exactCode };
        })
        .filter((result) => !hasSearch || result.score > 0);

      const exactCodeResults = scored.filter((result) => result.exactCode);
      const exactArticleResults = scored.filter((result) => result.articleMatch);
      if (exactCodeResults.length) scored = exactCodeResults;
      else if (exactArticleResults.length) scored = exactArticleResults;
      const andResults = scored.filter((result) => result.isAndMatch || result.articleMatch || result.exactCode);
      const fellBackToOr = queryTerms.length > 0 && andResults.length === 0;
      if (queryTerms.length > 0) {
        scored = queryReferences.length && !exactArticleResults.length && !exactCodeResults.length
          ? []
          : fellBackToOr ? scored : andResults;
      }
      scored.sort((a, b) => b.score - a.score || String(a.natinf).localeCompare(String(b.natinf), "fr", { numeric: true }));
      const limit = Number.isInteger(filters.limit) ? Math.max(1, filters.limit) : 50;
      const results = scored.slice(0, limit);
      const lowScore = results.length && results[0].score < 60;
      return {
        results,
        fellBackToOr,
        lowScore: Boolean(lowScore),
        suggestions: (!results.length || lowScore) ? findSuggestions(queryTerms, rawQuery, filters, queryReferences.length > 0 && !exactArticleResults.length && !exactCodeResults.length) : [],
        terms: queryTerms,
        total: scored.length
      };
    }

    return {
      search,
      size: documents.length,
      fingerprint: sourceFingerprint,
      extractReferences,
      tokenize,
      normalize,
      natureKey,
      exportIndex: () => documents.map(({ record, ...document }) => document),
      resolveAggravation: (record, selectedIds) => resolveAggravation(record, selectedIds, records, circumstances)
    };
  }

  return { createSearchEngine, normalize, tokenize, extractReferences, natureKey, editDistanceAtMost, resolveAggravation };
});
