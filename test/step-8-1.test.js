const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

async function loadApp() {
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
      const store = Object.create(null);
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        value: {
          getItem(key) {
            return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
          },
          setItem(key, value) {
            store[key] = String(value);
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

const statusLabels = {
  pending: "قيد الانتظار",
  "in-progress": "قيد التنفيذ",
  in_progress: "قيد التنفيذ",
  done: "مكتملة",
};

const samples = [
  {
    title: 'تقرير "الربع الأول" — مراجعة!',
    notes: "ملاحظات: <b>عاجل</b> & مهمة؛ لا تنسَ",
    category: "العمل، المشاريع",
    dueDate: "2026-11-30",
    status: "in-progress",
  },
  {
    title: "شراء حليب، خبز، وتفاح",
    notes: "فاتورة المتجر",
    category: "المنزل",
    dueDate: "2026-12-01",
    status: "pending",
  },
];

test("8.1 renders every task field in its own place as literal text", async () => {
  const { dom, errors } = await loadApp();
  const { document, MahamiApp: app } = dom.window;

  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(document.documentElement.dataset.appReady, "true");

    app.renderTasks(samples);

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 2);
    assert.equal(document.getElementById("task-list-empty").hidden, true);

    items.forEach((item, index) => {
      const task = samples[index];
      const title = item.querySelector(".task-title");
      assert.ok(title, "title element missing");
      assert.equal(title.textContent, task.title);

      const fields = item.querySelector(".task-fields");
      assert.ok(fields, "field list missing");
      assert.deepEqual(
        Array.from(fields.children).map((row) => row.firstElementChild.className),
        ["task-label", "task-label", "task-label", "task-label"]
      );
      assert.deepEqual(
        Array.from(fields.children).map((row) => row.lastElementChild.className),
        ["task-notes", "task-category", "task-due-date", "task-status"]
      );

      assert.equal(item.querySelector(".task-notes").textContent, task.notes);
      assert.equal(item.querySelector(".task-category").textContent, task.category);
      assert.equal(item.querySelector(".task-due-date").textContent, task.dueDate);
      assert.equal(item.querySelector(".task-status").textContent, statusLabels[task.status]);
      assert.match(item.querySelector(".task-status").textContent, /[\u0600-\u06FF]/);

      assert.deepEqual(
        Array.from(fields.querySelectorAll(".task-label")).map((label) => label.textContent),
        ["ملاحظات", "الفئة", "تاريخ الاستحقاق", "الحالة"]
      );
    });

    assert.equal(document.querySelector(".task-item b"), null);
    assert.equal(document.querySelector(".task-item img"), null);
    assert.equal(document.querySelector(".task-item script"), null);
    assert.match(items[0].querySelector(".task-notes").textContent, /<b>عاجل<\/b> & مهمة؛/);
    assert.match(items[0].textContent, /<b>عاجل<\/b>/);
  } finally {
    dom.window.close();
  }
});

test("8.1 status codes render as Arabic labels in the task list", async () => {
  const { dom, errors } = await loadApp();
  const { document, MahamiApp: app } = dom.window;

  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const statuses = ["pending", "in-progress", "in_progress", "done"];
    app.renderTasks(statuses.map((status) => ({ title: "مهمة", status })));

    const labels = Array.from(document.querySelectorAll("#task-list .task-status")).map(
      (element) => element.textContent
    );
    assert.deepEqual(labels, ["قيد الانتظار", "قيد التنفيذ", "قيد التنفيذ", "مكتملة"]);

    const firstItem = document.querySelector("#task-list .task-item");
    assert.match(firstItem.textContent, /قيد الانتظار/);
    assert.doesNotMatch(firstItem.textContent, /pending/);
  } finally {
    dom.window.close();
  }
});

test("8.1 renders markup-like title literally and omits unavailable fields", async () => {
  const { dom, errors } = await loadApp();
  const { document, MahamiApp: app } = dom.window;

  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const title = '<img src=x onerror="boom()">مهمة، ملاحظة؟';
    app.renderTasks([{ title, notes: null, category: "", dueDate: undefined }]);

    const item = document.querySelector("#task-list .task-item");
    assert.equal(item.querySelector(".task-title").textContent, title);
    assert.equal(item.querySelector(".task-fields"), null);
    assert.equal(item.querySelector("img"), null);
    assert.equal(document.getElementById("task-list-empty").hidden, true);
  } finally {
    dom.window.close();
  }
});

test("8.1 empty and invalid collections show only the empty state", async () => {
  const { dom, errors } = await loadApp();
  const { document, MahamiApp: app } = dom.window;

  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const emptyState = document.getElementById("task-list-empty");

    for (const input of [[], null, {}, "not-an-array"]) {
      app.renderTasks(input);
      assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
      assert.equal(emptyState.hidden, false);
    }
  } finally {
    dom.window.close();
  }
});

test("8.1 loads the stored collection defensively", async () => {
  const { dom, errors } = await loadApp();
  const { window } = dom;

  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const store = Object.create(null);
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem(key) {
          return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
        },
      },
    });

    assert.deepEqual(Array.from(window.MahamiApp.loadTasks()), []);
    store[window.MahamiApp.STORAGE_KEY] = JSON.stringify(samples);
    assert.equal(JSON.stringify(window.MahamiApp.loadTasks()), JSON.stringify(samples));
    store[window.MahamiApp.STORAGE_KEY] = "{broken json";
    assert.deepEqual(Array.from(window.MahamiApp.loadTasks()), []);
    store[window.MahamiApp.STORAGE_KEY] = '{"title":"ليس قائمة"}';
    assert.deepEqual(Array.from(window.MahamiApp.loadTasks()), []);

    store[window.MahamiApp.STORAGE_KEY] = JSON.stringify(samples);
    window.MahamiApp.refresh();
    assert.equal(window.document.querySelectorAll("#task-list .task-item").length, 2);
    assert.equal(window.document.getElementById("task-list-empty").hidden, true);
  } finally {
    dom.window.close();
  }
});
