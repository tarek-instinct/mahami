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

test("7.3 app.js loads, initializes cleanly, and is ready for task rendering", async () => {
  const { dom, errors } = await loadApp();
  const { window } = dom;
  const document = window.document;

  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(document.documentElement.dataset.appReady, "true");

    const app = window.MahamiApp;
    assert.ok(app, "app entry point did not publish its API");
    assert.equal(app.elements.taskList, document.getElementById("task-list"));
    assert.equal(app.elements.taskForm, document.getElementById("task-form"));
    assert.deepEqual(Array.from(app.TASK_FIELDS), ["title", "notes", "category", "dueDate", "status"]);
    assert.equal(app.STORAGE_KEY, "mahami.tasks");

    assert.equal(document.getElementById("task-list-empty").hidden, false);

    app.renderTasks([{ title: '<img src=x onerror="boom()">مهمة' }]);
    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 1);
    assert.equal(items[0].querySelector("img"), null);
    assert.match(items[0].textContent, /<img/);
    assert.equal(document.getElementById("task-list-empty").hidden, true);

    app.renderTasks([]);
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
    assert.equal(document.getElementById("task-list-empty").hidden, false);
  } finally {
    dom.window.close();
  }
});
