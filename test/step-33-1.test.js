const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const TASKS_KEY = "mahami.tasks";
const CATEGORIES_KEY = "mahami.categories";
const ADDED = "تمت إضافة المهمة.";
const DELETED = "تم حذف المهمة.";
const FILTERS_CLEARED = "تم مسح عوامل التصفية.";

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

function makeTask(id, title) {
  return { id, title, notes: "", category: "", dueDate: "", status: "pending" };
}

function submitForm(window) {
  window.document.getElementById("task-form").dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true })
  );
}

function fillForm(document, title) {
  document.getElementById("task-title").value = title;
  document.getElementById("task-status").value = "pending";
}

function observeStatus(window) {
  const status = window.document.getElementById("app-status");
  const records = [];
  const observer = new window.MutationObserver((entries) => {
    entries.forEach((entry) => records.push(entry));
  });
  observer.observe(status, { childList: true, characterData: true, subtree: true });
  return {
    status,
    stop() {
      observer.disconnect();
      return records.slice();
    },
  };
}

function countWrites(records, text) {
  return records.filter((record) => {
    if (record.type === "characterData") return String(record.target.nodeValue || "").includes(text);
    return Array.from(record.addedNodes).some((node) => String(node.textContent || "").includes(text));
  }).length;
}

test("33.1 adding two tasks within five seconds rewrites the same announcement twice", async () => {
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const { document } = dom.window;
    const observed = observeStatus(dom.window);

    fillForm(document, "الأولى");
    submitForm(dom.window);
    assert.equal(observed.status.textContent, ADDED);
    fillForm(document, "الثانية");
    submitForm(dom.window);

    assert.equal(JSON.parse(state.store[TASKS_KEY]).length, 2);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const records = observed.stop();
    assert.equal(observed.status.textContent, ADDED);
    assert.equal(
      countWrites(records, ADDED),
      2,
      "a second distinct add must write the live region again even with identical text"
    );
  } finally {
    dom.window.close();
  }
});

test("33.1 deleting two tasks within five seconds rewrites the same announcement twice", async () => {
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([makeTask("task-1", "الأولى"), makeTask("task-2", "الثانية")]),
    [CATEGORIES_KEY]: "[]",
  });
  const { dom, errors } = await loadApp(state);
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const { MahamiApp: app } = dom.window;
    const observed = observeStatus(dom.window);

    assert.equal(app.deleteTask("task-1").ok, true);
    assert.equal(observed.status.textContent, DELETED);
    assert.equal(app.deleteTask("task-2").ok, true);

    await new Promise((resolve) => setTimeout(resolve, 0));
    const records = observed.stop();
    assert.equal(observed.status.textContent, DELETED);
    assert.equal(
      countWrites(records, DELETED),
      2,
      "a second distinct delete must write the live region again even with identical text"
    );
  } finally {
    dom.window.close();
  }
});

test("33.1 repeated clearFilters with no intervening mutation still announces only once", async () => {
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const { MahamiApp: app } = dom.window;
    const observed = observeStatus(dom.window);

    app.clearFilters();
    app.clearFilters();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const records = observed.stop();

    assert.equal(observed.status.textContent, FILTERS_CLEARED);
    assert.equal(countWrites(records, FILTERS_CLEARED), 1, "passive repeated calls must not spam");
  } finally {
    dom.window.close();
  }
});
