import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32 } from 'node:zlib';
import { daysIn } from '../app/js/hours.js';
import { newState } from '../app/js/store.js';
import { monthWorkbook } from '../app/js/xlsx.js';

const TEAM = { weekStart: 0, minutes: [600, 420, 360, 360, 360, 0, 300], festivals: {}, holidays: [] };
const WORDS = {
  date: 'Date', day: 'Day', in: 'In', out: 'Out', hours: 'Hours', planned: 'Planned', note: 'Note', total: 'Total',
  nextDay: 'next day', running: 'still running', weekday: () => 'Day', dayOff: () => '<Eid> & "friends"',
};

/** The files in an uncompressed ZIP archive, checked against Node's own checksum. */
function unzip(bytes) {
  const buffer = Buffer.from(bytes);
  const files = {};
  let at = 0;
  while (buffer.readUInt32LE(at) === 0x04034b50) {
    const size = buffer.readUInt32LE(at + 18);
    const nameEnd = at + 30 + buffer.readUInt16LE(at + 26);
    const data = buffer.subarray(nameEnd, nameEnd + size);
    assert.equal(buffer.readUInt32LE(at + 14), crc32(data));
    files[buffer.toString('utf8', at + 30, nameEnd)] = data.toString('utf8');
    at = nameEnd + size;
  }
  assert.equal(buffer.readUInt32LE(buffer.length - 22 + 16), at, 'the directory starts after the last file');
  return files;
}

/** The cells of the sheet by address: numbers as numbers, texts as texts. */
const cellsOf = (xml) => Object.fromEntries([...xml.matchAll(/<c r="(\w+)"[^>]*>(?:<f>.*?<\/f><v>(.*?)<\/v>|<v>(.*?)<\/v>|<is><t>(.*?)<\/t><\/is>)<\/c>/g)]
  .map(([, at, sum, number, text]) => [at, text ?? Number(sum ?? number)]));

const state = {
  ...newState(TEAM, '2026-12-06'),
  days: {
    '2026-12-06': [{ in: 480, out: 1080 }],
    '2026-12-07': [{ in: 540, out: 780 }, { in: 840, out: 1015 }],
    '2026-12-09': [{ in: 1320, out: 1530 }],
  },
  marks: { '2026-12-08': 'holiday' },
};

test('the month file has one row per entry, real dates and times, and adds up', () => {
  const days = daysIn(state, TEAM, '2026-12-06', '2026-12-10', Date.UTC(2026, 11, 20));
  const cells = cellsOf(unzip(monthWorkbook(days, WORDS, { name: '2026-12', rightToLeft: false }))['xl/worksheets/sheet1.xml']);
  const minutes = (at) => Math.round(cells[at] * 1440);

  assert.deepEqual(['A1', 'B1', 'C1', 'D1', 'E1', 'F1', 'G1'].map((at) => cells[at]), ['Date', 'Day', 'In', 'Out', 'Hours', 'Planned', 'Note']);
  // Excel's number for 6 December 2026, then 08:00 to 18:00.
  assert.equal(cells.A2, 46362);
  assert.deepEqual(['C2', 'D2', 'E2', 'F2'].map(minutes), [480, 1080, 600, 600]);
  // Lunch makes two rows, and the planned hours are only on the first.
  assert.deepEqual([cells.A3, cells.A4], [46363, 46363]);
  assert.deepEqual([minutes('E3'), minutes('E4'), minutes('F3'), cells.F4], [240, 175, 420, undefined]);
  assert.equal(cells.G5, '&lt;Eid&gt; &amp; "friends"');
  assert.deepEqual([minutes('D6'), minutes('E6'), cells.G6], [90, 210, 'next day'], 'work that ended at 01:30');
  assert.deepEqual([cells.E7, minutes('F7')], [undefined, 360], 'a planned day without hours is still listed');
  assert.deepEqual([cells.A8, minutes('E8'), minutes('F8')], ['Total', 600 + 415 + 210, 600 + 420 + 360 + 360]);
});

test('what the month page says comes below the total, and changes no sum', () => {
  const days = daysIn(state, TEAM, '2026-12-06', '2026-12-10', Date.UTC(2026, 11, 20));
  const sheet = (summary) => unzip(monthWorkbook(days, WORDS, { name: '2026-12', rightToLeft: false, summary }))['xl/worksheets/sheet1.xml'];
  const cells = cellsOf(sheet(['Sami, December 2026', '10m ahead of plan']));
  assert.deepEqual([cells.A8, cells.A9, cells.A10, cells.A11, cells.A12], ['Total', undefined, 'Sami, December 2026', '10m ahead of plan', undefined]);
  assert.deepEqual([cells.E8, cells.F8], [cellsOf(sheet()).E8, cellsOf(sheet()).F8]);
  assert.match(sheet(['x']), /<f>SUM\(E2:E7\)<\/f>/);
});

test('a running clock is in the month file with its hours so far', () => {
  const now = Date.UTC(2026, 11, 10, 12);
  const running = { ...state, days: {}, marks: {}, active: { day: '2026-12-10', in: 540, since: now - 90 * 60_000 } };
  const days = daysIn(running, TEAM, '2026-12-10', '2026-12-10', now);
  const cells = cellsOf(unzip(monthWorkbook(days, WORDS, { name: '2026-12', rightToLeft: true }))['xl/worksheets/sheet1.xml']);
  assert.equal(Math.round(cells.C2 * 1440), 540);
  assert.equal(cells.D2, undefined);
  assert.equal(Math.round(cells.E2 * 1440), 90);
  assert.equal(cells.G2, 'still running');
});
