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

function watchRegion(window, element) {
  const changes = [];
  const observer = new window.MutationObserver((records) => {
    records.forEach(() => changes.push(element.textContent));
  });
  observer.observe(element, { childList: true, characterData: true, subtree: true });
  return {
    changes,
    disconnect() {
      observer.disconnect();
    },
  };
}

async function flushMutations() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function submit(window, formId) {
  window.document.getElementById(formId).dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true })
  );
}

test("34.1 a form validation error announces once through the role=alert element, not app-status", async () => {
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const errorRegion = document.getElementById("task-form-error");
    const status = document.getElementById("app-status");
    assert.equal(errorRegion.getAttribute("role"), "alert");
    assert.equal(status.getAttribute("role"), "status");
    assert.equal(status.textContent, "");

    const errorWatch = watchRegion(dom.window, errorRegion);
    const statusWatch = watchRegion(dom.window, status);
    submit(dom.window, "task-form");
    await flushMutations();
    errorWatch.disconnect();
    statusWatch.disconnect();

    assert.equal(errorRegion.hidden, false, "the validation error must be shown");
    assert.equal(errorRegion.textContent, "العنوان مطلوب.");
    assert.equal(
      status.textContent,
      "",
      "app-status must stay empty: the role=alert element already announces the error"
    );
    assert.ok(errorWatch.changes.length > 0, "the role=alert element must receive the message");
    assert.equal(
      statusWatch.changes.length,
      0,
      "the second live region must not be updated with the same error"
    );
  } finally {
    dom.window.close();
  }
});

test("34.1 a category validation error announces once through the role=alert element, not app-status", async () => {
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const errorRegion = document.getElementById("category-error");
    const status = document.getElementById("app-status");
    assert.equal(errorRegion.getAttribute("role"), "alert");
    assert.equal(status.textContent, "");

    document.getElementById("category-name").value = "   ";
    const errorWatch = watchRegion(dom.window, errorRegion);
    const statusWatch = watchRegion(dom.window, status);
    submit(dom.window, "category-add-form");
    await flushMutations();
    errorWatch.disconnect();
    statusWatch.disconnect();

    assert.equal(errorRegion.hidden, false, "the category validation error must be shown");
    assert.equal(errorRegion.textContent, "اسم الفئة مطلوب.");
    assert.equal(
      status.textContent,
      "",
      "app-status must stay empty for a category validation error"
    );
    assert.ok(errorWatch.changes.length > 0, "the role=alert element must receive the message");
    assert.equal(
      statusWatch.changes.length,
      0,
      "app-status must not repeat the category validation error"
    );
  } finally {
    dom.window.close();
  }
});

test("34.1 clearing an error keeps success announcements in app-status only", async () => {
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const errorRegion = document.getElementById("category-error");
    const status = document.getElementById("app-status");

    submit(dom.window, "category-add-form");
    assert.equal(errorRegion.hidden, false);
    assert.equal(status.textContent, "");

    document.getElementById("category-name").value = "عمل";
    submit(dom.window, "category-add-form");

    assert.equal(errorRegion.hidden, true, "clearing the error must hide the role=alert element");
    assert.equal(errorRegion.textContent, "");
    assert.equal(status.textContent, "تمت إضافة الفئة.");
  } finally {
    dom.window.close();
  }
});
