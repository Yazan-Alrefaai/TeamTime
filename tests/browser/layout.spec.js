// Every page at the window sizes people have, in both languages: nothing is cut off, covered or off the screen.
// One person has ordinary hours. The other has the longest names and the most hours the app allows.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { addDays } from '../../app/js/dates.js';
import { rulesLink, rulesOf } from '../../app/js/rules.js';
import { contrast, pixels } from './picture.js';
import { person, teamTime, TODAY } from './teamtime.js';

const tt = teamTime();
const PAGES = ['week', 'month', 'daysOff', 'settings'];

// What a browser leaves for the page, and how much the computer enlarges everything. Full HD laptops are usually set to
// 150%, which leaves 1280 by 585, or to 125%.
const LAPTOPS = [[1280, 552, 1.5], [1280, 585, 1.5], [1366, 657], [1440, 789, 2], [1536, 730, 1.25]];
const DESKTOPS = [[1440, 900], [1920, 970], [2560, 1300]];
// Half a screen, a tablet, the widths just before and after the layout changes, and the ones with the least room for hours.
const WINDOWS = [[1000, 700], [960, 600], [959, 700], [768, 1024], [640, 900], [600, 800]];
// Enlarged by people who need bigger text: an ordinary window to 200%, and one on a laptop set to 150% to 400%.
const ENLARGED = [[720, 450, 2], [320, 256, 6]];
const PHONES = [[390, 844, 2], [360, 740, 2], [320, 568, 2]];

const usual = (lang) => person({ lang, name: lang === 'ar' ? 'سامي' : 'Sami', active: { day: '2026-12-17', in: 540 } });

/** Someone with the longest names, six entries on a day, 24 hours on others, and every kind of day off. */
function extreme(lang) {
  const word = lang === 'ar' ? 'اجتماعات' : 'Conference';
  const long = Array(12).fill(word).join(' ').slice(0, 80);
  const days = {};
  for (let i = 0; i < 16; i += 1) days[addDays('2026-12-01', i)] = [{ in: 0, out: 1440 }];
  days['2026-12-14'] = [0, 1, 2, 3, 4, 5].map((n) => ({ in: 480 + n * 100, out: 560 + n * 100 }));
  return person({
    lang,
    name: long.replaceAll(' ', ''),
    startDate: '2026-12-01',
    plans: [{ from: '2026-11-29', minutes: Array(7).fill(765) }, { from: '2027-01-03', minutes: Array(7).fill(765) }],
    days,
    marks: { '2026-12-09': 'sick', '2026-12-18': 'sick' },
    halfDays: ['2026-12-18'],
    daysOff: ['vacation', 'holiday', 'sick'].map((kind, i) => ({ id: kind, name: long, kind, from: addDays('2026-12-20', i * 2), to: addDays('2026-12-21', i * 2), yearly: false })),
    vacationDays: 60,
    active: { day: '2026-12-17', in: 1 },
  });
}

/** Someone far behind in both totals, with every free hour used: the longest a total's line gets. */
const farBehind = (lang) => ({
  ...usual(lang), startDate: '2026-12-01', plans: [{ from: '2026-11-29', minutes: Array(7).fill(645) }], days: { '2026-12-01': [{ in: 540, out: 550 }] },
});

/** Someone behind by less than their free hours, which is a long line too. */
const freeInUse = (lang) => ({
  ...usual(lang), startDate: '2026-12-16', freeMinutes: 1230, days: { '2026-12-16': [{ in: 540, out: 590 }] },
});

/** Everything that is wrong with the page on the screen. It runs in the page. */
function look() {
  const found = [];
  const view = document.documentElement;
  const name = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}.${[...el.classList].join('.')} “${el.textContent.trim().slice(0, 30)}”`;
  const shown = (el) => el.checkVisibility({ checkVisibilityCSS: true });
  // Behind a dialog nothing can be used. The sun, the moon and the far-off buildings may go over the edge.
  const part = document.querySelector('dialog[open]') ?? document.getElementById('app');
  const all = [...part.querySelectorAll('*')].filter((el) => !el.closest('.scenery, svg, .visually-hidden') && shown(el));

  if (view.scrollWidth > view.clientWidth) found.push(`the page scrolls sideways by ${view.scrollWidth - view.clientWidth}px`);
  const panel = document.querySelector('.clock');
  if (getComputedStyle(panel).position === 'sticky' && panel.scrollHeight > panel.clientHeight + 1) found.push(`the clock panel is ${panel.scrollHeight - panel.clientHeight}px too tall`);

  for (const el of all) {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    // A very long name may end in "…", and a day in the calendar shows two lines of one.
    const mayBeCut = el.matches('.sky, .hello, select, input, dialog, .clock, .scenery') || (el.matches('.cell-name') && el.clientHeight >= Math.min(el.scrollHeight, 31));
    const clips = style.overflowX !== 'visible' || style.overflowY !== 'visible';
    if (clips && !mayBeCut && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) found.push(`cut off: ${name(el)}`);
    const parent = el.parentElement.getBoundingClientRect();
    const free = ['absolute', 'fixed', 'sticky'].includes(style.position) || el.closest('.begin, .erase, summary, .lot-day');
    if (!free && box.width && (box.right > parent.right + 1.5 || box.left < parent.left - 1.5)) found.push(`leaves its box: ${name(el)}`);
  }

  // Text that sticks out of the block it is in, though nothing cuts it off.
  const texts = document.createTreeWalker(part, NodeFilter.SHOW_TEXT, (node) => (node.data.trim() && all.includes(node.parentElement) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP));
  while (texts.nextNode()) {
    let block = texts.currentNode.parentElement;
    while (getComputedStyle(block).display === 'inline') block = block.parentElement;
    const text = document.createRange();
    text.selectNodeContents(texts.currentNode);
    const [line, box] = [text, block].map((what) => what.getBoundingClientRect());
    if (!block.matches('.hello, select') && (line.right > box.right + 1.5 || line.left < box.left - 1.5)) found.push(`the text is wider than its box: ${name(block)}`);
  }

  // With many vacation days in a narrow window, the gaps between them mustn't take all the room.
  const days = all.filter((el) => el.matches('.allowance-days span'));
  if (days.some((el) => el.getBoundingClientRect().width < 2)) found.push(`${days.length} vacation days too thin to see`);

  // Nothing can look inside a date or time field, but it says how wide it would like to be.
  for (const el of all.filter((field) => field.matches('input[type=date], input[type=time]'))) {
    const { width } = el.getBoundingClientRect();
    el.style.cssText = 'inline-size: auto; min-inline-size: 0; justify-self: start; flex: none';
    const wanted = el.getBoundingClientRect().width;
    el.removeAttribute('style');
    if (width < wanted - 0.5) found.push(`${Math.round(wanted - width)}px too narrow for what it shows: ${name(el)}`);
  }

  // Two controls in the same place. A choice is an input that fills its label, and the bars at the edge of the window lie over the page.
  const controls = all.filter((el) => el.matches('button, a, select, input, summary') && !el.closest('.tabs, .begin, .toast, footer'));
  const boxes = controls.map((el) => ({ el, box: el.getBoundingClientRect() }));
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
    const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
    const high = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
    if (wide > 1 && high > 1) found.push(`in the same place: ${name(a.el)} and ${name(b.el)}`);
  }));
  return [...new Set(found)].slice(0, 12);
}

const inView = (selector) => tt.run((where) => {
  const box = document.querySelector(where).getBoundingClientRect();
  return box.height > 0 && box.top >= 0 && box.bottom <= innerHeight + 0.5;
}, selector);

const sizeName = ([width, height, scale = 1]) => `${width} × ${height} at ${scale * 100}%`;
const isPhone = (size) => PHONES.includes(size);

/** Look at the open page at every window size. What is wrong comes back per size. */
async function atEverySize(mainButton) {
  const found = {};
  for (const size of [...LAPTOPS, ...DESKTOPS, ...WINDOWS, ...ENLARGED, ...PHONES]) {
    await tt.browser.size(size, { phone: isPhone(size) });
    await tt.run(() => scrollTo(0, 0));
    const wrong = await tt.run(look);
    // Enlarged a lot, a window is too low to show everything at once.
    if (size[1] >= 500 && !await inView(mainButton)) wrong.push(`${mainButton} is not in view`);
    if (wrong.length) found[sizeName(size)] = wrong;
  }
  return found;
}

for (const [lang, language] of [['en', 'English'], ['ar', 'Arabic']]) {
  describe(`${language}: nothing is cut off, covered or off the screen at any window size`, () => {
    for (const [who, state] of [['ordinary hours', usual(lang)], ['the longest names and most hours', extreme(lang)]]) {
      for (const tab of PAGES) {
        test(`${tab}, with ${who}`, async () => {
          await tt.open({ state, tab, time: '10:42' });
          assert.deepEqual(await atEverySize('#switch'), {});
        });
      }
    }

    // After midnight the panel names the day the clock belongs to, and its full day can be on the next one.
    for (const [name, day, start, time] of [
      ['after midnight, far behind', '2026-12-16', 1260, '01:30'],
      ['after midnight, with the hours done', '2026-12-16', 780, '01:30'],
      ['in the evening, with a full day after midnight', TODAY, 1200, '20:30'],
    ]) {
      test(`a clock that runs ${name}`, async () => {
        const state = farBehind(lang);
        await tt.open({ state: { ...state, active: { day, in: start } }, time });
        assert.deepEqual(await atEverySize('#switch'), {});
      });
    }

    test('on plan with free hours in use', async () => {
      await tt.open({ state: freeInUse(lang), tab: 'month', time: '10:42' });
      assert.match(await tt.text('.sums'), lang === 'ar' ? /الحرة/ : /free hours/);
      assert.deepEqual(await atEverySize('#switch'), {});
    });

    for (const tab of ['week', 'month']) {
      test(`${tab}, far behind with every free hour used`, async () => {
        await tt.open({ state: farBehind(lang), tab, time: '10:42' });
        assert.deepEqual(await atEverySize('#switch'), {});
      });
    }

    test('setup', async () => {
      await tt.open({ time: '10:42' });
      if (lang === 'ar') await tt.click('#lang-ar');
      assert.deepEqual(await atEverySize('#begin'), {});
    });
  });

  describe(`${language}: every dialog fits`, () => {
    const day = (changes) => ({ ...usual(lang), ...changes });
    const unrecorded = day({ days: { ...person().days } });
    delete unrecorded.days['2026-12-15'];
    for (const past of ['2026-12-07', '2026-12-08', '2026-12-09']) unrecorded.days[past] = [{ in: 540, out: 1020 }];
    const later = day({ plans: [...person().plans, { from: '2027-01-01', minutes: Array(7).fill(765) }] });
    const forgotten = day({ active: { day: '2026-12-16', in: 540 }, days: {} });

    for (const [name, state, tab, control] of [
      ['a day without hours', unrecorded, 'week', '#day-2026-12-15'],
      ['half a day off', day({ marks: { '2026-12-15': 'vacation' }, halfDays: ['2026-12-15'] }), 'week', '#day-2026-12-15'],
      ['a day with six entries', extreme(lang), 'week', '#day-2026-12-14'],
      ['today, at work', extreme(lang), 'week', '#day-2026-12-17'],
      ['today, off work', day({ active: null }), 'week', '#fix-day'],
      ['a new day off', usual(lang), 'daysOff', '#add-off'],
      ['a day off with a long name', extreme(lang), 'daysOff', '[id="off-own%3Avacation"]'],
      ['a day off that repeats, on days with hours', day({ daysOff: [{ id: 'y', name: '', kind: 'holiday', from: '2025-12-14', to: '2025-12-20', yearly: true }], marks: { '2026-12-18': 'sick' } }), 'daysOff', '[id="off-own%3Ay%402026"]'],
      ['planned hours from another day', usual(lang), 'settings', '#plan-other-day'],
      ['planned hours for later', later, 'settings', '[id="plan-from-2027-01-01"]'],
      ['erasing everything', usual(lang), 'settings', '#erase'],
      ['a forgotten stop', forgotten, 'week', null],
      ['rules from a link', usual(lang), rulesLink(rulesOf(extreme(lang), TODAY), ''), null],
    ]) {
      test(name, async () => {
        for (const size of [LAPTOPS[0], DESKTOPS[0], ...ENLARGED, ...PHONES]) {
          // With less motion, a dialog is in place at once.
          await tt.open({ state, tab, time: '10:42', size, phone: isPhone(size), lessMotion: true });
          if (control) await tt.click(control);
          await tt.until(() => document.querySelector('dialog[open]'));
          assert.deepEqual(await tt.run(look), [], sizeName(size));
          assert.ok(await inView('dialog footer'), `${sizeName(size)}: the buttons are in view`);
        }
      });
    }
  });
}

describe('the right things are in view', () => {
  for (const size of LAPTOPS) {
    test(`the whole week and its total fit a laptop: ${sizeName(size)}`, async () => {
      for (const lang of ['en', 'ar']) {
        await tt.open({ state: usual(lang), time: '10:42', size });
        assert.ok(await inView('.total'), lang);
      }
    });
  }

  test('the calendar has the names of days off where there is room, and only their signs on a phone', async () => {
    await tt.open({ state: person({ marks: { '2026-12-22': 'sick' } }), tab: 'month', size: [1440, 900] });
    const shown = () => tt.run(() => ['.cell-name', '.cell-day .icon'].map((part) => document.querySelector(`#cell-2026-12-22 ${part}`).checkVisibility()));
    assert.deepEqual(await shown(), [true, true]);
    await tt.browser.size([390, 844], { phone: true });
    assert.deepEqual(await shown(), [false, true]);
  });

  test('the three types of days off are on one line each on a phone', async () => {
    for (const lang of ['en', 'ar']) {
      for (const size of PHONES) {
        await tt.open({ state: usual(lang), tab: 'daysOff', size, phone: true, lessMotion: true });
        await tt.click('#add-off');
        const lines = await tt.run(() => [...document.querySelectorAll('dialog .choice[data-count="3"] span')].map((el) => {
          const text = document.createRange();
          text.selectNodeContents(el.lastChild);
          return text.getClientRects().length;
        }));
        assert.deepEqual(lines, [1, 1, 1], `${lang}, ${sizeName(size)}`);
      }
    }
  });

  test('changing the page moves neither the tabs nor the clock', async () => {
    for (const lang of ['en', 'ar']) {
      await tt.open({ state: usual(lang), size: [1440, 900] });
      const places = [];
      for (const tab of PAGES) {
        await tt.toTab(tab);
        places.push(await tt.run(() => ['#tab-month', '#switch'].map((where) => document.querySelector(where).getBoundingClientRect().left)));
      }
      for (const place of places) assert.deepEqual(place, places[0], lang);
    }
  });

  test('opening a dialog doesn’t move the page behind it', async () => {
    await tt.open({ state: usual('en'), tab: 'settings', size: [1440, 900] });
    await tt.run(() => { document.getElementById('erase').scrollIntoView({ block: 'center' }); });
    const place = () => tt.run(() => ['.tabs', '#erase'].map((where) => { const { left, top } = document.querySelector(where).getBoundingClientRect(); return [left, top]; }));
    const before = await place();
    await tt.click('#erase');
    assert.deepEqual(await place(), before);
  });
});

describe('on paper', () => {
  // What the margins leave of a sheet of A4, upright and on its side.
  for (const size of [[703, 1032], [1032, 703]]) {
    test(`the week and the month are printed without the clock, the tabs and the buttons: ${sizeName(size)}`, async () => {
      for (const lang of ['en', 'ar']) {
        for (const [tab, parts] of [['month', '#view-title, .stats, .calendar, .legend'], ['week', '#view-title, .rows, .total']]) {
          await tt.open({ state: usual(lang), tab, time: '10:42', size, paper: true, scheme: 'dark' });
          const [extra, wanted, left, right] = await tt.run((needed) => {
            document.getElementById('toast').append('Saved');
            const seen = (what) => [...document.querySelectorAll(what)].filter((el) => el.checkVisibility()).length;
            const box = document.querySelector('.view').getBoundingClientRect();
            return [seen('.clock, .tabs, .page-actions, .arrows, #toast'), seen(needed), box.left, box.right];
          }, parts);
          assert.equal(extra, 0);
          assert.equal(wanted, parts.split(',').length);
          assert.deepEqual([left, right], [0, size[0]], 'the page has the whole sheet');
          assert.match(await tt.text('main'), lang === 'ar' ? /سامي/ : /Sami/, 'whose hours these are');
          assert.deepEqual(await tt.run(look), []);
          // Today has a box too, though browsers don't print its tint.
          if (tab === 'month') {
            const [now, other] = await tt.run(() => ['17', '16'].map((n) => getComputedStyle(document.getElementById(`cell-2026-12-${n}`)).borderBottomColor));
            assert.equal(now, other);
          }
          // On white paper with dark letters, from a computer with a dark theme too.
          assert.deepEqual(pixels(await tt.browser.picture()).at(1, 1), [255, 255, 255]);
          const ink = await tt.run(() => getComputedStyle(document.querySelector('h2#view-title')).color.match(/\d+/g).map(Number));
          assert.ok(contrast([255, 255, 255], ink) > 7, `the letters are ${ink}`);
        }
      }
    });
  }

  test('a month with six weeks fits on one sheet', async () => {
    await tt.open({ state: usual('en'), tab: 'month', day: '2027-01-12', time: '08:00' });
    assert.equal(await tt.browser.sheets(), 1);
  });
});
