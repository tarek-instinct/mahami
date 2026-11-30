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

function dispatchClick(window, element) {
  element.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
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

test("32.1 starting an edit moves keyboard focus to the task title field", async () => {
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([makeTask("task-1", "مراجعة التقرير")]),
    [CATEGORIES_KEY]: "[]",
  });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const editButton = document.querySelector('#task-list button.task-edit[data-task-id="task-1"]');
    assert.ok(editButton, "missing edit control for the task");
    assert.equal(editButton.getAttribute("aria-label"), "تعديل هذه المهمة");
    editButton.focus();
    assert.equal(document.activeElement, editButton);

    dispatchClick(dom.window, editButton);

    assert.equal(app.isEditing(), true);
    assert.equal(
      document.activeElement,
      document.getElementById("task-title"),
      "focus must move to the title field when editing begins"
    );
  } finally {
    dom.window.close();
  }
});

test("32.1 cancelling an edit returns focus to the originating edit control", async () => {
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([makeTask("task-1", "مراجعة التقرير")]),
    [CATEGORIES_KEY]: "[]",
  });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const editButton = document.querySelector('#task-list button.task-edit[data-task-id="task-1"]');
    assert.ok(editButton);
    dispatchClick(dom.window, editButton);
    assert.equal(app.isEditing(), true);

    document.getElementById("task-title").focus();
    app.cancelEdit();

    assert.equal(app.isEditing(), false);
    assert.equal(
      document.activeElement,
      editButton,
      "focus must return to the edit control that started the edit"
    );
  } finally {
    dom.window.close();
  }
});

test("32.1 deleting the focused task moves focus to a remaining task action", async () => {
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([makeTask("task-1", "الأولى"), makeTask("task-2", "الثانية")]),
    [CATEGORIES_KEY]: "[]",
  });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const deleteButton = document.querySelector('#task-list button.task-delete[data-task-id="task-2"]');
    assert.ok(deleteButton);
    deleteButton.focus();
    assert.equal(document.activeElement, deleteButton);

    dispatchClick(dom.window, deleteButton);

    assert.equal(document.querySelectorAll("#task-list .task-item").length, 1);
    const remainingEdit = document.querySelector("#task-list button.task-edit");
    assert.ok(remainingEdit, "the remaining task must expose an edit action");
    assert.equal(remainingEdit.getAttribute("aria-label"), "تعديل هذه المهمة");
    assert.equal(
      document.activeElement,
      remainingEdit,
      "focus must land on an action of a remaining task"
    );
  } finally {
    dom.window.close();
  }
});

test("32.1 deleting the last focused task moves focus to a stable list target", async () => {
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([makeTask("task-1", "الوحيدة")]),
    [CATEGORIES_KEY]: "[]",
  });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const deleteButton = document.querySelector('#task-list button.task-delete[data-task-id="task-1"]');
    assert.ok(deleteButton);
    deleteButton.focus();

    dispatchClick(dom.window, deleteButton);

    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
    const stableTarget = document.getElementById("task-list-heading");
    assert.ok(stableTarget, "a stable list focus target is required");
    assert.equal(
      document.activeElement,
      stableTarget,
      "focus must move to a stable list target when no task remains"
    );
  } finally {
    dom.window.close();
  }
});

test("32.1 a successful add produces one concise Arabic live status announcement", async () => {
  const state = makeState({
    [TASKS_KEY]: "[]",
    [CATEGORIES_KEY]: "[]",
  });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const status = document.getElementById("app-status");
    assert.ok(status, "a live status region is required");
    assert.equal(status.getAttribute("role"), "status");
    assert.equal(status.getAttribute("aria-live"), "polite");
    assert.equal(status.textContent.trim(), "");

    fillForm(document, "مهمة جديدة");
    submitForm(dom.window);

    assert.equal(JSON.parse(state.store[TASKS_KEY]).length, 1);
    assert.match(status.textContent, /^تمت إضافة المهمة\.$/);
  } finally {
    dom.window.close();
  }
});

test("32.1 repeating the same outcome does not repeat the announcement", async () => {
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const status = document.getElementById("app-status");
    assert.ok(status, "a live status region is required");
    const mutations = [];
    const observer = new dom.window.MutationObserver((records) => {
      records.forEach((record) => mutations.push(record));
    });
    observer.observe(status, { childList: true, characterData: true, subtree: true });

    app.clearFilters();
    app.clearFilters();
    await new Promise((resolve) => setTimeout(resolve, 0));
    observer.disconnect();

    assert.equal(status.textContent, "تم مسح عوامل التصفية.");
    assert.equal(mutations.length, 1, "the identical announcement must not be repeated");
  } finally {
    dom.window.close();
  }
});

test("32.1 a validation error is announced concisely in Arabic", async () => {
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    submitForm(dom.window);

    const status = document.getElementById("app-status");
    assert.ok(status, "a live status region is required");
    assert.equal(
      status.textContent,
      "",
      "the role=alert error element announces the validation error; app-status must stay empty"
    );
    assert.equal(document.getElementById("task-form-error").textContent, "العنوان مطلوب.");
  } finally {
    dom.window.close();
  }
});

test("32.1 visible focus is styled for all controls and programmatic focus targets", async () => {
  assert.match(styles, /button:focus-visible/, "buttons need a visible focus style");
  assert.match(styles, /input:focus-visible/, "text inputs need a visible focus style");
  assert.match(styles, /textarea:focus-visible/, "text areas need a visible focus style");
  assert.match(styles, /select:focus-visible/, "selects need a visible focus style");
  assert.match(
    styles,
    /\[tabindex="-1"\]:focus/,
    "programmatic focus targets must also show a visible focus indicator"
  );
});
