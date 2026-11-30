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

async function loadApp(state, options) {
  const config = options || {};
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
            if (config.throwOnRead && config.throwOnRead.indexOf(key) !== -1) {
              throw new Error("storage read failed");
            }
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

function submitTask(dom, title) {
  const document = dom.window.document;
  document.getElementById("task-title").value = title;
  document.getElementById("task-status").value = "pending";
  document.getElementById("task-form").dispatchEvent(
    new dom.window.Event("submit", { bubbles: true, cancelable: true })
  );
}

test("31.1 malformed task JSON stays unchanged and a new task cannot overwrite it", async () => {
  const raw = "{broken json";
  const state = makeState({ [TASKS_KEY]: raw, [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(Array.from(dom.window.MahamiApp.loadTasks()), []);
    submitTask(dom, "مهمة جديدة");
    assert.equal(state.store[TASKS_KEY], raw, "the unreadable original value must remain unchanged");
    assert.deepEqual(state.writes, [], "a failed read must never be replaced by a new collection");
  } finally {
    dom.window.close();
  }
});

test("31.1 a task storage read exception stays unchanged and a new task cannot overwrite it", async () => {
  const raw = JSON.stringify([{ id: "task-1", title: "مهمة محفوظة", status: "pending" }]);
  const state = makeState({ [TASKS_KEY]: raw, [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state, { throwOnRead: [TASKS_KEY] });
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(Array.from(dom.window.MahamiApp.loadTasks()), []);
    submitTask(dom, "مهمة جديدة");
    assert.equal(state.store[TASKS_KEY], raw, "the original value must remain unchanged");
    assert.deepEqual(state.writes, [], "a read exception must never be replaced by a new collection");
  } finally {
    dom.window.close();
  }
});

test("31.1 a wrong category root shape stays unchanged and addCategory cannot overwrite it", async () => {
  const raw = '{"categories":["العمل"]}';
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: raw });
  const { dom, errors } = await loadApp(state);
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(Array.from(dom.window.MahamiApp.loadCategories()), []);
    const result = dom.window.MahamiApp.addCategory("العمل");
    assert.equal(result.ok, false);
    assert.equal(state.store[CATEGORIES_KEY], raw, "the unreadable category value must remain unchanged");
    assert.deepEqual(state.writes, [], "a failed category read must never be replaced");
  } finally {
    dom.window.close();
  }
});

test("31.1 a successfully read empty collection remains a distinct valid empty state", async () => {
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  const document = dom.window.document;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(Array.from(dom.window.MahamiApp.loadTasks()), []);
    assert.deepEqual(Array.from(dom.window.MahamiApp.loadCategories()), []);
    assert.equal(document.getElementById("task-list-empty").hidden, false);
    assert.equal(document.getElementById("category-list-empty").hidden, false);
    submitTask(dom, "مهمة أولى");
    assert.equal(state.writes.length, 1, "a valid empty store still accepts a new task");
    assert.equal(JSON.parse(state.store[TASKS_KEY])[0].title, "مهمة أولى");
  } finally {
    dom.window.close();
  }
});
