// Subjects FPTU does not count toward GPA, used until the user saves their own choice.
const DEFAULT_EXCLUDED = /^(GDQP|ENT|VOV|TRS|ÐSA|ĐSA|LAB|OJS|OJT|OJB|SYB301)/i;
const STORAGE_KEY = "excludedCodes";
const EXPECT_KEY = "expectedGrades";

// Optional columns and merged cells vary between transcript layouts.
const COLUMN_LABELS = {
  term: /^(ky|term)$/,
  semester: /^(hoc ky|semester)$/,
  code: /^(ma mon( hoc)?|((subject|course) )?code)$/,
  name: /^(ten mon( hoc)?|((subject|course) )?name)$/,
  credit: /^(so )?tin chi$|^credits?$/,
  grade: /^(diem( trung binh)?|grade|average( grade| mark)?|mark)$/,
  status: /^(trang thai|status)$/,
};
const number = (text) => Number(text.trim().replace(",", ".") || NaN);

const defaultExcluded = () => parseRows().filter((r) => DEFAULT_EXCLUDED.test(r.code)).map((r) => r.code);
let table, excluded, expected, summary, useDefaultExclusions, pending = [], transcriptRows = [];

// Runs on every FAP page: attach to the transcript table whenever one appears.
new MutationObserver(findTranscript).observe(document.body, {
  childList: true, subtree: true, characterData: true,
  attributes: true, attributeFilter: ["rowspan", "colspan", "class"],
});
findTranscript();

function findTranscript() {
  const found = [...document.querySelectorAll("table.fap-sheet")].find((sheet) => getColumns(sheet));
  if (!found) return;
  if (found === table) {
    if (summary?.isConnected) refreshTranscript();
    return;
  }
  found.dataset.gpa = "1";
  document.getElementById("gpa-summary")?.closest(".card").remove();
  summary = undefined;
  table = found;
  init();
}

async function init() {
  const currentTable = table;
  const stored = await chrome.storage.sync.get([STORAGE_KEY, EXPECT_KEY]);
  if (table !== currentTable || !currentTable.isConnected) return;
  useDefaultExclusions = stored[STORAGE_KEY] == null;
  excluded = new Set(stored[STORAGE_KEY] ?? defaultExcluded());
  expected = stored[EXPECT_KEY] ?? {};

  const num = (attrs) => `<input type="number" class="form-control form-control-sm text-center" style="width:80px" ${attrs}>`;
  summary = document.createElement("div");
  summary.className = "card mb-3";
  summary.innerHTML = `<div class="card-body">
    <div id="gpa-summary"></div>
    <hr>
    <h5 class="mb-3">Dự đoán điểm</h5>
    <div class="row g-3">
      <div class="col-md-7">
        <div class="d-flex align-items-center gap-2 mb-1">
          <span class="fw-semibold">Điểm dự kiến các môn đang học</span>
          <button type="button" class="btn btn-link btn-sm p-0" data-clear-expected>Xoá điểm đã điền</button>
        </div>
        <ul id="gpa-pending" class="list-group overflow-auto" style="max-height:240px"></ul>
      </div>
      <div class="col-md-5">
        <div class="border rounded p-3 h-100">
          <div class="text-muted small">GPA dự kiến</div>
          <div id="gpa-expected" class="mb-3"></div>
          <div class="d-flex gap-3 mb-2">
            <label class="small">GPA mục tiêu ${num('id="gpa-target" min="0" max="10" step="0.01" placeholder="8.5"')}</label>
          </div>
          <div id="gpa-predict" class="small"></div>
        </div>
      </div>
    </div>
  </div>`;
  (table.closest(".card") ?? table).before(summary);
  summary.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-include]");
    if (chip) setExcluded(chip.dataset.include, false);
    if (e.target.closest("[data-reset]")) {
      useDefaultExclusions = true;
      excluded = new Set(defaultExcluded());
      save();
    }
    if (e.target.closest("[data-clear-expected]")) {
      expected = {};
      chrome.storage.sync.set({ [EXPECT_KEY]: expected });
      summary.querySelectorAll("[data-code]").forEach((i) => (i.value = ""));
      predict();
    }
  });
  // Scrolling over a focused number input would change its value; drop focus so the page scrolls instead.
  summary.addEventListener("wheel", (e) => e.target.type === "number" && e.target.blur(), { passive: true });
  summary.addEventListener("input", (e) => {
    const code = e.target.dataset.code;
    if (code) {
      const v = parseFloat(e.target.value);
      v >= 0 && v <= 10 ? (expected[code] = v) : delete expected[code];
      chrome.storage.sync.set({ [EXPECT_KEY]: expected });
    }
    predict();
  });

  refreshTranscript(true);
}

function refreshTranscript(force = false) {
  const rows = parseRows();
  // Ignore our own DOM updates, but pick up rows/grades loaded after initialization.
  if (!force && table.tHead.querySelector(".gpa-col") &&
    rows.every((row) => row.tr.querySelector(".gpa-col input")) &&
    rows.length === transcriptRows.length && rows.every((row, i) =>
    Object.keys(row).every((key) => Object.is(row[key], transcriptRows[i][key])))) return;
  transcriptRows = rows;
  if (useDefaultExclusions) excluded = new Set(rows.filter((r) => DEFAULT_EXCLUDED.test(r.code)).map((r) => r.code));
  const doneCodes = new Set(rows.filter((r) => r.passed && Number.isFinite(r.grade)).map((r) => r.code));
  // The last unfinished attempt per code supplies the credits for prediction.
  pending = [...new Map(rows.filter((r) => r.credit > 0 && !doneCodes.has(r.code)).map((r) => [r.code, r])).values()];
  const list = document.getElementById("gpa-pending");
  list.replaceChildren();
  for (const row of pending) {
    const li = document.createElement("li");
    li.className = "list-group-item d-flex align-items-center gap-2 px-2";
    li.dataset.row = row.code;
    li.innerHTML = `<span class="fw-semibold"></span>
      <span class="text-muted small text-truncate flex-grow-1"></span>
      <span class="small text-nowrap"></span>
      <input type="number" class="form-control form-control-sm text-center" style="width:80px" min="0" max="10" step="0.1" placeholder="Điểm">`;
    const [code, name, credits, input] = li.children;
    code.textContent = row.code;
    name.textContent = name.title = row.name;
    credits.textContent = `${row.credit} TC`;
    input.dataset.code = row.code;
    input.value = expected[row.code] ?? "";
    list.append(li);
  }
  if (!pending.length) list.innerHTML = '<li class="list-group-item text-muted small">Không có môn đang học.</li>';

  if (!table.tHead.querySelector(".gpa-col")) {
    const th = document.createElement("th");
    th.className = "text-center gpa-col";
    th.textContent = "GPA";
    th.rowSpan = table.tHead.rows.length;
    table.tHead.rows[0].prepend(th);
  }
  for (const row of rows) {
    const existing = row.tr.querySelector(".gpa-col input");
    if (existing) {
      existing.dataset.excludeCode = row.code;
      continue;
    }
    const td = document.createElement("td");
    td.className = "text-center gpa-col";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "form-check-input";
    box.title = "Tính vào GPA";
    box.dataset.excludeCode = row.code;
    box.addEventListener("change", () => setExcluded(box.dataset.excludeCode, !box.checked));
    td.append(box);
    row.tr.prepend(td);
  }
  render();
}

function setExcluded(code, on) {
  useDefaultExclusions = false;
  on ? excluded.add(code) : excluded.delete(code);
  save();
}

function save() {
  chrome.storage.sync.set({ [STORAGE_KEY]: [...excluded] });
  render();
}

function parseRows() {
  const columns = getColumns(table);
  if (!columns) return [];
  return [...table.tBodies].flatMap((body) => expandRows([...body.rows])).flatMap(({ tr, cells }) => {
    const text = (key) => cells[columns[key]]?.textContent.trim() ?? "";
    // Group headings and totals can span the entire table; they are not subjects.
    if (!text("code") || cells[columns.code]?.colSpan !== 1) return [];
    return {
      tr,
      term: text("term"),
      semester: text("semester"),
      code: text("code"),
      name: text("name"),
      credit: number(text("credit")) || 0,
      grade: number(text("grade")),
      passed: !!cells[columns.status]?.querySelector(".bg-success"),
    };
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
      const label = cell.textContent.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[đĐ]/g, "d").trim().toLowerCase().replace(/\s+/g, " ");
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
  return { credits, gpa: credits ? points / credits : 0 };
}

const isCounted = (r) => r.passed && r.credit > 0 && !Number.isNaN(r.grade) && !excluded.has(r.code);

// Expected GPA from entered grades, and the average needed on the rest to reach the target.
function predict() {
  const counted = weighted(parseRows().filter(isCounted));
  const active = pending.filter((r) => !excluded.has(r.code));
  const filled = active.filter((r) => r.code in expected).map((r) => ({ ...r, grade: expected[r.code] }));
  const total = weighted([...parseRows().filter(isCounted), ...filled]);
  for (const li of document.querySelectorAll("#gpa-pending [data-row]")) {
    li.style.opacity = excluded.has(li.dataset.row) ? "0.5" : "";
  }

  const diff = total.gpa - counted.gpa;
  document.getElementById("gpa-expected").innerHTML = `
    <span class="fs-3 fw-semibold text-primary">${total.gpa.toFixed(2)}</span>
    ${filled.length && Math.abs(diff) >= 0.005 ? `<span class="small ${diff > 0 ? "text-success" : "text-danger"}">${diff > 0 ? "▲" : "▼"} ${Math.abs(diff).toFixed(2)}</span>` : ""}
    <div class="text-muted small">${total.credits} tín chỉ · hiện tại ${counted.gpa.toFixed(2)}</div>`;

  const remaining = active.filter((r) => !(r.code in expected)).reduce((s, r) => s + r.credit, 0);
  const target = parseFloat(document.getElementById("gpa-target").value);
  const out = document.getElementById("gpa-predict");
  if (Number.isNaN(target)) {
    out.innerHTML = '<span class="text-muted">Nhập GPA mục tiêu để xem cần đạt bao nhiêu.</span>';
    return;
  }
  if (!remaining) {
    out.innerHTML =
      total.gpa >= target
        ? `<div class="alert alert-success py-2 mb-0">Với điểm dự kiến này, bạn đạt mục tiêu ${target.toFixed(2)}.</div>`
        : `<div class="alert alert-warning py-2 mb-0">Với điểm dự kiến này, GPA chưa đạt mục tiêu ${target.toFixed(2)}. Xoá điểm một môn để xem môn đó cần bao nhiêu.</div>`;
    return;
  }
  const need = (target * (total.credits + remaining) - total.gpa * total.credits) / remaining;
  const max = (10 * remaining + total.gpa * total.credits) / (total.credits + remaining);
  out.innerHTML =
    need > 10
      ? `<div class="alert alert-danger py-2 mb-0">Không thể đạt ${target.toFixed(2)}. Kể cả được 10 hết ${remaining} TC còn lại thì GPA tối đa là ${max.toFixed(2)}.</div>`
      : need <= 0
        ? `<div class="alert alert-success py-2 mb-0">Chắc chắn đạt ${target.toFixed(2)}, chỉ cần qua môn.</div>`
        : `<div class="alert alert-primary py-2 mb-0">Cần trung bình <b class="fs-5">${need.toFixed(2)}</b> cho ${remaining} TC môn chưa điền điểm.</div>`;
}

function render() {
  const rows = parseRows();
  const counted = rows.filter(isCounted);
  for (const r of rows) {
    r.tr.style.opacity = excluded.has(r.code) ? "0.5" : "";
    r.tr.querySelector(".gpa-col input").checked = !excluded.has(r.code);
  }
  const excludedRows = rows.filter((r) => excluded.has(r.code));
  const excludedChips = excludedRows.length
    ? excludedRows
        .map((r) => `<button type="button" class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle me-1 mb-1" data-include="${r.code}" title="Bấm để tính lại vào GPA">${r.code}${Number.isNaN(r.grade) ? "" : ": " + r.grade.toFixed(1)} (${r.credit}TC) ✕</button>`)
        .join("")
    : '<span class="text-muted small">Không có</span>';

  const byTerm = Map.groupBy(counted, (r) => r.term);
  const total = weighted(counted);
  const termRows = [...byTerm]
    .map(([term, rows]) => {
      const { credits, gpa } = weighted(rows);
      const subjects = rows
        .map((r) => `<span class="badge bg-light text-body border me-1 mb-1">${r.code}: ${r.grade.toFixed(1)} (${r.credit}TC)</span>`)
        .join("");
      return `<tr><td class="text-nowrap">Kỳ ${term}</td><td class="text-center">${credits}</td><td class="text-center fw-semibold">${gpa.toFixed(2)}</td><td>${subjects}</td></tr>`;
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
