(() => {
  "use strict";

  if (window.__FAP_QUICK_SWITCHER_LOADED__) {
    return;
  }
  window.__FAP_QUICK_SWITCHER_LOADED__ = true;

  const Core = window.FapSwitcherCore;
  if (!Core) {
    console.error("[FAP Switcher] schedule_parser.js missing.");
    return;
  }

  const TRANSFER_APP_TYPE_ID = "896f9f01-814a-8d72-b71b-d709297ddbdd";
  const TRANSFER_CREATE_PATH = `/Application/Create?applicationTypeId=${TRANSFER_APP_TYPE_ID}`;
  const DEFAULT_ENDPOINTS = {
    terms: "/Application/GetFormSchemaTerms",
    subjects: "/Application/GetFormSchemaPlacedSubjectsNoPresentAttendance",
    openCourses: "/Application/GetFormSchemaOpenCoursesBySubjectExcludingStudentCourse",
    createPost: "/Application/Create"
  };

  const DEFAULT_REASON =
    "Em xin chuyển lớp để sắp xếp lịch học tập trung, thuận tiện cho kế hoạch học tập cá nhân.";

  const SUBJECT_ACCENTS = [
    "#2f7ed8",
    "#2a9d5c",
    "#d9730d",
    "#8a5cd6",
    "#c29a00",
    "#0d9aa5",
    "#b8459f"
  ];

  // Pseudo subject for hours the student keeps free (work, subjects FAP does not list).
  const BUSY_ID = "__busy__";
  const BUSY_CODE = "Bận";

  const STORAGE_KEYS = {
    reason: "fap_switcher_reason",
    showFullHistory: "fap_switcher_show_full",
    knownCoursesByTerm: "fap_switcher_known_courses_v1",
    myClassesByTerm: "fap_switcher_my_classes_v1"
  };

  const state = {
    isOpen: false,
    isScanning: false,
    scanSeq: 0,
    isSubmitting: false,
    submittingCourseKey: null,
    terms: [],
    selectedTermId: "",
    selectedTermLabel: "",
    subjects: [],
    activeSubjectId: "",
    courseEntries: [],
    lastScanTime: null,
    scanError: "",
    reasonText: DEFAULT_REASON,
    knownCoursesByTerm: {},
    // termId -> subjectId -> { code, label, courseId, sessions, source }
    myClassesByTerm: {},
    autoRefreshSec: 0,
    autoRefreshTimer: null,
    notice: null,
    logs: [],
    mssv: "",
    filters: {
      period: "all",
      daysOff: new Set(),
      hideClash: false,
      hideFull: false,
      query: "",
      cell: null
    },
    selectedKey: null,
    hoverKey: null,
    confirmKey: null,
    // Set while the student marks their current hours: { id, code, label, cells }
    draft: null
  };

  function myClasses() {
    return state.myClassesByTerm[state.selectedTermId] || {};
  }

  function saveMyClass(id, value) {
    const term = { ...myClasses() };
    if (value) {
      term[id] = value;
    } else {
      delete term[id];
    }
    state.myClassesByTerm[state.selectedTermId] = term;
    return storageSet({ [STORAGE_KEYS.myClassesByTerm]: state.myClassesByTerm });
  }
  function pushLog(level, text) {
    const ts = new Date().toLocaleTimeString("vi-VN", { hour12: false });
    state.logs.unshift({ ts, level, text });
    if (state.logs.length > 40) {
      state.logs.length = 40;
    }
  }

  function storageGet(keys) {
    return new Promise((resolve) => {
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(keys, (res) => resolve(res || {}));
      } else {
        resolve({});
      }
    });
  }

  function storageSet(obj) {
    return new Promise((resolve) => {
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set(obj, () => resolve());
      } else {
        resolve();
      }
    });
  }

  function resolveEndpointsFromDom(doc) {
    const rootDoc = doc || document;
    const form = rootDoc.getElementById("test-create-app-form");
    if (!form) {
      return { ...DEFAULT_ENDPOINTS };
    }
    return {
      terms: form.getAttribute("data-form-schema-terms-url") || DEFAULT_ENDPOINTS.terms,
      subjects:
        form.getAttribute("data-form-schema-placed-subjects-no-present-attendance-url") ||
        DEFAULT_ENDPOINTS.subjects,
      openCourses:
        form.getAttribute("data-form-schema-open-courses-excluding-student-course-url") ||
        DEFAULT_ENDPOINTS.openCourses,
      createPost: form.getAttribute("action") || DEFAULT_ENDPOINTS.createPost
    };
  }

  async function fetchJsonSameOrigin(url) {
    const separator = url.includes("?") ? "&" : "?";
    const bustUrl = `${url}${separator}_ts=${Date.now()}`;
    const resp = await fetch(bustUrl, {
      method: "GET",
      mode: "same-origin",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "X-Requested-With": "XMLHttpRequest"
      }
    });

    if (resp.status === 401 || resp.status === 403) {
      throw new Error(
        "HTTP " +
          resp.status +
          " - Phiên FAP hết hạn hoặc vướng xác minh Cloudflare. Hãy F5 lại trang FAP."
      );
    }
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} khi gọi ${url}`);
    }

    const contentType = resp.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      const text = await resp.text();
      if (/Account\/Login|Auth\/Login|Đăng nhập với FeID|Thực hiện xác minh bảo mật|Just a moment/i.test(text)) {
        throw new Error("Phiên đăng nhập FAP đã hết hạn hoặc vướng Cloudflare.");
      }
      throw new Error("Phản hồi không phải JSON. Hãy F5 lại trang FAP.");
    }

    return resp.json();
  }

  function extractFormContextFromDoc(doc) {
    const form =
      doc.getElementById("test-create-app-form") ||
      doc.querySelector('form[action*="/Application/Create"]');
    if (!form) {
      return null;
    }

    const hiddenPairs = [];
    const hiddenInputs = form.querySelectorAll('input[type="hidden"][name]');
    for (const inp of hiddenInputs) {
      const name = inp.getAttribute("name");
      if (!name || name === "FormData") continue;
      hiddenPairs.push([name, inp.value || ""]);
    }

    const tokenInput = form.querySelector('input[name="__RequestVerificationToken"]');
    const appTypeInput = form.querySelector('#ApplicationTypeId, input[name="ApplicationTypeId"]');
    const mssvInput = form.querySelector('#Mssv, input[name="Mssv"]');

    if (!tokenInput || !tokenInput.value) {
      return null;
    }

    return {
      actionUrl: form.getAttribute("action") || DEFAULT_ENDPOINTS.createPost,
      hiddenPairs,
      token: tokenInput.value,
      applicationTypeId: (appTypeInput && appTypeInput.value) || TRANSFER_APP_TYPE_ID,
      mssv: (mssvInput && mssvInput.value) || "",
      endpoints: resolveEndpointsFromDom(doc)
    };
  }

  async function fetchFreshFormContext() {
    const resp = await fetch(`${TRANSFER_CREATE_PATH}&_ts=${Date.now()}`, {
      method: "GET",
      mode: "same-origin",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "text/html,application/xhtml+xml"
      }
    });

    if (resp.status === 401 || resp.status === 403) {
      throw new Error("Không lấy được token form (HTTP 401/403). Hãy F5 lại trang FAP.");
    }

    const html = await resp.text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const parsed = extractFormContextFromDoc(doc);
    if (resp.ok && parsed && parsed.applicationTypeId === TRANSFER_APP_TYPE_ID) {
      if (parsed.mssv) {
        state.mssv = parsed.mssv;
      }
      return parsed;
    }

    throw new Error(
      "Không đọc được form Xin chuyển lớp học (cổng đơn đóng hoặc chưa đăng nhập)."
    );
  }

  function pickDefaultTerm(terms) {
    if (!Array.isArray(terms) || terms.length === 0) return null;

    // FAP may preselect an older term and return the list in either order.
    const seasons = ["spring", "summer", "fall", "winter"];
    let latest = null;
    let latestRank = -1;
    for (const term of terms) {
      const key = termKey(term.label);
      if (!key) continue;
      const year = Number(key.slice(-4));
      const rank = year * seasons.length + seasons.indexOf(key.slice(0, -4));
      if (rank > latestRank) {
        latest = term;
        latestRank = rank;
      }
    }
    return latest ?? terms.find(t => t.isDefault) ?? terms[0];
  }

  function termKey(label) {
    return String(label || "").match(/(?:Spring|Summer|Fall|Winter)\s*\d{4}\b/i)?.[0]
      .replace(/\s/g, "").toLowerCase();
  }

  function termUrl(endpoint, subjectId) {
    const url = new URL(endpoint, location.origin);
    if (state.selectedTermId) url.searchParams.set("termId", state.selectedTermId);
    if (subjectId) url.searchParams.set("subjectId", subjectId);
    return url.href;
  }

  function getSubjectAccent(index) {
    return SUBJECT_ACCENTS[index % SUBJECT_ACCENTS.length];
  }

  async function mapWithConcurrency(items, limit, workerFn) {
    const results = new Array(items.length);
    let cursor = 0;

    async function runner() {
      while (cursor < items.length) {
        const idx = cursor;
        cursor += 1;
        results[idx] = await workerFn(items[idx], idx);
      }
    }

    const runners = [];
    const count = Math.min(limit, items.length);
    for (let i = 0; i < count; i += 1) {
      runners.push(runner());
    }
    await Promise.all(runners);
    return results;
  }

  /**
   * A newer scan replaces a running one, so a term change or a finished transfer
   * never ends up showing the older scan's data. Background refreshes just skip.
   */
  async function scanAllTransferableClasses({ background = false } = {}) {
    if (background && state.isScanning) return;
    state.confirmKey = null;
    state.scanSeq += 1;
    const seq = state.scanSeq;
    const isStale = () => seq !== state.scanSeq;
    state.isScanning = true;
    render();

    try {
      let endpoints = resolveEndpointsFromDom(document);

      const liveMssvEl = document.getElementById("Mssv");
      if (liveMssvEl && liveMssvEl.value) {
        state.mssv = liveMssvEl.value.trim();
      } else if (!state.mssv) {
        try {
          const ctx = await fetchFreshFormContext();
          endpoints = ctx.endpoints || endpoints;
        } catch (_ignore) {
          // Handled below if API calls fail.
        }
      }

      const rawTerms = await fetchJsonSameOrigin(endpoints.terms);
      if (isStale()) return;
      const terms = Array.isArray(rawTerms) ? rawTerms.filter(t => String(t?.value ?? "").trim()) : [];
      state.terms = terms;

      if (!state.selectedTermId || !terms.some((t) => String(t.value) === state.selectedTermId)) {
        const chosen = pickDefaultTerm(terms);
        state.selectedTermId = chosen ? String(chosen.value) : "";
        state.selectedTermLabel = chosen ? String(chosen.label || "") : "";
      } else {
        const currentTerm = terms.find((t) => String(t.value) === state.selectedTermId);
        state.selectedTermLabel = currentTerm ? String(currentTerm.label || "") : "";
      }

      const termId = state.selectedTermId;
      const termLabel = state.selectedTermLabel;

      const rawSubjects = await fetchJsonSameOrigin(termUrl(endpoints.subjects));
      if (isStale()) return;
      const subjectsList = (Array.isArray(rawSubjects) ? rawSubjects : []).map((s, idx) => {
        const subjectId = String(s.value || "");
        const subjectLabel = String(s.label || "").trim();
        const subjectCode = Core.extractSubjectCode(subjectLabel);
        return {
          subjectId,
          subjectLabel,
          subjectCode,
          accent: getSubjectAccent(idx)
        };
      });

      state.subjects = subjectsList;
      if (!subjectsList.some((s) => s.subjectId === state.activeSubjectId)) {
        state.activeSubjectId = subjectsList.length > 0 ? subjectsList[0].subjectId : "";
      }

      const termCacheKey = termId || "DEFAULT_TERM";
      if (!state.knownCoursesByTerm[termCacheKey]) {
        state.knownCoursesByTerm[termCacheKey] = {};
      }
      const termKnownMap = state.knownCoursesByTerm[termCacheKey];

      const perSubjectEntries = await mapWithConcurrency(subjectsList, 3, async (subj) => {
        const url = termUrl(endpoints.openCourses, subj.subjectId);
        const rawCourses = await fetchJsonSameOrigin(url);
        const openList = Array.isArray(rawCourses) ? rawCourses : [];

        const selectedTerm = termKey(termLabel);
        const filteredOpen = openList.filter((item) => {
          const courseTerm = termKey(item.label);
          return !selectedTerm || !courseTerm || courseTerm === selectedTerm;
        });

        if (!termKnownMap[subj.subjectId]) {
          termKnownMap[subj.subjectId] = {};
        }
        const subjKnown = termKnownMap[subj.subjectId];

        const openIds = new Set();
        const entries = [];

        for (const course of filteredOpen) {
          const courseId = String(course.value || "");
          const fullLabel = String(course.label || "").trim();
          const classShortName = Core.extractShortClassName(fullLabel);
          const description = String(course.description || "");
          const sessions = Core.parseScheduleDescription(description);

          openIds.add(courseId);
          subjKnown[courseId] = {
            courseId,
            fullLabel,
            classShortName,
            description,
            lastSeenOpenAt: Date.now()
          };

          entries.push({
            uniqueKey: `${subj.subjectId}::${courseId}`,
            subjectId: subj.subjectId,
            subjectCode: subj.subjectCode,
            subjectLabel: subj.subjectLabel,
            accent: subj.accent,
            courseId,
            fullLabel,
            classShortName,
            description,
            sessions,
            isFull: false
          });
        }

        for (const [cachedCourseId, cachedInfo] of Object.entries(subjKnown)) {
          if (openIds.has(cachedCourseId)) continue;
          const sessions = Core.parseScheduleDescription(cachedInfo.description || "");
          entries.push({
            uniqueKey: `${subj.subjectId}::${cachedCourseId}`,
            subjectId: subj.subjectId,
            subjectCode: subj.subjectCode,
            subjectLabel: subj.subjectLabel,
            accent: subj.accent,
            courseId: cachedCourseId,
            fullLabel: cachedInfo.fullLabel,
            classShortName: cachedInfo.classShortName,
            description: cachedInfo.description || "",
            sessions,
            isFull: true
          });
        }

        return entries;
      });

      await storageSet({ [STORAGE_KEYS.knownCoursesByTerm]: state.knownCoursesByTerm });
      if (isStale()) return;

      const allEntries = perSubjectEntries.flat();
      state.courseEntries = allEntries;
      state.lastScanTime = new Date();
      state.scanError = "";

      const openCount = allEntries.filter((e) => !e.isFull).length;
      pushLog(
        "info",
        `Tải xong ${subjectsList.length} môn (${termLabel || "chưa rõ học kỳ"}): ${openCount} lớp còn chỗ, ${
          allEntries.length - openCount
        } lớp đầy.`
      );
    } catch (err) {
      if (isStale()) return;
      state.scanError = err && err.message ? err.message : String(err);
      pushLog("error", `Không tải được lớp: ${state.scanError}`);
    } finally {
      if (!isStale()) {
        state.isScanning = false;
        render();
      }
    }
  }

  async function submitTransfer(entry) {
    if (state.isSubmitting || state.isScanning || state.confirmKey !== entry.uniqueKey) return;

    const move = `${entry.subjectCode} sang ${entry.classShortName}`;
    const reason = (state.reasonText || "").trim() || DEFAULT_REASON;
    if (!state.selectedTermId) {
      setNotice("error", "Chưa chọn học kỳ.", "Bấm Tải lại rồi thử lại.");
      render();
      return;
    }

    state.isSubmitting = true;
    state.submittingCourseKey = entry.uniqueKey;
    state.confirmKey = null;
    state.notice = null;
    render();

    let posted = false;
    try {
      const endpoints = resolveEndpointsFromDom(document);
      const checkUrl = termUrl(endpoints.openCourses, entry.subjectId);
      const liveOpenCourses = await fetchJsonSameOrigin(checkUrl);
      const liveList = Array.isArray(liveOpenCourses) ? liveOpenCourses : [];

      // The full label carries the term, so a class with the same short name in
      // another term is never sent by mistake.
      const matchedOpen =
        liveList.find((c) => String(c.value) === String(entry.courseId)) ||
        liveList.find((c) => String(c.label || "").trim() === entry.fullLabel);

      if (!matchedOpen) {
        markEntryFullInState(entry.subjectId, entry.courseId);
        reportResult("error", `Không chuyển được ${move}: lớp đã hết chỗ.`, "Đơn chưa được gửi.");
        return;
      }

      const activeCourseId = String(matchedOpen.value);

      const formCtx = await fetchFreshFormContext();
      const mssv = formCtx.mssv;
      if (!mssv) {
        throw new Error("Không đọc được MSSV từ trang FAP.");
      }

      const formDataJson = JSON.stringify({
        termId: state.selectedTermId,
        subjectId: entry.subjectId,
        courseId: activeCourseId
      });

      const bodyParams = new URLSearchParams();
      let hasAppType = false;
      let hasToken = false;

      for (const [name, val] of formCtx.hiddenPairs) {
        if (name === "ApplicationTypeId") {
          bodyParams.append("ApplicationTypeId", val || TRANSFER_APP_TYPE_ID);
          hasAppType = true;
        } else if (name === "__RequestVerificationToken") {
          bodyParams.append("__RequestVerificationToken", val);
          hasToken = true;
        } else {
          bodyParams.append(name, val);
        }
      }

      if (!hasAppType) {
        bodyParams.append("ApplicationTypeId", formCtx.applicationTypeId || TRANSFER_APP_TYPE_ID);
      }
      if (!hasToken) {
        bodyParams.append("__RequestVerificationToken", formCtx.token);
      }

      bodyParams.set("Mssv", mssv);
      bodyParams.set("Reason", reason);
      bodyParams.set("FormData", formDataJson);

      posted = true;
      const postResp = await fetch(formCtx.actionUrl || DEFAULT_ENDPOINTS.createPost, {
        method: "POST",
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "follow",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        },
        body: bodyParams.toString()
      });

      const respHtml = await postResp.text();

      // The open-course list excludes the student's own class. After a real
      // transfer the target leaves the list and the old class shows up in it, so
      // "target gone" alone does not mean the class filled up.
      let courseStillOpenAfter = undefined;
      let movedIntoTarget = false;
      try {
        const afterCourses = await fetchJsonSameOrigin(checkUrl);
        if (Array.isArray(afterCourses)) {
          const before = new Set(liveList.map((c) => String(c.value)));
          courseStillOpenAfter = afterCourses.some((c) => String(c.value) === activeCourseId);
          movedIntoTarget =
            !courseStillOpenAfter && afterCourses.some((c) => !before.has(String(c.value)));
        }
      } catch (_ignore) {
        courseStillOpenAfter = undefined;
      }

      const verdict = Core.analyzeSubmitResponse({
        status: postResp.status,
        url: postResp.url,
        htmlText: respHtml,
        courseStillOpenAfter,
        movedIntoTarget
      });

      if (verdict.reasonType === "UNKNOWN") {
        reportResult("warning", "Chưa xác nhận được kết quả gửi đơn.", verdict.message);
        return;
      }
      if (verdict.ok) {
        await saveMyClass(entry.subjectId, {
          code: entry.subjectCode,
          label: entry.classShortName,
          courseId: activeCourseId,
          sessions: entry.sessions,
          source: "transfer"
        });
        state.selectedKey = null;
        reportResult("success", `Đã gửi đơn chuyển ${move}.`, verdict.message);
        scanAllTransferableClasses();
        return;
      }

      if (verdict.reasonType === "CLASS_FULL") {
        markEntryFullInState(entry.subjectId, activeCourseId);
      }
      reportResult("error", `Không chuyển được ${move}.`, verdict.message);
    } catch (err) {
      const detail = err && err.message ? err.message : String(err);
      if (posted) {
        reportResult(
          "warning",
          `Chưa rõ FAP đã nhận đơn chuyển ${move} hay chưa.`,
          `Mở mục Xem đơn trên FAP để kiểm tra trước khi gửi lại. (${detail})`
        );
      } else {
        reportResult("error", `Không chuyển được ${move}.`, `Đơn chưa được gửi. ${detail}`);
      }
    } finally {
      state.isSubmitting = false;
      state.submittingCourseKey = null;
      render();
    }
  }

  function reportResult(type, title, detail) {
    setNotice(type, title, detail);
    pushLog(type, `${title} ${detail}`.trim());
  }

  function markEntryFullInState(subjectId, courseId) {
    for (const item of state.courseEntries) {
      if (item.subjectId === subjectId && String(item.courseId) === String(courseId)) {
        item.isFull = true;
      }
    }
  }

  function setNotice(type, title, detail) {
    state.notice = { type, title, detail };
  }

  // ---------------- Panel ----------------
  // Three areas, left to right: which subject, what my week looks like, which
  // class to move to. Only "Gửi đơn" submits a transfer.

  let shadowRoot = null;
  let ui = null;

  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value === null || value === undefined || value === false) continue;
      if (key === "color") el.style.setProperty("--c", value);
      else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
      else if (value === true) el.setAttribute(key, "");
      else el.setAttribute(key, value);
    }
    el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
    return el;
  }

  function icon(name) {
    const paths = {
      swap: "M3 8h17l-5-5M21 16H4l5 5",
      refresh: "M21 4v6h-6M20 10a8.5 8.5 0 1 0 0 6",
      settings: "M3 7h4m5 0h9M3 17h9m5 0h4M7 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M12 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0",
      close: "M6 6l12 12M18 6 6 18",
      calendar: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4m8-4v4M8 15h2m4 0h2",
      search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
      arrow: "M4 12h16m-6-6 6 6-6 6",
      time: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2"
    };
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", paths[name]);
    svg.append(path);
    return svg;
  }

  function activeSubject() {
    return state.subjects.find((s) => s.subjectId === state.activeSubjectId) || null;
  }

  function subjectName(subj) {
    return subj.subjectLabel
      .replace(subj.subjectCode, "")
      .replace(/^[\s\-–—:(]+|[\s)]+$/g, "");
  }

  /** Everything in the student's week except one subject, as flat sessions. */
  function weekSessions(exceptId) {
    const out = [];
    for (const [id, mine] of Object.entries(myClasses())) {
      if (id === exceptId) continue;
      // Hours the student ticked by hand only carry a day and a slot.
      const ticked = mine.source === "manual" && !mine.courseId;
      for (const s of mine.sessions) {
        const time = ticked ? usualTime(id, s) : s.time;
        out.push({ ...s, time, id, code: mine.code, label: mine.label, isClass: id !== BUSY_ID });
      }
    }
    return out;
  }

  /** When other classes of the subject meet in this slot; "" means the standard time. */
  function usualTime(subjectId, { day, slot }) {
    const sameSlot = state.courseEntries
      .filter((e) => e.subjectId === subjectId)
      .flatMap((e) => e.sessions)
      .filter((s) => s.slot === slot && s.time);
    const match = sameSlot.find((s) => s.day === day) || sameSlot[0];
    return match ? match.time : "";
  }

  function isMyClass(entry) {
    const mine = myClasses()[entry.subjectId];
    if (!mine) return false;
    if (mine.courseId) return mine.courseId === entry.courseId;
    return Boolean(mine.label) && mine.label.toLowerCase() === entry.classShortName.toLowerCase();
  }

  /**
   * FAP leaves the student's own class out of the open list. So a class we sent a
   * request for and that is still listed as open has not been granted yet.
   */
  function isPending(entry) {
    const mine = myClasses()[entry.subjectId];
    return Boolean(mine) && mine.source === "transfer" && !entry.isFull && isMyClass(entry);
  }

  function optionsForActiveSubject() {
    const entries = state.courseEntries.filter(
      (e) => e.subjectId === state.activeSubjectId && !(e.isFull && isMyClass(e))
    );
    return Core.rankOptions(entries, weekSessions(state.activeSubjectId));
  }

  function cellText(key) {
    const [day, slot] = key.split("-");
    return `${day} slot ${slot}`;
  }

  // ---- actions ----

  function selectSubject(id) {
    state.activeSubjectId = id;
    ui.list.scrollTop = 0;
    state.selectedKey = null;
    state.confirmKey = null;
    state.filters.cell = null;
    state.filters.query = "";
    ui.search.value = "";
    render();
  }

  function selectOption(key) {
    state.selectedKey = state.selectedKey === key ? null : key;
    state.confirmKey = null;
    render();
    revealSelected();
  }

  function requestTransfer(option) {
    const { entry } = option;
    state.selectedKey = entry.uniqueKey;
    state.confirmKey = entry.uniqueKey;
    render();
    revealSelected();
    shadowRoot.querySelector(".option.on .option-more")?.focus({ preventScroll: true });
  }

  function revealSelected() {
    const card = shadowRoot.querySelector(".option.on");
    if (card) card.scrollIntoView({ block: "nearest" });
  }

  function startDraft(id, code) {
    const mine = myClasses()[id];
    state.draft = {
      id,
      code,
      label: mine ? mine.label : "",
      cells: new Set(mine ? mine.sessions.map((s) => Core.cellKey(s.day, s.slot)) : [])
    };
    state.selectedKey = null;
    state.confirmKey = null;
    render();
    ui.week.scrollIntoView({ block: "nearest" });
  }

  function endDraft(save) {
    const draft = state.draft;
    state.draft = null;
    if (save) {
      const sessions = Array.from(draft.cells, (key) => {
        const [day, slot] = key.split("-");
        return { day, slot: Number(slot), time: "", room: "", lecturer: "" };
      });
      saveMyClass(
        draft.id,
        sessions.length > 0
          ? { code: draft.code, label: draft.label.trim(), courseId: null, sessions, source: "manual" }
          : null
      );
    }
    render();
  }

  function resetFilters() {
    Object.assign(state.filters, {
      period: "all",
      daysOff: new Set(),
      hideClash: false,
      hideFull: false,
      query: "",
      cell: null
    });
    ui.search.value = "";
    storageSet({ [STORAGE_KEYS.showFullHistory]: true });
    render();
  }

  function setAutoRefresh(seconds) {
    clearInterval(state.autoRefreshTimer);
    state.autoRefreshTimer = null;
    state.autoRefreshSec = seconds;
    if (seconds > 0) {
      state.autoRefreshTimer = setInterval(() => {
        if (state.isOpen && !state.isSubmitting && !state.confirmKey && !state.draft) {
          scanAllTransferableClasses({ background: true });
        }
      }, seconds * 1000);
    }
  }

  // ---- building the shell (once) ----

  function ensureUi() {
    if (ui) return;

    const host = document.createElement("div");
    host.id = "fap-quick-class-switcher-host";
    document.body.appendChild(host);
    shadowRoot = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = globalThis.FapSwitcherStyles;

    ui = {};
    ui.launcher = h("button", { type: "button", class: "launcher", onclick: openPanel }, icon("swap"), "Đổi lớp");

    ui.term = h("select", {
      class: "field",
      "aria-label": "Học kỳ",
      onchange: (e) => {
        state.selectedTermId = e.target.value;
        state.selectedTermLabel = e.target.selectedOptions[0].textContent;
        state.subjects = [];
        state.notice = null;
        state.scanError = "";
        state.filters.query = ui.search.value = "";
        ui.list.scrollTop = 0;
        // Old classes must not stay clickable under the new term.
        state.courseEntries = [];
        state.lastScanTime = null;
        state.selectedKey = null;
        state.confirmKey = null;
        state.draft = null;
        state.filters.cell = null;
        scanAllTransferableClasses();
      }
    });
    ui.updated = h("span", { class: "updated", role: "status" });
    ui.reload = h(
      "button",
      { type: "button", class: "btn", title: "Tải lại", "aria-label": "Tải lại", onclick: () => scanAllTransferableClasses() },
      icon("refresh"), h("span", {}, "Tải lại")
    );
    ui.settingsBtn = h(
      "button",
      { type: "button", class: "btn", title: "Tùy chọn", "aria-label": "Tùy chọn", "aria-expanded": "false", onclick: () => toggleSettings() },
      icon("settings"), h("span", {}, "Tùy chọn")
    );
    ui.settings = h("div", { class: "settings", hidden: true });

    ui.notices = h("div", { role: "status", "aria-live": "polite" });
    ui.subjects = h("nav", { class: "subjects", "aria-label": "Môn học" });
    ui.week = h("section", { class: "week", "aria-label": "Lịch tuần" });
    ui.optionsHead = h("div", { class: "options-head" });
    ui.search = h("input", {
      type: "search",
      class: "field",
      placeholder: "Tìm tên lớp, phòng, giảng viên",
      "aria-label": "Tìm lớp",
      oninput: (e) => {
        state.filters.query = e.target.value;
        state.hoverKey = null;
        renderOptions();
        renderWeek();
      }
    });
    ui.filters = h("div", { class: "filters" });
    ui.list = h("div", { class: "list" });

    ui.panel = h(
      "dialog",
      { class: "panel", "aria-label": "Đổi lớp" },
      h(
        "header",
        { class: "top" },
        h("h2", {}, icon("swap"), "Đổi lớp"),
        ui.term,
        ui.updated,
        ui.reload,
        ui.settingsBtn,
        h("button", { type: "button", class: "btn close", title: "Đóng", "aria-label": "Đóng", onclick: closePanel }, icon("close")),
        ui.settings
      ),
      ui.notices,
      h(
        "div",
        { class: "body" },
        ui.subjects,
        ui.week,
        h(
          "section",
          { class: "options", "aria-label": "Lớp có thể chuyển" },
          ui.optionsHead,
          h("div", { class: "options-search" }, icon("search"), ui.search),
          ui.filters,
          ui.list
        )
      )
    );

    // Esc steps back one level at a time before it closes the panel.
    ui.panel.addEventListener("cancel", (e) => {
      if (!ui.settings.hidden) {
        e.preventDefault();
        toggleSettings(false);
      } else if (state.confirmKey) {
        e.preventDefault();
        state.confirmKey = null;
        render();
      } else if (state.draft) {
        e.preventDefault();
        endDraft(false);
      }
    });
    ui.panel.addEventListener("click", (e) => {
      if (ui.settings.hidden) return;
      const path = e.composedPath();
      if (!path.includes(ui.settings) && !path.includes(ui.settingsBtn)) toggleSettings(false);
    });
    ui.panel.addEventListener("close", () => {
      state.isOpen = false;
      state.confirmKey = null;
    });

    shadowRoot.append(style, ui.launcher, ui.panel);
  }

  function toggleSettings(force) {
    const open = typeof force === "boolean" ? force : ui.settings.hidden;
    ui.settings.hidden = !open;
    ui.settingsBtn.setAttribute("aria-expanded", String(open));
    if (open) buildSettings();
  }

  function buildSettings() {
    const reason = h("textarea", {
      class: "field",
      oninput: (e) => {
        state.reasonText = e.target.value;
      },
      onchange: () => storageSet({ [STORAGE_KEYS.reason]: state.reasonText })
    });
    reason.value = state.reasonText;

    const auto = h(
      "select",
      {
        class: "field",
        onchange: (e) => {
          setAutoRefresh(Number(e.target.value));
          renderTop();
        }
      },
      [0, 15, 30, 60].map((sec) =>
        h(
          "option",
          { value: String(sec), selected: state.autoRefreshSec === sec },
          sec === 0 ? "Không tự tải lại" : `Mỗi ${sec} giây`
        )
      )
    );

    ui.log = h("div", { class: "log" });
    ui.settings.replaceChildren(
      h("label", { class: "row" }, h("span", {}, "Lý do ghi trong đơn"), reason),
      h("label", { class: "row" }, h("span", {}, "Tự tải lại danh sách lớp"), auto),
      h(
        "div",
        { class: "row" },
        h(
          "button",
          {
            type: "button",
            class: "link",
            onclick: async () => {
              state.knownCoursesByTerm = {};
              await storageSet({ [STORAGE_KEYS.knownCoursesByTerm]: {} });
              scanAllTransferableClasses();
            }
          },
          "Xóa danh sách lớp đầy đã lưu"
        ),
        h(
          "p",
          { class: "hint" },
          "FAP chỉ trả về lớp còn chỗ. Lớp đầy ở đây là lớp từng còn chỗ trong những lần tải trước."
        )
      ),
      h("div", { class: "row" }, h("span", {}, "Nhật ký"), ui.log)
    );
    renderLog();
  }

  function renderLog() {
    if (!ui.log || ui.settings.hidden) return;
    ui.log.replaceChildren(
      ...(state.logs.length > 0
        ? state.logs.map((l) => h("div", { class: l.level }, `${l.ts}  ${l.text}`))
        : ["Chưa có gì."])
    );
  }

  // ---- rendering ----

  /** Redraws the panel but keeps keyboard focus and scroll positions. */
  function render() {
    ensureUi();
    if (!state.isOpen) return;
    state.hoverKey = null;

    const focused = shadowRoot.activeElement;
    const focusKey = focused ? focused.dataset.fk : null;
    const caret = focused && focused.tagName === "INPUT" ? focused.selectionStart : null;
    const scrollers = [ui.subjects, ui.week, ui.list].map((el) => [el, el.scrollTop, el.scrollLeft]);

    renderTop();
    renderNotice();
    renderSubjects();
    renderWeek();
    renderOptions();
    renderLog();

    for (const [el, top, left] of scrollers) {
      el.scrollTop = top;
      el.scrollLeft = left;
    }
    if (focusKey && !focused.isConnected) {
      const again = shadowRoot.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`);
      if (again) {
        again.focus({ preventScroll: true });
        if (caret !== null && again.tagName === "INPUT") again.setSelectionRange(caret, caret);
      }
    }
  }

  function renderTop() {
    const signature = JSON.stringify(state.terms.map((t) => [t.value, t.label]));
    if (ui.term.dataset.signature !== signature) {
      ui.term.dataset.signature = signature;
      ui.term.replaceChildren(
        ...(window.HTMLSelectedContentElement
          ? [h("button", { type: "button" }, h("selectedcontent"))]
          : []),
        ...(state.terms.length > 0
          ? state.terms.map((t) => h("option", { value: String(t.value) }, String(t.label)))
          : [h("option", { value: "" }, "Học kỳ")])
      );
    }
    if (ui.term.value !== state.selectedTermId) ui.term.value = state.selectedTermId;
    ui.term.title = state.selectedTermLabel || "Học kỳ";
    ui.term.disabled = state.isSubmitting || state.terms.length === 0;
    ui.reload.disabled = state.isScanning || state.isSubmitting;

    let text = "";
    if (state.isSubmitting) text = "Đang gửi đơn…";
    else if (state.isScanning) text = "Đang tải danh sách lớp…";
    else if (state.lastScanTime) {
      text = `Cập nhật lúc ${state.lastScanTime.toLocaleTimeString("vi-VN", { hour12: false })}`;
      if (state.autoRefreshSec > 0) text += `, tự tải lại mỗi ${state.autoRefreshSec} giây`;
    }
    if (ui.updated.textContent !== text) ui.updated.textContent = text;
  }

  function renderNotice() {
    const row = (notice, onHide) =>
      h(
        "div",
        { class: `notice ${notice.type}` },
        h("p", {}, h("b", {}, notice.title), notice.detail || ""),
        h(
          "button",
          {
            type: "button",
            class: "link",
            onclick: () => {
              onHide();
              render();
            }
          },
          "Ẩn"
        )
      );

    const rows = [];
    if (state.scanError) {
      const notice = { type: "error", title: "Không tải được danh sách lớp.", detail: state.scanError };
      rows.push(row(notice, () => (state.scanError = "")));
    }
    if (state.notice) rows.push(row(state.notice, () => (state.notice = null)));
    ui.notices.replaceChildren(...rows);
  }
  function renderSubjects() {
    const mineById = myClasses();
    const listed = new Set(state.subjects.map((s) => s.subjectId));

    const rows = state.subjects.map((subj) => {
      const open = state.courseEntries.filter((e) => e.subjectId === subj.subjectId && !e.isFull);
      return subjectRow({
        id: subj.subjectId,
        code: subj.subjectCode,
        name: subjectName(subj),
        color: subj.accent,
        side: state.lastScanTime ? `${open.length} lớp` : "",
        pending: open.some(isPending),
        onPick: () => selectSubject(subj.subjectId)
      });
    });

    // Saved earlier this term, but FAP no longer lets the student move out of it.
    for (const [id, mine] of Object.entries(mineById)) {
      if (id === BUSY_ID || listed.has(id) || !state.lastScanTime) continue;
      rows.push(
        subjectRow({
          id,
          code: mine.code,
          name: "FAP không còn cho chuyển môn này",
          color: "var(--ink-soft)",
          onPick: () => startDraft(id, mine.code)
        })
      );
    }

    if (state.selectedTermId) {
      rows.push(
        subjectRow({
          id: BUSY_ID,
          code: "Giờ bận khác",
          name: "Đi làm, môn không có trong danh sách",
          color: "var(--ink-soft)",
          onPick: () => startDraft(BUSY_ID, BUSY_CODE)
        })
      );
    }

    ui.subjects.replaceChildren(
      h("h3", { class: "area-title" }, "Môn học", h("span", {}, state.subjects.length)),
      h("div", { class: "subject-list" }, rows)
    );
  }

  function subjectRow({ id, code, name, color, side, pending, onPick }) {
    const mine = myClasses()[id];
    const isOn = state.draft ? state.draft.id === id : state.activeSubjectId === id;
    const canSwitch = state.subjects.some((s) => s.subjectId === id);

    let now = "Chưa đặt lịch hiện tại";
    if (mine) {
      const when = Core.formatSessionsSummary(mine.sessions);
      now = mine.label ? `${mine.label}: ${when}` : when;
      if (pending) now += " (đã gửi đơn, chờ FAP cập nhật)";
    }

    return h(
      "div",
      { class: `subject${isOn ? " on" : ""}`, color },
      h(
        "button",
        {
          type: "button",
          class: "subject-main",
          "data-fk": `subject-${id}`,
          "aria-pressed": String(isOn),
          disabled: Boolean(state.draft) || state.isSubmitting,
          onclick: onPick
        },
        h(
          "span",
          { class: "subject-head" },
          h("span", { class: "swatch" }),
          h("span", { class: "subject-code" }, code),
          side && h("span", { class: "subject-open", title: side + " còn chỗ" }, side)
        ),
        h("span", { class: "subject-name" }, name),
        (mine || (!isOn && canSwitch)) && h("span", { class: `subject-now${mine ? "" : " none"}` }, now)
      ),
      canSwitch &&
        isOn &&
        !state.draft &&
        h(
          "button",
          {
            type: "button",
            class: "link",
            "data-fk": `edit-${id}`,
            onclick: () => startDraft(id, code)
          },
          icon("calendar"), mine ? "Sửa lịch hiện tại" : "Thêm lịch hiện tại"
        )
    );
  }

  function weekAxes() {
    return Core.buildWeekAxes([
      ...weekSessions(null),
      ...state.courseEntries.flatMap((e) => e.sessions)
    ]);
  }

  function renderWeek() {
    const axes = weekAxes();
    const subj = activeSubject();
    const draft = state.draft;

    const previewKey = state.hoverKey || state.selectedKey;
    const preview = draft ? null : state.courseEntries.find((e) => e.uniqueKey === previewKey) || null;

    // How many open classes of this subject meet in each cell, under the current filters.
    const counts = new Map();
    if (subj && !draft) {
      for (const option of optionsForActiveSubject()) {
        if (option.entry.isFull) continue;
        if (!Core.matchesFilters(option, { ...state.filters, cell: null })) continue;
        for (const s of option.entry.sessions) {
          const key = Core.cellKey(s.day, s.slot);
          counts.set(key, (counts.get(key) || 0) + 1);
        }
      }
    }

    const mineSessions = weekSessions(draft ? draft.id : null);
    const colorOf = (id) => {
      const found = state.subjects.find((s) => s.subjectId === id);
      return found ? found.accent : "var(--ink-soft)";
    };

    const bodyRows = axes.slots.map((slot) =>
      h(
        "tr",
        {},
        h("th", { scope: "row" }, `Slot ${slot}`, h("small", {}, axes.slotTimes[slot] || "")),
        axes.days.map((day) => {
          const key = Core.cellKey(day, slot);
          const here = mineSessions.filter((s) => s.day === day && s.slot === slot);
          const incoming = preview
            ? preview.sessions.find((s) => s.day === day && s.slot === slot)
            : null;
          const clash =
            incoming &&
            mineSessions.some((s) => s.id !== preview.subjectId && Core.sessionsOverlap(s, incoming));
          // Only worth the space when it differs from the time in the row label.
          const oddTime = (s) => {
            const time = Core.formatTime(s.time);
            return time && time !== axes.slotTimes[slot] ? h("span", {}, time) : null;
          };

          const blocks = here.map((s) =>
            h(
              "div",
              {
                class: `block${preview && s.id === preview.subjectId ? " leaving" : ""}`,
                color: colorOf(s.id),
                title: [s.code, s.label, s.room].filter(Boolean).join(", ")
              },
              h("b", {}, s.code),
              s.label && h("span", {}, s.label),
              oddTime(s),
              s.room && h("span", {}, s.room)
            )
          );
          if (incoming) {
            blocks.push(
              h(
                "div",
                { class: `block incoming${clash ? " clash" : ""}` },
                h("b", {}, preview.subjectCode),
                h("span", {}, preview.classShortName),
                oddTime(incoming),
                clash ? h("span", {}, "Trùng giờ") : incoming.room && h("span", {}, incoming.room)
              )
            );
          }

          let action = null;
          if (draft) {
            const on = draft.cells.has(key);
            action = h(
              "button",
              {
                type: "button",
                class: `pick${on ? " on" : ""}`,
                "data-fk": `pick-${key}`,
                "aria-pressed": String(on),
                "aria-label": `${cellText(key)}${on ? ", đang chọn" : ""}`,
                onclick: () => {
                  if (on) draft.cells.delete(key);
                  else draft.cells.add(key);
                  render();
                }
              },
              on ? draft.code : "Chọn"
            );
          } else if (counts.has(key)) {
            const on = state.filters.cell === key;
            action = h(
              "button",
              {
                type: "button",
                class: `count${on ? " on" : ""}`,
                "data-fk": `count-${key}`,
                "aria-pressed": String(on),
                "aria-label": `${counts.get(key)} lớp ${subj.subjectCode} học ${cellText(key)}`,
                onclick: () => {
                  state.filters.cell = on ? null : key;
                  render();
                }
              },
              `${counts.get(key)} lớp`
            );
          }
          return h("td", {}, h("div", { class: "cell" }, blocks, action));
        })
      )
    );

    const scrollLeft = ui.week.querySelector(".calendar")?.scrollLeft || 0;
    ui.week.replaceChildren(
      draft ? draftHead(draft) : weekHead(subj, preview),
      h("div", { class: "calendar" }, h(
        "table",
        {},
        h(
          "thead",
          {},
          h(
            "tr",
            {},
            h("th", { class: "slot-col" }, icon("time")),
            axes.days.map((d) => h("th", { scope: "col" }, d.replace(/^T(\d)$/, "Thứ $1")))
          )
        ),
        h("tbody", {}, bodyRows)
      ))
    );
    if (scrollLeft) ui.week.querySelector(".calendar").scrollLeft = scrollLeft;
  }

  function weekHead(subj, preview) {
    const hint = preview
      ? `Xem thử · ${preview.subjectCode} · ${preview.classShortName}`
      : subj && !myClasses()[subj.subjectId]
        ? `Thêm lịch ${subj.subjectCode} để so sánh với lớp mới.`
        : "Chọn số lớp trong ô để lọc theo giờ học.";
    return h(
      "div",
      { class: "week-head" },
      h("div", {}, h("h3", {}, "Lịch học trong tuần"), h("p", { class: preview ? "preview" : "" }, hint)),
      subj && !myClasses()[subj.subjectId] && h(
        "button",
        {
          type: "button",
          class: "btn",
          "data-fk": "week-edit",
          onclick: () => startDraft(subj.subjectId, subj.subjectCode)
        },
        icon("calendar"), "Thêm lịch hiện tại"
      )
    );
  }

  function draftHead(draft) {
    const isBusy = draft.id === BUSY_ID;
    const label = h("input", {
      type: "text",
      class: "field",
      placeholder: "Tên lớp",
      "aria-label": "Tên lớp hiện tại",
      "data-fk": "draft-label",
      oninput: (e) => {
        draft.label = e.target.value;
      }
    });
    label.value = draft.label;
    return h(
      "div",
      { class: "week-head editing" },
      h("h3", {}, isBusy ? "Giờ bận khác" : `Lịch ${draft.code} hiện tại`),
      h("p", {}, isBusy ? "Bấm các ô bạn không thể đi học." : "Bấm các ô bạn đang học môn này."),
      !isBusy && label,
      h(
        "button",
        { type: "button", class: "btn primary", "data-fk": "draft-save", onclick: () => endDraft(true) },
        "Lưu lịch"
      ),
      h(
        "button",
        { type: "button", class: "btn", "data-fk": "draft-cancel", onclick: () => endDraft(false) },
        "Hủy"
      )
    );
  }

  function renderOptions() {
    const subj = activeSubject();
    const all = optionsForActiveSubject();
    const shown = all.filter((o) => Core.matchesFilters(o, state.filters));
    ui.optionsHead.replaceChildren(
      h("h3", {}, subj ? `Lớp ${subj.subjectCode}` : "Chọn lớp"),
      all.length > 0 &&
        h("span", { class: "hint" }, shown.length === all.length ? `${all.length} lớp` : `${shown.length}/${all.length} lớp`)
    );
    renderFilters(all);

    if (shown.length > 0) {
      ui.list.replaceChildren(...shown.map(optionCard));
      return;
    }
    ui.list.replaceChildren(emptyState(subj, all));
  }

  function emptyState(subj, all) {
    if (all.length > 0) {
      return h(
        "div",
        { class: "empty" },
        h("p", {}, "Không có lớp nào khớp bộ lọc."),
        h("button", { type: "button", class: "btn", onclick: resetFilters }, "Bỏ hết bộ lọc")
      );
    }
    let text = "Đang tải danh sách lớp…";
    if (!state.isScanning) {
      if (state.scanError) text = "Chưa tải được danh sách lớp. Tải lại trang FAP rồi thử lại.";
      else if (subj) text = `Hiện không có lớp ${subj.subjectCode} nào để chuyển sang.`;
      else text = "FAP không có môn nào cho bạn chuyển lớp lúc này. Cổng đơn có thể đang đóng.";
    }
    return h("div", { class: "empty" }, h("p", {}, text));
  }

  function renderFilters(all) {
    const f = state.filters;
    const { days } = weekAxes();
    const hasEvening = all.some((o) => o.entry.sessions.some((s) => Core.sessionPeriod(s) === "evening"));
    const periods = [
      ["all", "Cả ngày"],
      ["morning", "Sáng"],
      ["afternoon", "Chiều"]
    ];
    if (hasEvening) periods.push(["evening", "Tối"]);

    const chip = (fk, text, on, onclick, label) =>
      h(
        "button",
        {
          type: "button",
          class: "chip",
          "data-fk": fk,
          "aria-pressed": String(on),
          "aria-label": label,
          onclick: () => {
            onclick();
            render();
          }
        },
        text
      );

    const check = (fk, text, key, after) => {
      const box = h("input", {
        type: "checkbox",
        "data-fk": fk,
        onchange: (e) => {
          f[key] = e.target.checked;
          if (after) after();
          render();
        }
      });
      box.checked = f[key];
      return h("label", { class: "check" }, box, text);
    };

    ui.filters.replaceChildren(
      h(
        "div",
        { class: "filter-row" },
        h("span", {}, "Học buổi"),
        h(
          "div",
          { class: "chips" },
          periods.map(([id, text]) => chip(`period-${id}`, text, f.period === id, () => (f.period = id)))
        )
      ),
      h(
        "div",
        { class: "filter-row" },
        h("span", {}, "Muốn nghỉ"),
        h(
          "div",
          { class: "chips" },
          days.map((d) =>
            chip(
              `off-${d}`,
              d,
              f.daysOff.has(d),
              () => (f.daysOff.has(d) ? f.daysOff.delete(d) : f.daysOff.add(d)),
              `Muốn nghỉ ${d}`
            )
          )
        )
      ),
      h(
        "div",
        { class: "filter-row" },
        check("hide-clash", "Ẩn lớp trùng lịch", "hideClash"),
        check("hide-full", "Ẩn lớp đầy", "hideFull", () =>
          storageSet({ [STORAGE_KEYS.showFullHistory]: !f.hideFull })
        )
      ),
      f.cell
        ? h(
            "div",
            { class: "filter-row" },
            h("span", {}, `Chỉ lớp học ${cellText(f.cell)}`),
            h(
              "button",
              {
                type: "button",
                class: "link",
                onclick: () => {
                  f.cell = null;
                  render();
                }
              },
              "Xem mọi giờ"
            )
          )
        : ""
    );
  }

  function clashName(clash) {
    return clash.code === BUSY_CODE ? "giờ bận" : clash.code;
  }

  function clashNames(clashes) {
    return Array.from(new Set(clashes.map(clashName)));
  }

  function optionNote(option) {
    const { entry, clashes, studyDays } = option;
    if (isPending(entry)) return ["good", "Đã gửi đơn, chờ FAP cập nhật"];
    if (entry.sessions.length === 0) return ["", "FAP chưa ghi thứ và slot của lớp này"];
    if (clashes.length > 0) {
      const parts = clashNames(clashes).map((name) => {
        const times = clashes.filter((c) => clashName(c) === name);
        return `${name} (${Core.formatSessionsSummary(times)})`;
      });
      return ["bad", `Trùng ${parts.join(", ")}`];
    }
    if (weekSessions(entry.subjectId).length === 0) return null;

    // Counting days only means something once every other subject has its hours set.
    const mineById = myClasses();
    if (state.subjects.some((s) => s.subjectId !== entry.subjectId && !mineById[s.subjectId])) {
      return ["good", "Không trùng lịch đã nhập"];
    }

    let text = `Không trùng lịch, đến trường ${studyDays} ngày/tuần`;
    if (myClasses()[entry.subjectId]) {
      const today = new Set(weekSessions(null).filter((s) => s.isClass).map((s) => s.day)).size;
      if (studyDays < today) return ["good", `${text} (bớt ${today - studyDays})`];
      if (studyDays > today) text += ` (thêm ${studyDays - today})`;
    }
    return ["good", text];
  }

  function optionCard(option) {
    const { entry } = option;
    const key = entry.uniqueKey;
    const selected = state.selectedKey === key;
    const confirming = state.confirmKey === key;
    const sending = state.submittingCourseKey === key;
    const note = optionNote(option);

    let actionText = "Chuyển";
    if (sending) actionText = "Đang gửi…";
    else if (entry.isFull) actionText = "Thử chuyển";
    else if (isPending(entry)) actionText = "Gửi lại";

    const card = h(
      "div",
      { class: `option${selected ? " on" : ""}${entry.isFull ? " full" : ""}` },
      h(
        "button",
        {
          type: "button",
          class: "option-main",
          "data-fk": `option-${key}`,
          "aria-pressed": String(selected),
          onclick: () => selectOption(key)
        },
        h(
          "span",
          { class: "option-name" },
          entry.classShortName,
          entry.isFull && h("small", {}, "Đã đầy")
        ),
        h("span", { class: "session-summary" }, Core.formatSessionsSummary(entry.sessions)),
        note && h("span", { class: `option-note ${note[0]}` }, note[1])
      ),
      !confirming &&
        h(
          "button",
          {
            type: "button",
            class: `btn${selected && !entry.isFull ? " primary" : ""}`,
            "data-fk": `go-${key}`,
            "aria-label": `${actionText} ${entry.subjectCode} sang ${entry.classShortName}`,
            disabled: state.isScanning || state.isSubmitting || Boolean(state.draft),
            onclick: () => requestTransfer(option)
          },
          actionText, !sending && icon("arrow")
        ),
      confirming ? confirmBox(option) : selected && detailBox(entry)
    );

    card.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse" || state.draft || state.confirmKey || state.hoverKey === key) return;
      state.hoverKey = key;
      renderWeek();
    });
    card.addEventListener("pointerleave", () => {
      if (state.hoverKey !== key) return;
      state.hoverKey = null;
      renderWeek();
    });
    return card;
  }

  function detailBox(entry) {
    return h(
      "div",
      { class: "option-more" },
      h(
        "ul",
        {},
        entry.sessions.map((s) =>
          h(
            "li",
            {},
            h("b", {}, [`${s.day} · Slot ${s.slot}`, Core.formatTime(s.time)].filter(Boolean).join(" · ")),
            (s.room || s.lecturer) && h("span", {},
              [s.room && `Phòng ${s.room}`, s.lecturer && `GV ${s.lecturer}`].filter(Boolean).join(" · ")
            )
          )
        )
      ),
      entry.isFull &&
        entry.sessions.length > 0 &&
        h(
          "button",
          {
            type: "button",
            class: "link",
            onclick: () => {
              saveMyClass(entry.subjectId, {
                code: entry.subjectCode,
                label: entry.classShortName,
                courseId: entry.courseId,
                sessions: entry.sessions,
                source: "manual"
              });
              state.selectedKey = null;
              render();
            }
          },
          "Đây là lớp tôi đang học"
        )
    );
  }

  function confirmBox(option) {
    const { entry, clashes } = option;
    const mine = myClasses()[entry.subjectId];
    const from = mine && mine.label && !isMyClass(entry) ? ` từ ${mine.label}` : "";
    return h(
      "div",
      { class: "option-more", tabindex: "-1", role: "group", "aria-label": "Xác nhận gửi đơn" },
      h("p", { class: "confirm-title" }, `Chuyển ${entry.subjectCode}${from} sang ${entry.classShortName}?`),
      clashes.length > 0 &&
        h(
          "p",
          { class: "option-note bad" },
          `Lớp này trùng với ${clashNames(clashes).join(", ")}.`
        ),
      entry.isFull && h("p", {}, "Lớp đang đầy. Nếu vừa có chỗ trống, đơn sẽ được gửi ngay."),
      h("p", { class: "hint" }, `Lý do trong đơn: ${(state.reasonText || "").trim() || DEFAULT_REASON}`),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            type: "button",
            class: "btn primary",
            "data-fk": `send-${entry.uniqueKey}`,
            disabled: state.isScanning || state.isSubmitting,
            onclick: () => submitTransfer(entry)
          },
          clashes.length > 0 ? "Vẫn gửi đơn" : "Gửi đơn"
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn",
            onclick: () => {
              state.confirmKey = null;
              render();
            }
          },
          "Hủy"
        )
      )
    );
  }

  // ---- open / close ----

  function openPanel() {
    ensureUi();
    state.isOpen = true;
    if (!ui.panel.open) ui.panel.showModal();
    render();
    if (!state.lastScanTime && !state.isScanning) {
      scanAllTransferableClasses();
    }
  }

  function closePanel() {
    state.isOpen = false;
    ui.panel.close();
  }

  function togglePanel() {
    if (state.isOpen) closePanel();
    else openPanel();
  }

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg && msg.type === "FAP_SWITCHER_TOGGLE") {
        togglePanel();
        sendResponse({ ok: true });
      }
    });
  }

  async function init() {
    const saved = await storageGet(Object.values(STORAGE_KEYS));

    if (typeof saved[STORAGE_KEYS.reason] === "string" && saved[STORAGE_KEYS.reason].trim()) {
      state.reasonText = saved[STORAGE_KEYS.reason];
    }
    if (typeof saved[STORAGE_KEYS.showFullHistory] === "boolean") {
      state.filters.hideFull = !saved[STORAGE_KEYS.showFullHistory];
    }
    for (const key of ["knownCoursesByTerm", "myClassesByTerm"]) {
      const value = saved[STORAGE_KEYS[key]];
      if (value && typeof value === "object") state[key] = value;
    }

    ensureUi();

    const urlLower = window.location.href.toLowerCase();
    if (
      urlLower.includes("/application/create") &&
      urlLower.includes(TRANSFER_APP_TYPE_ID.toLowerCase())
    ) {
      openPanel();
    }
  }

  init();
})();
