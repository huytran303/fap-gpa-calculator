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

      // A line that names a date is one real meeting, not the weekly pattern.
      const dateMatch = line.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
      const date = dateMatch
        ? `${dateMatch[3]}-${dateMatch[2].padStart(2, "0")}-${dateMatch[1].padStart(2, "0")}`
        : "";

      const dedupKey = `${day}_S${slot}_${room}_${date}`;
      if (!seenKeys.has(dedupKey)) {
        seenKeys.add(dedupKey);
        const session = { day, slot, time, room, lecturer, raw: line };
        if (date) session.date = date;
        sessions.push(session);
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

  const WEEKDAY_INDEX = { CN: 0, T2: 1, T3: 2, T4: 3, T5: 4, T6: 5, T7: 6 };

  /** The real dates a session meets on, when known. */
  function sessionDates(session) {
    if (Array.isArray(session.dates)) return session.dates;
    return session.date ? [session.date] : null;
  }

  /** First and last day a session can meet on, from its dates or a from/to range. */
  function sessionSpan(session) {
    const dates = sessionDates(session);
    if (dates && dates.length > 0) {
      const sorted = [...dates].sort();
      return { from: sorted[0], to: sorted[sorted.length - 1] };
    }
    return session.from && session.to ? { from: session.from, to: session.to } : null;
  }

  function firstWeekdayFrom(iso, day) {
    const start = new Date(`${iso}T00:00:00Z`);
    const ahead = (WEEKDAY_INDEX[day] - start.getUTCDay() + 7) % 7;
    return new Date(start.getTime() + ahead * 86400000).toISOString().slice(0, 10);
  }

  /**
   * null when two sessions cannot meet at the same moment, otherwise
   * { certain, date }. FPT runs several blocks in one term, so the same weekday
   * and hour only clash when a real date is shared:
   *   - both list their dates: a common date is needed
   *   - dates or from/to ranges: the ranges must share a day of that weekday
   *   - personal busy hours repeat every week, so they always count
   *   - a class without any date information is compared by week only and the
   *     result is "possible" (certain: false), never a confirmed clash
   */
  function overlapInfo(a, b) {
    if (a.day !== b.day) return null;
    const x = sessionRange(a);
    const y = sessionRange(b);
    if (x && y ? !(x[0] < y[1] && y[0] < x[1]) : a.slot !== b.slot) return null;

    const datesA = sessionDates(a);
    const datesB = sessionDates(b);
    if (datesA && datesB) {
      const common = datesA.find((d) => datesB.includes(d));
      return common ? { certain: true, date: common } : null;
    }

    if (a.isClass === false || b.isClass === false) return { certain: true, date: "" };

    const spanA = sessionSpan(a);
    const spanB = sessionSpan(b);
    if (spanA && spanB) {
      const from = spanA.from > spanB.from ? spanA.from : spanB.from;
      const to = spanA.to < spanB.to ? spanA.to : spanB.to;
      if (from > to) return null;
      const known = datesA || datesB;
      const date = known ? known.find((d) => d >= from && d <= to) : firstWeekdayFrom(from, a.day);
      return date && date <= to ? { certain: true, date } : null;
    }

    return { certain: false, date: "" };
  }

  function sessionsOverlap(a, b) {
    return overlapInfo(a, b) !== null;
  }

  /**
   * Which slot of the timetable a time belongs to: the slot it shares the most
   * minutes with, or the one starting closest. slotTimes: { slot: "7:30 - 9:50" }.
   */
  function inferSlot(time, slotTimes) {
    const range = sessionRange({ time });
    if (!range) return null;
    let best = null;
    let bestScore = -Infinity;
    for (const [slot, slotTime] of Object.entries(slotTimes || DEFAULT_SLOT_TIMES)) {
      const r = sessionRange({ time: slotTime });
      if (!r) continue;
      const shared = Math.min(range[1], r[1]) - Math.max(range[0], r[0]);
      const score = shared > 0 ? shared : -1440 - Math.abs(range[0] - r[0]);
      if (score > bestScore) {
        best = Number(slot);
        bestScore = score;
      }
    }
    return best;
  }

  /**
   * Clashes between the sessions of one class and everything else in the week.
   * One entry per class session and clashing subject, the surest one kept:
   * { day, slot, time, code, kind, certain, date, dates }.
   */
  function getScheduleConflicts(sessions, busy) {
    const conflicts = [];
    for (const s of sessions) {
      const byCode = new Map();
      for (const b of busy) {
        const hit = overlapInfo(s, b);
        if (!hit) continue;
        const known = byCode.get(b.code);
        if (known && (known.certain || !hit.certain)) continue;
        byCode.set(b.code, {
          day: s.day,
          slot: s.slot,
          time: s.time || b.time || "",
          code: b.code,
          kind: b.kind || "",
          certain: hit.certain,
          date: hit.date,
          dates: sessionDates(b)
        });
      }
      conflicts.push(...byCode.values());
    }
    return conflicts;
  }

  /**
   * The week as it would be after a transfer: the replaced subject's sessions are
   * left out, the new class is added (incoming: true). The input is not changed.
   */
  function buildPreviewSchedule(current, replacedId, candidate) {
    return [
      ...current.filter((s) => s.id !== replacedId),
      ...candidate.sessions.map((s) => ({
        ...s,
        id: replacedId,
        code: candidate.subjectCode,
        label: candidate.classShortName,
        isClass: true,
        incoming: true
      }))
    ];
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
   * open before full, known hours before unknown, no clash before a possible
   * clash before a confirmed one, fewer
   * days at school before more.
   *
   * busy: [{ day, slot, time, code, isClass, dates? }] - everything the student already has,
   * except the subject being changed.
   */
  function rankOptions(entries, busy) {
    const busyClassDays = new Set(busy.filter((b) => b.isClass).map((b) => b.day));

    const options = entries.map((entry) => {
      const days = new Set(busyClassDays);
      for (const s of entry.sessions) days.add(s.day);
      return { entry, clashes: getScheduleConflicts(entry.sessions, busy), studyDays: days.size };
    });

    // 0 no clash, 1 possible clash (block unknown), 2 confirmed clash.
    const clashLevel = (o) => (o.clashes.some((c) => c.certain) ? 2 : Number(o.clashes.length > 0));

    return options.sort(
      (a, b) =>
        Number(a.entry.isFull) - Number(b.entry.isFull) ||
        Number(a.entry.sessions.length === 0) - Number(b.entry.sessions.length === 0) ||
        clashLevel(a) - clashLevel(b) ||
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
    sessionRange,
    overlapInfo,
    sessionsOverlap,
    inferSlot,
    getScheduleConflicts,
    buildPreviewSchedule,
    sessionPeriod,
    buildWeekAxes,
    rankOptions,
    matchesFilters,
    isFullCapacityMessage,
    analyzeSubmitResponse
  };
});
