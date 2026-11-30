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
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        value: {
          getItem() {
            return null;
          },
          setItem() {},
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

test("25.1 a whitespace-padded future due date is not overdue", async () => {
  const { dom, errors } = await loadApp();
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const today = "2026-11-30";
    assert.equal(app.isOverdue({ dueDate: " 2026-12-01 ", status: "pending" }, today), false);
    assert.equal(app.isOverdue({ dueDate: "  2026-11-30  ", status: "in-progress" }, today), false);
    assert.equal(app.isOverdue({ dueDate: "\t2026-12-01\n", status: "pending" }, " 2026-11-30 "), false);
  } finally {
    dom.window.close();
  }
});

test("25.1 a whitespace-padded past due date is overdue", async () => {
  const { dom, errors } = await loadApp();
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const today = "2026-11-30";
    assert.equal(app.isOverdue({ dueDate: " 2026-11-29 ", status: "pending" }, today), true);
    assert.equal(app.isOverdue({ dueDate: "\t2000-01-01\n", status: "in-progress" }, today), true);
    assert.equal(app.isOverdue({ dueDate: " 2026-11-29 ", status: "done" }, today), false);
  } finally {
    dom.window.close();
  }
});

test("25.1 padded due dates mark only past tasks as overdue in the rendered list", async () => {
  const { dom, errors } = await loadApp();
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    app.renderTasks([
      { id: "future", title: "مهمة قادمة", notes: "", category: "", dueDate: " 2999-12-31 ", status: "pending" },
      { id: "past", title: "مهمة متأخرة", notes: "", category: "", dueDate: " 2000-01-01 ", status: "pending" },
    ]);
    const items = dom.window.document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 2);
    assert.equal(items[0].classList.contains("is-overdue"), false);
    assert.equal(items[0].querySelector(".task-overdue"), null);
    assert.equal(items[0].querySelector(".task-due-date").textContent, " 2999-12-31 ");
    assert.equal(items[1].classList.contains("is-overdue"), true);
    assert.equal(items[1].querySelector(".task-overdue").textContent, "متأخرة");
    assert.equal(items[1].querySelector(".task-due-date").textContent, " 2000-01-01 ");
  } finally {
    dom.window.close();
  }
});
