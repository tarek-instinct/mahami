const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const styles = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const TASKS_KEY = "mahami.tasks";
const CATEGORIES_KEY = "mahami.categories";

async function loadApp(initial) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => errors.push(error.message));
  virtualConsole.on("error", (message) => errors.push(String(message)));
  const store = Object.assign(Object.create(null), initial || Object.create(null));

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
  return { dom, errors, store };
}

test("32.3 the status region is always present and uses a polite non-disruptive live mode", async () => {
  const { dom, errors } = await loadApp({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const status = document.getElementById("app-status");
    assert.ok(status);
    assert.equal(status.hidden, false);
    assert.equal(status.getAttribute("role"), "status");
    assert.equal(status.getAttribute("aria-live"), "polite");
    assert.equal(status.getAttribute("aria-atomic"), "true");
    assert.equal(status.textContent, "");
  } finally {
    dom.window.close();
  }
});

test("32.3 stable focus targets exist and have a visible focus indicator", async () => {
  const { dom, errors } = await loadApp({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    ["task-form-heading", "task-list-heading"].forEach((id) => {
      const heading = document.getElementById(id);
      assert.equal(heading.getAttribute("tabindex"), "-1");
      heading.focus();
      assert.equal(document.activeElement, heading, `${id} must accept programmatic focus`);
    });
    assert.match(styles, /\[tabindex="-1"\]:focus/);
    assert.match(styles, /outline: 2px solid var\(--color-accent\)/);
  } finally {
    dom.window.close();
  }
});

test("32.3 keyboard tab order follows form, categories, search, filters and task list", async () => {
  const { dom, errors } = await loadApp({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const order = [
      "task-form-section", "category-manager-section", "task-list-section",
    ].map((id) => document.getElementById(id));
    for (let index = 1; index < order.length; index += 1) {
      assert.ok(
        order[index - 1].compareDocumentPosition(order[index]) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
        "sections must follow their visual order"
      );
    }
    const search = document.getElementById("task-search");
    const filters = document.getElementById("task-category-filter");
    const list = document.getElementById("task-list");
    assert.ok(search.compareDocumentPosition(filters) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
    assert.ok(filters.compareDocumentPosition(list) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);

    Array.from(document.querySelectorAll("[tabindex]")).forEach((element) => {
      const value = Number(element.getAttribute("tabindex"));
      assert.ok(value <= 0, "no positive tabindex may create a keyboard trap");
    });
  } finally {
    dom.window.close();
  }
});

test("32.3 completing a task announces its outcome without touching the search field", async () => {
  const task = { id: "task-1", title: "تقرير", notes: "", category: "", dueDate: "", status: "pending" };
  const { dom, errors } = await loadApp({ [TASKS_KEY]: JSON.stringify([task]), [CATEGORIES_KEY]: "[]" });
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const search = document.getElementById("task-search");
    search.focus();
    assert.equal(app.completeTask("task-1").ok, true);
    assert.equal(document.getElementById("app-status").textContent, "تم تحديد المهمة كمكتملة.");
    assert.equal(document.activeElement, search, "a hidden announcement must not move focus");

    search.value = "تقرير";
    search.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    assert.equal(document.getElementById("app-status").textContent, "تم تحديد المهمة كمكتملة.");
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 1);
  } finally {
    dom.window.close();
  }
});
