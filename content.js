// Subjects FPTU does not count toward GPA, used until the user saves their own choice.
const DEFAULT_EXCLUDED = /^(GDQP|ENT|VOV|TRS|ÐSA|ĐSA|LAB|OJS|OJT|OJB|SYB301)/i;
const STORAGE_KEY = "excludedCodes";
const EXPECT_KEY = "expectedGrades";
const MANUAL_KEY = "manualCourses";
const OVERRIDE_KEY = "courseOverrides";
// Which account took over the data saved before storage was split per account.
const OWNER_KEY = "legacyOwner";
const COLLAPSE_OVER = 8;

// Optional columns and merged cells vary between transcript layouts.
const COLUMN_LABELS = {
  term: /^(ky|term)$/,
  semester: /^(hoc ky|semester)$/,
  code: /^(ma (mon( hoc)?|hoc phan)|((subject|course) )?code)$/,
  name: /^(ten (mon( hoc)?|hoc phan)|((subject|course) )?name)$/,
  replaced: /^(mon thay the|replaced? (subject|by)|replacement)$/,
  credit: /^(so )?(tin chi|tc)$|^credits?$/,
  grade: /^(diem( trung binh| tong ket)?|grade|average( grade| mark)?|mark)$/,
  status: /^(trang thai|status)$/,
};
const NOT_A_COURSE = /^(tong|total|sub ?total|cong|ghi chu|note|luu y)\b/;
const EXTRA_TABLE = /ngoai (chuong trinh|khung)|khong thuoc chuong trinh|outside|not in (the )?curriculum|extra ?curricular/;
// Signals only: a plain "Project" course is not a graduation course.
const GRADUATION_CODE = /(^|[_-])GRA([_-]|$)/i;
const GRADUATION_NAME = /graduation (elective|project|thesis)|capstone|final year project|(do an|khoa luan|hoc phan) tot nghiep/;
const PLACEHOLDER_CODE = /(^|[_-])ELE([_-]|$)/i;

const fold = (text) => String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[đĐ]/g, "d").replace(/\s+/g, " ").trim().toLowerCase();
const esc = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const number = (text) => Number(text.trim().replace(",", ".") || NaN);

/** Credits as a number, or null when the cell does not state them ("-", empty, other text). */
function parseCredits(text) {
  const match = fold(text).match(/^(\d+(?:[.,]\d+)?) ?(?:tc|credits?|tin chi)?\.?$/);
  return match ? Number(match[1].replace(",", ".")) : null;
}

/** Status from the wording first; the badge colour only settles wording we do not know. */
function statusOf(text, badgeClass = "") {
  const t = fold(text);
  if (/not pass|fail|khong dat|chua dat|truot|\brot\b/.test(t)) return "failed";
  if (/exempt|mien/.test(t)) return "exempt";
  if (/not start|not yet|chua bat dau|chua hoc/.test(t)) return "notstarted";
  if (/study|learning|in progress|dang hoc/.test(t)) return "studying";
  if (/^(pass|dat|da dat|hoan thanh|complete)/.test(t)) return "passed";
  if (/\bbg-success\b/.test(badgeClass)) return "passed";
  if (/\bbg-danger\b/.test(badgeClass)) return "failed";
  return "none";
}

const isGraduationCourse = (course) =>
  GRADUATION_CODE.test(course.code ?? "") || GRADUATION_NAME.test(fold(course.name));
// A stand-in row such as SE_GRA_ELE that FAP shows until the real subject is known.
const isPlaceholder = (course) =>
  !course.code || PLACEHOLDER_CODE.test(course.code) || /\b(elective|tu chon)\b/.test(fold(course.name));
const isCompleted = (row) => row.status === "passed" || row.status === "exempt";
const isExcluded = (item) => (item.extra ? !excluded.has(`+${item.key}`) : excluded.has(item.key));
const shouldCountTowardsGPA = (row) =>
  !row.dup && row.status === "passed" && row.credit > 0 && Number.isFinite(row.grade) && !isExcluded(row);
// Zero-credit courses cannot move the GPA; unknown credits stay visible so the user can fill them in.
const shouldDisplayForPrediction = (entry) => entry.credit !== 0;
const countsInPrediction = (entry) =>
  entry.credit > 0 && !entry.blocked && entry.counted !== false && !isExcluded(entry);

const defaultExcluded = (rows = parseRows()) => rows.filter((r) => DEFAULT_EXCLUDED.test(r.code)).map((r) => r.key);
let tables = [], excluded, expected, manual, overrides, summary, useDefaultExclusions, pending = [], transcriptRows = [];
let account = "", listOpen = false, editingId = null, writes = {}, writeTimer;

if (typeof document !== "undefined") {
  // Runs on every FAP page: attach to the transcript tables whenever they appear.
  new MutationObserver(findTranscript).observe(document.body, {
    childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ["rowspan", "colspan", "class"],
  });
  window.addEventListener("pagehide", flush);
  findTranscript();
}

function findTranscript() {
  const found = [...document.querySelectorAll("table.fap-sheet")].filter((sheet) => getColumns(sheet));
  if (!found.length) return;
  if (found.length === tables.length && found.every((sheet, i) => sheet === tables[i])) {
    if (summary?.isConnected) refreshTranscript();
    return;
  }
  document.getElementById("gpa-summary")?.closest(".card").remove();
  summary = undefined;
  tables = found;
  init();
}

// ponytail: the account is guessed from the page chrome (FAP's markup is not documented).
// When nothing matches, data stays under the shared pre-1.2 keys exactly as before.
function detectAccount() {
  const field = document.querySelector('#Mssv, input[name="Mssv"], [data-student-code]');
  const chrome_ = [...document.querySelectorAll(
    'header, nav, aside, .navbar, [class*="user"], [class*="profile"], [class*="account"], [id*="user"], [id*="profile"]'
  )].filter((el) => !el.closest("table.fap-sheet")).map((el) => el.textContent).join(" ");
  const found = field?.value || field?.dataset.studentCode ||
    chrome_.match(/[a-z0-9._-]+@(?:fpt|fe)\.edu\.vn/i)?.[0] || chrome_.match(/\b[A-Z]{2}\d{6}\b/)?.[0] || "";
  return found.trim().toLowerCase().replace(/[^a-z0-9._@-]/g, "");
}

function storeKey(name) {
  return account ? `${name}:${account}` : name;
}

function persist(name, value, now = true) {
  writes[storeKey(name)] = value;
  clearTimeout(writeTimer);
  // Typing a grade fires on every keystroke; chrome.storage.sync allows few writes per minute.
  if (now) flush();
  else writeTimer = setTimeout(flush, 600);
}

async function flush() {
  clearTimeout(writeTimer);
  if (!Object.keys(writes).length) return;
  const batch = writes;
  writes = {};
  let failed = false;
  try {
    await chrome.storage.sync.set(batch);
  } catch (_quotaOrSyncError) {
    failed = true;
  }
  const warning = document.getElementById("gpa-store-error");
  if (warning) warning.hidden = !failed;
}

async function loadStore(current) {
  account = detectAccount();
  const names = [STORAGE_KEY, EXPECT_KEY, MANUAL_KEY, OVERRIDE_KEY];
  const stored = await chrome.storage.sync.get([...names, ...names.map(storeKey), OWNER_KEY]);
  if (tables !== current) return false;
  const values = Object.fromEntries(names.map((name) => [name, stored[storeKey(name)]]));

  // Data saved before 1.2 has no owner. Hand it to one account only, and only when it
  // mentions courses on this transcript; the old keys themselves are left untouched.
  const legacyCodes = [...(stored[STORAGE_KEY] ?? []), ...Object.keys(stored[EXPECT_KEY] ?? {})];
  if (account && stored[OWNER_KEY] == null && legacyCodes.length && names.every((name) => values[name] == null)) {
    const mine = new Set(parseRows().map((r) => r.key));
    if (legacyCodes.some((code) => mine.has(code))) {
      values[STORAGE_KEY] = stored[STORAGE_KEY];
      values[EXPECT_KEY] = stored[EXPECT_KEY];
      writes[OWNER_KEY] = account;
      for (const name of [STORAGE_KEY, EXPECT_KEY]) if (values[name] != null) writes[storeKey(name)] = values[name];
      flush();
    }
  }

  useDefaultExclusions = !Array.isArray(values[STORAGE_KEY]);
  excluded = new Set(useDefaultExclusions ? defaultExcluded() : values[STORAGE_KEY]);
  const object = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
  expected = object(values[EXPECT_KEY]);
  overrides = object(values[OVERRIDE_KEY]);
  manual = Array.isArray(values[MANUAL_KEY]) ? values[MANUAL_KEY].filter((m) => m && m.id && m.credit > 0) : [];
  return true;
}

async function init() {
  const current = tables;
  // A rebuild (FAP swapped or added a table) must not lose grades still waiting to be written.
  await flush();
  if (!(await loadStore(current)) || !current[0].isConnected) return;

  const num = (attrs) => `<input type="number" class="form-control form-control-sm text-center" ${attrs}>`;
  summary = document.createElement("div");
  summary.className = "card mb-3";
  summary.innerHTML = `<div class="card-body">
    <div id="gpa-summary"></div>
    <hr>
    <h5 class="mb-3">Dự đoán điểm</h5>
    <div class="alert alert-warning py-2 small" id="gpa-store-error" hidden>Không lưu được vào bộ nhớ Chrome (đầy hoặc lỗi đồng bộ). Điểm đã nhập chỉ giữ đến khi tải lại trang.</div>
    <div class="row g-3">
      <div class="col-md-7">
        <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
          <span class="fw-semibold">Điểm dự kiến các môn chưa hoàn thành</span>
          <button type="button" class="btn btn-link btn-sm p-0" data-clear-expected>Xoá điểm đã điền</button>
        </div>
        <div id="gpa-pending-stats" class="text-muted small mb-1"></div>
        <ul id="gpa-pending" class="list-group overflow-auto"></ul>
        <div class="d-flex flex-wrap align-items-center gap-3 mt-2">
          <button type="button" class="btn btn-outline-primary btn-sm" data-add-manual>+ Thêm môn dự kiến</button>
          <button type="button" class="btn btn-link btn-sm p-0" data-toggle-list hidden></button>
        </div>
        <div id="gpa-manual-form" class="border rounded p-2 mt-2" hidden>
          <div class="row g-2">
            <div class="col-4"><input name="code" class="form-control form-control-sm" maxlength="20" placeholder="Mã môn" aria-label="Mã môn"></div>
            <div class="col-8"><input name="name" class="form-control form-control-sm" maxlength="100" placeholder="Tên môn" aria-label="Tên môn"></div>
            <div class="col-4"><input name="credit" type="number" min="0.5" step="0.5" class="form-control form-control-sm" placeholder="Tín chỉ" aria-label="Số tín chỉ"></div>
            <div class="col-4"><input name="grade" type="number" min="0" max="10" step="0.1" class="form-control form-control-sm" placeholder="Điểm dự kiến" aria-label="Điểm dự kiến"></div>
            <div class="col-4"><input name="term" class="form-control form-control-sm" maxlength="20" placeholder="Học kỳ" aria-label="Học kỳ"></div>
          </div>
          <label class="form-check small mt-2 mb-1"><input type="checkbox" name="counted" class="form-check-input"> Tính vào GPA dự kiến</label>
          <div class="text-danger small" data-form-error></div>
          <div class="d-flex gap-2 mt-1">
            <button type="button" class="btn btn-primary btn-sm" data-save-manual>Lưu</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" data-cancel-manual>Hủy</button>
          </div>
        </div>
      </div>
      <div class="col-md-5">
        <div class="border rounded p-3 h-100">
          <div class="text-muted small">GPA dự kiến</div>
          <div id="gpa-expected" class="mb-3"></div>
          <div class="d-flex gap-3 mb-2">
            <label class="small">GPA mục tiêu ${num('id="gpa-target" style="width:80px" min="0" max="10" step="0.01" placeholder="8.5"')}</label>
          </div>
          <div id="gpa-predict" class="small"></div>
        </div>
      </div>
    </div>
  </div>`;
  (current[0].closest(".card") ?? current[0]).before(summary);
  summary.addEventListener("click", onClick);
  // Scrolling over a focused number input would change its value; drop focus so the page scrolls instead.
  summary.addEventListener("wheel", (e) => e.target.type === "number" && e.target.blur(), { passive: true });
  summary.addEventListener("input", (e) => {
    const id = e.target.dataset.code;
    if (!id) {
      if (e.target.id === "gpa-target") predict();
      return;
    }
    const raw = e.target.value.trim();
    const value = Number(raw.replace(",", "."));
    const valid = raw !== "" && value >= 0 && value <= 10;
    e.target.classList.toggle("is-invalid", raw !== "" && !valid);
    valid ? (expected[id] = value) : delete expected[id];
    persist(EXPECT_KEY, expected, false);
    predict();
  });
  summary.addEventListener("change", (e) => {
    const id = e.target.dataset.credit;
    if (!id) return;
    const credit = parseCredits(e.target.value);
    if (!(credit > 0)) return e.target.classList.add("is-invalid");
    setOverride(id, { credit });
  });
  // FAP may wrap the page in its own form: Enter must save the course, not submit that form.
  summary.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !e.target.closest("#gpa-manual-form")) return;
    e.preventDefault();
    saveManual();
  });

  refreshTranscript(true);
}

function onClick(e) {
  const hit = (name) => e.target.closest(`[data-${name}]`)?.dataset;
  const chip = hit("include");
  if (chip) setExcluded(chip.include, chip.extra === "1", false);
  if (hit("reset")) {
    useDefaultExclusions = true;
    excluded = new Set(defaultExcluded());
    save();
  }
  if (hit("clear-expected")) {
    expected = {};
    persist(EXPECT_KEY, expected);
    summary.querySelectorAll("[data-code]").forEach((i) => {
      i.value = "";
      i.classList.remove("is-invalid");
    });
    predict();
  }
  if (hit("toggle-list")) {
    listOpen = !listOpen;
    renderPending();
  }
  if (hit("add-manual")) openManualForm(null);
  if (hit("edit-manual")) openManualForm(manual.find((m) => m.id === hit("edit-manual").editManual));
  if (hit("cancel-manual")) document.getElementById("gpa-manual-form").hidden = true;
  if (hit("save-manual")) saveManual();
  if (hit("delete-manual")) removeManual(hit("delete-manual").deleteManual);
  if (hit("separate")) setOverride(hit("separate").separate, { separate: true });
  const merge = hit("merge");
  if (merge) {
    // The official course takes over; a grade typed for the manual one is kept.
    if (!Number.isFinite(expected[merge.into]) && Number.isFinite(expected[merge.merge])) {
      expected[merge.into] = expected[merge.merge];
    }
    removeManual(merge.merge);
  }
}

function setOverride(id, patch) {
  overrides[id] = { ...overrides[id], ...patch };
  persist(OVERRIDE_KEY, overrides);
  renderPending();
  predict();
}

function openManualForm(record) {
  const form = document.getElementById("gpa-manual-form");
  editingId = record?.id ?? null;
  const field = (name) => form.querySelector(`[name="${name}"]`);
  for (const name of ["code", "name", "credit", "term"]) field(name).value = record?.[name] ?? "";
  field("grade").value = record ? expected[record.id] ?? "" : "";
  field("counted").checked = record?.counted !== false;
  form.querySelector("[data-form-error]").textContent = "";
  form.hidden = false;
  field("code").focus();
}

function saveManual() {
  const form = document.getElementById("gpa-manual-form");
  const value = (name) => form.querySelector(`[name="${name}"]`).value.trim();
  const credit = parseCredits(value("credit"));
  const gradeText = value("grade").replace(",", ".");
  const grade = Number(gradeText);
  const error =
    !value("code") && !value("name") ? "Nhập mã môn hoặc tên môn."
    : !(credit > 0 && credit <= 60) ? "Số tín chỉ phải là số dương hợp lệ."
    : gradeText !== "" && !(grade >= 0 && grade <= 10) ? "Điểm dự kiến phải từ 0 đến 10, hoặc để trống."
    : "";
  form.querySelector("[data-form-error]").textContent = error;
  if (error) return;

  const id = editingId ?? `manual:${Date.now().toString(36)}${manual.length}`;
  const record = { id, code: value("code"), name: value("name"), credit, term: value("term"),
    counted: form.querySelector('[name="counted"]').checked };
  manual = [...manual.filter((m) => m.id !== id), record];
  gradeText === "" ? delete expected[id] : (expected[id] = grade);
  form.hidden = true;
  persist(MANUAL_KEY, manual);
  persist(EXPECT_KEY, expected);
  renderPending();
  predict();
}

function removeManual(id) {
  manual = manual.filter((m) => m.id !== id);
  delete expected[id];
  delete overrides[id];
  persist(MANUAL_KEY, manual);
  persist(EXPECT_KEY, expected);
  persist(OVERRIDE_KEY, overrides);
  renderPending();
  predict();
}

/**
 * Courses the student can still enter a grade for: unfinished transcript courses plus the
 * ones added by hand. An entry may be shown without being counted (see countsInPrediction).
 */
function buildEntries(rows, manualList, fixes) {
  const live = rows.filter((r) => !r.dup);
  // Retakes share a code; different courses behind one stand-in code are told apart by name.
  const groupOf = (r) => (isPlaceholder(r) ? `${r.key}|${fold(r.name)}` : r.key);
  const firstGroup = new Map();
  const entries = [];
  for (const [group, attempts] of Map.groupBy(live, groupOf)) {
    const first = attempts[0];
    if (!firstGroup.has(first.key)) firstGroup.set(first.key, group);
    if (attempts.some(isCompleted)) continue;
    const open = attempts.filter((r) => r.status !== "failed");
    // Several open stand-in rows are separate slots; otherwise the last attempt supplies the credits.
    const slots = isPlaceholder(first) && open.length ? open : [open.at(-1) ?? attempts.at(-1)];
    // The first group keeps the bare code as id, so grades saved by older versions still match.
    const base = firstGroup.get(first.key) === group ? first.key : group;
    slots.forEach((r, i) => {
      const id = i ? `${base}#${i + 1}` : base;
      entries.push({
        id, key: r.key, extra: r.extra, code: r.code, name: r.name, replacedBy: r.replacedBy,
        credit: r.credit ?? fixes[id]?.credit ?? null, missingCredit: r.credit == null,
        graduation: isGraduationCourse(r), placeholder: isPlaceholder(r),
      });
    });
  }

  // Never count a stand-in next to the real course that replaces it.
  const keys = new Map(live.map((r) => [r.key.toUpperCase(), r.key]));
  for (const e of entries) {
    const by = String(e.replacedBy ?? "").split(/[\s,;/|]+/)
      .find((code) => code.toUpperCase() !== e.key.toUpperCase() && keys.has(code.toUpperCase()));
    if (by) e.blocked = `Đã có ${by} thay thế trên bảng điểm.`;
  }
  const actual = [...new Set(live.filter((r) => isGraduationCourse(r) && !isPlaceholder(r)).map((r) => r.code))];
  entries.filter((e) => e.graduation && e.placeholder && !e.blocked).slice(0, actual.length).forEach((e, i) => {
    e.blocked = `Có thể trùng với ${actual[i]} đã có trên bảng điểm.`;
    e.canSeparate = true;
  });
  for (const e of entries) if (fixes[e.id]?.separate) delete e.blocked;

  const official = [...entries];
  for (const m of manualList) {
    const code = m.code.toUpperCase();
    const e = { id: m.id, key: m.id, code: m.code, name: m.name, credit: m.credit, term: m.term,
      manual: true, counted: m.counted !== false, graduation: isGraduationCourse(m) };
    const done = code && live.some((r) => r.code.toUpperCase() === code && isCompleted(r));
    const same = code && official.find((o) => o.code.toUpperCase() === code);
    const alike = !fixes[m.id]?.separate && e.graduation &&
      official.find((o) => o.graduation && o.placeholder && !o.blocked);
    if (done) e.blocked = `${m.code} đã hoàn thành trên bảng điểm nên không tính thêm.`;
    else if (same) Object.assign(e, { blocked: `${m.code} đã có trên bảng điểm.`, mergeInto: same });
    else if (alike) Object.assign(e, { blocked: `Có thể trùng với ${alike.code || alike.name} trên bảng điểm.`, mergeInto: alike, canSeparate: true });
    entries.push(e);
  }
  // Graduation courses first: they carry the most credits and used to sit below the fold.
  return entries.filter(shouldDisplayForPrediction)
    .sort((a, b) => Number(b.graduation) - Number(a.graduation));
}

function entryItem(entry) {
  const li = document.createElement("li");
  li.className = "list-group-item px-2";
  li.dataset.row = entry.id;
  li.innerHTML = `<div class="d-flex align-items-center gap-2">
      <span class="fw-semibold text-nowrap"></span>
      <span class="text-muted small text-truncate flex-grow-1" style="min-width:0"></span>
      <span class="small text-nowrap flex-shrink-0"></span>
      <input type="number" class="form-control form-control-sm text-center flex-shrink-0" style="width:80px" min="0" max="10" step="0.1" placeholder="Điểm" aria-label="Điểm dự kiến">
    </div>
    <div class="small d-flex flex-wrap align-items-center gap-2 mt-1"></div>`;
  const [code, name, credits, input] = li.firstElementChild.children;
  const extras = li.lastElementChild;
  code.textContent = entry.code;
  name.textContent = name.title = [entry.name, entry.term && `kỳ ${entry.term}`].filter(Boolean).join(" · ");
  credits.textContent = entry.credit == null ? "? TC" : `${entry.credit} TC`;
  input.dataset.code = entry.id;
  input.value = expected[entry.id] ?? "";

  const add = (tag, className, text, data = {}) => {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    if (tag === "button") el.type = "button";
    Object.assign(el.dataset, data);
    extras.append(el);
    return el;
  };
  const link = "btn btn-link btn-sm p-0";
  if (entry.graduation) add("span", "badge bg-primary-subtle text-primary-emphasis border border-primary-subtle", "Tốt nghiệp");
  if (entry.manual) add("span", "badge bg-secondary-subtle text-secondary-emphasis border border-secondary-subtle", "Thêm thủ công");
  if (entry.missingCredit) {
    add("span", "badge bg-warning-subtle text-warning-emphasis border border-warning-subtle",
      entry.credit == null ? "Thiếu tín chỉ, chưa tính" : "Tín chỉ tự nhập");
    const fix = add("input", "form-control form-control-sm text-center", "", { credit: entry.id });
    Object.assign(fix, { type: "number", min: 0.5, step: 0.5, placeholder: "Số TC", value: entry.credit ?? "" });
    fix.style.width = "80px";
    fix.setAttribute("aria-label", `Số tín chỉ của ${entry.code || entry.name}`);
  }
  if (entry.blocked) add("span", "text-warning-emphasis", entry.blocked);
  if (entry.mergeInto) add("button", link, `Dùng ${entry.mergeInto.code || entry.mergeInto.name}`, { merge: entry.id, into: entry.mergeInto.id });
  if (entry.canSeparate) add("button", link, "Tính riêng", { separate: entry.id });
  if (entry.manual) {
    add("button", link, "Sửa", { editManual: entry.id });
    add("button", `${link} text-danger`, "Xóa", { deleteManual: entry.id });
  }
  if (!extras.childElementCount) extras.remove();
  return li;
}

function renderPending() {
  pending = buildEntries(transcriptRows, manual, overrides);
  const list = document.getElementById("gpa-pending");
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.code : null;
  list.replaceChildren(...pending.map(entryItem));
  if (!pending.length) list.innerHTML = '<li class="list-group-item text-muted small">Không có môn chưa hoàn thành.</li>';
  // Short lists show in full; long ones collapse behind an explicit toggle.
  const long = pending.length > COLLAPSE_OVER;
  list.style.maxHeight = long && !listOpen ? "320px" : "";
  const toggle = summary.querySelector("[data-toggle-list]");
  toggle.hidden = !long;
  toggle.textContent = listOpen ? "Thu gọn" : `Xem tất cả ${pending.length} môn`;
  if (focused) [...list.querySelectorAll("[data-code]")].find((i) => i.dataset.code === focused)?.focus();
}

function refreshTranscript(force = false) {
  const rows = parseRows();
  // Ignore our own DOM updates, but pick up rows/grades loaded after initialization.
  if (!force && tables.every((sheet) => sheet.tHead.querySelector(".gpa-col")) &&
    rows.every((row) => row.tr.querySelector(".gpa-col input")) &&
    rows.length === transcriptRows.length && rows.every((row, i) =>
    Object.keys(row).every((key) => Object.is(row[key], transcriptRows[i][key])))) return;
  transcriptRows = rows;
  if (useDefaultExclusions) excluded = new Set(defaultExcluded(rows));
  renderPending();

  for (const sheet of tables) {
    if (sheet.tHead.querySelector(".gpa-col")) continue;
    const th = document.createElement("th");
    th.className = "text-center gpa-col";
    th.textContent = "GPA";
    th.rowSpan = sheet.tHead.rows.length;
    sheet.tHead.rows[0].prepend(th);
  }
  for (const row of rows) {
    let box = row.tr.querySelector(".gpa-col input");
    if (!box) {
      const td = document.createElement("td");
      td.className = "text-center gpa-col";
      box = document.createElement("input");
      box.type = "checkbox";
      box.className = "form-check-input";
      box.addEventListener("change", () => setExcluded(box.dataset.excludeCode, box.dataset.extra === "1", !box.checked));
      td.append(box);
      row.tr.prepend(td);
    }
    box.dataset.excludeCode = row.key;
    box.dataset.extra = row.extra ? "1" : "";
    box.disabled = row.dup;
    box.title = row.dup ? "Đã tính ở bảng khác" : "Tính vào GPA";
  }
  render();
}

// Courses in an out-of-curriculum table stay out until ticked, stored as "+key".
function setExcluded(key, extra, on) {
  useDefaultExclusions = false;
  const token = extra ? `+${key}` : key;
  on !== extra ? excluded.add(token) : excluded.delete(token);
  save();
}

function save() {
  persist(STORAGE_KEY, [...excluded]);
  render();
}

function tableLabel(sheet) {
  const before = sheet.previousElementSibling;
  return fold([
    sheet.caption?.textContent,
    sheet.closest(".card")?.querySelector(".card-header, .card-title, h1, h2, h3, h4, h5, h6")?.textContent,
    before?.matches("h1, h2, h3, h4, h5, h6") && before.textContent,
  ].filter(Boolean).join(" "));
}

function parseRows() {
  const seen = new Map();
  return tables.flatMap((sheet) => {
    const columns = getColumns(sheet);
    if (!columns) return [];
    const extra = EXTRA_TABLE.test(tableLabel(sheet));
    return [...sheet.tBodies].flatMap((body) => expandRows([...body.rows])).flatMap(({ tr, cells }) => {
      const cell = (key) => cells[columns[key]];
      const text = (key) => cell(key)?.textContent.replace(/\s+/g, " ").trim() ?? "";
      const code = text("code") === "-" ? "" : text("code");
      const name = text("name");
      // Group headings, totals and notes merge the code/name/credit cells or carry no course data.
      if (!cell("name") || cell("code") === cell("name") || cell("name") === cell("credit") ||
        (!code && !name) || NOT_A_COURSE.test(fold(code || name))) return [];
      const credit = parseCredits(text("credit"));
      if (!code && credit == null && !isGraduationCourse({ name })) return [];

      const key = code || `name:${fold(name)}`;
      const grade = number(text("grade"));
      const status = statusOf(text("status"), cell("status")?.querySelector('[class*="bg-"]')?.className);
      // The same attempt listed again in another table must not be counted twice.
      const signature = [key, text("term"), text("semester"), grade, status].join("|");
      const dup = seen.has(signature) && seen.get(signature) !== sheet;
      if (!dup) seen.set(signature, sheet);
      return {
        tr, term: text("term"), semester: text("semester"), code, key, name, credit, grade, status,
        replacedBy: text("replaced").replace(/^-$/, ""), extra, dup,
      };
    });
  });
}

// Expand merged cells to their logical column positions, ignoring injected GPA cells.
function expandRows(rows) {
  const grid = rows.map(() => []);
  return rows.map((tr, index) => {
    let column = 0;
    for (const cell of [...tr.cells].filter((cell) => !cell.classList.contains("gpa-col"))) {
      while (grid[index][column]) column++;
      const end = cell.rowSpan === 0 ? rows.length : Math.min(rows.length, index + cell.rowSpan);
      for (let row = index; row < end; row++) {
        for (let offset = 0; offset < cell.colSpan; offset++) grid[row][column + offset] = cell;
      }
      column += cell.colSpan;
    }
    return { tr, cells: grid[index] };
  });
}

function getColumns(sheet) {
  if (!sheet.tHead) return null;
  const columns = {};
  for (const { cells } of expandRows([...sheet.tHead.rows])) {
    cells.forEach((cell, index) => {
      const label = fold(cell.textContent);
      for (const [key, pattern] of Object.entries(COLUMN_LABELS)) {
        if (cell.colSpan === 1 && pattern.test(label)) columns[key] = index;
      }
    });
  }
  return ["code", "name", "credit", "grade", "status"].every((key) => key in columns) ? columns : null;
}

function weighted(rows) {
  const credits = rows.reduce((s, r) => s + r.credit, 0);
  const points = rows.reduce((s, r) => s + r.credit * r.grade, 0);
  return { credits, points, gpa: credits ? points / credits : 0 };
}

/**
 * current: { credits, points } of finished, counted courses.
 * entries: [{ credit, grade }] counted unfinished courses; a non-finite grade means "not entered".
 * need/max are null when there is no target or nothing left to fill in.
 */
function computePrediction(current, entries, target) {
  const filled = entries.filter((e) => Number.isFinite(e.grade));
  const credits = current.credits + filled.reduce((s, e) => s + e.credit, 0);
  const points = current.points + filled.reduce((s, e) => s + e.credit * e.grade, 0);
  const remaining = entries.reduce((s, e) => s + (Number.isFinite(e.grade) ? 0 : e.credit), 0);
  const canSolve = Number.isFinite(target) && remaining > 0;
  return {
    credits, remaining, filled: filled.length,
    gpa: credits ? points / credits : 0,
    currentGpa: current.credits ? current.points / current.credits : 0,
    need: canSolve ? (target * (credits + remaining) - points) / remaining : null,
    max: canSolve ? (points + 10 * remaining) / (credits + remaining) : null,
  };
}

// Expected GPA from entered grades, and the average needed on the rest to reach the target.
function predict() {
  const active = pending.filter(countsInPrediction);
  const target = parseFloat(document.getElementById("gpa-target").value);
  const result = computePrediction(
    weighted(transcriptRows.filter(shouldCountTowardsGPA)),
    active.map((e) => ({ credit: e.credit, grade: expected[e.id] })),
    target
  );
  for (const li of document.querySelectorAll("#gpa-pending [data-row]")) {
    li.style.opacity = countsInPrediction(pending.find((e) => e.id === li.dataset.row)) ? "" : "0.5";
  }

  const missing = pending.filter((e) => e.credit == null && !e.blocked && e.counted !== false && !isExcluded(e));
  const plannedCredits = active.reduce((s, e) => s + e.credit, 0);
  document.getElementById("gpa-pending-stats").textContent = pending.length
    ? [`${pending.length} môn chưa hoàn thành`, `${plannedCredits} TC dự kiến`,
        `đã nhập điểm ${pending.filter((e) => Number.isFinite(expected[e.id])).length}/${pending.length}`,
        missing.length && `${missing.length} môn thiếu tín chỉ`].filter(Boolean).join(" · ")
    : "";

  const diff = result.gpa - result.currentGpa;
  document.getElementById("gpa-expected").innerHTML = `
    <span class="fs-3 fw-semibold text-primary">${result.gpa.toFixed(2)}</span>
    ${result.filled && Math.abs(diff) >= 0.005 ? `<span class="small ${diff > 0 ? "text-success" : "text-danger"}">${diff > 0 ? "▲" : "▼"} ${Math.abs(diff).toFixed(2)}</span>` : ""}
    <div class="text-muted small">${result.credits} tín chỉ · hiện tại ${result.currentGpa.toFixed(2)}</div>
    ${missing.length ? `<div class="alert alert-warning py-1 px-2 mt-2 mb-0 small">Kết quả chưa đầy đủ: ${missing.length} môn thiếu tín chỉ nên chưa được tính. Nhập số tín chỉ ở danh sách bên cạnh.</div>` : ""}`;

  const { remaining, need, max } = result;
  const out = document.getElementById("gpa-predict");
  if (Number.isNaN(target)) {
    out.innerHTML = '<span class="text-muted">Nhập GPA mục tiêu để xem cần đạt bao nhiêu.</span>';
    return;
  }
  if (!remaining) {
    out.innerHTML =
      result.gpa >= target
        ? `<div class="alert alert-success py-2 mb-0">Với điểm dự kiến này, bạn đạt mục tiêu ${target.toFixed(2)}.</div>`
        : `<div class="alert alert-warning py-2 mb-0">Với điểm dự kiến này, GPA chưa đạt mục tiêu ${target.toFixed(2)}. Xoá điểm một môn để xem môn đó cần bao nhiêu.</div>`;
    return;
  }
  out.innerHTML =
    need > 10
      ? `<div class="alert alert-danger py-2 mb-0">Không thể đạt ${target.toFixed(2)}. Kể cả được 10 hết ${remaining} TC còn lại thì GPA tối đa là ${max.toFixed(2)}.</div>`
      : need <= 0
        ? `<div class="alert alert-success py-2 mb-0">Chắc chắn đạt ${target.toFixed(2)}, chỉ cần qua môn.</div>`
        : `<div class="alert alert-primary py-2 mb-0">Cần trung bình <b class="fs-5">${need.toFixed(2)}</b> cho ${remaining} TC môn chưa điền điểm.</div>`;
}

function render() {
  const rows = transcriptRows;
  const counted = rows.filter(shouldCountTowardsGPA);
  for (const r of rows) {
    const off = r.dup || isExcluded(r);
    r.tr.style.opacity = off ? "0.5" : "";
    r.tr.querySelector(".gpa-col input").checked = !off;
  }
  const excludedRows = rows.filter((r) => !r.dup && isExcluded(r));
  const excludedChips = excludedRows.length
    ? excludedRows
        .map((r) => `<button type="button" class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle me-1 mb-1" data-include="${esc(r.key)}" data-extra="${r.extra ? 1 : ""}" title="Bấm để tính lại vào GPA">${esc(r.code || r.name)}${Number.isNaN(r.grade) ? "" : ": " + r.grade.toFixed(1)} (${r.credit ?? "?"}TC) ✕</button>`)
        .join("")
    : '<span class="text-muted small">Không có</span>';

  const byTerm = Map.groupBy(counted, (r) => r.term);
  const total = weighted(counted);
  const termRows = [...byTerm]
    .map(([term, rows]) => {
      const { credits, gpa } = weighted(rows);
      const subjects = rows
        .map((r) => `<span class="badge bg-light text-body border me-1 mb-1">${esc(r.code || r.name)}: ${r.grade.toFixed(1)} (${r.credit}TC)</span>`)
        .join("");
      return `<tr><td class="text-nowrap">Kỳ ${esc(term)}</td><td class="text-center">${credits}</td><td class="text-center fw-semibold">${gpa.toFixed(2)}</td><td>${subjects}</td></tr>`;
    })
    .join("");

  document.getElementById("gpa-summary").innerHTML = `
    <h4 class="mb-2">GPA: <span class="text-primary">${total.gpa.toFixed(2)}</span>
      <small class="text-muted fs-6">(${total.credits} tín chỉ, ${counted.length} môn)</small></h4>
    <p class="text-muted small mb-2">Chỉ tính môn Đạt có điểm. Bỏ tick ở cột GPA để loại môn khỏi GPA.</p>
    <div class="mb-3">
      <div class="d-flex align-items-center gap-2 mb-1">
        <span class="fw-semibold">Đã bỏ khỏi GPA (${excludedRows.length})</span>
        <button type="button" class="btn btn-link btn-sm p-0" data-reset>Khôi phục mặc định</button>
      </div>
      ${excludedChips}
    </div>
    <table class="table table-sm align-middle mb-0">
      <thead><tr><th>Kỳ</th><th class="text-center">Tín chỉ</th><th class="text-center">GPA</th><th>Môn được tính</th></tr></thead>
      <tbody>${termRows}</tbody>
    </table>`;
  predict();
}

if (typeof module === "object" && module.exports) {
  module.exports = { parseCredits, statusOf, isGraduationCourse, computePrediction };
}
