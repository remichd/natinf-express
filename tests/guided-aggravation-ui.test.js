"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const circumstances = require("../data/aggravantes.json");

test("aggravating circumstances are not offered before an offense is selected", () => {
  assert.match(html, /id="offense-selector"/);
  assert.match(html, /id="offense-select"/);
  assert.match(html, /value="">Choisir une infraction parmi les résultats/);
  assert.doesNotMatch(html, /id="circumstance-filter"/);
  assert.doesNotMatch(html, /id="circumstance-filters"/);
});

test("a new search clears the prior offense and its checked circumstances", () => {
  const searchStart = app.indexOf("function performSearch");
  const searchEnd = app.indexOf("function scheduleSearch", searchStart);
  const searchFlow = app.slice(searchStart, searchEnd);
  assert.match(searchFlow, /selectedRecordCode = ""/);
  assert.match(searchFlow, /checkedCircumstances\.clear\(\)/);
});

test("only circumstances documented for the selected NATINF are available", () => {
  assert.deepEqual(Object.keys(circumstances), ["7151"]);
  assert.match(app, /const config = CIRCUMSTANCES\[code\]/);
  assert.match(app, /data-record-circumstance/);
  assert.match(app, /engine\.resolveAggravation\(record, \[\.\.\.selected\]\)/);
});

test("an aggravated qualification is presented separately and can be toggled", () => {
  assert.match(app, /Qualification aggravée proposée/);
  assert.match(app, /data-show-aggravated/);
  assert.match(app, /Masquer et revenir à l'infraction initiale/);
});
