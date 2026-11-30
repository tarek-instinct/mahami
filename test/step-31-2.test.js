const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const TASKS_KEY = "mahami.tasks";
const CATEGORIES_KEY = "mahami.categories";
const ARABIC = /[\u0600-\u06FF]/;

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
            if (state.armed && key === TASKS_KEY) {
              state.readCount = (state.readCount || 0) + 1;
              if (state.readCount > 1) return state.changedRaw;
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

function click(dom, id) {
  dom.window.document.getElementById(id).dispatchEvent(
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

function storedTask(id) {
  return { id, title: "مهمة محفوظة", notes: "", category: "العمل", dueDate: "", status: "pending" };
}

test("31.2 malformed tasks show an Arabic error with retry and block every task mutation", async () => {
  const raw = "{broken json";
  const state = makeState({ [TASKS_KEY]: raw, [CATEGORIES_KEY]: JSON.stringify(["العمل"]) });
  const { dom, errors } = await loadApp(state);
  const document = dom.window.document;
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const panel = document.getElementById("storage-error");
    assert.ok(panel, "the storage error state must exist");
    assert.equal(panel.hidden, false);
    assert.match(document.getElementById("storage-error-message").textContent, ARABIC);
    assert.match(document.getElementById("storage-error-message").textContent, /قراءة/);
    assert.equal(document.getElementById("storage-retry").textContent, "إعادة المحاولة");
    assert.equal(app.getStorageStatus(app.STORAGE_KEY), "error");
    assert.equal(app.getStorageStatus(app.CATEGORY_STORAGE_KEY), "ok");
    assert.equal(document.getElementById("task-list-empty").hidden, true, "an error is not an empty list");
    assert.equal(document.getElementById("category-list-empty").hidden, true);

    submitTask(dom, "مهمة جديدة");
    assert.equal(app.updateTaskFromForm("task-x").reason, "storage");
    assert.equal(app.completeTask("task-x").reason, "storage");
    assert.equal(app.deleteTask("task-x").reason, "storage");
    assert.equal(app.startEdit("task-x").reason, "storage");
    assert.equal(app.renameCategory("العمل", "المشاريع").reason, "storage");
    assert.equal(app.deleteCategory("العمل").reason, "storage");
    assert.deepEqual(state.writes, []);
    assert.equal(state.store[TASKS_KEY], raw);
    assert.equal(state.store[CATEGORIES_KEY], JSON.stringify(["العمل"]));
    assert.match(document.getElementById("task-form-error").textContent, ARABIC);
    assert.match(document.getElementById("category-error").textContent, ARABIC);
  } finally {
    dom.window.close();
  }
});

test("31.2 a task read exception shows the error state and preserves the raw value", async () => {
  const raw = JSON.stringify([storedTask("task-x")]);
  const state = makeState({ [TASKS_KEY]: raw, [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state, { throwOnRead: [TASKS_KEY] });
  const document = dom.window.document;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(document.getElementById("storage-error").hidden, false);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
    submitTask(dom, "مهمة جديدة");
    assert.deepEqual(state.writes, []);
    assert.equal(state.store[TASKS_KEY], raw);
  } finally {
    dom.window.close();
  }
});

test("31.2 malformed categories block category writes while the task list stays usable", async () => {
  const raw = '{"categories":[]}';
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([storedTask("task-x")]),
    [CATEGORIES_KEY]: raw,
  });
  const { dom, errors } = await loadApp(state);
  const document = dom.window.document;
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(document.getElementById("storage-error").hidden, false);
    assert.equal(app.getStorageStatus(app.CATEGORY_STORAGE_KEY), "error");
    assert.equal(document.getElementById("category-list-empty").hidden, true);

    assert.equal(app.addCategory("العمل").reason, "storage");
    assert.equal(app.renameCategory("العمل", "المشاريع").reason, "storage");
    assert.equal(app.deleteCategory("العمل").reason, "storage");
    assert.deepEqual(state.writes, []);
    assert.equal(state.store[CATEGORIES_KEY], raw);

    assert.equal(app.completeTask("task-x").ok, true);
    assert.deepEqual(state.writes.map((entry) => entry[0]), [TASKS_KEY]);
    assert.equal(state.store[CATEGORIES_KEY], raw);
  } finally {
    dom.window.close();
  }
});

test("31.2 retry re-reads without writing and restores data once storage is readable", async () => {
  const raw = JSON.stringify([storedTask("task-x")]);
  const state = makeState({ [TASKS_KEY]: "{broken json", [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  const document = dom.window.document;
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const panel = document.getElementById("storage-error");
    click(dom, "storage-retry");
    assert.equal(panel.hidden, false, "a retry on broken storage keeps the error state");
    assert.equal(state.store[TASKS_KEY], "{broken json");
    assert.deepEqual(state.writes, []);

    state.store[TASKS_KEY] = raw;
    click(dom, "storage-retry");
    const result = app.retryStorage();
    assert.equal(result.ok, true);
    assert.equal(panel.hidden, true);
    assert.equal(app.getStorageStatus(app.STORAGE_KEY), "ok");
    assert.equal(state.store[TASKS_KEY], raw);
    assert.deepEqual(state.writes, [], "retry must read only, never overwrite");
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 1);
    assert.equal(document.querySelector("#task-list .task-title").textContent, "مهمة محفوظة");
    submitTask(dom, "مهمة ثانية");
    assert.equal(state.writes.length, 1, "mutations work again after recovery");
  } finally {
    dom.window.close();
  }
});

test("31.2 a valid empty store keeps the ordinary empty state and accepts writes", async () => {
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  const document = dom.window.document;
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(document.getElementById("storage-error").hidden, true);
    assert.equal(document.getElementById("task-list-empty").hidden, false);
    assert.equal(document.getElementById("category-list-empty").hidden, false);
    assert.equal(app.getStorageStatus(app.STORAGE_KEY), "ok");
    assert.equal(app.getStorageStatus(app.CATEGORY_STORAGE_KEY), "ok");
    assert.equal(app.addCategory("العمل").ok, true);
    submitTask(dom, "مهمة أولى");
    assert.deepEqual(state.writes.map((entry) => entry[0]), [CATEGORIES_KEY, TASKS_KEY]);
  } finally {
    dom.window.close();
  }
});

test("31.2 a write revalidates storage and refuses to overwrite a changed value", async () => {
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  state.changedRaw = JSON.stringify([storedTask("task-other")]);
  const { dom, errors } = await loadApp(state);
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    state.armed = true;
    state.readCount = 0;
    submitTask(dom, "مهمة جديدة");
    assert.deepEqual(state.writes, [], "a changed stored value must not be overwritten");
    assert.equal(state.store[TASKS_KEY], "[]");
    assert.equal(app.getStorageStatus(app.STORAGE_KEY), "error");
  } finally {
    dom.window.close();
  }
});
