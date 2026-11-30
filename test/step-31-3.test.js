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

function clickRetry(dom) {
  dom.window.document.getElementById("storage-retry").dispatchEvent(
    new dom.window.Event("click", { bubbles: true, cancelable: true })
  );
}

function submitTask(dom, title) {
  const document = dom.window.document;
  document.getElementById("task-title").value = title;
  document.getElementById("task-status").value = "pending";
  document.getElementById("task-form").dispatchEvent(
    new dom.window.Event("submit", { bubbles: true, cancelable: true })
  );
}

test("31.3 an unreadable task store survives reload and explicit retry recovers it without data loss", async () => {
  const healthyTasks = JSON.stringify([
    { id: "task-1", title: "مهمة محفوظة", notes: "ملاحظة", category: "العمل", dueDate: "", status: "pending" },
  ]);
  const state = makeState({ [TASKS_KEY]: "{broken json", [CATEGORIES_KEY]: JSON.stringify(["العمل"]) });
  const first = await loadApp(state);
  try {
    assert.deepEqual(first.errors, [], `script errors: ${first.errors.join("; ")}`);
    assert.equal(first.dom.window.document.getElementById("storage-error").hidden, false);
    submitTask(first.dom, "مهمة جديدة");
    assert.deepEqual(state.writes, []);
    assert.equal(state.store[TASKS_KEY], "{broken json");
  } finally {
    first.dom.window.close();
  }

  const second = await loadApp(state);
  try {
    assert.deepEqual(second.errors, [], `script errors: ${second.errors.join("; ")}`);
    const document = second.dom.window.document;
    assert.equal(document.getElementById("storage-error").hidden, false);
    assert.deepEqual(state.writes, [], "reload must not rewrite unreadable data");
    assert.equal(state.store[TASKS_KEY], "{broken json");

    state.store[TASKS_KEY] = healthyTasks;
    clickRetry(second.dom);
    assert.equal(document.getElementById("storage-error").hidden, true);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 1);
    assert.equal(document.querySelector("#task-list .task-title").textContent, "مهمة محفوظة");
    assert.equal(state.store[TASKS_KEY], healthyTasks);
    assert.deepEqual(state.writes, [], "retry must not write to storage");

    submitTask(second.dom, "مهمة ثانية");
    assert.deepEqual(state.writes.map((entry) => entry[0]), [TASKS_KEY]);
    assert.equal(JSON.parse(state.store[TASKS_KEY]).length, 2);
    assert.equal(JSON.parse(state.store[TASKS_KEY])[0].title, "مهمة محفوظة");
  } finally {
    second.dom.window.close();
  }
});

test("31.3 an unreadable category store survives reload and retry restores categories and task links", async () => {
  const tasks = JSON.stringify([
    { id: "task-1", title: "مهمة", notes: "", category: "العمل", dueDate: "", status: "pending" },
  ]);
  const categories = JSON.stringify(["العمل", "المنزل"]);
  const state = makeState({ [TASKS_KEY]: tasks, [CATEGORIES_KEY]: '{"bad":"shape"}' });
  const first = await loadApp(state);
  try {
    assert.deepEqual(first.errors, [], `script errors: ${first.errors.join("; ")}`);
    assert.equal(first.dom.window.document.getElementById("storage-error").hidden, false);
    assert.equal(first.dom.window.MahamiApp.addCategory("عاجل").ok, false);
    assert.deepEqual(state.writes, []);
  } finally {
    first.dom.window.close();
  }

  const second = await loadApp(state);
  try {
    assert.deepEqual(second.errors, [], `script errors: ${second.errors.join("; ")}`);
    const document = second.dom.window.document;
    assert.equal(document.getElementById("storage-error").hidden, false);
    assert.equal(document.querySelectorAll("#category-list .category-item").length, 0);
    assert.equal(document.getElementById("task-category-filter").options.length, 1);
    assert.deepEqual(state.writes, []);

    state.store[CATEGORIES_KEY] = categories;
    clickRetry(second.dom);
    assert.equal(document.getElementById("storage-error").hidden, true);
    assert.deepEqual(
      Array.from(document.querySelectorAll("#category-list .category-name")).map((item) => item.textContent),
      ["العمل", "المنزل"]
    );
    assert.deepEqual(
      Array.from(document.getElementById("task-category-filter").options).map((option) => option.value),
      ["", "العمل", "المنزل"]
    );
    assert.equal(document.querySelector("#task-list .task-category").textContent, "العمل");
    assert.equal(state.store[TASKS_KEY], tasks);
    assert.equal(state.store[CATEGORIES_KEY], categories);
    assert.deepEqual(state.writes, []);

    assert.equal(second.dom.window.MahamiApp.renameCategory("العمل", "المشاريع").ok, true);
    assert.deepEqual(state.writes.map((entry) => entry[0]), [TASKS_KEY, CATEGORIES_KEY]);
    assert.equal(JSON.parse(state.store[TASKS_KEY])[0].category, "المشاريع");
  } finally {
    second.dom.window.close();
  }
});

test("31.3 a transient read exception is reported, survives reload, and clears on the next read", async () => {
  const tasks = JSON.stringify([
    { id: "task-1", title: "مهمة محفوظة", notes: "", category: "", dueDate: "", status: "pending" },
  ]);
  const state = makeState({ [TASKS_KEY]: tasks, [CATEGORIES_KEY]: "[]" });
  const first = await loadApp(state, { throwOnRead: [TASKS_KEY] });
  try {
    assert.deepEqual(first.errors, [], `script errors: ${first.errors.join("; ")}`);
    assert.equal(first.dom.window.document.getElementById("storage-error").hidden, false);
    assert.equal(first.dom.window.MahamiApp.submitTask().reason, "storage");
    assert.deepEqual(state.writes, []);
    assert.equal(state.store[TASKS_KEY], tasks);
  } finally {
    first.dom.window.close();
  }

  const second = await loadApp(state);
  try {
    assert.deepEqual(second.errors, [], `script errors: ${second.errors.join("; ")}`);
    const document = second.dom.window.document;
    assert.equal(document.getElementById("storage-error").hidden, true);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 1);
    assert.deepEqual(state.writes, []);
    assert.equal(state.store[TASKS_KEY], tasks);
  } finally {
    second.dom.window.close();
  }
});

test("31.3 both keys failing show one combined error and recover only after both are readable", async () => {
  const tasks = JSON.stringify([{ id: "task-1", title: "مهمة", notes: "", category: "", dueDate: "", status: "done" }]);
  const state = makeState({ [TASKS_KEY]: "{broken", [CATEGORIES_KEY]: "{broken" });
  const { dom, errors } = await loadApp(state);
  const document = dom.window.document;
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const panel = document.getElementById("storage-error");
    assert.equal(panel.hidden, false);
    const message = document.getElementById("storage-error-message").textContent;
    assert.match(message, / المهام والفئات /);
    assert.equal(app.getStorageStatus(app.STORAGE_KEY), "error");
    assert.equal(app.getStorageStatus(app.CATEGORY_STORAGE_KEY), "error");

    state.store[TASKS_KEY] = tasks;
    clickRetry(dom);
    assert.equal(panel.hidden, false);
    assert.equal(app.getStorageStatus(app.CATEGORY_STORAGE_KEY), "error");

    state.store[CATEGORIES_KEY] = "[]";
    clickRetry(dom);
    assert.equal(panel.hidden, true);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 1);
    assert.deepEqual(state.writes, []);
    assert.equal(state.store[TASKS_KEY], tasks);
  } finally {
    dom.window.close();
  }
});
