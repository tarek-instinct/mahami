const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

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

function submit(document, id) {
  document.getElementById(id).dispatchEvent(
    new document.defaultView.Event("submit", { bubbles: true, cancelable: true })
  );
}

function fillForm(document, values) {
  document.getElementById("task-title").value = values.title;
  document.getElementById("task-notes").value = values.notes || "";
  document.getElementById("task-category").value = values.category;
  document.getElementById("task-due-date").value = values.dueDate || "";
  document.getElementById("task-status").value = values.status;
}

function optionValues(document, id) {
  return Array.from(document.getElementById(id).options).map((option) => option.value);
}

test("15.2 adding categories persists them and exposes them to the task form", async () => {
  const state = makeState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(state.writes.length, 0, "loading must not write categories");
    assert.equal(document.getElementById("category-list-empty").hidden, false);

    const first = app.addCategory("  العمل  ");
    assert.equal(first.ok, true);
    assert.equal(first.category, "العمل");
    document.getElementById("category-name").value = "المنزل";
    const second = app.handleCategoryAddSubmit();
    assert.equal(second.ok, true);

    assert.deepEqual(JSON.parse(state.store[app.CATEGORY_STORAGE_KEY]), ["العمل", "المنزل"]);
    assert.deepEqual(state.writes.map((entry) => entry[0]), [
      app.CATEGORY_STORAGE_KEY,
      app.CATEGORY_STORAGE_KEY,
    ]);
    assert.deepEqual(optionValues(document, "task-categories"), ["العمل", "المنزل"]);
    assert.deepEqual(optionValues(document, "category-rename-from"), ["", "العمل", "المنزل"]);
    assert.deepEqual(
      Array.from(document.querySelectorAll("#category-list .category-name")).map((node) => node.textContent),
      ["العمل", "المنزل"]
    );
    assert.equal(document.querySelectorAll("#category-list button.category-delete").length, 2);
    assert.equal(document.querySelectorAll("#category-list button.category-rename").length, 2);
    assert.equal(document.getElementById("category-list-empty").hidden, true);
    assert.equal(document.getElementById("category-error").hidden, true);
    assert.equal(document.getElementById("category-name").value, "");
    assert.match(css, /\.category-list\s*\{/);
  } finally {
    dom.window.close();
  }
});

test("15.2 invalid and duplicate names never replace stored categories", async () => {
  const state = makeState({ "mahami.categories": JSON.stringify(["العمل", "Work"]) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const errorRegion = document.getElementById("category-error");

    assert.equal(app.addCategory("   ").reason, "invalid");
    assert.equal(errorRegion.hidden, false);
    assert.match(errorRegion.textContent, arabic);
    assert.equal(errorRegion.textContent, "اسم الفئة مطلوب.");

    assert.equal(app.addCategory("  العمل ").reason, "duplicate");
    assert.equal(errorRegion.textContent, "الفئة موجودة بالفعل.");
    assert.equal(app.addCategory(" work ").reason, "duplicate");

    state.failSave = true;
    const failed = app.addCategory("جديدة");
    assert.equal(failed.reason, "save");
    assert.match(failed.error, arabic);
    assert.equal(errorRegion.hidden, false);
    assert.equal(
      state.store[app.CATEGORY_STORAGE_KEY],
      JSON.stringify(["العمل", "Work"]),
      "a failed write must leave stored categories untouched"
    );
    assert.deepEqual(
      Array.from(document.querySelectorAll("#category-list .category-name")).map((node) => node.textContent),
      ["العمل", "Work"]
    );
  } finally {
    dom.window.close();
  }
});

test("15.2 creation and editing store the same category value and render it as text", async () => {
  const legacy = {
    id: "task-one",
    title: "مهمة قديمة",
    notes: "",
    category: "العمل",
    dueDate: "",
    status: "pending",
  };
  const state = makeState({ "mahami.tasks": JSON.stringify([legacy]) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(app.addCategory("المشاريع").ok, true);
    assert.deepEqual(optionValues(document, "task-categories"), ["المشاريع", "العمل"]);

    fillForm(document, {
      title: "مهمة جديدة",
      notes: "",
      category: "المشاريع",
      status: "pending",
    });
    submit(document, "task-form");
    const tasks = app.loadTasks();
    assert.equal(tasks.length, 2);
    assert.equal(tasks[1].category, "المشاريع");
    assert.equal(tasks[1].title, "مهمة جديدة");
    assert.equal(state.writes.filter((entry) => entry[0] === app.STORAGE_KEY).length, 1);
    assert.equal(state.writes.filter((entry) => entry[0] === app.CATEGORY_STORAGE_KEY).length, 1);

    assert.equal(app.startEdit(tasks[1].id).ok, true);
    fillForm(document, {
      title: "مهمة جديدة",
      notes: "",
      category: "العمل",
      status: "pending",
    });
    assert.equal(app.updateTaskFromForm().ok, true);
    assert.equal(app.loadTasks()[1].category, "العمل");
    assert.deepEqual(Array.from(Object.keys(app.loadTasks()[1])).sort(), [
      "category",
      "dueDate",
      "id",
      "notes",
      "status",
      "title",
    ]);

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 2);
    assert.equal(items[0].dataset.category, "العمل");
    assert.equal(items[0].querySelector(".task-category").textContent, "العمل");
    assert.equal(items[1].querySelector(".task-category").textContent, "العمل");
    assert.equal(items[1].querySelector(".task-category").children.length, 0);
  } finally {
    dom.window.close();
  }
});
