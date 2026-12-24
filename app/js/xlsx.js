// A month as an Excel file. A comma-separated file would be simpler, but Excel puts all of it in one
// column wherever the region uses semicolons, as Arabic and most European ones do.

import { daysBetween } from './dates.js';
import { DAY_MINUTES } from './hours.js';

// Cell formats, numbered by their place in <cellXfs> below.
const PLAIN = 0;
const BOLD = 1;
const DATE = 2;
const TIME = 3;
const HOURS = 4;
const BOLD_HOURS = 5;

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const DOCUMENT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const SHEET_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

const STYLES = `<styleSheet xmlns="${MAIN}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="[h]:mm"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="6"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="14" applyNumberFormat="1"/><xf numFmtId="20" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" applyNumberFormat="1" applyFont="1"/></cellXfs>
</styleSheet>`;

// XML can't hold control characters or the few code points that are never characters, so they are dropped.
const escape = (text) => text
  .replace(/[\p{Cc}\p{NChar}]/gu, '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Excel counts dates in days from this one, and times as parts of a day.
const dateCell = (day) => ({ value: daysBetween('1899-12-30', day), format: DATE });
const timeCell = (minute) => ({ value: (minute % DAY_MINUTES) / DAY_MINUTES, format: TIME });
const hoursCell = (minutes) => ({ value: minutes / DAY_MINUTES, format: HOURS });
const textCell = (value, format = PLAIN) => ({ value, format });

function cellXml({ value, format, formula }, at) {
  if (typeof value === 'string') return `<c r="${at}" s="${format}" t="inlineStr"><is><t>${escape(value)}</t></is></c>`;
  return `<c r="${at}" s="${format}">${formula ? `<f>${formula}</f>` : ''}<v>${value}</v></c>`;
}

/** One row per entry, so a day with a lunch break has two rows. Its planned hours are on the first only. */
function monthRows(days, words, summary) {
  const rows = [['date', 'day', 'in', 'out', 'hours', 'planned', 'note'].map((key) => textCell(words[key], BOLD))];
  for (const d of days) {
    const entries = d.entries.map((e) => [timeCell(e.in), timeCell(e.out), hoursCell(e.out - e.in), e.out > DAY_MINUTES && words.nextDay]);
    if (d.running) entries.push([timeCell(d.running.in), null, hoursCell(d.running.minutes), words.running]);
    if (!entries.length && (d.target || d.off)) entries.push([null, null, null, '']);
    entries.forEach(([start, end, length, note], i) => {
      const first = i === 0;
      const notes = [first && d.off && words.dayOff(d.off), note].filter(Boolean).join(', ');
      rows.push([dateCell(d.day), textCell(words.weekday(d.day)), start, end, length, first && d.target ? hoursCell(d.target) : null, notes && textCell(notes)]);
    });
  }
  const last = rows.length;
  // The stored value is what shows in previews. Excel works the sum out again when a cell is corrected.
  const sum = (column, at) => ({
    value: rows.reduce((total, row) => total + (typeof row[at]?.value === 'number' ? row[at].value : 0), 0),
    format: BOLD_HOURS,
    formula: last > 1 && `SUM(${column}2:${column}${last})`,
  });
  const total = [textCell(words.total, BOLD), null, null, null, sum('E', 4), sum('F', 5), null];
  // After an empty row. The cells beside these texts are empty too, so a long one has room.
  const below = summary.length ? [[], ...summary.map((text, i) => [textCell(text, i ? PLAIN : BOLD)])] : [];
  return [...rows, total, ...below];
}

/**
 * `words` holds the column names and how to write weekdays and days off. `summary` is a few lines to write below the
 * table, the first one as their title. Returns the file's bytes.
 */
export function monthWorkbook(days, words, { name, rightToLeft, summary = [] }) {
  const rows = monthRows(days, words, summary).map((cells, r) => `<row r="${r + 1}">${cells.map((c, i) => (c ? cellXml(c, 'ABCDEFG'[i] + (r + 1)) : '')).join('')}</row>`);
  const widths = [13, 14, 9, 9, 10, 10, 34].map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`);
  const relation = (id, type, target) => `<Relationship Id="rId${id}" Type="${DOCUMENT}/${type}" Target="${target}"/>`;
  const override = (part, type) => `<Override PartName="/xl/${part}.xml" ContentType="${SHEET_TYPE}.${type}+xml"/>`;
  const files = {
    '[Content_Types].xml': `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>${override('workbook', 'sheet.main')}${override('worksheets/sheet1', 'worksheet')}${override('styles', 'styles')}</Types>`,
    '_rels/.rels': `<Relationships xmlns="${PACKAGE}/relationships">${relation(1, 'officeDocument', 'xl/workbook.xml')}</Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${DOCUMENT}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PACKAGE}/relationships">${relation(1, 'worksheet', 'worksheets/sheet1.xml')}${relation(2, 'styles', 'styles.xml')}</Relationships>`,
    'xl/styles.xml': STYLES,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" rightToLeft="${Number(rightToLeft)}"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.join('')}</cols><sheetData>${rows.join('')}</sheetData><pageSetup fitToWidth="1" fitToHeight="0"/></worksheet>`,
  };
  return zip(Object.entries(files).map(([path, xml]) => [path, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xml}`]));
}

function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

/** Little-endian numbers, given as [size in bytes, value] pairs. */
function record(...fields) {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 4) view.setUint32(at, value, true);
    else view.setUint16(at, value, true);
    at += size;
  }
  return new Uint8Array(view.buffer);
}

/** A ZIP archive, which is what an .xlsx file is. The files are small, so they are stored uncompressed. */
function zip(files) {
  const encoder = new TextEncoder();
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const [path, text] of files) {
    const name = encoder.encode(path);
    const data = encoder.encode(text);
    // Version, UTF-8 names, no compression, midnight on 1 January 1980, checksum, sizes, no extra fields.
    const details = [[2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 0x21], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
    const header = record([4, 0x04034b50], ...details);
    parts.push(header, name, data);
    directory.push(record([4, 0x02014b50], [2, 20], ...details, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]), name);
    offset += header.length + name.length + data.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const all = [...parts, ...directory, record([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0])];
  const bytes = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}
