const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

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
  ];
}

function stateWith(tasks) {
  return makeState({ "mahami.tasks": JSON.stringify(tasks) });
}

test("12.2 the completion control is Arabic and every task item has one", async () => {
  const state = makeState();
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    const template = document.getElementById("task-complete-template");
    assert.ok(template, "the completion control template must exist in the markup");
    assert.match(template.content.textContent, /[\u0600-\u06FF]/);
    assert.doesNotMatch(template.content.textContent, /[A-Za-z]/);
    assert.ok(css.includes(".task-complete"), "stylesheet misses the completion control");
    assert.ok(css.includes(".task-item.is-complete"), "stylesheet misses the completed state");

    app.renderTasks([
      { id: "a", title: "أولى", status: "pending" },
      { id: "b", title: "ثانية", status: "in-progress" },
      { id: "c", title: "ثالثة", status: "done" },
    ]);
    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 3);

    items.forEach((item) => {
      const button = item.querySelector("button.task-complete");
      assert.ok(button, "each item must offer a completion action");
      assert.equal(button.type, "button");
      assert.equal(button.getAttribute("data-action"), "complete");
      assert.equal(button.textContent, "تحديد كمكتملة");
      assert.match(button.textContent, /[\u0600-\u06FF]/);
      assert.equal(button.getAttribute("aria-label") === null, false);
      assert.doesNotMatch(item.textContent, /pending|in-progress|done/i);
    });

    assert.equal(items[0].querySelector(".task-status").textContent, "قيد الانتظار");
    assert.equal(items[1].querySelector(".task-status").textContent, "قيد التنفيذ");
    assert.equal(items[2].querySelector(".task-status").textContent, "مكتملة");
    assert.equal(items[0].classList.contains("is-complete"), false);
    assert.equal(items[1].classList.contains("is-complete"), false);
    assert.equal(items[2].classList.contains("is-complete"), true);
    assert.equal(items[0].querySelector("button.task-complete").disabled, false);
    assert.equal(items[1].querySelector("button.task-complete").disabled, false);
    assert.equal(items[2].querySelector("button.task-complete").disabled, true);
    assert.equal(items[2].querySelector("button.task-complete").getAttribute("aria-label"), "المهمة مكتملة");

    const style = (element) => dom.window.getComputedStyle(element);
    assert.notEqual(style(items[2]).backgroundColor, style(items[0]).backgroundColor);
    assert.equal(style(items[2].querySelector(".task-title")).textDecorationLine, "line-through");
  } finally {
    dom.window.close();
  }
});

test("12.2 clicking completion changes only the selected task and its visual state", async () => {
  const tasks = seededTasks();
  const state = stateWith(tasks);
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    const items = document.querySelectorAll("#task-list .task-item");
    assert.equal(items.length, 2);
    assert.equal(items[1].querySelector("button.task-complete").getAttribute("data-task-id"), "task-two");
    items[1].querySelector("button.task-complete").click();

    assert.equal(state.writes.length, 1);
    assert.equal(state.writes[0][0], app.STORAGE_KEY);
    const stored = JSON.parse(state.writes[0][1]);
    assert.equal(stored.length, 2);
    assert.deepEqual(stored[0], tasks[0]);
    assert.deepEqual(Object.keys(stored[1]).sort(), Object.keys(tasks[1]).sort());
    assert.equal(stored[1].status, "done");
    for (const field of ["id", "title", "notes", "category", "dueDate"]) {
      assert.equal(stored[1][field], tasks[1][field], `${field} must not change`);
    }

    const after = document.querySelectorAll("#task-list .task-item");
    assert.equal(after.length, 2);
    assert.equal(after[0].classList.contains("is-complete"), false);
    assert.equal(after[0].querySelector(".task-status").textContent, "قيد الانتظار");
    assert.equal(after[0].querySelector("button.task-complete").disabled, false);
    assert.equal(after[1].classList.contains("is-complete"), true);
    assert.equal(after[1].querySelector(".task-status").textContent, "مكتملة");
    assert.equal(after[1].querySelector("button.task-complete").disabled, true);
    assert.doesNotMatch(after[1].textContent, /in-progress/);
  } finally {
    dom.window.close();
  }
});

test("12.2 completion uses the agreed status vocabulary and ignores invalid targets", async () => {
  const tasks = seededTasks();
  const state = stateWith(tasks);
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(Array.from(app.STATUS_VALUES), ["pending", "in-progress", "done"]);
    assert.equal(app.COMPLETED_STATUS, "done");
    assert.equal(app.COMPLETED_LABEL, "مكتملة");
    assert.equal(app.isCompleted({ status: "done" }), true);
    assert.equal(app.isCompleted({ status: "in-progress" }), false);

    const missing = app.completeTask("task-missing");
    assert.equal(missing.ok, false);
    assert.equal(missing.reason, "not-found");
    assert.deepEqual(state.writes, []);

    const result = app.completeTask("task-one");
    assert.equal(result.ok, true);
    assert.equal(result.task.status, "done");
    assert.equal(state.writes.length, 1);

    const again = app.completeTask("task-one");
    assert.equal(again.ok, false);
    assert.equal(again.reason, "already-complete");
    assert.equal(state.writes.length, 1, "a completed task must not be saved twice");

    const buttons = document.querySelectorAll("#task-list button.task-complete");
    buttons[0].click();
    assert.equal(state.writes.length, 1, "the disabled control must not fire another completion");
    assert.equal(buttons[1].disabled, false);
    assert.equal(document.querySelectorAll("#task-list .task-item.is-complete").length, 1);
  } finally {
    dom.window.close();
  }
});

test("12.2 completion renders user text literally without adding new fields", async () => {
  const tasks = [
    { id: "task-x", title: '<b>عاجل</b>', notes: "ملاحظة & مهمة", category: "", dueDate: "", status: "pending" },
  ];
  const state = stateWith(tasks);
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    document.querySelector("#task-list button.task-complete").click();

    const stored = JSON.parse(state.writes[0][1]);
    assert.deepEqual(Array.from(Object.keys(stored[0])).sort(), Array.from(Object.keys(tasks[0])).sort());
    assert.equal(stored[0].title, '<b>عاجل</b>');
    assert.equal(stored[0].status, "done");

    const item = document.querySelector("#task-list .task-item");
    assert.equal(item.querySelector(".task-title").textContent, '<b>عاجل</b>');
    assert.equal(item.querySelector("b"), null);
    assert.equal(item.querySelector(".task-notes").textContent, "ملاحظة & مهمة");
    assert.equal(item.querySelector(".task-status").textContent, "مكتملة");
  } finally {
    dom.window.close();
  }
});
