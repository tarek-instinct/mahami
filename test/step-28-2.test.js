const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const TASKS_KEY = "mahami.tasks";
const CATEGORIES_KEY = "mahami.categories";
const arabic = /[\u0600-\u06FF]/;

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
      category: "العميل",
      dueDate: "2026-12-05",
      status: "done",
    },
  ];
}

function seededState() {
  return makeState({
    [TASKS_KEY]: JSON.stringify(seededTasks()),
    [CATEGORIES_KEY]: JSON.stringify(["العمل", "المنزل"]),
  });
}

function choose(dom, id, value) {
  const select = dom.window.document.getElementById(id);
  select.value = value;
  select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  return select.value;
}

function typeQuery(dom, value) {
  const input = dom.window.document.getElementById("task-search");
  input.value = value;
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
}

function visibleIds(document) {
  return Array.from(document.querySelectorAll("#task-list .task-item button.task-edit")).map(
    (button) => button.getAttribute("data-task-id")
  );
}

function optionValues(document, id) {
  return Array.from(document.getElementById(id).options).map((option) => option.value);
}

function optionLabels(document, id) {
  return Array.from(document.getElementById(id).options).map((option) => option.textContent);
}

test("28.2 filter controls are labelled Arabic RTL controls with a clear button", async () => {
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(document.documentElement.lang, "ar");
    assert.equal(document.documentElement.dir, "rtl");
    assert.match(css, /html\s*\{\s*direction:\s*rtl;/);
    assert.match(css, /\.task-filters\s*\{/);
    assert.match(css, /\.task-filters-clear\s*\{/);

    const group = document.querySelector(".task-filters[role='group']");
    assert.ok(group, "filter group missing");
    assert.equal(group.getAttribute("aria-label"), "عوامل تصفية المهام");
    assert.match(group.getAttribute("aria-label"), arabic);

    const category = document.getElementById("task-category-filter");
    const status = document.getElementById("task-status-filter");
    const clear = document.getElementById("task-filters-clear");
    assert.ok(category && status && clear, "a filter control is missing");
    assert.equal(category.tagName, "SELECT");
    assert.equal(status.tagName, "SELECT");
    assert.equal(category.getAttribute("name"), "categoryFilter");
    assert.equal(status.getAttribute("name"), "statusFilter");
    assert.equal(clear.type, "button");
    assert.equal(document.querySelector('label[for="task-category-filter"]').textContent, "تصفية حسب الفئة");
    assert.equal(document.querySelector('label[for="task-status-filter"]').textContent, "تصفية حسب الحالة");
    assert.equal(clear.textContent, "مسح عوامل التصفية");
    assert.match(clear.textContent, arabic);
    assert.equal(app.elements.categoryFilter, category);
    assert.equal(app.elements.statusFilter, status);
    assert.equal(app.elements.clearFiltersButton, clear);
    assert.match(css, /button:focus-visible/);
    assert.match(css, /select:focus-visible/);
  } finally {
    dom.window.close();
  }
});

test("28.2 category options use stored plus task-used names and status options use Arabic labels", async () => {
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(Array.from(app.availableCategories()), ["العمل", "المنزل", "العميل"]);
    assert.deepEqual(optionValues(document, "task-category-filter"), ["", "العمل", "المنزل", "العميل"]);
    assert.deepEqual(optionLabels(document, "task-category-filter"), ["كل الفئات", "العمل", "المنزل", "العميل"]);
    assert.deepEqual(optionValues(document, "task-status-filter"), ["", "pending", "in-progress", "done"]);
    assert.deepEqual(optionLabels(document, "task-status-filter"), [
      "كل الحالات", "قيد الانتظار", "قيد التنفيذ", "مكتملة",
    ]);
    for (const label of optionLabels(document, "task-status-filter")) assert.match(label, arabic);
    assert.deepEqual(Array.from(app.STATUS_VALUES), ["pending", "in-progress", "done"]);
    assert.equal(app.STATUS_LABELS[app.COMPLETED_STATUS], "مكتملة");
  } finally {
    dom.window.close();
  }
});

test("28.2 changing each control updates results immediately and combines with search", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  const before = JSON.stringify(tasks);
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(visibleIds(document), ["task-one", "task-two", "task-three"]);

    assert.equal(choose(dom, "task-category-filter", "العمل"), "العمل");
    assert.deepEqual(visibleIds(document), ["task-one"]);
    assert.equal(choose(dom, "task-category-filter", ""), "");
    assert.deepEqual(visibleIds(document), ["task-one", "task-two", "task-three"]);

    assert.equal(choose(dom, "task-status-filter", "done"), "done");
    assert.deepEqual(visibleIds(document), ["task-three"]);
    assert.equal(choose(dom, "task-status-filter", "pending"), "pending");
    assert.deepEqual(visibleIds(document), ["task-one"]);
    assert.equal(app.handleStatusFilterChange(), "pending");

    typeQuery(dom, "تقرير");
    assert.deepEqual(visibleIds(document), ["task-one"], "search and status must both match");
    assert.equal(choose(dom, "task-category-filter", "المنزل"), "المنزل");
    assert.deepEqual(visibleIds(document), [], "search, status and category must all match");
    assert.equal(document.getElementById("task-list-empty").hidden, true);
    assert.equal(document.getElementById("task-search-empty").hidden, false);

    assert.equal(choose(dom, "task-status-filter", "in-progress"), "in-progress");
    assert.deepEqual(visibleIds(document), ["task-two"]);
    assert.equal(app.handleCategoryFilterChange(), "المنزل");

    assert.equal(JSON.stringify(tasks), before);
    assert.equal(state.store[TASKS_KEY], before);
    assert.equal(state.store[CATEGORIES_KEY], JSON.stringify(["العمل", "المنزل"]));
    assert.deepEqual(state.writes, []);
  } finally {
    dom.window.close();
  }
});

test("28.2 clear action resets search, category and status without writing storage", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    typeQuery(dom, "تقرير");
    choose(dom, "task-category-filter", "المنزل");
    choose(dom, "task-status-filter", "in-progress");
    assert.deepEqual(visibleIds(document), ["task-two"]);

    document.getElementById("task-filters-clear").click();
    assert.equal(document.getElementById("task-search").value, "");
    assert.equal(document.getElementById("task-category-filter").value, "");
    assert.equal(document.getElementById("task-status-filter").value, "");
    assert.deepEqual(visibleIds(document), ["task-one", "task-two", "task-three"]);
    assert.equal(document.getElementById("task-search-empty").hidden, true);
    assert.equal(document.getElementById("task-list-empty").hidden, true);

    assert.deepEqual({ ...app.activeFiltersFromControls() }, { query: "", category: "", status: "" });
    assert.deepEqual({ ...app.clearFilters() }, { query: "", category: "", status: "" });
    assert.equal(JSON.stringify(tasks), JSON.stringify(seededTasks()));
    assert.equal(state.store[TASKS_KEY], JSON.stringify(tasks));
    assert.deepEqual(state.writes, []);
  } finally {
    dom.window.close();
  }
});

test("28.2 filtered results keep user text as text and status labels without raw codes", async () => {
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    choose(dom, "task-status-filter", "done");
    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 1);
    const item = items[0];
    const status = item.querySelector(".task-status").textContent;
    assert.equal(status, "مكتملة");
    assert.doesNotMatch(status, /done|pending|in-progress/);
    assert.equal(item.querySelector(".task-category").textContent, "العميل");
    assert.equal(item.querySelector(".task-title").textContent, "اتصال بالعميل");
    assert.deepEqual(state.writes, []);
  } finally {
    dom.window.close();
  }
});
