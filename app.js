(function () {
  "use strict";

  const STORAGE_KEY = "mahami.tasks";
  const TASK_FIELDS = ["title", "notes", "category", "dueDate", "status"];
  const FIELD_LABELS = {
    notes: "ملاحظات",
    category: "الفئة",
    dueDate: "تاريخ الاستحقاق",
    status: "الحالة",
  };
  const FIELD_CLASSES = {
    notes: "task-notes",
    category: "task-category",
    dueDate: "task-due-date",
    status: "task-status",
  };
  const STATUS_LABELS = {
    pending: "قيد الانتظار",
    "in-progress": "قيد التنفيذ",
    in_progress: "قيد التنفيذ",
    done: "مكتملة",
  };

  const elements = Object.create(null);

  function cacheElements() {
    elements.taskForm = document.getElementById("task-form");
    elements.taskList = document.getElementById("task-list");
    elements.emptyState = document.getElementById("task-list-empty");
  }

  function loadTasks() {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (!stored) return [];
      const parsed = JSON.parse(stored);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }

  function fieldValue(task, field) {
    if (!task || typeof task !== "object") return "";
    const value = task[field];
    return value == null ? "" : String(value);
  }

  function statusLabel(value) {
    return STATUS_LABELS[value] || value;
  }

  function createField(field, value) {
    const row = document.createElement("div");
    row.className = "task-field";

    const label = document.createElement("dt");
    label.className = "task-label";
    label.textContent = FIELD_LABELS[field];

    const content = document.createElement("dd");
    content.className = FIELD_CLASSES[field];
    content.textContent = value;

    row.append(label, content);
    return row;
  }

  function renderTasks(tasks) {
    if (!elements.taskList) return;

    const collection = Array.isArray(tasks) ? tasks : [];
    const items = collection.map((task) => {
      const item = document.createElement("li");
      item.className = "task-item";

      const title = document.createElement("p");
      title.className = "task-title";
      title.textContent = fieldValue(task, "title");
      item.append(title);

      const fields = document.createElement("dl");
      fields.className = "task-fields";
      TASK_FIELDS.slice(1).forEach((field) => {
        const raw = fieldValue(task, field);
        const value = field === "status" ? statusLabel(raw) : raw;
        if (value) fields.append(createField(field, value));
      });
      if (fields.childElementCount > 0) item.append(fields);

      return item;
    });

    elements.taskList.replaceChildren(...items);
    if (elements.emptyState) {
      elements.emptyState.hidden = items.length > 0;
    }
  }

  function refresh() {
    renderTasks(loadTasks());
  }

  function init() {
    cacheElements();
    refresh();
    document.documentElement.dataset.appReady = "true";
  }

  function start() {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
      init();
    }
  }

  window.MahamiApp = {
    STORAGE_KEY,
    TASK_FIELDS,
    elements,
    start,
    loadTasks,
    renderTasks,
    refresh,
  };

  start();
})();
