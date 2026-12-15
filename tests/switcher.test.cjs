const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { JSDOM } = require("jsdom");
const manifest = require("../manifest.json");

for (const full of [false, true]) {
  test(full ? "No submission if the last seat disappears" : "Confirm a transfer from the integrated FAP panel", async t => {
    const dom = new JSDOM('<select data-field-name="termId"><option value="fall">Fall 2026</option></select>', {
      runScripts: "outside-only", url: "https://fap.fpt.edu.vn/Report/Transcript"
    });
    const w = dom.window;
    const observers = [];
    w.MutationObserver = class extends w.MutationObserver {
      constructor(callback) {
        super(callback);
        observers.push(this);
      }
    };
    t.after(() => {
      observers.forEach(observer => observer.disconnect());
      w.close();
    });
    w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    w.HTMLElement.prototype.scrollIntoView = () => {};
    w.CSS ??= {};
    w.CSS.escape ??= s => s;
    const tick = () => new Promise(resolve => setImmediate(resolve));
    let toggle;
    w.chrome = {
      storage: { local: { get: (_, cb) => cb({}), set: (_, cb) => cb() } },
      runtime: { onMessage: { addListener: listener => { toggle = listener; } } }
    };
    let checks = 0;
    const posts = [];
    w.fetch = async (path, options) => {
      assert.equal(options.mode, "same-origin");
      const url = new URL(path, w.location.href);
      assert.equal(url.origin, w.location.origin);
      if (options.method === "POST") {
        posts.push(new URLSearchParams(options.body));
        return new Response('sessionStorage.setItem("toast_type", "success")');
      }
      if (path.includes("/Create")) return new Response(
        '<form id="test-create-app-form"><input name="__RequestVerificationToken" value="token"><input name="Mssv" value="student"></form>'
      );
      if (path.includes("/StudentClasses")) return new Response("", { status: 500 });
      if (path.includes("/Report/Attendance")) return new Response('<select id="attendance-report-course"></select>');
      if (path.includes("Terms")) {
        const terms = [
          {value:"term", label:"Fall 2027"},
          {value:"summer", label:"Summer2027"},
          {value:"spring", label:"Spring 2027"},
          {value:"fall", label:"Fall 2026", isDefault:true}
        ];
        return Response.json([{value:"", label:"Chọn kỳ"}, ...(full ? terms.reverse() : terms)]);
      }
      if (path.includes("PlacedSubjects")) return Response.json([{value:"subject",label:"PRF192 - Programming"}]);
      assert.ok(["term", "fall"].includes(url.searchParams.get("termId")));
      checks++;
      return Response.json(full && checks > 1 ? [] : [
        {value:"course", label:"SE1234 - Fall2027", description:"Monday: Slot: 2"},
        {value:"old", label:"SE9999 - Fall2026", description:"Tuesday: Slot: 3"}
      ]);
    };
    for (const file of manifest.content_scripts[0].js) w.eval(fs.readFileSync(file, "utf8"));
    await tick();
    const panel = w.document.querySelector("#fap-quick-class-switcher-host").shadowRoot;
    assert.equal(checks, 0);
    toggle({type:"FAP_SWITCHER_TOGGLE"}, {}, () => {});
    await tick();
    assert.equal(panel.querySelectorAll(".option-main").length, 1, panel.querySelector("dialog").textContent);
    const term = panel.querySelector('select[aria-label="Học kỳ"]');
    assert.equal(term.value, "term", "Choose the latest year and season regardless of FAP defaults and order");
    assert.match(panel.querySelector(".option-main").textContent, /T2 slot 2/);
    panel.querySelector('[data-fk^="go-"]').click();
    assert.equal(posts.length, 0);
    panel.querySelector('[data-fk^="send-"]').click();
    await tick();
    assert.ok(checks >= 2);
    assert.equal(posts.length, full ? 0 : 1);
    if (!full) {
      assert.deepEqual(JSON.parse(posts[0].get("FormData")), {termId:"term",subjectId:"subject",courseId:"course"});
      assert.equal(posts[0].get("__RequestVerificationToken"), "token");
      assert.match(panel.querySelector("dialog").textContent, /Đã gửi đơn/);
      assert.equal(term.options.length, 4);
      term.value = "fall";
      term.dispatchEvent(new w.Event("change"));
      await tick();
      assert.equal(term.value, "fall");
      assert.equal(panel.querySelectorAll(".option-main").length, 1);
      assert.match(panel.querySelector(".option-main").textContent, /SE9999/);
    }
  });
}

test("Submit verdict trusts positive evidence over scraped page markup", () => {
  const { analyzeSubmitResponse } = require("../switcher/schedule_parser.js");
  const staticAlert = '<div class="alert alert-danger">Lưu ý khi nộp đơn</div>';
  const base = { status: 200, url: "https://fap.fpt.edu.vn/Application/Create" };
  const toast = type => `<script>sessionStorage.setItem("toast_type", "${type}")</script>`;

  assert.equal(analyzeSubmitResponse({ ...base, htmlText: staticAlert + toast("success") }).ok, true);
  assert.equal(
    analyzeSubmitResponse({ ...base, htmlText: staticAlert, courseStillOpenAfter: false, movedIntoTarget: true }).ok,
    true
  );
  assert.equal(
    analyzeSubmitResponse({ ...base, htmlText: "", courseStillOpenAfter: false }).reasonType,
    "CLASS_FULL"
  );
  assert.equal(
    analyzeSubmitResponse({ ...base, htmlText: toast("error"), movedIntoTarget: true }).ok,
    false
  );
});
