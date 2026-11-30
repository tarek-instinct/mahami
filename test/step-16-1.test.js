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

test("16.1 dueDate is optional and accepts only real zero-padded calendar dates", async () => {
  const { dom, errors } = await loadApp();
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual(Array.from(app.TASK_FIELDS), ["title", "notes", "category", "dueDate", "status"]);

    const invalid = "أدخل تاريخًا صحيحًا للاستحقاق.";
    const valid = ["2026-01-01", "2026-02-28", "2024-02-29", "2000-02-29", "2999-12-31"];
    const rejected = [
      "2026-02-30",
      "2025-02-29",
      "2026-13-01",
      "2026-00-10",
      "2026-01-00",
      "0000-01-01",
      "31/12/2026",
      "2026-1-01",
      "2026-01-01T00:00:00Z",
    ];
    assert.equal(app.isValidDateOnly(""), false);
    assert.equal(app.validateInput({ title: "مهمة", status: "pending", dueDate: "" }), null);
    for (const value of valid) {
      assert.equal(app.isValidDateOnly(value), true, `${value} should be a valid date-only value`);
      assert.equal(app.validateInput({ title: "مهمة", status: "pending", dueDate: value }), null);
    }
    for (const value of rejected) {
      assert.equal(app.isValidDateOnly(value), false, `${value} must be rejected`);
      assert.equal(app.validateInput({ title: "مهمة", status: "pending", dueDate: value }), invalid);
    }
  } finally {
    dom.window.close();
  }
});

test("16.1 parsing keeps the exact date-only text and its calendar parts", async () => {
  const { dom, errors } = await loadApp();
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    assert.deepEqual({ ...app.parseDateOnly("2026-02-28") }, {
      year: 2026,
      month: 2,
      day: 28,
      text: "2026-02-28",
    });
    assert.equal(app.parseDateOnly("  2024-02-29  ").text, "2024-02-29");
    assert.equal(app.parseDateOnly("2026-02-30"), null);
    assert.equal(app.dateOnlyString(2026, 2, 3), "2026-02-03");
    assert.equal(app.normalizeInput({ dueDate: " 2026-12-01 " }).dueDate, "2026-12-01");
  } finally {
    dom.window.close();
  }
});

test("16.1 todayDateOnly reads local calendar parts and ignores UTC values", async () => {
  const { dom, errors } = await loadApp();
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const clock = {
      getFullYear() {
        return 2026;
      },
      getMonth() {
        return 10;
      },
      getDate() {
        return 30;
      },
      getUTCDate() {
        return 29;
      },
      getUTCMonth() {
        return 9;
      },
      toISOString() {
        return "2026-10-29T23:30:00.000Z";
      },
    };
    assert.equal(app.todayDateOnly(clock), "2026-11-30");
    assert.equal(app.isValidDateOnly(app.todayDateOnly()), true);
  } finally {
    dom.window.close();
  }
});

test("16.1 isOverdue compares date-only strings against the local day", async () => {
  const { dom, errors } = await loadApp();
  const app = dom.window.MahamiApp;
  try {
    assert.deepEqual(errors, [], `script errors: ${errors.join("; ")}`);
    const today = "2026-11-30";
    const task = (dueDate, status) => ({ dueDate, status });

    assert.equal(app.isOverdue(task("2000-01-01", "pending"), today), true);
    assert.equal(app.isOverdue(task("2026-11-29", "in-progress"), today), true);
    assert.equal(app.isOverdue(task("2026-11-30", "pending"), today), false);
    assert.equal(app.isOverdue(task("2026-12-01", "pending"), today), false);
    assert.equal(app.isOverdue(task("", "pending"), today), false);
    assert.equal(app.isOverdue(task("2026-02-30", "pending"), today), false);
    assert.equal(app.isOverdue(task("2000-01-01", "done"), today), false);
    assert.equal(app.isOverdue(task("2000-01-01", "pending"), "2026-02-30"), false);
  } finally {
    dom.window.close();
  }
});
