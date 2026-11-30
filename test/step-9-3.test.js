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

function fillForm(document, values) {
  document.getElementById("task-title").value = values.title;
  document.getElementById("task-notes").value = values.notes;
  document.getElementById("task-category").value = values.category;
  document.getElementById("task-due-date").value = values.dueDate;
  document.getElementById("task-status").value = values.status;
}

function submit(document) {
  const event = new document.defaultView.Event("submit", { bubbles: true, cancelable: true });
  document.getElementById("task-form").dispatchEvent(event);
  return event;
}

const values = {
  title: 'تقرير <b>عاجل</b>',
  notes: "ملاحظات: <b>عاجل</b> & مهمة",
  category: "العمل",
  dueDate: "2026-12-01",
  status: "in-progress",
};

test("9.3 a submitted task is saved, listed, and cleared from the form only after saving", async () => {
  const state = makeState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    fillForm(document, values);

    const event = submit(document);
    assert.equal(event.defaultPrevented, true, "the form must not navigate away");

    assert.equal(state.writes.length, 1, "exactly one save is expected");
    assert.equal(state.writes[0][0], app.STORAGE_KEY);
    const stored = JSON.parse(state.writes[0][1]);
    assert.equal(stored.length, 1);
    const task = stored[0];
    assert.equal(typeof task.id, "string");
    for (const field of app.TASK_FIELDS) {
      assert.ok(Object.prototype.hasOwnProperty.call(task, field), `missing ${field}`);
    }
    assert.equal(task.title, values.title);
    assert.equal(task.notes, values.notes);
    assert.equal(task.category, values.category);
    assert.equal(task.dueDate, values.dueDate);
    assert.equal(task.status, "in-progress");

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 1);
    assert.equal(document.getElementById("task-list-empty").hidden, true);
    assert.equal(items[0].querySelector(".task-title").textContent, values.title);
    assert.equal(items[0].querySelector(".task-notes").textContent, values.notes);
    assert.equal(items[0].querySelector(".task-category").textContent, values.category);
    assert.equal(items[0].querySelector(".task-due-date").textContent, values.dueDate);
    assert.equal(items[0].querySelector(".task-status").textContent, "قيد التنفيذ");
    assert.equal(items[0].querySelector("b"), null, "user text must not become markup");

    assert.equal(document.getElementById("task-title").value, "");
    assert.equal(document.getElementById("task-notes").value, "");
    assert.equal(document.getElementById("task-category").value, "");
    assert.equal(document.getElementById("task-due-date").value, "");
    assert.equal(document.getElementById("task-status").value, "pending");
    assert.equal(document.getElementById("task-form-error").hidden, true);
  } finally {
    dom.window.close();
  }
});

test("9.3 a saved task survives a reload with the same field values", async () => {
  const state = makeState();
  const first = await loadApp(state);
  try {
    fillForm(first.dom.window.document, values);
    submit(first.dom.window.document);
    assert.equal(state.writes.length, 1);
  } finally {
    first.dom.window.close();
  }

  const second = await loadApp(state);
  try {
    const { document, MahamiApp: app } = second.dom.window;
    assert.deepEqual(second.errors, [], `script errors: ${second.errors.join("; ")}`);
    assert.equal(Array.from(app.loadTasks()).length, 1);
    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 1);
    assert.equal(items[0].querySelector(".task-title").textContent, values.title);
    assert.equal(items[0].querySelector(".task-notes").textContent, values.notes);
    assert.equal(items[0].querySelector(".task-category").textContent, values.category);
    assert.equal(items[0].querySelector(".task-due-date").textContent, values.dueDate);
    assert.equal(items[0].querySelector(".task-status").textContent, "قيد التنفيذ");
    assert.equal(document.getElementById("task-list-empty").hidden, true);
  } finally {
    second.dom.window.close();
  }
});

test("9.3 invalid input leaves the saved collection and the visible list untouched", async () => {
  const existing = [
    { id: "task-existing", title: "مهمة سابقة", notes: "", category: "", dueDate: "", status: "pending" },
  ];
  const state = makeState({ "mahami.tasks": JSON.stringify(existing) });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    fillForm(document, { ...values, title: "   " });

    submit(document);

    assert.deepEqual(state.writes, []);
    assert.equal(state.store["mahami.tasks"], JSON.stringify(existing));
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 1);
    assert.equal(document.querySelector(".task-title").textContent, "مهمة سابقة");
    assert.equal(document.getElementById("task-form-error").hidden, false);
    assert.equal(document.getElementById("task-title").value, "   ");
  } finally {
    dom.window.close();
  }
});

test("9.3 a failed save shows an Arabic error and keeps the form values", async () => {
  const state = makeState();
  state.failSave = true;
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    fillForm(document, values);

    submit(document);

    assert.equal(state.writes.length, 1);
    assert.equal(Object.keys(state.store).length, 0, "nothing may be persisted on failure");
    const errorRegion = document.getElementById("task-form-error");
    assert.equal(errorRegion.hidden, false);
    assert.equal(errorRegion.textContent, "تعذّر حفظ المهمة. يرجى المحاولة مرة أخرى.");
    assert.match(errorRegion.textContent, /[\u0600-\u06FF]/);
    assert.equal(document.getElementById("task-title").value, values.title);
    assert.equal(document.getElementById("task-notes").value, values.notes);
    assert.equal(document.getElementById("task-status").value, values.status);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
    assert.equal(document.getElementById("task-list-empty").hidden, false);
  } finally {
    dom.window.close();
  }
});
