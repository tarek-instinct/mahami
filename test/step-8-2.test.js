const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

const statusLabels = {
  pending: "قيد الانتظار",
  "in-progress": "قيد التنفيذ",
  in_progress: "قيد التنفيذ",
  done: "مكتملة",
};

const samples = [
  {
    title: "مراجعة التقرير، الجزء الأول",
    notes: "سطر أول\nسطر ثانٍ: ملاحظة <مهمة>",
    category: "العمل",
    dueDate: "2026-11-30",
    status: "in-progress",
  },
  {
    title: "شراء مستلزمات المنزل",
    notes: "قائمة الشراء",
    category: "المنزل",
    dueDate: "2026-12-02",
    status: "pending",
  },
];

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

test("8.2 markup and stylesheet define a readable RTL task list and empty state", () => {
  const document = new JSDOM(html).window.document;

  assert.equal(document.documentElement.lang, "ar");
  assert.equal(document.documentElement.dir, "rtl");
  assert.equal(document.getElementById("task-list").getAttribute("aria-live"), "polite");
  const emptyState = document.getElementById("task-list-empty");
  assert.equal(emptyState.getAttribute("role"), "status");
  assert.match(emptyState.textContent, /لا توجد مهام بعد/);

  for (const selector of ["[hidden]", ".empty-state", ".task-list", ".task-item", ".task-title", ".task-fields", ".task-field", ".task-label", "::after"]) {
    assert.ok(css.includes(selector), `stylesheet misses ${selector}`);
  }
  assert.match(css, /display:\s*none\s*!important/);
  assert.match(css, /overflow-wrap:\s*anywhere/);
  assert.match(css, /white-space:\s*pre-wrap/);
  assert.match(css, /text-align:\s*start/);
  assert.doesNotMatch(css, /https?:\/\//i);
});

test("8.2 empty message appears only for zero tasks", async () => {
  const { dom, errors } = await loadApp();
  const { document } = dom.window;

  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const emptyState = document.getElementById("task-list-empty");
    const style = (element) => dom.window.getComputedStyle(element);

    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
    assert.equal(emptyState.hidden, false);
    assert.notEqual(style(emptyState).display, "none");

    dom.window.MahamiApp.renderTasks(samples);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 2);
    assert.equal(emptyState.hidden, true);
    assert.equal(style(emptyState).display, "none");

    dom.window.MahamiApp.renderTasks([]);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
    assert.equal(emptyState.hidden, false);
    assert.notEqual(style(emptyState).display, "none");
  } finally {
    dom.window.close();
  }
});

test("8.2 task details stay styled and readable in RTL", async () => {
  const { dom, errors } = await loadApp();
  const { document } = dom.window;

  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(dom.window.getComputedStyle(document.documentElement).direction, "rtl");

    dom.window.MahamiApp.renderTasks(samples);
    const items = document.querySelectorAll("#task-list .task-item");
    const style = (element) => dom.window.getComputedStyle(element);

    items.forEach((item, index) => {
      assert.equal(style(item).display, "flex");
      assert.equal(style(item).overflowWrap, "anywhere");
      assert.equal(style(item.querySelector(".task-title")).textAlign, "start");

      const fields = item.querySelector(".task-fields");
      assert.equal(style(fields).display, "flex");
      fields.querySelectorAll(".task-field").forEach((row) => {
        assert.equal(style(row).display, "flex");
        assert.equal(style(row.querySelector(".task-label")).margin, "0px");
        assert.equal(style(row.lastElementChild).whiteSpace, "pre-wrap");
      });

      assert.equal(item.querySelector(".task-notes").textContent, samples[index].notes);
      assert.equal(item.querySelector(".task-category").textContent, samples[index].category);
      assert.equal(item.querySelector(".task-due-date").textContent, samples[index].dueDate);
      assert.equal(item.querySelector(".task-status").textContent, statusLabels[samples[index].status]);
      assert.deepEqual(
        Array.from(fields.querySelectorAll(".task-label")).map((label) => label.textContent),
        ["ملاحظات", "الفئة", "تاريخ الاستحقاق", "الحالة"]
      );
    });
  } finally {
    dom.window.close();
  }
});
