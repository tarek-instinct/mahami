const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const STORAGE_KEY = "mahami.tasks";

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
      notes: "ملاحظة <b>عاجل</b>",
      category: "العمل",
      dueDate: "2026-11-30",
      status: "pending",
    },
    {
      id: "task-two",
      title: "Shopping list",
      notes: "Report draft",
      category: "المنزل",
      dueDate: "2026-12-02",
      status: "in-progress",
    },
    {
      id: "task-three",
      title: "اتصال بالعميل",
      notes: "متابعة الطلب",
      category: "العميل",
      dueDate: "2026-12-05",
      status: "done",
    },
  ];
}

test("27.1 search matches title and notes after trimming and lowering case", async () => {
  const tasks = seededTasks();
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(app.normalizeSearchText("  rEpOrT \t\n"), "report");
    assert.equal(app.normalizeSearchText("   "), "");
    assert.equal(app.normalizeSearchText(null), "");

    const ids = (query) => Array.from(app.filterTasks(tasks, query)).map((task) => task.id);
    assert.deepEqual(ids("  تقرير  "), ["task-one"]);
    assert.deepEqual(ids("\tSHOPPING\n"), ["task-two"]);
    assert.deepEqual(ids("  rEpOrT  "), ["task-two"]);
    assert.deepEqual(ids(" عاجل "), ["task-one"]);
    assert.deepEqual(ids("  الطلب  "), ["task-three"]);
    assert.deepEqual(ids("  العمل  "), []);
    assert.deepEqual(ids("   "), ["task-one", "task-two", "task-three"]);
    assert.equal(app.taskMatchesSearch({}, ""), true);
    assert.equal(app.taskMatchesSearch({ title: "x", notes: "y" }, "z"), false);
  } finally {
    dom.window.close();
  }
});

test("27.1 search is view-only and leaves records and localStorage unchanged", async () => {
  const tasks = seededTasks();
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const app = dom.window.MahamiApp;
  const before = JSON.stringify(tasks);
  const storedBefore = state.store[STORAGE_KEY];
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    for (const query of ["تقرير", "  R e p o r t  ", "غير موجود", "", "   "]) {
      app.filterTasks(tasks, query);
      app.visibleTaskEntries(tasks, query);
      app.renderTasks(app.filterTasks(tasks, query));
    }
    assert.equal(JSON.stringify(tasks), before);
    assert.equal(state.store[STORAGE_KEY], storedBefore);
    assert.deepEqual(state.writes, []);
  } finally {
    dom.window.close();
  }
});

test("27.1 no matches and an empty collection both yield no visible tasks", async () => {
  const tasks = seededTasks();
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(Array.from(app.filterTasks(tasks, "غير موجود")), []);
    assert.deepEqual(Array.from(app.filterTasks([], "تقرير")), []);
    assert.deepEqual(Array.from(app.filterTasks(null, "تقرير")), []);

    const entries = Array.from(app.visibleTaskEntries(tasks, "  تقرير "));
    assert.equal(entries.length, 1);
    assert.equal(entries[0].index, 0);
    assert.equal(JSON.stringify(entries[0].task), JSON.stringify(tasks[0]));

    app.renderTasks(app.filterTasks(tasks, "غير موجود"));
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
    assert.equal(document.getElementById("task-list-empty").hidden, false);
  } finally {
    dom.window.close();
  }
});

test("27.1 matched results render user-provided text as text", async () => {
  const tasks = seededTasks();
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    app.renderTasks(app.filterTasks(tasks, " عاجل "));
    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 1);
    assert.equal(items[0].querySelector(".task-title").textContent, tasks[0].title);
    assert.equal(items[0].querySelector(".task-notes").textContent, tasks[0].notes);
    assert.equal(items[0].querySelector("b"), null);
    assert.equal(items[0].querySelector("img"), null);
    assert.match(items[0].textContent, /<b>عاجل<\/b>/);
  } finally {
    dom.window.close();
  }
});
