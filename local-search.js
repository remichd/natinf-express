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
  const PROTECTED_STEMS = new Set(["viol", "violence", "vol", "voler", "volontaire", "arme", "armee"]);
  const SAFE_STEMS = new Map([
    ["conduit", "conduire"], ["conduis", "conduire"], ["conduisent", "conduire"],
    ["conduisait", "conduire"], ["conduite", "conduire"], ["conduire", "conduire"],
    ["stationne", "stationner"], ["stationnee", "stationner"], ["stationnes", "stationner"],
    ["stationnement", "stationner"], ["stationner", "stationner"]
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
    if (PROTECTED_STEMS.has(token)) return token;
    if (SAFE_STEMS.has(token)) return SAFE_STEMS.get(token);
    if (token.length >= 5 && /[sx]$/.test(token)) return token.slice(0, -1);
    return token;
  }

  function tokenize(value, { includeStopWords = false } = {}) {
    const words = normalize(value).split(" ").filter(Boolean);
    return words.filter((word) => includeStopWords || (word.length > 1 || /^\d$/.test(word)) && !STOP_WORDS.has(word));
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
    if (fieldTokens.includes(queryToken)) return 1;
    if (queryToken.length >= 4 && fieldTokens.some((candidate) => candidate.startsWith(queryToken))) return 0.78;
    if (queryToken.length >= 6 && !/^[0-9]+$/.test(queryToken) &&
        fieldTokens.some((candidate) => editDistanceAtMost(queryToken, candidate, 1) === 1)) return 0.55;
    const queryStem = stem(queryToken);
    if (queryStem !== queryToken && fieldTokens.some((candidate) => stem(candidate) === queryStem)) return 0.9;
    return 0;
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
      const mappedRecord = records.find((item) => String(item.natinf) === String(exact.natinf));
      if (!mappedRecord) {
        return {
          record,
          mapped: false,
          warning: `Le NATINF cible ${exact.natinf} du mapping d'aggravation est absent des données locales; le NATINF de base ${record.natinf} est conservé.`
        };
      }
      return { record: mappedRecord, mapped: true, warning: "" };
    }

    return {
      record,
      mapped: false,
      warning: `Aucun NATINF aggravé validé dans les données locales pour cette combinaison exacte; le NATINF de base ${record.natinf} est conservé.`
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

  function createSearchEngine(data, synonyms = {}, circumstances = {}, prebuiltIndex = null, globalSynonyms = [], concepts = {}) {
    const records = Array.isArray(data) ? data : [];
    const byCode = new Map(records.map((record) => [String(record.natinf), record]));
    const sourceFingerprint = fingerprint(records, [synonyms, concepts]);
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
    const labelVocabulary = new Set();
    const searchableVocabulary = new Set();
    const labelPostings = new Map();
    const searchablePostings = new Map();
    const articlePostings = new Map();
    const codes = new Map();
    documents.forEach((document, documentIndex) => {
      codes.set(document.natinf, documentIndex);
      for (const token of document.fields.label) {
        labelVocabulary.add(token);
        if (!labelPostings.has(token)) labelPostings.set(token, new Set());
        labelPostings.get(token).add(documentIndex);
      }
      for (const field of ["label", "synonym", "keyword", "text"]) {
        for (const token of document.fields[field] || []) {
          searchableVocabulary.add(token);
          if (!searchablePostings.has(token)) searchablePostings.set(token, new Set());
          searchablePostings.get(token).add(documentIndex);
        }
      }
      document.references.forEach((reference) => {
        if (!articlePostings.has(reference)) articlePostings.set(reference, new Set());
        articlePostings.get(reference).add(documentIndex);
      });
    });
    const sortedLabelVocabulary = [...searchableVocabulary].sort();
    const labelVocabularyByGram = new Map();
    for (const token of sortedLabelVocabulary) {
      if (token.length >= 5) {
        for (let i = 0; i <= token.length - 3; i++) {
          const gram = token.slice(i, i + 3);
          if (!labelVocabularyByGram.has(gram)) labelVocabularyByGram.set(gram, new Set());
          labelVocabularyByGram.get(gram).add(token);
        }
      }
    }

    const conceptAliasMap = new Map();
    Object.entries(concepts).forEach(([id, definition]) => {
      const alternatives = (definition.alternatives || [])
        .map((alternative) => tokenize(Array.isArray(alternative) ? alternative.join(" ") : alternative))
        .filter((alternative) => alternative.length);
      const group = { id, alternatives: alternatives.length ? alternatives : [[id]] };
      for (const alias of [id, ...(definition.aliases || [])]) {
        tokenize(alias).forEach((token) => conceptAliasMap.set(token, group));
      }
    });

    function matchingLabelTokens(queryToken) {
      if (labelVocabulary.has(queryToken)) return [queryToken];
      if (queryToken.length >= 4) {
        let low = 0;
        let high = sortedLabelVocabulary.length;
        while (low < high) {
          const middle = (low + high) >>> 1;
          if (sortedLabelVocabulary[middle] < queryToken) low = middle + 1;
          else high = middle;
        }
        const prefixes = [];
        for (let index = low; index < sortedLabelVocabulary.length &&
          sortedLabelVocabulary[index].startsWith(queryToken); index++) prefixes.push(sortedLabelVocabulary[index]);
        if (prefixes.length) return prefixes;
      }
      if (queryToken.length >= 6 && !/^[0-9]+$/.test(queryToken)) {
        let closestDistance = 2;
        const closest = [];
        const possible = new Set();
        for (let i = 0; i <= queryToken.length - 3; i++) {
          for (const candidate of labelVocabularyByGram.get(queryToken.slice(i, i + 3)) || []) possible.add(candidate);
        }
        for (const candidate of possible) {
          if (Math.abs(candidate.length - queryToken.length) > 1) continue;
          const distance = editDistanceAtMost(queryToken, candidate, 1);
          if (distance === 1 && distance < closestDistance) {
            closestDistance = distance;
            closest.length = 0;
          }
          if (distance === 1 && distance === closestDistance) closest.push(candidate);
        }
        if (closest.length) return closest;
      }
      return [];
    }

    function resolveQueryToken(queryToken) {
      const exactConcept = conceptAliasMap.get(queryToken);
      if (exactConcept) return { group: exactConcept, matchedToken: queryToken };
      let candidates = matchingLabelTokens(queryToken);
      if (!candidates.length && queryToken.length >= 6) {
        const fuzzyAliases = [...conceptAliasMap.keys()].filter((alias) =>
          editDistanceAtMost(queryToken, alias, 1) === 1
        );
        if (fuzzyAliases.length) {
          const bestDistance = Math.min(...fuzzyAliases.map((alias) => editDistanceAtMost(queryToken, alias, 1)));
          const groups = [...new Set(fuzzyAliases
            .filter((alias) => editDistanceAtMost(queryToken, alias, 1) === bestDistance)
            .map((alias) => conceptAliasMap.get(alias)))];
          if (groups.length === 1) return { group: groups[0], matchedToken: queryToken, fuzzy: true };
        }
      }
      if (!candidates.length) return null;
      return {
        group: { id: `term:${queryToken}`, alternatives: candidates.map((candidate) => [candidate]) },
        matchedToken: queryToken,
        fuzzy: !labelVocabulary.has(queryToken) && candidates.some((candidate) =>
          editDistanceAtMost(queryToken, candidate, 1) === 1)
      };
    }

    function matchesSynonymAlias(document, query) {
      const normalizedQuery = normalize(query);
      return document.aliases.some((entry) => normalize(entry.alias) === normalizedQuery);
    }

    function exactSynonymAliasMatch(document, query) {
      return matchesSynonymAlias(document, query);
    }

    function exactAliasRecords(query) {
      const normalizedQuery = normalize(query);
      if (!normalizedQuery) return new Set();
      return new Set(documents
        .filter((document) => document.aliases.some((entry) => normalize(entry.alias) === normalizedQuery))
        .map((document) => document.natinf));
    }

    function aliasMatchesGroups(document, groups) {
      if (!groups.length) return false;
      return document.aliases.some((entry) => {
        const aliasTokens = tokenize(entry.alias);
        return groups.every((group) => {
          if (group.id.startsWith("term:") && !group.strictAliasMatch) {
            return aliasTokens.some((aliasToken) => tokenMatch(group.queryTerm, [aliasToken]) > 0);
          }
          return group.alternatives.some((alternative) =>
            alternative.every((queryToken) => aliasTokens.some((aliasToken) =>
              aliasToken === queryToken ||
              stem(queryToken) !== queryToken && stem(aliasToken) === stem(queryToken)
            ))
          );
        });
      });
    }

    function queryGroupsForTerms(terms, sourceTerms = []) {
      const groups = [];
      const ignoredTerms = [];
      const seenGroups = new Set();
      for (const term of terms) {
        const sourceTerm = sourceTerms.find((source) => normalize(source) === term) || term;
        const resolved = term === "arme" && /[éèê]/i.test(sourceTerm)
          ? { group: { id: "term:arme-adjective", alternatives: [["armee"]], strictAliasMatch: true }, matchedToken: term }
          : resolveQueryToken(term);
        if (!resolved) {
          ignoredTerms.push(term);
          continue;
        }
        if (seenGroups.has(resolved.group.id)) continue;
        seenGroups.add(resolved.group.id);
        groups.push({ ...resolved.group, queryTerm: term, fuzzy: resolved.fuzzy || false });
      }
      return { groups, ignoredTerms };
    }

    function indexesForGroup(group) {
      const union = new Set();
      for (const alternative of group.alternatives) {
        let intersection = null;
        for (const queryToken of alternative) {
          const matches = matchingLabelTokens(queryToken);
          const tokenIndexes = new Set(matches.flatMap((token) => [...(searchablePostings.get(token) || [])]));
          intersection = intersection === null
            ? tokenIndexes
            : new Set([...intersection].filter((index) => tokenIndexes.has(index)));
        }
        if (intersection) intersection.forEach((index) => union.add(index));
      }
      return union;
    }

    function bestGroupMatch(group, document) {
      let best = null;
      const fieldWeights = { label: 1, synonym: 0.95, keyword: 0.9, text: 0.35 };
      for (const alternative of group.alternatives) {
        const matched = [];
        let strength = 1;
        for (const queryToken of alternative) {
          let selected = null;
          let selectedStrength = 0;
          for (const [field, weight] of Object.entries(fieldWeights)) {
            (document.fields[field] || []).forEach((candidate, position) => {
              const tokenStrength = candidate === queryToken
                ? 1
                : stem(queryToken) !== queryToken && stem(candidate) === stem(queryToken)
                  ? 0.9
                  : 0;
              const value = tokenStrength * weight;
              if (value > selectedStrength) {
                selected = { candidate, position: field === "label" ? position : -1, field };
                selectedStrength = value;
              }
            });
          }
          if (!selected) {
            matched.length = 0;
            break;
          }
          matched.push(selected);
          strength = Math.min(strength, selectedStrength);
        }
        if (!matched.length) continue;
        const idf = matched.reduce((sum, item) => {
          const documentFrequency = labelPostings.get(item.candidate)?.size ||
            searchablePostings.get(item.candidate)?.size || 1;
          return sum + Math.log(1 + (documents.length - documentFrequency + 0.5) / (documentFrequency + 0.5));
        }, 0) / matched.length;
        const score = idf * strength * (matched.every((item, index) => item.candidate === alternative[index]) ? 1.2 : 1);
        if (!best || score > best.score) best = { score, strength, matched, idf };
      }
      return best;
    }

    const baseByFirstToken = new Map();
    for (const document of documents) {
      if (document.fields.label.length !== 1) continue;
      const token = document.fields.label[0];
      const current = baseByFirstToken.get(token);
      if (!current || String(document.natinf).localeCompare(current.natinf, "fr", { numeric: true }) < 0) {
        baseByFirstToken.set(token, { natinf: String(document.natinf), label: document.record.libelle });
      }
    }
    const familyByCode = new Map(documents.map((document) => {
      const base = baseByFirstToken.get(document.fields.label[0]);
      return [document.natinf, base?.natinf || null];
    }));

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
        if (labelVocabulary.has(term)) return term;
        const near = matchingLabelTokens(term)
          .filter((candidate) => candidate.length >= 4 && Math.abs(candidate.length - term.length) <= 2)
          .map((candidate) => ({ candidate, distance: editDistanceAtMost(term, candidate, 1) }))
          .filter(({ distance }) => distance > 0 && distance <= 1)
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
      const sourceTerms = String(rawQuery).match(/[\p{L}\p{N}]+/gu) || [];
      const { groups: initialGroups, ignoredTerms: initialIgnored } = queryGroupsForTerms(queryTerms, sourceTerms);
      const aliasCodes = exactAliasRecords(rawQuery);
      const fullAliasMatch = aliasCodes.size > 0;
      const groups = fullAliasMatch || queryReferences.length ? [] : initialGroups;
      const ignoredTerms = fullAliasMatch || queryReferences.length ? [] : initialIgnored.map((term) =>
        sourceTerms.find((source) => normalize(source) === term) || term
      );
      const candidateIndexes = new Set();
      if (!hasSearch) {
        const hasActiveFilters = Boolean(filters.category || filters.nature ||
          (filters.circumstances || []).length || filters.keywords);
        if (hasActiveFilters) {
          for (let i = 0; i < documents.length; i++) candidateIndexes.add(i);
        }
      } else {
        if (exactNatinf && codes.has(exactNatinf)) candidateIndexes.add(codes.get(exactNatinf));
        if (fullAliasMatch) {
          aliasCodes.forEach((code) => {
            const index = codes.get(code);
            if (index !== undefined) candidateIndexes.add(index);
          });
        }
        groups.forEach((group) => indexesForGroup(group).forEach((index) => candidateIndexes.add(index)));
        queryReferences.forEach((reference) => {
          (articlePostings.get(reference) || []).forEach((index) => candidateIndexes.add(index));
          if (!/^[a-z]/.test(reference)) {
            for (const [candidate, indexes] of articlePostings) {
              if (referenceDigits(candidate) === reference) indexes.forEach((index) => candidateIndexes.add(index));
            }
          }
        });
      }

      const scored = [...candidateIndexes]
        .map((index) => documents[index])
        .filter((document) => matchesFilters(document, filters))
        .map((document) => {
          const exactCode = exactNatinf && document.natinf === exactNatinf;
          const articleMatch = queryReferences.some((reference) =>
            document.references.some((candidate) => candidate === reference ||
              !/^[a-z]/.test(reference) && referenceDigits(candidate) === reference)
          );
          const labelTokens = document.fields.label;
          const groupMatches = groups.map((group) => ({
            group,
            match: bestGroupMatch(group, document)
          }));
          const matchedGroups = groupMatches.filter((item) => item.match);
          const isAndMatch = groups.length > 0 && matchedGroups.length === groups.length;
          const coveredPositions = new Set(matchedGroups.flatMap(({ match }) =>
            match.matched.filter((item) => item.field === "label").map((item) => item.position)
          ));
          const coverage = labelTokens.length ? coveredPositions.size / labelTokens.length : 0;
          const orderedPrefixMatch = groups.length > 0 && isAndMatch && (() => {
            let previousPosition = -1;
            for (const { match } of groupMatches) {
              const position = match.matched[0]?.position ?? -1;
              if (position <= previousPosition) return false;
              previousPosition = position;
            }
            return groupMatches[0].match.matched[0]?.position === 0;
          })();
          let prefixGap = 0;
          if (orderedPrefixMatch) {
            let previousPosition = 0;
            for (const { match } of groupMatches.slice(1)) {
              const position = match.matched[0].position;
              prefixGap += Math.max(0, position - previousPosition - 1);
              previousPosition = position;
            }
          }
          const normalizedLabel = normalize(document.record.libelle);
          const normalizedQuery = normalize(rawQuery);
          const exactPhraseMatch = normalizedQuery.length > 2 && normalizedLabel.includes(normalizedQuery);
          const aliasMatch = exactSynonymAliasMatch(document, rawQuery) || aliasMatchesGroups(document, groups);
          const unmatchedLabelCount = Math.max(0, labelTokens.length - coveredPositions.size);
          const baseNatinf = familyByCode.get(document.natinf);
          const isBase = baseNatinf === document.natinf;
          const score = (exactCode ? 10000 : 0) +
            (articleMatch ? 1400 : 0) +
            matchedGroups.reduce((sum, item) => sum + item.match.score * 24, 0) +
            (matchedGroups.some(({ match }) => match.matched.some((item) => item.field === "keyword" || item.field === "synonym")) ? 24 : 0) +
            coverage * 34 +
            (orderedPrefixMatch ? 260 - prefixGap * 150 : 0) +
            (exactPhraseMatch ? 35 : 0) +
            (aliasMatch ? 500 : 0) +
            (isBase && matchedGroups.length ? 18 : 0) -
            unmatchedLabelCount * 2;
          const matchedTerms = [...new Set(matchedGroups.map(({ group }) => group.queryTerm))];
          return {
            ...document.record,
            score,
            matchedTerms,
            isAndMatch,
            articleMatch,
            exactCode,
            baseNatinf,
            isBase,
            synonymMatch: aliasMatch
          };
        })
        .filter((result) => {
          if (!hasSearch) return true;
          if (exactNatinf && result.exactCode) return true;
          if (queryReferences.length && result.articleMatch) return true;
          if (fullAliasMatch && aliasCodes.has(String(result.natinf))) return true;
          return result.score >= 18;
        });

      const exactCodeResults = scored.filter((result) => result.exactCode);
      const exactArticleResults = scored.filter((result) => result.articleMatch);
      let eligible = scored;
      if (exactCodeResults.length) eligible = exactCodeResults;
      else if (exactArticleResults.length) eligible = exactArticleResults;
      const andResults = eligible.filter((result) => result.isAndMatch || result.articleMatch ||
        result.exactCode || result.synonymMatch || fullAliasMatch);
      const fellBackToOr = groups.length > 0 && andResults.length === 0 && eligible.length > 0;
      if (groups.length > 0) eligible = fellBackToOr ? eligible : andResults;
      if (queryReferences.length && !exactArticleResults.length && !exactCodeResults.length) eligible = [];
      eligible.sort((a, b) =>
        b.score - a.score ||
        Number(b.isBase) - Number(a.isBase) ||
        String(a.natinf).localeCompare(String(b.natinf), "fr", { numeric: true })
      );
      const limit = Number.isInteger(filters.limit) ? Math.max(1, filters.limit) : 50;
      const results = eligible.slice(0, limit);
      const lowScore = results.length && results[0].score < 60;
      return {
        results,
        fellBackToOr,
        lowScore: Boolean(lowScore),
        ignoredTerms,
        suggestions: (!results.length || lowScore) ? findSuggestions(queryTerms, rawQuery, filters, queryReferences.length > 0 && !exactArticleResults.length && !exactCodeResults.length) : [],
        terms: queryTerms,
        total: eligible.length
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
