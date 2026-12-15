globalThis.FapSwitcherStyles = `
  :host {
    all: initial;
    color-scheme: light dark;

    --ground: #f3f5fb;
    --surface: #ffffff;
    --sunken: #f7f9fd;
    --line: #dfe5f0;
    --ink: #162344;
    --ink-soft: #586682;
    --action: #454bd6;
    --action-ink: #ffffff;
    --action-tint: #edf0ff;
    --ok: #08765b;
    --ok-tint: #e3f4ea;
    --warn: #8a5a00;
    --warn-tint: #fdf1d7;
    --bad: #b3261e;
    --bad-tint: #fce9e7;
  }
  @media (prefers-color-scheme: dark) {
    :host {
      --ground: #10151d;
      --surface: #19202b;
      --sunken: #141a23;
      --line: #313c4d;
      --ink: #e8edf4;
      --ink-soft: #a3b0c2;
      --action: #8bb2ff;
      --action-ink: #0d1726;
      --action-tint: #22314d;
      --ok: #74d39c;
      --ok-tint: #183325;
      --warn: #f0c266;
      --warn-tint: #352a13;
      --bad: #ff9d94;
      --bad-tint: #3f1f1e;
    }
  }

  * { box-sizing: border-box; }
  button, input, select, textarea { font: inherit; color: inherit; }
  button { cursor: pointer; }
  svg {
    width: 17px; height: 17px; flex: none; fill: none; stroke: currentColor;
    stroke-width: 1.85; stroke-linecap: round; stroke-linejoin: round;
  }
  .btn, .launcher, .subject .link, .top h2, .area-title {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  }
  .btn, .chip, .option, .count, .subject { transition: box-shadow .14s; }
  button:disabled { cursor: not-allowed; opacity: 0.55; }
  h2, h3, p { margin: 0; }
  :focus-visible { outline: 2px solid var(--action); outline-offset: 2px; }

  .launcher, .panel {
    font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
    font-size: 14px;
    line-height: 1.4;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }
  .launcher {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 2147483640;
    min-height: 44px;
    padding: 0 20px;
    border: 0;
    border-radius: 22px;
    background: var(--action);
    color: var(--action-ink);
    font-weight: 600;
    box-shadow: 0 4px 14px rgb(10 25 50 / 0.28);
  }

  .panel {
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 0;
    border: 0;
    background: var(--ground);
    overflow: hidden;
  }
  .panel[open] {
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr);
  }

  /* Buttons and fields */
  .btn {
    min-height: 36px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
    font-weight: 600;
    white-space: nowrap;
  }
  .btn:hover:not(:disabled) { border-color: var(--ink-soft); }
  .btn.primary {
    background: var(--action);
    border-color: var(--action);
    color: var(--action-ink);
  }
  .btn.primary:hover:not(:disabled) { filter: brightness(0.92); }
  .link {
    min-height: 32px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--action);
    font-weight: 600;
    text-align: left;
  }
  .link:hover { text-decoration: underline; }
  .field {
    min-height: 36px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    cursor: pointer;
  }
  .check input { width: 16px; height: 16px; margin: 0; accent-color: var(--action); }

  /* Top bar */
  .top {
    position: relative;
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 14px 20px;
    background: #152044;
    color: white;
    color-scheme: dark;
  }
  .top h2 { font-size: 20px; letter-spacing: -.5px; margin-right: 12px; }
  .top h2 svg { width: 36px; height: 36px; padding: 7px; border-radius: 11px; background: #6066f4; }
  .top > .btn, .top > .field {
    background: #ffffff0e; border-color: #ffffff30; font-size: 13px;
  }
  .top > select.field {
    background: #29365c; color: white; border-color: #576486; cursor: pointer;
    width: 168px; max-width: 28vw; height: 36px; font-weight: 600; white-space: nowrap; text-overflow: ellipsis;
  }
  .top > select.field:hover { border-color: #a6b7ff; }
  .top > select option { color: var(--ink); background: var(--surface); }
  @supports (appearance: base-select) {
    .top > select, .top > select::picker(select) { appearance: base-select; }
    .top > select.field { align-items: center; gap: 12px; padding: 0 12px; }
    .top > select > button { min-width: 0; overflow: hidden; }
    .top selectedcontent { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .top > select::picker-icon { color: #cdd7ff; font-size: 11px; }
    .top > select::picker(select) {
      box-sizing: border-box; width: max(168px, anchor-size(width)); max-width: 90vw; max-height: 50dvh;
      margin-block: 6px; padding: 5px; border: 1px solid var(--line); border-radius: 12px;
      background: var(--surface); box-shadow: 0 8px 26px #07143329;
    }
    .top > select option { padding: 10px; border-radius: 7px; font: 500 14px system-ui; white-space: normal; overflow-wrap: anywhere; outline-offset: -2px; }
    .top > select option:hover, .top > select option:focus-visible { background: var(--sunken); }
    .top > select option:checked { color: var(--action); background: var(--action-tint); }
  }
  .top > .btn:hover:not(:disabled), .top > .btn[aria-expanded=true] { background: #ffffff24; border-color: #ffffff50; }
  .top > .close { border: 0; background: none; padding: 0 9px; }
  .close svg { width: 20px; height: 20px; }
  .top .settings { color: var(--ink); color-scheme: light dark; }
  .top > :focus-visible { outline-color: white; }
  .top .updated { flex: 1; color: #c2cce7; font-size: 12px; }

  .settings {
    position: absolute;
    top: calc(100% + 6px);
    right: 16px;
    width: min(420px, calc(100vw - 32px));
    max-height: calc(100dvh - 90px);
    overflow: auto;
    display: grid;
    gap: 14px;
    padding: 16px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 12px;
    box-shadow: 0 12px 32px rgb(10 25 50 / 0.24);
  }
  .settings[hidden] { display: none; }
  .settings .row { display: grid; gap: 4px; }
  .settings .row > span { font-weight: 600; }
  .settings textarea { min-height: 76px; padding: 8px 10px; resize: vertical; }
  .hint { color: var(--ink-soft); font-size: 13px; }
  .log {
    max-height: 150px;
    overflow: auto;
    display: grid;
    gap: 4px;
    font-size: 12px;
    color: var(--ink-soft);
  }
  .log .error { color: var(--bad); }
  .log .success { color: var(--ok); }
  .log .warning { color: var(--warn); }

  /* Result of the last action */
  .notice {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--line);
  }
  .notice p { flex: 1; }
  .notice b { margin-right: 6px; }
  .notice.success { background: var(--ok-tint); color: var(--ok); }
  .notice.error { background: var(--bad-tint); color: var(--bad); }
  .notice.warning { background: var(--warn-tint); color: var(--warn); }
  .notice .link { color: inherit; text-decoration: underline; }

  /* Three working areas: subject, week, classes */
  .body {
    min-height: 0;
    display: grid;
    grid-template-columns: clamp(224px, 18vw, 284px) minmax(0, 1fr) clamp(356px, 28vw, 430px);
  }
  .subjects, .week, .options { min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
  .subjects { padding: 20px 12px; border-right: 1px solid var(--line); background: var(--surface); }
  .week { padding: 20px; }
  .options {
    display: grid;
    grid-template-rows: auto auto auto minmax(0, 1fr);
    overflow: hidden;
    background: var(--surface);
    border-left: 1px solid var(--line);
  }
  .area-title { font-size: 17px; }
  .area-title span, .options-head .hint, .subject-open {
    padding: 3px 8px; font-size: 12px; font-weight: 600;
    border-radius: 20px; background: var(--action-tint); color: var(--action);
  }
  .subjects .area-title { padding: 0 8px 16px; }

  .subject-list { display: grid; gap: 6px; }
  .subject {
    display: grid;
    border: 1px solid transparent;
    border-radius: 10px;
  }
  .subject.on { background: var(--action-tint); border-color: color-mix(in srgb, var(--action) 42%, var(--line)); }
  .subject-main {
    min-width: 0; overflow-wrap: anywhere;
    display: grid;
    gap: 5px;
    padding: 12px;
    border: 0;
    border-radius: 10px;
    background: none;
    text-align: left;
  }
  .subject:not(.on):hover { background: var(--sunken); }
  .subject-head { display: flex; align-items: center; gap: 8px; }
  .swatch { width: 10px; height: 10px; border-radius: 3px; background: var(--c); flex: none; }
  .subject-code { flex: 1; font-size: 15px; font-weight: 700; }
  .subject-open { justify-self: start; white-space: nowrap; background: var(--sunken); color: var(--ink-soft); }
  .on .subject-open { color: var(--action); background: var(--surface); }
  .subject-name { font-size: 12px; color: var(--ink-soft); }
  .subject-now { font-size: 12px; font-weight: 500; }
  .subject-now.none { color: var(--ink-soft); }
  .subject-now.wait { color: var(--warn); }
  .subject.locked .subject-main { cursor: default; }
  .subject.locked svg { width: 14px; height: 14px; color: var(--ink-soft); }
  .subject .link { margin: 0 12px 10px; font-size: 13px; justify-content: start; }

  /* Week */
  .week-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    min-height: 40px;
    margin-bottom: 18px;
  }
  .week-head > div { flex: 1; }
  .week-head p.preview { color: var(--action); font-weight: 600; }
  .week-head p.preview.bad { color: var(--bad); }
  .week-head p.preview.warn { color: var(--warn); }
  .week-head p.preview.good { color: var(--ok); }
  .sync { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px; margin: -8px 0 12px; font-size: 13px; color: var(--ink-soft); }
  .sync.bad { color: var(--bad); }
  .sync.warn { color: var(--warn); }
  .view-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-bottom: 12px; }
  .view-bar .chip { display: inline-flex; align-items: center; background: var(--surface); }
  .view-bar .chip svg { width: 14px; height: 14px; }
  .view-week { padding: 0 6px; font-size: 13px; font-weight: 600; }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 12px; font-size: 12px; color: var(--ink-soft); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .legend .block { --c: var(--action); width: 18px; height: 12px; padding: 0; border-radius: 3px; }
  .week-head .btn:not(.primary) { color: var(--action); font-size: 13px; }
  .week-head h3 { font-size: 21px; letter-spacing: -.6px; margin-bottom: 4px; font-weight: 700; }
  .week-head p { flex: 1 1 220px; color: var(--ink-soft); font-size: 13px; }
  .week-head.editing {
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--action-tint);
  }
  .week-head.editing p { color: var(--ink); }
  .week-head .field { width: 130px; }

  .calendar { overflow: auto; border: 1px solid var(--line); border-radius: 15px; box-shadow: 0 4px 14px #172b5907; }
  table {
    color: var(--ink);
    font: inherit;
    width: 100%;
    table-layout: fixed;
    border-collapse: separate;
    border-spacing: 0;
    background: var(--surface);
  }
  th, td { border-bottom: 1px solid var(--line); border-right: 1px solid var(--line); }
  tr > :last-child { border-right: 0; }
  tbody tr:last-child > * { border-bottom: 0; }
  thead th { padding: 14px 4px; font-size: 14px; font-weight: 700; background: var(--sunken); }
  .slot-col { width: 84px; color: var(--ink-soft); }
  tbody th {
    padding: 14px 2px;
    font-size: 13px;
    font-weight: 700;
    vertical-align: top;
    background: var(--sunken);
  }
  thead th small { display: block; font-size: 11px; font-weight: 400; color: var(--ink-soft); }
  tbody th small { display: block; font-size: 11px; font-weight: 400; color: var(--ink-soft); }
  td { height: 100px; padding: 5px; vertical-align: top; }
  .cell { display: flex; flex-direction: column; gap: 4px; min-height: clamp(98px, 15vh, 155px); }

  .block {
    padding: 7px 8px;
    border-radius: 7px;
    background: color-mix(in srgb, var(--c) 14%, var(--surface));
    box-shadow: inset 3px 0 0 var(--c);
    font-size: 12px;
    overflow: hidden;
  }
  .block b, .block span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .block b { font-size: 13px; }
  .block:has(+ .incoming), .block + .incoming { padding-block: 3px; line-height: 1.2; }
  .block.leaving { opacity: 0.55; text-decoration: line-through; }
  .block.incoming {
    background: var(--action);
    color: var(--action-ink);
    box-shadow: none;
  }
  .block.incoming.clash { background: var(--bad-tint); color: var(--bad); box-shadow: inset 0 0 0 2px var(--bad); }
  .block.incoming.maybe { background: var(--warn-tint); color: var(--warn); box-shadow: inset 0 0 0 2px var(--warn); }
  .block.incoming.hover:not(.clash, .maybe) { background: var(--action-tint); color: var(--action); box-shadow: inset 0 0 0 2px var(--action); }
  .block[role="button"] { cursor: pointer; }
  .block .when { font-size: 11px; opacity: 0.8; }
  .block.open { overflow: visible; }
  .block.open span { white-space: normal; }
  .block .more { font-size: 11px; }
  .block.busy {
    background: repeating-linear-gradient(135deg, var(--sunken) 0 6px, var(--line) 6px 8px);
    box-shadow: inset 3px 0 0 var(--ink-soft);
  }
  .block.pending { background: none; box-shadow: none; outline: 2px dashed var(--c); outline-offset: -2px; }

  .count {
    margin-top: auto;
    min-height: 32px;
    border: 1px solid transparent;
    border-radius: 7px;
    background: var(--action-tint);
    color: var(--action);
    font-size: 12px;
    font-weight: 600;
  }
  .count:hover { background: var(--action-tint); border-color: var(--action); }
  .count.on { background: var(--action); color: var(--action-ink); }

  .pick {
    flex: 1;
    display: grid;
    place-items: center;
    padding: 4px;
    border: 1px dashed var(--line);
    border-radius: 7px;
    background: none;
    color: var(--ink-soft);
    font-size: 12px;
  }
  .pick:hover { border-color: var(--action); background: var(--action-tint); }
  .pick.on {
    border: 0;
    background: var(--action);
    color: var(--action-ink);
    font-weight: 700;
  }

  /* Classes */
  .options-head {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 20px 18px 14px;
  }
  .options-head h3 { flex: 1; font-size: 17px; font-weight: 700; }
  .options-search { position: relative; padding: 0 16px 14px; }
  .options-search svg { position: absolute; left: 28px; top: 12px; color: var(--ink-soft); pointer-events: none; }
  .options-search .field { width: 100%; padding-left: 37px; background: var(--sunken); min-height: 41px; font-size: 13px; }
  .filter-row > span { min-width: 68px; color: var(--ink-soft); }
  .filter-row .chip { min-width: 34px; padding: 0 8px; }
  .filters { display: grid; gap: 8px; padding: 0 16px 10px; border-bottom: 1px solid var(--line); }
  .filter-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; font-size: 13px; }
  .chips { display: flex; flex-wrap: wrap; gap: 4px; }
  .chip {
    min-width: 38px;
    min-height: 32px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: none;
    font-size: 13px;
  }
  .chip:hover { border-color: var(--ink-soft); }
  .chip[aria-pressed="true"] {
    border-color: var(--action);
    background: var(--action-tint);
    color: var(--action);
    font-weight: 600;
  }

  .list { overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; background: var(--sunken); padding: 14px 16px 24px; display: grid; gap: 10px; align-content: start; }
  .option {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
  }
  .option:hover { border-color: var(--action); box-shadow: 0 3px 12px #172b5910; }
  .option.on { border-color: var(--action); box-shadow: 0 0 0 1px var(--action); }
  .option.full { background: var(--sunken); }
  .option-main {
    display: grid;
    gap: 5px;
    padding: 13px 4px 13px 14px;
    border: 0;
    border-radius: 10px;
    background: none;
    text-align: left;
  }
  .option-name { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; font-size: 15px; font-weight: 700; }
  .option-name small { font-size: 12px; font-weight: 600; color: var(--ink-soft); }
  .size {
    display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 6px;
    background: var(--sunken); color: var(--ink-soft); font-size: 12px; font-weight: 600; white-space: nowrap;
  }
  .size svg { width: 13px; height: 13px; }
  .option-note { font-size: 12px; color: var(--ink-soft); }
  .option-note.bad { color: var(--bad); font-weight: 600; }
  .option-note.good { color: var(--ok); font-weight: 600; }
  .option-note.warn { color: var(--warn); font-weight: 600; }
  .session-summary { font-size: 13px; }
  .option-note.good::before, .option-note.bad::before, .option-note.warn::before { content: ""; display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: currentColor; margin: 0 6px 2px 0; }
  .option > .btn { align-self: center; margin: 10px 12px 10px 4px; font-size: 13px; padding: 0 10px; gap: 5px; }
  .option > .btn:not(.primary) { background: var(--action-tint); border-color: transparent; color: var(--action); }
  .option > .btn:hover:not(:disabled) { background: var(--action); color: var(--action-ink); }
  .option-more {
    grid-column: 1 / -1;
    display: grid;
    gap: 8px;
    margin: 0 12px;
    padding: 8px 0 12px;
    border-top: 1px solid var(--line);
    font-size: 13px;
  }
  .option-more ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
  .option-more li { display: grid; gap: 1px; }
  .option-more li span { color: var(--ink-soft); font-size: 12px; }
  .option-more .actions { display: flex; gap: 8px; margin-top: 2px; }
  .confirm-title { font-size: 14px; font-weight: 700; }

  .empty { padding: 24px 12px; display: grid; gap: 10px; justify-items: center; text-align: center; color: var(--ink-soft); }

  /* Tablet / small laptop window: subjects become a strip on top */
  @media (max-width: 1120px) {
    .body {
      grid-template-columns: minmax(0, 1fr) 340px;
      grid-template-rows: auto minmax(0, 1fr);
    }
    .subjects { grid-column: 1 / -1; padding: 10px 12px; border-right: 0; border-bottom: 1px solid var(--line); }
    .subjects .area-title { display: none; }
    .subject-list { grid-auto-flow: column; grid-auto-columns: 210px; justify-content: start; }
    .subject-name { display: none; }
    .week { padding: 12px; }
    .slot-col { width: 60px; }
  }
  @media (max-width: 1250px) {
    .week { padding: 14px; }
    .week-head:not(.editing) .btn { display: none; }
    .filter-row { gap: 4px 7px; }
    .filter-row .chip { min-width: 31px; padding: 0 6px; }
    .slot-col { width: 64px; }
    .block { padding: 6px; }
  }
  @media (max-width: 820px) {
    .body { display: block; overflow: auto; }
    .week, .options, .list { overflow: visible; }
    .options { display: block; border-left: 0; border-top: 1px solid var(--line); }
    .week { padding: 10px 8px; }
    .slot-col { width: 50px; }
    tbody th { padding: 6px 2px; font-size: 12px; }
    tbody th small { font-size: 10px; }
    td { height: 72px; padding: 2px; }
    .cell { min-height: 68px; }
    .block { padding: 4px 5px; font-size: 11px; }
    .block b { font-size: 11px; }
    .count { font-size: 11px; padding: 0; }
    .top { gap: 6px; padding: 10px; }
    .top h2 { margin: 0 auto 0 0; font-size: 17px; }
    .top h2 svg { width: 30px; height: 30px; padding: 6px; }
    .top > .btn { width: 34px; padding: 0; }
    .top > .btn span, .top .updated { display: none; }
    .top > select.field { padding: 0 6px; gap: 5px; width: 132px; max-width: min(36vw, calc(100vw - 237px)); }
    .week-head { margin: 4px 4px 12px; }
    .week-head h3 { font-size: 18px; }
    .subject-main {
    min-width: 0; overflow-wrap: anywhere; padding: 8px 10px; gap: 2px; }
    .subject .link { margin: 0 10px 6px; }
    .subject-list { grid-auto-columns: 200px; }
    table { min-width: 504px; }
    tr > th:first-child { position: sticky; left: 0; z-index: 1; }
    thead th { padding: 9px 2px; font-size: 12px; }
    .calendar { border-radius: 10px; }
  }
  @media (max-width: 374px) {
    .top h2 svg { display: none; }
    .top > select.field { max-width: calc(100vw - 190px); }
    .top { gap: 4px; padding: 6px; }
  }
`;
