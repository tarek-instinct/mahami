const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

async function loadApp() {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => errors.push(error.message));
  virtualConsole.on("error", (message) => errors.push(String(message)));

  const dom = new JSDOM(html, {
    url: `file://${path.join(root, "index.html")}`,
    resources: "usable",
    runScripts: "dangerously",
    virtualConsole,
  });
  await new Promise((resolve) => {
    if (dom.window.document.readyState === "complete") resolve();
    else dom.window.addEventListener("load", resolve, { once: true });
  });

  const writes = [];
  Object.defineProperty(dom.window, "localStorage", {
    configurable: true,
    value: {
      getItem() {
        return null;
      },
      setItem(key, value) {
        writes.push([key, value]);
      },
    },
  });
  return { dom, errors, writes };
}

function fillForm(document, values) {
  document.getElementById("task-title").value = values.title;
  document.getElementById("task-notes").value = values.notes;
  document.getElementById("task-category").value = values.category;
  document.getElementById("task-due-date").value = values.dueDate;
  document.getElementById("task-status").value = values.status;
}

const valid = {
  title: '  تقرير <b>عاجل</b>  ',
  notes: "  ملاحظات & تفاصيل  ",
  category: "  العمل  ",
  dueDate: "2026-12-01",
  status: "in-progress",
};

test("9.2 valid form input builds one record with all standard fields and a unique id", async () => {
  const { dom, errors, writes } = await loadApp();
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    fillForm(document, valid);

    const result = app.buildTaskFromForm();
    assert.equal(result.ok, true);
    assert.equal(result.error, undefined);
    const task = result.task;
    assert.equal(typeof task.id, "string");
    assert.match(task.id, /^task-/);
    assert.deepEqual(Array.from(app.TASK_FIELDS), ["title", "notes", "category", "dueDate", "status"]);
    for (const field of app.TASK_FIELDS) {
      assert.ok(Object.prototype.hasOwnProperty.call(task, field), `missing ${field}`);
    }
    assert.equal(task.title, 'تقرير <b>عاجل</b>');
    assert.equal(task.notes, "ملاحظات & تفاصيل");
    assert.equal(task.category, "العمل");
    assert.equal(task.dueDate, "2026-12-01");
    assert.equal(task.status, "in-progress");
    assert.deepEqual(writes, [], "building a record must not persist it");
    assert.equal(document.getElementById("task-form-error").hidden, true);

    const second = app.buildTaskFromForm().task;
    assert.notEqual(second.id, task.id, "ids must be unique");
  } finally {
    dom.window.close();
  }
});

test("9.2 blank title and unknown status are rejected with Arabic errors", async () => {
  const { dom, errors, writes } = await loadApp();
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const errorRegion = document.getElementById("task-form-error");

    fillForm(document, { ...valid, title: "   " });
    const blank = app.buildTaskFromForm();
    assert.equal(blank.ok, false);
    assert.equal(blank.reason, "validation");
    assert.equal(blank.task, undefined);
    assert.equal(blank.error, "العنوان مطلوب.");
    assert.equal(errorRegion.hidden, false);
    assert.equal(errorRegion.textContent, blank.error);
    assert.match(errorRegion.textContent, /[\u0600-\u06FF]/);

    fillForm(document, { ...valid, title: "مهمة", status: "" });
    const unknown = app.buildTaskFromForm();
    assert.equal(unknown.ok, false);
    assert.equal(unknown.reason, "validation");
    assert.equal(unknown.task, undefined);
    assert.equal(unknown.error, "اختر حالة صحيحة للمهمة.");
    assert.equal(errorRegion.textContent, unknown.error);
    assert.notEqual(app.validateInput({ title: "مهمة", status: "archived" }), null);
    assert.deepEqual(writes, [], "invalid input must never be saved");
  } finally {
    dom.window.close();
  }
});

test("9.2 optional fields may be empty and the due date must be a date value", async () => {
  const { dom, errors } = await loadApp();
  const { MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(Array.from(app.STATUS_VALUES), ["pending", "in-progress", "done"]);
    assert.equal(app.validateInput({ title: "مهمة", status: "done" }), null);
    assert.equal(app.validateInput({ title: "مهمة", status: "pending", dueDate: "2026-12-01" }), null);
    assert.equal(app.validateInput({ title: "مهمة", status: "pending", dueDate: "31/12/2026" }), "أدخل تاريخًا صحيحًا للاستحقاق.");

    const task = app.buildTask({ title: "مهمة", status: "pending" }, []);
    assert.equal(task.notes, "");
    assert.equal(task.category, "");
    assert.equal(task.dueDate, "");
  } finally {
    dom.window.close();
  }
});
