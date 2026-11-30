const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("/home/sandbox/rebuild/node_modules/jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const document = new JSDOM(html).window.document;

const arabic = /[\u0600-\u06FF]/;

const fields = [
  { name: "title", id: "task-title", tag: "INPUT", type: "text", label: "العنوان", required: true },
  { name: "notes", id: "task-notes", tag: "TEXTAREA", type: null, label: "ملاحظات", required: false },
  { name: "category", id: "task-category", tag: "INPUT", type: "text", label: "الفئة", required: false },
  { name: "dueDate", id: "task-due-date", tag: "INPUT", type: "date", label: "تاريخ الاستحقاق", required: false },
  { name: "status", id: "task-status", tag: "SELECT", type: null, label: "الحالة", required: false },
];

test("9.1 the new-task form has all five labelled, keyboard-accessible fields", () => {
  const form = document.getElementById("task-form");
  assert.ok(form, "missing task form");

  for (const field of fields) {
    const control = form.elements.namedItem(field.name);
    assert.ok(control, `missing control for ${field.name}`);
    assert.equal(control.tagName, field.tag);
    if (field.type) assert.equal(control.getAttribute("type"), field.type);
    assert.equal(control.id, field.id);
    assert.equal(control.disabled, false, `${field.name} must be enabled`);
    assert.notEqual(control.getAttribute("tabindex"), "-1", `${field.name} must be focusable`);

    const label = document.querySelector(`label[for="${field.id}"]`);
    assert.ok(label, `missing label for ${field.name}`);
    assert.equal(label.textContent, field.label);
    assert.match(label.textContent, arabic);
    assert.equal(control.required, field.required, `wrong requiredness for ${field.name}`);
  }

  const button = form.querySelector('button[type="submit"]');
  assert.ok(button, "missing submit button");
  assert.match(button.textContent, arabic);
  assert.equal(button.disabled, false);
});

test("9.1 status options use only the approved codes with Arabic labels", () => {
  const select = document.getElementById("task-status");
  const options = Array.from(select.options);
  assert.deepEqual(options.map((option) => option.value), ["pending", "in-progress", "done"]);
  assert.deepEqual(
    options.map((option) => option.textContent),
    ["قيد الانتظار", "قيد التنفيذ", "مكتملة"]
  );
  for (const option of options) assert.match(option.textContent, arabic);
  assert.equal(select.value, "pending", "the default status must be an approved code");
});

test("9.1 the form has an accessible Arabic error region styled for visibility", () => {
  const error = document.getElementById("task-form-error");
  assert.ok(error, "missing form error region");
  assert.equal(error.getAttribute("role"), "alert");
  assert.equal(error.hidden, true, "error region must start hidden");
  assert.match(css, /\.form-error\s*\{/);
  assert.match(css, /:focus-visible/);
});
