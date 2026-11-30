(function () {
  "use strict";

  const STORAGE_KEY = "mahami.tasks";
  const TASK_FIELDS = ["title", "notes", "category", "dueDate", "status"];

  const elements = Object.create(null);

  function cacheElements() {
    elements.taskForm = document.getElementById("task-form");
    elements.taskList = document.getElementById("task-list");
    elements.emptyState = document.getElementById("task-list-empty");
  }

  function renderTasks(tasks) {
    if (!elements.taskList) return;

    const items = (Array.isArray(tasks) ? tasks : []).map((task) => {
      const item = document.createElement("li");
      item.className = "task-item";

      const title = document.createElement("p");
      title.className = "task-title";
      title.textContent = task && task.title != null ? String(task.title) : "";
      item.append(title);
      return item;
    });

    elements.taskList.replaceChildren(...items);
    if (elements.emptyState) {
      elements.emptyState.hidden = items.length > 0;
    }
  }

  function init() {
    cacheElements();
    renderTasks([]);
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
    renderTasks,
  };

  start();
})();
