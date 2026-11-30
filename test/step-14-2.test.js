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
    {
      id: "task-three",
      title: "اتصال بالعميل",
      notes: "ملاحظة ثالثة",
      category: "العميل",
      dueDate: "2026-12-05",
      status: "done",
    },
  ];
}

function stateWith(tasks) {
  return makeState({ "mahami.tasks": JSON.stringify(tasks) });
}

test("14.2 clicking delete removes only the selected task and refreshes the list", async () => {
  const tasks = seededTasks();
  const state = stateWith(tasks);
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    const buttons = document.querySelectorAll("#task-list button.task-delete");
    assert.equal(buttons.length, 3);
    assert.equal(buttons[1].getAttribute("data-task-id"), "task-two");
    buttons[1].click();

    assert.equal(state.writes.length, 1);
    assert.equal(state.writes[0][0], app.STORAGE_KEY);
    const stored = JSON.parse(state.writes[0][1]);
    assert.equal(stored.length, 2);
    assert.deepEqual(stored[0], tasks[0]);
    assert.deepEqual(stored[1], tasks[2]);

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 2);
    assert.equal(items[0].querySelector(".task-title").textContent, tasks[0].title);
    assert.equal(items[0].querySelector("button.task-delete").getAttribute("data-task-id"), "task-one");
    assert.equal(items[1].querySelector(".task-title").textContent, tasks[2].title);
    assert.equal(items[1].querySelector("button.task-delete").getAttribute("data-task-id"), "task-three");
    assert.doesNotMatch(document.getElementById("task-list").textContent, /شراء مستلزمات/);
    assert.equal(document.getElementById("task-list-empty").hidden, true);
  } finally {
    dom.window.close();
  }
});

test("14.2 deletion targets by id, falls back to index and ignores unknown targets", async () => {
  const tasks = seededTasks();
  const state = stateWith(tasks);
  const { dom, errors } = await loadApp(state);
  const { MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    const missing = app.deleteTask("task-missing");
    assert.equal(missing.ok, false);
    assert.equal(missing.reason, "not-found");
    assert.deepEqual(state.writes, []);

    const result = app.deleteTask("task-one");
    assert.equal(result.ok, true);
    assert.equal(result.task.id, "task-one");
    assert.deepEqual(Array.from(result.tasks).map((task) => task.id), ["task-two", "task-three"]);
    assert.equal(state.writes.length, 1);
  } finally {
    dom.window.close();
  }

  const idless = [{ title: "بلا معرّف", status: "pending" }, tasks[1]];
  const idlessState = stateWith(idless);
  const second = await loadApp(idlessState);
  try {
    assert.deepEqual(second.errors, [], `script errors: ${second.errors.join("; ")}`);
    const button = second.dom.window.document.querySelector("#task-list button.task-delete");
    assert.equal(button.getAttribute("data-task-id"), null);
    assert.equal(button.getAttribute("data-task-index"), "0");
    button.click();

    const stored = JSON.parse(idlessState.writes[0][1]);
    assert.equal(stored.length, 1);
    assert.equal(stored[0].id, "task-two");
    assert.equal(stored[0].title, idless[1].title);
  } finally {
    second.dom.window.close();
  }
});

test("14.2 a completed task can be deleted without changing any other record", async () => {
  const tasks = seededTasks();
  const state = stateWith(tasks);
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    document.querySelectorAll("#task-list button.task-delete")[2].click();

    const stored = JSON.parse(state.store[app.STORAGE_KEY]);
    assert.equal(stored.length, 2);
    assert.deepEqual(stored, [tasks[0], tasks[1]]);
    assert.equal(state.writes.length, 1);

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 2);
    assert.equal(items[0].querySelector(".task-status").textContent, "قيد الانتظار");
    assert.equal(items[1].querySelector(".task-status").textContent, "قيد التنفيذ");
    assert.equal(document.getElementById("task-title").value, "");
    assert.equal(app.isEditing(), false);
  } finally {
    dom.window.close();
  }
});
