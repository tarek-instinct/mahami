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

test("13.2 valid edits update one record in place, keeping its id and field shape", async () => {
  const tasks = seededTasks();
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(app.startEdit("task-two").ok, true);
    fillForm(document, {
      title: "  شراء مستلزمات جديدة  ",
      notes: "  ملاحظة معدّلة  ",
      category: "  المنزل  ",
      dueDate: "2026-12-20",
      status: "done",
    });

    const result = app.updateTaskFromForm();
    assert.equal(result.ok, true);
    assert.equal(state.writes.length, 1, "one successful edit must save once");
    assert.equal(state.writes[0][0], app.STORAGE_KEY);

    const stored = JSON.parse(state.writes[0][1]);
    assert.equal(stored.length, 2, "editing must not duplicate or remove a task");
    assert.deepEqual(stored[0], tasks[0], "the other task must stay untouched");
    assert.equal(stored[1].id, "task-two", "the identifier must be preserved");
    assert.deepEqual(Array.from(Object.keys(stored[1])).sort(), Array.from(Object.keys(tasks[1])).sort());
    assert.equal(stored[1].title, "شراء مستلزمات جديدة");
    assert.equal(stored[1].notes, "ملاحظة معدّلة");
    assert.equal(stored[1].category, "المنزل");
    assert.equal(stored[1].dueDate, "2026-12-20");
    assert.equal(stored[1].status, "done");

    assert.equal(document.getElementById("task-form-error").hidden, true);
    assert.equal(app.isEditing(), false);
    assert.equal(document.getElementById("task-title").value, "");
    assert.equal(document.getElementById("task-submit").textContent, "إضافة مهمة");
  } finally {
    dom.window.close();
  }
});

test("13.2 edits use the creation rules and invalid input never overwrites stored tasks", async () => {
  const tasks = seededTasks();
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const errorRegion = document.getElementById("task-form-error");
    assert.equal(app.startEdit("task-one").ok, true);

    fillForm(document, { title: "   ", notes: "", category: "", dueDate: "", status: "pending" });
    const blank = app.updateTaskFromForm();
    assert.equal(blank.ok, false);
    assert.equal(blank.reason, "validation");
    assert.equal(blank.error, "العنوان مطلوب.");
    assert.equal(errorRegion.hidden, false);
    assert.equal(errorRegion.textContent, blank.error);
    assert.match(errorRegion.textContent, /[\u0600-\u06FF]/);
    assert.equal(app.isEditing(), true, "a failed edit must stay in edit mode");

    fillForm(document, { title: "مهمة", notes: "", category: "", dueDate: "", status: "archived" });
    const unknown = app.updateTaskFromForm("task-one");
    assert.equal(unknown.reason, "validation");
    assert.equal(unknown.error, "اختر حالة صحيحة للمهمة.");
    assert.deepEqual(Array.from(app.STATUS_VALUES), ["pending", "in-progress", "done"]);

    assert.equal(
      app.validateInput({ title: "مهمة", status: "done", dueDate: "31/12/2026" }),
      "أدخل تاريخًا صحيحًا للاستحقاق."
    );

    assert.deepEqual(state.writes, [], "invalid edits must never be saved");
    assert.deepEqual(JSON.parse(state.store["mahami.tasks"]), tasks);
    assert.equal(document.getElementById("task-title").value, "مهمة", "failed edits keep the form values");

    assert.equal(app.updateTaskFromForm("task-missing").reason, "not-found");
    assert.deepEqual(state.writes, []);
  } finally {
    dom.window.close();
  }
});

test("13.2 index fallback edits an idless task and renders its text literally", async () => {
  const idless = { title: "مهمة أولى", notes: "", category: "", dueDate: "", status: "pending" };
  const state = makeState({ "mahami.tasks": JSON.stringify([idless]) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(app.startEdit(0).ok, true);
    fillForm(document, {
      title: '<b>عاجل</b>',
      notes: "ملاحظة & مهمة",
      category: "عمل",
      dueDate: "",
      status: "in-progress",
    });

    assert.equal(app.handleSubmit(), undefined, "submit must route to the edit handler while editing");
    assert.equal(state.writes.length, 1);
    const stored = JSON.parse(state.writes[0][1]);
    assert.equal(stored.length, 1);
    assert.equal(Object.prototype.hasOwnProperty.call(stored[0], "id"), false);
    assert.deepEqual(Array.from(Object.keys(stored[0])).sort(), Array.from(Object.keys(idless)).sort());
    assert.equal(stored[0].title, '<b>عاجل</b>');
    assert.equal(stored[0].notes, "ملاحظة & مهمة");
    assert.equal(stored[0].status, "in-progress");

    const item = document.querySelector("#task-list .task-item");
    assert.equal(item.querySelector(".task-title").textContent, '<b>عاجل</b>');
    assert.equal(item.querySelector("b"), null);
    assert.equal(item.querySelector(".task-notes").textContent, "ملاحظة & مهمة");
    assert.equal(item.querySelector(".task-status").textContent, "قيد التنفيذ");
  } finally {
    dom.window.close();
  }
});
