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
      title: "مراجعة التقرير",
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
}

function typeQuery(dom, value) {
  const input = dom.window.document.getElementById("task-search");
  input.value = value;
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
}

function fillForm(document, values) {
  document.getElementById("task-title").value = values.title;
  document.getElementById("task-notes").value = values.notes || "";
  document.getElementById("task-category").value = values.category || "";
  document.getElementById("task-due-date").value = values.dueDate || "";
  document.getElementById("task-status").value = values.status;
}

function submitForm(dom) {
  dom.window.document.getElementById("task-form").dispatchEvent(
    new dom.window.Event("submit", { bubbles: true, cancelable: true })
  );
}

function visibleIds(document) {
  return Array.from(document.querySelectorAll("#task-list .task-item button.task-edit")).map(
    (button) => button.getAttribute("data-task-id")
  );
}

function optionValues(document, id) {
  return Array.from(document.getElementById(id).options).map((option) => option.value);
}

test("28.3 adding tasks while search and filters are active recalculates the visible list", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    typeQuery(dom, "تقرير");
    choose(dom, "task-category-filter", "العمل");
    choose(dom, "task-status-filter", "pending");
    assert.deepEqual(visibleIds(document), ["task-one"]);
    assert.deepEqual(state.writes, []);

    fillForm(document, { title: "تقرير جديد", notes: "ملاحظة", category: "العمل", status: "pending" });
    submitForm(dom);
    const stored = JSON.parse(state.store[TASKS_KEY]);
    assert.equal(stored.length, 4);
    assert.deepEqual(stored.slice(0, 3), tasks);
    const addedId = stored[3].id;
    assert.deepEqual(visibleIds(document), ["task-one", addedId]);
    assert.equal(document.getElementById("task-search-empty").hidden, true);
    assert.equal(state.writes.length, 1);

    fillForm(document, { title: "مهمة أخرى", notes: "لا تطابق", category: "المنزل", status: "done" });
    submitForm(dom);
    assert.deepEqual(visibleIds(document), ["task-one", addedId]);
    assert.equal(JSON.parse(state.store[TASKS_KEY]).length, 5);
    assert.equal(state.writes.length, 2);

    assert.deepEqual({ ...app.clearFilters() }, { query: "", category: "", status: "" });
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 5);
    assert.equal(state.writes.length, 2);
  } finally {
    dom.window.close();
  }
});

test("28.3 editing a task into and out of the active filters recalculates the visible list", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    choose(dom, "task-category-filter", "العمل");
    choose(dom, "task-status-filter", "done");
    assert.deepEqual(visibleIds(document), ["task-three"]);

    assert.equal(app.startEdit("task-one").ok, true);
    fillForm(document, { title: tasks[0].title, notes: tasks[0].notes, category: "العمل", status: "done" });
    submitForm(dom);
    assert.deepEqual(visibleIds(document), ["task-one", "task-three"]);
    assert.equal(JSON.parse(state.store[TASKS_KEY])[0].status, "done");
    assert.equal(state.writes.length, 1);

    assert.equal(app.startEdit("task-three").ok, true);
    fillForm(document, { title: tasks[2].title, notes: tasks[2].notes, category: "المنزل", status: "done" });
    submitForm(dom);
    assert.deepEqual(visibleIds(document), ["task-one"]);
    assert.equal(JSON.parse(state.store[TASKS_KEY])[2].category, "المنزل");
    assert.equal(document.getElementById("task-search-empty").hidden, true);
    assert.equal(state.writes.length, 2);

    app.clearFilters();
    assert.deepEqual(visibleIds(document), ["task-one", "task-two", "task-three"]);
    assert.equal(state.writes.length, 2);
  } finally {
    dom.window.close();
  }
});

test("28.3 deleting filtered tasks keeps original collection indices and recalculates results", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    typeQuery(dom, "تقرير");
    choose(dom, "task-category-filter", "العمل");
    assert.deepEqual(visibleIds(document), ["task-one"]);

    document.querySelector('#task-list .task-item button[data-action="delete"]').click();
    assert.deepEqual(JSON.parse(state.store[TASKS_KEY]).map((task) => task.id), ["task-two", "task-three"]);
    assert.deepEqual(visibleIds(document), []);
    assert.equal(document.getElementById("task-list-empty").hidden, true);
    assert.equal(document.getElementById("task-search-empty").hidden, false);
    assert.equal(state.writes.length, 1);
    app.clearFilters();
    assert.deepEqual(visibleIds(document), ["task-two", "task-three"]);
    assert.equal(state.writes.length, 1);
  } finally {
    dom.window.close();
  }

  const legacyState = makeState({
    [TASKS_KEY]: JSON.stringify([
      { title: "المهمة الأولى", notes: "وصف", category: "العمل", status: "pending" },
      { title: "المهمة الثانية", notes: "تقرير", category: "العمل", status: "done" },
      { title: "المهمة الثالثة", notes: "وصف", category: "المنزل", status: "done" },
    ]),
    [CATEGORIES_KEY]: JSON.stringify(["العمل", "المنزل"]),
  });
  const second = await loadApp(legacyState);
  try {
    assert.deepEqual(second.errors, [], `script errors: ${second.errors.join("; ")}`);
    const { document: doc2 } = second.dom.window;
    typeQuery(second.dom, "تقرير");
    choose(second.dom, "task-category-filter", "العمل");
    choose(second.dom, "task-status-filter", "done");
    const items = doc2.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 1);
    for (const action of ["complete", "edit", "delete"]) {
      assert.equal(items[0].querySelector(`button[data-action="${action}"]`).getAttribute("data-task-index"), "1");
    }
    items[0].querySelector('button[data-action="delete"]').click();
    const stored = JSON.parse(legacyState.store[TASKS_KEY]);
    assert.equal(stored.length, 2);
    assert.equal(stored[0].title, "المهمة الأولى");
    assert.equal(stored[1].title, "المهمة الثالثة");
    assert.equal(doc2.querySelectorAll("#task-list .task-item").length, 0);
    assert.equal(legacyState.writes.length, 1);
    second.dom.window.MahamiApp.clearFilters();
    assert.equal(doc2.querySelectorAll("#task-list .task-item").length, 2);
    assert.equal(legacyState.writes.length, 1);
  } finally {
    second.dom.window.close();
  }
});

test("28.3 adding a category adds a filter option without disturbing the active filter", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    choose(dom, "task-category-filter", "العمل");
    typeQuery(dom, "تقرير");
    assert.deepEqual(visibleIds(document), ["task-one"]);

    assert.equal(app.addCategory("عاجل").ok, true);
    assert.deepEqual(Array.from(app.loadCategories()), ["العمل", "المنزل", "عاجل"]);
    assert.deepEqual(optionValues(document, "task-category-filter"), ["", "العمل", "المنزل", "عاجل"]);
    assert.equal(document.getElementById("task-category-filter").value, "العمل");
    assert.equal(document.getElementById("task-search").value, "تقرير");
    assert.deepEqual(visibleIds(document), ["task-one"]);
    assert.equal(state.writes.length, 1, "only the category add writes storage");
    assert.deepEqual(JSON.parse(state.store[TASKS_KEY]), tasks);

    choose(dom, "task-category-filter", "");
    choose(dom, "task-status-filter", "");
    typeQuery(dom, "");
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 3);
    assert.equal(state.writes.length, 1);
  } finally {
    dom.window.close();
  }
});

test("28.3 renaming a category moves the active filter and rebuilds its options", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    choose(dom, "task-category-filter", "العمل");
    assert.deepEqual(visibleIds(document), ["task-one", "task-three"]);

    assert.equal(app.renameCategory("العمل", "المشاريع").ok, true);
    assert.deepEqual(optionValues(document, "task-category-filter"), ["", "المشاريع", "المنزل"]);
    assert.equal(document.getElementById("task-category-filter").value, "المشاريع");
    assert.deepEqual(visibleIds(document), ["task-one", "task-three"]);
    const stored = JSON.parse(state.store[TASKS_KEY]);
    assert.deepEqual(stored.map((task) => task.category), ["المشاريع", "المنزل", "المشاريع"]);
    assert.deepEqual(JSON.parse(state.store[CATEGORIES_KEY]), ["المشاريع", "المنزل"]);
    assert.equal(state.writes.length, 2, "a rename writes both stores once");

    choose(dom, "task-category-filter", "");
    assert.equal(app.renameCategory("المنزل", "البيوت").ok, true);
    assert.equal(document.getElementById("task-category-filter").value, "");
    assert.deepEqual(optionValues(document, "task-category-filter"), ["", "المشاريع", "البيوت"]);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 3);
    assert.equal(state.writes.length, 4);
  } finally {
    dom.window.close();
  }
});

test("28.3 deleting a category clears the active filter, options and task links", async () => {
  const tasks = seededTasks();
  const state = seededState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    choose(dom, "task-category-filter", "العمل");
    choose(dom, "task-status-filter", "pending");
    assert.deepEqual(visibleIds(document), ["task-one"]);

    assert.equal(app.deleteCategory("العمل").ok, true);
    assert.equal(document.getElementById("task-category-filter").value, "");
    assert.equal(document.getElementById("task-status-filter").value, "pending");
    assert.deepEqual(optionValues(document, "task-category-filter"), ["", "المنزل"]);
    const stored = JSON.parse(state.store[TASKS_KEY]);
    assert.deepEqual(stored.map((task) => task.category), ["", "المنزل", ""]);
    assert.deepEqual(JSON.parse(state.store[CATEGORIES_KEY]), ["المنزل"]);
    assert.deepEqual(visibleIds(document), ["task-one"], "the pending task still matches the status filter");
    assert.equal(state.writes.length, 2, "a delete writes both stores once");

    assert.deepEqual({ ...app.clearFilters() }, { query: "", category: "", status: "" });
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 3);
    assert.equal(document.getElementById("task-search-empty").hidden, true);
    assert.equal(state.writes.length, 2, "filtering and clearing never write storage");
  } finally {
    dom.window.close();
  }
});
