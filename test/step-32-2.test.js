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

function makeTask(id, title, overrides) {
  return Object.assign(
    { id, title, notes: "", category: "", dueDate: "", status: "pending" },
    overrides || {}
  );
}

function dispatchClick(window, element) {
  element.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
}

function submitForm(window) {
  window.document.getElementById("task-form").dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true })
  );
}

function fillForm(document, values) {
  document.getElementById("task-title").value = values.title;
  document.getElementById("task-notes").value = values.notes || "";
  document.getElementById("task-category").value = values.category || "";
  document.getElementById("task-status").value = values.status || "pending";
}

function statusText(document) {
  return document.getElementById("app-status").textContent;
}

test("32.2 keyboard-activating an edit action focuses and selects the title field", async () => {
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([makeTask("task-1", "مراجعة التقرير")]),
    [CATEGORIES_KEY]: "[]",
  });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const editButton = document.querySelector('#task-list button.task-edit[data-task-id="task-1"]');
    editButton.focus();
    const pressed = new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    editButton.dispatchEvent(pressed);
    assert.equal(pressed.defaultPrevented, false, "the button must not trap the Enter key");
    dispatchClick(dom.window, editButton);

    assert.equal(app.isEditing(), true);
    const title = document.getElementById("task-title");
    assert.equal(document.activeElement, title);
    assert.equal(title.value, "مراجعة التقرير");
    assert.equal(title.selectionStart, 0);
    assert.equal(title.selectionEnd, title.value.length);
  } finally {
    dom.window.close();
  }
});

test("32.2 cancelling returns focus to the edit control, or to the list when it is gone", async () => {
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([makeTask("task-1", "الأولى")]),
    [CATEGORIES_KEY]: "[]",
  });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const editButton = document.querySelector('#task-list button.task-edit[data-task-id="task-1"]');
    dispatchClick(dom.window, editButton);
    document.getElementById("task-title").focus();
    app.cancelEdit();
    assert.equal(document.activeElement, editButton);
    assert.equal(statusText(document), "تم إلغاء التعديل.");

    dispatchClick(dom.window, editButton);
    state.store[TASKS_KEY] = "[]";
    app.refresh();
    assert.equal(document.contains(editButton), false);
    app.cancelEdit();
    assert.equal(document.activeElement, document.getElementById("task-list-heading"));
  } finally {
    dom.window.close();
  }
});

test("32.2 deleting a focused task lands focus on a remaining action or the list heading", async () => {
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([
      makeTask("task-1", "الأولى"),
      makeTask("task-2", "الثانية"),
      makeTask("task-3", "الثالثة"),
    ]),
    [CATEGORIES_KEY]: "[]",
  });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const middleDelete = document.querySelector('#task-list button.task-delete[data-task-id="task-2"]');
    middleDelete.focus();
    dispatchClick(dom.window, middleDelete);
    const remainingEdits = Array.from(document.querySelectorAll("#task-list button.task-edit"));
    assert.deepEqual(
      remainingEdits.map((button) => button.getAttribute("data-task-id")),
      ["task-1", "task-3"]
    );
    assert.equal(document.activeElement, remainingEdits[1], "focus moves to the next task's action");
    assert.equal(statusText(document), "تم حذف المهمة.");

    const lastDelete = document.querySelector('#task-list button.task-delete[data-task-id="task-3"]');
    lastDelete.focus();
    dispatchClick(dom.window, lastDelete);
    assert.equal(document.activeElement, document.querySelector('#task-list button.task-edit[data-task-id="task-1"]'));

    const firstDelete = document.querySelector('#task-list button.task-delete[data-task-id="task-1"]');
    firstDelete.focus();
    dispatchClick(dom.window, firstDelete);
    assert.equal(document.activeElement, document.getElementById("task-list-heading"));
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
  } finally {
    dom.window.close();
  }
});

test("32.2 deleting a task without focusing its row does not steal focus", async () => {
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([makeTask("task-1", "الأولى"), makeTask("task-2", "الثانية")]),
    [CATEGORIES_KEY]: "[]",
  });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const search = document.getElementById("task-search");
    search.focus();
    assert.equal(app.deleteTask("task-2").ok, true);
    assert.equal(document.activeElement, search);
  } finally {
    dom.window.close();
  }
});

test("32.2 add, edit and category outcomes announce one concise Arabic message", async () => {
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    fillForm(document, { title: "مهمة جديدة" });
    submitForm(dom.window);
    assert.equal(statusText(document), "تمت إضافة المهمة.");

    dispatchClick(dom.window, document.querySelector("#task-list button.task-edit"));
    fillForm(document, { title: "مهمة معدلة" });
    submitForm(dom.window);
    assert.equal(statusText(document), "تم حفظ التعديلات.");
    assert.equal(JSON.parse(state.store[TASKS_KEY])[0].title, "مهمة معدلة");

    document.getElementById("category-name").value = "العمل";
    document.getElementById("category-add-form").dispatchEvent(
      new dom.window.Event("submit", { bubbles: true, cancelable: true })
    );
    assert.equal(statusText(document), "تمت إضافة الفئة.");

    document.getElementById("category-rename-from").value = "العمل";
    document.getElementById("category-rename-to").value = "المشاريع";
    document.getElementById("category-rename-form").dispatchEvent(
      new dom.window.Event("submit", { bubbles: true, cancelable: true })
    );
    assert.equal(statusText(document), "تم تغيير اسم الفئة.");

    const deleteCategoryButton = document.querySelector('#category-list button[data-action="delete-category"]');
    dispatchClick(dom.window, deleteCategoryButton);
    assert.equal(statusText(document), "تم حذف الفئة.");
  } finally {
    dom.window.close();
  }
});

test("32.2 errors announce concisely while typing in search stays silent", async () => {
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([makeTask("task-1", "تقرير")]),
    [CATEGORIES_KEY]: "[]",
  });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    submitForm(dom.window);
    assert.equal(
      statusText(document),
      "",
      "the validation error is announced by the role=alert element, not app-status"
    );

    const search = document.getElementById("task-search");
    search.value = "تقرير";
    search.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    assert.equal(statusText(document), "", "typing must not add an app-status announcement");

    app.clearFilters();
    assert.equal(statusText(document), "تم مسح عوامل التصفية.");
    assert.match(statusText(document), ARABIC);
    assert.ok(statusText(document).length <= 40, "announcements must stay concise");
  } finally {
    dom.window.close();
  }
});

test("32.2 every keyboard workflow control has an Arabic accessible name and a logical tab order", async () => {
  const state = makeState({ [TASKS_KEY]: "[]", [CATEGORIES_KEY]: "[]" });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const labelled = [
      "task-title", "task-notes", "task-category", "task-due-date", "task-status",
      "task-search", "task-category-filter", "task-status-filter",
      "category-name", "category-rename-from", "category-rename-to",
    ];
    labelled.forEach((id) => {
      const label = document.querySelector(`label[for="${id}"]`);
      assert.ok(label, `missing label for ${id}`);
      assert.match(label.textContent, ARABIC, `${id} needs an Arabic label`);
      const control = document.getElementById(id);
      assert.ok(control.tabIndex >= 0, `${id} must be keyboard reachable`);
    });

    ["task-submit", "task-filters-clear", "category-add", "category-rename", "storage-retry"].forEach((id) => {
      const button = document.getElementById(id);
      assert.match(button.textContent, ARABIC, `${id} needs an Arabic name`);
      assert.ok(button.tabIndex >= 0, `${id} must be keyboard reachable`);
    });

    const app = dom.window.MahamiApp;
    app.saveTasks([makeTask("task-1", "مهمة")]);
    app.refresh();
    Array.from(document.querySelectorAll("#task-list button[data-action]")).forEach((button) => {
      const name = button.getAttribute("aria-label") || button.textContent;
      assert.match(name, ARABIC, "each task action needs an Arabic accessible name");
      assert.ok(button.tabIndex >= 0);
    });

    Array.from(document.querySelectorAll("[tabindex]")).forEach((element) => {
      assert.notEqual(element.getAttribute("tabindex"), "0", "no control should override the natural tab order");
    });
  } finally {
    dom.window.close();
  }
});
