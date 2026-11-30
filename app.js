(function () {
  "use strict";

  const STORAGE_KEY = "mahami.tasks";
  const CATEGORY_STORAGE_KEY = "mahami.categories";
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
  const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
  const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const OVERDUE_TEXT = {
    label: "متأخرة",
    aria: "هذه المهمة متأخرة",
  };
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
  const CATEGORY_ERROR_MESSAGES = {
    invalid: "اسم الفئة مطلوب.",
    duplicate: "الفئة موجودة بالفعل.",
    notFound: "الفئة غير موجودة.",
    save: "تعذّر حفظ الفئات. يرجى المحاولة مرة أخرى.",
  };
  const CATEGORY_TEXT = {
    deleteLabel: "حذف الفئة",
    renameLabel: "تغيير اسم الفئة",
    choose: "اختر فئة",
  };
  const FILTER_TEXT = {
    groupLabel: "عوامل تصفية المهام",
    categoryLabel: "تصفية حسب الفئة",
    statusLabel: "تصفية حسب الحالة",
    allCategories: "كل الفئات",
    allStatuses: "كل الحالات",
    clear: "مسح عوامل التصفية",
  };
  const EMPTY_RESULTS_TEXT = {
    search: "لا توجد مهام مطابقة لبحثك.",
    filters: "لا توجد مهام مطابقة لعوامل التصفية.",
  };
  const ANNOUNCEMENTS = {
    added: "تمت إضافة المهمة.",
    saved: "تم حفظ التعديلات.",
    deleted: "تم حذف المهمة.",
    completed: "تم تحديد المهمة كمكتملة.",
    cancelled: "تم إلغاء التعديل.",
    categoryAdded: "تمت إضافة الفئة.",
    categoryRenamed: "تم تغيير اسم الفئة.",
    categoryDeleted: "تم حذف الفئة.",
    filtersCleared: "تم مسح عوامل التصفية.",
  };
  const ANNOUNCEMENT_CLEAR_MS = 5000;
  const STORAGE_STATUS = {
    ok: "ok",
    error: "error",
  };
  const STORAGE_ERROR_TEXT = {
    tasks: "تعذّر قراءة المهام المخزّنة. بياناتك لم تتغير. أصلح التخزين ثم أعد المحاولة.",
    categories: "تعذّر قراءة الفئات المخزّنة. بياناتك لم تتغير. أصلح التخزين ثم أعد المحاولة.",
    both: "تعذّر قراءة المهام والفئات المخزّنة. بياناتك لم تتغير. أصلح التخزين ثم أعد المحاولة.",
    blocked: "تعذّر قراءة البيانات المخزّنة. لم يتم حفظ أي تغيير. أصلح التخزين ثم أعد المحاولة.",
    retry: "إعادة المحاولة",
  };

  const storageState = {
    [STORAGE_KEY]: { status: STORAGE_STATUS.ok, reason: null },
    [CATEGORY_STORAGE_KEY]: { status: STORAGE_STATUS.ok, reason: null },
  };
  const elements = Object.create(null);
  let lastIdTime = 0;
  let idSequence = 0;
  let editingIdentifier = null;
  let editingTarget = null;
  let editingOrigin = null;
  let lastAnnouncementKey = "";
  let announcementSequence = 0;
  let announcementTimer = null;

  function cacheElements() {
    elements.taskForm = document.getElementById("task-form");
    elements.taskList = document.getElementById("task-list");
    elements.emptyState = document.getElementById("task-list-empty");
    elements.searchInput = document.getElementById("task-search");
    elements.searchEmptyState = document.getElementById("task-search-empty");
    elements.categoryFilter = document.getElementById("task-category-filter");
    elements.statusFilter = document.getElementById("task-status-filter");
    elements.clearFiltersButton = document.getElementById("task-filters-clear");
    elements.formError = document.getElementById("task-form-error");
    elements.titleInput = document.getElementById("task-title");
    elements.notesInput = document.getElementById("task-notes");
    elements.categoryInput = document.getElementById("task-category");
    elements.dueDateInput = document.getElementById("task-due-date");
    elements.statusInput = document.getElementById("task-status");
    elements.taskFormHeading = document.getElementById("task-form-heading");
    elements.taskListHeading = document.getElementById("task-list-heading");
    elements.appStatus = document.getElementById("app-status");
    elements.taskSubmitButton = document.getElementById("task-submit");
    elements.editCancelButton = document.getElementById("task-edit-cancel");
    elements.taskCompleteTemplate = document.getElementById("task-complete-template");
    elements.taskEditTemplate = document.getElementById("task-edit-template");
    elements.taskDeleteTemplate = document.getElementById("task-delete-template");
    elements.taskOverdueTemplate = document.getElementById("task-overdue-template");
    elements.categoryDatalist = document.getElementById("task-categories");
    elements.categoryAddForm = document.getElementById("category-add-form");
    elements.categoryNameInput = document.getElementById("category-name");
    elements.categoryRenameForm = document.getElementById("category-rename-form");
    elements.categoryRenameFrom = document.getElementById("category-rename-from");
    elements.categoryRenameTo = document.getElementById("category-rename-to");
    elements.categoryError = document.getElementById("category-error");
    elements.categoryList = document.getElementById("category-list");
    elements.categoryEmptyState = document.getElementById("category-list-empty");
    elements.storageError = document.getElementById("storage-error");
    elements.storageErrorMessage = document.getElementById("storage-error-message");
    elements.storageRetryButton = document.getElementById("storage-retry");
  }

  function recordStorageResult(key, result) {
    storageState[key] = result.ok
      ? { status: STORAGE_STATUS.ok, reason: null }
      : { status: STORAGE_STATUS.error, reason: result.reason };
  }

  function getStorageStatus(key) {
    const entry = storageState[key];
    return entry ? entry.status : STORAGE_STATUS.ok;
  }

  function readRawValue(key) {
    try {
      return { ok: true, raw: window.localStorage.getItem(key) };
    } catch (error) {
      return { ok: false, raw: null, reason: "read" };
    }
  }

  function parseStoredCollection(raw) {
    if (raw === null || raw === "") return { ok: true, value: [], reason: null };
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      return { ok: false, value: [], reason: "parse" };
    }
    if (!Array.isArray(parsed)) return { ok: false, value: [], reason: "shape" };
    return { ok: true, value: parsed, reason: null };
  }

  function readTaskStore() {
    const read = readRawValue(STORAGE_KEY);
    const parsed = read.ok ? parseStoredCollection(read.raw) : read;
    recordStorageResult(STORAGE_KEY, parsed);
    return {
      ok: parsed.ok,
      value: parsed.ok ? parsed.value : [],
      raw: read.raw,
      reason: parsed.reason,
    };
  }

  function normalizeCategoryName(value) {
    if (value == null) return "";
    return String(value).trim();
  }

  function categoryKey(value) {
    return normalizeCategoryName(value).toLowerCase();
  }

  function readCategoryStore() {
    const read = readRawValue(CATEGORY_STORAGE_KEY);
    const parsed = read.ok ? parseStoredCollection(read.raw) : read;
    if (!parsed.ok) {
      recordStorageResult(CATEGORY_STORAGE_KEY, parsed);
      return { ok: false, value: [], raw: read.raw, reason: parsed.reason };
    }
    const seen = Object.create(null);
    const result = [];
    parsed.value.forEach((entry) => {
      const name = normalizeCategoryName(entry);
      const key = categoryKey(name);
      if (!name || !key || seen[key]) return;
      seen[key] = true;
      result.push(name);
    });
    recordStorageResult(CATEGORY_STORAGE_KEY, parsed);
    return { ok: true, value: result, raw: read.raw, reason: null };
  }

  function loadTasks() {
    return readTaskStore().value;
  }

  function loadCategories() {
    return readCategoryStore().value;
  }

  function writeCollection(key, value, expectedRaw) {
    const check = readRawValue(key);
    const parsed = check.ok ? parseStoredCollection(check.raw) : check;
    if (!parsed.ok || check.raw !== expectedRaw) {
      recordStorageResult(key, {
        ok: false,
        reason: parsed.ok ? "conflict" : parsed.reason,
      });
      renderStorageError();
      return false;
    }
    recordStorageResult(key, { ok: true, reason: null });
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function saveTasks(tasks) {
    const current = readTaskStore();
    if (!current.ok) {
      renderStorageError();
      return false;
    }
    return writeCollection(STORAGE_KEY, tasks, current.raw);
  }

  function saveCategories(categories) {
    const current = readCategoryStore();
    if (!current.ok) {
      renderStorageError();
      return false;
    }
    return writeCollection(CATEGORY_STORAGE_KEY, categories, current.raw);
  }

  function collectAvailableCategories(categories, tasks) {
    const result = [];
    const seen = Object.create(null);
    function include(value) {
      const name = normalizeCategoryName(value);
      const key = categoryKey(name);
      if (!name || !key || seen[key]) return;
      seen[key] = true;
      result.push(name);
    }
    (Array.isArray(categories) ? categories : []).forEach(include);
    (Array.isArray(tasks) ? tasks : []).forEach((task) => include(fieldValue(task, "category")));
    return result;
  }

  function availableCategories() {
    return collectAvailableCategories(loadCategories(), loadTasks());
  }

  function storageErrorMessage() {
    const tasksFailed = getStorageStatus(STORAGE_KEY) === STORAGE_STATUS.error;
    const categoriesFailed = getStorageStatus(CATEGORY_STORAGE_KEY) === STORAGE_STATUS.error;
    if (tasksFailed && categoriesFailed) return STORAGE_ERROR_TEXT.both;
    if (tasksFailed) return STORAGE_ERROR_TEXT.tasks;
    if (categoriesFailed) return STORAGE_ERROR_TEXT.categories;
    return "";
  }

  function renderStorageError() {
    const message = storageErrorMessage();
    if (elements.storageError) {
      elements.storageError.hidden = !message;
      if (elements.storageErrorMessage) elements.storageErrorMessage.textContent = message;
    }
    if (elements.storageRetryButton) elements.storageRetryButton.textContent = STORAGE_ERROR_TEXT.retry;
  }

  function announce(message) {
    const text = message == null ? "" : String(message);
    if (!text || !elements.appStatus) return "";
    const key = announcementSequence + ":" + text;
    if (key === lastAnnouncementKey) return text;
    elements.appStatus.textContent = "";
    elements.appStatus.textContent = text;
    lastAnnouncementKey = key;
    if (announcementTimer !== null) {
      window.clearTimeout(announcementTimer);
      announcementTimer = null;
    }
    announcementTimer = window.setTimeout(() => {
      announcementTimer = null;
      if (elements.appStatus && elements.appStatus.textContent === text && lastAnnouncementKey === key) {
        elements.appStatus.textContent = "";
        lastAnnouncementKey = "";
      }
    }, ANNOUNCEMENT_CLEAR_MS);
    return text;
  }

  function announceMutation(message) {
    announcementSequence += 1;
    return announce(message);
  }

  function focusTitleInput() {
    if (!elements.titleInput || typeof elements.titleInput.focus !== "function") return;
    elements.titleInput.focus();
    if (typeof elements.titleInput.select === "function") elements.titleInput.select();
  }

  function focusStableTarget(target) {
    const node = target || elements.taskListHeading;
    if (node && typeof node.focus === "function") node.focus();
  }

  function captureEditOrigin(origin) {
    const candidate = origin || document.activeElement;
    const isEditControl = candidate
      && typeof candidate.focus === "function"
      && typeof candidate.getAttribute === "function"
      && candidate.getAttribute("data-action") === "edit";
    editingOrigin = isEditControl ? candidate : null;
  }

  function focusWithinElement(element) {
    const active = document.activeElement;
    return !!(element && active && (active === element || element.contains(active)));
  }

  function visiblePositionBeforeDelete(tasks, index, sourceItem) {
    if (elements.taskList && sourceItem && sourceItem.parentNode === elements.taskList) {
      const items = Array.from(elements.taskList.querySelectorAll(".task-item"));
      const position = items.indexOf(sourceItem);
      if (position >= 0) return position;
    }
    const entries = visibleTaskEntries(tasks, activeFiltersFromControls());
    for (let position = 0; position < entries.length; position += 1) {
      if (entries[position].index === index) return position;
    }
    return index;
  }

  function focusAfterDelete(deletedIndex, remainingCount) {
    if (remainingCount > 0 && elements.taskList) {
      const actions = Array.from(elements.taskList.querySelectorAll(".task-item button.task-edit"));
      if (actions.length > 0) {
        const position = Math.min(Math.max(deletedIndex, 0), actions.length - 1);
        actions[position].focus();
        return;
      }
    }
    focusStableTarget();
  }

  function retryStorage() {
    const tasks = readTaskStore();
    const categories = readCategoryStore();
    refresh();
    renderStorageError();
    return {
      ok: tasks.ok && categories.ok,
      tasks: tasks.ok,
      categories: categories.ok,
    };
  }

  function handleStorageRetry(event) {
    if (event && typeof event.preventDefault === "function") event.preventDefault();
    return retryStorage();
  }

  function blockTaskMutation() {
    showFormError(STORAGE_ERROR_TEXT.blocked);
    renderStorageError();
    return { ok: false, reason: "storage", error: STORAGE_ERROR_TEXT.blocked };
  }

  function blockCategoryMutation() {
    showCategoryError(STORAGE_ERROR_TEXT.blocked);
    renderStorageError();
    return { ok: false, reason: "storage", error: STORAGE_ERROR_TEXT.blocked };
  }

  function fieldValue(task, field) {
    if (!task || typeof task !== "object") return "";
    const value = task[field];
    return value == null ? "" : String(value);
  }

  function normalizeSearchText(value) {
    return String(value == null ? "" : value).trim().toLowerCase();
  }

  function taskMatchesSearch(task, query) {
    const needle = normalizeSearchText(query);
    if (!needle) return true;
    return [fieldValue(task, "title"), fieldValue(task, "notes")].some(
      (value) => normalizeSearchText(value).indexOf(needle) !== -1
    );
  }

  function visibleTaskEntries(tasks, filters) {
    const entries = [];
    (Array.isArray(tasks) ? tasks : []).forEach((task, index) => {
      if (taskMatchesFilters(task, filters)) entries.push({ task, index });
    });
    return entries;
  }

  function normalizeFilters(filters) {
    const source = typeof filters === "string" || filters == null
      ? { query: filters }
      : filters;
    const input = source && typeof source === "object" ? source : Object.create(null);
    const rawQuery = input.query == null ? input.search : input.query;
    return {
      query: rawQuery == null ? "" : String(rawQuery),
      category: input.category == null ? "" : String(input.category),
      status: input.status == null ? "" : String(input.status),
    };
  }

  function taskMatchesCategory(task, category) {
    const wanted = normalizeCategoryName(category);
    if (!wanted) return true;
    return categoryKey(fieldValue(task, "category")) === categoryKey(wanted);
  }

  function taskMatchesStatus(task, status) {
    const wanted = status == null ? "" : String(status);
    if (!wanted) return true;
    return fieldValue(task, "status") === wanted;
  }

  function taskMatchesFilters(task, filters) {
    const active = normalizeFilters(filters);
    return taskMatchesSearch(task, active.query)
      && taskMatchesCategory(task, active.category)
      && taskMatchesStatus(task, active.status);
  }

  function filterTasks(tasks, filters) {
    return (Array.isArray(tasks) ? tasks : []).filter((task) => taskMatchesFilters(task, filters));
  }

  function activeFiltersFromControls() {
    return normalizeFilters({
      query: inputValue(elements.searchInput),
      category: inputValue(elements.categoryFilter),
      status: inputValue(elements.statusFilter),
    });
  }

  function selectOption(value, label) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    return option;
  }

  function renderFilterOptions() {
    const currentCategory = inputValue(elements.categoryFilter);
    const currentStatus = inputValue(elements.statusFilter);

    if (elements.categoryFilter) {
      const categoryFailed = getStorageStatus(CATEGORY_STORAGE_KEY) === STORAGE_STATUS.error;
      const names = categoryFailed ? [] : availableCategories();
      const options = [selectOption("", FILTER_TEXT.allCategories)].concat(
        names.map((name) => selectOption(name, name))
      );
      elements.categoryFilter.replaceChildren(...options);
      const stillAvailable = names.some((name) => categoryKey(name) === categoryKey(currentCategory));
      elements.categoryFilter.value = stillAvailable ? currentCategory : "";
    }

    if (elements.statusFilter) {
      const options = [selectOption("", FILTER_TEXT.allStatuses)].concat(
        STATUS_VALUES.map((code) => selectOption(code, statusLabel(code)))
      );
      elements.statusFilter.replaceChildren(...options);
      elements.statusFilter.value = STATUS_VALUES.indexOf(currentStatus) !== -1 ? currentStatus : "";
    }
  }

  function syncCategoryFilter(from, to, captured) {
    if (!elements.categoryFilter) return;
    const current = captured == null ? inputValue(elements.categoryFilter) : String(captured);
    if (current && categoryKey(current) === categoryKey(from)) {
      elements.categoryFilter.value = to;
    }
  }

  function clearFilters() {
    if (elements.searchInput) elements.searchInput.value = "";
    if (elements.categoryFilter) elements.categoryFilter.value = "";
    if (elements.statusFilter) elements.statusFilter.value = "";
    refresh();
    announce(ANNOUNCEMENTS.filtersCleared);
    return activeFiltersFromControls();
  }

  function handleCategoryFilterChange() {
    refresh();
    return inputValue(elements.categoryFilter);
  }

  function handleStatusFilterChange() {
    refresh();
    return inputValue(elements.statusFilter);
  }

  function handleClearFilters() {
    return clearFilters();
  }

  function statusLabel(value) {
    return STATUS_LABELS[value] || value;
  }

  function isCompleted(task) {
    return fieldValue(task, "status") === COMPLETED_STATUS;
  }

  function isLeapYear(year) {
    return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  }

  function parseDateOnly(value) {
    if (value == null) return null;
    const text = String(value).trim();
    const match = DATE_ONLY_PATTERN.exec(text);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 1 || month < 1 || month > 12) return null;
    const days = DAYS_IN_MONTH[month - 1] + (month === 2 && isLeapYear(year) ? 1 : 0);
    if (day < 1 || day > days) return null;
    return { year, month, day, text };
  }

  function isValidDateOnly(value) {
    return parseDateOnly(value) !== null;
  }

  function dateOnlyString(year, month, day) {
    return String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  }

  function todayDateOnly(date) {
    const now = date == null ? new Date() : date;
    return dateOnlyString(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }

  function isOverdue(task, today) {
    if (!task || typeof task !== "object" || isCompleted(task)) return false;
    const due = parseDateOnly(fieldValue(task, "dueDate"));
    if (!due) return false;
    const current = parseDateOnly(today == null || today === "" ? todayDateOnly() : today);
    if (!current) return false;
    return due.text < current.text;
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
    if (normalized.dueDate && !isValidDateOnly(normalized.dueDate)) return ERROR_MESSAGES.dueDate;
    return null;
  }

  function showFormError(message) {
    if (!elements.formError) {
      announce(message);
      return;
    }
    elements.formError.textContent = message || "";
    elements.formError.hidden = !message;
  }

  function showCategoryError(message) {
    if (!elements.categoryError) {
      announce(message);
      return;
    }
    elements.categoryError.textContent = message || "";
    elements.categoryError.hidden = !message;
  }

  function categoryButton(label, action, name, className) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.dataset.action = action;
    button.dataset.category = name;
    button.textContent = label;
    button.setAttribute("aria-label", label + " " + name);
    return button;
  }

  function renderCategories() {
    let names = availableCategories();
    const categoryFailed = getStorageStatus(CATEGORY_STORAGE_KEY) === STORAGE_STATUS.error;
    if (categoryFailed) names = [];
    renderFilterOptions();

    if (elements.categoryDatalist) {
      const options = names.map((name) => {
        const option = document.createElement("option");
        option.value = name;
        return option;
      });
      elements.categoryDatalist.replaceChildren(...options);
    }

    if (elements.categoryRenameFrom) {
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = CATEGORY_TEXT.choose;
      const options = names.map((name) => {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        return option;
      });
      elements.categoryRenameFrom.replaceChildren(placeholder, ...options);
      elements.categoryRenameFrom.value = "";
    }

    if (elements.categoryList) {
      const items = names.map((name) => {
        const item = document.createElement("li");
        item.className = "category-item";
        const label = document.createElement("span");
        label.className = "category-name";
        label.textContent = name;
        item.append(label);
        item.append(categoryButton(CATEGORY_TEXT.renameLabel, "rename-category", name, "category-rename"));
        item.append(categoryButton(CATEGORY_TEXT.deleteLabel, "delete-category", name, "category-delete"));
        return item;
      });
      elements.categoryList.replaceChildren(...items);
    }
    if (elements.categoryEmptyState) {
      elements.categoryEmptyState.hidden = categoryFailed || names.length > 0;
    }
  }

  function addCategory(name) {
    const category = normalizeCategoryName(name);
    if (!category) {
      showCategoryError(CATEGORY_ERROR_MESSAGES.invalid);
      return { ok: false, reason: "invalid", error: CATEGORY_ERROR_MESSAGES.invalid };
    }
    const current = readCategoryStore();
    if (!current.ok) return blockCategoryMutation();
    const stored = current.value;
    const duplicate = stored.some((item) => categoryKey(item) === categoryKey(category));
    if (duplicate) {
      showCategoryError(CATEGORY_ERROR_MESSAGES.duplicate);
      return { ok: false, reason: "duplicate", error: CATEGORY_ERROR_MESSAGES.duplicate, category };
    }
    const next = stored.concat([category]);
    if (!writeCollection(CATEGORY_STORAGE_KEY, next, current.raw)) {
      showCategoryError(CATEGORY_ERROR_MESSAGES.save);
      return { ok: false, reason: "save", error: CATEGORY_ERROR_MESSAGES.save, category };
    }
    showCategoryError("");
    renderCategories();
    announceMutation(ANNOUNCEMENTS.categoryAdded);
    return { ok: true, category, categories: next };
  }

  function handleCategoryAddSubmit(event) {
    if (event && typeof event.preventDefault === "function") event.preventDefault();
    const result = addCategory(inputValue(elements.categoryNameInput));
    if (result.ok && elements.categoryNameInput) elements.categoryNameInput.value = "";
    return result;
  }

  function taskUsesCategory(task, name) {
    return categoryKey(fieldValue(task, "category")) === categoryKey(name);
  }

  function persistCategoryChange(nextTasks, nextCategories, originalTasks, originalCategories, tasksRaw, categoriesRaw) {
    const tasksChanged = JSON.stringify(nextTasks) !== JSON.stringify(originalTasks);
    const categoriesChanged = JSON.stringify(nextCategories) !== JSON.stringify(originalCategories);
    if (tasksChanged && !writeCollection(STORAGE_KEY, nextTasks, tasksRaw)) return false;
    if (categoriesChanged && !writeCollection(CATEGORY_STORAGE_KEY, nextCategories, categoriesRaw)) {
      if (tasksChanged) writeCollection(STORAGE_KEY, originalTasks, JSON.stringify(nextTasks));
      return false;
    }
    return true;
  }

  function syncCategoryInput(from, to) {
    if (editingIdentifier === null || !elements.categoryInput) return;
    const current = normalizeCategoryName(inputValue(elements.categoryInput));
    if (!current || categoryKey(current) === categoryKey(from)) {
      elements.categoryInput.value = to;
    }
  }

  function renameCategory(oldName, newName) {
    const to = normalizeCategoryName(newName);
    if (!to) {
      showCategoryError(CATEGORY_ERROR_MESSAGES.invalid);
      return { ok: false, reason: "invalid", error: CATEGORY_ERROR_MESSAGES.invalid };
    }
    const from = normalizeCategoryName(oldName);
    const categoriesRead = readCategoryStore();
    const tasksRead = readTaskStore();
    if (!categoriesRead.ok || !tasksRead.ok) return blockCategoryMutation();
    const found = collectAvailableCategories(categoriesRead.value, tasksRead.value)
      .filter((name) => categoryKey(name) === categoryKey(from))[0];
    if (!found) {
      showCategoryError(CATEGORY_ERROR_MESSAGES.notFound);
      return { ok: false, reason: "not-found", error: CATEGORY_ERROR_MESSAGES.notFound };
    }
    if (categoryKey(to) === categoryKey(found)) {
      showCategoryError("");
      return { ok: true, unchanged: true, category: found, categories: categoriesRead.value };
    }

    const filterBefore = inputValue(elements.categoryFilter);
    const stored = categoriesRead.value;
    const storedIndex = stored.map(categoryKey).indexOf(categoryKey(found));
    const duplicate = stored.some((name, index) => index !== storedIndex && categoryKey(name) === categoryKey(to));
    if (duplicate) {
      showCategoryError(CATEGORY_ERROR_MESSAGES.duplicate);
      return { ok: false, reason: "duplicate", error: CATEGORY_ERROR_MESSAGES.duplicate, category: found };
    }

    const nextCategories = stored.slice();
    if (storedIndex >= 0) nextCategories[storedIndex] = to;
    else nextCategories.push(to);
    const tasks = tasksRead.value;
    const nextTasks = tasks.map((task) =>
      taskUsesCategory(task, found) ? Object.assign({}, task, { category: to }) : task
    );
    if (!persistCategoryChange(nextTasks, nextCategories, tasks, stored, tasksRead.raw, categoriesRead.raw)) {
      showCategoryError(CATEGORY_ERROR_MESSAGES.save);
      return { ok: false, reason: "save", error: CATEGORY_ERROR_MESSAGES.save, category: found };
    }

    syncCategoryInput(found, to);
    showCategoryError("");
    renderCategories();
    syncCategoryFilter(found, to, filterBefore);
    refresh();
    announceMutation(ANNOUNCEMENTS.categoryRenamed);
    return { ok: true, category: found, renamedTo: to, categories: nextCategories, tasks: nextTasks };
  }

  function deleteCategory(name) {
    const target = normalizeCategoryName(name);
    const categoriesRead = readCategoryStore();
    const tasksRead = readTaskStore();
    if (!categoriesRead.ok || !tasksRead.ok) return blockCategoryMutation();
    const found = collectAvailableCategories(categoriesRead.value, tasksRead.value)
      .filter((entry) => categoryKey(entry) === categoryKey(target))[0];
    if (!found) {
      showCategoryError(CATEGORY_ERROR_MESSAGES.notFound);
      return { ok: false, reason: "not-found", error: CATEGORY_ERROR_MESSAGES.notFound };
    }

    const filterBefore = inputValue(elements.categoryFilter);
    const stored = categoriesRead.value;
    const tasks = tasksRead.value;
    const nextCategories = stored.filter((entry) => categoryKey(entry) !== categoryKey(found));
    const nextTasks = tasks.map((task) =>
      taskUsesCategory(task, found) ? Object.assign({}, task, { category: "" }) : task
    );
    if (!persistCategoryChange(nextTasks, nextCategories, tasks, stored, tasksRead.raw, categoriesRead.raw)) {
      showCategoryError(CATEGORY_ERROR_MESSAGES.save);
      return { ok: false, reason: "save", error: CATEGORY_ERROR_MESSAGES.save, category: found };
    }

    syncCategoryInput(found, "");
    showCategoryError("");
    renderCategories();
    syncCategoryFilter(found, "", filterBefore);
    refresh();
    announceMutation(ANNOUNCEMENTS.categoryDeleted);
    return { ok: true, category: found, categories: nextCategories, tasks: nextTasks };
  }

  function handleCategoryRenameSubmit(event) {
    if (event && typeof event.preventDefault === "function") event.preventDefault();
    const result = renameCategory(inputValue(elements.categoryRenameFrom), inputValue(elements.categoryRenameTo));
    if (result.ok && !result.unchanged) {
      if (elements.categoryRenameFrom) elements.categoryRenameFrom.value = "";
      if (elements.categoryRenameTo) elements.categoryRenameTo.value = "";
    }
    return result;
  }

  function handleCategoryListClick(event) {
    const target = event && event.target;
    if (!target || typeof target.closest !== "function" || !elements.categoryList) return null;
    const button = target.closest("button[data-action]");
    if (!button || !elements.categoryList.contains(button)) return null;

    const name = button.getAttribute("data-category");
    if (button.getAttribute("data-action") === "delete-category") return deleteCategory(name);
    if (button.getAttribute("data-action") === "rename-category") {
      if (elements.categoryRenameFrom) elements.categoryRenameFrom.value = name || "";
      if (elements.categoryRenameTo) elements.categoryRenameTo.value = name || "";
      showCategoryError("");
      return { ok: true, action: "rename-category", category: name };
    }
    return null;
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

  function formFieldValue(task, field) {
    const value = fieldValue(task, field);
    if (field === "dueDate" && !isValidDateOnly(value)) return "";
    return value;
  }

  function populateForm(task, identifier, origin) {
    if (!task || typeof task !== "object") return { ok: false, reason: "not-found" };

    captureEditOrigin(origin);
    const id = fieldValue(task, "id");
    if (id) editingIdentifier = id;
    else if (identifier != null && identifier !== "") editingIdentifier = identifier;
    else return { ok: false, reason: "not-found" };

    editingTarget = snapshotTask(task);

    const inputs = formInputs();
    TASK_FIELDS.forEach((field) => {
      if (inputs[field]) inputs[field].value = formFieldValue(task, field);
    });
    setFormMode(true);
    showFormError("");
    focusTitleInput();
    return { ok: true, task, identifier: editingIdentifier };
  }

  function startEdit(identifier, origin) {
    const current = readTaskStore();
    if (!current.ok) return blockTaskMutation();
    const index = findTaskIndex(current.value, identifier);
    if (index < 0) return { ok: false, reason: "not-found" };
    return populateForm(current.value[index], identifier, origin);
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

  function clearForm() {
    if (elements.taskForm && typeof elements.taskForm.reset === "function") {
      elements.taskForm.reset();
    }
  }

  function submitTask() {
    const current = readTaskStore();
    if (!current.ok) return blockTaskMutation();
    const tasks = current.value;
    const built = buildTaskFromForm(tasks);
    if (!built.ok) return built;

    if (!writeCollection(STORAGE_KEY, tasks.concat([built.task]), current.raw)) {
      showFormError(ERROR_MESSAGES.save);
      return { ok: false, reason: "save", error: ERROR_MESSAGES.save };
    }

    clearForm();
    refresh();
    announceMutation(ANNOUNCEMENTS.added);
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
    editingOrigin = null;
    setFormMode(false);
  }

  function cancelEdit() {
    const origin = editingOrigin;
    resetEditMode();
    clearForm();
    showFormError("");
    announceMutation(ANNOUNCEMENTS.cancelled);
    if (origin && typeof origin.focus === "function" && document.contains(origin)) {
      origin.focus();
    } else {
      focusStableTarget();
    }
  }

  function updateTaskFromForm(identifier) {
    const target = identifier == null ? editingIdentifier : identifier;
    if (target == null || target === "") return { ok: false, reason: "not-found" };

    const current = readTaskStore();
    if (!current.ok) return blockTaskMutation();
    const tasks = current.value;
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

    if (!writeCollection(STORAGE_KEY, next, current.raw)) {
      showFormError(ERROR_MESSAGES.save);
      return { ok: false, reason: "save", error: ERROR_MESSAGES.save };
    }

    showFormError("");
    resetEditMode();
    clearForm();
    refresh();
    announceMutation(ANNOUNCEMENTS.saved);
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

  function buildOverdueLabel() {
    let label = null;
    const template = elements.taskOverdueTemplate;
    if (template && template.content && typeof template.content.cloneNode === "function") {
      const fragment = template.content.cloneNode(true);
      label = fragment.firstElementChild;
    }
    if (!label) {
      label = document.createElement("p");
      label.className = "task-overdue";
      label.textContent = OVERDUE_TEXT.label;
    }
    label.setAttribute("aria-label", OVERDUE_TEXT.aria);
    return label;
  }

  function renderTasks(tasks, indices, total, filters) {
    if (!elements.taskList) return;

    const collection = Array.isArray(tasks) ? tasks : [];
    const totalTasks = typeof total === "number" ? total : collection.length;
    const originalIndices = Array.isArray(indices) && indices.length === collection.length
      ? indices
      : collection.map((task, index) => index);
    const items = collection.map((task, index) => {
      const originalIndex = typeof originalIndices[index] === "number" ? originalIndices[index] : index;
      const item = document.createElement("li");
      item.className = "task-item";
      item.dataset.category = fieldValue(task, "category");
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

      if (isOverdue(task)) {
        item.classList.add("is-overdue");
        item.append(buildOverdueLabel());
      }

      const completeButton = buildCompleteButton(task, originalIndex);
      if (completeButton) item.append(completeButton);

      const editButton = buildEditButton(task, originalIndex);
      if (editButton) item.append(editButton);

      const deleteButton = buildDeleteButton(task, originalIndex);
      if (deleteButton) item.append(deleteButton);

      return item;
    });

    elements.taskList.replaceChildren(...items);
    updateTaskEmptyStates(totalTasks, items.length, filters);
  }

  function updateTaskEmptyStates(total, shown, filters) {
    const taskFailed = getStorageStatus(STORAGE_KEY) === STORAGE_STATUS.error;
    if (elements.emptyState) elements.emptyState.hidden = taskFailed || total > 0;
    if (!elements.searchEmptyState) return;
    if (taskFailed) {
      elements.searchEmptyState.hidden = true;
      return;
    }
    const noResults = total > 0 && shown === 0;
    elements.searchEmptyState.hidden = !noResults;
    if (noResults) {
      const active = normalizeFilters(filters);
      elements.searchEmptyState.textContent = active.query
        ? EMPTY_RESULTS_TEXT.search
        : EMPTY_RESULTS_TEXT.filters;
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
    const current = readTaskStore();
    if (!current.ok) return blockTaskMutation();
    const tasks = current.value;
    const index = findTaskIndex(tasks, identifier);
    if (index < 0) return { ok: false, reason: "not-found" };

    const task = tasks[index];
    if (!task || typeof task !== "object" || isCompleted(task)) {
      return { ok: false, reason: "already-complete", task };
    }

    const updated = Object.assign({}, task, { status: COMPLETED_STATUS });
    const next = tasks.slice();
    next[index] = updated;
    if (!writeCollection(STORAGE_KEY, next, current.raw)) {
      return { ok: false, reason: "save" };
    }

    refresh();
    announceMutation(ANNOUNCEMENTS.completed);
    return { ok: true, task: updated };
  }

  function deleteTask(identifier, sourceButton) {
    if (identifier == null || identifier === "") return { ok: false, reason: "not-found" };

    const sourceItem = sourceButton && typeof sourceButton.closest === "function"
      ? sourceButton.closest(".task-item")
      : null;
    const restoreFocus = focusWithinElement(sourceItem);

    const current = readTaskStore();
    if (!current.ok) return blockTaskMutation();
    const tasks = current.value;
    const index = findTaskIndex(tasks, identifier);
    if (index < 0) return { ok: false, reason: "not-found" };

    const removed = tasks[index];
    const focusPosition = visiblePositionBeforeDelete(tasks, index, sourceItem);
    const next = tasks.slice();
    next.splice(index, 1);
    if (!writeCollection(STORAGE_KEY, next, current.raw)) {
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
    announceMutation(ANNOUNCEMENTS.deleted);
    if (restoreFocus) focusAfterDelete(focusPosition, next.length);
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

    if (button.getAttribute("data-action") === "edit") return startEdit(identifier, button);
    if (button.getAttribute("data-action") === "delete") return deleteTask(identifier, button);
    if (button.disabled) return { ok: false, reason: "already-complete" };
    return completeTask(identifier);
  }

  function refresh() {
    renderCategories();
    const tasks = loadTasks();
    const filters = activeFiltersFromControls();
    const entries = visibleTaskEntries(tasks, filters);
    renderTasks(
      entries.map((entry) => entry.task),
      entries.map((entry) => entry.index),
      tasks.length,
      filters
    );
    renderStorageError();
  }

  function handleSearchInput() {
    refresh();
    return inputValue(elements.searchInput);
  }

  function init() {
    cacheElements();
    if (elements.taskForm) {
      elements.taskForm.addEventListener("submit", handleSubmit);
    }
    if (elements.taskList) {
      elements.taskList.addEventListener("click", handleTaskListClick);
    }
    if (elements.searchInput) {
      elements.searchInput.addEventListener("input", handleSearchInput);
    }
    if (elements.categoryFilter) {
      elements.categoryFilter.addEventListener("change", handleCategoryFilterChange);
    }
    if (elements.statusFilter) {
      elements.statusFilter.addEventListener("change", handleStatusFilterChange);
    }
    if (elements.clearFiltersButton) {
      elements.clearFiltersButton.addEventListener("click", handleClearFilters);
    }
    if (elements.editCancelButton) {
      elements.editCancelButton.addEventListener("click", cancelEdit);
    }
    if (elements.categoryAddForm) {
      elements.categoryAddForm.addEventListener("submit", handleCategoryAddSubmit);
    }
    if (elements.categoryRenameForm) {
      elements.categoryRenameForm.addEventListener("submit", handleCategoryRenameSubmit);
    }
    if (elements.categoryList) {
      elements.categoryList.addEventListener("click", handleCategoryListClick);
    }
    if (elements.storageRetryButton) {
      elements.storageRetryButton.addEventListener("click", handleStorageRetry);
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
    CATEGORY_STORAGE_KEY,
    TASK_FIELDS,
    STATUS_VALUES,
    STATUS_LABELS,
    COMPLETED_STATUS,
    COMPLETED_LABEL,
    OVERDUE_TEXT,
    ANNOUNCEMENTS,
    announce,
    getStorageStatus,
    storageErrorMessage,
    retryStorage,
    handleStorageRetry,
    isCompleted,
    parseDateOnly,
    isValidDateOnly,
    dateOnlyString,
    todayDateOnly,
    isOverdue,
    normalizeCategoryName,
    loadCategories,
    saveCategories,
    availableCategories,
    renderCategories,
    addCategory,
    renameCategory,
    deleteCategory,
    taskUsesCategory,
    handleCategoryAddSubmit,
    handleCategoryRenameSubmit,
    handleCategoryListClick,
    showCategoryError,
    elements,
    start,
    loadTasks,
    normalizeSearchText,
    taskMatchesSearch,
    normalizeFilters,
    taskMatchesCategory,
    taskMatchesStatus,
    taskMatchesFilters,
    filterTasks,
    visibleTaskEntries,
    activeFiltersFromControls,
    renderFilterOptions,
    syncCategoryFilter,
    clearFilters,
    handleSearchInput,
    handleCategoryFilterChange,
    handleStatusFilterChange,
    handleClearFilters,
    statusLabel,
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
