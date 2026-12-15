(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.FapSwitcherCore = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DAYS_ORDER = ["T2", "T3", "T4", "T5", "T6", "T7"];

  const DAY_ALIASES = {
    mon: "T2",
    monday: "T2",
    t2: "T2",
    thu2: "T2",
    "thứ2": "T2",
    "2": "T2",
    tue: "T3",
    tues: "T3",
    tuesday: "T3",
    t3: "T3",
    thu3: "T3",
    "thứ3": "T3",
    "3": "T3",
    wed: "T4",
    wednesday: "T4",
    t4: "T4",
    thu4: "T4",
    "thứ4": "T4",
    "4": "T4",
    thu: "T5",
    thur: "T5",
    thurs: "T5",
    thursday: "T5",
    t5: "T5",
    thu5: "T5",
    "thứ5": "T5",
    "5": "T5",
    fri: "T6",
    friday: "T6",
    t6: "T6",
    thu6: "T6",
    "thứ6": "T6",
    "6": "T6",
    sat: "T7",
    saturday: "T7",
    t7: "T7",
    thu7: "T7",
    "thứ7": "T7",
    "7": "T7",
    sun: "CN",
    sunday: "CN",
    cn: "CN",
    chunhat: "CN"
  };

  const DEFAULT_SLOT_TIMES = {
    1: "07:30 - 09:50",
    2: "10:00 - 12:20",
    3: "12:50 - 15:10",
    4: "15:20 - 17:40",
    5: "17:50 - 20:10",
    6: "20:20 - 22:40"
  };

  function normalizeDayToken(rawDay) {
    if (!rawDay) return null;
    const cleaned = String(rawDay)
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "");
    return DAY_ALIASES[cleaned] || null;
  }

  function extractShortClassName(rawLabel) {
    if (!rawLabel) return "";
    const text = String(rawLabel).trim();
    const parts = text.split(/\s*[—–]\s*|\s+-\s+(?=(?:Spring|Summer|Fall|Winter)\d{4}\b)/i);
    return (parts[0] || text).trim();
  }

  function extractSubjectCode(rawSubjectLabel) {
    if (!rawSubjectLabel) return "";
    const text = String(rawSubjectLabel).trim();
    const match = text.match(/^([A-Za-z]{2,5}\d{2,4}[A-Za-z]?)\b/);
    return match ? match[1] : text;
  }

  /**
   * Parses FAP course schedule description string, e.g.:
   * "Tue: Slot: 2 - Time: (10:00-12:20) - RoomNo: BE-319 - Lecture:  \nThu: Slot: 1 - Time: (7:30-9:50) - RoomNo: BE-408 - Lecture:  "
   */
  function parseScheduleDescription(description) {
    if (!description || typeof description !== "string") {
      return [];
    }

    const lines = description
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const sessions = [];
    const seenKeys = new Set();

    for (const line of lines) {
      const daySlotMatch = line.match(
        /^\s*([A-Za-z0-9À-ỹ\s]+?)\s*:\s*Slot\s*:\s*(\d+)/i
      );
      if (!daySlotMatch) {
        continue;
      }

      const day = normalizeDayToken(daySlotMatch[1]);
      const slot = Number.parseInt(daySlotMatch[2], 10);
      if (!day || !Number.isFinite(slot) || slot < 1 || slot > 12) {
        continue;
      }

      const timeMatch = line.match(/Time\s*:\s*\(([^)]*)\)/i);
      const roomMatch = line.match(/RoomNo\s*:\s*(.*?)(?:\s*-\s*Lecture\s*:|$)/i);
      const lectureMatch = line.match(/Lecture\s*:\s*(.*?)\s*$/i);

      const time = timeMatch ? timeMatch[1].trim() : DEFAULT_SLOT_TIMES[slot] || "";
      const room = roomMatch ? roomMatch[1].trim() : "";
      const lecturer = lectureMatch ? lectureMatch[1].trim() : "";

      const dedupKey = `${day}_S${slot}_${room}`;
      if (!seenKeys.has(dedupKey)) {
        seenKeys.add(dedupKey);
        sessions.push({
          day,
          slot,
          time,
          room,
          lecturer,
          raw: line
        });
      }
    }

    return sessions;
  }

  function formatSessionsSummary(sessions) {
    if (!Array.isArray(sessions) || sessions.length === 0) {
      return "Chưa có lịch chi tiết";
    }
    return sessions.map((s) => `${s.day} slot ${s.slot}`).join(", ");
  }

  function cellKey(day, slot) {
    return `${day}-${slot}`;
  }

  /** "07:30-9:50" -> "7:30 - 9:50" */
  function formatTime(time) {
    return String(time || "")
      .replace(/\b0(\d:)/g, "$1")
      .replace(/\s*-\s*/, " - ");
  }

  /**
   * [start, end] of a session in minutes. The slot number alone is not enough:
   * some subjects run shorter slots, e.g. Saturday slot 2 at 9:10-10:40.
   */
  function sessionRange(session) {
    const time = session.time || DEFAULT_SLOT_TIMES[session.slot] || "";
    const m = time.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
    return m ? [m[1] * 60 + Number(m[2]), m[3] * 60 + Number(m[4])] : null;
  }

  function sessionsOverlap(a, b) {
    if (a.day !== b.day) return false;
    const x = sessionRange(a);
    const y = sessionRange(b);
    if (!x || !y) return a.slot === b.slot;
    return x[0] < y[1] && y[0] < x[1];
  }

  function sessionPeriod(session) {
    const range = sessionRange(session);
    if (!range || range[0] >= 17 * 60) return "evening";
    return range[0] < 12 * 60 ? "morning" : "afternoon";
  }

  /**
   * Days and slots the week table has to show so that every given session fits.
   * A slot is labelled with the time most of its sessions use.
   */
  function buildWeekAxes(sessions) {
    let maxSlot = 4;
    let includeSunday = false;
    const tally = {};
    for (const s of sessions) {
      if (s.slot > maxSlot) maxSlot = s.slot;
      if (s.day === "CN") includeSunday = true;
      if (!s.time) continue;
      const time = formatTime(s.time);
      tally[s.slot] = tally[s.slot] || {};
      tally[s.slot][time] = (tally[s.slot][time] || 0) + 1;
    }
    const slotTimes = {};
    for (let slot = 1; slot <= maxSlot; slot += 1) {
      const ranked = Object.entries(tally[slot] || {}).sort((a, b) => b[1] - a[1]);
      slotTimes[slot] = ranked.length > 0 ? ranked[0][0] : formatTime(DEFAULT_SLOT_TIMES[slot]);
    }
    return {
      days: includeSunday ? [...DAYS_ORDER, "CN"] : [...DAYS_ORDER],
      slots: Array.from({ length: maxSlot }, (_unused, i) => i + 1),
      slotTimes
    };
  }

  /**
   * Compares class entries with the student's week and orders them best first:
   * open before full, known hours before unknown, no clash before clash, fewer
   * days at school before more.
   *
   * busy: [{ day, slot, time, code, isClass }] - everything the student already has,
   * except the subject being changed.
   */
  function rankOptions(entries, busy) {
    const busyClassDays = new Set(busy.filter((b) => b.isClass).map((b) => b.day));

    const options = entries.map((entry) => {
      const days = new Set(busyClassDays);
      const clashes = [];
      for (const s of entry.sessions) {
        days.add(s.day);
        const codes = new Set(busy.filter((b) => sessionsOverlap(s, b)).map((b) => b.code));
        for (const code of codes) clashes.push({ day: s.day, slot: s.slot, code });
      }
      return { entry, clashes, studyDays: days.size };
    });

    return options.sort(
      (a, b) =>
        Number(a.entry.isFull) - Number(b.entry.isFull) ||
        Number(a.entry.sessions.length === 0) - Number(b.entry.sessions.length === 0) ||
        Number(a.clashes.length > 0) - Number(b.clashes.length > 0) ||
        a.studyDays - b.studyDays ||
        a.entry.classShortName.localeCompare(b.entry.classShortName, "vi", { numeric: true })
    );
  }

  /**
   * filters: { period, daysOff: Set, hideClash, hideFull, query, cell }
   */
  function matchesFilters(option, filters) {
    const { entry, clashes } = option;
    if (filters.hideFull && entry.isFull) return false;
    if (filters.hideClash && clashes.length > 0) return false;

    const query = (filters.query || "").trim().toLowerCase();
    if (query) {
      const haystack = [entry.classShortName, ...entry.sessions.map((s) => `${s.room} ${s.lecturer}`)]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    const hasTimeFilter = filters.period !== "all" || filters.daysOff.size > 0 || filters.cell;
    if (!hasTimeFilter) return true;
    if (entry.sessions.length === 0) return false;

    if (filters.period !== "all" && entry.sessions.some((s) => sessionPeriod(s) !== filters.period)) {
      return false;
    }
    if (entry.sessions.some((s) => filters.daysOff.has(s.day))) return false;
    if (filters.cell && !entry.sessions.some((s) => cellKey(s.day, s.slot) === filters.cell)) {
      return false;
    }
    return true;
  }

  function isFullCapacityMessage(message) {
    if (!message) return false;
    return /(lớp\s*(?:đã\s*)?đầy|đầy\s*lớp|hết\s*chỗ|hết\s*slot|quá\s*sĩ\s*số|đủ\s*sĩ\s*số|class\s*is\s*full|course\s*is\s*full|full\s*capacity|no\s*available\s*seat|không\s*còn\s*chỗ)/i.test(
      String(message)
    );
  }

  /**
   * Analyzes HTML + response metadata returned from POST /Application/Create.
   */
  function analyzeSubmitResponse({ status, url, htmlText, courseStillOpenAfter, movedIntoTarget }) {
    const safeHtml = typeof htmlText === "string" ? htmlText : "";
    let finalPathname = "";
    try {
      finalPathname = new URL(url, "https://fap.fpt.edu.vn").pathname.toLowerCase();
    } catch (_err) {
      finalPathname = "";
    }

    if (
      status === 401 ||
      status === 403 ||
      finalPathname.includes("/account/login") ||
      finalPathname.includes("/auth/login") ||
      /Just a moment\.\.\.|Thực hiện xác minh bảo mật|cf-browser-verification|Đăng nhập với FeID/i.test(safeHtml)
    ) {
      return {
        ok: false,
        reasonType: "AUTH_OR_CLOUDFLARE",
        message:
          "Phiên đăng nhập FAP hết hạn hoặc vướng xác minh bảo mật Cloudflare. Hãy tải lại trang FAP rồi thử lại."
      };
    }

    // Check inline sessionStorage toast injection from FAP Razor layout.
    const toastMsgMatch = safeHtml.match(
      /sessionStorage\.setItem\(\s*["']toast_message["']\s*,\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')\s*\)/i
    );
    const toastTypeMatch = safeHtml.match(
      /sessionStorage\.setItem\(\s*["']toast_type["']\s*,\s*["']([a-zA-Z]+)["']\s*\)/i
    );

    let extractedToastMsg = "";
    if (toastMsgMatch && toastMsgMatch[1]) {
      try {
        const rawLiteral = toastMsgMatch[1];
        if (rawLiteral.startsWith('"')) {
          extractedToastMsg = JSON.parse(rawLiteral);
        } else {
          extractedToastMsg = rawLiteral.slice(1, -1).replace(/\\'/g, "'");
        }
      } catch (_err) {
        extractedToastMsg = toastMsgMatch[1].slice(1, -1);
      }
    }
    const extractedToastType = toastTypeMatch ? toastTypeMatch[1].toLowerCase() : "";

    const toastIsError = extractedToastType === "error" || extractedToastType === "warning";

    // Positive evidence outranks markup scraped below: the landing page can carry
    // static alert/validation blocks that are unrelated to this submission.
    if (
      status >= 200 &&
      status < 300 &&
      (extractedToastType === "success" || (movedIntoTarget && !toastIsError))
    ) {
      return {
        ok: true,
        reasonType: "SUCCESS",
        message: extractedToastType === "success" ? extractedToastMsg : ""
      };
    }

    // Extract ASP.NET validation summary / alert errors via regex fallback (DOMParser used in browser too).
    const errorMessages = [];
    if (toastIsError) {
      if (extractedToastMsg) {
        errorMessages.push(extractedToastMsg);
      }
    }

    const validationSummaryMatch = safeHtml.match(
      /<div[^>]*class=["'][^"']*validation-summary-errors[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
    );
    if (validationSummaryMatch) {
      const liMatches = validationSummaryMatch[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi);
      for (const m of liMatches) {
        const cleaned = m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (cleaned) errorMessages.push(cleaned);
      }
    }

    const alertDangerMatches = safeHtml.matchAll(
      /<div[^>]*class=["'][^"']*alert-danger[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi
    );
    for (const m of alertDangerMatches) {
      const cleaned = m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (cleaned) errorMessages.push(cleaned);
    }

    const fieldErrorMatches = safeHtml.matchAll(
      /<span[^>]*class=["'][^"']*field-validation-error[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi
    );
    for (const m of fieldErrorMatches) {
      const cleaned = m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (cleaned) errorMessages.push(cleaned);
    }

    if (errorMessages.length > 0) {
      const combined = Array.from(new Set(errorMessages)).join(" | ");
      if (isFullCapacityMessage(combined) || courseStillOpenAfter === false) {
        return {
          ok: false,
          reasonType: "CLASS_FULL",
          message: `Lớp đã đầy, không thể chuyển! (${combined})`
        };
      }
      return {
        ok: false,
        reasonType: "SERVER_ERROR",
        message: combined
      };
    }

    const stayedOnCreatePage = finalPathname.includes("/application/create");
    if (stayedOnCreatePage) {
      if (courseStillOpenAfter === false) {
        return {
          ok: false,
          reasonType: "CLASS_FULL",
          message: "Lớp vừa đầy ngay lúc gửi đơn — không thể chuyển!"
        };
      }
      return {
        ok: false,
        reasonType: "STAYED_ON_FORM",
        message:
          extractedToastMsg ||
          "Hệ thống chưa ghi nhận chuyển lớp (trang tạo đơn không chuyển tiếp). Hãy kiểm tra lại mục Xem đơn hoặc điều kiện môn học."
      };
    }

    if (status >= 200 && status < 400) {
      return {
        ok: false,
        reasonType: "UNKNOWN",
        message: "Hãy kiểm tra mục Xem đơn trên FAP trước khi gửi lại."
      };
    }

    return {
      ok: false,
      reasonType: "HTTP_ERROR",
      message: `Lỗi phản hồi từ FAP (HTTP ${status}).`
    };
  }

  return {
    DAYS_ORDER,
    DEFAULT_SLOT_TIMES,
    normalizeDayToken,
    extractShortClassName,
    extractSubjectCode,
    parseScheduleDescription,
    formatSessionsSummary,
    cellKey,
    formatTime,
    sessionsOverlap,
    sessionPeriod,
    buildWeekAxes,
    rankOptions,
    matchesFilters,
    isFullCapacityMessage,
    analyzeSubmitResponse
  };
});
