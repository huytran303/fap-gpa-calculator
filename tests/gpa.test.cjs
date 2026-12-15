const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");

const source = readFileSync(require.resolve("../content.js"), "utf8");
const { parseCredits, statusOf, isGraduationCourse, computePrediction } = require("../content.js");

const headers = ["STT", "KỲ", "HỌC KỲ", "MÃ MÔN", "TIÊN QUYẾT", "MÔN THAY THẾ", "TÊN MÔN", "TÍN CHỈ", "ĐIỂM", "TRẠNG THÁI"];
const settle = () => new Promise((resolve) => setImmediate(resolve));
const row = (code, { name = `Course ${code}`, grade = "-", passed = false, status = passed ? "Đạt" : "Đang học",
  credit = "3", term = "1", semester = "Fall2026", replaced = "-", badge = passed ? "bg-success" : "bg-info" } = {}) =>
  `<tr><td>1</td><td>${term}</td><td>${semester}</td><td>${code}</td><td>-</td><td>${replaced}</td><td>${name}</td><td>${credit}</td><td>${grade}</td><td><span class="${badge}">${status}</span></td></tr>`;
const sheet = (body, title = "") =>
  `<div class="card">${title && `<h5 class="card-header">${title}</h5>`}<table class="fap-sheet"><thead><tr>${headers.map((label) => `<th>${label}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
const done100 = row("DONE101", { grade: "8.0", passed: true, credit: "100" });
const elective = (options) => row("SE_GRA_ELE", {
  name: "Graduation Elective - Software Engineering", credit: "10", term: "9", semester: "-", status: "-", ...options,
});

async function mount(t, html, stored = {}, storage = {}) {
  const dom = new JSDOM(html, { runScripts: "outside-only" });
  const observers = [];
  let observed = 0;
  dom.window.MutationObserver = class extends dom.window.MutationObserver {
    constructor(callback) {
      super((...args) => {
        observed++;
        callback(...args);
      });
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
    ...storage,
  } } };
  dom.window.eval(source);
  await settle();
  dom.window.observed = () => observed;
  return dom.window;
}

// Objects created inside the jsdom realm have another Object prototype.
const plain = (value) => JSON.parse(JSON.stringify(value));
const ids = (doc) => [...doc.querySelectorAll("input[data-code]")].map((input) => input.dataset.code);
const expectedGpa = (doc) => doc.querySelector("#gpa-expected .fs-3").textContent;
const currentGpa = (doc) => doc.querySelector("#gpa-summary h4 .text-primary").textContent;
const item = (doc, id) => [...doc.querySelectorAll("#gpa-pending [data-row]")].find((li) => li.dataset.row === id);
function enter(window, selector, value, type = "input") {
  const input = typeof selector === "string" ? window.document.querySelector(selector) : selector;
  assert.ok(input, `Missing input: ${selector}`);
  input.value = value;
  input.dispatchEvent(new window.Event(type, { bubbles: true }));
}
function addManual(window, fields) {
  const { document } = window;
  document.querySelector("[data-add-manual]").click();
  for (const [name, value] of Object.entries(fields)) {
    document.querySelector(`#gpa-manual-form [name="${name}"]`).value = value;
  }
  document.querySelector("[data-save-manual]").click();
  return document.querySelector("#gpa-manual-form [data-form-error]").textContent;
}
const manualId = (doc) => ids(doc).find((id) => id.startsWith("manual:"));

test("parseCredits reads numbers with units and keeps unknown apart from zero", () => {
  for (const [text, credits] of [["10", 10], ["10 TC", 10], ["10 credits", 10], ["10 tín chỉ", 10], ["10.0", 10],
    ["10,0", 10], [" 2,5 TC ", 2.5], ["0", 0]]) {
    assert.equal(parseCredits(text), credits, text);
  }
  for (const text of ["-", "", "  ", null, undefined, "SEP490", "N/A", "-3", "10 20"]) {
    assert.equal(parseCredits(text), null, String(text));
  }
});

test("statusOf reads the wording before the badge colour", () => {
  for (const [text, status] of [["Passed", "passed"], ["Đạt", "passed"], ["Not Passed", "failed"], ["Không đạt", "failed"],
    ["Chưa đạt", "failed"], ["Studying", "studying"], ["Đang học", "studying"], ["Not started", "notstarted"],
    ["Chưa bắt đầu", "notstarted"], ["Exempted", "exempt"], ["Miễn", "exempt"], ["Not Grade", "none"], ["N/A", "none"],
    ["-", "none"], ["", "none"]]) {
    assert.equal(statusOf(text), status, text);
  }
  assert.equal(statusOf("Đang học", "badge bg-success"), "studying");
  assert.equal(statusOf("OK", "badge bg-success"), "passed");
});

test("graduation courses are recognised by several signals, not by any 'Project'", () => {
  for (const course of [
    { code: "SE_GRA_ELE", name: "Graduation Elective - Software Engineering" },
    { code: "SEP490", name: "Capstone Project" },
    { code: "AI_GRA_ELE", name: "" },
    { code: "MKT491", name: "Graduation Thesis" },
    { code: "GDT490", name: "Đồ án tốt nghiệp" },
    { code: "", name: "Khóa luận tốt nghiệp" },
    { code: "BIT499", name: "Final Year Project" },
  ]) assert.equal(isGraduationCourse(course), true, JSON.stringify(course));
  for (const course of [
    { code: "SWP391", name: "Software development project" },
    { code: "PRJ301", name: "Java Web Application Development" },
    { code: "GRAPH101", name: "Graph theory" },
    { code: "OJT202", name: "Thực tập tốt nghiệp" },
  ]) assert.equal(isGraduationCourse(course), false, JSON.stringify(course));
});

test("computePrediction: 100 credits at 8.0 plus a 10-credit project", () => {
  const current = { credits: 100, points: 800 };
  const filled = computePrediction(current, [{ credit: 10, grade: 9 }], NaN);
  assert.equal(filled.gpa.toFixed(2), "8.09");
  assert.ok(Math.abs(filled.gpa - 890 / 110) < 1e-12);
  const open = computePrediction(current, [{ credit: 10, grade: undefined }], 8.1);
  assert.equal(open.need.toFixed(2), "9.10");
  assert.equal(open.remaining, 10);
  assert.equal(open.gpa, 8);
  // Nothing accumulated and nothing to fill in: never NaN or Infinity.
  const empty = computePrediction({ credits: 0, points: 0 }, [], 8);
  assert.deepEqual([empty.gpa, empty.currentGpa, empty.need, empty.max], [0, 0, null, null]);
  // A typed 0 is a grade, not "missing".
  assert.equal(computePrediction(current, [{ credit: 10, grade: 0 }], NaN).gpa.toFixed(2), "7.27");
});

test("SE_GRA_ELE with status '-' is listed first and drives expected and target GPA", async (t) => {
  const window = await mount(t, sheet(done100 + row("PRN221") + elective()));
  const { document } = window;
  assert.deepEqual(ids(document), ["SE_GRA_ELE", "PRN221"]);
  assert.match(item(document, "SE_GRA_ELE").textContent, /10 TC/);
  assert.match(item(document, "SE_GRA_ELE").textContent, /Tốt nghiệp/);
  assert.equal(document.querySelector("#gpa-pending").style.maxHeight, "", "A short list is not clipped");
  assert.match(document.querySelector("#gpa-pending-stats").textContent, /2 môn chưa hoàn thành · 13 TC dự kiến · đã nhập điểm 0\/2/);

  document.querySelector(".gpa-col input[data-exclude-code='PRN221']").click();
  enter(window, "#gpa-target", "8.1");
  assert.match(document.querySelector("#gpa-predict").textContent, /Cần trung bình 9\.10 cho 10 TC/);
  enter(window, '[data-code="SE_GRA_ELE"]', "9.0");
  assert.equal(expectedGpa(document), "8.09");
  assert.equal(currentGpa(document), "8.00");
});

test("graduation courses with other codes, without a code, and SEP490 without a grade are listed", async (t) => {
  const noCode = row("", { name: "Graduation Elective", credit: "10 credits", status: "", semester: "-" });
  const { document } = await mount(t, sheet(
    row("PRN221") + row("SEP490", { name: "Capstone Project", credit: "10 TC", status: "Not started" }) +
    row("MKT491", { name: "Khóa luận tốt nghiệp", credit: "10 tín chỉ", status: "-" }) + noCode
  ));
  assert.deepEqual(ids(document), ["SEP490", "MKT491", "name:graduation elective", "PRN221"]);
  for (const id of ids(document).slice(0, 3)) assert.match(item(document, id).textContent, /10 TC.*Tốt nghiệp/s);
});

test("zero credits are hidden; unknown credits are shown, warned about and fixable", async (t) => {
  const stored = {};
  const window = await mount(t, sheet(
    done100 + row("ZERO101", { credit: "0" }) + elective({ credit: "-" }) + row("ZERODONE", { credit: "0", grade: "9", passed: true })
  ), stored);
  const { document } = window;
  assert.deepEqual(ids(document), ["SE_GRA_ELE"]);
  assert.match(item(document, "SE_GRA_ELE").textContent, /\? TC.*Thiếu tín chỉ/s);
  enter(window, '[data-code="SE_GRA_ELE"]', "9");
  assert.equal(expectedGpa(document), "8.00", "A course without credits is not counted");
  assert.match(document.querySelector("#gpa-expected").textContent, /Kết quả chưa đầy đủ: 1 môn thiếu tín chỉ/);
  assert.equal(currentGpa(document), "8.00");

  enter(window, "[data-credit]", "abc", "change");
  assert.equal(expectedGpa(document), "8.00");
  enter(window, "[data-credit]", "10", "change");
  assert.equal(expectedGpa(document), "8.09");
  assert.doesNotMatch(document.querySelector("#gpa-expected").textContent, /chưa đầy đủ/);
  assert.deepEqual(plain(stored.courseOverrides), { SE_GRA_ELE: { credit: 10 } });
});

test("merged cells: code spanning optional columns, rowspan terms, headings and totals", async (t) => {
  const spanCode = elective().replace("<td>SE_GRA_ELE</td><td>-</td><td>-</td>", '<td colspan="3">SE_GRA_ELE</td>');
  const first = row("FIRST101").replace("<td>1</td><td>Fall2026</td>", '<td rowspan="2">1</td><td rowspan="2">Fall2026</td>');
  const second = row("SEP490", { name: "Capstone Project", credit: "10" }).replace("<td>1</td><td>Fall2026</td>", "");
  const { document } = await mount(t, sheet(
    '<tr><td colspan="10">Graduation Elective - Software Engineering</td></tr>' + first + second +
    '<tr><td colspan="7">Tổng</td><td>13</td><td colspan="2"></td></tr>' +
    '<tr><td>9</td><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td>Ghi chú: xem quy chế</td><td>-</td><td>-</td><td>-</td></tr>'
  ) + sheet(spanCode));
  assert.deepEqual(ids(document), ["SEP490", "SE_GRA_ELE", "FIRST101"]);
});

test("reads every transcript table, keeps out-of-curriculum courses out, never counts a row twice", async (t) => {
  const passed = row("PRF192", { grade: "8", passed: true });
  const window = await mount(t,
    sheet("<tr><td>Other report</td></tr>").replace(/<thead>.*<\/thead>/, "<thead><tr><th>Other</th></tr></thead>") +
    sheet(passed + row("PRN221")) +
    sheet(passed + elective(), "Graduation") +
    sheet(row("EXT101", { grade: "10", passed: true }) + row("EXT102"), "Môn ngoài chương trình")
  );
  const { document } = window;
  assert.deepEqual(ids(document), ["SE_GRA_ELE", "PRN221", "EXT102"]);
  assert.equal(currentGpa(document), "8.00");
  assert.match(document.querySelector("#gpa-summary h4").textContent, /3 tín chỉ, 1 môn/);
  assert.equal(document.querySelectorAll("#gpa-summary").length, 1);
  assert.equal(document.querySelectorAll("thead .gpa-col").length, 3);
  assert.equal(document.querySelectorAll(".gpa-col input:disabled").length, 1);

  enter(window, '[data-code="EXT102"]', "10");
  assert.equal(expectedGpa(document), "8.00", "Out-of-curriculum courses wait for the user's tick");
  document.querySelector(".gpa-col input[data-exclude-code='EXT101']").click();
  assert.equal(currentGpa(document), "9.00");
});

test("courses sharing a stand-in code stay separate; retakes collapse into one entry", async (t) => {
  const window = await mount(t, sheet(
    row("SE_ELE", { name: "Elective 1", status: "-" }) + row("SE_ELE", { name: "Elective 2", status: "-" }) +
    elective() + elective({ term: "9" }) +
    row("RETRY101", { grade: "3", status: "Not Passed", badge: "" }) + row("RETRY101", { status: "Studying", badge: "" }) +
    row("FAILED101", { grade: "0", status: "Failed", badge: "bg-danger" })
  ));
  assert.deepEqual(ids(window.document), ["SE_GRA_ELE", "SE_GRA_ELE#2", "SE_ELE", "SE_ELE|elective 2", "RETRY101", "FAILED101"]);
  enter(window, '[data-code="SE_ELE"]', "10");
  enter(window, '[data-code="SE_ELE|elective 2"]', "6");
  assert.equal(expectedGpa(window.document), "8.00");
});

test("finished, exempted and non-GPA courses are not predicted; text status works without badge classes", async (t) => {
  const window = await mount(t, sheet(
    row("DONE101", { grade: "8", status: "Passed", badge: "" }) +
    row("EXEMPT101", { status: "Miễn", badge: "" }) + row("EXEMPT102", { grade: "10", status: "Exempted", badge: "" }) +
    row("VOV114", { grade: "10", status: "Passed", badge: "" }) + row("VOV124") + row("NOGRADE101", { status: "Not Grade", badge: "" })
  ));
  const { document } = window;
  assert.deepEqual(ids(document), ["VOV124", "NOGRADE101"]);
  assert.equal(currentGpa(document), "8.00");
  enter(window, '[data-code="VOV124"]', "10");
  assert.equal(expectedGpa(document), "8.00");
  assert.equal(item(document, "VOV124").style.opacity, "0.5");
});

test("a stand-in is not counted next to the real graduation course or its replacement", async (t) => {
  const window = await mount(t, sheet(
    done100 + elective() + row("SEP490", { name: "Capstone Project", credit: "10" }) +
    row("SE_ELE", { name: "Elective 1", status: "-", replaced: "PRM392" }) + row("PRM392")
  ));
  const { document } = window;
  assert.match(item(document, "SE_GRA_ELE").textContent, /Có thể trùng với SEP490/);
  assert.match(item(document, "SE_ELE").textContent, /Đã có PRM392 thay thế/);
  for (const id of ids(document)) enter(window, `[data-code="${id}"]`, "10");
  // 100 credits at 8 plus SEP490 (10) and PRM392 (3) at 10, the two stand-ins left out.
  assert.equal(expectedGpa(document), (930 / 113).toFixed(2));
  item(document, "SE_GRA_ELE").querySelector("[data-separate]").click();
  assert.equal(expectedGpa(document), (1030 / 123).toFixed(2));
});

test("expected grades accept 0 and 10 and reject values outside 0-10", async (t) => {
  const window = await mount(t, sheet(row("DONE101", { grade: "8", passed: true }) + row("BUS101")));
  const { document } = window;
  const input = document.querySelector('[data-code="BUS101"]');
  for (const [value, gpa, invalid] of [["0", "4.00", false], ["10", "9.00", false], ["10.5", "8.00", true],
    ["-1", "8.00", true], ["7.5", "7.75", false], ["", "8.00", false]]) {
    enter(window, input, value);
    assert.equal(expectedGpa(document), gpa, `grade ${value}`);
    assert.equal(input.classList.contains("is-invalid"), invalid, `grade ${value}`);
  }
  assert.doesNotMatch(document.querySelector(".card-body").textContent, /NaN|Infinity/);
});

test("target GPA: unreachable, reachable, nothing left, and no credits at all", async (t) => {
  const window = await mount(t, sheet(done100 + elective()));
  const { document } = window;
  const predict = () => document.querySelector("#gpa-predict").textContent;
  enter(window, "#gpa-target", "9");
  assert.match(predict(), /Không thể đạt 9\.00.*tối đa là 8\.18/);
  enter(window, "#gpa-target", "7");
  assert.match(predict(), /Chắc chắn đạt 7\.00/);
  enter(window, '[data-code="SE_GRA_ELE"]', "9");
  enter(window, "#gpa-target", "8.05");
  assert.match(predict(), /bạn đạt mục tiêu 8\.05/);

  const finished = await mount(t, sheet(done100));
  assert.match(finished.document.querySelector("#gpa-pending").textContent, /Không có môn chưa hoàn thành/);
  enter(finished, "#gpa-target", "9");
  assert.match(finished.document.querySelector("#gpa-predict").textContent, /chưa đạt mục tiêu 9\.00/);
  assert.equal(finished.document.querySelector("#gpa-pending-stats").textContent, "");

  const fresh = await mount(t, sheet(row("BUS101")));
  assert.equal(currentGpa(fresh.document), "0.00");
  assert.equal(expectedGpa(fresh.document), "0.00");
  enter(fresh, "#gpa-target", "8");
  assert.match(fresh.document.querySelector("#gpa-predict").textContent, /Cần trung bình 8\.00 cho 3 TC/);
  assert.doesNotMatch(fresh.document.querySelector(".card-body").textContent, /NaN|Infinity/);
});

test("a manual course is validated, saved, edited and deleted without touching the current GPA", async (t) => {
  const stored = {};
  const window = await mount(t, sheet(done100), stored);
  const { document } = window;
  assert.match(addManual(window, { code: "", name: "", credit: "10" }), /mã môn hoặc tên môn/);
  assert.match(addManual(window, { code: "SEP490", credit: "0" }), /tín chỉ/);
  assert.match(addManual(window, { code: "SEP490", credit: "-2" }), /tín chỉ/);
  assert.match(addManual(window, { code: "SEP490", credit: "10", grade: "11" }), /0 đến 10/);
  assert.deepEqual(ids(document), []);
  assert.equal(addManual(window, { code: "SEP490", name: "Capstone Project", credit: "10", grade: "9.0", term: "9" }), "");

  const id = manualId(document);
  assert.match(item(document, id).textContent, /SEP490.*10 TC.*Thêm thủ công/s);
  assert.equal(document.querySelector("#gpa-manual-form").hidden, true);
  assert.equal(expectedGpa(document), "8.09");
  assert.equal(currentGpa(document), "8.00");
  assert.match(document.querySelector("#gpa-summary h4").textContent, /100 tín chỉ, 1 môn/);
  assert.equal(stored.manualCourses.length, 1);

  // Clearing the grade turns it into a "what do I need" course.
  enter(window, `[data-code="${id}"]`, "");
  enter(window, "#gpa-target", "8.1");
  assert.match(document.querySelector("#gpa-predict").textContent, /Cần trung bình 9\.10 cho 10 TC/);

  item(document, id).querySelector("[data-edit-manual]").click();
  assert.equal(document.querySelector('#gpa-manual-form [name="code"]').value, "SEP490");
  document.querySelector('#gpa-manual-form [name="credit"]').value = "20";
  document.querySelector('#gpa-manual-form [name="grade"]').value = "9";
  document.querySelector('#gpa-manual-form [name="counted"]').checked = false;
  document.querySelector("[data-save-manual]").click();
  assert.deepEqual(ids(document), [id]);
  assert.equal(expectedGpa(document), "8.00", "Unticked manual course is shown but not counted");
  assert.equal(stored.manualCourses[0].credit, 20);

  item(document, id).querySelector("[data-delete-manual]").click();
  assert.deepEqual(ids(document), []);
  assert.deepEqual(plain(stored.manualCourses), []);
  assert.equal(expectedGpa(document), "8.00");
});

test("a manual course that duplicates the transcript is flagged, not double counted, and can be merged", async (t) => {
  const window = await mount(t, sheet(done100 + row("PRN221")));
  const { document } = window;
  addManual(window, { code: "prn221", name: "C# again", credit: "3", grade: "10" });
  addManual(window, { code: "DONE101", name: "Finished", credit: "3", grade: "10" });
  const [dupId, doneId] = ids(document).filter((id) => id.startsWith("manual:"));
  assert.match(item(document, dupId).textContent, /prn221 đã có trên bảng điểm/);
  assert.match(item(document, doneId).textContent, /đã hoàn thành trên bảng điểm/);
  assert.equal(expectedGpa(document), "8.00");
  assert.match(document.querySelector("#gpa-pending-stats").textContent, /3 môn chưa hoàn thành · 3 TC dự kiến/);

  item(document, dupId).querySelector("[data-merge]").click();
  assert.deepEqual(ids(document).filter((id) => !id.startsWith("manual:")), ["PRN221"]);
  assert.equal(document.querySelector('[data-code="PRN221"]').value, "10", "The typed grade moves to the official course");
  assert.equal(expectedGpa(document), (830 / 103).toFixed(2));
});

test("a manual graduation course next to a stand-in warns and is counted once", async (t) => {
  const window = await mount(t, sheet(done100 + elective()));
  const { document } = window;
  addManual(window, { code: "SEP490", name: "Capstone Project", credit: "10", grade: "9" });
  const id = manualId(document);
  assert.match(item(document, id).textContent, /Có thể trùng với SE_GRA_ELE/);
  enter(window, "#gpa-target", "8.1");
  assert.match(document.querySelector("#gpa-predict").textContent, /Cần trung bình 9\.10 cho 10 TC/, "Only the stand-in's 10 credits remain");
  item(document, id).querySelector("[data-merge]").click();
  assert.deepEqual(ids(document), ["SE_GRA_ELE"]);
  assert.equal(expectedGpa(document), "8.09");
});

test("the official course appearing later can replace the manual one and keep its grade", async (t) => {
  const stored = {};
  const first = await mount(t, sheet(done100), stored);
  addManual(first, { code: "SEP490", name: "Capstone Project", credit: "10", grade: "9" });
  const second = await mount(t, sheet(done100 + row("SEP490", { name: "Capstone Project", credit: "10" })), stored);
  const id = manualId(second.document);
  assert.match(item(second.document, id).textContent, /SEP490 đã có trên bảng điểm/);
  assert.equal(expectedGpa(second.document), "8.00");
  item(second.document, id).querySelector("[data-merge]").click();
  assert.deepEqual(ids(second.document), ["SEP490"]);
  assert.equal(expectedGpa(second.document), "8.09");
  assert.deepEqual(plain(stored.manualCourses), []);
});

test("long lists collapse behind a toggle; short lists show in full", async (t) => {
  const many = Array.from({ length: 9 }, (_unused, i) => row(`BUS10${i}`, { name: "A very long course name ".repeat(6) })).join("");
  const { document } = await mount(t, sheet(many + elective()));
  const list = document.querySelector("#gpa-pending");
  const toggle = document.querySelector("[data-toggle-list]");
  assert.equal(ids(document)[0], "SE_GRA_ELE", "The graduation course is visible without scrolling");
  assert.equal(list.style.maxHeight, "320px");
  assert.equal(toggle.textContent, "Xem tất cả 10 môn");
  toggle.click();
  assert.equal(list.style.maxHeight, "");
  assert.equal(toggle.textContent, "Thu gọn");
  assert.match(document.querySelector(".card-body").textContent, /Điểm dự kiến các môn chưa hoàn thành/);
  assert.ok(document.querySelector("[data-add-manual]"));
});

test("typing keeps focus and values, and the observer settles instead of looping", async (t) => {
  const window = await mount(t, sheet(done100 + row("BUS101") + row("BUS102")));
  const { document } = window;
  const input = document.querySelector('[data-code="BUS101"]');
  input.focus();
  for (const value of ["9", "9.", "9.5"]) {
    enter(window, input, value);
    await settle();
    assert.equal(document.activeElement, input);
    assert.ok(input.isConnected);
  }
  // A course loaded later rebuilds the list: the typed grade and the focus survive.
  document.querySelector(".fap-sheet tbody").insertAdjacentHTML("beforeend", row("LATE101"));
  await settle();
  assert.deepEqual(ids(document), ["BUS101", "BUS102", "LATE101"]);
  assert.equal(document.activeElement.dataset.code, "BUS101");
  assert.equal(document.activeElement.value, "9.5");

  await settle();
  const quiet = window.observed();
  await settle();
  await settle();
  assert.equal(window.observed(), quiet, "No mutation is produced once the page is idle");
});

test("a transcript table added after load is picked up without a second summary", async (t) => {
  const window = await mount(t, sheet(done100 + row("BUS101")));
  enter(window, '[data-code="BUS101"]', "8");
  window.document.body.insertAdjacentHTML("beforeend", sheet(elective(), "Graduation"));
  await settle();
  await settle();
  assert.deepEqual(ids(window.document), ["SE_GRA_ELE", "BUS101"]);
  assert.equal(window.document.querySelector('[data-code="BUS101"]').value, "8");
  assert.equal(window.document.querySelectorAll("#gpa-summary").length, 1);
});

test("typed grades are written in one batch and survive a reload", async (t) => {
  const stored = {};
  let writes = 0;
  const storage = { set: async (values) => { writes++; Object.assign(stored, values); } };
  const first = await mount(t, sheet(done100 + elective()), stored, storage);
  for (const value of ["9", "9.", "9.0"]) enter(first, '[data-code="SE_GRA_ELE"]', value);
  assert.equal(writes, 0, "Keystrokes are debounced");
  first.dispatchEvent(new first.Event("pagehide"));
  assert.equal(writes, 1);
  assert.deepEqual(plain(stored.expectedGrades), { SE_GRA_ELE: 9 });

  const second = await mount(t, sheet(done100 + elective()), stored);
  assert.equal(second.document.querySelector('[data-code="SE_GRA_ELE"]').value, "9");
  assert.equal(expectedGpa(second.document), "8.09");
});

test("a saved grade for a course that has since been finished no longer affects the GPA", async (t) => {
  const { document } = await mount(t, sheet(row("BUS101", { grade: "6", passed: true })), { expectedGrades: { BUS101: 10 } });
  assert.deepEqual(ids(document), []);
  assert.equal(expectedGpa(document), "6.00");
});

test("data is kept per account; pre-1.2 data goes to one matching account only and is not deleted", async (t) => {
  const who = (email) => `<nav class="navbar">${email}</nav>`;
  const stored = { excludedCodes: ["BUS101"], expectedGrades: { BUS102: 9, GONE101: 5 } };
  const page = sheet(row("BUS101", { grade: "6", passed: true }) + row("BUS102"));

  // An account whose transcript shares nothing with the old data does not inherit it.
  const stranger = await mount(t, who("other@fpt.edu.vn") + sheet(row("MKT101")), stored);
  assert.equal(stranger.document.querySelector('[data-code="MKT101"]').value, "");
  assert.equal(stored.legacyOwner, undefined);

  const owner = await mount(t, who("An.NV@fpt.edu.vn") + page, stored);
  assert.equal(owner.document.querySelector('[data-code="BUS102"]').value, "9");
  assert.equal(currentGpa(owner.document), "0.00", "The saved exclusion still applies");
  assert.equal(stored.legacyOwner, "an.nv@fpt.edu.vn");
  assert.deepEqual(plain(stored["expectedGrades:an.nv@fpt.edu.vn"]), { BUS102: 9, GONE101: 5 });
  assert.deepEqual(plain(stored.expectedGrades), { BUS102: 9, GONE101: 5 }, "Old keys are left in place");
  enter(owner, '[data-code="BUS102"]', "7");
  owner.dispatchEvent(new owner.Event("pagehide"));

  // Switching to another student on the same browser starts clean, even with the same courses.
  const next = await mount(t, who("binh@fpt.edu.vn") + page, stored);
  assert.equal(next.document.querySelector('[data-code="BUS102"]').value, "");
  assert.equal(currentGpa(next.document), "6.00");
  enter(next, '[data-code="BUS102"]', "5");
  next.dispatchEvent(new next.Event("pagehide"));
  assert.deepEqual(plain(stored["expectedGrades:binh@fpt.edu.vn"]), { BUS102: 5 });
  assert.deepEqual(plain(stored["expectedGrades:an.nv@fpt.edu.vn"]), { BUS102: 7, GONE101: 5 });

  const back = await mount(t, who("an.nv@fpt.edu.vn") + page, stored);
  assert.equal(back.document.querySelector('[data-code="BUS102"]').value, "7");
});

test("a failed storage write is reported and does not break the prediction", async (t) => {
  const storage = { set: async () => { throw new Error("QUOTA_BYTES_PER_ITEM quota exceeded"); } };
  const window = await mount(t, sheet(done100 + elective()), {}, storage);
  enter(window, '[data-code="SE_GRA_ELE"]', "9");
  window.dispatchEvent(new window.Event("pagehide"));
  await settle();
  assert.equal(window.document.querySelector("#gpa-store-error").hidden, false);
  assert.equal(expectedGpa(window.document), "8.09");
});
