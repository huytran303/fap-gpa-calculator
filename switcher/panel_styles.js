globalThis.FapSwitcherStyles = `
  :host {
    all: initial;
    color-scheme: light dark;

    --ground: #eef1f5;
    --surface: #ffffff;
    --sunken: #f6f8fa;
    --line: #d5dbe3;
    --ink: #18212f;
    --ink-soft: #566377;
    --action: #1a56c4;
    --action-ink: #ffffff;
    --action-tint: #e6eefc;
    --ok: #1c7a46;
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
    padding: 10px 16px;
    background: var(--surface);
    border-bottom: 1px solid var(--line);
  }
  .top h2 { font-size: 18px; font-weight: 700; }
  .top .updated { flex: 1; color: var(--ink-soft); font-size: 13px; }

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
    grid-template-columns: 240px minmax(0, 1fr) 384px;
  }
  .subjects, .week, .options { min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
  .subjects { padding: 14px 10px; border-right: 1px solid var(--line); background: var(--sunken); }
  .week { padding: 14px 16px; }
  .options {
    display: grid;
    grid-template-rows: auto auto auto minmax(0, 1fr);
    overflow: hidden;
    background: var(--surface);
    border-left: 1px solid var(--line);
  }
  .area-title { font-size: 13px; font-weight: 600; color: var(--ink-soft); }
  .subjects .area-title { padding: 0 6px 8px; }

  .subject-list { display: grid; gap: 6px; }
  .subject {
    display: grid;
    border: 1px solid transparent;
    border-radius: 10px;
  }
  .subject.on { background: var(--surface); border-color: var(--line); }
  .subject-main {
    display: grid;
    gap: 2px;
    padding: 8px 10px;
    border: 0;
    border-radius: 10px;
    background: none;
    text-align: left;
  }
  .subject-main:hover { background: var(--surface); }
  .subject-head { display: flex; align-items: center; gap: 8px; }
  .swatch { width: 10px; height: 10px; border-radius: 3px; background: var(--c); flex: none; }
  .subject-code { flex: 1; font-size: 15px; font-weight: 700; }
  .subject-open { font-size: 12px; color: var(--ink-soft); }
  .subject-name { font-size: 12px; color: var(--ink-soft); }
  .subject-now { font-size: 13px; }
  .subject-now.none { color: var(--ink-soft); }
  .subject .link { padding: 0 10px 4px; }

  /* Week */
  .week-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    min-height: 40px;
    margin-bottom: 10px;
  }
  .week-head h3 { font-size: 16px; font-weight: 700; }
  .week-head p { flex: 1 1 220px; color: var(--ink-soft); font-size: 13px; }
  .week-head.editing {
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--action-tint);
  }
  .week-head.editing p { color: var(--ink); }
  .week-head .field { width: 130px; }

  table {
    width: 100%;
    table-layout: fixed;
    border-collapse: separate;
    border-spacing: 0;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
    overflow: hidden;
  }
  th, td { border-bottom: 1px solid var(--line); border-right: 1px solid var(--line); }
  tr > :last-child { border-right: 0; }
  tbody tr:last-child > * { border-bottom: 0; }
  thead th { padding: 8px 4px; font-size: 14px; font-weight: 700; background: var(--sunken); }
  .slot-col { width: 76px; }
  tbody th {
    padding: 8px 4px;
    font-size: 13px;
    font-weight: 700;
    vertical-align: top;
    background: var(--sunken);
  }
  tbody th small { display: block; font-size: 11px; font-weight: 400; color: var(--ink-soft); }
  td { height: 96px; padding: 4px; vertical-align: top; }
  .cell { display: flex; flex-direction: column; gap: 4px; min-height: 88px; }

  .block {
    padding: 5px 7px;
    border-radius: 7px;
    background: color-mix(in srgb, var(--c) 20%, var(--surface));
    box-shadow: inset 3px 0 0 var(--c);
    font-size: 12px;
    overflow: hidden;
  }
  .block b, .block span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .block b { font-size: 13px; }
  .block.leaving { opacity: 0.55; text-decoration: line-through; }
  .block.incoming {
    background: var(--action);
    color: var(--action-ink);
    box-shadow: none;
  }
  .block.incoming.clash { background: var(--bad-tint); color: var(--bad); box-shadow: inset 0 0 0 2px var(--bad); }

  .count {
    margin-top: auto;
    min-height: 32px;
    border: 1px dashed var(--line);
    border-radius: 7px;
    background: none;
    color: var(--action);
    font-size: 12px;
    font-weight: 600;
  }
  .count:hover { background: var(--action-tint); border-color: var(--action); }
  .count.on { background: var(--action-tint); border: 1px solid var(--action); }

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
    padding: 14px 16px 8px;
  }
  .options-head h3 { flex: 1; font-size: 16px; font-weight: 700; }
  .options-search { padding: 0 16px 8px; }
  .options-search .field { width: 100%; }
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

  .list { overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; padding: 10px 12px 24px; display: grid; gap: 8px; align-content: start; }
  .option {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
  }
  .option:hover { border-color: var(--ink-soft); }
  .option.on { border-color: var(--action); box-shadow: 0 0 0 1px var(--action); }
  .option.full { background: var(--sunken); }
  .option-main {
    display: grid;
    gap: 2px;
    padding: 9px 6px 9px 12px;
    border: 0;
    border-radius: 10px;
    background: none;
    text-align: left;
  }
  .option-name { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; font-size: 15px; font-weight: 700; }
  .option-name small { font-size: 12px; font-weight: 600; color: var(--ink-soft); }
  .option-note { font-size: 12px; color: var(--ink-soft); }
  .option-note.bad { color: var(--bad); font-weight: 600; }
  .option-note.good { color: var(--ok); font-weight: 600; }
  .option > .btn { margin: 9px 10px 9px 4px; }
  .option-more {
    grid-column: 1 / -1;
    display: grid;
    gap: 8px;
    margin: 0 12px;
    padding: 8px 0 12px;
    border-top: 1px solid var(--line);
    font-size: 13px;
  }
  .option-more ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 2px; }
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
    .top .updated { flex-basis: 100%; order: 9; }
  }
`;
