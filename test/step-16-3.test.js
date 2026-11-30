const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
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

function stateWith(tasks) {
  return makeState({ "mahami.tasks": JSON.stringify(tasks) });
}

function datedTasks() {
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
      notes: "",
      category: "",
      dueDate: "",
      status: "in-progress",
    },
  ];
}

test("16.3 editing a due date saves and reloads the exact date-only string", async () => {
  const state = stateWith(datedTasks());
  const first = await loadApp(state);
  try {
    const { document, MahamiApp: app } = first.dom.window;
    assert.deepEqual(first.errors, [], `script errors: ${first.errors.join("; ")}`);
    assert.equal(app.startEdit("task-one").ok, true);
    assert.equal(document.getElementById("task-due-date").value, "2026-11-30");

    document.getElementById("task-due-date").value = "2027-02-28";
    const result = app.updateTaskFromForm();
    assert.equal(result.ok, true);
    assert.equal(state.writes.length, 1);
    const stored = JSON.parse(state.store[app.STORAGE_KEY]);
    assert.equal(stored[0].dueDate, "2027-02-28");
    assert.equal(JSON.stringify(stored[0].dueDate), '"2027-02-28"');
    assert.equal(stored[1].dueDate, "");
    assert.equal(document.getElementById("task-due-date").value, "");
  } finally {
    first.dom.window.close();
  }

  for (let round = 0; round < 2; round += 1) {
    const reloaded = await loadApp(state);
    try {
      const { document, MahamiApp: app } = reloaded.dom.window;
      assert.deepEqual(reloaded.errors, [], `script errors: ${reloaded.errors.join("; ")}`);
      const restored = Array.from(app.loadTasks());
      assert.equal(restored[0].dueDate, "2027-02-28");
      assert.equal(restored[1].dueDate, "");
      const items = document.querySelectorAll("#task-list .task-item");
      assert.equal(items[0].querySelector(".task-due-date").textContent, "2027-02-28");
      assert.equal(items[0].classList.contains("is-overdue"), false);
      assert.equal(items[1].querySelector(".task-due-date"), null);
    } finally {
      reloaded.dom.window.close();
    }
  }
});

test("16.3 invalid edited dates never persist, while empty and past dates do", async () => {
  const state = stateWith(datedTasks());
  const first = await loadApp(state);
  try {
    const { document, MahamiApp: app } = first.dom.window;
    assert.deepEqual(first.errors, [], `script errors: ${first.errors.join("; ")}`);
    assert.equal(app.startEdit("task-one").ok, true);

    const dueInput = document.getElementById("task-due-date");
    let enteredDate = "2026-02-30";
    Object.defineProperty(dueInput, "value", {
      configurable: true,
      get() {
        return enteredDate;
      },
      set(next) {
        enteredDate = String(next);
      },
    });

    const invalid = app.updateTaskFromForm();
    assert.equal(invalid.ok, false);
    assert.equal(invalid.reason, "validation");
    assert.match(invalid.error, arabic);
    assert.equal(state.writes.length, 0);
    assert.equal(JSON.parse(state.store[app.STORAGE_KEY])[0].dueDate, "2026-11-30");
    assert.equal(document.getElementById("task-form-error").hidden, false);
    assert.equal(app.isEditing(), true);

    enteredDate = "";
    const cleared = app.updateTaskFromForm();
    assert.equal(cleared.ok, true);
    assert.equal(JSON.parse(state.store[app.STORAGE_KEY])[0].dueDate, "");
    assert.equal(document.getElementById("task-form-error").hidden, true);

    assert.equal(app.startEdit("task-one").ok, true);
    enteredDate = "2000-01-01";
    assert.equal(app.updateTaskFromForm().ok, true);
    assert.equal(JSON.parse(state.store[app.STORAGE_KEY])[0].dueDate, "2000-01-01");
  } finally {
    first.dom.window.close();
  }

  const reloaded = await loadApp(state);
  try {
    const { document, MahamiApp: app } = reloaded.dom.window;
    assert.deepEqual(reloaded.errors, [], `script errors: ${reloaded.errors.join("; ")}`);
    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(app.loadTasks()[0].dueDate, "2000-01-01");
    assert.equal(items[0].querySelector(".task-due-date").textContent, "2000-01-01");
    assert.equal(items[0].classList.contains("is-overdue"), true);
    assert.equal(items[0].querySelector(".task-overdue").textContent, "متأخرة");
  } finally {
    reloaded.dom.window.close();
  }
});

test("16.3 an invalid stored date does not leak into the edit form", async () => {
  const tasks = datedTasks();
  tasks[0].dueDate = "31/12/2026";
  const state = stateWith(tasks);
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(app.startEdit("task-one").ok, true);
    assert.equal(document.getElementById("task-due-date").value, "");
    assert.equal(document.getElementById("task-title").value, tasks[0].title);
  } finally {
    dom.window.close();
  }
});
