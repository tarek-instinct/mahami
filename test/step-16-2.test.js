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

function stateWith(tasks) {
  return makeState({ "mahami.tasks": JSON.stringify(tasks) });
}

test("16.2 the list keeps the exact date-only text and marks open past tasks as overdue in Arabic", async () => {
  const tasks = [
    { id: "old", title: '<b>عاجل</b>', notes: "", category: "", dueDate: "2000-01-01", status: "pending" },
    { id: "future", title: "مهمة قادمة", notes: "", category: "", dueDate: "2999-12-31", status: "pending" },
    { id: "finished", title: "مهمة منتهية", notes: "", category: "", dueDate: "2000-01-01", status: "done" },
    { id: "undated", title: "مهمة بلا تاريخ", notes: "", category: "", dueDate: "", status: "pending" },
  ];
  const state = stateWith(tasks);
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 4);

    const overdue = items[0];
    assert.equal(overdue.classList.contains("is-overdue"), true);
    assert.equal(overdue.querySelector(".task-due-date").textContent, "2000-01-01");
    assert.equal(overdue.querySelector(".task-overdue").textContent, "متأخرة");
    assert.match(overdue.querySelector(".task-overdue").getAttribute("aria-label"), arabic);
    assert.equal(overdue.querySelector(".task-title").textContent, '<b>عاجل</b>');
    assert.equal(overdue.querySelector(".task-title").innerHTML, "&lt;b&gt;عاجل&lt;/b&gt;");

    for (const index of [1, 2, 3]) {
      assert.equal(items[index].classList.contains("is-overdue"), false);
      assert.equal(items[index].querySelector(".task-overdue"), null);
    }
    assert.equal(items[1].querySelector(".task-due-date").textContent, "2999-12-31");
    assert.equal(items[3].querySelector(".task-due-date"), null);
    assert.equal(document.querySelectorAll("#task-list .task-label").length, 7);
  } finally {
    dom.window.close();
  }
});

test("16.2 the Arabic date hint and overdue styling are present in the local page and stylesheet", () => {
  const document = new JSDOM(html).window.document;
  const input = document.getElementById("task-due-date");
  assert.equal(input.getAttribute("type"), "date");
  assert.equal(input.required, false);
  assert.equal(input.getAttribute("aria-describedby"), "task-due-date-hint");

  const hint = document.getElementById("task-due-date-hint");
  assert.ok(hint);
  assert.match(hint.textContent, arabic);
  assert.match(hint.textContent, /2026-12-01/);
  assert.equal(document.querySelector('label[for="task-due-date"]').textContent, "تاريخ الاستحقاق");

  const template = document.getElementById("task-overdue-template");
  assert.ok(template);
  assert.match(template.content.textContent, arabic);
  for (const selector of [".field-hint", ".task-item.is-overdue", ".task-item.is-overdue .task-due-date", ".task-overdue"]) {
    assert.ok(css.includes(selector), `stylesheet misses ${selector}`);
  }
  assert.doesNotMatch(css, /https?:\/\//i);
});
