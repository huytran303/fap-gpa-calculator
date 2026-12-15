const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");

const source = readFileSync(require.resolve("../content.js"), "utf8");
const headers = ["STT", "KỲ", "HỌC KỲ", "MÃ MÔN", "TIÊN QUYẾT", "MÔN THAY THẾ", "TÊN MÔN", "TÍN CHỈ", "ĐIỂM", "TRẠNG THÁI"];
const settle = () => new Promise((resolve) => setImmediate(resolve));
const row = (code, { grade = "-", passed = false, status = passed ? "Đạt" : "Đang học", credit = "3" } = {}) =>
  `<tr><td>1</td><td>1</td><td>Fall2026</td><td>${code}</td><td>-</td><td>-</td><td>Course ${code}</td><td>${credit}</td><td>${grade}</td><td><span class="${passed ? "bg-success" : "bg-info"}">${status}</span></td></tr>`;
const sheet = (body, labels = headers) => `<div class="card"><table class="fap-sheet"><thead><tr>${labels.map((label) => `<th>${label}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;

async function mount(t, html, stored = {}) {
  const dom = new JSDOM(html, { runScripts: "outside-only" });
  const observers = [];
  dom.window.MutationObserver = class extends dom.window.MutationObserver {
    constructor(callback) {
      super(callback);
      observers.push(this);
    }
  };
  t.after(() => {
    observers.forEach((observer) => observer.disconnect());
    dom.window.close();
  });
  dom.window.Map.groupBy ??= Map.groupBy;
  dom.window.chrome = { storage: { sync: {
    get: async () => stored,
    set: async (values) => Object.assign(stored, values),
  } } };
  dom.window.eval(source);
  await settle();
  return dom.window;
}

const pendingCodes = (doc) => [...doc.querySelectorAll("input[data-code]")].map((input) => input.dataset.code);
function enter(window, selector, value) {
  const input = window.document.querySelector(selector);
  assert.ok(input, `Missing input: ${selector}`);
  input.value = value;
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
}

test("shows unfinished courses once and weights expected grades by credits", async (t) => {
  const window = await mount(t, sheet(
    row("DONE101", { grade: "8,0", passed: true, status: "Đạt" }) +
    row("RETRY101", { grade: "3", status: "Chưa đạt" }) + row("RETRY101") +
    row("PENDING101", { credit: "2" }) + row("VOV114") + row("ZERO101", { credit: "0" })
  ));
  assert.deepEqual(pendingCodes(window.document), ["RETRY101", "PENDING101", "VOV114"]);
  enter(window, '[data-code="RETRY101"]', "9");
  enter(window, '[data-code="PENDING101"]', "7");
  enter(window, '[data-code="VOV114"]', "10");
  assert.equal(window.document.querySelector("#gpa-expected .fs-3").textContent, "8.13");
});

test("retains courses in rows with merged term and semester cells", async (t) => {
  const body = row("FIRST101")
    .replace("<td>1</td><td>Fall2026</td>", '<td rowspan="2">1</td><td rowspan="2">Fall2026</td>') +
    row("SECOND101").replace("<td>1</td><td>Fall2026</td>", "");
  const { document } = await mount(t, sheet(body));
  assert.deepEqual(pendingCodes(document), ["FIRST101", "SECOND101"]);
});

test("reads credits written with a decimal comma", async (t) => {
  const window = await mount(t, sheet(row("DONE101", { grade: "8", passed: true }) + row("ART101", { credit: "2,5" })));
  assert.deepEqual(pendingCodes(window.document), ["ART101"]);
  enter(window, '[data-code="ART101"]', "10");
  assert.equal(window.document.querySelector("#gpa-expected .fs-3").textContent, "8.91");
});

test("finds transcript columns by their headings when optional columns are absent", async (t) => {
  const labels = ["No", "Term", "Semester", "Subject Code", "Subject Name", "Credit", "Grade", "Status"];
  const { document } = await mount(t, sheet(row("BUS101").replace("<td>-</td><td>-</td>", ""), labels));
  assert.deepEqual(pendingCodes(document), ["BUS101"]);
});

test("scans past other fap-sheet tables to find the transcript", async (t) => {
  const { document } = await mount(t, sheet("<tr><td>Other report</td></tr>", ["Other report"]) + sheet(row("BUS101")));
  assert.deepEqual(pendingCodes(document), ["BUS101"]);
});

test("refreshes courses loaded into the existing transcript and keeps entered grades", async (t) => {
  const window = await mount(t, sheet(row("FIRST101")));
  enter(window, '[data-code="FIRST101"]', "8");
  window.document.querySelector(".fap-sheet tbody").insertAdjacentHTML("beforeend", row("LATE101"));
  await settle();
  assert.deepEqual(pendingCodes(window.document), ["FIRST101", "LATE101"]);
  assert.equal(window.document.querySelector('[data-code="FIRST101"]').value, "8");
  assert.equal(window.document.querySelectorAll("#gpa-summary").length, 1);
  assert.equal(window.document.querySelectorAll("tbody .gpa-col").length, 2);
  enter(window, '[data-code="LATE101"]', "10");
  assert.equal(window.document.querySelector("#gpa-expected .fs-3").textContent, "9.00");
});

test("reads grouped headings, colspan cells, and skips section headings", async (t) => {
  const heading = `<thead><tr>${headers.slice(0, 8).map((label) => `<th rowspan="2">${label}</th>`).join("")}<th colspan="2">Kết quả</th></tr><tr><th>ĐIỂM</th><th>TRẠNG THÁI</th></tr></thead>`;
  const html = sheet('<tr><td colspan="10">Chuyên ngành</td></tr>' + row("BUS101").replace("<td>-</td><td>-</td>", '<td colspan="2">-</td>'))
    .replace(/<thead>.*?<\/thead>/, heading);
  const { document } = await mount(t, html);
  assert.deepEqual(pendingCodes(document), ["BUS101"]);
  assert.equal(document.querySelector("thead .gpa-col").rowSpan, 2);
  assert.equal(document.querySelectorAll("tbody .gpa-col").length, 1);
});

test("refreshes a posted grade and removes the completed course from predictions", async (t) => {
  const window = await mount(t, sheet(row("BUS101")));
  enter(window, '[data-code="BUS101"]', "10");
  const cells = window.document.querySelector(".fap-sheet tbody tr").cells;
  cells[9].textContent = "8,5";
  cells[10].firstElementChild.className = "bg-success";
  cells[10].firstElementChild.textContent = "Đạt";
  await settle();
  assert.deepEqual(pendingCodes(window.document), []);
  assert.equal(window.document.querySelector("#gpa-expected .fs-3").textContent, "8.50");
});

test("applies default exclusions to late courses and respects saved custom choices", async (t) => {
  for (const stored of [{}, { excludedCodes: [] }]) {
    const window = await mount(t, sheet(row("BUS101")), stored);
    window.document.querySelector(".fap-sheet tbody").insertAdjacentHTML("beforeend", row("VOV114"));
    await settle();
    enter(window, '[data-code="BUS101"]', "8");
    enter(window, '[data-code="VOV114"]', "10");
    assert.equal(window.document.querySelector("#gpa-expected .fs-3").textContent, stored.excludedCodes ? "9.00" : "8.00");
  }
});

test("reinitializes when FAP replaces the transcript table", async (t) => {
  const window = await mount(t, sheet(row("OLD101")));
  window.document.querySelector(".fap-sheet").closest(".card").outerHTML = sheet(row("NEW101"));
  await settle();
  assert.deepEqual(pendingCodes(window.document), ["NEW101"]);
  assert.equal(window.document.querySelectorAll("#gpa-summary").length, 1);
});

test("exclusion controls use the current course code after an in-place update", async (t) => {
  const stored = {};
  const window = await mount(t, sheet(row("OLD101")), stored);
  window.document.querySelector(".fap-sheet tbody tr").cells[4].textContent = "NEW101";
  await settle();
  assert.deepEqual(pendingCodes(window.document), ["NEW101"]);
  window.document.querySelector(".gpa-col input").click();
  assert.deepEqual([...stored.excludedCodes], ["NEW101"]);
});
