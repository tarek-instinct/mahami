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
PROFILE = os.path.join(ROOT, ".chrome-36-profile")
PORT = 9224
TEST = os.path.join(ROOT, "test")

SEED_TASKS = [
    {
        "id": "seed-task-1",
        "title": "مراجعة تخطيط الواجهة على الشاشات الصغيرة",
        "notes": "تحقق من طول النص العربي وتدفقه داخل البطاقة عند عرض ضيق للغاية مع كلمة إنجليزية طويلة TableLayoutStressTokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
        "category": "عمل",
        "dueDate": "2020-01-01",
        "status": "pending",
    },
    {
        "id": "seed-task-2",
        "title": "TableLayoutStressTokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
        "notes": "مهمة ثانية لمطابقة البحث والتصفية والتعديل",
        "category": "فئة-طويلة-جدا-لاختبار-الالتفاف-على-الشاشات-الضيقة-AAAAAAAAAAAAAAAAAAAA",
        "dueDate": "",
        "status": "in-progress",
    },
    {
        "id": "seed-task-3",
        "title": "مهمة مكتملة للفحص",
        "notes": "",
        "category": "منزل",
        "dueDate": "",
        "status": "done",
    },
]

SEED_CATEGORIES = [
    "عمل",
    "منزل",
    "فئة-طويلة-جدا-لاختبار-الالتفاف-على-الشاشات-الضيقة-AAAAAAAAAAAAAAAAAAAA",
]

METRICS_JS = r"""(() => {
  const de = document.documentElement;
  const vw = de.clientWidth;
  const vh = de.clientHeight;
  const skip = new Set(['HTML', 'BODY', 'INPUT', 'SELECT', 'TEXTAREA']);
  const all = Array.from(document.querySelectorAll('body *'));
  const isVisible = (el) => {
    if (el.closest('[hidden]')) return false;
    if (el.id === 'app-status') return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    return el.getClientRects().length > 0;
  };
  const visible = all.filter(isVisible);
  const describe = (el) => {
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id || null,
      cls: typeof el.className === 'string' ? el.className : '',
      text: (el.textContent || '').trim().slice(0, 50),
      left: Math.round(r.left * 10) / 10,
      right: Math.round(r.right * 10) / 10,
      top: Math.round(r.top * 10) / 10,
      bottom: Math.round(r.bottom * 10) / 10,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      overflowX: getComputedStyle(el).overflowX
    };
  };
  const overflowing = visible.filter((el) => {
    if (skip.has(el.tagName) || !skip.has(el.tagName) && el.closest('.app-status')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && (r.right > vw + 1 || r.left < -1);
  }).map(describe).slice(0, 40);
  const clipped = visible.filter((el) => {
    if (skip.has(el.tagName)) return false;
    const cs = getComputedStyle(el);
    return el.scrollWidth > el.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip');
  }).map(describe).slice(0, 40);
  const controls = visible.filter((el) => /^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)).map(describe);
  const overlaps = [];
  for (let i = 0; i < controls.length; i += 1) {
    for (let j = i + 1; j < controls.length; j += 1) {
      const a = controls[i];
      const b = controls[j];
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 2 && y > 2) overlaps.push({ a: a.id || a.cls || a.tag, b: b.id || b.cls || b.tag, x, y });
    }
  }
  return {
    viewport: { width: vw, height: vh, innerWidth: window.innerWidth },
    document: { scrollWidth: de.scrollWidth, clientWidth: de.clientWidth, horizontalScroll: de.scrollWidth > de.clientWidth + 1 },
    body: { scrollWidth: document.body.scrollWidth, clientWidth: document.body.clientWidth, overflowX: getComputedStyle(document.body).overflowX },
    pageHeight: de.scrollHeight,
    counts: { visible: visible.length, controls: controls.length, tasks: document.querySelectorAll('#task-list .task-item').length, categories: document.querySelectorAll('#category-list .category-item').length },
    titles: Array.from(document.querySelectorAll('#task-list .task-title')).map((e) => e.textContent),
    overflowing: overflowing,
    clipped: clipped,
    overlaps: overlaps.slice(0, 40)
  };
})()"""

STATE_JS = r"""(() => ({
  titles: Array.from(document.querySelectorAll('#task-list .task-title')).map((e) => e.textContent),
  shown: document.querySelectorAll('#task-list .task-item').length,
  tasks: JSON.parse(localStorage.getItem('mahami.tasks') || '[]'),
  categories: JSON.parse(localStorage.getItem('mahami.categories') || '[]'),
  heading: document.getElementById('task-form-heading').textContent,
  titleValue: document.getElementById('task-title').value,
  search: document.getElementById('task-search').value,
  categoryFilter: document.getElementById('task-category-filter').value,
  statusFilter: document.getElementById('task-status-filter').value,
  status: document.getElementById('app-status').textContent
}))()"""


class Browser:
    def __init__(self, width, height=900):
        shutil.rmtree(PROFILE, ignore_errors=True)
        self.proc = subprocess.Popen([
            "google-chrome", "--headless=new", "--no-sandbox", "--disable-gpu",
            "--disable-dev-shm-usage", "--disable-background-networking",
            "--no-first-run", "--no-default-browser-check",
            "--window-size=%d,%d" % (width, height),
            "--remote-debugging-port=%d" % PORT,
            "--user-data-dir=" + PROFILE,
            "file://" + os.path.join(ROOT, "index.html"),
        ], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.ws = None
        self.seq = 0

    def connect(self):
        target = None
        for _ in range(150):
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
        self.ws = websocket.create_connection(target["webSocketDebuggerUrl"], timeout=20)
        self.call("Runtime.enable")
        self.call("Page.enable")
        self.wait_ready()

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

    def wait_ready(self):
        for _ in range(150):
            try:
                if self.evaluate("document.documentElement.dataset.appReady === 'true'") is True:
                    return
            except Exception:
                pass
            time.sleep(0.1)
        raise RuntimeError("app did not initialize in Chrome")

    def metrics(self, width, height):
        self.call("Emulation.setDeviceMetricsOverride", {
            "width": width, "height": height, "deviceScaleFactor": 1, "mobile": False,
        })
        time.sleep(0.4)
        return self.evaluate(METRICS_JS)

    def seed(self):
        payload = json.dumps({"tasks": SEED_TASKS, "categories": SEED_CATEGORIES}, ensure_ascii=False)
        script = "localStorage.setItem('mahami.tasks', %s);localStorage.setItem('mahami.categories', %s);'seeded'" % (
            json.dumps(json.dumps(SEED_TASKS, ensure_ascii=False)),
            json.dumps(json.dumps(SEED_CATEGORIES, ensure_ascii=False)),
        )
        self.evaluate(script)
        self.call("Page.reload", {"ignoreCache": True})
        time.sleep(0.3)
        self.wait_ready()
        state = self.evaluate(STATE_JS)
        if len(state["tasks"]) != 3 or len(state["categories"]) != 3:
            raise RuntimeError("seed failed: %s" % json.dumps(state, ensure_ascii=False))
        return payload

    def screenshot(self, path, height):
        data = self.call("Page.captureScreenshot", {
            "format": "png", "fromSurface": True, "captureBeyondViewport": True,
        })["data"]
        with open(path, "wb") as handle:
            handle.write(base64.b64decode(data))
        with open(path, "rb") as handle:
            header = handle.read(8)
        if header != b"\x89PNG\r\n\x1a\n":
            raise RuntimeError("screenshot is not a PNG: %s" % path)

    def rect(self, selector):
        return self.evaluate("""(() => { const e = document.querySelector(%s); if (!e) return null;
          const r = e.getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height}; })()""" % json.dumps(selector))

    def click(self, selector):
        self.evaluate("document.querySelector(%s).scrollIntoView({block: 'center'})" % json.dumps(selector))
        time.sleep(0.1)
        r = self.rect(selector)
        if not r or r["w"] == 0 or r["h"] == 0:
            raise RuntimeError("control not clickable: %s" % selector)
        for kind in ("mousePressed", "mouseReleased"):
            self.call("Input.dispatchMouseEvent", {
                "type": kind, "x": r["x"], "y": r["y"], "button": "left", "clickCount": 1,
            })
        time.sleep(0.15)

    def type_text(self, text):
        self.call("Input.insertText", {"text": text})
        time.sleep(0.15)

    def key(self, key, code=None, vk=0, text=None):
        common = {"key": key, "code": code or key, "windowsVirtualKeyCode": vk, "nativeVirtualKeyCode": vk}
        down = dict(common, type="keyDown")
        if text is not None:
            down["text"] = text
            down["unmodifiedText"] = text
        self.call("Input.dispatchKeyEvent", down)
        self.call("Input.dispatchKeyEvent", dict(common, type="keyUp"))
        time.sleep(0.12)

    def select_next(self, selector):
        self.click(selector)
        self.key("ArrowDown", "ArrowDown", 40)
        self.key("Enter", "Enter", 13, "\r")
        time.sleep(0.15)

    def state(self):
        return self.evaluate(STATE_JS)

    def close(self):
        if self.ws:
            self.ws.close()
        self.proc.terminate()
        try:
            self.proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.proc.kill()


def check(condition, label, results, detail=""):
    results.append(("PASS" if condition else "FAIL", label, detail))


def state_sweep(browser, width):
    states = []
    browser.click("#task-list .task-item:first-child .task-edit")
    states.append(("edit", browser.metrics(width, 900)))
    browser.seed()
    browser.click("#task-search")
    browser.type_text("AAAAAAAA")
    states.append(("search", browser.metrics(width, 900)))
    browser.seed()
    browser.select_next("#task-category-filter")
    states.append(("filter", browser.metrics(width, 900)))
    browser.seed()
    for name, metrics in states:
        print("state=%s document=%s counts=%s overflowing=%s clipped=%s overlaps=%s" % (
            name, json.dumps(metrics["document"], ensure_ascii=False),
            json.dumps(metrics["counts"], ensure_ascii=False),
            json.dumps(metrics["overflowing"], ensure_ascii=False),
            json.dumps(metrics["clipped"], ensure_ascii=False),
            json.dumps(metrics["overlaps"], ensure_ascii=False),
        ))
    return states


def interaction_checks(browser, width, results):
    before = browser.state()
    browser.click("#task-title")
    browser.type_text("مهمة مضافة من فحص 36")
    browser.click("#task-submit")
    after_add = browser.state()
    check(len(after_add["tasks"]) == len(before["tasks"]) + 1 and any("فحص 36" in t for t in after_add["titles"]),
          "%dpx add task through the form" % width, results,
          "tasks %d -> %d" % (len(before["tasks"]), len(after_add["tasks"])))

    browser.select_next("#task-category-filter")
    filtered = browser.state()
    check(filtered["categoryFilter"] != "" and filtered["shown"] < after_add["shown"],
          "%dpx category filter narrows the list" % width, results,
          "value=%s shown=%d" % (filtered["categoryFilter"], filtered["shown"]))

    browser.click("#task-filters-clear")
    cleared = browser.state()
    check(cleared["categoryFilter"] == "" and cleared["shown"] == len(cleared["tasks"]),
          "%dpx clear filters restores the list" % width, results,
          "shown=%d" % cleared["shown"])

    browser.click("#task-search")
    browser.type_text("تخطيط")
    searched = browser.state()
    check(searched["search"] == "تخطيط" and searched["shown"] == 1,
          "%dpx search narrows to one matching task" % width, results,
          "shown=%d" % searched["shown"])

    first_title = searched["titles"][0]
    browser.click("#task-list .task-item:first-child .task-edit")
    editing = browser.state()
    check(editing["heading"] == "تعديل مهمة" and editing["titleValue"] == first_title,
          "%dpx edit enters form-edit mode with the title loaded" % width, results,
          editing["titleValue"][:30])
    browser.click("#task-title")
    browser.key("End", "End", 35)
    browser.type_text(" معدّلة")
    browser.click("#task-submit")
    edited = browser.state()
    check(any(t.startswith(first_title) and t.endswith("معدّلة") for t in edited["titles"]),
          "%dpx saving an edit updates the visible task" % width, results)

    browser.click("#task-filters-clear")
    browser.click("#task-list .task-item:first-child .task-delete")
    deleted = browser.state()
    check(len(deleted["tasks"]) == len(edited["tasks"]) - 1,
          "%dpx delete removes a task" % width, results,
          "tasks %d -> %d" % (len(edited["tasks"]), len(deleted["tasks"])))

    final_metrics = browser.metrics(width, 900)
    check(not final_metrics["document"]["horizontalScroll"],
          "%dpx no document-level horizontal scroll after interaction" % width, results,
          json.dumps(final_metrics["document"], ensure_ascii=False))
    return final_metrics


def main():
    phase = sys.argv[1] if len(sys.argv) > 1 else "after"
    if phase not in ("baseline", "after"):
        raise SystemExit("usage: browser-36-check.py baseline|after")
    results = []
    for width in (360, 768):
        browser = Browser(width)
        try:
            browser.connect()
            browser.seed()
            metrics = browser.metrics(width, 900)
            name = "responsive-%s-%d.png" % (phase, width)
            browser.screenshot(os.path.join(TEST, name), metrics["pageHeight"])
            print("=== %s %dpx ===" % (phase, width))
            print("viewport=%s" % json.dumps(metrics["viewport"], ensure_ascii=False))
            print("document=%s" % json.dumps(metrics["document"], ensure_ascii=False))
            print("body=%s" % json.dumps(metrics["body"], ensure_ascii=False))
            print("counts=%s" % json.dumps(metrics["counts"], ensure_ascii=False))
            print("pageHeight=%s" % metrics["pageHeight"])
            print("overflowing=%s" % json.dumps(metrics["overflowing"], ensure_ascii=False))
            print("clipped=%s" % json.dumps(metrics["clipped"], ensure_ascii=False))
            print("overlaps=%s" % json.dumps(metrics["overlaps"], ensure_ascii=False))
            print("screenshot=%s" % name)
            state_sweep(browser, width)
            if phase == "after":
                final = interaction_checks(browser, width, results)
                print("after-interaction-document=%s" % json.dumps(final["document"], ensure_ascii=False))
                print("after-interaction-overflowing=%s" % json.dumps(final["overflowing"], ensure_ascii=False))
        finally:
            browser.close()
    if phase == "after":
        print("=== interaction checks ===")
        for status, label, detail in results:
            print("%s %s %s" % (status, label, detail))
        print("total=%d pass=%d fail=%d" % (
            len(results), sum(1 for r in results if r[0] == "PASS"),
            sum(1 for r in results if r[0] == "FAIL")))


if __name__ == "__main__":
    main()
