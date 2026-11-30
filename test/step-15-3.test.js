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

function seededState() {
  const tasks = [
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
      category: "العمل",
      dueDate: "",
      status: "in-progress",
    },
    {
      id: "task-three",
      title: "تنظيم المنزل",
      notes: "ملاحظة ثالثة",
      category: "المنزل",
      dueDate: "2026-12-02",
      status: "done",
    },
  ];
  return makeState({
    "mahami.tasks": JSON.stringify(tasks),
    "mahami.categories": JSON.stringify(["العمل", "المنزل"]),
  });
}

function optionValues(document, id) {
  return Array.from(document.getElementById(id).options).map((option) => option.value);
}

test("15.3 renaming a category updates every linked task and persists both stores", async () => {
  const state = seededState();
  const originalTasks = JSON.parse(state.store["mahami.tasks"]);
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(app.startEdit("task-one").ok, true);

    document
      .querySelector('#category-list button[data-action="rename-category"][data-category="العمل"]')
      .click();
    assert.equal(document.getElementById("category-rename-from").value, "العمل");
    assert.equal(document.getElementById("category-rename-to").value, "العمل");
    document.getElementById("category-rename-to").value = "المشاريع";
    document.getElementById("category-rename-form").dispatchEvent(
      new document.defaultView.Event("submit", { bubbles: true, cancelable: true })
    );

    assert.deepEqual(JSON.parse(state.store[app.CATEGORY_STORAGE_KEY]), ["المشاريع", "المنزل"]);
    assert.equal(state.writes.length, 2, "rename saves tasks and categories once each");
    assert.deepEqual(Array.from(state.writes.map((entry) => entry[0])), [app.STORAGE_KEY, app.CATEGORY_STORAGE_KEY]);

    const stored = JSON.parse(state.store[app.STORAGE_KEY]);
    assert.equal(stored.length, 3);
    assert.equal(stored[0].id, "task-one");
    assert.equal(stored[0].category, "المشاريع");
    assert.equal(stored[1].id, "task-two");
    assert.equal(stored[1].category, "المشاريع");
    assert.equal(stored[2].category, "المنزل");
    for (let index = 0; index < stored.length; index += 1) {
      assert.deepEqual(Array.from(Object.keys(stored[index])).sort(), Array.from(Object.keys(originalTasks[index])).sort());
      for (const field of ["id", "title", "notes", "dueDate", "status"]) {
        assert.equal(stored[index][field], originalTasks[index][field], `${field} must survive a rename`);
      }
    }

    assert.deepEqual(optionValues(document, "task-categories"), ["المشاريع", "المنزل"]);
    assert.equal(document.getElementById("task-category").value, "المشاريع", "the edited form follows the rename");
    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items[0].querySelector(".task-category").textContent, "المشاريع");
    assert.equal(items[1].querySelector(".task-category").textContent, "المشاريع");
    assert.equal(items[2].querySelector(".task-category").textContent, "المنزل");
    assert.equal(document.getElementById("category-error").hidden, true);
  } finally {
    dom.window.close();
  }
});

test("15.3 deleting a category clears its task links and removes it from the choices", async () => {
  const state = seededState();
  const originalTasks = JSON.parse(state.store["mahami.tasks"]);
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(app.startEdit("task-two").ok, true);

    document
      .querySelector('#category-list button[data-action="delete-category"][data-category="العمل"]')
      .click();

    assert.deepEqual(JSON.parse(state.store[app.CATEGORY_STORAGE_KEY]), ["المنزل"]);
    const stored = JSON.parse(state.store[app.STORAGE_KEY]);
    assert.equal(stored.length, 3);
    assert.equal(stored[0].category, "");
    assert.equal(stored[1].category, "");
    assert.equal(stored[2].category, "المنزل");
    for (let index = 0; index < stored.length; index += 1) {
      assert.equal(stored[index].id, originalTasks[index].id);
      assert.equal(stored[index].title, originalTasks[index].title);
      assert.equal(stored[index].status, originalTasks[index].status);
    }
    assert.equal(document.getElementById("task-category").value, "", "the edited form drops a deleted category");
    assert.deepEqual(optionValues(document, "task-categories"), ["المنزل"]);
    assert.deepEqual(
      Array.from(document.querySelectorAll("#category-list .category-name")).map((node) => node.textContent),
      ["المنزل"]
    );
    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items[0].querySelector(".task-category"), null);
    assert.equal(items[1].querySelector(".task-category"), null);
    assert.equal(items[2].querySelector(".task-category").textContent, "المنزل");
    assert.equal(document.getElementById("category-error").hidden, true);

    assert.equal(app.deleteCategory("غير موجود").reason, "not-found");
    assert.match(document.getElementById("category-error").textContent, arabic);
    assert.equal(app.deleteCategory("المنزل").ok, true);
    assert.deepEqual(JSON.parse(state.store[app.CATEGORY_STORAGE_KEY]), []);
    assert.equal(document.getElementById("category-list-empty").hidden, false);
  } finally {
    dom.window.close();
  }
});

test("15.3 category choices and task links survive a reload without extra writes", async () => {
  const state = seededState();
  const first = await loadApp(state);
  try {
    assert.deepEqual(first.errors, [], `script errors: ${first.errors.join("; ")}`);
    const { MahamiApp: app } = first.dom.window;
    assert.equal(app.addCategory("عاجل").ok, true);
    assert.equal(app.renameCategory("العمل", "المشاريع").ok, true);
    assert.equal(app.deleteCategory("المنزل").ok, true);
  } finally {
    first.dom.window.close();
  }
  const writesBeforeReload = state.writes.length;

  const second = await loadApp(state);
  try {
    assert.deepEqual(second.errors, [], `script errors: ${second.errors.join("; ")}`);
    const { document, MahamiApp: app } = second.dom.window;
    assert.equal(state.writes.length, writesBeforeReload, "startup must not rewrite storage");
    assert.deepEqual(Array.from(app.loadCategories()), ["المشاريع", "عاجل"]);
    assert.deepEqual(optionValues(document, "task-categories"), ["المشاريع", "عاجل"]);
    const tasks = app.loadTasks();
    assert.equal(tasks.length, 3);
    assert.deepEqual(Array.from(tasks.map((task) => task.category)), ["المشاريع", "المشاريع", ""]);
    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items[0].querySelector(".task-category").textContent, "المشاريع");
    assert.equal(items[1].querySelector(".task-category").textContent, "المشاريع");
    assert.equal(items[2].querySelector(".task-category"), null);
  } finally {
    second.dom.window.close();
  }
});

test("15.3 invalid renames and failed writes leave both stores unchanged", async () => {
  const state = seededState();
  const beforeCategories = state.store["mahami.categories"];
  const beforeTasks = state.store["mahami.tasks"];
  const writesBefore = state.writes.length;
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const errorRegion = document.getElementById("category-error");

    assert.equal(app.renameCategory("العمل", "   ").reason, "invalid");
    assert.equal(errorRegion.textContent, "اسم الفئة مطلوب.");
    assert.equal(app.renameCategory("غير موجود", "جديد").reason, "not-found");
    assert.equal(errorRegion.textContent, "الفئة غير موجودة.");
    assert.equal(app.renameCategory("العمل", "المنزل").reason, "duplicate");
    assert.equal(errorRegion.textContent, "الفئة موجودة بالفعل.");
    assert.equal(app.renameCategory("العمل", "العمل").unchanged, true);
    assert.equal(state.writes.length, writesBefore, "invalid and unchanged renames must not write");

    state.failSave = true;
    const failed = app.renameCategory("العمل", "المشاريع");
    assert.equal(failed.reason, "save");
    assert.match(failed.error, arabic);
    assert.equal(errorRegion.hidden, false);
    assert.equal(state.store[app.CATEGORY_STORAGE_KEY], beforeCategories);
    assert.equal(state.store[app.STORAGE_KEY], beforeTasks);
    assert.equal(app.loadTasks()[0].category, "العمل");

    state.failSave = false;
    assert.equal(app.addCategory("الفئة").ok, true);
    assert.equal(app.renameCategory("الفئة", "الفئة الجديدة").ok, true);
    assert.deepEqual(Array.from(app.loadCategories()), ["العمل", "المنزل", "الفئة الجديدة"]);
  } finally {
    dom.window.close();
  }
});
