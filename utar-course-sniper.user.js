// ==UserScript==
// @name         UTAR Course Registration Sniper (V1.9)
// @namespace    utar-course-sniper
// @version      1.9.0
// @description  Fast, semi-automated UTAR course registration helper (shows course titles, drag-and-drop reorder, draggable viewport-safe HUD, auto-dock top-right on Hide)
// @match        https://unitreg.utar.edu.my/portal/courseRegStu/*
// @match        http://unitreg.utar.edu.my/portal/courseRegStu/*
// @exclude      https://unitreg.utar.edu.my/portal/courseRegStu/login.jsp*
// @exclude      http://unitreg.utar.edu.my/portal/courseRegStu/login.jsp*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function () {
  'use strict';

  // =========================================================================
  // 1. Default Configuration (Edit timetable directly in the floating panel)
  // =========================================================================

  // true = Dry Run mode (selects & highlights slots only, never clicks Add)
  // false = Live mode (selects slots and clicks Add automatically)
  const DRY_RUN = false;

  const DEFAULT_RAW_TIMETABLE = `
UKMM1043
Basic Economics, Accounting & Management
    L(1) - KB213 [Physical]
    -
    -

UECS3599
Project
    -
    -
    P(2) - To be arranged [Physical]

UECS2233
Electronic Commerce
    L(1) - KB204 [Physical]
    -
    P(2) - KB607 [Physical]

UECS2023
Multimedia Technology
    L(1) - KB208 [Physical]
    -
    P(1) - KB606 [Physical]
`.trim();

  const SELECTORS = {
    registerCourseSelector: '',
    registerCourseTexts: ['Register Course'],
    courseInputSelector: '',
    viewButtonSelector: '',
    viewButtonTexts: ['View', 'Search'],
    addButtonSelector: '',
    addButtonTexts: ['Add', 'Submit'],
  };

  const STORAGE_KEY = 'UTAR_SNIPER_STATE_V1';
  const TIMETABLE_STORAGE_KEY = 'UTAR_SNIPER_TIMETABLE_V1';
  const HIDDEN_STORAGE_KEY = 'UTAR_SNIPER_HIDDEN_V1';
  const POS_STORAGE_KEY = 'UTAR_SNIPER_POS_V1';
  const PANEL_ID = 'utar-sniper-panel';
  const STYLE_ID = 'utar-sniper-styles';
  const AJAX_DEBOUNCE_MS = 40;
  const VIEWPORT_MARGIN = 12;
  const RESET_ARM_MS = 3000;

  // =========================================================================
  // 2. Pure Core Logic (Testable in Node.js)
  // =========================================================================

  const COURSE_CODE_RE = /^\s*([A-Z]{2,5}\d{4,5}[A-Z]?)(?:\s|$|-)/;
  const SLOT_RE = /\b([LTP])\s*\(\s*(\d+)\s*\)/gi;

  function cleanCourseName(text) {
    return String(text || '')
      .replace(/\s*\[\d+(?:\.\d+)?\]\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function hasSlotPattern(text) {
    SLOT_RE.lastIndex = 0;
    return SLOT_RE.test(String(text || ''));
  }

  function analyzeTimetableText(rawText) {
    const rawCourses = [];
    let current = null;

    for (const rawLine of String(rawText || '').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) {
        if (current) current.rawLines.push(rawLine);
        continue;
      }

      const codeMatch = line.match(COURSE_CODE_RE);
      if (codeMatch) {
        const code = codeMatch[1].toUpperCase();
        const inlineRest = line
          .slice(codeMatch[1].length)
          .replace(/^[\s\-–—:]+/, '')
          .trim();
        const inlineName =
          inlineRest && inlineRest !== '-' && !hasSlotPattern(inlineRest)
            ? cleanCourseName(inlineRest)
            : '';
        current = {
          code,
          name: inlineName,
          slots: [],
          rawLines: [rawLine],
        };
        rawCourses.push(current);
        continue;
      }

      if (!current) continue;
      current.rawLines.push(rawLine);
      if (line === '-') continue;

      SLOT_RE.lastIndex = 0;
      let slotMatch;
      let matchedSlot = false;
      while ((slotMatch = SLOT_RE.exec(line)) !== null) {
        matchedSlot = true;
        const type = slotMatch[1].toUpperCase();
        const group = slotMatch[2];
        if (!current.slots.some((s) => s.type === type && s.group === group)) {
          current.slots.push({ type, group });
        }
      }

      if (!matchedSlot && !current.name && current.slots.length === 0) {
        current.name = cleanCourseName(line);
      }
    }

    const courses = [];
    const emptyCodeCourses = [];
    let slotCount = 0;

    for (const c of rawCourses) {
      if (c.slots.length === 0) {
        emptyCodeCourses.push(c.code);
        continue;
      }
      const trimmed = [...c.rawLines];
      while (trimmed.length > 0 && !trimmed[trimmed.length - 1].trim()) {
        trimmed.pop();
      }
      slotCount += c.slots.length;
      courses.push({
        code: c.code,
        name: c.name,
        slots: c.slots,
        rawBlock: trimmed.join('\n'),
      });
    }

    return { courses, slotCount, emptyCodeCourses };
  }

  function parseTimetableText(rawText) {
    return analyzeTimetableText(rawText).courses;
  }

  function computeDropTargetIndex(fromIndex, hoverIndex, insertAfter, length) {
    if (length <= 1) return 0;
    const rawSlot = insertAfter ? hoverIndex + 1 : hoverIndex;
    const adjusted = fromIndex < rawSlot ? rawSlot - 1 : rawSlot;
    return Math.min(Math.max(0, adjusted), length - 1);
  }

  function reorderItems(list, fromIndex, toIndex) {
    if (
      !Array.isArray(list) ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= list.length ||
      toIndex >= list.length ||
      fromIndex === toIndex
    ) {
      return Array.isArray(list) ? [...list] : [];
    }
    const next = [...list];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    return next;
  }

  function getDirectTableRows(table) {
    if (table.rows && table.rows.length > 0) return Array.from(table.rows);
    return Array.from(table.querySelectorAll('tr')).filter(
      (tr) => !tr.closest || tr.closest('table') === table
    );
  }

  function getDirectRowCells(row) {
    if (row.cells && row.cells.length > 0) return Array.from(row.cells);
    return Array.from(row.querySelectorAll('th, td')).filter(
      (cell) => !cell.closest || cell.closest('tr') === row
    );
  }

  function expandRowCells(row) {
    const expanded = [];
    for (const cell of getDirectRowCells(row)) {
      const span = Math.max(1, Number(cell.colSpan || 1));
      for (let i = 0; i < span; i++) expanded.push(cell);
    }
    return expanded;
  }

  function detectHeaderIndices(rows) {
    for (let r = 0; r < rows.length; r++) {
      const cells = expandRowCells(rows[r]);
      let typeCol = -1;
      let groupCol = -1;
      let availCol = -1;
      for (let c = 0; c < cells.length; c++) {
        const text = (cells[c].textContent || '').trim().toUpperCase();
        if (text === 'TYPE' && typeCol === -1) typeCol = c;
        else if (text === 'GROUP' && groupCol === -1) groupCol = c;
        else if ((text === 'AVAIL' || text === 'AVAILABLE') && availCol === -1) availCol = c;
      }
      if (typeCol !== -1 && groupCol !== -1) {
        return {
          headerRowIndex: r,
          typeCol,
          groupCol,
          availCol,
          totalCols: cells.length,
        };
      }
    }
    return null;
  }

  function extractSectionCourseCode(row) {
    const rawCells = getDirectRowCells(row);
    if (rawCells.length === 0) return null;

    const sub3 = rawCells.find((c) =>
      String(c.className || '').includes('normalTbl-sub3header')
    );
    const targetCell = sub3 || (rawCells.length <= 2 ? rawCells[0] : null);
    if (!targetCell) return null;

    const firstLine = String(targetCell.textContent || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    if (!firstLine) return null;

    const match = firstLine.match(COURSE_CODE_RE);
    return match ? match[1].toUpperCase() : null;
  }

  function isUsableChoiceInput(input) {
    if (!input || input.disabled) return false;
    const type = (input.type || '').toLowerCase();
    if (type !== 'checkbox' && type !== 'radio') return false;
    const meta = (input.name || '') + ' ' + (input.id || '');
    return !/(drop|del|remove)/i.test(meta);
  }

  function isLikelyDropTable(table) {
    const btns = Array.from(
      table.querySelectorAll('input[type="submit"], input[type="button"], button')
    );
    const labels = btns.map((b) =>
      String(b.value || b.textContent || '').trim().toLowerCase()
    );
    const hasDrop = labels.some((l) => l === 'drop' || l.includes('drop course'));
    const hasAdd = labels.some((l) => l === 'add' || l === 'submit');
    return hasDrop && !hasAdd;
  }

  function findCandidateTables(root, previewOnly) {
    if (!root || !root.querySelectorAll) return [];
    return Array.from(root.querySelectorAll('table')).filter((t) => {
      if (t.closest && t.closest('#' + PANEL_ID)) return false;
      if (
        t.parentElement &&
        t.parentElement.closest &&
        t.parentElement.closest('td.normalTbl-sub3header')
      ) {
        return false;
      }
      if (!previewOnly && isLikelyDropTable(t)) return false;
      return true;
    });
  }

  function detectUnavailableHint(row, cells, availCol) {
    if (availCol !== -1 && cells[availCol]) {
      const availText = (cells[availCol].textContent || '').trim();
      if (availText !== '' && Number(availText) <= 0) return '0 avail';
    }
    if (/\b(full|closed|no\s*slot)\b/i.test(row.textContent || '')) {
      return 'full/closed';
    }
    return 'full';
  }

  function scanTableSlots(table, targetCode, slots, previewOnly) {
    const rows = getDirectTableRows(table);
    const header = detectHeaderIndices(rows);
    if (!header) return null;

    let hasSectionHeaders = false;
    for (let i = header.headerRowIndex + 1; i < rows.length; i++) {
      if (extractSectionCourseCode(rows[i])) {
        hasSectionHeaders = true;
        break;
      }
    }

    const wantedKeys = new Set(slots.map((s) => `${s.type}:${s.group}`));
    const slotHits = new Map();
    const seenReasons = new Map();
    let currentSection = null;

    for (let i = header.headerRowIndex + 1; i < rows.length; i++) {
      const row = rows[i];
      const sectionCode = extractSectionCourseCode(row);
      if (sectionCode) {
        currentSection = sectionCode;
        continue;
      }
      if (hasSectionHeaders && currentSection !== targetCode) continue;

      const cells = expandRowCells(row);
      if (cells.length <= Math.max(header.typeCol, header.groupCol)) continue;

      const rowType = (cells[header.typeCol].textContent || '').trim().toUpperCase();
      if (rowType !== 'L' && rowType !== 'T' && rowType !== 'P') continue;

      const rowGroup = (cells[header.groupCol].textContent || '').trim().toUpperCase();
      const key = `${rowType}:${rowGroup}`;
      if (!wantedKeys.has(key) || slotHits.has(key)) continue;

      if (previewOnly) {
        slotHits.set(key, { input: null, row });
        continue;
      }

      const inputs = Array.from(
        row.querySelectorAll('input[type="checkbox"], input[type="radio"]')
      );
      const usable = inputs.find(isUsableChoiceInput);
      if (usable) {
        slotHits.set(key, { input: usable, row });
      } else if (!seenReasons.has(key)) {
        seenReasons.set(key, detectUnavailableHint(row, cells, header.availCol));
      }
    }

    return { slotHits, seenReasons };
  }

  function formatSlotGap(slots, slotHits, seenReasons) {
    return slots
      .filter((s) => !slotHits.has(`${s.type}:${s.group}`))
      .map((s) => {
        const key = `${s.type}:${s.group}`;
        const hint = seenReasons.get(key) || 'not found';
        return `${s.type}(${s.group}) (${hint})`;
      });
  }

  function matchCourseInRoot(root, courseCode, slots, options = {}) {
    const previewOnly = Boolean(options.previewOnly);
    const targetCode = String(courseCode || '').toUpperCase();
    const tables = findCandidateTables(root, previewOnly);

    let bestMissing = slots.map((s) => `${s.type}(${s.group})`);
    let bestCount = slots.length + 1;
    let foundAnyTable = false;

    for (const table of tables) {
      const scan = scanTableSlots(table, targetCode, slots, previewOnly);
      if (!scan) continue;
      foundAnyTable = true;

      const missing = formatSlotGap(slots, scan.slotHits, scan.seenReasons);
      if (missing.length === 0) {
        const matchedInputs = [];
        const matchedRows = [];
        for (const slot of slots) {
          const hit = scan.slotHits.get(`${slot.type}:${slot.group}`);
          if (hit.input) matchedInputs.push(hit.input);
          if (hit.row) matchedRows.push(hit.row);
        }
        return { ok: true, reason: '', matchedInputs, matchedRows };
      }

      if (missing.length < bestCount) {
        bestCount = missing.length;
        bestMissing = missing;
      }
    }

    const reason = !foundAnyTable
      ? 'Course slot table not found on page'
      : `Full or unavailable: ${bestMissing.join(', ')}`;

    return { ok: false, reason, matchedInputs: [], matchedRows: [] };
  }

  function createInitialState(courses) {
    return {
      running: false,
      index: 0,
      phase: 'NEED_VIEW',
      lastAlert: '',
      items: courses.map((c) => ({
        code: c.code,
        name: c.name || '',
        slots: c.slots,
        status: 'pending',
        note: '',
        attempts: 0,
      })),
    };
  }

  function markCurrentAndAdvance(state, status, note) {
    const next = JSON.parse(JSON.stringify(state));
    const item = next.items[next.index];
    if (item) {
      item.status = status;
      item.note = note || '';
      item.attempts += 1;
    }
    next.index += 1;
    next.phase = 'NEED_VIEW';
    if (next.index >= next.items.length) {
      next.running = false;
    }
    return next;
  }

  function countStateOutcomes(state) {
    let submitted = 0;
    let checked = 0;
    let manual = 0;
    for (const it of state.items || []) {
      if (it.status === 'submitted') submitted++;
      else if (it.status === 'dry_run') checked++;
      else if (it.status === 'skipped') manual++;
    }
    return { submitted, checked, manual, processed: submitted + checked + manual };
  }

  function hasAnyProgress(state) {
    if (!state) return false;
    return (
      Boolean(state.running) ||
      state.index > 0 ||
      countStateOutcomes(state).processed > 0
    );
  }

  function summarizeState(state) {
    if (state.running || !state.items.length) return '';
    const { submitted, checked, manual, processed } = countStateOutcomes(state);
    if (processed === 0) return '';

    const prefix =
      state.index >= state.items.length
        ? 'Done'
        : `Paused (${processed}/${state.items.length})`;
    const okPart =
      checked > 0 ? `${checked} checked` : `${submitted} submitted`;
    return `${prefix}: ${okPart}, ${manual} manual`;
  }

  function summarizeCompact(state) {
    const total = state.items.length;
    if (state.running) {
      const curNum = Math.min(state.index + 1, Math.max(total, 1));
      return `▶ ${curNum}/${total}`;
    }
    const { submitted, checked, manual, processed } = countStateOutcomes(state);
    if (processed === 0) return 'Sniper ▾';
    const ok = submitted + checked;
    if (manual > 0) return `Sniper · ${ok} ok, ${manual} manual ▾`;
    return `Sniper · ${ok}/${total} ok ▾`;
  }

  function computePanelPosition(
    savedPos,
    hidden,
    viewport,
    panelSize,
    margin = VIEWPORT_MARGIN
  ) {
    if (hidden || !savedPos) {
      return { docked: true, left: null, right: margin, top: margin };
    }
    const width = (panelSize && panelSize.width) || 340;
    const height = (panelSize && panelSize.height) || 160;
    const vw = (viewport && viewport.width) || 1280;
    const vh = (viewport && viewport.height) || 720;
    const maxLeft = Math.max(margin, vw - width - margin);
    const maxTop = Math.max(margin, vh - height - margin);
    return {
      docked: false,
      left: Math.min(Math.max(margin, Math.round(savedPos.left)), maxLeft),
      right: null,
      top: Math.min(Math.max(margin, Math.round(savedPos.top)), maxTop),
    };
  }

  function normalizeText(str) {
    return String(str || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function getElementLabel(el) {
    if (el.tagName === 'INPUT') return normalizeText(el.value || el.alt);
    return normalizeText(el.textContent);
  }

  function matchActionCandidate(candidates, texts, allowPartial = false) {
    const targets = texts.map(normalizeText);
    for (const t of targets) {
      const exact = candidates.find((el) => getElementLabel(el) === t);
      if (exact) return exact;
    }
    if (allowPartial) {
      for (const t of targets) {
        const partial = candidates.find((el) => getElementLabel(el).includes(t));
        if (partial) return partial;
      }
    }
    return null;
  }

  if (typeof globalThis !== 'undefined' && typeof window === 'undefined') {
    globalThis.__UTAR_SNIPER_EXPORTS__ = {
      SELECTORS,
      analyzeTimetableText,
      parseTimetableText,
      computeDropTargetIndex,
      reorderItems,
      detectHeaderIndices,
      matchCourseInRoot,
      matchActionCandidate,
      createInitialState,
      markCurrentAndAdvance,
      hasAnyProgress,
      summarizeState,
      summarizeCompact,
      computePanelPosition,
    };
    return;
  }

  // =========================================================================
  // 3. Persistence (localStorage) & DOM Adapters
  // =========================================================================

  let panelHiddenFallback = false;
  let panelPosFallback = null;

  function isPanelHidden() {
    try {
      return localStorage.getItem(HIDDEN_STORAGE_KEY) === '1';
    } catch (_) {
      return panelHiddenFallback;
    }
  }

  function setPanelHidden(hidden) {
    panelHiddenFallback = Boolean(hidden);
    try {
      localStorage.setItem(HIDDEN_STORAGE_KEY, hidden ? '1' : '0');
    } catch (_) {}
  }

  function getPanelPos() {
    try {
      const raw = localStorage.getItem(POS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        Number.isFinite(parsed.left) &&
        Number.isFinite(parsed.top)
      ) {
        return { left: parsed.left, top: parsed.top };
      }
    } catch (_) {
      return panelPosFallback;
    }
    return null;
  }

  function setPanelPos(pos) {
    panelPosFallback = pos;
    try {
      if (pos) {
        localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
      } else {
        localStorage.removeItem(POS_STORAGE_KEY);
      }
    } catch (_) {}
  }

  function getRawTimetable() {
    try {
      const saved = localStorage.getItem(TIMETABLE_STORAGE_KEY);
      if (saved && saved.trim()) return saved;
    } catch (e) {
      console.error('[UTAR Sniper] Failed to load timetable:', e);
    }
    return DEFAULT_RAW_TIMETABLE;
  }

  function setRawTimetable(text) {
    localStorage.setItem(TIMETABLE_STORAGE_KEY, String(text || '').trim());
  }

  function getActiveCourses() {
    return parseTimetableText(getRawTimetable());
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isOutsidePanel(el) {
    return Boolean(el && !el.closest('#' + PANEL_ID));
  }

  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function findActionElement(
    texts,
    customSelector,
    allowLinks = false,
    allowPartial = false
  ) {
    if (customSelector) {
      const custom = document.querySelector(customSelector);
      if (custom && isOutsidePanel(custom) && !custom.disabled) return custom;
    }

    const selector = allowLinks
      ? 'input[type="submit"], input[type="button"], input[type="image"], button, a'
      : 'input[type="submit"], input[type="button"], input[type="image"], button';

    const candidates = Array.from(document.querySelectorAll(selector)).filter(
      (el) => isOutsidePanel(el) && !el.disabled && isVisible(el)
    );

    return matchActionCandidate(candidates, texts, allowPartial);
  }

  function resolveSearchRoot(addBtn) {
    let el = addBtn ? addBtn.parentElement : null;
    while (el && el !== document.body && el !== document.documentElement) {
      const validTables = findCandidateTables(el, false).filter((t) =>
        detectHeaderIndices(getDirectTableRows(t))
      );
      if (validTables.length > 0) return el;
      el = el.parentElement;
    }
    return document.getElementById('overviewSector') || document;
  }

  function hasSlotTableOnPage(addBtn) {
    const root = resolveSearchRoot(addBtn);
    return findCandidateTables(root, false).some((t) =>
      Boolean(detectHeaderIndices(getDirectTableRows(t)))
    );
  }

  function findCourseInput(viewBtn) {
    if (SELECTORS.courseInputSelector) {
      const custom = document.querySelector(SELECTORS.courseInputSelector);
      if (custom && isOutsidePanel(custom)) return custom;
    }

    const scopes = [
      viewBtn && viewBtn.closest('tr'),
      viewBtn && viewBtn.closest('table'),
      viewBtn && viewBtn.closest('form'),
      document,
    ].filter(Boolean);

    for (const scope of scopes) {
      const inputs = Array.from(
        scope.querySelectorAll('input[type="text"], input:not([type])')
      ).filter((el) => isOutsidePanel(el) && !el.disabled && isVisible(el));

      if (inputs.length === 1) return inputs[0];

      const named = inputs.find((el) =>
        /course|subj|unit|code/i.test((el.name || '') + ' ' + (el.id || ''))
      );
      if (named) return named;

      if (scope !== document && inputs.length > 0) return inputs[0];
    }
    return null;
  }

  function checkInputReliably(input) {
    if (!input.checked) input.click();
    if (!input.checked) {
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function highlightRows(rows, color = '#d4edda') {
    for (const row of rows) {
      row.style.backgroundColor = color;
      row.style.outline = '2px solid #28a745';
    }
  }

  let domObserver = null;
  let observerDebounce = null;

  function watchForAjaxUpdate() {
    stopWatchingAjax();
    domObserver = new MutationObserver((mutations) => {
      const meaningful = mutations.some((m) => {
        const el =
          m.target && m.target.nodeType === 1
            ? m.target
            : m.target && m.target.parentElement;
        if (el && el.closest && el.closest('#' + PANEL_ID)) return false;
        return m.addedNodes.length > 0 || m.removedNodes.length > 0;
      });
      if (!meaningful) return;

      clearTimeout(observerDebounce);
      observerDebounce = setTimeout(() => {
        stopWatchingAjax();
        if (loadState().running) tick();
      }, AJAX_DEBOUNCE_MS);
    });
    domObserver.observe(document.body, { childList: true, subtree: true });
  }

  function stopWatchingAjax() {
    clearTimeout(observerDebounce);
    if (domObserver) {
      domObserver.disconnect();
      domObserver = null;
    }
  }

  const nativeAlert = window.alert.bind(window);
  const nativeConfirm = window.confirm.bind(window);
  let dialogHookActive = false;

  function setDialogHook(active) {
    if (active === dialogHookActive) return;
    dialogHookActive = active;
    if (active) {
      window.alert = (msg) => {
        console.warn('[UTAR Sniper] Captured alert:', msg);
        const st = loadState();
        st.lastAlert = String(msg || '');
        saveState(st);
      };
      window.confirm = (msg) => {
        console.warn('[UTAR Sniper] Auto-confirmed dialog:', msg);
        return true;
      };
    } else {
      window.alert = nativeAlert;
      window.confirm = nativeConfirm;
    }
  }

  // =========================================================================
  // 4. State Storage & Cross-Page State Machine
  // =========================================================================

  let editorOpen = false;
  let lastPreviewResults = null;
  let resetArmed = false;
  let resetArmTimer = null;

  function disarmReset() {
    resetArmed = false;
    clearTimeout(resetArmTimer);
    resetArmTimer = null;
  }

  function hydrateCourseNames(state) {
    if (!state || !Array.isArray(state.items)) return state;
    if (state.items.every((it) => typeof it.name === 'string')) return state;
    const nameByCode = new Map(
      getActiveCourses().map((c) => [c.code, c.name || ''])
    );
    for (const item of state.items) {
      if (typeof item.name !== 'string') {
        item.name = nameByCode.get(item.code) || '';
      }
    }
    return state;
  }

  function loadState() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.items)) {
          const untouched =
            !parsed.running &&
            parsed.index === 0 &&
            parsed.items.every((it) => it.status === 'pending');
          if (untouched) {
            const fresh = createInitialState(getActiveCourses());
            saveState(fresh);
            return fresh;
          }
          return hydrateCourseNames(parsed);
        }
      }
    } catch (e) {
      console.error('[UTAR Sniper] Failed to load state:', e);
    }
    return createInitialState(getActiveCourses());
  }

  function saveState(state) {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function isPreviewPage() {
    return location.pathname.toLowerCase().includes('masterschedulesurvey');
  }

  function handleStart() {
    disarmReset();
    editorOpen = false;
    lastPreviewResults = null;

    const st = loadState();
    const next =
      st.index >= st.items.length
        ? createInitialState(getActiveCourses())
        : st;

    next.running = true;
    next.lastAlert = '';

    if (next.phase === 'NEED_SELECT') {
      const addBtn = findActionElement(
        SELECTORS.addButtonTexts,
        SELECTORS.addButtonSelector,
        false,
        false
      );
      if (!hasSlotTableOnPage(addBtn)) {
        next.phase = 'NEED_VIEW';
      }
    }

    saveState(next);
    tick();
  }

  function handleStop() {
    disarmReset();
    stopWatchingAjax();
    const st = loadState();
    st.running = false;
    saveState(st);
    setDialogHook(false);
    renderPanel(st);
  }

  function handleResetClick() {
    const st = loadState();
    if (hasAnyProgress(st) && !resetArmed) {
      resetArmed = true;
      clearTimeout(resetArmTimer);
      resetArmTimer = setTimeout(() => {
        resetArmed = false;
        resetArmTimer = null;
        renderPanel(loadState());
      }, RESET_ARM_MS);
      renderPanel(st);
      return;
    }

    disarmReset();
    stopWatchingAjax();
    editorOpen = false;
    lastPreviewResults = null;
    const fresh = createInitialState(getActiveCourses());
    saveState(fresh);
    setDialogHook(false);
    renderPanel(fresh);
  }

  function reorderCourse(fromIndex, toIndex, focusMovedRow = false) {
    const st = loadState();
    if (st.running) return;
    const courses = getActiveCourses();
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= courses.length ||
      toIndex >= courses.length ||
      fromIndex === toIndex
    ) {
      return;
    }

    disarmReset();
    const reordered = reorderItems(courses, fromIndex, toIndex);
    setRawTimetable(reordered.map((c) => c.rawBlock).join('\n\n'));
    lastPreviewResults = null;
    const fresh = createInitialState(reordered);
    saveState(fresh);
    renderPanel(fresh);

    if (focusMovedRow) {
      const movedRow = document.querySelector(
        `#utar-sniper-list .us-row[data-course-idx="${toIndex}"]`
      );
      if (movedRow) movedRow.focus();
    }
  }

  function runPreviewCheck() {
    disarmReset();
    const courses = getActiveCourses();
    let firstRow = null;
    lastPreviewResults = courses.map((course) => {
      const res = matchCourseInRoot(document, course.code, course.slots, {
        previewOnly: true,
      });
      if (res.ok) {
        highlightRows(res.matchedRows, '#d4edda');
        if (!firstRow && res.matchedRows[0]) firstRow = res.matchedRows[0];
      }
      return {
        code: course.code,
        name: course.name || '',
        slots: course.slots,
        ok: res.ok,
        note: res.ok ? 'All slots matched' : res.reason,
      };
    });

    if (firstRow) {
      firstRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    renderPanel(loadState());
  }

  function tick() {
    stopWatchingAjax();
    const state = loadState();
    if (state.running) {
      editorOpen = false;
      disarmReset();
    }
    renderPanel(state);

    if (!state.running) {
      setDialogHook(false);
      return;
    }

    if (isPreviewPage() || state.index >= state.items.length) {
      state.running = false;
      saveState(state);
      setDialogHook(false);
      renderPanel(state);
      return;
    }

    setDialogHook(true);

    const current = state.items[state.index];
    if (current.attempts >= 1) {
      const next = markCurrentAndAdvance(
        state,
        'skipped',
        'Single-attempt limit reached'
      );
      saveState(next);
      setTimeout(tick, 0);
      return;
    }

    const viewBtn = findActionElement(
      SELECTORS.viewButtonTexts,
      SELECTORS.viewButtonSelector,
      false,
      false
    );
    const courseInput = viewBtn ? findCourseInput(viewBtn) : null;
    const addBtn = findActionElement(
      SELECTORS.addButtonTexts,
      SELECTORS.addButtonSelector,
      false,
      false
    );
    const registerCourseBtn = findActionElement(
      SELECTORS.registerCourseTexts,
      SELECTORS.registerCourseSelector,
      true,
      false
    );

    if (!(courseInput && viewBtn) && registerCourseBtn) {
      state.phase = 'NEED_VIEW';
      saveState(state);
      watchForAjaxUpdate();
      registerCourseBtn.click();
      return;
    }

    if (state.phase === 'NEED_SELECT') {
      const searchRoot = resolveSearchRoot(addBtn);
      const match = matchCourseInRoot(searchRoot, current.code, current.slots, {
        previewOnly: false,
      });

      if (!match.ok) {
        const reason = state.lastAlert
          ? `${match.reason} | Alert: ${state.lastAlert}`
          : match.reason;
        const next = markCurrentAndAdvance(state, 'skipped', reason);
        next.lastAlert = '';
        saveState(next);
        renderPanel(next);
        setTimeout(tick, 0);
        return;
      }

      match.matchedInputs.forEach(checkInputReliably);
      highlightRows(match.matchedRows, '#d4edda');

      if (DRY_RUN) {
        const next = markCurrentAndAdvance(
          state,
          'dry_run',
          'Dry Run checked (not submitted)'
        );
        next.running = false;
        saveState(next);
        setDialogHook(false);
        renderPanel(next);
        return;
      }

      if (!addBtn) {
        state.running = false;
        state.lastAlert =
          'Checkboxes selected, but Add button not found. Please submit manually!';
        saveState(state);
        setDialogHook(false);
        renderPanel(state);
        return;
      }

      const next = markCurrentAndAdvance(
        state,
        'submitted',
        'Checked & clicked Add'
      );
      next.lastAlert = '';
      saveState(next);
      renderPanel(next);
      watchForAjaxUpdate();
      addBtn.click();
      return;
    }

    if (courseInput && viewBtn) {
      courseInput.focus();
      courseInput.value = current.code;
      courseInput.dispatchEvent(new Event('input', { bubbles: true }));
      courseInput.dispatchEvent(new Event('change', { bubbles: true }));

      state.phase = 'NEED_SELECT';
      state.lastAlert = '';
      saveState(state);
      renderPanel(state);
      watchForAjaxUpdate();
      viewBtn.click();
      return;
    }

    state.running = false;
    state.lastAlert =
      'Register Course button or search input not found. Please verify registration is open!';
    saveState(state);
    setDialogHook(false);
    renderPanel(state);
  }

  // =========================================================================
  // 5. Scoped Styles, Drag/Viewport Clamping & Persistent UI Shell
  // =========================================================================

  const PANEL_STYLES = `
    #${PANEL_ID} {
      --us-bg: #16181d;
      --us-surface: #1f232b;
      --us-surface-hover: #2a303c;
      --us-border: #323846;
      --us-text: #f3f4f6;
      --us-subtext: #cbd5e1;
      --us-muted: #9ca3af;
      --us-green-bg: rgba(34, 197, 94, 0.16);
      --us-green-fg: #86efac;
      --us-green-solid: #22c55e;
      --us-amber-bg: rgba(245, 158, 11, 0.18);
      --us-amber-fg: #fcd34d;
      --us-amber-solid: #f59e0b;
      --us-red-bg: rgba(239, 68, 68, 0.18);
      --us-red-fg: #fca5a5;
      --us-red-solid: #ef4444;
      --us-blue-bg: rgba(59, 130, 246, 0.18);
      --us-blue-fg: #93c5fd;
      --us-blue-solid: #3b82f6;

      position: fixed;
      top: 12px;
      right: 12px;
      z-index: 999999;
      box-sizing: border-box;
      width: min(340px, calc(100vw - 24px));
      max-height: calc(100vh - 24px);
      display: flex;
      flex-direction: column;
      background: var(--us-bg);
      color: var(--us-text);
      border: 1px solid var(--us-border);
      border-radius: 8px;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 12px;
      line-height: 1.4;
      text-align: left;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.38);
      overflow: hidden;
    }
    #${PANEL_ID} *, #${PANEL_ID} *::before, #${PANEL_ID} *::after {
      box-sizing: border-box;
    }
    #${PANEL_ID}.us-collapsed {
      width: auto;
      max-width: calc(100vw - 24px);
    }
    #${PANEL_ID}.us-dragging {
      user-select: none;
      opacity: 0.94;
    }
    #${PANEL_ID} button {
      margin: 0;
      font: inherit;
      line-height: 1.2;
      border: 0;
      border-radius: 6px;
      cursor: pointer;
      transition: background-color 120ms ease, opacity 120ms ease;
    }
    #${PANEL_ID} button:focus-visible,
    #${PANEL_ID} textarea:focus-visible,
    #${PANEL_ID} .us-row--draggable:focus-visible {
      outline: 2px solid var(--us-blue-fg);
      outline-offset: 1px;
    }
    #${PANEL_ID} button:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
    #${PANEL_ID} .us-mini {
      display: none;
      align-items: center;
      gap: 6px;
      padding: 6px 8px;
    }
    #${PANEL_ID}.us-collapsed .us-mini {
      display: flex;
    }
    #${PANEL_ID}.us-collapsed .us-full {
      display: none;
    }
    #${PANEL_ID} .us-full {
      display: flex;
      flex-direction: column;
      min-height: 0;
      max-height: calc(100vh - 24px);
    }
    #${PANEL_ID} .us-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      background: var(--us-surface);
      border-bottom: 1px solid var(--us-border);
      cursor: grab;
      touch-action: none;
    }
    #${PANEL_ID}.us-dragging .us-header {
      cursor: grabbing;
    }
    #${PANEL_ID} .us-title {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 700;
      font-size: 12px;
      letter-spacing: 0.01em;
      white-space: nowrap;
    }
    #${PANEL_ID} .us-grip {
      color: var(--us-muted);
      font-size: 11px;
      letter-spacing: -1px;
    }
    #${PANEL_ID} .us-header-right {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    #${PANEL_ID} .us-badge {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    #${PANEL_ID} .us-badge--live {
      background: var(--us-green-bg);
      color: var(--us-green-fg);
      border: 1px solid rgba(34, 197, 94, 0.35);
    }
    #${PANEL_ID} .us-badge--dry {
      background: var(--us-amber-bg);
      color: var(--us-amber-fg);
      border: 1px solid rgba(245, 158, 11, 0.35);
    }
    #${PANEL_ID} .us-body {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 8px 12px 12px;
      min-height: 0;
      overflow-y: auto;
    }
    #${PANEL_ID} .us-summary {
      display: none;
      padding: 6px 8px;
      border-radius: 6px;
      background: var(--us-surface);
      border: 1px solid var(--us-border);
      color: var(--us-text);
      font-size: 11px;
      font-weight: 600;
    }
    #${PANEL_ID} .us-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      max-height: min(270px, 42vh);
      overflow-y: auto;
      padding: 2px 2px 2px 0;
    }
    #${PANEL_ID} .us-row {
      padding: 6px 8px;
      border-radius: 6px;
      background: var(--us-surface);
      border: 1px solid transparent;
      border-left: 3px solid var(--us-border);
      transition: background-color 120ms ease, opacity 120ms ease, box-shadow 100ms ease;
    }
    #${PANEL_ID} .us-row--draggable {
      cursor: grab;
    }
    #${PANEL_ID} .us-row--draggable:hover {
      background: var(--us-surface-hover);
    }
    #${PANEL_ID} .us-row--dragging {
      opacity: 0.42;
      cursor: grabbing;
    }
    #${PANEL_ID} .us-row--drop-before {
      box-shadow: 0 -2px 0 0 var(--us-blue-solid);
    }
    #${PANEL_ID} .us-row--drop-after {
      box-shadow: 0 2px 0 0 var(--us-blue-solid);
    }
    #${PANEL_ID} .us-row--active {
      background: var(--us-blue-bg);
      border-color: rgba(59, 130, 246, 0.35);
      border-left-color: var(--us-blue-solid);
    }
    #${PANEL_ID} .us-row--submitted {
      border-left-color: var(--us-green-solid);
    }
    #${PANEL_ID} .us-row--dry_run {
      border-left-color: var(--us-amber-solid);
    }
    #${PANEL_ID} .us-row--skipped {
      border-left-color: var(--us-red-solid);
    }
    #${PANEL_ID} .us-row-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    #${PANEL_ID} .us-row-main {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 5px;
      min-width: 0;
    }
    #${PANEL_ID} .us-row-grip {
      color: var(--us-muted);
      font-size: 11px;
      letter-spacing: -1px;
      opacity: 0.7;
      user-select: none;
    }
    #${PANEL_ID} .us-row--draggable:hover .us-row-grip {
      opacity: 1;
      color: var(--us-text);
    }
    #${PANEL_ID} .us-idx {
      color: var(--us-muted);
      font-size: 11px;
    }
    #${PANEL_ID} .us-code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-weight: 700;
      font-size: 12px;
      color: var(--us-text);
    }
    #${PANEL_ID} .us-slots {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 11px;
      color: var(--us-muted);
    }
    #${PANEL_ID} .us-name {
      margin-top: 2px;
      padding-left: 14px;
      font-size: 11px;
      color: var(--us-subtext);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #${PANEL_ID} .us-row:not(.us-row--draggable) .us-name {
      padding-left: 0;
    }
    #${PANEL_ID} .us-row-right {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    #${PANEL_ID} .us-pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 700;
      white-space: nowrap;
    }
    #${PANEL_ID} .us-pill--pending {
      background: rgba(156, 163, 175, 0.14);
      color: var(--us-muted);
    }
    #${PANEL_ID} .us-pill--running {
      background: var(--us-blue-bg);
      color: var(--us-blue-fg);
    }
    #${PANEL_ID} .us-pill--submitted {
      background: var(--us-green-bg);
      color: var(--us-green-fg);
    }
    #${PANEL_ID} .us-pill--dry_run {
      background: var(--us-amber-bg);
      color: var(--us-amber-fg);
    }
    #${PANEL_ID} .us-pill--skipped {
      background: var(--us-red-bg);
      color: var(--us-red-fg);
    }
    #${PANEL_ID} .us-note {
      margin-top: 3px;
      padding-left: 14px;
      font-size: 11px;
      color: var(--us-muted);
      word-break: break-word;
    }
    #${PANEL_ID} .us-row:not(.us-row--draggable) .us-note {
      padding-left: 0;
    }
    #${PANEL_ID} .us-row--skipped .us-note {
      color: var(--us-red-fg);
    }
    #${PANEL_ID} .us-empty {
      padding: 12px 8px;
      text-align: center;
      border-radius: 6px;
      background: var(--us-surface);
      color: var(--us-red-fg);
      font-size: 11px;
    }
    #${PANEL_ID} .us-controls {
      display: flex;
      gap: 6px;
    }
    #${PANEL_ID} .us-btn {
      padding: 6px 10px;
      font-weight: 700;
      font-size: 12px;
      white-space: nowrap;
    }
    #${PANEL_ID} .us-btn--grow {
      flex: 1;
    }
    #${PANEL_ID} .us-btn--primary {
      background: var(--us-green-solid);
      color: #09140d;
    }
    #${PANEL_ID} .us-btn--primary:hover:not(:disabled) {
      background: #4ade80;
    }
    #${PANEL_ID} .us-btn--blue {
      background: var(--us-blue-solid);
      color: #ffffff;
    }
    #${PANEL_ID} .us-btn--blue:hover:not(:disabled) {
      background: #60a5fa;
    }
    #${PANEL_ID} .us-btn--danger {
      background: var(--us-red-solid);
      color: #ffffff;
    }
    #${PANEL_ID} .us-btn--danger:hover:not(:disabled) {
      background: #f87171;
    }
    #${PANEL_ID} .us-btn--warn {
      background: var(--us-amber-solid);
      color: #16181d;
    }
    #${PANEL_ID} .us-btn--warn:hover:not(:disabled) {
      background: #fbbf24;
    }
    #${PANEL_ID} .us-btn--secondary {
      background: var(--us-surface);
      color: var(--us-text);
      border: 1px solid var(--us-border);
    }
    #${PANEL_ID} .us-btn--secondary:hover:not(:disabled) {
      background: var(--us-surface-hover);
    }
    #${PANEL_ID} .us-btn--ghost {
      padding: 3px 6px;
      background: transparent;
      color: var(--us-muted);
      font-size: 11px;
      font-weight: 600;
    }
    #${PANEL_ID} .us-btn--ghost:hover:not(:disabled) {
      background: var(--us-surface-hover);
      color: var(--us-text);
    }
    #${PANEL_ID} .us-mini-toggle {
      padding: 2px 4px;
      background: transparent;
      color: var(--us-text);
      font-weight: 700;
      font-size: 12px;
    }
    #${PANEL_ID} .us-mini-toggle--running {
      color: var(--us-green-fg);
    }
    #${PANEL_ID} .us-mini-stop {
      padding: 3px 8px;
      font-size: 11px;
      font-weight: 700;
      background: var(--us-red-solid);
      color: #ffffff;
    }
    #${PANEL_ID} .us-editor {
      display: none;
      flex-direction: column;
      gap: 6px;
      padding-top: 8px;
      border-top: 1px solid var(--us-border);
    }
    #${PANEL_ID} .us-editor.is-open {
      display: flex;
    }
    #${PANEL_ID} .us-editor-label {
      font-size: 11px;
      color: var(--us-muted);
    }
    #${PANEL_ID} .us-textarea {
      width: 100%;
      min-height: 112px;
      max-height: 28vh;
      padding: 8px;
      background: #0f1115;
      color: var(--us-text);
      border: 1px solid var(--us-border);
      border-radius: 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 11px;
      line-height: 1.45;
      resize: vertical;
    }
    #${PANEL_ID} .us-parse-status {
      font-size: 11px;
      padding: 4px 6px;
      border-radius: 4px;
    }
    #${PANEL_ID} .us-parse-status--ok {
      background: var(--us-green-bg);
      color: var(--us-green-fg);
    }
    #${PANEL_ID} .us-parse-status--warn {
      background: var(--us-amber-bg);
      color: var(--us-amber-fg);
    }
    #${PANEL_ID} .us-parse-status--err {
      background: var(--us-red-bg);
      color: var(--us-red-fg);
    }
    #${PANEL_ID} .us-alert {
      display: none;
      padding: 6px 8px;
      border-radius: 6px;
      background: var(--us-red-bg);
      border: 1px solid rgba(239, 68, 68, 0.35);
      color: var(--us-red-fg);
      font-size: 11px;
      word-break: break-word;
    }
    #${PANEL_ID} .us-hidden {
      display: none !important;
    }
  `;

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = PANEL_STYLES;
    (document.head || document.documentElement).appendChild(style);
  }

  function clampPosition(left, top, panel) {
    const pos = computePanelPosition(
      { left, top },
      false,
      { width: window.innerWidth, height: window.innerHeight },
      { width: panel.offsetWidth, height: panel.offsetHeight }
    );
    return { left: pos.left, top: pos.top };
  }

  function applyPanelPosition(panel) {
    const pos = computePanelPosition(
      getPanelPos(),
      isPanelHidden(),
      { width: window.innerWidth, height: window.innerHeight },
      { width: panel.offsetWidth, height: panel.offsetHeight }
    );
    if (pos.docked) {
      panel.style.left = 'auto';
      panel.style.right = `${pos.right}px`;
      panel.style.top = `${pos.top}px`;
      return;
    }
    panel.style.right = 'auto';
    panel.style.left = `${pos.left}px`;
    panel.style.top = `${pos.top}px`;
  }

  function attachDragBehavior(panel, handle) {
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest && e.target.closest('button')) return;

      const rect = panel.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const originLeft = rect.left;
      const originTop = rect.top;
      let moved = false;
      let lastPos = { left: originLeft, top: originTop };

      try {
        handle.setPointerCapture(e.pointerId);
      } catch (_) {}

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        moved = true;
        panel.classList.add('us-dragging');
        lastPos = clampPosition(originLeft + dx, originTop + dy, panel);
        panel.style.right = 'auto';
        panel.style.left = `${lastPos.left}px`;
        panel.style.top = `${lastPos.top}px`;
      }

      function onEnd() {
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onEnd);
        handle.removeEventListener('pointercancel', onEnd);
        panel.classList.remove('us-dragging');
        try {
          handle.releasePointerCapture(e.pointerId);
        } catch (_) {}
        if (moved) setPanelPos(lastPos);
      }

      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onEnd);
      handle.addEventListener('pointercancel', onEnd);
    });

    handle.addEventListener('dblclick', (e) => {
      if (e.target.closest && e.target.closest('button')) return;
      setPanelPos(null);
      applyPanelPosition(panel);
    });
  }

  function attachListReorderBehavior(listEl) {
    let dragFromIdx = null;
    let dropTargetIdx = null;

    function clearDropIndicators() {
      listEl
        .querySelectorAll('.us-row--drop-before, .us-row--drop-after')
        .forEach((el) => {
          el.classList.remove('us-row--drop-before', 'us-row--drop-after');
        });
    }

    function resetDragState() {
      clearDropIndicators();
      listEl.querySelectorAll('.us-row--dragging').forEach((el) => {
        el.classList.remove('us-row--dragging');
      });
      dragFromIdx = null;
      dropTargetIdx = null;
    }

    listEl.addEventListener('dragstart', (e) => {
      const row = e.target.closest && e.target.closest('.us-row--draggable[data-course-idx]');
      if (!row || loadState().running) {
        e.preventDefault();
        return;
      }
      dragFromIdx = Number(row.getAttribute('data-course-idx'));
      dropTargetIdx = dragFromIdx;
      row.classList.add('us-row--dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(dragFromIdx));
      }
    });

    listEl.addEventListener('dragover', (e) => {
      if (dragFromIdx === null) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';

      const row = e.target.closest && e.target.closest('.us-row--draggable[data-course-idx]');
      if (!row) return;

      const hoverIdx = Number(row.getAttribute('data-course-idx'));
      const rect = row.getBoundingClientRect();
      const insertAfter = e.clientY > rect.top + rect.height / 2;
      const total = listEl.querySelectorAll('.us-row--draggable[data-course-idx]').length;
      const nextTarget = computeDropTargetIndex(dragFromIdx, hoverIdx, insertAfter, total);

      clearDropIndicators();
      dropTargetIdx = nextTarget;
      if (nextTarget !== dragFromIdx) {
        row.classList.add(insertAfter ? 'us-row--drop-after' : 'us-row--drop-before');
      }
    });

    listEl.addEventListener('dragleave', (e) => {
      if (dragFromIdx === null) return;
      if (!e.relatedTarget || !listEl.contains(e.relatedTarget)) {
        clearDropIndicators();
      }
    });

    listEl.addEventListener('drop', (e) => {
      if (dragFromIdx === null) return;
      e.preventDefault();
      const from = dragFromIdx;
      const to = dropTargetIdx;
      resetDragState();
      if (to !== null && to !== from) {
        reorderCourse(from, to, false);
      }
    });

    listEl.addEventListener('dragend', resetDragState);

    listEl.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const row = e.target.closest && e.target.closest('.us-row--draggable[data-course-idx]');
      if (!row || loadState().running) return;
      e.preventDefault();
      const idx = Number(row.getAttribute('data-course-idx'));
      const delta = e.key === 'ArrowUp' ? -1 : 1;
      reorderCourse(idx, idx + delta, true);
    });
  }

  function updateEditorPreview(rawText) {
    const statusEl = document.getElementById('utar-sniper-parse-status');
    const saveBtn = document.getElementById('utar-sniper-save-tt');
    if (!statusEl) return null;

    const analysis = analyzeTimetableText(rawText);
    const { courses, slotCount, emptyCodeCourses } = analysis;

    statusEl.className = 'us-parse-status';
    if (courses.length === 0) {
      statusEl.classList.add('us-parse-status--err');
      statusEl.textContent =
        emptyCodeCourses.length > 0
          ? `✕ Missing L/T/P slots for: ${emptyCodeCourses.join(', ')}`
          : '✕ No valid course codes or L/T/P slots detected';
    } else if (emptyCodeCourses.length > 0) {
      statusEl.classList.add('us-parse-status--warn');
      statusEl.textContent = `⚠ ${courses.length} course(s) · ${slotCount} slot(s) (ignored without L/T/P: ${emptyCodeCourses.join(', ')})`;
    } else {
      statusEl.classList.add('us-parse-status--ok');
      statusEl.textContent = `✓ ${courses.length} course(s) · ${slotCount} slot(s) ready`;
    }

    if (saveBtn) saveBtn.disabled = courses.length === 0;
    return analysis;
  }

  function saveEditorTimetable() {
    const ta = document.getElementById('utar-sniper-textarea');
    if (!ta) return;
    const analysis = updateEditorPreview(ta.value);
    if (!analysis || analysis.courses.length === 0) return;

    editorOpen = false;
    disarmReset();
    lastPreviewResults = null;
    setRawTimetable(ta.value);
    const fresh = createInitialState(analysis.courses);
    saveState(fresh);
    renderPanel(fresh);

    const editBtn = document.getElementById('utar-sniper-edit-btn');
    if (editBtn) editBtn.focus();
  }

  function closeEditor() {
    editorOpen = false;
    renderPanel(loadState());
    const editBtn = document.getElementById('utar-sniper-edit-btn');
    if (editBtn) editBtn.focus();
  }

  function ensurePanel() {
    let panel = document.getElementById(PANEL_ID);
    if (panel) return panel;

    ensureStyles();

    panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'UTAR Course Sniper');

    const modeBadge = DRY_RUN
      ? '<span class="us-badge us-badge--dry">DRY RUN</span>'
      : '<span class="us-badge us-badge--live">LIVE</span>';

    panel.innerHTML = `
      <div id="utar-sniper-mini" class="us-mini">
        <button type="button" data-action="show" id="utar-sniper-expand-btn" class="us-mini-toggle" aria-label="Expand UTAR Course Sniper panel">Sniper ▾</button>
        <button type="button" data-action="stop" id="utar-sniper-mini-stop" class="us-mini-stop us-hidden" aria-label="Stop automation immediately">STOP</button>
      </div>
      <div id="utar-sniper-full" class="us-full">
        <div id="utar-sniper-header" class="us-header" title="Drag to move · Double-click to reset position">
          <span class="us-title"><span class="us-grip" aria-hidden="true">⋮⋮</span>UTAR Sniper V1.9</span>
          <div class="us-header-right">
            ${modeBadge}
            <button type="button" data-action="hide" class="us-btn--ghost" title="Minimize to top-right" aria-label="Minimize panel">Hide</button>
          </div>
        </div>
        <div class="us-body">
          <div id="utar-sniper-summary" class="us-summary" role="status" aria-live="polite"></div>
          <div id="utar-sniper-list" class="us-list" role="list"></div>
          <div id="utar-sniper-controls" class="us-controls">
            <button type="button" data-action="preview" id="utar-sniper-preview-btn" class="us-btn us-btn--blue us-btn--grow us-hidden">Preview Check</button>
            <button type="button" data-action="start" id="utar-sniper-start-btn" class="us-btn us-btn--primary us-btn--grow">Start</button>
            <button type="button" data-action="stop" id="utar-sniper-stop-btn" class="us-btn us-btn--danger">STOP</button>
            <button type="button" data-action="toggle-edit" id="utar-sniper-edit-btn" class="us-btn us-btn--secondary">Edit</button>
            <button type="button" data-action="reset" id="utar-sniper-reset-btn" class="us-btn us-btn--secondary">Reset</button>
          </div>
          <div id="utar-sniper-editor" class="us-editor">
            <label for="utar-sniper-textarea" class="us-editor-label">Paste TTAP timetable (top to bottom · Ctrl+Enter save · Esc cancel):</label>
            <textarea id="utar-sniper-textarea" class="us-textarea" rows="7" spellcheck="false"></textarea>
            <div id="utar-sniper-parse-status" class="us-parse-status" role="status" aria-live="polite"></div>
            <div class="us-controls">
              <button type="button" data-action="save-tt" id="utar-sniper-save-tt" class="us-btn us-btn--blue us-btn--grow">Save Timetable</button>
              <button type="button" data-action="cancel-tt" class="us-btn us-btn--secondary">Cancel</button>
            </div>
          </div>
          <div id="utar-sniper-alert" class="us-alert" role="alert"></div>
        </div>
      </div>
    `;

    panel.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('button[data-action]');
      if (!btn || btn.disabled) return;
      const action = btn.getAttribute('data-action');

      switch (action) {
        case 'hide':
          disarmReset();
          editorOpen = false;
          setPanelHidden(true);
          renderPanel(loadState());
          break;
        case 'show':
          setPanelHidden(false);
          renderPanel(loadState());
          break;
        case 'start':
          handleStart();
          break;
        case 'stop':
          handleStop();
          break;
        case 'reset':
          handleResetClick();
          break;
        case 'preview':
          runPreviewCheck();
          break;
        case 'toggle-edit': {
          const st = loadState();
          if (st.running) return;
          disarmReset();
          editorOpen = !editorOpen;
          if (editorOpen) {
            const ta = document.getElementById('utar-sniper-textarea');
            if (ta) {
              ta.value = getRawTimetable();
              updateEditorPreview(ta.value);
            }
          }
          renderPanel(st);
          if (editorOpen) {
            const ta = document.getElementById('utar-sniper-textarea');
            if (ta) ta.focus();
          }
          break;
        }
        case 'save-tt':
          saveEditorTimetable();
          break;
        case 'cancel-tt':
          closeEditor();
          break;
      }
    });

    const textarea = panel.querySelector('#utar-sniper-textarea');
    if (textarea) {
      textarea.addEventListener('input', () => {
        updateEditorPreview(textarea.value);
      });
      textarea.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeEditor();
        } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          saveEditorTimetable();
        }
      });
    }

    const header = panel.querySelector('#utar-sniper-header');
    if (header) attachDragBehavior(panel, header);

    const listEl = panel.querySelector('#utar-sniper-list');
    if (listEl) attachListReorderBehavior(listEl);

    let resizeRaf = null;
    window.addEventListener('resize', () => {
      if (resizeRaf) return;
      resizeRaf = window.requestAnimationFrame(() => {
        resizeRaf = null;
        applyPanelPosition(panel);
      });
    });

    document.body.appendChild(panel);
    return panel;
  }

  function buildListHtml(state) {
    const total = state.items.length;
    const canReorder = !state.running && total > 1;

    if (lastPreviewResults) {
      return lastPreviewResults
        .map((r, idx) => {
          const slotStr = r.slots.map((s) => `${s.type}(${s.group})`).join(' ');
          const rowMod = r.ok ? 'us-row--submitted' : 'us-row--skipped';
          const pillMod = r.ok ? 'us-pill--submitted' : 'us-pill--skipped';
          const pillText = r.ok ? '✓ Matched' : '✕ Missing';
          const nameHtml = r.name
            ? `<div class="us-name" title="${escapeHtml(r.name)}">${escapeHtml(r.name)}</div>`
            : '';
          return `
            <div class="us-row ${rowMod}" role="listitem">
              <div class="us-row-top">
                <div class="us-row-main">
                  <span class="us-idx">${idx + 1}.</span>
                  <span class="us-code">${escapeHtml(r.code)}</span>
                  <span class="us-slots">[${escapeHtml(slotStr)}]</span>
                </div>
                <div class="us-row-right">
                  <span class="us-pill ${pillMod}">${pillText}</span>
                </div>
              </div>
              ${nameHtml}
              <div class="us-note">${escapeHtml(r.note)}</div>
            </div>`;
        })
        .join('');
    }

    if (total === 0) {
      return '<div class="us-empty">No courses parsed. Click "Edit" to paste your timetable.</div>';
    }

    const statusMeta = {
      submitted: { row: 'us-row--submitted', pill: 'us-pill--submitted', label: '✓ Submitted' },
      dry_run: { row: 'us-row--dry_run', pill: 'us-pill--dry_run', label: '✓ Checked' },
      skipped: { row: 'us-row--skipped', pill: 'us-pill--skipped', label: '✕ Manual' },
    };

    return state.items
      .map((item, idx) => {
        const slotStr = item.slots.map((s) => `${s.type}(${s.group})`).join(' ');
        const isActive = idx === state.index && state.running && item.status === 'pending';
        const meta = statusMeta[item.status] || (
          isActive
            ? { row: 'us-row--active', pill: 'us-pill--running', label: '▶ Running' }
            : { row: '', pill: 'us-pill--pending', label: '• Pending' }
        );
        const nameHtml = item.name
          ? `<div class="us-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>`
          : '';
        const noteHtml = item.note
          ? `<div class="us-note">${escapeHtml(item.note)}</div>`
          : '';
        const dragClass = canReorder ? ' us-row--draggable' : '';
        const labelWithName = item.name ? `${item.code} ${item.name}` : item.code;
        const dragAttrs = canReorder
          ? ` draggable="true" tabindex="0" data-course-idx="${idx}" title="Drag to reorder · Arrow keys when focused" aria-label="${idx + 1}. ${escapeHtml(labelWithName)}, drag or use Up and Down arrow keys to reorder"`
          : '';
        const gripHtml = canReorder
          ? '<span class="us-row-grip" aria-hidden="true">⋮⋮</span>'
          : '';

        return `
          <div class="us-row ${meta.row}${dragClass}" role="listitem"${dragAttrs}>
            <div class="us-row-top">
              <div class="us-row-main">
                ${gripHtml}
                <span class="us-idx">${idx + 1}.</span>
                <span class="us-code">${escapeHtml(item.code)}</span>
                <span class="us-slots">[${escapeHtml(slotStr)}]</span>
              </div>
              <div class="us-row-right">
                <span class="us-pill ${meta.pill}">${meta.label}</span>
              </div>
            </div>
            ${nameHtml}
            ${noteHtml}
          </div>`;
      })
      .join('');
  }

  function renderPanel(state) {
    if (!document.body) return;
    const panel = ensurePanel();
    const hidden = isPanelHidden();
    const total = state.items.length;

    panel.classList.toggle('us-collapsed', hidden);

    if (hidden) {
      const expandBtn = document.getElementById('utar-sniper-expand-btn');
      const miniStop = document.getElementById('utar-sniper-mini-stop');
      expandBtn.textContent = summarizeCompact(state);
      expandBtn.classList.toggle('us-mini-toggle--running', state.running);
      miniStop.classList.toggle('us-hidden', !state.running);
      applyPanelPosition(panel);
      return;
    }

    const summaryEl = document.getElementById('utar-sniper-summary');
    const summaryText = summarizeState(state);
    summaryEl.style.display = summaryText ? 'block' : 'none';
    summaryEl.textContent = summaryText;

    const listEl = document.getElementById('utar-sniper-list');
    const prevScroll = listEl.scrollTop;
    listEl.innerHTML = buildListHtml(state);
    listEl.scrollTop = prevScroll;

    const previewMode = isPreviewPage();
    const canEdit = !state.running;

    const previewBtn = document.getElementById('utar-sniper-preview-btn');
    const startBtn = document.getElementById('utar-sniper-start-btn');
    const stopBtn = document.getElementById('utar-sniper-stop-btn');
    const editBtn = document.getElementById('utar-sniper-edit-btn');
    const resetBtn = document.getElementById('utar-sniper-reset-btn');

    previewBtn.classList.toggle('us-hidden', !previewMode);
    previewBtn.textContent = `Preview Check (${total})`;

    startBtn.classList.toggle('us-hidden', previewMode);
    startBtn.textContent = state.running ? 'Running...' : 'Start';
    startBtn.disabled = state.running;

    stopBtn.classList.toggle('us-hidden', previewMode);
    editBtn.disabled = !canEdit;

    resetBtn.textContent = resetArmed ? 'Confirm?' : 'Reset';
    resetBtn.classList.toggle('us-btn--warn', resetArmed);
    resetBtn.classList.toggle('us-btn--secondary', !resetArmed);

    const editorEl = document.getElementById('utar-sniper-editor');
    editorEl.classList.toggle('is-open', editorOpen && canEdit);

    const alertEl = document.getElementById('utar-sniper-alert');
    alertEl.style.display = state.lastAlert ? 'block' : 'none';
    alertEl.textContent = state.lastAlert ? `⚠ ${state.lastAlert}` : '';

    applyPanelPosition(panel);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', tick, { once: true });
  } else {
    tick();
  }
})();
