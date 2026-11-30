const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const arabic = /[\u0600-\u06FF]/;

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
      id: "task-full",
      title: "مراجعة التقرير",
      notes: "ملاحظة أولى",
      category: "العمل",
      dueDate: "2026-11-30",
      status: "in-progress",
    },
    {
      id: "task-empty",
      title: "مهمة بلا تفاصيل",
      notes: "",
      category: "",
      dueDate: "",
      status: "pending",
    },
  ];
}

test("13.1 the edit control is Arabic, keyboard-accessible and styled", () => {
  const document = new JSDOM(html).window.document;
  const template = document.getElementById("task-edit-template");
  assert.ok(template, "the edit control template must exist in the markup");
  const button = template.content.querySelector("button");
  assert.ok(button, "the edit template must contain a button");
  assert.equal(button.type, "button");
  assert.equal(button.getAttribute("data-action"), "edit");
  assert.match(button.textContent, arabic);
  assert.doesNotMatch(button.textContent, /[A-Za-z]/);
  assert.ok(css.includes(".task-edit"), "stylesheet misses the edit control");
  assert.ok(css.includes(":focus-visible"));

  const error = document.getElementById("task-form-error");
  assert.equal(error.getAttribute("role"), "alert");
  assert.equal(error.hidden, true);
  assert.equal(error.textContent, "");
  assert.ok(document.getElementById("task-submit"), "the submit button needs a stable id");
  assert.ok(document.getElementById("task-form-heading"), "the form heading needs a stable id");
  const cancel = document.getElementById("task-edit-cancel");
  assert.ok(cancel, "an Arabic cancel control must exist");
  assert.match(cancel.textContent, arabic);
  assert.equal(cancel.type, "button");
  assert.equal(cancel.hidden, true);
});

test("13.1 every task gets an edit button that prefills all five form fields", async () => {
  const tasks = seededTasks();
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 2);
    items.forEach((item, index) => {
      const edit = item.querySelector("button.task-edit");
      assert.ok(edit, "each item must offer an edit action");
      assert.equal(edit.type, "button");
      assert.equal(edit.getAttribute("data-action"), "edit");
      assert.equal(edit.getAttribute("data-task-id"), tasks[index].id);
      assert.match(edit.getAttribute("aria-label"), arabic);
      assert.match(edit.textContent, arabic);
    });

    items[0].querySelector("button.task-edit").click();
    assert.equal(app.isEditing(), true);
    assert.equal(document.getElementById("task-title").value, tasks[0].title);
    assert.equal(document.getElementById("task-notes").value, tasks[0].notes);
    assert.equal(document.getElementById("task-category").value, tasks[0].category);
    assert.equal(document.getElementById("task-due-date").value, tasks[0].dueDate);
    assert.equal(document.getElementById("task-status").value, tasks[0].status);
    assert.equal(document.getElementById("task-form-heading").textContent, "تعديل مهمة");
    assert.equal(document.getElementById("task-submit").textContent, "حفظ التعديلات");
    assert.equal(document.getElementById("task-edit-cancel").hidden, false);
    assert.equal(document.getElementById("task-form-error").hidden, true);
    assert.deepEqual(state.writes, [], "opening the form must not write to storage");
  } finally {
    dom.window.close();
  }
});

test("13.1 empty optional values are prefilled as empty and idless tasks use an index", async () => {
  const idless = { title: "مهمة بلا معرّف", notes: "", category: "", dueDate: "", status: "done" };
  const tasks = seededTasks().concat([idless]);
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    document.querySelectorAll("#task-list button.task-edit")[1].click();
    for (const field of ["notes", "category", "dueDate"]) {
      assert.equal(document.getElementById(`task-${field === "dueDate" ? "due-date" : field}`).value, "");
    }
    assert.equal(document.getElementById("task-status").value, "pending");

    const edit = document.querySelectorAll("#task-list button.task-edit")[2];
    assert.equal(edit.getAttribute("data-task-id"), null);
    assert.equal(edit.getAttribute("data-task-index"), "2");
    edit.click();
    assert.equal(document.getElementById("task-title").value, idless.title);
    assert.equal(document.getElementById("task-status").value, "done");
    assert.equal(app.isEditing(), true);

    assert.deepEqual(Array.from(app.TASK_FIELDS), ["title", "notes", "category", "dueDate", "status"]);
    assert.equal(app.startEdit("task-missing").reason, "not-found");
  } finally {
    dom.window.close();
  }
});
