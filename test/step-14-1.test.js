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

function seededTasks() {
  return [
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
      notes: "ملاحظة ثانية",
      category: "المنزل",
      dueDate: "2026-12-02",
      status: "in-progress",
    },
    {
      id: "task-three",
      title: "اتصال بالعميل",
      notes: "",
      category: "",
      dueDate: "",
      status: "done",
    },
  ];
}

test("14.1 the delete template holds an Arabic, keyboard-accessible button", () => {
  const document = new JSDOM(html).window.document;
  const template = document.getElementById("task-delete-template");
  assert.ok(template, "the delete control template must exist in the markup");
  const button = template.content.querySelector("button");
  assert.ok(button, "the delete template must contain a button");
  assert.equal(button.type, "button");
  assert.equal(button.className, "task-delete");
  assert.equal(button.getAttribute("data-action"), "delete");
  assert.match(button.textContent, arabic);
  assert.doesNotMatch(button.textContent, /[A-Za-z]/);
  assert.ok(css.includes(".task-delete"), "stylesheet misses the delete control");
  assert.ok(css.includes(":focus-visible"), "the delete button needs a visible focus style");
});

test("14.1 every rendered task has one delete control tied to its own identifier", async () => {
  const tasks = seededTasks();
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 3);
    items.forEach((item, index) => {
      const buttons = item.querySelectorAll("button.task-delete");
      assert.equal(buttons.length, 1, "each item must offer exactly one delete action");
      const button = buttons[0];
      assert.equal(button.type, "button", "a button is operable by keyboard");
      assert.equal(button.getAttribute("data-action"), "delete");
      assert.equal(button.getAttribute("data-task-id"), tasks[index].id);
      assert.equal(button.getAttribute("data-task-index"), null);
      assert.match(button.textContent, arabic);
      assert.match(button.getAttribute("aria-label"), arabic);
      assert.equal(button.getAttribute("aria-label") === null, false);
    });

    assert.notEqual(
      items[0].querySelector("button.task-delete"),
      items[1].querySelector("button.task-delete"),
      "each item must have its own control",
    );
    assert.deepEqual(state.writes, [], "rendering the controls must not write to storage");
  } finally {
    dom.window.close();
  }
});

test("14.1 a task without an id is targeted by its index and user text stays literal", async () => {
  const tasks = [
    { title: '<b>عاجل</b>', status: "pending" },
    seededTasks()[0],
  ];
  const state = makeState({ "mahami.tasks": JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    const buttons = document.querySelectorAll("#task-list button.task-delete");
    assert.equal(buttons.length, 2);
    assert.equal(buttons[0].getAttribute("data-task-id"), null);
    assert.equal(buttons[0].getAttribute("data-task-index"), "0");
    assert.equal(buttons[1].getAttribute("data-task-id"), "task-one");

    const built = app.buildDeleteButton({ title: "مهمة", status: "done" }, 4);
    assert.equal(built.getAttribute("data-task-index"), "4");
    assert.match(built.getAttribute("aria-label"), arabic);

    assert.equal(document.querySelector(".task-title").textContent, '<b>عاجل</b>');
    assert.equal(document.querySelector(".task-title b"), null);
    assert.deepEqual(state.writes, []);
  } finally {
    dom.window.close();
  }
});
