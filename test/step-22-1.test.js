const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

function makeState(tasks) {
  return {
    store: Object.assign(Object.create(null), { "mahami.tasks": JSON.stringify(tasks) }),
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

function submitForm(document) {
  const event = new document.defaultView.Event("submit", { bubbles: true, cancelable: true });
  document.getElementById("task-form").dispatchEvent(event);
}

test("22.1 deleting the edited task resets the form to add mode and the next submit creates a new task", async () => {
  const tasks = seededTasks();
  const state = makeState(tasks);
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    document.querySelectorAll("#task-list button.task-edit")[1].click();
    assert.equal(app.isEditing(), true);
    assert.equal(document.getElementById("task-form-heading").textContent, "تعديل مهمة");
    assert.equal(document.getElementById("task-submit").textContent, "حفظ التعديلات");

    document.querySelectorAll("#task-list button.task-delete")[1].click();

    assert.equal(app.isEditing(), false, "deleting the edited task must leave edit mode");
    assert.equal(document.getElementById("task-form-heading").textContent, "إضافة مهمة");
    assert.equal(document.getElementById("task-submit").textContent, "إضافة مهمة");
    assert.equal(document.getElementById("task-edit-cancel").hidden, true);
    assert.equal(document.getElementById("task-form-error").hidden, true);
    assert.equal(document.getElementById("task-title").value, tasks[1].title, "form values stay usable for creation");
    assert.deepEqual(JSON.parse(state.store[app.STORAGE_KEY]), [tasks[0]]);

    submitForm(document);

    const stored = JSON.parse(state.store[app.STORAGE_KEY]);
    assert.equal(stored.length, 2, "submit after deletion must create a task, not be a silent no-op");
    assert.equal(stored[0].id, "task-one");
    assert.notEqual(stored[1].id, "task-two", "the deleted task must not be resurrected under its old id");
    assert.equal(stored[1].title, tasks[1].title);
    assert.equal(stored[1].status, tasks[1].status);
    assert.equal(app.isEditing(), false);
  } finally {
    dom.window.close();
  }
});

test("22.1 deleting the edited task by id through the API also exits edit mode", async () => {
  const tasks = seededTasks();
  const state = makeState(tasks);
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(app.startEdit("task-two").ok, true);

    const deleted = app.deleteTask("task-two");
    assert.equal(deleted.ok, true);
    assert.equal(deleted.task.id, "task-two");
    assert.equal(app.isEditing(), false);
    assert.equal(document.getElementById("task-form-heading").textContent, "إضافة مهمة");
    assert.equal(document.getElementById("task-edit-cancel").hidden, true);

    assert.equal(app.handleSubmit(), undefined);
    const stored = JSON.parse(state.store[app.STORAGE_KEY]);
    assert.equal(stored.length, 2, "submit must add a new task after the edited one was deleted");
    assert.notEqual(stored[1].id, "task-two");
    assert.deepEqual(Array.from(Object.keys(stored[1])).sort(), Array.from(Object.keys(tasks[1])).sort());
    assert.equal(stored[1].title, tasks[1].title);
  } finally {
    dom.window.close();
  }
});

test("22.1 an index-targeted idless edit stays with its record when an earlier task is deleted", async () => {
  const first = { id: "b", title: "المهمة ب", notes: "", category: "", dueDate: "", status: "pending" };
  const target = { title: "A", notes: "ملاحظة", category: "العمل", dueDate: "2026-12-01", status: "pending" };
  const last = { id: "c", title: "المهمة ج", notes: "", category: "", dueDate: "", status: "done" };
  const state = makeState([first, target, last]);
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    document.querySelectorAll("#task-list button.task-edit")[1].click();
    assert.equal(app.isEditing(), true);
    document.getElementById("task-title").value = "A-EDITED";

    document.querySelectorAll("#task-list button.task-delete")[0].click();

    assert.equal(app.isEditing(), true, "deleting a different task must keep the pending edit");
    submitForm(document);

    const stored = JSON.parse(state.store[app.STORAGE_KEY]);
    assert.equal(stored.length, 2);
    assert.deepEqual(stored[1], last, "the later task must not be overwritten");
    assert.equal(Object.prototype.hasOwnProperty.call(stored[0], "id"), false, "the intended idless record stays idless");
    assert.deepEqual(Array.from(Object.keys(stored[0])).sort(), Array.from(Object.keys(target)).sort());
    assert.equal(stored[0].title, "A-EDITED");
    assert.equal(stored[0].notes, target.notes);
    assert.equal(stored[0].category, target.category);
    assert.equal(stored[0].dueDate, target.dueDate);
    assert.equal(stored[0].status, target.status);
    assert.equal(app.isEditing(), false);
    assert.equal(document.getElementById("task-form-heading").textContent, "إضافة مهمة");
    assert.equal(document.querySelectorAll("#task-list .task-title")[0].textContent, "A-EDITED");
  } finally {
    dom.window.close();
  }
});

test("22.1 the index target follows its idless record across an API deletion before submit", async () => {
  const first = { id: "b", title: "المهمة ب", notes: "", category: "", dueDate: "", status: "pending" };
  const target = { title: "A", notes: "", category: "", dueDate: "", status: "pending" };
  const last = { id: "c", title: "المهمة ج", notes: "", category: "", dueDate: "", status: "done" };
  const state = makeState([first, target, last]);
  const { dom, errors } = await loadApp(state);
  const { MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(app.startEdit(1).ok, true);
    dom.window.document.getElementById("task-title").value = "A-EDITED";

    assert.equal(app.deleteTask("b").ok, true);
    assert.equal(app.isEditing(), true);

    const updated = app.updateTaskFromForm();
    assert.equal(updated.ok, true);
    const stored = JSON.parse(state.store[app.STORAGE_KEY]);
    assert.equal(stored.length, 2);
    assert.equal(stored[0].title, "A-EDITED");
    assert.deepEqual(stored[1], last);
  } finally {
    dom.window.close();
  }
});
