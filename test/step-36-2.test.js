const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

const seededTasks = [
  {
    id: "layout-task-1",
    title: "مراجعة تخطيط الواجهة",
    notes: "TableLayoutStressTokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    category: "عمل",
    dueDate: "2020-01-01",
    status: "pending",
  },
  {
    id: "layout-task-2",
    title: "مهمة ثانية",
    notes: "",
    category: "منزل",
    dueDate: "",
    status: "done",
  },
];

async function loadApp() {
  const store = {
    "mahami.tasks": JSON.stringify(seededTasks),
    "mahami.categories": JSON.stringify(["عمل", "منزل"]),
  };
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => errors.push(error.message));
  virtualConsole.on("error", (message) => errors.push(String(message)));

  const dom = new JSDOM(html, {
    url: `file://${path.join(root, "index.html")}`,
    resources: "usable",
    runScripts: "dangerously",
    virtualConsole,
    beforeParse(window) {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        value: {
          getItem(key) {
            return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
          },
          setItem(key, value) {
            store[key] = String(value);
          },
        },
      });
    },
  });
  await new Promise((resolve) => {
    if (dom.window.document.readyState === "complete") resolve();
    else dom.window.addEventListener("load", resolve, { once: true });
  });
  return { dom, errors };
}

test("36.2 the viewport meta, RTL shell and deferred native assets are intact", () => {
  const document = new JSDOM(html).window.document;
  assert.equal(document.documentElement.getAttribute("lang"), "ar");
  assert.equal(document.documentElement.getAttribute("dir"), "rtl");
  const viewport = document.querySelector('meta[name="viewport"]');
  assert.ok(viewport);
  assert.match(viewport.getAttribute("content"), /width=device-width/);
  assert.match(viewport.getAttribute("content"), /initial-scale=1/);
  const stylesheet = document.querySelector('link[rel="stylesheet"]');
  assert.ok(stylesheet);
  assert.equal(stylesheet.getAttribute("href"), "styles.css");
  const script = document.querySelector("script[src='app.js']");
  assert.ok(script);
  assert.equal(script.getAttribute("defer"), "");
});

test("36.2 the responsive CSS invariants measured in Chrome are unchanged", () => {
  assert.match(css, /\*,\s*\*::before,\s*\*::after\s*\{\s*box-sizing:\s*border-box/);
  assert.match(css, /body\s*\{[^}]*max-width:\s*100%/);
  assert.match(css, /\.site-header,\s*\.site-main,\s*\.site-footer\s*\{[^}]*max-width:\s*60rem[^}]*padding-inline:\s*var\(--spacing\)/);
  assert.match(css, /\.task-filters\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(css, /\.category-form\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(css, /\.form-actions\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(css, /input\[type="text"\][\s\S]*?width:\s*100%;[\s\S]*?max-width:\s*100%/);
  assert.match(css, /\.task-item\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(css, /@media\s*\(max-width:\s*40rem\)/);
  assert.match(css, /@media\s*\(max-width:\s*40rem\)\s*\{[\s\S]*--spacing:\s*0\.75rem[\s\S]*width:\s*100%/);
});

test("36.2 rendering seeded stress content injects no inline fixed widths", async () => {
  const { dom, errors } = await loadApp();
  assert.deepEqual(errors, []);
  const document = dom.window.document;
  const rendered = document.querySelectorAll("#task-list .task-item, #category-list .category-item");
  assert.equal(rendered.length, 4);
  rendered.forEach((element) => {
    assert.equal(element.getAttribute("style"), null);
    assert.equal(element.style.width, "");
  });
  assert.equal(document.querySelectorAll("#task-list .task-title").length, 2);
  assert.match(document.querySelector("#task-list .task-title").textContent, /مراجعة تخطيط الواجهة/);
  dom.window.close();
});

test("36.2 jsdom geometry is zero, so this suite cannot prove visual layout", async () => {
  const { dom } = await loadApp();
  const document = dom.window.document;
  const rect = document.getElementById("task-form-section").getBoundingClientRect();
  assert.equal(rect.width, 0);
  assert.equal(rect.height, 0);
  assert.equal(document.documentElement.scrollWidth, 0);
  dom.window.close();
});
