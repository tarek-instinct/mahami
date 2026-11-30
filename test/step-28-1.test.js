const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const TASKS_KEY = "mahami.tasks";
const CATEGORIES_KEY = "mahami.categories";

function makeState(initial) {
  return {
    store: Object.assign(Object.create(null), initial || Object.create(null)),
    writes: [],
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
      title: "مراجعة التقرير السنوي",
      notes: "ملاحظة عاجلة",
      category: "العمل",
      dueDate: "2026-11-30",
      status: "pending",
    },
    {
      id: "task-two",
      title: "شراء مستلزمات",
      notes: "تقرير للمنزل",
      category: "المنزل",
      dueDate: "2026-12-02",
      status: "in-progress",
    },
    {
      id: "task-three",
      title: "اتصال بالعميل",
      notes: "متابعة الطلب",
      category: "العمل",
      dueDate: "2026-12-05",
      status: "done",
    },
    {
      id: "task-four",
      title: "تقرير إضافي",
      notes: "",
      category: "المنزل",
      dueDate: "",
      status: "pending",
    },
  ];
}

function seededState() {
  return makeState({
    [TASKS_KEY]: JSON.stringify(seededTasks()),
    [CATEGORIES_KEY]: JSON.stringify(["العمل", "المنزل"]),
  });
}

function ids(app, tasks, filters) {
  return Array.from(app.filterTasks(tasks, filters)).map((task) => task.id);
}

function entries(app, tasks, filters) {
  return Array.from(app.visibleTaskEntries(tasks, filters)).map((entry) => [entry.index, entry.task.id]);
}

test("28.1 category-only and status-only filters select the matching tasks", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual({ ...app.normalizeFilters("  تقرير  ") }, {
      query: "  تقرير  ",
      category: "",
      status: "",
    });
    assert.deepEqual({ ...app.normalizeFilters({ query: "x", category: " العمل ", status: "done" }) }, {
      query: "x",
      category: " العمل ",
      status: "done",
    });

    assert.deepEqual(ids(app, tasks, { category: "العمل" }), ["task-one", "task-three"]);
    assert.deepEqual(ids(app, tasks, { category: " المنزل " }), ["task-two", "task-four"]);
    assert.deepEqual(ids(app, tasks, { category: "غير موجود" }), []);
    assert.equal(app.taskMatchesCategory(tasks[0], ""), true);
    assert.equal(app.taskMatchesCategory(tasks[0], " العمل "), true);

    assert.deepEqual(ids(app, tasks, { status: "pending" }), ["task-one", "task-four"]);
    assert.deepEqual(ids(app, tasks, { status: "in-progress" }), ["task-two"]);
    assert.deepEqual(ids(app, tasks, { status: "done" }), ["task-three"]);
    assert.deepEqual(ids(app, tasks, { status: "unknown" }), []);
    assert.equal(app.taskMatchesStatus(tasks[0], ""), true);
    assert.equal(app.taskMatchesStatus(tasks[0], "done"), false);
    assert.equal(app.statusLabel("in-progress"), "قيد التنفيذ");
    assert.equal(app.statusLabel("done"), "مكتملة");
  } finally {
    dom.window.close();
  }
});

test("28.1 combined category and status filters require both conditions", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(ids(app, tasks, { category: "العمل", status: "pending" }), ["task-one"]);
    assert.deepEqual(ids(app, tasks, { category: "العمل", status: "done" }), ["task-three"]);
    assert.deepEqual(ids(app, tasks, { category: "المنزل", status: "done" }), []);
    assert.deepEqual(ids(app, tasks, { category: "العمل", status: "in-progress" }), []);
    assert.equal(app.taskMatchesFilters(tasks[0], { category: "العمل", status: "pending" }), true);
    assert.equal(app.taskMatchesFilters(tasks[0], { category: "العمل", status: "done" }), false);
    assert.deepEqual(
      entries(app, tasks, { category: "المنزل", status: "pending" }),
      [[3, "task-four"]],
      "visible entries keep the original collection index"
    );
  } finally {
    dom.window.close();
  }
});

test("28.1 search combines with each filter and with both filters", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(ids(app, tasks, { query: "تقرير" }), ["task-one", "task-two", "task-four"]);
    assert.deepEqual(ids(app, tasks, { query: "تقرير", category: "العمل" }), ["task-one"]);
    assert.deepEqual(ids(app, tasks, { query: "تقرير", category: "المنزل" }), ["task-two", "task-four"]);
    assert.deepEqual(ids(app, tasks, { query: "تقرير", status: "pending" }), ["task-one", "task-four"]);
    assert.deepEqual(ids(app, tasks, { query: "تقرير", status: "in-progress" }), ["task-two"]);
    assert.deepEqual(
      ids(app, tasks, { query: "  تقرير  ", category: " العمل ", status: "pending" }),
      ["task-one"]
    );
    assert.deepEqual(
      ids(app, tasks, { query: "تقرير", category: "العمل", status: "done" }),
      [],
      "search and both filters must all agree"
    );
    assert.deepEqual(entries(app, tasks, { query: "تقرير", category: "المنزل", status: "pending" }), [[3, "task-four"]]);
  } finally {
    dom.window.close();
  }
});

test("28.1 no matches, empty collection and unfiltered/clear-all behavior", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(ids(app, tasks, {}), ["task-one", "task-two", "task-three", "task-four"]);
    assert.deepEqual(ids(app, tasks, ""), ["task-one", "task-two", "task-three", "task-four"]);
    assert.deepEqual(ids(app, tasks, { query: "", category: "", status: "" }), [
      "task-one", "task-two", "task-three", "task-four",
    ]);
    assert.deepEqual(ids(app, tasks, { query: "غير موجود" }), []);
    assert.deepEqual(ids(app, tasks, { category: "غير موجود" }), []);
    assert.deepEqual(ids(app, tasks, { status: "done", category: "المنزل" }), []);
    assert.deepEqual(Array.from(app.filterTasks([], { category: "العمل" })), []);
    assert.deepEqual(Array.from(app.filterTasks(null, { status: "done" })), []);

    app.renderTasks(app.filterTasks(tasks, { category: "غير موجود" }), undefined, tasks.length, {
      query: "",
      category: "غير موجود",
      status: "",
    });
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
    assert.equal(document.getElementById("task-list-empty").hidden, true);
    assert.equal(document.getElementById("task-search-empty").hidden, false);
    assert.equal(document.getElementById("task-search-empty").textContent, "لا توجد مهام مطابقة لعوامل التصفية.");

    const cleared = app.clearFilters();
    assert.deepEqual({ ...cleared }, { query: "", category: "", status: "" });
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 4);
    assert.equal(document.getElementById("task-search-empty").hidden, true);
  } finally {
    dom.window.close();
  }
});

test("28.1 filtering is view-only for tasks, categories and both localStorage keys", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  const beforeTasks = JSON.stringify(tasks);
  const beforeCategories = state.store[CATEGORIES_KEY];
  const beforeStoredTasks = state.store[TASKS_KEY];
  const writesBefore = state.writes.length;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const combinations = [
      { category: "العمل" },
      { status: "done" },
      { category: "العمل", status: "pending" },
      { query: "تقرير", category: "العمل" },
      { query: "تقرير", status: "pending" },
      { query: "تقرير", category: "العمل", status: "pending" },
      { query: "غير موجود" },
      {},
    ];
    for (const filters of combinations) {
      app.filterTasks(tasks, filters);
      app.visibleTaskEntries(tasks, filters);
      app.taskMatchesFilters(tasks[0], filters);
      app.renderTasks(app.filterTasks(tasks, filters), undefined, tasks.length, app.normalizeFilters(filters));
    }
    app.clearFilters();

    assert.equal(JSON.stringify(tasks), beforeTasks);
    assert.deepEqual(Array.from(app.loadTasks()).map((task) => task.id), [
      "task-one", "task-two", "task-three", "task-four",
    ]);
    assert.deepEqual(Array.from(app.loadCategories()), ["العمل", "المنزل"]);
    assert.equal(state.store[CATEGORIES_KEY], beforeCategories);
    assert.equal(state.store[TASKS_KEY], beforeStoredTasks);
    assert.equal(state.writes.length, writesBefore);
    assert.deepEqual(Array.from(document.querySelectorAll("#task-list .task-item")).map(
      (item) => item.querySelector(".task-title").textContent
    ), tasks.map((task) => task.title));
  } finally {
    dom.window.close();
  }
});
