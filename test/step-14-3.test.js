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

test("14.3 deletion persists the complete remaining collection as JSON", async () => {
  const tasks = seededTasks();
  const state = stateWith(tasks);
  const { dom, errors } = await loadApp(state);
  const { MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    app.deleteTask("task-two");

    assert.equal(state.writes.length, 1);
    assert.equal(state.writes[0][0], app.STORAGE_KEY);
    assert.equal(Object.prototype.hasOwnProperty.call(state.store, app.STORAGE_KEY), true);
    const stored = JSON.parse(state.store[app.STORAGE_KEY]);
    assert.equal(stored.length, 2);
    assert.deepEqual(stored, [tasks[0], tasks[2]]);
    assert.doesNotMatch(state.store[app.STORAGE_KEY], /task-two/);
    assert.equal(dom.window.document.querySelectorAll("#task-list .task-item").length, 2);
  } finally {
    dom.window.close();
  }
});

test("14.3 the deleted task does not return after the page reloads", async () => {
  const tasks = seededTasks();
  const state = stateWith(tasks);
  const first = await loadApp(state);
  try {
    assert.deepEqual(first.errors, [], `script errors: ${first.errors.join("; ")}`);
    const result = first.dom.window.MahamiApp.deleteTask("task-one");
    assert.equal(result.ok, true);
    const stored = JSON.parse(state.store["mahami.tasks"]);
    assert.equal(stored.length, 2);
    assert.equal(stored.some((task) => task.id === "task-one"), false);
  } finally {
    first.dom.window.close();
  }

  const writesBeforeReload = state.writes.length;
  for (let round = 0; round < 2; round += 1) {
    const reloaded = await loadApp(state);
    try {
      const { document, MahamiApp: app } = reloaded.dom.window;
      assert.deepEqual(reloaded.errors, [], `script errors: ${reloaded.errors.join("; ")}`);
      assert.equal(state.writes.length, writesBeforeReload, "loading must not rewrite storage");

      const restored = Array.from(app.loadTasks());
      assert.equal(restored.length, 2);
      assert.deepEqual(restored.map((task) => task.id), ["task-two", "task-three"]);
      assert.equal(restored[0].title, tasks[1].title);
      assert.equal(restored[1].status, "done");

      const items = document.querySelectorAll("#task-list .task-item");
      assert.equal(items.length, 2);
      assert.equal(items[0].querySelector(".task-title").textContent, tasks[1].title);
      assert.equal(items[1].querySelector(".task-title").textContent, tasks[2].title);
      assert.doesNotMatch(document.getElementById("task-list").textContent, /مراجعة التقرير/);
      assert.equal(document.getElementById("task-list-empty").hidden, true);
    } finally {
      reloaded.dom.window.close();
    }
  }
});

test("14.3 deleting every task persists an empty collection and restores the empty state", async () => {
  const tasks = seededTasks().slice(0, 2);
  const state = stateWith(tasks);
  const first = await loadApp(state);
  try {
    const { document, MahamiApp: app } = first.dom.window;
    assert.deepEqual(first.errors, [], `script errors: ${first.errors.join("; ")}`);
    app.deleteTask("task-one");
    app.deleteTask("task-two");
    assert.equal(state.store[app.STORAGE_KEY], "[]");
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
    assert.equal(document.getElementById("task-list-empty").hidden, false);
  } finally {
    first.dom.window.close();
  }

  const reloaded = await loadApp(state);
  try {
    const { document, MahamiApp: app } = reloaded.dom.window;
    assert.deepEqual(reloaded.errors, [], `script errors: ${reloaded.errors.join("; ")}`);
    assert.equal(Array.from(app.loadTasks()).length, 0);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
    assert.equal(document.getElementById("task-list-empty").hidden, false);
  } finally {
    reloaded.dom.window.close();
  }
});

test("14.3 a failed save leaves the stored collection and the list unchanged until a retry", async () => {
  const tasks = seededTasks().slice(0, 2);
  const state = stateWith(tasks);
  const first = await loadApp(state);
  const before = state.store["mahami.tasks"];
  try {
    const { document, MahamiApp: app } = first.dom.window;
    assert.deepEqual(first.errors, [], `script errors: ${first.errors.join("; ")}`);
    state.failSave = true;

    const failed = app.deleteTask("task-one");
    assert.equal(failed.ok, false);
    assert.equal(failed.reason, "save");
    assert.match(failed.error, arabic);
    assert.equal(state.writes.length, 1);
    assert.equal(state.store["mahami.tasks"], before);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 2);
    const error = document.getElementById("task-form-error");
    assert.equal(error.hidden, false);
    assert.match(error.textContent, arabic);

    state.failSave = false;
    const retried = app.deleteTask("task-one");
    assert.equal(retried.ok, true);
    assert.equal(error.hidden, true);
    const stored = JSON.parse(state.store["mahami.tasks"]);
    assert.equal(stored.length, 1);
    assert.equal(stored[0].id, "task-two");
  } finally {
    first.dom.window.close();
  }

  const reloaded = await loadApp(state);
  try {
    const { document, MahamiApp: app } = reloaded.dom.window;
    assert.deepEqual(reloaded.errors, [], `script errors: ${reloaded.errors.join("; ")}`);
    assert.deepEqual(Array.from(app.loadTasks()).map((task) => task.id), ["task-two"]);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 1);
  } finally {
    reloaded.dom.window.close();
  }
});
