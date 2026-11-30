const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const TASKS_KEY = "mahami.tasks";
const CATEGORIES_KEY = "mahami.categories";

function makeState(initial) {
  return {
    store: Object.assign(Object.create(null), initial || Object.create(null)),
    writes: [],
  };
}

async function loadApp(state) {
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
            return Object.prototype.hasOwnProperty.call(state.store, key) ? state.store[key] : null;
          },
          setItem(key, value) {
            state.writes.push([key, String(value)]);
            state.store[key] = String(value);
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

function choose(dom, id, value) {
  const select = dom.window.document.getElementById(id);
  select.value = value;
  select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
}

function fillForm(document, values) {
  document.getElementById("task-title").value = values.title;
  document.getElementById("task-notes").value = values.notes || "";
  document.getElementById("task-category").value = values.category || "";
  document.getElementById("task-due-date").value = values.dueDate || "";
  document.getElementById("task-status").value = values.status;
}

function submitForm(dom) {
  dom.window.document.getElementById("task-form").dispatchEvent(
    new dom.window.Event("submit", { bubbles: true, cancelable: true })
  );
}

function visibleIds(document) {
  return Array.from(document.querySelectorAll("#task-list .task-item button.task-edit")).map(
    (button) => button.getAttribute("data-task-id")
  );
}

function optionValues(document, id) {
  return Array.from(document.getElementById(id).options).map((option) => option.value);
}

test("29.1 editing a task out of a task-only category clears the invalid filter and re-renders the list", async () => {
  const task = {
    id: "task-x",
    title: "مراجعة التقرير",
    notes: "ملاحظة",
    category: "العمل",
    dueDate: "2026-11-30",
    status: "pending",
  };
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([task]),
    [CATEGORIES_KEY]: JSON.stringify([]),
  });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    assert.deepEqual(optionValues(document, "task-category-filter"), ["", "العمل"]);
    choose(dom, "task-category-filter", "العمل");
    assert.deepEqual(visibleIds(document), ["task-x"]);

    assert.equal(app.startEdit("task-x").ok, true);
    fillForm(document, { title: task.title, notes: task.notes, category: "المنزل", status: "pending" });
    submitForm(dom);

    assert.equal(JSON.parse(state.store[TASKS_KEY])[0].category, "المنزل");
    assert.deepEqual(optionValues(document, "task-category-filter"), ["", "المنزل"]);
    assert.equal(document.getElementById("task-category-filter").value, "");
    assert.deepEqual(visibleIds(document), ["task-x"], "the remaining task must be visible after the filter is cleared");
    assert.equal(document.getElementById("task-search-empty").hidden, true);
    assert.equal(state.writes.length, 1);
  } finally {
    dom.window.close();
  }
});
