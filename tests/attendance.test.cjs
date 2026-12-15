const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { JSDOM } = require("jsdom");
const manifest = require("../manifest.json");
const Core = require("../switcher/schedule_parser.js");
const Att = require("../switcher/attendance_parser.js");

// ---------- fixtures (made-up student, classes and lecturers) ----------

const VI_DAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const EN_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Rows for every weekday in `times` ({ jsWeekday: "12:50 - 15:10" }) between two dates. */
function weeklyRows(from, to, times, extra = {}) {
  const rows = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86400000) {
    const date = new Date(t);
    const time = times[date.getUTCDay()];
    if (!time) continue;
    const iso = date.toISOString().slice(0, 10);
    rows.push({ iso, time, room: "BE-301", lecturer: "Nguyễn Thị Mẫu", group: "SE1936-NJ", status: "Chưa học", note: "", ...extra });
  }
  return rows;
}

function attendancePage({ terms = [], termId = "", courses = [], courseId = "", rows = null, english = false }) {
  const heads = english
    ? ["No.", "Room", "Date", "Slot", "Lecturer", "Group name", "Attendance status", "Lecturer's comment"]
    : ["STT", "Ngày học", "Slot học", "Phòng", "Giảng viên", "Lớp học", "Trạng thái", "Ghi chú"];
  const dateCell = (r) => {
    const [y, m, d] = r.iso.split("-");
    const name = (english ? EN_DAYS : VI_DAYS)[new Date(`${r.iso}T00:00:00Z`).getUTCDay()];
    return `${name} ${d}/${m}/${y}`;
  };
  const cells = (r, i) =>
    english
      ? [i + 1, r.room, dateCell(r), r.time, r.lecturer, r.group, r.status, r.note]
      : [i + 1, dateCell(r), r.time, r.room, r.lecturer, r.group, r.status, r.note];
  const table =
    rows === null
      ? ""
      : `<table class="table"><thead><tr>${heads.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${rows
          .map((r, i) => `<tr>${cells(r, i).map((c) => `<td><span>${c}</span></td>`).join("")}</tr>`)
          .join("")}</tbody></table>`;
  return `<!doctype html><html><body>
    <table class="layout"><tr><td>Menu</td></tr></table>
    <select id="attendance-report-term">${terms
      .map((t) => `<option value="${t.value}"${t.value === termId ? " selected" : ""}>${t.label}</option>`)
      .join("")}</select>
    <select id="attendance-report-course"><option value="">-- Chọn lớp --</option>${courses
      .map((c) => `<option value="${c.id}"${c.id === courseId ? " selected" : ""}>${c.label}</option>`)
      .join("")}</select>
    ${table}</body></html>`;
}

const doc = (html) => new JSDOM(html).window.document;

const SPRING_COURSES = [
  { id: "c-vnr", label: "History of CPV (VNR202) (SE1936-NJ)" },
  { id: "c-hcm", label: "HCM Ideology (HCM202) (SE1936-NJ)" },
  { id: "c-mln", label: "Scientific socialism (MLN131) (SE1936-NJ)" }
];
const SPRING_ROWS = {
  "c-hcm": weeklyRows("2027-01-04", "2027-02-17", { 1: "12:50 - 15:10", 3: "15:20 - 17:40" }),
  "c-mln": weeklyRows("2027-01-04", "2027-02-17", { 1: "15:20 - 17:40", 3: "12:50 - 15:10" }),
  "c-vnr": weeklyRows("2027-02-22", "2027-03-24", { 1: "12:50 - 15:10", 3: "15:20 - 17:40" })
};

function enrolled(courseId, termId = "sp") {
  const page = attendancePage({ courses: SPRING_COURSES, courseId, rows: SPRING_ROWS[courseId] });
  const course = Att.parseEnrolledCourses(doc(page), termId).find((c) => c.courseId === courseId);
  return Att.buildEnrolledClass(course, Att.parseAttendanceSessions(doc(page)));
}

/** Flat week sessions of merged items, the way the panel feeds them to the clash check. */
function week(items, exceptId) {
  return items
    .filter((item) => item.id !== exceptId)
    .flatMap((item) =>
      item.sessions.map((s) => ({
        ...s,
        slot: s.slot ?? Core.inferSlot(s.time),
        id: item.id,
        kind: item.kind,
        code: item.code,
        isClass: item.kind !== "busy"
      }))
    );
}

// ---------- parser ----------

test("Reads the placed classes from the course dropdown", () => {
  const page = attendancePage({
    courses: [
      ...SPRING_COURSES,
      { id: "c-odd", label: "Writing (Advanced) (ENW492c-1) (SE1936(NJ)_B)" },
      { id: "c-vnr", label: "History of CPV (VNR202) (SE1936-NJ)" }
    ]
  });
  const courses = Att.parseEnrolledCourses(doc(page), "sp");
  assert.equal(courses.length, 4, "placeholder and repeated options are left out");
  assert.deepEqual(courses[0], {
    courseId: "c-vnr",
    subjectName: "History of CPV",
    subjectCode: "VNR202",
    classCode: "SE1936-NJ",
    termId: "sp"
  });
  assert.deepEqual(
    courses.map((c) => [c.subjectCode, c.courseId]),
    [["VNR202", "c-vnr"], ["HCM202", "c-hcm"], ["MLN131", "c-mln"], ["ENW492c-1", "c-odd"]]
  );
  assert.equal(courses[3].classCode, "SE1936(NJ)_B");
  assert.equal(courses[3].subjectName, "Writing (Advanced)");
  assert.equal(Att.parseEnrolledCourses(doc("<p>Lỗi hệ thống</p>"), "sp"), null);
});

test("Reads dates, times, rooms and lecturers from the Vietnamese table", () => {
  const sessions = Att.parseAttendanceSessions(doc(attendancePage({ rows: SPRING_ROWS["c-hcm"] })));
  assert.equal(sessions.length, 14);
  assert.deepEqual(sessions[0], {
    date: "2027-01-04",
    day: "T2",
    slot: null,
    time: "12:50 - 15:10",
    startTime: "12:50",
    endTime: "15:10",
    room: "BE-301",
    lecturer: "Nguyễn Thị Mẫu",
    kind: "class"
  });
  assert.deepEqual([sessions[1].date, sessions[1].day, sessions[1].time], ["2027-01-06", "T4", "15:20 - 17:40"]);
});

test("Finds columns by heading in English and in another order", () => {
  const rows = [
    { iso: "2027-01-05", time: "2_(9:10-10:40)", room: "Online", lecturer: "Tran Van Mau", group: "SE1936", status: "Future", note: "" }
  ];
  const [session] = Att.parseAttendanceSessions(doc(attendancePage({ rows, english: true })));
  assert.deepEqual(
    [session.date, session.day, session.slot, session.time, session.room, session.lecturer],
    ["2027-01-05", "T3", 2, "09:10 - 10:40", "Online", "Tran Van Mau"]
  );
});

test("Cancelled sessions and exams are not regular classes; make-up and room changes are kept", () => {
  const rows = [
    ...weeklyRows("2027-01-04", "2027-01-13", { 1: "12:50 - 15:10" }),
    { iso: "2027-01-18", time: "12:50 - 15:10", room: "BE-301", lecturer: "Nguyễn Thị Mẫu", group: "SE1936-NJ", status: "Đã hủy", note: "" },
    { iso: "2027-01-23", time: "07:30 - 09:50", room: "BE-402", lecturer: "Nguyễn Thị Mẫu", group: "SE1936-NJ", status: "Chưa học", note: "Học bù" },
    { iso: "2027-01-25", time: "12:50 - 15:10", room: "BE-110", lecturer: "Nguyễn Thị Mẫu", group: "SE1936-NJ", status: "Chưa học", note: "" },
    { iso: "2027-02-20", time: "07:30 - 09:00", room: "Hall A", lecturer: "", group: "SE1936-NJ", status: "", note: "Thi cuối kỳ" }
  ];
  const sessions = Att.parseAttendanceSessions(doc(attendancePage({ rows })));
  assert.deepEqual(sessions.map((s) => s.kind), ["class", "class", "cancelled", "class", "class", "exam"]);

  const cls = Att.buildEnrolledClass({ courseId: "c", subjectCode: "X", subjectName: "", classCode: "K", termId: "t" }, sessions);
  assert.deepEqual(cls.sessions.map((s) => s.date), ["2027-01-04", "2027-01-11", "2027-01-23", "2027-01-25"]);
  assert.equal(cls.endDate, "2027-01-25");

  const patterns = Att.weeklyPatterns(cls.sessions);
  const monday = patterns.find((p) => p.day === "T2");
  assert.deepEqual(monday.rooms, ["BE-301", "BE-110"]);
  assert.deepEqual(patterns.find((p) => p.day === "T7").dates, ["2027-01-23"], "the make-up day is its own event");
});

test("A page without the table is not an empty schedule", () => {
  assert.equal(Att.parseAttendanceSessions(doc("<h1>Đăng nhập với FeID</h1>")), null);
  assert.deepEqual(Att.parseAttendanceSessions(doc(attendancePage({ rows: [] }))), []);
  assert.ok(Att.looksLikeLogin('<form action="/Account/Login">'));
});

test("Unwraps an HTML partial sent as JSON", () => {
  const html = attendancePage({ rows: SPRING_ROWS["c-vnr"] });
  const body = JSON.stringify({ success: true, data: { html } });
  assert.equal(Att.extractHtml(body, "application/json; charset=utf-8"), html);
  assert.equal(Att.extractHtml(html, "text/html"), html);
  assert.equal(Att.parseAttendanceSessions(doc(Att.extractHtml(body, "application/json"))).length, 10);
});

test("Month-first dates are recognised from the weekday next to them", () => {
  assert.equal(Att.parseDate("Thứ Hai 04/01/2027"), "2027-01-04");
  assert.equal(Att.parseDate("Thứ Sáu 08/01/2027"), "2027-01-08");
  assert.equal(Att.parseDate("Thursday 01/07/2027"), "2027-07-01", "1 July 2027 is a Thursday, so day first stands");
  assert.equal(Att.parseDate("Tuesday 01/05/2027"), "2027-01-05", "only month first is a Tuesday");
  assert.equal(Att.parseDate("31/02/2027"), null);
});

// ---------- clashes ----------

test("Same weekday and hour in different blocks is not a clash", () => {
  const items = Att.mergeEnrolledClasses({ enrolled: [enrolled("c-hcm"), enrolled("c-vnr"), enrolled("c-mln")] });
  const [hcm, vnr, mln] = items;
  assert.equal(hcm.sessions.length, 2, "14 dated sessions are shown as 2 weekly events");
  assert.equal(hcm.sessions[0].dates.length, 7);
  assert.equal(hcm.sessions[0].time, vnr.sessions[0].time);
  assert.deepEqual(Core.getScheduleConflicts(week([hcm]), week([vnr])), []);
  assert.deepEqual(Core.getScheduleConflicts(week([hcm]), week([mln])), [], "same block, other hours");
  assert.deepEqual(Att.studyPhases([enrolled("c-hcm"), enrolled("c-vnr"), enrolled("c-mln")]), [
    { from: "2027-01-04", to: "2027-02-21" },
    { from: "2027-02-22", to: "2027-03-24" }
  ]);
});

test("Clash rules: shared date, touching hours, ranges, missing dates, busy hours", () => {
  const at = (time, extra) => ({ day: "T2", slot: 3, time, ...extra });
  const jan4 = { dates: ["2027-01-04", "2027-01-11"] };

  assert.deepEqual(Core.overlapInfo(at("12:50 - 15:10", jan4), at("14:00 - 16:00", { date: "2027-01-11" })), {
    certain: true,
    date: "2027-01-11"
  });
  assert.equal(Core.overlapInfo(at("12:50 - 15:10", jan4), at("15:10 - 17:30", jan4)), null, "touching is not overlapping");
  assert.equal(Core.overlapInfo(at("12:50 - 15:10", jan4), { ...at("12:50 - 15:10", jan4), day: "T3" }), null);

  // Weekly classes with a date range.
  const block1 = { from: "2027-01-04", to: "2027-02-17" };
  assert.equal(Core.overlapInfo(at("12:50 - 15:10", block1), at("12:50 - 15:10", { from: "2027-02-22", to: "2027-03-24" })), null);
  assert.deepEqual(Core.overlapInfo(at("12:50 - 15:10", block1), at("12:50 - 15:10", { from: "2027-02-10", to: "2027-03-24" })), {
    certain: true,
    date: "2027-02-15"
  });
  assert.equal(
    Core.overlapInfo(at("12:50 - 15:10", block1), at("12:50 - 15:10", { from: "2027-02-16", to: "2027-02-19" })),
    null,
    "the ranges meet but share no Monday"
  );
  assert.deepEqual(Core.overlapInfo(at("12:50 - 15:10", jan4), at("12:50 - 15:10", { from: "2027-01-10", to: "2027-03-01" })), {
    certain: true,
    date: "2027-01-11"
  });

  // No dates on one side: only "possible". Busy hours repeat every week.
  assert.deepEqual(Core.overlapInfo(at("12:50 - 15:10", jan4), at("12:50 - 15:10")), { certain: false, date: "" });
  assert.deepEqual(Core.overlapInfo(at("12:50 - 15:10", jan4), at("", { isClass: false })), { certain: true, date: "" });
  assert.equal(Core.sessionsOverlap(at("", {}), { day: "T2", slot: 4, time: "" }), false);
});

test("A class that cannot be transferred still counts, and the replaced class does not", () => {
  const subjects = [{ subjectId: "s-hcm", subjectCode: "HCM202", subjectLabel: "HCM202 - HCM Ideology" }];
  const items = Att.mergeEnrolledClasses({ enrolled: [enrolled("c-hcm"), enrolled("c-mln")], subjects });
  const mln = items.find((i) => i.code === "MLN131");
  assert.deepEqual([mln.id, mln.transferable, mln.subjectId], ["att:MLN131", false, null]);
  assert.deepEqual([items[0].id, items[0].transferable, items[0].classes[0].courseId], ["s-hcm", true, "c-hcm"]);

  // A HCM202 class on offer in the hours of the student's own HCM202 and of MLN131.
  const candidate = {
    subjectId: "s-hcm",
    subjectCode: "HCM202",
    classShortName: "SE1940",
    sessions: Core.parseScheduleDescription("Mon: Slot: 3 - Time: (12:50-15:10)\nWed: Slot: 3 - Time: (12:50-15:10)")
  };
  const current = week(items);
  const frozen = JSON.stringify(current);
  const after = Core.buildPreviewSchedule(current, "s-hcm", candidate);
  assert.equal(JSON.stringify(current), frozen, "the stored schedule is not changed by a preview");
  assert.equal(after.filter((s) => s.code === "HCM202" && !s.incoming).length, 0);
  assert.equal(after.filter((s) => s.incoming).length, 2);

  const clashes = Core.getScheduleConflicts(candidate.sessions, after.filter((s) => !s.incoming));
  assert.deepEqual(clashes.map((c) => [c.code, c.day, c.certain]), [["MLN131", "T4", false]]);
  const [option] = Core.rankOptions([{ ...candidate, isFull: false }], week(items, "s-hcm"));
  assert.equal(option.clashes.length, 1);
});

test("Options are ordered: no clash, possible clash, confirmed clash", () => {
  const busy = [
    { day: "T2", slot: 1, time: "07:30 - 09:50", code: "AAA", isClass: true, dates: ["2027-01-04"] },
    { day: "T3", slot: 1, time: "", code: "Bận", isClass: false }
  ];
  const entry = (name, day) => ({
    classShortName: name,
    isFull: false,
    sessions: [{ day, slot: 1, time: "07:30 - 09:50" }]
  });
  const ranked = Core.rankOptions([entry("sure", "T3"), entry("maybe", "T2"), entry("free", "T4")], busy);
  assert.deepEqual(ranked.map((o) => o.entry.classShortName), ["free", "maybe", "sure"]);
});

test("Manual hours, busy hours and pending requests survive the merge", () => {
  const subjects = [{ subjectId: "s-hcm", subjectCode: "HCM202", subjectLabel: "HCM202 - HCM Ideology" }];
  const manual = { code: "HCM202", label: "SE0001", courseId: null, source: "manual", sessions: [{ day: "T6", slot: 1, time: "" }] };
  const saved = {
    "s-hcm": manual,
    "s-old": { code: "PRF192", label: "SE0002", courseId: null, source: "manual", sessions: [{ day: "T5", slot: 2, time: "" }] },
    __busy__: { code: "Bận", label: "", courseId: null, source: "manual", sessions: [{ day: "T7", slot: 1, time: "" }] },
    "pending:s-hcm": { code: "HCM202", label: "SE1940", courseId: "c-new", source: "transfer", sessions: [{ day: "T3", slot: 1, time: "" }] }
  };
  const frozen = JSON.stringify(saved);

  let items = Att.mergeEnrolledClasses({ enrolled: [enrolled("c-hcm")], subjects, saved });
  const hcm = items.find((i) => i.id === "s-hcm");
  assert.equal(hcm.kind, "attendance", "official data is shown first");
  assert.equal(hcm.label, "SE1936-NJ");
  assert.equal(hcm.manual, manual, "the manual entry is kept for the student to choose");
  assert.deepEqual(items.map((i) => i.kind).sort(), ["attendance", "busy", "manual", "pending"]);
  assert.equal(items.find((i) => i.kind === "pending").confirmed, false, "sending a request does not confirm it");
  assert.equal(JSON.stringify(saved), frozen);

  // The student prefers the hand-made schedule.
  items = Att.mergeEnrolledClasses({ enrolled: [enrolled("c-hcm")], subjects, saved: { ...saved, "s-hcm": { ...manual, override: true } } });
  assert.deepEqual([items[0].kind, items[0].label, items[0].sessions[0].day], ["manual", "SE0001", "T6"]);
  assert.equal(items[0].classes.length, 1);

  // FAP now lists the student in the requested class.
  const moved = { ...enrolled("c-hcm"), courseId: "c-new", classCode: "SE1940" };
  items = Att.mergeEnrolledClasses({ enrolled: [moved], subjects, saved });
  assert.equal(items.find((i) => i.kind === "pending").confirmed, true);

  // Sync failed: nothing official, manual data still drives the week.
  items = Att.mergeEnrolledClasses({ enrolled: [], subjects, saved });
  assert.deepEqual(items.map((i) => i.kind).sort(), ["busy", "manual", "manual", "pending"]);
});

test("Several course ids of one subject are all kept", () => {
  const second = { ...enrolled("c-hcm"), courseId: "c-hcm-lab", classCode: "SE1936-LAB", sessions: enrolled("c-vnr").sessions };
  const [item, ...rest] = Att.mergeEnrolledClasses({ enrolled: [enrolled("c-hcm"), second] });
  assert.equal(rest.length, 0);
  assert.deepEqual(item.classes.map((c) => c.courseId), ["c-hcm", "c-hcm-lab"]);
  assert.equal(item.label, "SE1936-NJ, SE1936-LAB");
  assert.deepEqual([...new Set(item.sessions.map((s) => s.classCode))], ["SE1936-NJ", "SE1936-LAB"]);
});

test("Slots follow the hours a term really uses", () => {
  assert.equal(Core.inferSlot("12:50 - 15:10"), 3);
  assert.equal(Core.inferSlot("9:10 - 10:40", { 1: "7:30 - 9:00", 2: "9:10 - 10:40", 3: "10:50 - 12:20" }), 2);
  assert.equal(Core.inferSlot("23:00 - 23:30"), 6, "outside every slot: the closest one");
  assert.equal(Core.inferSlot(""), null);
});

test("Dated lines of a class description are not merged into one", () => {
  const sessions = Core.parseScheduleDescription(
    "Mon: Slot: 3 - Time: (12:50-15:10) - RoomNo: BE-1 - Date: 04/01/2027\n" +
      "Mon: Slot: 3 - Time: (12:50-15:10) - RoomNo: BE-1 - Date: 11/01/2027\n" +
      "Tue: Slot: 1 - RoomNo: BE-2\nTue: Slot: 1 - RoomNo: BE-2"
  );
  assert.deepEqual(sessions.map((s) => [s.day, s.date]), [["T2", "2027-01-04"], ["T2", "2027-01-11"], ["T3", undefined]]);
});

// ---------- the panel, with every FAP request mocked ----------

const TERMS = [
  { value: "sp", label: "Spring2027" },
  { value: "fa", label: "Fall2026", isDefault: true }
];
const FALL_COURSES = [{ id: "c-prf", label: "Programming Fundamentals (PRF192) (SE1801)" }];
const FALL_ROWS = { "c-prf": weeklyRows("2026-09-07", "2026-11-13", { 2: "07:30 - 09:50", 5: "07:30 - 09:50" }) };

async function boot(t, { attendance, classes, stored = {} } = {}) {
  const dom = new JSDOM("<body></body>", { runScripts: "outside-only", url: "https://fap.fpt.edu.vn/Report/Transcript" });
  const w = dom.window;
  const observers = [];
  w.MutationObserver = class extends w.MutationObserver {
    constructor(callback) {
      super(callback);
      observers.push(this);
    }
  };
  t.after(() => {
    observers.forEach((observer) => observer.disconnect());
    w.close();
  });
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.CSS ??= {};
  w.CSS.escape ??= (s) => s;

  const storage = structuredClone(stored);
  let toggle;
  w.chrome = {
    storage: {
      local: {
        get: (keys, cb) => cb(Object.fromEntries(keys.filter((k) => k in storage).map((k) => [k, structuredClone(storage[k])]))),
        set: (obj, cb) => { Object.assign(storage, structuredClone(obj)); cb(); }
      }
    },
    runtime: { onMessage: { addListener: (listener) => { toggle = listener; } } }
  };

  const calls = { attendance: [], classes: [], posts: [], running: 0, peak: 0 };
  const defaultAttendance = (url) => {
    const termId = url.searchParams.get("termId");
    const courseId = url.searchParams.get("courseId") || "";
    const courses = termId === "sp" ? SPRING_COURSES : FALL_COURSES;
    const rows = termId === "sp" ? SPRING_ROWS : FALL_ROWS;
    return new Response(attendancePage({ terms: TERMS, termId, courses, courseId, rows: courseId ? rows[courseId] : null }));
  };

  w.fetch = async (path, options) => {
    assert.equal(options.mode, "same-origin");
    assert.equal(options.credentials, "same-origin");
    const url = new URL(path, w.location.href);
    assert.equal(url.origin, w.location.origin, "nothing leaves FAP");
    if (options.method === "POST") {
      calls.posts.push(new URLSearchParams(options.body));
      return new Response('sessionStorage.setItem("toast_type", "success")');
    }
    if (url.pathname === "/Report/Attendance") {
      calls.attendance.push(url.search);
      calls.running += 1;
      calls.peak = Math.max(calls.peak, calls.running);
      try {
        await new Promise((resolve) => setImmediate(resolve));
        return await (attendance || defaultAttendance)(url, defaultAttendance);
      } finally {
        calls.running -= 1;
      }
    }
    if (url.pathname === "/StudentClasses") {
      calls.classes.push(url.searchParams);
      await new Promise((resolve) => setImmediate(resolve));
      return classes ? classes(url) : new Response("", { status: 500 });
    }
    if (url.pathname.endsWith("/Create")) {
      return new Response('<form id="test-create-app-form"><input name="__RequestVerificationToken" value="token"><input name="Mssv" value="HE000001"></form>');
    }
    if (path.includes("Terms")) return Response.json(TERMS);
    const spring = url.searchParams.get("termId") === "sp";
    if (path.includes("PlacedSubjects")) {
      return Response.json(
        spring
          ? [{ value: "s-hcm", label: "HCM202 - HCM Ideology" }, { value: "s-vnr", label: "VNR202 - History of CPV" }]
          : [{ value: "s-prf", label: "PRF192 - Programming Fundamentals" }]
      );
    }
    if (!spring) return Response.json([{ value: "o-prf", label: "SE1802 - Fall2026", description: "Tue: Slot: 1 - Time: (7:30-9:50)" }]);
    return Response.json(
      url.searchParams.get("subjectId") === "s-hcm"
        ? [
            { value: "o-free", label: "SE1941 - Spring2027", description: "Tue: Slot: 1 - Time: (7:30-9:50) - RoomNo: BE-1 - Lecture: " },
            { value: "o-mln", label: "SE1940 - Spring2027", description: "Mon: Slot: 4 - Time: (15:20-17:40) - RoomNo: BE-2 - Lecture: " }
          ]
        : [{ value: "o-vnr", label: "SE1950 - Spring2027", description: "Fri: Slot: 2 - Time: (10:00-12:20)" }]
    );
  };

  for (const file of manifest.content_scripts[0].js) w.eval(fs.readFileSync(file, "utf8"));
  const settle = async (rounds = 25) => {
    for (let i = 0; i < rounds; i += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  await settle(2);
  const panel = w.document.querySelector("#fap-quick-class-switcher-host").shadowRoot;
  const open = async () => {
    toggle({ type: "FAP_SWITCHER_TOGGLE" }, {}, () => {});
    await settle();
  };
  const text = () => panel.querySelector("dialog").textContent;
  const blocks = () => Array.from(panel.querySelectorAll(".calendar .block"), (b) => b.textContent);
  return { w, panel, calls, storage, settle, open, text, blocks, toggle: () => toggle({ type: "FAP_SWITCHER_TOGGLE" }, {}, () => {}) };
}

test("Opening the panel shows every placed class of the selected term without manual input", async (t) => {
  const { panel, calls, storage, settle, open, text, blocks } = await boot(t);
  assert.equal(calls.attendance.length, 0, "nothing is fetched before the panel opens");
  await open();

  assert.equal(panel.querySelector('select[aria-label="Học kỳ"]').value, "sp", "the selected term, not today's");
  assert.equal(calls.attendance.length, 4, "one course list and one schedule per class");
  assert.ok(calls.attendance.every((q) => q.includes("termId=sp")));
  assert.ok(calls.peak <= 3, `at most 3 Attendance requests at once, saw ${calls.peak}`);

  // 3 classes x 2 weekly meetings, although FAP listed 38 dated sessions.
  assert.equal(blocks().length, 6);
  for (const code of ["HCM202", "MLN131", "VNR202"]) {
    assert.equal(blocks().filter((b) => b.startsWith(code)).length, 2, code);
  }
  assert.ok(blocks().every((b) => b.includes("SE1936-NJ")));
  assert.ok(blocks().some((b) => b.includes("04/01 – 15/02")) && blocks().some((b) => b.includes("22/02 – 22/03")));

  const subjects = panel.querySelector(".subjects").textContent;
  assert.doesNotMatch(subjects, /Chưa đặt lịch hiện tại/);
  assert.match(subjects, /HCM202.*SE1936-NJ: T2 slot 3, T4 slot 4.*2 lớp có thể đổi/);
  assert.match(panel.querySelector(".subject.locked").textContent, /MLN131.*SE1936-NJ.*Không thể đổi lớp/);
  assert.match(text(), /Đã đồng bộ 3 lớp đã xếp từ FAP/);

  // HCM202 options against MLN131, which cannot be transferred but still counts.
  const notes = Array.from(panel.querySelectorAll(".option"), (o) => o.textContent);
  assert.match(notes[0], /SE1941.*Không trùng lịch với các môn đã xếp\./);
  assert.match(notes[1], /SE1940.*Có khả năng trùng MLN131 vào Thứ 2, 15:20 - 17:40 \(học 04\/01 – 15\/02\)/);
  assert.doesNotMatch(notes.join(), /VNR202/, "VNR202 is in another block and at other hours");

  // Period and week views separate two classes that share a slot.
  panel.querySelector('[data-fk="view-phase-1"]').click();
  assert.deepEqual([...new Set(blocks().map((b) => b.slice(0, 6)))], ["VNR202"]);
  panel.querySelector('[data-fk="view-week"]').click();
  assert.match(panel.querySelector(".view-week").textContent, /04\/01 – 10\/01\/2027/);
  assert.deepEqual([...new Set(blocks().map((b) => b.slice(0, 6)))].sort(), ["HCM202", "MLN131"]);
  panel.querySelector('[data-fk="view-term"]').click();

  // Previewing and re-rendering never refetches Attendance.
  panel.querySelector('[data-fk="option-s-hcm::o-mln"]').click();
  await settle(3);
  assert.equal(panel.querySelectorAll(".block.leaving").length, 2, "only the replaced HCM202 is dimmed");
  assert.equal(panel.querySelectorAll(".block.incoming.maybe").length, 1);
  assert.match(panel.querySelector(".week-head").textContent, /Xem thử HCM202 SE1940\. Có khả năng trùng MLN131/);
  assert.equal(calls.attendance.length, 4);

  // The cache belongs to the signed-in student.
  const cache = storage.fap_switcher_enrollment_v1;
  assert.equal(cache.account, "he000001");
  assert.equal(cache.terms.sp.classes.length, 3);
  assert.equal(cache.terms.sp.classes[1].sessions.length, 14, "every real date is kept for clash checks");
  assert.equal(calls.posts.length, 0);
});

test("A sent request stays pending until Attendance confirms it", async (t) => {
  const { panel, calls, storage, settle, open, text, blocks } = await boot(t);
  await open();
  panel.querySelector('[data-fk="go-s-hcm::o-free"]').click();
  assert.equal(calls.posts.length, 0, "the confirmation step is kept");
  panel.querySelector('[data-fk^="send-"]').click();
  await settle();

  assert.equal(calls.posts.length, 1);
  assert.deepEqual(JSON.parse(calls.posts[0].get("FormData")), { termId: "sp", subjectId: "s-hcm", courseId: "o-free" });
  assert.match(text(), /Đã gửi đơn chuyển HCM202 sang SE1941/);
  assert.equal(calls.attendance.length, 8, "Attendance is read again after a request");

  const saved = storage.fap_switcher_my_classes_v1.sp;
  assert.deepEqual(Object.keys(saved), ["pending:s-hcm"]);
  assert.equal(blocks().filter((b) => b.startsWith("HCM202") && b.includes("SE1936-NJ")).length, 2, "the old class is still there");
  assert.equal(blocks().filter((b) => b.includes("Chờ xác nhận")).length, 1);
  assert.match(panel.querySelector(".subjects").textContent, /Đã gửi đơn sang SE1941, chờ FAP xác nhận/);
  assert.match(panel.querySelector(".option").textContent, /Đã gửi đơn, chờ FAP xác nhận/);
  await settle();
  assert.equal(calls.posts.length, 1, "the request is never sent again by itself");
});

test("FAP listing the new class settles the pending request", async (t) => {
  const pending = { code: "HCM202", label: "SE1936-NJ", courseId: null, source: "transfer", sessions: [{ day: "T3", slot: 1, time: "" }] };
  // Saved by 1.1.5, where a sent request replaced the current class straight away.
  const { storage, open, blocks, text } = await boot(t, { stored: { fap_switcher_my_classes_v1: { sp: { "s-hcm": pending } } } });
  await open();
  assert.deepEqual(storage.fap_switcher_my_classes_v1.sp, {});
  assert.equal(blocks().length, 6);
  assert.doesNotMatch(text(), /chờ FAP xác nhận/);
});

test("Changing term mid-load never shows the other term's classes", async (t) => {
  const held = [];
  const { panel, calls, settle, open, blocks, text } = await boot(t, {
    attendance: (url, real) =>
      url.searchParams.get("termId") === "sp" && url.searchParams.get("courseId")
        ? new Promise((resolve) => held.push(() => resolve(real(url))))
        : real(url)
  });
  await open();
  assert.match(text(), /Đang đồng bộ lịch đã xếp/);
  assert.equal(blocks().length, 0);

  const term = panel.querySelector('select[aria-label="Học kỳ"]');
  term.value = "fa";
  term.dispatchEvent(new term.ownerDocument.defaultView.Event("change"));
  await settle();
  held.forEach((release) => release());
  await settle();

  assert.deepEqual([...new Set(blocks().map((b) => b.slice(0, 6)))], ["PRF192"]);
  assert.doesNotMatch(text(), /HCM202|MLN131|VNR202/);
  assert.ok(calls.attendance.filter((q) => q.includes("termId=fa")).length === 2);

  // Back to spring: its own data again, fetched once more because the first run was dropped.
  term.value = "sp";
  term.dispatchEvent(new term.ownerDocument.defaultView.Event("change"));
  await settle();
  held.forEach((release) => release());
  await settle();
  assert.equal(blocks().length, 6);
  assert.doesNotMatch(text(), /PRF192/);
});

test("An expired session is reported and never shown as a clash-free week", async (t) => {
  const { panel, open, text, blocks } = await boot(t, {
    attendance: () => new Response('<html><body><form action="/Account/Login"><h1>Đăng nhập với FeID</h1></form></body></html>')
  });
  await open();
  assert.match(text(), /Không đồng bộ được lịch đã xếp: Phiên đăng nhập FAP đã hết hạn/);
  assert.equal(blocks().length, 0);
  assert.match(panel.querySelector(".option").textContent, /Chưa đủ dữ liệu để xác nhận trùng lịch\./);
  assert.doesNotMatch(text(), /Không trùng lịch/);
  assert.ok(panel.querySelector('[data-fk="sync-retry"]'));
});

test("One class failing leaves the others usable; the user's own entries are untouched", async (t) => {
  const mine = {
    sp: {
      __busy__: { code: "Bận", label: "", courseId: null, source: "manual", sessions: [{ day: "T7", slot: 1, time: "" }] },
      "s-vnr": { code: "VNR202", label: "SE0009", courseId: null, source: "manual", sessions: [{ day: "T6", slot: 2, time: "" }] }
    }
  };
  let fail = true;
  const { panel, calls, storage, settle, open, text, blocks } = await boot(t, {
    stored: { fap_switcher_my_classes_v1: mine },
    attendance: (url, real) =>
      fail && url.searchParams.get("courseId") === "c-vnr" ? new Response("Server Error", { status: 500 }) : real(url)
  });
  await open();
  assert.match(text(), /Chưa tải được lịch VNR202\. Các môn khác vẫn dùng bình thường\./);
  assert.equal(blocks().filter((b) => /^(HCM202|MLN131)/.test(b)).length, 4);
  assert.equal(panel.querySelectorAll(".calendar .block.busy").length, 1);
  assert.match(panel.querySelector(".option").textContent, /Chưa đủ dữ liệu để xác nhận trùng lịch\./);
  assert.deepEqual(storage.fap_switcher_my_classes_v1, mine);

  // No endless retry: nothing more is fetched until the student asks.
  await settle();
  assert.equal(calls.attendance.length, 4);
  fail = false;
  panel.querySelector('[data-fk="sync-retry"]').click();
  await settle();
  assert.equal(calls.attendance.length, 8);
  assert.match(text(), /Đã đồng bộ 3 lớp đã xếp từ FAP/);
  assert.equal(blocks().filter((b) => b.startsWith("VNR202")).length, 2, "official VNR202 replaces the manual view");
  assert.deepEqual(storage.fap_switcher_my_classes_v1, mine, "manual and busy entries are still stored");
});

test("Cached classes are reused for the same student and ignored for another one", async (t) => {
  const cls = { ...enrolled("c-hcm"), subjectCode: "ZZZ999", classCode: "OTHER" };
  const cacheFor = (account) => ({ fap_switcher_enrollment_v1: { account, terms: { sp: { fetchedAt: Date.now(), classes: [cls], failed: [] } } } });

  const same = await boot(t, { stored: cacheFor("he000001") });
  await same.open();
  assert.equal(same.calls.attendance.length, 0, "a fresh cache needs no request");
  assert.match(same.text(), /ZZZ999/);
  same.panel.querySelector('button[aria-label="Tải lại"]').click();
  await same.settle();
  assert.equal(same.calls.attendance.length, 4, "Tải lại always reads FAP again");
  assert.doesNotMatch(same.text(), /ZZZ999/);

  const other = await boot(t, { stored: cacheFor("he999999") });
  await other.open();
  assert.equal(other.calls.attendance.length, 4);
  assert.doesNotMatch(other.text(), /ZZZ999/);
  assert.equal(other.storage.fap_switcher_enrollment_v1.account, "he000001");
});

test("A term without placed classes says so and keeps manual input available", async (t) => {
  const { panel, open, text, blocks } = await boot(t, {
    attendance: (url) => new Response(attendancePage({ terms: TERMS, termId: url.searchParams.get("termId") }))
  });
  await open();
  assert.match(text(), /FAP chưa xếp lớp cho bạn trong học kỳ này\./);
  assert.equal(blocks().length, 0);
  assert.match(panel.querySelector(".week-head").textContent, /Thêm lịch HCM202/);
  assert.ok(panel.querySelector('[data-fk="edit-s-hcm"]'));
});

// ---------- student counts from /StudentClasses (mocked) ----------

function classPage(rows) {
  return `<table><thead><tr><th>STT</th><th>Học kỳ</th><th>Môn học</th><th>Lớp môn</th><th>Thời gian</th><th>Lịch học</th>
    <th>Số lượng sinh viên</th><th>Trạng thái đăng ký</th><th>Thao tác</th></tr></thead><tbody>${rows
      .map(
        (r, i) => `<tr><td>${i + 1}</td><td>Spring2027</td><td>${r.subject}</td><td>${r.name}</td><td>04/01 - 24/03</td><td>T2</td>
          <td><span>${r.count}</span></td><td>Đang mở</td><td>${r.id ? `<a href="/StudentClasses/Detail/${r.id}?termId=sp">Xem</a>` : ""}</td></tr>`
      )
      .join("")}</tbody></table>`;
}

const HCM_SIZES = [
  { id: "o-free", subject: "HCM202", name: "SE1941", count: 27 },
  { subject: "HCM202", name: "SE1940", count: 31 },
  { id: "o-full", subject: "HCM202", name: "SE1999", count: 0 }
];
const bySubject = (url) =>
  new Response(classPage(url.searchParams.get("subjectId") === "s-hcm" ? HCM_SIZES : [{ id: "o-vnr", subject: "VNR202", name: "SE1950", count: 12 }]));
const sizes = (panel) => Array.from(panel.querySelectorAll(".option"), (o) => `${o.querySelector(".option-name").firstChild.textContent} ${o.querySelector(".size").textContent}`);

test("Each class shows its student count without changing what is full or the order", async (t) => {
  const known = { sp: { "s-hcm": { "o-full": { courseId: "o-full", fullLabel: "SE1999 - Spring2027", classShortName: "SE1999", description: "" } } } };
  const { panel, calls, settle, open } = await boot(t, { classes: bySubject, stored: { fap_switcher_known_courses_v1: known } });
  await open();

  assert.equal(calls.classes.length, 1, "only the subject on screen is asked for");
  assert.deepEqual(
    Object.fromEntries(calls.classes[0]),
    { termId: "sp", subjectId: "s-hcm", keyword: "", pageSize: "50", pageIndex: "1" }
  );
  // By course id, by subject + class name, and a full class remembered from earlier scans.
  assert.deepEqual(sizes(panel), ["SE1941 27 SV", "SE1940 31 SV", "SE1999 0 SV"]);
  assert.equal(panel.querySelector(".size").title, "Sĩ số hiện tại: 27 sinh viên");
  const cards = Array.from(panel.querySelectorAll(".option"));
  assert.deepEqual(cards.map((c) => c.classList.contains("full")), [false, false, true], "31 students does not make a class full");
  assert.match(cards[1].textContent, /Chuyển/);
  assert.doesNotMatch(cards[1].textContent, /Đã đầy/);

  // Searching, filtering, previewing and re-rendering ask FAP nothing.
  const search = panel.querySelector('input[type="search"]');
  search.value = "SE19";
  search.dispatchEvent(new search.ownerDocument.defaultView.Event("input"));
  panel.querySelector('[data-fk="period-morning"]').click();
  panel.querySelector('[data-fk="period-all"]').click();
  panel.querySelector('[data-fk="option-s-hcm::o-free"]').click();
  await settle();
  assert.equal(calls.classes.length, 1);

  // Another subject: one request for it. Coming back within the TTL: none.
  panel.querySelector('[data-fk="subject-s-vnr"]').click();
  assert.equal(panel.querySelector(".size").title, "Đang tải sĩ số");
  await settle();
  assert.deepEqual(sizes(panel), ["SE1950 12 SV"]);
  panel.querySelector('[data-fk="subject-s-hcm"]').click();
  panel.querySelector('[data-fk="subject-s-vnr"]').click();
  panel.querySelector('[data-fk="subject-s-hcm"]').click();
  await settle();
  assert.equal(calls.classes.length, 2);
  assert.deepEqual(sizes(panel)[0], "SE1941 27 SV", "a late answer for one subject never lands on another");

  // "Tải lại" reads the subject on screen again.
  panel.querySelector('button[aria-label="Tải lại"]').click();
  await settle();
  assert.equal(calls.classes.length, 3);
  assert.equal(calls.classes[2].get("subjectId"), "s-hcm");
  assert.equal(calls.posts.length, 0);
});

test("When FAP ignores the subject id, the subject code is used and class names are not mixed up", async (t) => {
  const everything = [
    { subject: "VNR202", name: "SE1941", count: 5 },
    { subject: "HCM202", name: "SE1941", count: 27 },
    { subject: "HCM2020", name: "SE1940", count: 99 },
    { subject: "VNR202", name: "SE1950", count: 12 }
  ];
  const { panel, calls, settle, open } = await boot(t, {
    classes: (url) => new Response(classPage(everything.filter((r) => r.subject.includes(url.searchParams.get("keyword")))))
  });
  await open();
  assert.deepEqual(calls.classes.map((q) => [q.get("subjectId"), q.get("keyword")]), [["s-hcm", ""], ["", "HCM202"]]);
  assert.deepEqual(sizes(panel), ["SE1941 27 SV", "SE1940 -- SV"], "same class name in another subject is not used");
  assert.equal(panel.querySelectorAll(".size")[1].title, "Không lấy được thông tin sĩ số");

  panel.querySelector('[data-fk="subject-s-vnr"]').click();
  await settle();
  assert.deepEqual(calls.classes.slice(2).map((q) => [q.get("subjectId"), q.get("keyword")]), [["", "VNR202"]]);
  assert.deepEqual(sizes(panel), ["SE1950 12 SV"]);
});

test("A subject spread over several pages is read page by page", async (t) => {
  const filler = Array.from({ length: 50 }, (_unused, i) => ({ id: `x-${i}`, subject: "HCM202", name: `XX${i}`, count: i }));
  const { panel, calls, open } = await boot(t, {
    classes: (url) => new Response(classPage(url.searchParams.get("pageIndex") === "1" ? filler : HCM_SIZES))
  });
  await open();
  assert.deepEqual(calls.classes.map((q) => q.get("pageIndex")), ["1", "2"]);
  assert.equal(sizes(panel)[0], "SE1941 27 SV");
});

for (const [name, answer] of [
  ["HTTP 500", () => new Response("Server Error", { status: 500 })],
  ["an expired session", () => new Response('<form action="/Account/Login">Đăng nhập với FeID</form>')],
  ["a table without the count column", () => new Response("<table><thead><tr><th>Lớp môn</th><th>Môn học</th></tr></thead><tbody><tr><td>SE1941</td><td>HCM202</td></tr></tbody></table>")]
]) {
  test(`Student counts failing with ${name} leave the class list working and are not retried in a loop`, async (t) => {
    const { panel, calls, settle, open, text } = await boot(t, { classes: answer });
    await open();
    assert.deepEqual(sizes(panel), ["SE1941 -- SV", "SE1940 -- SV"]);
    assert.match(text(), /Không trùng lịch với các môn đã xếp\./);
    assert.ok(panel.querySelector('[data-fk="go-s-hcm::o-free"]'));
    const tries = calls.classes.length;
    assert.ok(tries <= 2, "the id filter and at most one keyword attempt");
    panel.querySelector('[data-fk="subject-s-vnr"]').click();
    await settle();
    panel.querySelector('[data-fk="subject-s-hcm"]').click();
    await settle();
    assert.equal(calls.classes.filter((q) => (q.get("subjectId") || q.get("keyword")).toLowerCase().includes("hcm")).length, tries);
  });
}

test("Changing term while counts load keeps each term's counts apart", async (t) => {
  const held = [];
  const { panel, calls, settle, open } = await boot(t, {
    classes: (url) =>
      url.searchParams.get("termId") === "sp"
        ? new Promise((resolve) => held.push(() => resolve(bySubject(url))))
        : new Response(classPage([{ id: "o-prf", subject: "PRF192", name: "SE1802", count: 18 }]))
  });
  await open();
  assert.deepEqual(sizes(panel), ["SE1941 …", "SE1940 …"], "the list is there before the counts");

  const term = panel.querySelector('select[aria-label="Học kỳ"]');
  const change = (value) => {
    term.value = value;
    term.dispatchEvent(new term.ownerDocument.defaultView.Event("change"));
  };
  change("fa");
  await settle();
  held.splice(0).forEach((release) => release());
  await settle();
  assert.deepEqual(sizes(panel), ["SE1802 18 SV"]);

  // Back within the TTL: spring's counts come from the cache, fall's are not reused.
  const before = calls.classes.length;
  change("sp");
  await settle();
  assert.deepEqual(sizes(panel), ["SE1941 27 SV", "SE1940 31 SV"]);
  assert.equal(calls.classes.length, before);
});
