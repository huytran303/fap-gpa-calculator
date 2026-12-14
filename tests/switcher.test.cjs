const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { JSDOM } = require("jsdom");
const manifest = require("../manifest.json");

for (const full of [false, true]) {
  test(full ? "No submission if the last seat disappears" : "Confirm a transfer from the integrated FAP panel", async t => {
    const dom = new JSDOM("<body></body>", {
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
      if (path.includes("Terms")) return Response.json([{value:"term",label:"Spring2027"}]);
      if (path.includes("PlacedSubjects")) return Response.json([{value:"subject",label:"PRF192 - Programming"}]);
      checks++;
      return Response.json(full && checks > 1 ? [] : [
        {value:"course", label:"SE1234 - Spring2027", description:"Monday: Slot: 2"},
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
    }
  });
}
