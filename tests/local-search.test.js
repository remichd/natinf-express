"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const DATA = require("../natinf-data.json");
const SYNONYMS = require("../search-synonyms.js");
const SEARCH_CONCEPTS = require("../data/search-concepts.json");
const CIRCUMSTANCES = require("../data/aggravantes.json");
const { createSearchEngine, extractReferences } = require("../local-search.js");
const { convertCsv } = require("../scripts/build-data.js");
const engine = createSearchEngine(DATA, SYNONYMS, CIRCUMSTANCES, require("../natinf-search-index.json"), [], SEARCH_CONCEPTS);

const expectedSearches = [
  ["7151", "7151"],
  ["23800", "23800"],
  ["7536", "7536"],
  ["210", "210"],
  ["203", "203"],
  ["12929", "12929"],
  ["256", "256"],
  ["6163", "6163"],
  ["41", "41"],
  ["23761", "23761"],
  ["180", "180"],
  ["7991", "7991"],
  ["7154", "7154"],
  ["7872", "7872"],
  ["7164", "7164"],
  ["23", "23"],
  ["227", "227"],
  ["6164", "6164"],
  ["12929", "12929"],
  ["25386", "25386"],
  ["25387", "25387"],
  ["11301", "11301"],
  ["11302", "11302"],
  ["21527", "21527"],
  ["21526", "21526"],
  ["portable au volant", "23800"],
  ["sans permis", "7536"],
  ["bourré au volant", "41"],
  ["conduite après stups", "23761"],
  ["shit", "180"],
  ["vol à l’étalage", "7151"],
  ["vol dans un magasin", "7151"],
  ["voler un objet", "7151"],
  ["Un homme casse une porte et vole dans une maison", "7154"],
  ["vol par effraction dans un local d’habitation", "7154"],
  ["vol avec effraction dans une maison", "7154"],
  ["coup de poing", "227"],
  ["feu rouge", "210"],
  ["griller le stop", "203"],
  ["sans ceinture", "12929"],
  ["telephonne volant", "23800"],
  ["R.412-30", "210"],
  ["R.412-6-1", "23800"],
  ["R41261", "23800"],
  ["R 412 6 1", "23800"],
  ["412.6.1", "23800"],
  ["R.415-6", "203"]
];

for (const [query, expected] of expectedSearches) {
  test(`"${query}" returns NATINF ${expected}`, () => {
    const result = engine.search(query, { limit: 5 });
    assert.equal(result.results[0]?.natinf, expected);
  });
}

const additionalCommonSearches = [
  ["utiliser son téléphone en voiture", "23800"],
  ["envoyer un sms au volant", "23800"],
  ["rouler sans assurance", "6163"],
  ["pas de permis de conduire", "7536"],
  ["excès vitesse cinquante", "21526"],
  ["excès de vitesse 40 km h", "21527"],
  ["excès de vitesse 50 km h", "21526"],
  ["conduire ivre", "41"],
  ["ivre au volant", "41"],
  ["fumer un joint", "180"],
  ["drogue", "180"],
  ["vol à la tire", "7151"],
  ["pickpocket", "7151"],
  ["voler dans un commerce", "7151"],
  ["feu tricolore rouge", "210"],
  ["stop", "203"],
  ["rouler à contresens", "256"],
  ["tapage nocturne", "6068"],
  ["voiture en double file", "7587"],
  ["vol par effraction maison", "7154"]
];

for (const [query, expected] of additionalCommonSearches) {
  test(`common query "${query}" returns NATINF ${expected}`, () => {
    assert.equal(engine.search(query, { limit: 5 }).results[0]?.natinf, expected);
  });
}

test("the base theft and weapon-qualified theft rank ahead of unrelated results", () => {
  assert.ok(engine.search("vol", { limit: 3 }).results.some((item) => item.natinf === "7151"));
  assert.equal(engine.search("vol avec arme", { limit: 5 }).results[0]?.natinf, "7164");
  assert.notEqual(engine.search("vol avec armé", { limit: 3 }).results[0]?.natinf, "7164");
});

test("unknown words are ignored without weakening the remaining AND search", () => {
  const result = engine.search("vol avec arme cagoulé", { limit: 5 });
  assert.equal(result.results[0]?.natinf, "7164");
  assert.deepEqual(result.ignoredTerms, ["cagoulé"]);
  assert.equal(result.fellBackToOr, false);
});

test("theft in a group and violence on a minor rank on their legal labels", () => {
  assert.equal(engine.search("vol en réunion", { limit: 5 }).results[0]?.natinf, "7872");
  const result = engine.search("violence mineur", { limit: 10 });
  const codes = result.results.map((item) => item.natinf);
  assert.ok(codes.indexOf("7184") < 5);
  assert.ok(codes.indexOf("7185") < 5);
  assert.ok(!codes.includes("1117"));
});

test("violence with an ITT over eight days and typo normalization rank correctly", () => {
  assert.ok(engine.search("violence itt supérieure 8 jours", { limit: 3 }).results.some((item) => item.natinf === "7183"));
  const exact = engine.search("violence mineur", { limit: 5 }).results.map((item) => item.natinf);
  const typo = engine.search("violance mineure", { limit: 5 }).results.map((item) => item.natinf);
  assert.deepEqual(typo, exact);
});

test("the editable synonym dictionary contains at least 150 aliases", () => {
  assert.ok(Object.keys(SYNONYMS).length >= 150);
});

test("article normalization accepts compact and separated references", () => {
  assert.deepEqual(extractReferences("R.412-6-1"), ["r41261"]);
  assert.deepEqual(extractReferences("R41261"), ["r41261"]);
  assert.deepEqual(extractReferences("412 6 1"), ["41261"]);
});

test("article matches suppress unrelated lexical results", () => {
  const result = engine.search("R.412-6-1", { limit: 10 });
  assert.equal(result.results[0]?.natinf, "23800");
  assert.ok(result.results.some((item) => item.natinf === "32124"));
});

test("all-terms search falls back to scored OR matches when needed", () => {
  const result = engine.search("feu absurdité", { limit: 10 });
  assert.equal(result.fellBackToOr, false);
  assert.deepEqual(result.ignoredTerms, ["absurdité"]);
  assert.ok(result.results.some((item) => item.natinf === "210"));
});

test("prefix and typo matching find the phone offense", () => {
  assert.equal(engine.search("teleph", { limit: 1 }).results[0]?.natinf, "23800");
  assert.equal(engine.search("telephonne volant", { limit: 1 }).results[0]?.natinf, "23800");
});

test("category, legal nature and keyword filters combine", () => {
  assert.equal(engine.search("sans permis", {
    nature: "delit",
    keywords: "conduire permis",
    limit: 10
  }).results[0]?.natinf, "7536");
  assert.equal(engine.search("7536", {
    nature: "crime",
    limit: 10
  }).results.length, 0);
});

test("C4 is recognized as a fourth-class contravention", () => {
  assert.equal(engine.search("210", { nature: "contravention-4", limit: 5 }).results[0]?.natinf, "210");
  assert.equal(engine.search("210", { nature: "crime", limit: 5 }).results.length, 0);
});

test("pre-search aggravation filters return only compatible offenses", () => {
  assert.deepEqual(engine.search("vol", { circumstances: ["effraction-logement-entrepot"], limit: 10 }).results.map((item) => item.natinf), ["7151"]);
  assert.equal(engine.search("violences", { circumstances: ["effraction-logement-entrepot"], limit: 10 }).results.length, 0);
});

test("unknown aggravated combinations keep the base NATINF instead of guessing", () => {
  const theft = DATA.find((item) => item.natinf === "7151");
  const resolution = engine.resolveAggravation(theft, ["effraction-logement-entrepot", "reunion"]);
  assert.equal(resolution.record.natinf, "7151");
  assert.equal(resolution.mapped, false);
  assert.match(resolution.warning, /combinaison exacte/);
});

test("keywords can retrieve a record even when the term is absent from its legal label", () => {
  const localEngine = createSearchEngine([
    { natinf: "999", libelle: "INFRACTION ROUTIERE", nature: "Délit", mots_cles: ["usage téléphone portable"] }
  ]);
  assert.equal(localEngine.search("portable", { limit: 1 }).results[0]?.natinf, "999");
});

test("the article search returns every NATINF linked to a shared legal reference", () => {
  const result = engine.search("311-1", { limit: 50 });
  assert.ok(result.results.some((item) => item.natinf === "7151"));
  assert.ok(result.results.every((item) => item.articleMatch));
});

test("an unsupported article is not invented", () => {
  assert.equal(engine.search("R.999-999", { limit: 10 }).results.length, 0);
});

test("an article-shaped query is not mistaken for a NATINF code", () => {
  const result = engine.search("222-13", { limit: 10 });
  assert.ok(result.results.length > 0);
  assert.ok(result.results.every((item) => item.natinf !== "22213"));
});

test("article searches return NATINF records linked to the requested official reference", () => {
  for (const [query, expected] of [["L.234-1", "64"], ["L.235-1", "23761"]]) {
    const result = engine.search(query, { limit: 50 });
    assert.ok(result.results.some((item) => item.natinf === expected && item.articleMatch));
  }
});

test("the imported open-data catalogue contains the complete CSV and legal fields", () => {
  assert.equal(DATA.length, 17239);
  assert.equal(new Set(DATA.map((item) => item.natinf)).size, DATA.length);
  const record = DATA.find((item) => item.natinf === "7151");
  assert.ok(record);
  assert.ok(record.libelle);
  assert.ok(record.texte_incrimination);
  assert.ok(record.texte_repression);
});

test("the CSV converter handles quoted delimiters and embedded newlines", () => {
  const converted = convertCsv([
    "Numéro NATINF;Nature de l'infraction;Qualification de l'infraction;Définie par;Réprimée par",
    '999;Délit;"INFRACTION; AVEC DESCRIPTION";"ART. 1',
    'ALINÉA 2";"ART. 2"'
  ].join("\n"));
  assert.equal(converted[0].natinf, "999");
  assert.equal(converted[0].libelle, "INFRACTION; AVEC DESCRIPTION");
  assert.equal(converted[0].texte_incrimination, "ART. 1\nALINÉA 2");
});

test("global taxonomy synonyms expand into legal vocabulary", () => {
  const localEngine = createSearchEngine([
    { natinf: "100", libelle: "VOL AVEC ARME", nature: "Crime", texte: "Article 311-8" }
  ], {}, {}, null, [{ definition: "vol avec arme", synonyms: ["braquage armé"] }]);
  assert.equal(localEngine.search("braquage armé", { limit: 1 }).results[0]?.natinf, "100");
});

test("an exact aggravation mapping never fabricates a missing NATINF record", () => {
  const base = { natinf: "100", libelle: "INFRACTION DE BASE" };
  const result = require("../local-search.js").resolveAggravation(
    base,
    ["effraction"],
    [base],
    { "100": { mappings: [{ circumstances: ["effraction"], natinf: "999", libelle: "FAUSSE FICHE" }] } }
  );
  assert.equal(result.record, base);
  assert.equal(result.record.natinf, "100");
  assert.equal(result.record.libelle, "INFRACTION DE BASE");
  assert.equal(result.mapped, false);
  assert.match(result.warning, /NATINF cible 999.*absent des données locales/);
});
