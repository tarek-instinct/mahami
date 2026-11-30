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

function typeQuery(dom, value) {
  const input = dom.window.document.getElementById("task-search");
  input.value = value;
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
}

function submitForm(dom) {
  dom.window.document.getElementById("task-form").dispatchEvent(
    new dom.window.Event("submit", { bubbles: true, cancelable: true })
  );
}

function fillForm(document, title, notes) {
  document.getElementById("task-title").value = title;
  document.getElementById("task-notes").value = notes;
  document.getElementById("task-status").value = "pending";
}

function visibleIds(document) {
  return Array.from(document.querySelectorAll("#task-list .task-item button.task-edit")).map(
    (button) => button.getAttribute("data-task-id")
  );
}

function seededTasks() {
  return [
    {
      id: "task-one",
      title: "مراجعة التقرير السنوي",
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

function legacyTasks() {
  return [
    { title: "المهمة الأولى", notes: "وصف أول", status: "pending" },
    { title: "المهمة الثانية", notes: "تقرير مهم", status: "pending" },
    { title: "المهمة الثالثة", notes: "وصف ثالث", status: "pending" },
  ];
}

test("27.3 adding while a query is active recalculates the visible results", async () => {
  const tasks = seededTasks();
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    typeQuery(dom, "  تقرير  ");
    assert.deepEqual(visibleIds(document), ["task-one"]);
    assert.deepEqual(state.writes, []);

    fillForm(document, "تقرير جديد", "ملاحظة جديدة");
    submitForm(dom);
    const stored = JSON.parse(state.store[STORAGE_KEY]);
    assert.equal(stored.length, 4);
    assert.deepEqual(stored.slice(0, 3), tasks);
    const addedId = stored[3].id;
    assert.deepEqual(visibleIds(document), ["task-one", addedId]);
    assert.equal(document.getElementById("task-search-empty").hidden, true);
    assert.equal(state.writes.length, 1);

    fillForm(document, "مهمة أخرى", "لا تطابق");
    submitForm(dom);
    assert.deepEqual(visibleIds(document), ["task-one", addedId]);
    assert.equal(JSON.parse(state.store[STORAGE_KEY]).length, 5);
    assert.equal(state.writes.length, 2);

    typeQuery(dom, "");
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 5);
    assert.equal(state.writes.length, 2);
  } finally {
    dom.window.close();
  }
});

test("27.3 editing a task into and out of a match recalculates the visible results", async () => {
  const tasks = seededTasks();
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    typeQuery(dom, "تقرير");
    assert.deepEqual(visibleIds(document), ["task-one"]);

    assert.equal(app.startEdit("task-one").ok, true);
    assert.equal(document.getElementById("task-title").value, tasks[0].title);
    fillForm(document, "عنوان مختلف تمامًا", tasks[0].notes);
    submitForm(dom);
    assert.deepEqual(visibleIds(document), []);
    assert.equal(document.getElementById("task-list-empty").hidden, true);
    assert.equal(document.getElementById("task-search-empty").hidden, false);
    assert.equal(JSON.parse(state.store[STORAGE_KEY])[0].title, "عنوان مختلف تمامًا");
    assert.equal(state.writes.length, 1);

    assert.equal(app.startEdit("task-one").ok, true);
    fillForm(document, "تقرير معدّل", tasks[0].notes);
    submitForm(dom);
    assert.deepEqual(visibleIds(document), ["task-one"]);
    assert.equal(document.getElementById("task-search-empty").hidden, true);
    assert.equal(JSON.parse(state.store[STORAGE_KEY])[0].title, "تقرير معدّل");
    assert.equal(JSON.parse(state.store[STORAGE_KEY])[0].id, "task-one");
    assert.equal(state.writes.length, 2);
  } finally {
    dom.window.close();
  }
});

test("27.3 deleting the last match shows no-results, and clearing the query clears it", async () => {
  const tasks = seededTasks();
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    typeQuery(dom, "تقرير");
    assert.deepEqual(visibleIds(document), ["task-one"]);

    document.querySelector('#task-list .task-item button[data-action="delete"]').click();
    assert.deepEqual(visibleIds(document), []);
    assert.equal(document.getElementById("task-list-empty").hidden, true);
    assert.equal(document.getElementById("task-search-empty").hidden, false);
    assert.equal(JSON.parse(state.store[STORAGE_KEY]).length, 2);
    assert.equal(state.writes.length, 1);

    typeQuery(dom, "");
    assert.deepEqual(visibleIds(document), ["task-two", "task-three"]);
    assert.equal(document.getElementById("task-list-empty").hidden, true);
    assert.equal(document.getElementById("task-search-empty").hidden, true);
    assert.equal(state.writes.length, 1);
  } finally {
    dom.window.close();
  }
});

test("27.3 a filtered legacy id-less task keeps its original collection index for deletion", async () => {
  const tasks = legacyTasks();
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    typeQuery(dom, "  تقرير  ");
    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 1);
    assert.equal(items[0].querySelector(".task-title").textContent, tasks[1].title);
    for (const action of ["complete", "edit", "delete"]) {
      const button = items[0].querySelector(`button[data-action="${action}"]`);
      assert.equal(button.getAttribute("data-task-id"), null);
      assert.equal(button.getAttribute("data-task-index"), "1");
    }

    items[0].querySelector('button[data-action="delete"]').click();
    const stored = JSON.parse(state.store[STORAGE_KEY]);
    assert.deepEqual(stored, [tasks[0], tasks[2]]);
    assert.equal(state.writes.length, 1);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
    assert.equal(document.getElementById("task-search-empty").hidden, false);

    typeQuery(dom, "");
    const remaining = document.querySelectorAll("#task-list .task-item");
    assert.equal(remaining.length, 2);
    assert.equal(remaining[0].querySelector(".task-title").textContent, tasks[0].title);
    assert.equal(remaining[1].querySelector(".task-title").textContent, tasks[2].title);
    assert.equal(state.writes.length, 1);
  } finally {
    dom.window.close();
  }
});

test("27.3 filtered legacy id-less tasks keep original indices for completion and editing", async () => {
  const tasks = legacyTasks();
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    typeQuery(dom, "تقرير");
    document.querySelector('#task-list .task-item button[data-action="complete"]').click();
    const completed = JSON.parse(state.store[STORAGE_KEY]);
    assert.equal(completed[1].status, "done");
    assert.equal(completed[0].status, tasks[0].status);
    assert.equal(completed[2].status, tasks[2].status);
    assert.equal(state.writes.length, 1);

    document.querySelector('#task-list .task-item button[data-action="edit"]').click();
    assert.equal(document.getElementById("task-title").value, tasks[1].title);
    fillForm(document, "تقرير معدّل", tasks[1].notes);
    submitForm(dom);
    const edited = JSON.parse(state.store[STORAGE_KEY]);
    assert.equal(edited[1].title, "تقرير معدّل");
    assert.equal(edited[0].title, tasks[0].title);
    assert.equal(edited[2].title, tasks[2].title);
    assert.equal(state.writes.length, 2);
    assert.equal(document.querySelector("#task-list .task-title").textContent, "تقرير معدّل");
    assert.equal(document.getElementById("task-search-empty").hidden, true);
  } finally {
    dom.window.close();
  }
});
