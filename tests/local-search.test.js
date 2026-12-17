"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const DATA = require("../natinf-data.json");
const SYNONYMS = require("../search-synonyms.js");
const CIRCUMSTANCES = require("../data/aggravantes.json");
const { createSearchEngine, extractReferences } = require("../local-search.js");
const { convertCsv } = require("../scripts/build-data.js");
const engine = createSearchEngine(DATA, SYNONYMS, CIRCUMSTANCES, require("../natinf-search-index.json"));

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
  ["Un homme casse une porte et vole dans une maison", "7154"],
  ["vol par effraction dans un local d’habitation", "7154"],
  ["vol avec effraction dans une maison", "7154"],
  ["coup de poing", "23"],
  ["feu rouge", "210"],
  ["griller le stop", "203"],
  ["sans ceinture", "12929"],
  ["stationnemant gênant", "6215"],
  ["telephonne volant", "23800"],
  ["R.412-30", "210"],
  ["R.412-6-1", "23800"],
  ["R41261", "23800"],
  ["R 412 6 1", "23800"],
  ["412.6.1", "23800"],
  ["L.234-1", "64"],
  ["L.235-1", "23761"],
  ["R.415-6", "203"]
];

for (const [query, expected] of expectedSearches) {
  test(`"${query}" returns NATINF ${expected}`, () => {
    const result = engine.search(query, { limit: 5 });
    assert.equal(result.results[0]?.natinf, expected);
  });
}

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
  assert.equal(result.fellBackToOr, true);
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

test("unknown aggravated combinations select the closest documented NATINF and explain the gap", () => {
  const theft = DATA.find((item) => item.natinf === "7151");
  const resolution = engine.resolveAggravation(theft, ["effraction-logement-entrepot", "reunion"]);
  assert.equal(resolution.record.natinf, "7154");
  assert.equal(resolution.mapped, true);
  assert.match(resolution.warning, /Aucun NATINF local ne correspond exactement/);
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
