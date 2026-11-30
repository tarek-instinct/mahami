const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

const arabic = /[\u0600-\u06FF]/;

async function loadApp() {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => errors.push(error.message));
  virtualConsole.on("error", (message) => errors.push(String(message)));
  const dom = new JSDOM(html, {
    url: `file://${path.join(root, "index.html")}`,
    resources: "usable",
    runScripts: "dangerously",
    virtualConsole,
  });
  await new Promise((resolve) => {
    if (dom.window.document.readyState === "complete") resolve();
    else dom.window.addEventListener("load", resolve, { once: true });
  });
  return { dom, errors };
}

test("15.1 the agreed category model has its own storage key and keeps the task field explicit", async () => {
  const { dom, errors } = await loadApp();
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const app = dom.window.MahamiApp;
    assert.equal(app.CATEGORY_STORAGE_KEY, "mahami.categories");
    assert.notEqual(app.CATEGORY_STORAGE_KEY, app.STORAGE_KEY);
    assert.deepEqual(Array.from(app.TASK_FIELDS), ["title", "notes", "category", "dueDate", "status"]);
    assert.equal(app.TASK_FIELDS.indexOf("category"), 2, "category stays one of the five explicit fields");
  } finally {
    dom.window.close();
  }
});

test("15.1 the Arabic RTL page exposes labelled controls for adding and managing categories", () => {
  assert.match(html, /<html[^>]*\blang="ar"/i);
  assert.match(html, /<html[^>]*\bdir="rtl"/i);
  assert.doesNotMatch(html, /https?:\/\//i);

  const document = new JSDOM(html).window.document;
  const section = document.getElementById("category-manager-section");
  assert.ok(section, "missing category manager section");
  assert.equal(section.tagName, "SECTION");
  assert.ok(document.querySelector('[aria-labelledby="category-manager-heading"]'));

  for (const id of ["category-add-form", "category-rename-form", "category-list"]) {
    assert.ok(document.getElementById(id), `missing ${id}`);
  }
  for (const id of [
    "category-name",
    "category-rename-from",
    "category-rename-to",
    "task-category",
  ]) {
    const control = document.getElementById(id);
    assert.ok(control, `missing control ${id}`);
    const label = document.querySelector(`label[for="${id}"]`);
    assert.ok(label, `missing label for ${id}`);
    assert.match(label.textContent, arabic);
    assert.notEqual(control.getAttribute("tabindex"), "-1");
  }

  const errorRegion = document.getElementById("category-error");
  assert.ok(errorRegion);
  assert.equal(errorRegion.getAttribute("role"), "alert");
  assert.equal(errorRegion.hidden, true);
  assert.equal(errorRegion.textContent, "");

  const addButton = document.getElementById("category-add");
  const renameButton = document.getElementById("category-rename");
  assert.ok(addButton && renameButton);
  assert.match(addButton.textContent, arabic);
  assert.match(renameButton.textContent, arabic);
});

test("15.1 the task form offers available categories while keeping a free text input", () => {
  const document = new JSDOM(html).window.document;
  const input = document.getElementById("task-category");
  assert.equal(input.tagName, "INPUT");
  assert.equal(input.getAttribute("type"), "text");
  assert.equal(input.getAttribute("list"), "task-categories");
  const datalist = document.getElementById("task-categories");
  assert.ok(datalist);
  assert.equal(datalist.tagName, "DATALIST");
  assert.equal(datalist.id, input.getAttribute("list"));
});
