/**
 * Reads how many students each class has from FAP's /StudentClasses list.
 * Pure functions only. The count is extra information: it never decides
 * whether a class is full or can be transferred to.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.FapClassSizes = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // First match wins: "Lớp môn" is the class, "Môn học" the subject.
  const COLUMNS = [
    ["count", /\b(so luong|si so|sinh vien|students?|enrolled)\b/],
    ["status", /\b(trang thai|status)\b/],
    ["className", /\b(lop|class|course|group)\b/],
    ["subject", /\b(mon|subject)\b/]
  ];

  const clean = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
  const fold = (text) =>
    clean(text)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase();
  const normalize = (text) => clean(text).toUpperCase();

  function toDocument(input) {
    return typeof input === "string" ? new DOMParser().parseFromString(input, "text/html") : input;
  }

  /** "/StudentClasses/Detail/<courseId>?termId=..." -> "<courseId>" */
  function extractCourseId(href) {
    const match = String(href || "").match(/\/StudentClasses\/Detail\/([^/?#]+)/i);
    return match ? decodeURIComponent(match[1]) : "";
  }

  /** A whole number of students, or null. Missing or odd text is never 0. */
  function parseStudentCount(text) {
    const match = clean(text).match(/^(\d{1,4})(?!\d)(?![.,]\d)/);
    return match ? Number(match[1]) : null;
  }

  /** "Operating Systems (OSG202)" or "OSG202 - Operating Systems" -> "OSG202" */
  function subjectCodeOf(text) {
    const value = clean(text);
    const bracket = value.match(/\(([^()]+)\)\s*$/);
    if (bracket) return bracket[1].trim();
    return value.split(/\s+[-–—:]\s+|\s{2,}/)[0].trim();
  }

  /** True when a subject cell names this subject code as a whole word. */
  function subjectMatches(subjectText, code) {
    const wanted = normalize(code);
    if (!wanted) return false;
    const text = normalize(subjectText);
    let from = text.indexOf(wanted);
    while (from >= 0) {
      const before = text[from - 1] || " ";
      const after = text[from + wanted.length] || " ";
      if (!/[A-Z0-9]/.test(before) && !/[A-Z0-9]/.test(after)) return true;
      from = text.indexOf(wanted, from + 1);
    }
    return false;
  }

  /**
   * Rows of the class list table, found by its headers (Vietnamese or English).
   * Null when the page has no such table; [] when the table has no data rows.
   * Each row: { courseId, subjectCode, subjectText, className, studentCount, registrationStatus }
   */
  function parseClassSizes(input) {
    const doc = toDocument(input);
    for (const table of doc.querySelectorAll("table")) {
      const headRow =
        Array.from(table.querySelectorAll("thead tr")).pop() ||
        Array.from(table.querySelectorAll("tr")).find((tr) => tr.querySelector("th"));
      if (!headRow) continue;
      const columns = {};
      Array.from(headRow.children).forEach((cell, index) => {
        const text = fold(cell.textContent);
        const match = COLUMNS.find(([name, pattern]) => columns[name] === undefined && pattern.test(text));
        if (match) columns[match[0]] = index;
      });
      if (columns.count === undefined || columns.className === undefined) continue;

      const rows = [];
      for (const tr of table.querySelectorAll("tr")) {
        if (tr.closest("table") !== table || tr === headRow || tr.closest("thead")) continue;
        const cells = Array.from(tr.children);
        // "No data" rows span the table in a single cell.
        if (cells.length <= Math.max(columns.count, columns.className) || !tr.querySelector("td")) continue;
        const text = (name) => (columns[name] !== undefined && cells[columns[name]] ? clean(cells[columns[name]].textContent) : "");
        const link = Array.from(tr.querySelectorAll("a[href]")).find((a) => extractCourseId(a.getAttribute("href")));
        const className = text("className");
        if (!className) continue;
        rows.push({
          courseId: link ? extractCourseId(link.getAttribute("href")) : "",
          subjectCode: subjectCodeOf(text("subject")),
          subjectText: text("subject"),
          className,
          studentCount: parseStudentCount(text("count")),
          registrationStatus: text("status")
        });
      }
      return rows;
    }
    return null;
  }

  /**
   * Student count of one class entry from the rows of its term:
   *   1. the same course id;
   *   2. else the one row with the same subject code and class name.
   * A class name alone is never enough: subjects reuse class names.
   */
  function getClassSize(entry, rows) {
    const byId = rows.find((row) => row.courseId && row.courseId === String(entry.courseId));
    if (byId) return byId.studentCount;
    const name = normalize(entry.classShortName);
    const same = rows.filter(
      (row) => name && normalize(row.className) === name && subjectMatches(row.subjectText, entry.subjectCode)
    );
    return same.length === 1 ? same[0].studentCount : null;
  }

  /** Entries of one subject with studentCount filled in; other entries are returned as they are. */
  function mergeClassSizes(courseEntries, rows, subjectId) {
    return courseEntries.map((entry) =>
      entry.subjectId === subjectId ? { ...entry, studentCount: getClassSize(entry, rows) } : entry
    );
  }

  return {
    extractCourseId,
    parseStudentCount,
    subjectMatches,
    parseClassSizes,
    getClassSize,
    mergeClassSizes
  };
});
