const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

function makeState(initial) {
  return {
    store: Object.assign(Object.create(null), initial || Object.create(null)),
    writes: [],
    failSave: false,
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
            if (state.failSave) throw new Error("storage unavailable");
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

function seededTasks() {
  return [
    {
      id: "task-one",
      title: "مراجعة التقرير",
      notes: "ملاحظة أولى",
      category: "العمل",
      dueDate: "2026-11-30",
      status: "pending",
    },
    {
      id: "task-two",
      title: "شراء مستلزمات",
      notes: "ملاحظة ثانية",
      category: "المنزل",
      dueDate: "2026-12-02",
      status: "in-progress",
    },
  ];
}

function fillForm(document, values) {
  document.getElementById("task-title").value = values.title;
  document.getElementById("task-notes").value = values.notes;
  document.getElementById("task-category").value = values.category;
  document.getElementById("task-due-date").value = values.dueDate;
  document.getElementById("task-status").value = values.status;
}

function submitForm(document) {
  document.getElementById("task-form").dispatchEvent(
    new document.defaultView.Event("submit", { bubbles: true, cancelable: true })
  );
}

test("13.3 an edited task is saved, the list refreshes and the form clears only on success", async () => {
  const tasks = seededTasks();
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    document.querySelectorAll("#task-list button.task-edit")[0].click();
    fillForm(document, {
      title: "مراجعة التقرير النهائية",
      notes: "ملاحظات معدّلة",
      category: "المشاريع",
      dueDate: "2026-12-15",
      status: "done",
    });
    submitForm(document);

    assert.equal(state.writes.length, 1);
    const stored = JSON.parse(state.store[app.STORAGE_KEY]);
    assert.equal(stored.length, 2, "no duplicate task was created");
    assert.equal(stored[0].id, "task-one");
    assert.equal(stored[0].title, "مراجعة التقرير النهائية");
    assert.equal(stored[0].notes, "ملاحظات معدّلة");
    assert.equal(stored[0].category, "المشاريع");
    assert.equal(stored[0].dueDate, "2026-12-15");
    assert.equal(stored[0].status, "done");
    assert.deepEqual(stored[1], tasks[1]);
    assert.equal(app.isEditing(), false);
    assert.equal(document.getElementById("task-title").value, "");
    assert.equal(document.getElementById("task-form-error").hidden, true);

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 2);
    assert.equal(items[0].querySelector(".task-title").textContent, "مراجعة التقرير النهائية");
    assert.equal(items[0].querySelector(".task-notes").textContent, "ملاحظات معدّلة");
    assert.equal(items[0].querySelector(".task-category").textContent, "المشاريع");
    assert.equal(items[0].querySelector(".task-due-date").textContent, "2026-12-15");
    assert.equal(items[0].querySelector(".task-status").textContent, "مكتملة");
    assert.doesNotMatch(items[0].textContent, /done/);
    assert.equal(items[0].classList.contains("is-complete"), true);
    assert.equal(items[0].querySelector("button.task-complete").disabled, true);
  } finally {
    dom.window.close();
  }
});

test("13.3 every changed value is restored after a reload without duplicating the task", async () => {
  const tasks = seededTasks();
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  const first = await loadApp(state);
  try {
    assert.deepEqual(first.errors, [], `script errors: ${first.errors.join("; ")}`);
    const { document, MahamiApp: app } = first.dom.window;
    assert.equal(app.startEdit("task-two").ok, true);
    fillForm(document, {
      title: "مهمة معدّلة",
      notes: "",
      category: "",
      dueDate: "2026-12-31",
      status: "pending",
    });
    assert.equal(app.updateTaskFromForm("task-two").ok, true);
    assert.equal(state.writes.length, 1);
  } finally {
    first.dom.window.close();
  }

  const writesBeforeReload = state.writes.length;
  const second = await loadApp(state);
  try {
    const { document, MahamiApp: app } = second.dom.window;
    assert.deepEqual(second.errors, [], `script errors: ${second.errors.join("; ")}`);
    assert.equal(state.writes.length, writesBeforeReload, "loading must not rewrite storage");

    const restored = app.loadTasks();
    assert.equal(restored.length, 2, "no duplicate task was restored");
    assert.equal(restored[1].id, "task-two");
    assert.equal(restored[1].title, "مهمة معدّلة");
    assert.equal(restored[1].notes, "");
    assert.equal(restored[1].category, "");
    assert.equal(restored[1].dueDate, "2026-12-31");
    assert.equal(restored[1].status, "pending");

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 2);
    assert.equal(items[1].querySelector(".task-title").textContent, "مهمة معدّلة");
    assert.equal(items[1].querySelector(".task-due-date").textContent, "2026-12-31");
    assert.equal(items[1].querySelector(".task-status").textContent, "قيد الانتظار");
    assert.equal(items[1].querySelector(".task-notes"), null);
    assert.equal(items[1].querySelector(".task-category"), null);
    assert.equal(items[0].querySelector(".task-title").textContent, tasks[0].title);
  } finally {
    second.dom.window.close();
  }
});

test("13.3 a failed save keeps stored values, form values and edit mode; cancel restores add mode", async () => {
  const tasks = seededTasks();
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  state.failSave = true;
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const before = state.store[app.STORAGE_KEY];
    assert.equal(app.startEdit("task-one").ok, true);
    fillForm(document, {
      title: "تعديل غير محفوظ",
      notes: "ملاحظة",
      category: "الفئة",
      dueDate: "2026-12-01",
      status: "done",
    });

    const result = app.updateTaskFromForm("task-one");
    assert.equal(result.ok, false);
    assert.equal(result.reason, "save");
    assert.equal(state.writes.length, 1, "the save must be attempted once");
    assert.equal(state.store[app.STORAGE_KEY], before, "a failed write must not replace stored data");
    assert.equal(document.getElementById("task-form-error").textContent, "تعذّر حفظ المهمة. يرجى المحاولة مرة أخرى.");
    assert.match(document.getElementById("task-form-error").textContent, /[\u0600-\u06FF]/);
    assert.equal(document.getElementById("task-form-error").hidden, false);
    assert.equal(document.getElementById("task-title").value, "تعديل غير محفوظ");
    assert.equal(app.isEditing(), true);
    assert.equal(document.getElementById("task-submit").textContent, "حفظ التعديلات");

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 2);
    assert.equal(items[0].querySelector(".task-title").textContent, tasks[0].title);
    assert.equal(items[0].querySelector(".task-status").textContent, "قيد الانتظار");

    state.failSave = false;
    app.cancelEdit();
    assert.equal(app.isEditing(), false);
    assert.equal(document.getElementById("task-edit-cancel").hidden, true);
    assert.equal(document.getElementById("task-submit").textContent, "إضافة مهمة");
    assert.equal(document.getElementById("task-title").value, "");
    assert.equal(document.getElementById("task-form-error").hidden, true);
  } finally {
    dom.window.close();
  }
});
