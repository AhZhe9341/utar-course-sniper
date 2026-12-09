'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

require('../utar-course-sniper.user.js');
const sniper = globalThis.__UTAR_SNIPER_EXPORTS__;

assert.ok(sniper, 'Expected __UTAR_SNIPER_EXPORTS__ to be registered in Node.js');

// Minimal DOM fake for matchCourseInRoot without external dependencies
function makeCell(text, { colSpan = 1, className = '' } = {}) {
  return { textContent: text, colSpan, className };
}

function makeInput({ type = 'checkbox', disabled = false, name = 'chk', id = '' } = {}) {
  return { type, disabled, name, id };
}

function makeRow(cells, { inputs = [], text } = {}) {
  return {
    cells,
    textContent: text ?? cells.map((c) => c.textContent).join(' '),
    querySelectorAll(selector) {
      if (selector.includes('checkbox')) return inputs;
      return [];
    },
  };
}

function makeTable(rows, { buttons = [] } = {}) {
  return {
    rows,
    querySelectorAll(selector) {
      if (selector.includes('submit') || selector.includes('button')) return buttons;
      return [];
    },
  };
}

function makeRoot(tables) {
  return {
    querySelectorAll(selector) {
      return selector === 'table' ? tables : [];
    },
  };
}

test('parses multi-line, inline, lowercase codes, and rejects month/year false positives', () => {
  const raw = `
May2026
Should not be treated as a course

uecs2233 - Electronic Commerce [3.00]
    L(1) - KB204 [Physical]
    P(2) - KB607 [Physical]

UKMM1043
Basic Economics, Accounting & Management
    L(1) - KB213 [Physical]

UECS3163
    L(1) - KB208 [Physical]

UECS9999
Course Without Slots
    -
`;
  const analysis = sniper.analyzeTimetableText(raw);
  assert.deepEqual(
    analysis.courses.map((c) => ({ code: c.code, name: c.name, slots: c.slots })),
    [
      {
        code: 'UECS2233',
        name: 'Electronic Commerce',
        slots: [
          { type: 'L', group: '1' },
          { type: 'P', group: '2' },
        ],
      },
      {
        code: 'UKMM1043',
        name: 'Basic Economics, Accounting & Management',
        slots: [{ type: 'L', group: '1' }],
      },
      {
        code: 'UECS3163',
        name: '',
        slots: [{ type: 'L', group: '1' }],
      },
    ]
  );
  assert.equal(analysis.slotCount, 4);
  assert.deepEqual(analysis.emptyCodeCourses, ['UECS9999']);
});

test('matches exact L/T/P slots within target section and ignores drop tables / delete checkboxes', () => {
  const headerRow = makeRow([
    makeCell('NO'),
    makeCell('TYPE'),
    makeCell('GROUP'),
    makeCell('AVAIL'),
    makeCell('SELECT'),
  ]);

  const dropTable = makeTable(
    [
      headerRow,
      makeRow([makeCell('1'), makeCell('L'), makeCell('1'), makeCell('5'), makeCell('')], {
        inputs: [makeInput({ name: 'dropChk' })],
      }),
    ],
    { buttons: [{ value: 'Drop Course' }] }
  );

  const lInput = makeInput({ name: 'reg_l1' });
  const pInput = makeInput({ name: 'reg_p2' });
  const delInput = makeInput({ name: 'delete_l1' });

  const regTable = makeTable(
    [
      headerRow,
      makeRow([makeCell('UECS2023 - MULTIMEDIA TECHNOLOGY', { colSpan: 5, className: 'normalTbl-sub3header' })]),
      makeRow([makeCell('1'), makeCell('L'), makeCell('1'), makeCell('10'), makeCell('')], {
        inputs: [makeInput({ name: 'other_course' })],
      }),
      makeRow([makeCell('UECS2233 - ELECTRONIC COMMERCE', { colSpan: 5, className: 'normalTbl-sub3header' })]),
      makeRow([makeCell('2'), makeCell('L'), makeCell('1'), makeCell('4'), makeCell('')], {
        inputs: [delInput, lInput],
      }),
      makeRow([makeCell('3'), makeCell('P'), makeCell('2'), makeCell('2'), makeCell('')], {
        inputs: [pInput],
      }),
      makeRow([makeCell('4'), makeCell('T'), makeCell('1'), makeCell('0'), makeCell('')], {
        inputs: [makeInput({ disabled: true })],
      }),
    ],
    { buttons: [{ value: 'Add' }] }
  );

  const root = makeRoot([dropTable, regTable]);

  const ok = sniper.matchCourseInRoot(root, 'UECS2233', [
    { type: 'L', group: '1' },
    { type: 'P', group: '2' },
  ]);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.matchedInputs, [lInput, pInput]);

  const full = sniper.matchCourseInRoot(root, 'UECS2233', [
    { type: 'L', group: '1' },
    { type: 'T', group: '1' },
  ]);
  assert.equal(full.ok, false);
  assert.match(full.reason, /T\(1\) \(0 avail\)/);

  const preview = sniper.matchCourseInRoot(
    root,
    'UECS2233',
    [{ type: 'T', group: '1' }],
    { previewOnly: true }
  );
  assert.equal(preview.ok, true);
});

test('resolveSubmissionOutcome marks sync alerts as skipped instead of submitted and logs auto-confirms', () => {
  const courses = [
    { code: 'UKMM1043', name: 'Economics', slots: [{ type: 'L', group: '1' }] },
    { code: 'UECS2233', name: 'E-Commerce', slots: [{ type: 'L', group: '1' }] },
  ];
  const base = sniper.createInitialState(courses);
  base.running = true;

  const rejected = sniper.resolveSubmissionOutcome(base, {
    alerts: ['Timetable clash detected!'],
    confirms: [],
  });
  assert.equal(rejected.submitted, false);
  assert.equal(rejected.next.items[0].status, 'skipped');
  assert.equal(rejected.next.items[0].note, 'Alert: Timetable clash detected!');
  assert.equal(rejected.next.index, 1);

  const confirmed = sniper.resolveSubmissionOutcome(base, {
    alerts: [],
    confirms: ['Proceed with registration?'],
  });
  assert.equal(confirmed.submitted, true);
  assert.equal(confirmed.next.items[0].status, 'submitted');
  assert.match(confirmed.next.items[0].note, /Auto-confirmed: Proceed with registration\?/);
});

test('locks course reordering once progress exists to prevent wiping run history', () => {
  const courses = [
    { code: 'UKMM1043', name: 'A', slots: [{ type: 'L', group: '1' }] },
    { code: 'UECS2233', name: 'B', slots: [{ type: 'L', group: '1' }] },
  ];
  const initial = sniper.createInitialState(courses);
  assert.equal(sniper.canReorderCourses(initial), true);

  const afterOne = sniper.markCurrentAndAdvance(initial, 'submitted', 'ok');
  afterOne.running = false;
  assert.equal(sniper.hasAnyProgress(afterOne), true);
  assert.equal(sniper.canReorderCourses(afterOne), false);
});

test('drag-and-drop drop index and reorderItems have no off-by-one drift', () => {
  const list = ['UKMM1043', 'UECS3163', 'UECS3599', 'UECS2233'];

  const downIdx = sniper.computeDropTargetIndex(0, 2, true, list.length);
  assert.equal(downIdx, 2);
  assert.deepEqual(sniper.reorderItems(list, 0, downIdx), [
    'UECS3163',
    'UECS3599',
    'UKMM1043',
    'UECS2233',
  ]);

  const upIdx = sniper.computeDropTargetIndex(3, 1, false, list.length);
  assert.equal(upIdx, 1);
  assert.deepEqual(sniper.reorderItems(list, 3, upIdx), [
    'UKMM1043',
    'UECS2233',
    'UECS3163',
    'UECS3599',
  ]);
});

test('panel auto-docks top-right when hidden and clamps inside viewport when expanded', () => {
  const saved = { left: 1600, top: 205 };
  const viewport = { width: 1280, height: 720 };

  assert.deepEqual(
    sniper.computePanelPosition(saved, true, viewport, { width: 80, height: 32 }, 12),
    { docked: true, left: null, right: 12, top: 12 }
  );

  assert.deepEqual(
    sniper.computePanelPosition(saved, false, viewport, { width: 340, height: 240 }, 12),
    { docked: false, left: 928, right: null, top: 205 }
  );
});

test('escapeHtml neutralizes HTML special characters including single quotes', () => {
  assert.equal(
    sniper.escapeHtml(`<b title="'x'">&</b>`),
    '&lt;b title=&quot;&#39;x&#39;&quot;&gt;&amp;&lt;/b&gt;'
  );
});
