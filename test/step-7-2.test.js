const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

test("7.2 styles.css loads and provides a consistent RTL responsive baseline", async () => {
  const document = new JSDOM(html).window.document;
  const link = document.querySelector('link[rel="stylesheet"]');
  assert.ok(link, "missing stylesheet link");
  assert.equal(link.getAttribute("href"), "styles.css");

  assert.ok(css.trim().length > 200, "stylesheet is too small to be a baseline");
  assert.match(css, /direction:\s*rtl/);
  assert.match(css, /box-sizing:\s*border-box/);
  assert.match(css, /max-width:\s*100%/);
  assert.match(css, /overflow-x:\s*hidden/);
  assert.match(css, /margin-inline/);
  assert.match(css, /padding-inline/);
  assert.match(css, /@media[^{]*max-width/);
  for (const selector of ["input", "textarea", "select", "button"]) {
    assert.match(css, new RegExp(`\\b${selector}\\b`), `missing styling for ${selector}`);
  }
  assert.doesNotMatch(css, /https?:\/\//i);

  const dom = new JSDOM(html, {
    url: `file://${path.join(root, "index.html")}`,
    resources: "usable",
  });
  await new Promise((resolve) => {
    if (dom.window.document.readyState === "complete") resolve();
    else dom.window.addEventListener("load", resolve, { once: true });
  });
  assert.ok(dom.window.document.styleSheets.length >= 1, "the local stylesheet did not load");
  dom.window.close();
});
