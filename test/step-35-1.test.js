const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const TASKS_KEY = "mahami.tasks";
const CATEGORIES_KEY = "mahami.categories";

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

function makeTask(id, title, status) {
  return { id, title, notes: "", category: "", dueDate: "", status };
}

function visibleIds(document) {
  return Array.from(document.querySelectorAll("#task-list .task-item")).map((item) =>
    item.querySelector("button[data-task-id]").getAttribute("data-task-id")
  );
}

function dispatchClick(window, element) {
  element.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
}

test("35.1 deleting a filtered task focuses the adjacent remaining visible task", async () => {
  const state = makeState({
    [TASKS_KEY]: JSON.stringify([
      makeTask("hidden-0", "مخفي صفر", "done"),
      makeTask("hidden-1", "مخفي واحد", "done"),
      makeTask("visible-a", "ظاهر أ", "pending"),
      makeTask("visible-b", "ظاهر ب", "pending"),
      makeTask("visible-c", "ظاهر ج", "pending"),
    ]),
    [CATEGORIES_KEY]: "[]",
  });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);

    const statusFilter = document.getElementById("task-status-filter");
    statusFilter.value = "pending";
    statusFilter.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    assert.deepEqual(visibleIds(document), ["visible-a", "visible-b", "visible-c"]);

    const deleteA = document.querySelector('#task-list button.task-delete[data-task-id="visible-a"]');
    assert.ok(deleteA, "the filtered view must expose the delete action for visible-a");
    assert.equal(JSON.parse(state.store[TASKS_KEY])[2].id, "visible-a", "A is at storage index 2");

    deleteA.focus();
    assert.equal(document.activeElement, deleteA);
    dispatchClick(dom.window, deleteA);

    assert.deepEqual(visibleIds(document), ["visible-b", "visible-c"]);
    const editB = document.querySelector('#task-list button.task-edit[data-task-id="visible-b"]');
    const editC = document.querySelector('#task-list button.task-edit[data-task-id="visible-c"]');
    assert.ok(editB && editC, "the remaining visible tasks must expose edit actions");
    assert.equal(
      document.activeElement,
      editB,
      "focus must land on the adjacent remaining visible task B, not on C"
    );
  } finally {
    dom.window.close();
  }
});
