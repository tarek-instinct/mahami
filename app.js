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
  const STATUS_VALUES = ["pending", "in-progress", "done"];
  const COMPLETED_STATUS = "done";
  const COMPLETED_LABEL = STATUS_LABELS[COMPLETED_STATUS];
  const ERROR_MESSAGES = {
    title: "العنوان مطلوب.",
    status: "اختر حالة صحيحة للمهمة.",
    dueDate: "أدخل تاريخًا صحيحًا للاستحقاق.",
    save: "تعذّر حفظ المهمة. يرجى المحاولة مرة أخرى.",
    delete: "تعذّر حذف المهمة. يرجى المحاولة مرة أخرى.",
  };
  const DUE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
  const EDIT_TEXT = {
    addHeading: "إضافة مهمة",
    editHeading: "تعديل مهمة",
    addSubmit: "إضافة مهمة",
    saveSubmit: "حفظ التعديلات",
    editLabel: "تعديل هذه المهمة",
  };
  const DELETE_TEXT = {
    label: "حذف هذه المهمة",
  };

  const elements = Object.create(null);
  let lastIdTime = 0;
  let idSequence = 0;
  let editingIdentifier = null;
  let editingTarget = null;

  function cacheElements() {
    elements.taskForm = document.getElementById("task-form");
    elements.taskList = document.getElementById("task-list");
    elements.emptyState = document.getElementById("task-list-empty");
    elements.formError = document.getElementById("task-form-error");
    elements.titleInput = document.getElementById("task-title");
    elements.notesInput = document.getElementById("task-notes");
    elements.categoryInput = document.getElementById("task-category");
    elements.dueDateInput = document.getElementById("task-due-date");
    elements.statusInput = document.getElementById("task-status");
    elements.taskFormHeading = document.getElementById("task-form-heading");
    elements.taskSubmitButton = document.getElementById("task-submit");
    elements.editCancelButton = document.getElementById("task-edit-cancel");
    elements.taskCompleteTemplate = document.getElementById("task-complete-template");
    elements.taskEditTemplate = document.getElementById("task-edit-template");
    elements.taskDeleteTemplate = document.getElementById("task-delete-template");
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

  function isCompleted(task) {
    return fieldValue(task, "status") === COMPLETED_STATUS;
  }

  function inputValue(element) {
    if (!element) return "";
    return element.value == null ? "" : String(element.value);
  }

  function readForm() {
    return {
      title: inputValue(elements.titleInput),
      notes: inputValue(elements.notesInput),
      category: inputValue(elements.categoryInput),
      dueDate: inputValue(elements.dueDateInput),
      status: inputValue(elements.statusInput),
    };
  }

  function normalizeInput(input) {
    const source = input || Object.create(null);
    const normalized = Object.create(null);
    TASK_FIELDS.forEach((field) => {
      const value = source[field] == null ? "" : String(source[field]);
      normalized[field] = field === "status" ? value : value.trim();
    });
    return normalized;
  }

  function validateInput(input) {
    const normalized = normalizeInput(input);
    if (!normalized.title) return ERROR_MESSAGES.title;
    if (STATUS_VALUES.indexOf(normalized.status) === -1) return ERROR_MESSAGES.status;
    if (normalized.dueDate && !DUE_DATE_PATTERN.test(normalized.dueDate)) return ERROR_MESSAGES.dueDate;
    return null;
  }

  function showFormError(message) {
    if (!elements.formError) return;
    elements.formError.textContent = message || "";
    elements.formError.hidden = !message;
  }

  function formInputs() {
    return {
      title: elements.titleInput,
      notes: elements.notesInput,
      category: elements.categoryInput,
      dueDate: elements.dueDateInput,
      status: elements.statusInput,
    };
  }

  function setFormMode(editing) {
    if (elements.taskFormHeading) {
      elements.taskFormHeading.textContent = editing ? EDIT_TEXT.editHeading : EDIT_TEXT.addHeading;
    }
    if (elements.taskSubmitButton) {
      elements.taskSubmitButton.textContent = editing ? EDIT_TEXT.saveSubmit : EDIT_TEXT.addSubmit;
    }
    if (elements.editCancelButton) elements.editCancelButton.hidden = !editing;
  }

  function populateForm(task, identifier) {
    if (!task || typeof task !== "object") return { ok: false, reason: "not-found" };

    const id = fieldValue(task, "id");
    if (id) editingIdentifier = id;
    else if (identifier != null && identifier !== "") editingIdentifier = identifier;
    else return { ok: false, reason: "not-found" };

    editingTarget = snapshotTask(task);

    const inputs = formInputs();
    TASK_FIELDS.forEach((field) => {
      if (inputs[field]) inputs[field].value = fieldValue(task, field);
    });
    setFormMode(true);
    showFormError("");
    return { ok: true, task, identifier: editingIdentifier };
  }

  function startEdit(identifier) {
    const tasks = loadTasks();
    const index = findTaskIndex(tasks, identifier);
    if (index < 0) return { ok: false, reason: "not-found" };
    return populateForm(tasks[index], identifier);
  }

  function nextId(tasks) {
    const used = Object.create(null);
    (Array.isArray(tasks) ? tasks : []).forEach((task) => {
      const id = fieldValue(task, "id");
      if (id) used[id] = true;
    });
    let id;
    do {
      const now = Date.now();
      if (now === lastIdTime) idSequence += 1;
      else {
        lastIdTime = now;
        idSequence = 0;
      }
      id = "task-" + now + "-" + idSequence + "-" + Math.random().toString(36).slice(2, 10);
    } while (used[id]);
    return id;
  }

  function buildTask(input, tasks) {
    const normalized = normalizeInput(input);
    return {
      id: nextId(tasks),
      title: normalized.title,
      notes: normalized.notes,
      category: normalized.category,
      dueDate: normalized.dueDate,
      status: normalized.status,
    };
  }

  function buildTaskFromForm(tasks) {
    const input = normalizeInput(readForm());
    const error = validateInput(input);
    if (error) {
      showFormError(error);
      return { ok: false, reason: "validation", error };
    }
    showFormError("");
    return { ok: true, task: buildTask(input, Array.isArray(tasks) ? tasks : loadTasks()) };
  }

  function saveTasks(tasks) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      return true;
    } catch (error) {
      return false;
    }
  }

  function clearForm() {
    if (elements.taskForm && typeof elements.taskForm.reset === "function") {
      elements.taskForm.reset();
    }
  }

  function submitTask() {
    const tasks = loadTasks();
    const built = buildTaskFromForm(tasks);
    if (!built.ok) return built;

    if (!saveTasks(tasks.concat([built.task]))) {
      showFormError(ERROR_MESSAGES.save);
      return { ok: false, reason: "save", error: ERROR_MESSAGES.save };
    }

    clearForm();
    refresh();
    return { ok: true, task: built.task };
  }

  function handleSubmit(event) {
    if (event && typeof event.preventDefault === "function") event.preventDefault();
    if (editingIdentifier !== null) {
      updateTaskFromForm(editingIdentifier);
      return;
    }
    submitTask();
  }

  function resetEditMode() {
    editingIdentifier = null;
    editingTarget = null;
    setFormMode(false);
  }

  function cancelEdit() {
    resetEditMode();
    clearForm();
    showFormError("");
  }

  function updateTaskFromForm(identifier) {
    const target = identifier == null ? editingIdentifier : identifier;
    if (target == null || target === "") return { ok: false, reason: "not-found" };

    const tasks = loadTasks();
    let index = -1;
    if (editingTarget && (target == null || target === editingIdentifier)) {
      index = findSnapshotIndex(tasks, editingTarget);
    }
    if (index < 0) index = findTaskIndex(tasks, target);
    if (index < 0) return { ok: false, reason: "not-found" };

    const input = normalizeInput(readForm());
    const error = validateInput(input);
    if (error) {
      showFormError(error);
      return { ok: false, reason: "validation", error };
    }

    const updated = Object.assign({}, tasks[index]);
    TASK_FIELDS.forEach((field) => {
      updated[field] = input[field];
    });
    const next = tasks.slice();
    next[index] = updated;

    if (!saveTasks(next)) {
      showFormError(ERROR_MESSAGES.save);
      return { ok: false, reason: "save", error: ERROR_MESSAGES.save };
    }

    showFormError("");
    resetEditMode();
    clearForm();
    refresh();
    return { ok: true, task: updated };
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

  function buildCompleteButton(task, index) {
    let button = null;
    const template = elements.taskCompleteTemplate;
    if (template && template.content && typeof template.content.cloneNode === "function") {
      const fragment = template.content.cloneNode(true);
      button = fragment.firstElementChild;
    }
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "task-complete";
      button.dataset.action = "complete";
      button.textContent = "تحديد كمكتملة";
    }

    const id = fieldValue(task, "id");
    if (id) button.dataset.taskId = id;
    else button.dataset.taskIndex = String(index);

    if (isCompleted(task)) {
      button.disabled = true;
      button.setAttribute("aria-label", "المهمة مكتملة");
    } else {
      button.setAttribute("aria-label", "تحديد هذه المهمة كمكتملة");
    }
    return button;
  }

  function buildEditButton(task, index) {
    let button = null;
    const template = elements.taskEditTemplate;
    if (template && template.content && typeof template.content.cloneNode === "function") {
      const fragment = template.content.cloneNode(true);
      button = fragment.firstElementChild;
    }
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "task-edit";
      button.dataset.action = "edit";
      button.textContent = "تعديل";
    }

    const id = fieldValue(task, "id");
    if (id) button.dataset.taskId = id;
    else button.dataset.taskIndex = String(index);

    button.setAttribute("aria-label", EDIT_TEXT.editLabel);
    return button;
  }

  function buildDeleteButton(task, index) {
    let button = null;
    const template = elements.taskDeleteTemplate;
    if (template && template.content && typeof template.content.cloneNode === "function") {
      const fragment = template.content.cloneNode(true);
      button = fragment.firstElementChild;
    }
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "task-delete";
      button.dataset.action = "delete";
      button.textContent = "حذف";
    }

    const id = fieldValue(task, "id");
    if (id) button.dataset.taskId = id;
    else button.dataset.taskIndex = String(index);

    button.setAttribute("aria-label", DELETE_TEXT.label);
    return button;
  }

  function renderTasks(tasks) {
    if (!elements.taskList) return;

    const collection = Array.isArray(tasks) ? tasks : [];
    const items = collection.map((task, index) => {
      const item = document.createElement("li");
      item.className = "task-item";
      if (isCompleted(task)) item.classList.add("is-complete");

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

      const completeButton = buildCompleteButton(task, index);
      if (completeButton) item.append(completeButton);

      const editButton = buildEditButton(task, index);
      if (editButton) item.append(editButton);

      const deleteButton = buildDeleteButton(task, index);
      if (deleteButton) item.append(deleteButton);

      return item;
    });

    elements.taskList.replaceChildren(...items);
    if (elements.emptyState) {
      elements.emptyState.hidden = items.length > 0;
    }
  }

  function findTaskIndex(tasks, identifier) {
    if (typeof identifier === "number") {
      return identifier >= 0 && identifier < tasks.length ? identifier : -1;
    }
    if (typeof identifier === "string" && identifier) {
      for (let index = 0; index < tasks.length; index += 1) {
        if (fieldValue(tasks[index], "id") === identifier) return index;
      }
    }
    return -1;
  }

  function snapshotTask(task) {
    const snapshot = Object.create(null);
    Object.keys(task).forEach((key) => {
      snapshot[key] = fieldValue(task, key);
    });
    return snapshot;
  }

  function matchesSnapshot(task, snapshot) {
    if (!task || typeof task !== "object" || !snapshot) return false;
    const keys = Object.keys(snapshot);
    if (Object.keys(task).length !== keys.length) return false;
    return keys.every((key) =>
      Object.prototype.hasOwnProperty.call(task, key) && fieldValue(task, key) === snapshot[key]
    );
  }

  function findSnapshotIndex(tasks, snapshot) {
    for (let index = 0; index < tasks.length; index += 1) {
      if (matchesSnapshot(tasks[index], snapshot)) return index;
    }
    return -1;
  }

  function isEditedTask(task) {
    if (editingIdentifier === null) return false;
    const id = fieldValue(task, "id");
    if (id && id === editingIdentifier) return true;
    return matchesSnapshot(task, editingTarget);
  }

  function completeTask(identifier) {
    const tasks = loadTasks();
    const index = findTaskIndex(tasks, identifier);
    if (index < 0) return { ok: false, reason: "not-found" };

    const task = tasks[index];
    if (!task || typeof task !== "object" || isCompleted(task)) {
      return { ok: false, reason: "already-complete", task };
    }

    const updated = Object.assign({}, task, { status: COMPLETED_STATUS });
    const next = tasks.slice();
    next[index] = updated;
    if (!saveTasks(next)) return { ok: false, reason: "save" };

    refresh();
    return { ok: true, task: updated };
  }

  function deleteTask(identifier) {
    if (identifier == null || identifier === "") return { ok: false, reason: "not-found" };

    const tasks = loadTasks();
    const index = findTaskIndex(tasks, identifier);
    if (index < 0) return { ok: false, reason: "not-found" };

    const removed = tasks[index];
    const next = tasks.slice();
    next.splice(index, 1);
    if (!saveTasks(next)) {
      showFormError(ERROR_MESSAGES.delete);
      return { ok: false, reason: "save", task: removed, error: ERROR_MESSAGES.delete };
    }

    if (isEditedTask(removed)) {
      resetEditMode();
    } else if (typeof editingIdentifier === "number" && index < editingIdentifier) {
      editingIdentifier -= 1;
    }

    showFormError("");
    refresh();
    return { ok: true, task: removed, tasks: next };
  }

  function handleTaskListClick(event) {
    const target = event && event.target;
    if (!target || typeof target.closest !== "function" || !elements.taskList) return null;

    const button = target.closest("button[data-action]");
    if (!button || !elements.taskList.contains(button)) return null;

    const id = button.getAttribute("data-task-id");
    const rawIndex = button.getAttribute("data-task-index");
    const identifier = id || (rawIndex === null ? null : Number(rawIndex));

    if (button.getAttribute("data-action") === "edit") return startEdit(identifier);
    if (button.getAttribute("data-action") === "delete") return deleteTask(identifier);
    if (button.disabled) return { ok: false, reason: "already-complete" };
    return completeTask(identifier);
  }

  function refresh() {
    renderTasks(loadTasks());
  }

  function init() {
    cacheElements();
    if (elements.taskForm) {
      elements.taskForm.addEventListener("submit", handleSubmit);
    }
    if (elements.taskList) {
      elements.taskList.addEventListener("click", handleTaskListClick);
    }
    if (elements.editCancelButton) {
      elements.editCancelButton.addEventListener("click", cancelEdit);
    }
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
    STATUS_VALUES,
    COMPLETED_STATUS,
    COMPLETED_LABEL,
    isCompleted,
    elements,
    start,
    loadTasks,
    renderTasks,
    refresh,
    readForm,
    normalizeInput,
    validateInput,
    buildTask,
    buildTaskFromForm,
    saveTasks,
    clearForm,
    submitTask,
    handleSubmit,
    completeTask,
    deleteTask,
    handleTaskListClick,
    formInputs,
    setFormMode,
    populateForm,
    startEdit,
    buildEditButton,
    buildDeleteButton,
    updateTaskFromForm,
    cancelEdit,
    isEditing() {
      return editingIdentifier !== null;
    },
  };

  start();
})();
