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
      id: "task-pending",
      title: "مهمة لم تبدأ",
      notes: "ملاحظة أولى",
      category: "العمل",
      dueDate: "2026-11-30",
      status: "pending",
    },
    {
      id: "task-active",
      title: "مهمة جارية",
      notes: "ملاحظة ثانية",
      category: "المنزل",
      dueDate: "2026-12-02",
      status: "in-progress",
    },
  ];
}

test("12.3 completion serializes the whole updated collection with only that status changed", async () => {
  const tasks = seededTasks();
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    const result = app.completeTask("task-active");
    assert.equal(result.ok, true);
    assert.equal(state.writes.length, 1);
    assert.equal(state.writes[0][0], app.STORAGE_KEY);

    const stored = JSON.parse(state.writes[0][1]);
    assert.equal(stored.length, tasks.length);
    assert.equal(Object.prototype.hasOwnProperty.call(state.store, app.STORAGE_KEY), true);
    assert.deepEqual(stored[0], tasks[0]);
    assert.equal(stored[1].status, "done");
    assert.equal(stored[1].id, "task-active");
    assert.equal(stored[1].title, tasks[1].title);
    assert.equal(stored[1].notes, tasks[1].notes);
    assert.equal(stored[1].category, tasks[1].category);
    assert.equal(stored[1].dueDate, tasks[1].dueDate);
    assert.deepEqual(Array.from(app.STATUS_VALUES), ["pending", "in-progress", "done"]);
  } finally {
    dom.window.close();
  }
});

test("12.3 the completed task stays completed after the page reloads", async () => {
  const tasks = seededTasks();
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  const first = await loadApp(state);
  try {
    assert.deepEqual(first.errors, [], `script errors: ${first.errors.join("; ")}`);
    first.dom.window.document.querySelectorAll("#task-list button.task-complete")[1].click();
    assert.equal(state.writes.length, 1);
    const stored = JSON.parse(state.store["mahami.tasks"]);
    assert.equal(stored[1].status, "done");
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
    assert.equal(restored.length, 2);
    assert.equal(restored[0].status, "pending");
    assert.equal(restored[1].status, "done");
    assert.equal(restored[1].id, "task-active");
    assert.equal(restored[1].title, "مهمة جارية");

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 2);
    assert.equal(items[0].classList.contains("is-complete"), false);
    assert.equal(items[0].querySelector(".task-status").textContent, "قيد الانتظار");
    assert.equal(items[1].classList.contains("is-complete"), true);
    assert.equal(items[1].querySelector(".task-status").textContent, "مكتملة");
    assert.equal(items[1].querySelector("button.task-complete").disabled, true);
    assert.doesNotMatch(items[1].textContent, /in-progress/);
  } finally {
    second.dom.window.close();
  }
});

test("12.3 a failed save leaves the stored collection and the visible state unchanged", async () => {
  const tasks = seededTasks();
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  state.failSave = true;
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const before = state.store["mahami.tasks"];

    const result = app.completeTask("task-pending");

    assert.equal(result.ok, false);
    assert.equal(result.reason, "save");
    assert.equal(state.writes.length, 1, "the save must be attempted once");
    assert.equal(state.store["mahami.tasks"], before, "failed writes must not replace stored data");

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items[0].classList.contains("is-complete"), false);
    assert.equal(items[0].querySelector(".task-status").textContent, "قيد الانتظار");
    assert.equal(items[0].querySelector("button.task-complete").disabled, false);
    assert.equal(document.querySelectorAll("#task-list .task-item.is-complete").length, 0);
  } finally {
    dom.window.close();
  }
});

test("12.3 completion survives a second reload and stays idempotent", async () => {
  const tasks = seededTasks();
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  const first = await loadApp(state);
  try {
    first.dom.window.MahamiApp.completeTask("task-pending");
  } finally {
    first.dom.window.close();
  }

  for (let round = 0; round < 2; round += 1) {
    const app = await loadApp(state);
    try {
      const { document, MahamiApp: api } = app.dom.window;
      const writesBefore = state.writes.length;
      const stored = api.loadTasks();
      assert.equal(stored[0].status, "done");
      assert.equal(stored[1].status, "in-progress");
      assert.equal(document.querySelectorAll("#task-list .task-item.is-complete").length, 1);
      assert.equal(document.querySelector("#task-list .task-item.is-complete button.task-complete").disabled, true);
      assert.equal(api.completeTask("task-pending").reason, "already-complete");
      assert.equal(state.writes.length, writesBefore, "an already-completed task must not be rewritten");
    } finally {
      app.dom.window.close();
    }
  }
});
