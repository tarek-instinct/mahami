const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

test("7.1 index.html is a semantic Arabic RTL page with only local references", () => {
  assert.match(html, /<html[^>]*\blang="ar"/i);
  assert.match(html, /<html[^>]*\bdir="rtl"/i);

  const document = new JSDOM(html).window.document;
  assert.equal(document.documentElement.lang, "ar");
  assert.equal(document.documentElement.dir, "rtl");

  for (const tag of ["header", "main", "footer"]) {
    assert.ok(document.querySelector(tag), `missing semantic region ${tag}`);
  }

  const formSection = document.getElementById("task-form-section");
  const listSection = document.getElementById("task-list-section");
  const form = document.getElementById("task-form");
  const list = document.getElementById("task-list");
  assert.ok(formSection && formSection.tagName === "SECTION");
  assert.ok(listSection && listSection.tagName === "SECTION");
  assert.ok(form && form.tagName === "FORM");
  assert.ok(list && list.tagName === "UL");

  const stylesheet = document.querySelector('link[rel="stylesheet"]');
  assert.ok(stylesheet, "missing local stylesheet link");
  assert.equal(stylesheet.getAttribute("href"), "styles.css");

  const script = document.querySelector("script[src]");
  assert.ok(script, "missing local script tag");
  assert.equal(script.getAttribute("src"), "app.js");
  assert.notEqual(script.getAttribute("defer"), null, "app.js must be deferred");

  const references = [...document.querySelectorAll("[src], [href]")]
    .map((element) => element.getAttribute("src") || element.getAttribute("href"));
  for (const reference of references) {
    assert.ok(reference, "empty resource reference");
    assert.doesNotMatch(reference, /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i, `external resource ${reference}`);
  }
  assert.doesNotMatch(html, /https?:\/\//i);
});
