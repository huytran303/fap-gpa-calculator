const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const Sizes = require("../switcher/class_size_parser.js");

const doc = (html) => new JSDOM(html).window.document;
const TERM = "11111111-2222-3333-4444-555555555555";

const VI = `
<table class="menu"><tr><td>Trang chủ</td></tr></table>
<table>
  <thead><tr><th>STT</th><th>Học kỳ</th><th>Môn học</th><th>Lớp môn</th><th>Thời gian</th><th>Lịch học</th>
  <th>Số lượng sinh viên</th><th>Trạng thái đăng ký</th><th>Thao tác</th></tr></thead>
  <tbody>
    <tr><td>1</td><td>Spring2027</td><td><b>OSG202</b></td><td> <span>AS2105</span>
      </td><td>04/01 - 24/03</td><td>T2: Slot 1<br>T4: Slot 3</td><td><span class="badge"> 29 </span></td>
      <td>Đang mở</td><td><a href="/StudentClasses/Detail/aaa-1?termId=${TERM}">Xem</a></td></tr>
    <tr><td>2</td><td>Spring2027</td><td>OSG202</td><td>IC2113</td><td></td><td></td><td>0</td><td>Đã đóng</td>
      <td><a href="/StudentClasses/Detail/aaa-2?termId=${TERM}">Xem</a></td></tr>
    <tr><td>3</td><td>Spring2027</td><td>OSG202</td><td>IC2114</td><td></td><td></td><td>35 sinh viên</td><td></td><td></td></tr>
    <tr><td>4</td><td>Spring2027</td><td>OSG202</td><td>IC2115</td><td></td><td></td><td>-</td><td></td><td><a href="#">Xem</a></td></tr>
    <tr><td>5</td><td>Spring2027</td><td>OSG202</td><td>IC2116</td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td colspan="9">Hết dữ liệu</td></tr>
  </tbody>
</table>`;

test("extractCourseId reads the id from a detail link only", () => {
  assert.equal(Sizes.extractCourseId(`/StudentClasses/Detail/aaa-1?termId=${TERM}`), "aaa-1");
  assert.equal(Sizes.extractCourseId("https://fap.fpt.edu.vn/StudentClasses/Detail/aaa-1"), "aaa-1");
  assert.equal(Sizes.extractCourseId("/StudentClasses?pageIndex=2"), "");
  assert.equal(Sizes.extractCourseId(null), "");
});

test("A missing or odd count is unknown, never zero", () => {
  assert.equal(Sizes.parseStudentCount(" 27 "), 27);
  assert.equal(Sizes.parseStudentCount("0"), 0);
  assert.equal(Sizes.parseStudentCount("35 sinh viên"), 35);
  assert.equal(Sizes.parseStudentCount("29/30"), 29);
  for (const text of ["", "-", "N/A", "12.5", "abc 3", null, undefined]) {
    assert.equal(Sizes.parseStudentCount(text), null, String(text));
  }
});

test("Reads the class table by its headers, with nested markup and missing pieces", () => {
  const rows = Sizes.parseClassSizes(doc(VI));
  assert.deepEqual(rows[0], {
    courseId: "aaa-1",
    subjectCode: "OSG202",
    subjectText: "OSG202",
    className: "AS2105",
    studentCount: 29,
    registrationStatus: "Đang mở"
  });
  assert.deepEqual(
    rows.map((r) => [r.className, r.courseId, r.studentCount]),
    [["AS2105", "aaa-1", 29], ["IC2113", "aaa-2", 0], ["IC2114", "", 35], ["IC2115", "", null], ["IC2116", "", null]]
  );
});

test("English headers in another order, and pages without the table", () => {
  const en = `<table><tr><th>No.</th><th>Number of students</th><th>Class</th><th>Subject</th><th>Registration status</th></tr>
    <tr><td>1</td><td>27</td><td>SE1801</td><td>Operating Systems (OSG202)</td><td>Open</td></tr></table>`;
  assert.deepEqual(Sizes.parseClassSizes(doc(en)), [
    { courseId: "", subjectCode: "OSG202", subjectText: "Operating Systems (OSG202)", className: "SE1801", studentCount: 27, registrationStatus: "Open" }
  ]);
  assert.equal(Sizes.parseClassSizes(doc("<h1>Đăng nhập với FeID</h1>")), null);
  assert.equal(Sizes.parseClassSizes(doc("<table><tr><th>Lớp môn</th><th>Môn học</th></tr><tr><td>A</td><td>B</td></tr></table>")), null, "no count column");
  assert.deepEqual(Sizes.parseClassSizes(doc("<table><tr><th>Lớp môn</th><th>Số lượng sinh viên</th></tr></table>")), []);
});

test("Counts are matched by course id first, then by subject and class name when unambiguous", () => {
  const rows = [
    { courseId: "c1", subjectText: "OSG202", className: "SE1801", studentCount: 27 },
    { courseId: "", subjectText: "OSG202", className: "SE1802", studentCount: 0 },
    { courseId: "", subjectText: "Networking (NWC204)", className: "SE1802", studentCount: 40 },
    { courseId: "", subjectText: "OSG202", className: "SE1803", studentCount: 30 },
    { courseId: "", subjectText: "OSG202", className: "se1803", studentCount: 31 },
    { courseId: "", subjectText: "OSG2021", className: "SE1804", studentCount: 9 }
  ];
  const entry = (courseId, classShortName, subjectCode = "OSG202") => ({ courseId, classShortName, subjectCode, subjectId: "s1" });

  assert.equal(Sizes.getClassSize(entry("c1", "renamed"), rows), 27, "the id wins over the name");
  assert.equal(Sizes.getClassSize(entry("x", "SE1802"), rows), 0, "zero students is a real count");
  assert.equal(Sizes.getClassSize(entry("x", "SE1802", "NWC204"), rows), 40, "same class name, other subject");
  assert.equal(Sizes.getClassSize(entry("x", "SE1802", "PRF192"), rows), null);
  assert.equal(Sizes.getClassSize(entry("x", "SE1803"), rows), null, "two candidates: no guess");
  assert.equal(Sizes.getClassSize(entry("x", "SE1804"), rows), null, "OSG2021 is not OSG202");
  assert.equal(Sizes.getClassSize(entry("x", "SE9999"), rows), null);

  const entries = [
    { ...entry("c1", "SE1801"), isFull: true },
    { ...entry("zz", "SE1801"), subjectId: "s2", studentCount: 7 }
  ];
  const merged = Sizes.mergeClassSizes(entries, rows, "s1");
  assert.deepEqual(merged.map((e) => [e.studentCount, e.isFull]), [[27, true], [7, undefined]]);
  assert.equal(merged[1], entries[1], "other subjects are left alone");
  assert.equal(entries[0].studentCount, undefined, "the input is not changed");
});
