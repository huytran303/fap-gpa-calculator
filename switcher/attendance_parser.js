/**
 * Reads the classes FAP has placed a student in from /Report/Attendance.
 * Pure functions only: no network, no storage. Works in the page and in node tests.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.FapAttendance = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const BUSY_ID = "__busy__";
  const PENDING_PREFIX = "pending:";
  const DAY_TOKENS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const LOGIN_RE =
    /Account\/Login|Auth\/Login|Đăng nhập với FeID|Thực hiện xác minh bảo mật|Just a moment|cf-browser-verification/i;

  const DATE_RE = /(\d{1,2})[/.](\d{1,2})[/.](\d{4})/;
  const TIME_RE = /(\d{1,2})[:h](\d{2})\s*[-–—]\s*(\d{1,2})[:h](\d{2})/;

  // First match wins, so "Lecturer's comment" is a note and not a lecturer.
  const COLUMNS = [
    ["note", /\b(ghi chu|note|comment)/],
    ["status", /\b(trang thai|status|attendance)/],
    ["date", /\b(ngay|date|day)\b/],
    ["slot", /\b(slot|ca hoc|time|gio)\b/],
    ["room", /\b(phong|room)/],
    ["lecturer", /\b(giang vien|giao vien|lecturer|teacher|instructor)/],
    ["group", /\b(lop|class|group)/]
  ];

  const WEEKDAY_NAMES = [
    [/\b(chu nhat|sunday|sun)\b/, 0],
    [/\b(thu hai|thu 2|monday|mon)\b/, 1],
    [/\b(thu ba|thu 3|tuesday|tue)\b/, 2],
    [/\b(thu tu|thu 4|wednesday|wed)\b/, 3],
    [/\b(thu sau|thu 6|friday|fri)\b/, 5],
    [/\b(thu bay|thu 7|saturday|sat)\b/, 6],
    // Last: a bare "thu" is also the start of every Vietnamese weekday.
    [/\b(thu nam|thu 5|thursday|thu)\b/, 4]
  ];

  const clean = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

  /** Lower case without Vietnamese marks, so one pattern covers both languages. */
  const fold = (text) =>
    clean(text)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase();

  const normalizeCode = (code) => clean(code).replace(/\s+/g, "").toUpperCase();
  const pad = (n) => String(n).padStart(2, "0");

  function toDocument(input) {
    return typeof input === "string" ? new DOMParser().parseFromString(input, "text/html") : input;
  }

  function isoDate(year, month, day) {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      return null;
    }
    return `${year}-${pad(month)}-${pad(day)}`;
  }

  const weekdayOf = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();

  function addDays(iso, days) {
    return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  }

  function mondayOf(iso) {
    return addDays(iso, -((weekdayOf(iso) + 6) % 7));
  }

  /** The body may be a page, or JSON that wraps an HTML partial. */
  function extractHtml(body, contentType) {
    const text = String(body ?? "");
    if (!/json/i.test(contentType || "") && !/^\s*[[{"]/.test(text)) return text;
    let data;
    try {
      data = JSON.parse(text);
    } catch (_err) {
      return text;
    }
    let best = "";
    (function walk(value) {
      if (typeof value === "string") {
        if (value.includes("<") && value.length > best.length) best = value;
      } else if (value && typeof value === "object") {
        Object.values(value).forEach(walk);
      }
    })(data);
    return best;
  }

  const looksLikeLogin = (html) => LOGIN_RE.test(String(html || ""));

  /**
   * "History of CPV (VNR202) (SE1936-NJ)" -> name, subject code, class code.
   * The last two bracket groups are the codes; brackets inside a code stay intact.
   */
  function parseCourseLabel(label) {
    let rest = clean(label);
    const groups = [];
    while (groups.length < 2 && rest.endsWith(")")) {
      let depth = 0;
      let open = rest.length - 1;
      for (; open >= 0; open -= 1) {
        if (rest[open] === ")") depth += 1;
        else if (rest[open] === "(" && (depth -= 1) === 0) break;
      }
      if (open < 0) break;
      groups.unshift(rest.slice(open + 1, -1).trim());
      rest = rest.slice(0, open).trim();
    }
    if (groups.length === 2) return { subjectName: rest, subjectCode: groups[0], classCode: groups[1] };
    if (groups.length === 1) return { subjectName: rest, subjectCode: groups[0], classCode: "" };
    return { subjectName: rest, subjectCode: rest, classCode: "" };
  }

  /** Classes in the course dropdown; null when the page has no such dropdown. */
  function parseEnrolledCourses(input, termId) {
    const select = toDocument(input).querySelector("#attendance-report-course");
    if (!select) return null;
    const seen = new Set();
    const courses = [];
    for (const option of select.querySelectorAll("option")) {
      const courseId = clean(option.getAttribute("value"));
      if (!courseId || seen.has(courseId)) continue;
      seen.add(courseId);
      courses.push({ courseId, ...parseCourseLabel(option.textContent), termId: String(termId || "") });
    }
    return courses;
  }

  function parseTermOptions(input) {
    const select = toDocument(input).querySelector("#attendance-report-term");
    if (!select) return [];
    return Array.from(select.querySelectorAll("option"), (option) => ({
      value: clean(option.getAttribute("value")),
      label: clean(option.textContent),
      selected: option.hasAttribute("selected")
    })).filter((term) => term.value);
  }

  function weekdayFromText(text) {
    const folded = fold(text);
    const found = WEEKDAY_NAMES.find(([pattern]) => pattern.test(folded));
    return found ? found[1] : null;
  }

  /** DD/MM/YYYY, unless the weekday written next to it only fits MM/DD/YYYY. */
  function parseDate(text) {
    const iso = String(text || "").match(/(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    const m = String(text || "").match(DATE_RE);
    if (!m) return null;
    const dayFirst = isoDate(Number(m[3]), Number(m[2]), Number(m[1]));
    const monthFirst = isoDate(Number(m[3]), Number(m[1]), Number(m[2]));
    const named = weekdayFromText(text);
    if (named !== null && monthFirst && weekdayOf(monthFirst) === named && (!dayFirst || weekdayOf(dayFirst) !== named)) {
      return monthFirst;
    }
    return dayFirst;
  }

  /**
   * One attendance row -> a session, or null when it has no usable date or time.
   * raw: { dateText, slotText, timeText, room, lecturer, group, status, note }
   * kind tells a regular class from a cancelled one or an exam.
   */
  function normalizeAttendanceSession(raw) {
    const date = parseDate(raw.dateText);
    if (!date) return null;

    const t = String(raw.timeText || raw.slotText || "").match(TIME_RE);
    const slotMatch = String(raw.slotText || "").match(/^\s*(?:slot\s*)?(\d{1,2})(?![\d:h])/i);
    const slot = slotMatch ? Number(slotMatch[1]) : null;
    if (!t && slot === null) return null;

    const startTime = t ? `${pad(t[1])}:${t[2]}` : "";
    const endTime = t ? `${pad(t[3])}:${t[4]}` : "";

    // The lecturer's name is left out on purpose: "Thị" would read as "thi" (exam).
    const flags = fold([raw.status, raw.note, raw.slotText, raw.group].join(" "));
    let kind = "class";
    if (/\b(huy|cancel\w*)\b/.test(flags)) kind = "cancelled";
    else if (/\b(thi|exam\w*|retake)\b/.test(flags)) kind = "exam";

    return {
      date,
      day: DAY_TOKENS[weekdayOf(date)],
      slot,
      time: t ? `${startTime} - ${endTime}` : "",
      startTime,
      endTime,
      room: clean(raw.room),
      lecturer: clean(raw.lecturer),
      kind
    };
  }

  function headerColumns(table) {
    const headRow =
      Array.from(table.querySelectorAll("thead tr")).pop() ||
      Array.from(table.querySelectorAll("tr")).find((tr) => tr.querySelector("th"));
    const columns = {};
    if (!headRow) return columns;
    Array.from(headRow.children).forEach((cell, index) => {
      const text = fold(cell.textContent);
      const match = COLUMNS.find(([name, pattern]) => columns[name] === undefined && pattern.test(text));
      if (match) columns[match[0]] = index;
    });
    return columns;
  }

  /**
   * Sessions of the attendance table, found by its headers (Vietnamese or English)
   * or, failing that, by rows that carry a date and a time. Null when the page has
   * no such table, which is different from a table without rows.
   */
  function parseAttendanceSessions(input) {
    const doc = toDocument(input);
    for (const table of doc.querySelectorAll("table")) {
      const columns = headerColumns(table);
      const named = columns.date !== undefined && columns.slot !== undefined;
      const sessions = [];

      for (const tr of table.querySelectorAll("tr")) {
        if (tr.closest("table") !== table || tr.closest("thead") || !tr.querySelector("td")) continue;
        const cells = Array.from(tr.children, (cell) => clean(cell.textContent));
        const pick = (name) => (columns[name] !== undefined ? cells[columns[name]] || "" : "");
        const has = (text, pattern) => pattern.test(text) || /\d{4}-\d{2}-\d{2}/.test(text);

        const dateText = has(pick("date"), DATE_RE) ? pick("date") : cells.find((c) => has(c, DATE_RE)) || "";
        const session = normalizeAttendanceSession({
          dateText,
          slotText: pick("slot"),
          timeText: TIME_RE.test(pick("slot")) ? pick("slot") : cells.find((c) => TIME_RE.test(c)) || "",
          room: pick("room"),
          lecturer: pick("lecturer"),
          group: pick("group"),
          status: pick("status"),
          note: pick("note")
        });
        if (session) sessions.push(session);
      }

      if (named || sessions.length > 0) return sessions;
    }
    return null;
  }

  /** sessions === null marks a class whose schedule could not be loaded. */
  function buildEnrolledClass(course, sessions) {
    const regular = (sessions || [])
      .filter((s) => s.kind === "class")
      .map(({ kind: _kind, ...session }) => session)
      .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
    return {
      subjectId: null,
      subjectCode: course.subjectCode,
      subjectName: course.subjectName,
      courseId: course.courseId,
      classCode: course.classCode,
      termId: course.termId,
      source: "attendance",
      transferable: false,
      startDate: regular.length > 0 ? regular[0].date : "",
      endDate: regular.length > 0 ? regular[regular.length - 1].date : "",
      sessions: regular,
      missing: sessions === null
    };
  }

  function mostCommon(values) {
    const counts = new Map();
    for (const value of values.filter(Boolean)) counts.set(value, (counts.get(value) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([value]) => value)[0] || "";
  }

  /**
   * Dated sessions -> one entry per weekday and time, so the week table shows a
   * class once while every real date stays available for clash checks.
   */
  function weeklyPatterns(sessions) {
    const groups = new Map();
    for (const s of sessions) {
      const key = `${s.day}|${s.time}|${s.slot}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(s);
    }
    return Array.from(groups.values(), (group) => {
      const rooms = [...new Set(group.map((s) => s.room).filter(Boolean))];
      return {
        day: group[0].day,
        slot: group[0].slot,
        time: group[0].time,
        room: mostCommon(group.map((s) => s.room)),
        rooms,
        lecturer: mostCommon(group.map((s) => s.lecturer)),
        dates: [...new Set(group.map((s) => s.date))].sort()
      };
    });
  }

  /**
   * Study periods of a term, cut where a class starts. Classes that start in the
   * same week share a period. Fewer than two periods -> [].
   */
  function studyPhases(classes) {
    const spans = classes.filter((c) => c.startDate && c.endDate);
    const starts = [...new Set(spans.map((c) => c.startDate))].sort();
    const cuts = [];
    for (const start of starts) {
      if (cuts.length === 0 || addDays(cuts[cuts.length - 1], 6) < start) cuts.push(start);
    }
    if (cuts.length < 2) return [];
    const end = spans.map((c) => c.endDate).sort().pop();
    return cuts.map((from, i) => ({ from, to: i + 1 < cuts.length ? addDays(cuts[i + 1], -1) : end }));
  }

  function sameSubject(subject, code) {
    const wanted = normalizeCode(code);
    if (!wanted) return false;
    if (normalizeCode(subject.subjectCode) === wanted) return true;
    // Codes with dashes or brackets are not split off the label by extractSubjectCode.
    const label = normalizeCode(subject.subjectLabel);
    return label.includes(`(${wanted})`) || (label.startsWith(wanted) && !/[A-Z0-9]/.test(label[wanted.length] || ""));
  }

  /**
   * One list of everything that fills the student's week in a term:
   *   attendance  classes FAP placed the student in (official)
   *   manual      hours the student entered by hand
   *   busy        personal busy hours
   *   pending     the target of a transfer request FAP has not confirmed yet
   *
   * saved is the per-term map the panel stores: subjectId -> manual entry,
   * "__busy__" -> busy hours, "pending:<subjectId>" -> sent request.
   * Official data wins over a manual entry unless the student chose otherwise
   * (manual.override); the manual entry is kept either way.
   */
  function mergeEnrolledClasses({ enrolled = [], subjects = [], saved = {} }) {
    const items = [];
    const official = new Map();

    for (const cls of enrolled) {
      const subject = subjects.find((s) => sameSubject(s, cls.subjectCode));
      const id = subject ? subject.subjectId : `att:${normalizeCode(cls.subjectCode)}`;
      let item = official.get(id);
      if (!item) {
        item = {
          id,
          subjectId: subject ? subject.subjectId : null,
          kind: "attendance",
          code: subject ? subject.subjectCode : cls.subjectCode,
          name: cls.subjectName,
          transferable: Boolean(subject),
          classes: [],
          manual: null,
          useManual: false,
          sessions: []
        };
        official.set(id, item);
        items.push(item);
      }
      // A subject can come with several course ids; none of them is dropped.
      item.classes.push({ ...cls, subjectId: item.subjectId, transferable: item.transferable });
      item.sessions.push(
        ...weeklyPatterns(cls.sessions).map((p) => ({ ...p, classCode: cls.classCode, courseId: cls.courseId }))
      );
    }
    for (const item of items) item.label = item.classes.map((c) => c.classCode).filter(Boolean).join(", ");

    for (const [id, entry] of Object.entries(saved)) {
      if (!entry || !Array.isArray(entry.sessions)) continue;

      if (id === BUSY_ID) {
        items.push({ id, subjectId: null, kind: "busy", code: entry.code, label: "", classes: [], manual: entry, useManual: true, sessions: entry.sessions });
        continue;
      }

      if (id.startsWith(PENDING_PREFIX)) {
        const subjectId = id.slice(PENDING_PREFIX.length);
        const now = official.get(subjectId);
        const label = String(entry.label || "").toLowerCase();
        items.push({
          id,
          subjectId,
          kind: "pending",
          code: entry.code,
          label: entry.label || "",
          courseId: entry.courseId || null,
          classes: [],
          manual: null,
          useManual: false,
          sessions: entry.sessions,
          // Only the official class list can confirm a transfer.
          confirmed: Boolean(
            now &&
              now.classes.some(
                (c) => (entry.courseId && c.courseId === entry.courseId) || (label && c.classCode.toLowerCase() === label)
              )
          )
        });
        continue;
      }

      const sameCode = `att:${normalizeCode(entry.code)}`;
      const owner = official.get(id) || official.get(sameCode);
      if (owner) {
        owner.manual = entry;
        owner.manualKey = id;
        if (entry.override) {
          owner.useManual = true;
          owner.kind = "manual";
          owner.label = entry.label || "";
          owner.sessions = entry.sessions;
        }
        continue;
      }
      items.push({
        id,
        subjectId: subjects.some((s) => s.subjectId === id) ? id : null,
        kind: "manual",
        code: entry.code,
        label: entry.label || "",
        transferable: subjects.some((s) => s.subjectId === id),
        classes: [],
        manual: entry,
        manualKey: id,
        useManual: true,
        sessions: entry.sessions
      });
    }
    return items;
  }

  return {
    BUSY_ID,
    PENDING_PREFIX,
    addDays,
    mondayOf,
    normalizeCode,
    extractHtml,
    looksLikeLogin,
    parseCourseLabel,
    parseEnrolledCourses,
    parseTermOptions,
    parseDate,
    normalizeAttendanceSession,
    parseAttendanceSessions,
    buildEnrolledClass,
    weeklyPatterns,
    studyPhases,
    mergeEnrolledClasses
  };
});
