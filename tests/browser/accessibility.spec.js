// TeamTime for people who use a screen reader, the keyboard, bigger text, stronger contrast or less motion.
// The limits are those of the Web Content Accessibility Guidelines (WCAG) 2.2, level AA.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { contrast, over, pixels } from './picture.js';
import { person, teamTime } from './teamtime.js';

const tt = teamTime();
const PAGES = ['week', 'month', 'daysOff', 'settings'];
const time = '10:42';
// Tall enough to show each page whole, so one picture has all of it.
const WHOLE = [1440, 2700];

/** Every kind of day: over, under, on plan, off in three ways, running, coming, and before the start. */
const everything = (changes = {}) => person({
  startDate: '2026-12-08',
  plans: [{ from: '2026-12-06', minutes: [330, 510, 480, 480, 600, 0, 0] }],
  days: { ...person().days, '2026-12-08': [{ in: 540, out: 1020 }], '2026-12-09': [{ in: 540, out: 840 }] },
  marks: { '2026-12-10': 'sick' },
  daysOff: [
    { id: 'a', name: 'Family trip', kind: 'vacation', from: '2026-12-20', to: '2026-12-22', yearly: false },
    { id: 'b', name: 'Office move', kind: 'holiday', from: '2026-12-28', to: '2026-12-28', yearly: false },
  ],
  active: { day: '2026-12-17', in: 540 },
  ...changes,
});

/** Every screen, as [name, how to get there]. */
const screens = (state) => [
  ...PAGES.map((tab) => [tab, (more) => tt.open({ state, tab, time, size: WHOLE, ...more })]),
  ['setup', (more) => tt.open({ time, size: WHOLE, ...more })],
  ['a day', async (more) => { await tt.open({ state, time, ...more }); await tt.click('#day-2026-12-15'); await still(); }],
  ['adding days off', async (more) => { await tt.open({ state, tab: 'daysOff', time, ...more }); await tt.click('#add-off'); await still(); }],
  ['adding planned hours', async (more) => { await tt.open({ state, tab: 'settings', time, ...more }); await tt.click('#plan-other-day'); await still(); }],
  ['a message', async (more) => { await tt.open({ state, time, ...more }); await tt.click('#day-2026-12-15'); await tt.submit(); await tt.noDialog(); await still(); }],
];
const still = () => tt.until(() => !document.getAnimations().length);

describe('for a screen reader', () => {
  const CONTROLS = ['button', 'link', 'textbox', 'combobox', 'checkbox', 'radio', 'DisclosureTriangle', 'dialog', 'Date', 'InputTime'];

  for (const lang of ['en', 'ar']) {
    for (const [name, go] of screens(everything({ lang }))) {
      test(`${name} (${lang}): controls have names, headings are in order, and ids are unique`, async () => {
        await go();
        const spoken = await tt.browser.spoken();
        const controls = spoken.filter(({ role }) => CONTROLS.includes(role));
        assert.ok(controls.length > 3, 'there are controls');
        assert.deepEqual(controls.filter((c) => !c.name.trim()), []);

        const page = await tt.run(() => {
          const ids = [...document.querySelectorAll('[id]')].map((el) => el.id);
          const open = document.querySelector('dialog[open]');
          return {
            repeated: ids.filter((id, i) => ids.indexOf(id) !== i),
            levels: [...(open ?? document).querySelectorAll('h1, h2, h3, h4')].filter((el) => el.checkVisibility()).map((el) => Number(el.tagName[1])),
            mains: document.querySelectorAll('main').length,
            lang: document.documentElement.lang,
            // Everything a label or a description points to exists.
            missing: [...document.querySelectorAll('[aria-labelledby], [aria-describedby], label[for]')]
              .flatMap((el) => [el.getAttribute('aria-labelledby'), el.getAttribute('aria-describedby'), el.getAttribute('for')])
              .filter((id) => id && !document.getElementById(id)),
          };
        });
        assert.deepEqual(page.repeated, [], 'ids used twice');
        assert.deepEqual(page.missing, [], 'labels that point nowhere');
        assert.equal(page.mains, 1);
        if (name !== 'setup') assert.equal(page.lang, lang);
        assert.equal(page.levels[0], name.startsWith('a day') || name.startsWith('adding') ? 2 : 1);
        page.levels.forEach((level, i) => assert.ok(!i || level <= page.levels[i - 1] + 1, `heading levels ${page.levels}`));
      });
    }
  }
});

/** The texts on the screen, with their colours and places, and the edges of the fields. The texts then turn invisible. */
function readAndHide() {
  const colorOf = (text) => (text.match(/[\d.]+/g) ?? []).map(Number);
  const canvas = document.createElement('canvas').getContext('2d');
  // Any notation, such as color-mix(), as red, green, blue and opacity.
  const asNumbers = (css) => {
    const [r, g, b, a = 1] = colorOf(css);
    if (css.startsWith('rgb')) return [r, g, b, a];
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = css;
    canvas.fillRect(0, 0, 1, 1);
    const [x, y, z, o] = canvas.getImageData(0, 0, 1, 1).data;
    return [x, y, z, o / 255];
  };
  const part = document.querySelector('dialog[open]') ?? document.body;
  const texts = [];
  const add = (el, text, boxes, css) => {
    const style = getComputedStyle(el);
    if (!el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) || el.closest('.visually-hidden')) return;
    let opacity = 1;
    for (let up = el; up; up = up.parentElement) opacity *= Number(getComputedStyle(up).opacity);
    const [r, g, b, a] = asNumbers(css ?? style.color);
    const size = parseFloat(style.fontSize);
    for (const { left, top, right, bottom } of boxes) {
      const box = [Math.max(0, left), Math.max(0, top), Math.min(innerWidth, right), Math.min(innerHeight, bottom)];
      if (box[2] - box[0] < 2 || box[3] - box[1] < 2) continue;
      const front = document.elementFromPoint((box[0] + box[2]) / 2, (box[1] + box[3]) / 2);
      // A text inside a label or a button that takes the clicks itself still counts. One under a bar doesn't.
      if (front && !front.contains(el) && !el.contains(front) && !front.closest('label, button, .lot')?.contains(el)) continue;
      texts.push({ text: text.trim().slice(0, 40), color: [r, g, b], alpha: a * opacity, box, large: size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) });
    }
  };
  const walk = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode;
    const el = node.parentElement;
    if (!node.textContent.trim() || el.closest('option, svg, noscript, script')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    add(el, node.textContent, [...range.getClientRects()]);
  }
  const fields = [...part.querySelectorAll('input, select')].filter((el) => el.checkVisibility() && !el.closest('.choice'));
  for (const el of fields) {
    const box = el.getBoundingClientRect();
    const inner = { left: box.left + 10, right: box.right - 10, top: box.top + 10, bottom: box.bottom - 10 };
    if (el.matches('select')) add(el, el.selectedOptions[0].textContent, [inner]);
    else if (el.matches('[type=text]')) add(el, el.value || el.placeholder, [inner], el.value ? undefined : getComputedStyle(el, '::placeholder').color);
  }
  const edges = fields.map((el) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return { field: el.id || el.name || el.type, x: Math.round(left), y: Math.round(top + height / 2), width };
  }).filter((e) => e.y < innerHeight);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('*, ::placeholder { -webkit-text-fill-color: transparent !important; transition: none !important; }');
  document.adoptedStyleSheets = [sheet];
  return { texts, edges };
}

describe('contrast', () => {
  for (const scheme of ['light', 'dark']) {
    for (const [work, active] of [['at work', { day: '2026-12-17', in: 540 }], ['off work', null]]) {
      for (const [name, go] of screens(everything({ active }))) {
        test(`${scheme}, ${work}, ${name}: texts and fields stand out`, async () => {
          await go({ scheme });
          const { texts, edges } = await tt.run(readAndHide);
          const { at, width, height } = pixels(await tt.browser.picture());
          assert.ok(texts.length > 8, `found ${texts.length} texts`);
          const weak = [];
          for (const { text, color, alpha, box: [left, top, right, bottom], large } of texts) {
            let least = Infinity;
            for (let i = 0; i <= 12; i += 1) {
              for (let j = 0; j <= 4; j += 1) {
                const behind = at(Math.min(width - 1, Math.floor(left + ((right - left - 1) * i) / 12)), Math.min(height - 1, Math.floor(top + ((bottom - top - 1) * j) / 4)));
                least = Math.min(least, contrast(over(color, alpha, behind), behind));
              }
            }
            if (least < (large ? 3 : 4.5)) weak.push(`“${text}” ${least.toFixed(2)}`);
          }
          for (const { field, x, y } of edges) {
            const outside = at(Math.max(0, x - 3), y);
            const best = Math.max(...[0, 1, 2].map((i) => contrast(at(x + i, y), outside)));
            if (best < 3) weak.push(`the edge of ${field} ${best.toFixed(2)}`);
          }
          assert.deepEqual([...new Set(weak)], []);
        });
      }
    }
  }
});

describe('with the keyboard', () => {
  /** Press Tab until the page begins again, and look at every control on the way. */
  async function tabThrough(check) {
    const seen = [];
    for (let i = 0; i < 120; i += 1) {
      await tt.browser.press('Tab');
      const stop = await tt.run(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        globalThis.stops ??= [];
        if (globalThis.stops[0] === el) return { again: true };
        // Each part of a date or time field is a stop of its own.
        if (globalThis.stops.at(-1) === el) return { same: true };
        globalThis.stops.push(el);
        const { left, top, width, height } = el.getBoundingClientRect();
        // What lies over the control at its top, middle and bottom. It must be the control itself.
        const covered = [0.2, 0.5, 0.8].some((share) => {
          const front = document.elementFromPoint(left + width / 2, top + height * share);
          return !front || !(el.contains(front) || front.contains(el) || front === el.closest('label') || el.closest('label')?.contains(front));
        });
        return { name: el.id || el.getAttribute('aria-label') || el.textContent.trim().slice(0, 30) || el.type, covered, box: { left, top, width, height } };
      });
      if (!stop || stop.again) break;
      if (stop.same) continue;
      seen.push(stop.name);
      assert.equal(stop.covered, false, `${stop.name} has the focus but is hidden`);
      await check?.(stop);
    }
    return seen;
  }

  // The last two are windows enlarged to 200% and 400%. There the bars take a large part of the room.
  for (const size of [[1440, 900], [1280, 585], [768, 600], [390, 700], [720, 450, 2], [320, 256, 6]]) {
    test(`every control can be reached, and none is hidden behind a bar: ${size[0]} × ${size[1]}`, async () => {
      for (const tab of PAGES) {
        await tt.open({ state: everything(), tab, time, size });
        const seen = await tabThrough();
        const expected = await tt.run(() => [...document.querySelectorAll('#app :is(button, a, select, input, summary)')]
          // One choice out of a few is a single stop, on the chosen one.
          .filter((el) => el.checkVisibility() && (el.type !== 'radio' || el.checked)).length);
        assert.equal(seen.length, expected, `${tab}: ${seen.join(', ')}`);
        assert.equal(new Set(seen).size, seen.length);
      }
      await tt.open({ time, size });
      assert.ok((await tabThrough()).length > 20, 'setup');
    });
  }

  for (const scheme of ['light', 'dark']) {
    test(`it is always clear where the focus is: ${scheme}`, async () => {
      // Light parts of the panel are only there by day, dark ones only by night.
      for (const active of [{ day: '2026-12-17', in: 540 }, null]) {
        for (const tab of active ? PAGES : ['week']) {
          await tt.open({ state: everything({ active }), tab, time, scheme, lessMotion: true });
          await tabThrough(async ({ name, box }) => {
            const clip = { x: Math.max(0, box.left - 8), y: Math.max(0, box.top - 8), width: Math.min(box.width + 16, 1440), height: Math.min(box.height + 16, 900) };
            const focused = pixels(await tt.browser.picture(clip));
            await tt.run(() => { document.activeElement.blur(); });
            const plain = pixels(await tt.browser.picture(clip));
            await tt.run(() => { globalThis.stops.at(-1).focus({ preventScroll: true }); });
            let changed = 0;
            for (let y = 0; y < focused.height; y += 1) for (let x = 0; x < focused.width; x += 1) if (contrast(focused.at(x, y), plain.at(x, y)) >= 3) changed += 1;
            // At least a line one pixel thick around the control.
            assert.ok(changed >= box.width + box.height, `${tab}: ${name} changes only ${changed} pixels clearly`);
          });
        }
      }
    });
  }

  for (const scheme of ['light', 'dark']) {
    test(`in the month, today and the day with the focus look different: ${scheme}`, async () => {
      for (const size of [[1440, 900], [390, 844]]) {
        await tt.open({ state: person(), tab: 'month', time, scheme, size, lessMotion: true });
        /** On how many of a cell's four sides there is a clear line, on its edge or just outside it. */
        const lines = async (day) => {
          const box = await tt.run((id) => {
            const el = document.getElementById(id);
            el.scrollIntoView({ block: 'center' });
            const { left, top, width, height } = el.getBoundingClientRect();
            return { x: Math.round(left) - 8, y: Math.round(top) - 8, width: Math.round(width) + 16, height: Math.round(height) + 16 };
          }, `cell-${day}`);
          const { at, width, height } = pixels(await tt.browser.picture(box));
          const paper = at(5, 5);
          const clear = (...point) => contrast(at(...point), paper) >= 3;
          const depths = [2, 3, 4, 5, 6, 7, 8, 9, 10];
          const [x, y] = [Math.floor(width / 2), Math.floor(height / 2)];
          return [
            depths.some((d) => clear(x, d)), depths.some((d) => clear(width - 1 - d, y)),
            depths.some((d) => clear(x, height - 1 - d)), depths.some((d) => clear(d, y)),
          ].filter(Boolean).length;
        };
        assert.ok(await lines('2026-12-17') < 4, 'today has no ring');
        await tt.run(() => { document.getElementById('cell-2026-12-30').focus(); });
        await tt.browser.press('Tab');
        assert.equal(await tt.run(() => document.activeElement.id), 'cell-2026-12-31');
        assert.equal(await lines('2026-12-31'), 4, 'the focus has one');
        // Today is still marked: its cell has another colour than the workday beside it.
        const colour = (day) => tt.run((id) => getComputedStyle(document.getElementById(id)).backgroundColor, `cell-${day}`);
        assert.notEqual(await colour('2026-12-17'), await colour('2026-12-16'));
      }
    });
  }

  test('the first Tab offers to skip the clock and the tabs', async () => {
    for (const [lang, words] of [['en', /^Skip to content$/], ['ar', /^انتقل إلى المحتوى$/]]) {
      for (const [tab, first] of [['week', 'step-back'], ['month', 'step-back'], ['daysOff', 'add-off'], ['settings', 'plan-0']]) {
        await tt.open({ state: everything({ lang }), tab, time });
        await tt.browser.press('Tab');
        assert.equal(await tt.run(() => document.activeElement.id), 'skip');
        assert.match(await tt.text('#skip'), words);
        await tt.browser.press('Enter');
        assert.equal(await tt.run(() => document.activeElement.tagName), 'MAIN');
        assert.equal(await tt.run(() => document.getElementById('app').dataset.tab), tab, 'the same page');
        // The page can be redrawn meanwhile.
        await tt.pass(1);
        await tt.browser.press('Tab');
        assert.equal(await tt.run(() => document.activeElement.id), first);
      }
    }
  });

  test('a dialog keeps the focus inside', async () => {
    await tt.open({ state: everything(), time });
    await tt.click('#day-2026-12-15');
    for (let i = 0; i < 30; i += 1) {
      await tt.browser.press('Tab');
      // Between the last control and the first, the browser's own buttons have the focus.
      assert.ok(await tt.run(() => document.activeElement === document.body || Boolean(document.activeElement.closest('dialog'))));
    }
  });

  test('the whole day can be recorded without a mouse', async () => {
    await tt.open({ state: person(), time: '09:00' });
    const focus = (selector) => tt.run((where) => document.querySelector(where).focus(), selector);
    await focus('#switch');
    await tt.browser.press('Enter');
    await tt.pass(60);
    await tt.browser.press(' ');
    assert.deepEqual((await tt.saved()).days['2026-12-17'], [{ in: 540, out: 600 }]);
    await focus('#day-2026-12-17');
    await tt.browser.press('Enter');
    await tt.until(() => document.querySelector('dialog[open]'));
    await focus('#day-kind-holiday');
    await tt.browser.press(' ');
    await tt.browser.press('Enter');
    await tt.noDialog();
    assert.equal((await tt.saved()).marks['2026-12-17'], 'holiday');
    assert.equal(await tt.run(() => document.activeElement.id), 'day-2026-12-17');
  });

  test('a finger that stays on Enter presses a button once, and the arrows again and again', async () => {
    await tt.open({ state: person(), time: '09:00' });
    await tt.run(() => document.getElementById('switch').focus());
    await tt.browser.press('Enter', { hold: 1200 });
    assert.equal((await tt.saved()).active?.in, 540);
    assert.doesNotMatch(await tt.text('#toast'), /nothing was added/);
    await tt.run(() => document.getElementById('step-back').focus());
    await tt.browser.press('Enter', { hold: 500 });
    const back = await tt.text('#view-title');
    assert.ok(!['December 13 – 19', 'December 6 – 12'].includes(back), back);
  });
});

describe('for hands and eyes', () => {
  /** Controls smaller than this many pixels. A label is part of its tick box, and a link inside a sentence may be small. */
  const smaller = (least) => tt.run((limit) => [...document.querySelectorAll('#app :is(button, a, select, input, summary), dialog :is(button, select, input)')]
    .filter((el) => el.checkVisibility() && !el.closest('p'))
    .map((el) => ({ el, box: (el.closest('label') ?? el).getBoundingClientRect() }))
    .filter(({ box }) => Math.min(box.width, box.height) < limit - 0.5)
    .map(({ el, box }) => `${el.id || el.className} ${Math.round(box.width)} × ${Math.round(box.height)}`), least);

  test('every control is big enough for a mouse, and bigger for a finger', async () => {
    for (const [, go] of screens(everything())) {
      await go({ size: [1440, 900] });
      assert.deepEqual(await smaller(24), []);
      await go({ size: [390, 844], phone: true });
      assert.deepEqual(await smaller(44), []);
    }
  });

  for (const scheme of ['light', 'dark']) {
    test(`High Contrast mode has no backgrounds or shadows, but still shows edges, bars and what is chosen: ${scheme}`, async () => {
      /** The places whose colour is too close to that of the point beside them. */
      const faint = async (places) => {
        const { at } = pixels(await tt.browser.picture());
        return Object.entries(places)
          .filter(([, [[x, y], beside]]) => Math.max(...[x - 1, x, x + 1].map((near) => contrast(at(near, y), at(...beside)))) < 3)
          .map(([name]) => name);
      };
      /** Two points halfway down an element, `on` and `beside` pixels from its left edge. */
      const points = (wanted) => tt.run((list) => Object.fromEntries(list.map(([name, selector, on, beside]) => {
        const { left, top, height } = document.querySelector(selector).getBoundingClientRect();
        return [name, [on, beside].map((x) => [Math.round(left) + x, Math.round(top + height / 2)])];
      })), wanted);

      await tt.open({ state: everything(), time, highContrast: true, scheme });
      // The light goes darker every other second, except in this mode.
      await tt.until(() => document.querySelector('.clock').dataset.beat === 'off');
      assert.deepEqual(await faint(await points([
        ['the Stop button', '#switch', 0, -5],
        ['the light beside “At work”', '.state', 14, -5],
        ['the week’s bar', '.sum .meter', 12, -5],
        ['a day’s bar', '#day-2026-12-14 .bar-plan', 12, -5],
      ])), []);
      assert.match(await tt.run(() => getComputedStyle(document.querySelector('.tabs a[aria-current] span')).textDecorationLine), /underline/);

      await tt.click('#day-2026-12-15');
      await still();
      assert.deepEqual(await faint(await points([
        ['the dialog', 'dialog', 0, 8],
        ['the Save button', 'dialog button[type=submit]', 0, -5],
      ])), []);
    });
  }

  test('with less motion nothing moves or blinks', async () => {
    await tt.open({ state: everything(), time, lessMotion: true });
    await tt.click('#day-2026-12-15');
    assert.equal(await tt.run(() => document.getAnimations().length), 0);
    await tt.browser.press('Escape');
    await tt.noDialog();
    const lamp = () => tt.run(() => [getComputedStyle(document.querySelector('.pulse')).fill, getComputedStyle(document.querySelector('.state'), '::before').opacity]);
    for (const beat of ['on', 'off']) {
      await tt.until((wanted) => document.querySelector('.clock').dataset.beat === wanted, beat);
      assert.deepEqual(await lamp(), ['rgb(255, 224, 74)', '1']);
    }
  });

  test('nothing runs all day: while the clock is on, the page rests between two seconds', async () => {
    await tt.open({ state: everything(), time });
    await still();
    assert.equal(await tt.run(() => document.getAnimations().length), 0);
  });
});
