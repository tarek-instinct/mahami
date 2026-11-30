const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM, VirtualConsole } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const STORAGE_KEY = "mahami.tasks";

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

function typeQuery(dom, value) {
  const input = dom.window.document.getElementById("task-search");
  input.value = value;
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
}

function seededTasks() {
  return [
    {
      id: "task-one",
      title: "مراجعة التقرير السنوي",
      notes: "ملاحظة <b>عاجل</b>",
      category: "العمل",
      dueDate: "2026-11-30",
      status: "pending",
    },
    {
      id: "task-two",
      title: "Shopping list",
      notes: "Report draft",
      category: "المنزل",
      dueDate: "2026-12-02",
      status: "in-progress",
    },
    {
      id: "task-three",
      title: "اتصال بالعميل",
      notes: "متابعة الطلب",
      category: "العميل",
      dueDate: "2026-12-05",
      status: "done",
    },
  ];
}

function visibleIds(document) {
  return Array.from(document.querySelectorAll("#task-list .task-item button.task-edit")).map(
    (button) => button.getAttribute("data-task-id")
  );
}

test("27.2 the search field is accessible Arabic and styled in the RTL layout", async () => {
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(seededTasks()) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.equal(document.documentElement.lang, "ar");
    assert.equal(document.documentElement.dir, "rtl");
    assert.match(css, /html\s*\{\s*direction:\s*rtl;/);
    assert.match(css, /\.task-search\s*\{/);
    assert.match(css, /input\[type="search"\]/);

    const input = document.getElementById("task-search");
    assert.ok(input, "search input missing");
    assert.equal(input.tagName, "INPUT");
    assert.equal(input.type, "search");
    assert.equal(input.getAttribute("name"), "search");
    const label = document.querySelector('label[for="task-search"]');
    assert.ok(label, "search label missing");
    assert.equal(label.textContent, "بحث في المهام");
    assert.match(label.textContent, /[\u0600-\u06FF]/);
    const hint = document.getElementById(input.getAttribute("aria-describedby"));
    assert.ok(hint, "search hint missing");
    assert.match(hint.textContent, /[\u0600-\u06FF]/);
    assert.equal(app.elements.searchInput, input);

    const noResults = document.getElementById("task-search-empty");
    assert.ok(noResults, "no-results message missing");
    assert.equal(noResults.getAttribute("role"), "status");
    assert.equal(noResults.hidden, true);
    assert.match(noResults.textContent, /[\u0600-\u06FF]/);
    assert.notEqual(noResults.textContent, document.getElementById("task-list-empty").textContent);
  } finally {
    dom.window.close();
  }
});

test("27.2 typing, editing and clearing the query updates visible results immediately", async () => {
  const tasks = seededTasks();
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document, MahamiApp: app } = dom.window;
  const before = JSON.stringify(tasks);
  const storedBefore = state.store[STORAGE_KEY];
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(visibleIds(document), ["task-one", "task-two", "task-three"]);

    typeQuery(dom, "  تقرير  ");
    assert.deepEqual(visibleIds(document), ["task-one"]);
    typeQuery(dom, "Report");
    assert.deepEqual(visibleIds(document), ["task-two"]);
    typeQuery(dom, "  SHOPPING\n");
    assert.deepEqual(visibleIds(document), ["task-two"]);
    typeQuery(dom, "الطلب");
    assert.deepEqual(visibleIds(document), ["task-three"]);
    typeQuery(dom, "   ");
    assert.deepEqual(visibleIds(document), ["task-one", "task-two", "task-three"]);
    typeQuery(dom, "");
    assert.deepEqual(visibleIds(document), ["task-one", "task-two", "task-three"]);

    document.getElementById("task-search").value = "عاجل";
    assert.equal(app.handleSearchInput(), "عاجل");
    assert.deepEqual(visibleIds(document), ["task-one"]);

    assert.equal(JSON.stringify(tasks), before);
    assert.equal(state.store[STORAGE_KEY], storedBefore);
    assert.deepEqual(state.writes, []);
  } finally {
    dom.window.close();
  }
});

test("27.2 no matches show a distinct Arabic message; an empty collection shows the general state", async () => {
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(seededTasks()) });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const general = document.getElementById("task-list-empty");
    const noResults = document.getElementById("task-search-empty");

    typeQuery(dom, "غير موجود");
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 0);
    assert.equal(general.hidden, true);
    assert.equal(noResults.hidden, false);
    assert.equal(noResults.textContent, "لا توجد مهام مطابقة لبحثك.");
    assert.notEqual(noResults.textContent, general.textContent);

    typeQuery(dom, "");
    assert.equal(document.querySelectorAll("#task-list .task-item").length, 3);
    assert.equal(general.hidden, true);
    assert.equal(noResults.hidden, true);
    assert.deepEqual(state.writes, []);
  } finally {
    dom.window.close();
  }

  const emptyState = makeState({ [STORAGE_KEY]: "[]" });
  const second = await loadApp(emptyState);
  try {
    assert.deepEqual(second.errors, [], `script errors: ${second.errors.join("; ")}`);
    const document2 = second.dom.window.document;
    assert.equal(document2.getElementById("task-list-empty").hidden, false);
    typeQuery(second.dom, "تقرير");
    assert.equal(document2.querySelectorAll("#task-list .task-item").length, 0);
    assert.equal(document2.getElementById("task-list-empty").hidden, false);
    assert.equal(document2.getElementById("task-search-empty").hidden, true);
    assert.deepEqual(emptyState.writes, []);
  } finally {
    second.dom.window.close();
  }
});

test("27.2 search-only rendering keeps literal text and never saves tasks", async () => {
  const tasks = seededTasks();
  const state = makeState({ [STORAGE_KEY]: JSON.stringify(tasks) });
  const { dom, errors } = await loadApp(state);
  const { document } = dom.window;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    typeQuery(dom, " عاجل ");
    const item = document.querySelector("#task-list .task-item");
    assert.ok(item);
    assert.equal(item.querySelector(".task-title").textContent, tasks[0].title);
    assert.equal(item.querySelector(".task-notes").textContent, tasks[0].notes);
    assert.equal(item.querySelector("b"), null);
    assert.match(item.textContent, /<b>عاجل<\/b>/);
    assert.equal(state.store[STORAGE_KEY], JSON.stringify(tasks));
    assert.deepEqual(state.writes, []);
  } finally {
    dom.window.close();
  }
});
