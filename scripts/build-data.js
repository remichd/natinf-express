"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { createSearchEngine, normalize } = require("../local-search.js");
const curatedSynonyms = require("../search-synonyms.js");
const aggravantes = require("../data/aggravantes.json");
const searchConcepts = require("../data/search-concepts.json");

const ROOT = path.resolve(__dirname, "..");
const SOURCE = path.join(ROOT, "data/liste-natinf-octobre2026.csv");
const CACHE_FILE = path.join(ROOT, "data/taxonomy-cache.json");
const OUTPUTS = {
  data: path.join(ROOT, "natinf-data.json"),
  index: path.join(ROOT, "natinf-search-index.json"),
  taxonomy: path.join(ROOT, "natinf-taxonomy.json")
};
const TAXONOMY_ENDPOINTS = [
  "https://natinfo.app/api/taxonomy/synonyms/",
  "https://natinfo.app/api/taxonomy/acronyms/"
];
const CACHE_VERSION = 1;

function parseCsv(input, delimiter = ";") {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const character = input[i];
    if (quoted) {
      if (character === '"' && input[i + 1] === '"') {
        field += '"';
        i++;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === delimiter) {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && input[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((cell) => cell.length)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error("CSV invalide : champ entre guillemets non terminé.");
  if (field.length || row.length) {
    row.push(field);
    if (row.some((cell) => cell.length)) rows.push(row);
  }
  return rows;
}

function columnIndex(headers, expected) {
  const wanted = normalize(expected);
  const index = headers.findIndex((header) => normalize(header) === wanted);
  if (index < 0) throw new Error(`Colonne obligatoire absente du CSV : ${expected}`);
  return index;
}

function normalizeNature(value) {
  const source = value.trim();
  const match = source.match(/^Contravention de classe ([1-5])$/i);
  if (match) return `C${match[1]}`;
  if (/^D[ée]lit(?: douanier| fiscal)?$/i.test(source)) return "Délit";
  if (/^Crime$/i.test(source)) return "Crime";
  return source;
}

function convertCsv(csvText) {
  const [headers, ...rows] = parseCsv(csvText);
  if (!headers) throw new Error("Le CSV NATINF est vide.");
  const columns = {
    natinf: columnIndex(headers, "Numéro NATINF"),
    nature: columnIndex(headers, "Nature de l'infraction"),
    qualification: columnIndex(headers, "Qualification de l'infraction"),
    defined: columnIndex(headers, "Définie par"),
    punished: columnIndex(headers, "Réprimée par")
  };
  const seen = new Set();
  const records = rows.map((row, rowIndex) => {
    const natinf = String(row[columns.natinf] || "").trim();
    const libelle = String(row[columns.qualification] || "").trim();
    if (!/^\d+$/.test(natinf) || !libelle) {
      throw new Error(`Ligne CSV ${rowIndex + 2} : numéro NATINF ou qualification invalide.`);
    }
    if (seen.has(natinf)) throw new Error(`Numéro NATINF dupliqué dans le CSV : ${natinf}`);
    seen.add(natinf);
    const texte_incrimination = String(row[columns.defined] || "").trim();
    const texte_repression = String(row[columns.punished] || "").trim();
    return {
      natinf,
      libelle,
      nature: String(row[columns.nature] || "").trim(),
      texte_incrimination,
      texte_repression
    };
  });
  return records;
}

async function loadTaxonomyCache() {
  try {
    const stored = JSON.parse(await fs.readFile(CACHE_FILE, "utf8"));
    return stored.version === CACHE_VERSION ? stored.endpoints || {} : {};
  } catch (error) {
    if (error.code !== "ENOENT") console.warn("Cache de taxonomie illisible; récupération sans cache.", error.message);
    return {};
  }
}

function taxonomyRows(payload, type, url) {
  const rows = Array.isArray(payload) ? payload : payload?.results;
  if (!Array.isArray(rows)) throw new Error(`Format de taxonomie inattendu (${url}).`);
  return rows.filter((item) => item && typeof item.definition === "string" &&
    Array.isArray(item[type])).map((item) => ({
    definition: item.definition.trim(),
    [type]: item[type].filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim())
  })).filter((item) => item.definition && item[type].length);
}

async function refreshTaxonomy() {
  const cache = await loadTaxonomyCache();
  const updated = { ...cache };
  const results = await Promise.all(TAXONOMY_ENDPOINTS.map(async (url) => {
    const previous = cache[url] || {};
    const headers = { Accept: "application/json" };
    if (previous.etag) headers["If-None-Match"] = previous.etag;
    if (previous.lastModified) headers["If-Modified-Since"] = previous.lastModified;
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
      if (response.status === 304 && Array.isArray(previous.data)) return { url, data: previous.data };
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      const type = url.includes("/acronyms/") ? "acronyms" : "synonyms";
      const data = taxonomyRows(payload, type, url);
      updated[url] = {
        etag: response.headers.get("etag") || "",
        lastModified: response.headers.get("last-modified") || "",
        data
      };
      return { url, data };
    } catch (error) {
      console.warn(`Taxonomie non actualisée (${url}): ${error.message}`);
      return { url, data: Array.isArray(previous.data) ? previous.data : [] };
    }
  }));
  await fs.writeFile(CACHE_FILE, `${JSON.stringify({ version: CACHE_VERSION, endpoints: updated })}\n`);
  return results.flatMap(({ url, data }) => {
    const type = url.includes("/acronyms/") ? "acronyms" : "synonyms";
    return data.map((item) => ({ definition: item.definition, synonyms: item[type] }));
  });
}

async function build() {
  const csvBuffer = await fs.readFile(SOURCE);
  const csvText = new TextDecoder("windows-1252").decode(csvBuffer);
  const records = convertCsv(csvText);
  const sourceEngine = createSearchEngine(records);
  const synonyms = {};
  const localTaxonomy = [];
  for (const [alias, value] of Object.entries(curatedSynonyms)) {
    const canonical = typeof value === "string" ? value : String(value?.canonical || alias);
    const terms = sourceEngine.tokenize(canonical);
    const relevantCodes = (Array.isArray(value) ? value : value?.natinf || [])
      .map(String)
      .filter((code) => {
        const record = records.find((item) => item.natinf === code);
        if (!record || !terms.length) return false;
        const labelTerms = sourceEngine.tokenize(record.libelle);
        const overlap = terms.filter((term) => labelTerms.some((labelTerm) =>
          labelTerm === term || labelTerm.startsWith(term) || term.startsWith(labelTerm)
        )).length;
        return overlap / terms.length >= 0.4;
      });
    if (relevantCodes.length) synonyms[alias] = { natinf: [...new Set(relevantCodes)], canonical };
    localTaxonomy.push({ definition: canonical, synonyms: [alias] });
  }
  const remoteTaxonomy = process.argv.includes("--skip-taxonomy") ? [] : await refreshTaxonomy();
  const taxonomy = [...localTaxonomy, ...remoteTaxonomy];
  const engine = createSearchEngine(records, synonyms, aggravantes, null, [], searchConcepts);
  const searchIndex = engine.exportIndex();
  await Promise.all([
    fs.writeFile(OUTPUTS.data, JSON.stringify(records)),
    fs.writeFile(OUTPUTS.index, JSON.stringify(searchIndex)),
    fs.writeFile(OUTPUTS.taxonomy, JSON.stringify(taxonomy))
  ]);
  console.log(`Données NATINF générées : ${records.length} fiches, ${Object.keys(synonyms).length} synonymes locaux, ${taxonomy.length} entrées de taxonomie.`);
  for (const [name, filename] of Object.entries(OUTPUTS)) {
    const stat = await fs.stat(filename);
    console.log(`${name}: ${(stat.size / 1024 / 1024).toFixed(2)} MiB`);
  }
}

if (require.main === module) build().catch((error) => {
  console.error("Échec de génération des données NATINF :", error);
  process.exitCode = 1;
});

module.exports = { parseCsv, convertCsv, normalizeNature, build };
