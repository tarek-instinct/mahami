import base64
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request

import websocket

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROFILE = os.path.join(ROOT, ".chrome-32-profile")
PORT = 9223
SCREENSHOTS = os.path.join(ROOT, "test")

PROBE = """(() => {
  const a = document.activeElement;
  const name = a && a.getAttribute ? (a.getAttribute('aria-label') || a.id || a.textContent.trim().slice(0, 40)) : '';
  return {
    id: a ? (a.id || null) : null,
    tag: a ? a.tagName : null,
    action: a ? a.getAttribute('data-action') : null,
    taskId: a ? a.getAttribute('data-task-id') : null,
    name: name,
    outline: a ? getComputedStyle(a).outlineStyle : null,
    status: document.getElementById('app-status').textContent,
    titles: Array.from(document.querySelectorAll('#task-list .task-title')).map(e => e.textContent),
    categories: Array.from(document.querySelectorAll('#category-list .category-name')).map(e => e.textContent),
    formTitle: document.getElementById('task-title').value,
    formCategory: document.getElementById('task-category').value,
    formHeading: document.getElementById('task-form-heading').textContent,
    selection: a && a.selectionStart != null ? [a.selectionStart, a.selectionEnd] : null,
    renameFrom: document.getElementById('category-rename-from').value,
    filterCategory: document.getElementById('task-category-filter').value,
    filterStatus: document.getElementById('task-status-filter').value,
    search: document.getElementById('task-search').value,
    searchEmptyHidden: document.getElementById('task-search-empty').hidden,
    tasks: JSON.parse(localStorage.getItem('mahami.tasks') || '[]'),
    cats: JSON.parse(localStorage.getItem('mahami.categories') || '[]')
  };
})()"""


class Browser:
    def __init__(self):
        shutil.rmtree(PROFILE, ignore_errors=True)
        self.proc = subprocess.Popen([
            "google-chrome", "--headless=new", "--no-sandbox", "--disable-gpu",
            "--disable-dev-shm-usage", "--disable-background-networking",
            "--no-first-run", "--no-default-browser-check",
            "--window-size=1280,1000", "--remote-debugging-port=%d" % PORT,
            "--user-data-dir=" + PROFILE,
            "file://" + os.path.join(ROOT, "index.html"),
        ], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.ws = None
        self.seq = 0
        self.tabs = []

    def connect(self):
        target = None
        for _ in range(100):
            try:
                with urllib.request.urlopen("http://127.0.0.1:%d/json/list" % PORT, timeout=1) as response:
                    pages = json.load(response)
                target = next((p for p in pages if p.get("type") == "page" and "index.html" in p.get("url", "")), None)
                if target:
                    break
            except Exception:
                pass
            time.sleep(0.1)
        if not target:
            raise RuntimeError("Chrome page target did not appear")
        self.ws = websocket.create_connection(target["webSocketDebuggerUrl"], timeout=15)
        self.call("Runtime.enable")
        self.call("Page.enable")
        for _ in range(100):
            if self.evaluate("document.documentElement.dataset.appReady") == "true":
                return
            time.sleep(0.1)
        raise RuntimeError("app did not initialize in Chrome")

    def call(self, method, params=None):
        self.seq += 1
        ident = self.seq
        self.ws.send(json.dumps({"id": ident, "method": method, "params": params or {}}))
        while True:
            message = json.loads(self.ws.recv())
            if message.get("id") == ident:
                if "error" in message:
                    raise RuntimeError("%s: %s" % (method, message["error"]))
                return message.get("result", {})

    def evaluate(self, expression):
        result = self.call("Runtime.evaluate", {
            "expression": expression, "returnByValue": True, "awaitPromise": True,
        })["result"]
        if "exceptionDetails" in result:
            raise RuntimeError(result["exceptionDetails"].get("text", "evaluation failed"))
        return result.get("value")

    def probe(self):
        return self.evaluate(PROBE)

    def key(self, key, code=None, vk=0, text=None, modifiers=0):
        common = {
            "key": key, "code": code or key,
            "windowsVirtualKeyCode": vk, "nativeVirtualKeyCode": vk,
            "modifiers": modifiers,
        }
        down = dict(common, type="keyDown")
        if text is not None:
            down["text"] = text
            down["unmodifiedText"] = text
        self.call("Input.dispatchKeyEvent", down)
        self.call("Input.dispatchKeyEvent", dict(common, type="keyUp"))
        time.sleep(0.03)

    def tab(self):
        self.key("Tab", "Tab", 9)
        state = self.probe()
        self.tabs.append(state["name"])
        return state

    def tab_until(self, predicate, limit=60):
        for _ in range(limit):
            state = self.tab()
            if predicate(state):
                return state
        raise RuntimeError("could not reach the target with Tab; visited: %s" % " -> ".join(self.tabs[-limit:]))

    def type_text(self, text):
        for char in text:
            self.key(char, "Unidentified", 0, char)

    def enter(self):
        common = {
            "key": "Enter", "code": "Enter",
            "windowsVirtualKeyCode": 13, "nativeVirtualKeyCode": 13, "modifiers": 0,
        }
        self.call("Input.dispatchKeyEvent", dict(common, type="rawKeyDown"))
        self.call("Input.dispatchKeyEvent", dict(common, type="char", text="\r", unmodifiedText="\r"))
        self.call("Input.dispatchKeyEvent", dict(common, type="keyUp"))
        time.sleep(0.05)

    def arrow_down(self):
        self.key("ArrowDown", "ArrowDown", 40)

    def screenshot(self, name):
        data = self.call("Page.captureScreenshot", {"format": "png"})["data"]
        path = os.path.join(SCREENSHOTS, name)
        with open(path, "wb") as handle:
            handle.write(base64.b64decode(data))
        return path

    def close(self):
        if self.ws:
            self.ws.close()
        if self.proc:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                self.proc.kill()


CHECKS = []


def check(label, condition, detail):
    CHECKS.append((label, bool(condition), detail))
    print("%s %s :: %s" % ("PASS" if condition else "FAIL", label, detail))


def main():
    browser = Browser()
    try:
        browser.connect()
        state = browser.probe()
        check("initial empty list", state["titles"] == [], "titles=%s" % state["titles"])

        state = browser.tab_until(lambda s: s["id"] == "task-title")
        check("Tab reaches task title", state["id"] == "task-title", "focus=%s outline=%s" % (state["name"], state["outline"]))
        check("keyboard focus is visible", state["outline"] == "solid", "outlineStyle=%s" % state["outline"])
        browser.screenshot("browser-32-focus.png")

        browser.type_text("مهمة أولى")
        state = browser.tab_until(lambda s: s["id"] == "task-submit")
        browser.enter()
        state = browser.probe()
        check("add by keyboard", state["titles"] == ["مهمة أولى"] and len(state["tasks"]) == 1,
              "titles=%s status=%s" % (state["titles"], state["status"]))
        check("add announcement concise Arabic", state["status"] == "تمت إضافة المهمة.", "status=%s" % state["status"])

        state = browser.tab_until(lambda s: s["id"] == "task-title")
        browser.type_text("مهمة ثانية")
        state = browser.tab_until(lambda s: s["id"] == "task-category")
        browser.type_text("العمل")
        state = browser.tab_until(lambda s: s["id"] == "task-submit")
        browser.enter()
        state = browser.probe()
        check("second add with category", len(state["titles"]) == 2 and state["titles"][1] == "مهمة ثانية",
              "titles=%s stored=%s" % (state["titles"], [t.get("category") for t in state["tasks"]]))

        first_id = state["tasks"][0]["id"]
        second_id = state["tasks"][1]["id"]
        state = browser.tab_until(lambda s: s["action"] == "edit" and s["taskId"] == first_id)
        browser.enter()
        state = browser.probe()
        check("edit moves focus to selected title", state["id"] == "task-title" and state["formTitle"] == "مهمة أولى",
              "focus=%s title=%s selection=%s" % (state["name"], state["formTitle"], state["selection"]))
        check("edit title text is selected", state["selection"] == [0, len("مهمة أولى")], "selection=%s" % state["selection"])
        browser.type_text("مهمة معدلة")
        state = browser.tab_until(lambda s: s["id"] == "task-category")
        browser.type_text("العمل")
        state = browser.tab_until(lambda s: s["id"] == "task-submit")
        browser.enter()
        state = browser.probe()
        check("save edit by keyboard", state["titles"][0] == "مهمة معدلة" and state["status"] == "تم حفظ التعديلات.",
              "titles=%s status=%s category=%s" % (state["titles"], state["status"], state["tasks"][0].get("category")))

        state = browser.tab_until(lambda s: s["action"] == "edit" and s["taskId"] == first_id)
        browser.enter()
        state = browser.probe()
        check("cancel starts from edit", state["id"] == "task-title" and state["formHeading"] == "تعديل مهمة",
              "focus=%s heading=%s" % (state["name"], state["formHeading"]))
        state = browser.tab_until(lambda s: s["id"] == "task-edit-cancel")
        browser.enter()
        state = browser.probe()
        check("cancel restores focus to the edit control", state["action"] == "edit" and state["taskId"] == first_id,
              "focus=%s action=%s id=%s" % (state["name"], state["action"], state["taskId"]))
        check("cancel announcement concise Arabic", state["status"] == "تم إلغاء التعديل.", "status=%s" % state["status"])

        state = browser.tab_until(lambda s: s["action"] == "delete" and s["taskId"] == second_id)
        browser.enter()
        state = browser.probe()
        check("delete by keyboard", len(state["tasks"]) == 1 and state["tasks"][0]["id"] == first_id,
              "tasks=%s status=%s" % ([t["id"] for t in state["tasks"]], state["status"]))
        check("delete moves focus to remaining action", state["action"] == "edit" and state["taskId"] == first_id,
              "focus=%s action=%s id=%s" % (state["name"], state["action"], state["taskId"]))
        check("delete announcement concise Arabic", state["status"] == "تم حذف المهمة.", "status=%s" % state["status"])

        state = browser.tab_until(lambda s: s["id"] == "category-name")
        browser.type_text("العمل")
        state = browser.tab_until(lambda s: s["id"] == "category-add")
        browser.enter()
        state = browser.probe()
        check("add category by keyboard", state["cats"] == ["العمل"] and state["status"] == "تمت إضافة الفئة.",
              "cats=%s status=%s" % (state["cats"], state["status"]))

        state = browser.tab_until(lambda s: s["id"] == "category-rename-from")
        browser.arrow_down()
        state = browser.probe()
        check("category select changes with ArrowDown", state["renameFrom"] == "العمل",
              "renameFrom=%s" % state["renameFrom"])
        state = browser.tab_until(lambda s: s["id"] == "category-rename-to")
        browser.type_text("المشاريع")
        state = browser.tab_until(lambda s: s["id"] == "category-rename")
        browser.enter()
        state = browser.probe()
        check("rename category by keyboard", state["cats"] == ["المشاريع"] and state["status"] == "تم تغيير اسم الفئة.",
              "cats=%s status=%s" % (state["cats"], state["status"]))
        check("rename rewrites the linked task", state["tasks"][0].get("category") == "المشاريع",
              "taskCategory=%s" % state["tasks"][0].get("category"))

        state = browser.tab_until(lambda s: s["id"] == "task-category-filter")
        browser.arrow_down()
        browser.enter()
        state = browser.probe()
        check("category filter by keyboard", state["filterCategory"] == "المشاريع" and len(state["titles"]) == 1,
              "filter=%s titles=%s" % (state["filterCategory"], state["titles"]))

        state = browser.tab_until(lambda s: s["id"] == "task-status-filter")
        browser.arrow_down()
        browser.enter()
        state = browser.probe()
        check("status filter by keyboard", state["filterStatus"] == "pending" and len(state["titles"]) == 1,
              "filter=%s titles=%s" % (state["filterStatus"], state["titles"]))

        state = browser.tab_until(lambda s: s["id"] == "task-filters-clear")
        browser.enter()
        state = browser.probe()
        check("clear filters by keyboard", state["filterCategory"] == "" and state["filterStatus"] == "",
              "category=%s status=%s" % (state["filterCategory"], state["filterStatus"]))
        check("clear announcement concise Arabic", state["status"] == "تم مسح عوامل التصفية.", "status=%s" % state["status"])

        state = browser.tab_until(lambda s: s["id"] == "task-search")
        before = state["status"]
        browser.type_text("غير موجود")
        state = browser.probe()
        check("search by keyboard filters view only", state["titles"] == [] and state["searchEmptyHidden"] is False,
              "query=%s visible=%s noResultsShown=%s" % (state["search"], state["titles"], not state["searchEmptyHidden"]))
        check("typing stays silent", state["status"] == before, "before=%s after=%s" % (before, state["status"]))

        browser.key("a", "KeyA", 65, None, modifiers=2)
        browser.key("Backspace", "Backspace", 8)
        state = browser.probe()
        check("search cleared by keyboard", state["search"] == "" and len(state["titles"]) == 1,
              "query=%s visible=%s" % (state["search"], state["titles"]))

        state = browser.tab_until(lambda s: s["action"] == "delete-category")
        browser.enter()
        state = browser.probe()
        check("delete category by keyboard", state["cats"] == [] and state["status"] == "تم حذف الفئة.",
              "cats=%s status=%s" % (state["cats"], state["status"]))

        state = browser.tab_until(lambda s: s["action"] == "delete")
        browser.enter()
        state = browser.probe()
        check("last delete focuses stable list heading", state["id"] == "task-list-heading",
              "focus=%s id=%s" % (state["name"], state["id"]))
        browser.screenshot("browser-32-final.png")

        announced = state["status"]
        time.sleep(5.5)
        state = browser.probe()
        check("announcements clear after the delay", announced == "تم حذف المهمة." and state["status"] == "",
              "before=%s after=%s" % (announced, state["status"]))
    finally:
        browser.close()

    failed = [label for label, ok, _ in CHECKS if not ok]
    print("\nCHECKS %d PASS %d FAIL %d" % (len(CHECKS), len(CHECKS) - len(failed), len(failed)))
    if failed:
        print("FAILED: " + "; ".join(failed))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
