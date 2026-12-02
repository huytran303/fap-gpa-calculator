// Grade page: estimate the Final exam score needed to pass (FE >= 4 and total >= 5).
const FE_MIN = 4;
const TOTAL_MIN = 5;
const isFE = (name) => /^final exam/i.test(name);
const isResit = (name) => /resit/i.test(name);
const score = (text) => parseFloat(text.replace(",", "."));

// The course select may swap the sheet in place, so pick up new sheets as they appear.
new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
scan();

function scan() {
  for (const sheet of document.querySelectorAll("table.student-mark-sheet:not([data-fe])")) {
    sheet.dataset.fe = "1";
    initSheet(sheet);
  }
}

function initSheet(sheet) {
  // Item rows only; cells are read from the end because the group cell uses rowspan.
  const items = [...sheet.tBodies[0].rows]
    .filter((tr) => !tr.className.includes("sheet-") && tr.cells.length >= 4)
    .map((tr) => {
      const [name, weight, value] = [...tr.cells].slice(-4, -1);
      return { name: name.textContent.trim(), weight: parseFloat(weight.textContent) || 0, cell: value, score: score(value.textContent) };
    });

  // Resit is the second attempt: once it has a score, the first attempt no longer counts.
  const resitOf = (it) => items.find((r) => isResit(r.name) && r.name.replace(/\s*\(resit\)/i, "") === it.name);
  const firstFE = items.find((it) => isFE(it.name) && !isResit(it.name));
  const resitFE = firstFE && resitOf(firstFE);

  for (const it of items) {
    if (isFE(it.name) || isResit(it.name) || !Number.isNaN(it.score)) continue;
    it.input = document.createElement("input");
    Object.assign(it.input, { type: "number", min: 0, max: 10, step: 0.1, placeholder: "Dự kiến" });
    it.input.className = "form-control form-control-sm text-center mx-auto";
    it.input.style.width = "90px";
    it.input.addEventListener("input", render);
    // Scrolling over a focused number input would change its value; drop focus so the page scrolls instead.
    it.input.addEventListener("wheel", () => it.input.blur(), { passive: true });
    it.cell.replaceChildren(it.input);
  }

  const out = document.createElement("div");
  out.className = "alert m-3";
  sheet.closest(".table-responsive").after(out);
  render();

  function render() {
    if (!firstFE) {
      out.hidden = true;
      return;
    }
    const others = items.filter((it) => !isFE(it.name) && !isResit(it.name));
    const value = (it) => {
      const resit = resitOf(it)?.score;
      if (resit >= 0) return resit;
      return it.input ? parseFloat(it.input.value) || 0 : it.score;
    };
    const points = others.reduce((s, it) => s + it.weight * value(it), 0) / 100;
    const missing = others.filter((it) => it.input && it.input.value === "" && !(resitOf(it)?.score >= 0)).length;
    const note = missing ? `<div class="small mt-1">${missing} cột chưa có điểm đang tính là 0, điền điểm dự kiến ở cột "Điểm cuối cùng" để chính xác hơn.</div>` : "";

    const feScore = resitFE?.score >= 0 ? resitFE.score : firstFE.score;
    const passWith = (fe) => fe >= FE_MIN && points + (fe * firstFE.weight) / 100 >= TOTAL_MIN;
    const result = (cls, html) => {
      out.className = `alert m-3 ${cls}`;
      out.innerHTML = html + note;
    };

    // Final result: resit taken, or first attempt passed / no resit to take.
    if (resitFE?.score >= 0 || (feScore >= 0 && (passWith(feScore) || !resitFE))) {
      const total = points + (feScore * firstFE.weight) / 100;
      const label = resitFE?.score >= 0 ? "FE Resit" : "FE";
      return passWith(feScore)
        ? result("alert-success", `Tổng dự kiến <b>${total.toFixed(2)}</b> (${label} ${feScore}). Qua môn.`)
        : result("alert-danger", `Tổng dự kiến <b>${total.toFixed(2)}</b> (${label} ${feScore}). Chưa qua (cần FE ≥ ${FE_MIN} và tổng ≥ ${TOTAL_MIN}).`);
    }

    // FE not taken yet, or failed and the resit is next.
    const exam = feScore >= 0 ? "FE Resit" : "FE";
    const prefix = feScore >= 0 ? `Lần 1 FE ${feScore} chưa qua, điểm lần 1 sẽ không tính. ` : "";
    const need = Math.max(FE_MIN, ((TOTAL_MIN - points) * 100) / firstFE.weight);
    need > 10
      ? result("alert-danger", `${prefix}Không thể qua môn: kể cả ${exam} được 10 thì tổng chỉ đạt ${(points + firstFE.weight / 10).toFixed(2)} (< ${TOTAL_MIN}).`)
      : result("alert-primary", `${prefix}Cần ${exam} ≥ <b class="fs-5">${(Math.ceil(need * 10) / 10).toFixed(1)}</b> để qua môn (điểm sàn FE ${FE_MIN}, tổng ≥ ${TOTAL_MIN}). Điểm các cột khác đóng góp ${points.toFixed(2)}.`);
  }
}
