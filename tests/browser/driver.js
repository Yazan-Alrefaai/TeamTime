// Opens a real browser and gives the tests a few controls in it, with nothing to install: Edge and Chrome understand
// the DevTools protocol, so one of them only needs to be on the computer.
//
// BROWSER=chrome or BROWSER=edge picks one. Without it, the tests use Edge or Chrome, whichever is there.
// SLOW=6 makes pages six times slower, to find tests that only pass on a fast computer.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const local = process.env.LOCALAPPDATA ?? '';
const PLACES = {
  edge: [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/opt/microsoft/msedge/msedge',
  ],
  chrome: [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    `${local}/Google/Chrome/Application/chrome.exe`,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/opt/google/chrome/chrome',
    '/usr/bin/chromium',
  ],
};
const find = (name) => PLACES[name].find((path) => existsSync(path));

// Long, because a busy computer can need many seconds for one page. A wait ends as soon as the thing is there.
const LIMIT = 30_000;

/** Wait until `check` gives something truthy, and return it. */
async function until(check, what) {
  const end = Date.now() + LIMIT;
  let last;
  do {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await sleep(50);
  } while (Date.now() < end);
  throw new Error(`Waited ${LIMIT / 1000} seconds for ${what}.${last ? ` ${last.message}` : ''}`);
}

/** The text of a call to `fn` with these arguments, to run inside the page. */
const callOf = (fn, args) => `(${fn})(${args.map((arg) => JSON.stringify(arg) ?? 'undefined').join(', ')})`;

// What a click needs to know. It runs in the page, so a control that is covered or off the screen fails, as it would for a person.
function aim(selector) {
  const el = document.querySelector(selector);
  if (!el) return { problem: 'is not on the page' };
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  const box = el.getBoundingClientRect();
  if (!box.width || !box.height) return { problem: 'is not visible' };
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const top = document.elementFromPoint(x, y);
  // A tick box or a choice is often a see-through input inside its label.
  const hit = top && (el.contains(top) || top === el.closest('label'));
  return hit ? { x, y } : { problem: `is covered by ${top ? top.outerHTML.slice(0, 120) : 'nothing, so it is off the screen'}` };
}

// Chrome and Edge

const KEYS = {
  Tab: { code: 'Tab', windowsVirtualKeyCode: 9 },
  Enter: { code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Escape: { code: 'Escape', windowsVirtualKeyCode: 27 },
  ' ': { code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  z: { code: 'KeyZ', windowsVirtualKeyCode: 90 },
  ئ: { code: 'KeyZ', windowsVirtualKeyCode: 90 },
  ...Object.fromEntries([...'0123456789'].map((n) => [n, { code: `Digit${n}`, windowsVirtualKeyCode: 48 + Number(n), text: n }])),
};

async function openChromium(name, path) {
  const profile = await mkdtemp(join(tmpdir(), 'teamtime-test-'));
  const child = spawn(path, [
    // The tests talk to the browser through a pipe. It closes by itself when the pipe does, so no hidden browser is left
    // over, however the tests end.
    '--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--disable-features=Translate', '--lang=en-US',
    // Without this, Edge can start a second copy of itself, and that one doesn't have the pipe.
    '--edge-skip-compat-layer-relaunch', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  const [complaints, toBrowser, fromBrowser] = child.stdio.slice(2);
  let complained = '';
  complaints.setEncoding('utf8').on('data', (text) => { complained = (complained + text).slice(-3000); });
  let closed = '';
  const ended = new Promise((done) => { child.once('exit', (code, signal) => done(signal ?? `code ${code}`)); });

  // Each message ends with a zero byte, and an answer has the number of its question.
  const waiting = new Map();
  let last = 0;
  let rest = '';
  fromBrowser.setEncoding('utf8').on('data', (text) => {
    const messages = (rest + text).split('\0');
    rest = messages.pop();
    for (const { id, error, result } of messages.map((message) => JSON.parse(message))) {
      const call = waiting.get(id);
      waiting.delete(id);
      if (error) call?.failed(new Error(`${call.method}: ${error.message}`));
      else call?.done(result);
    }
  });
  const gone = () => new Error(`${name} has closed.`);
  toBrowser.on('error', () => {}); // Only happens when it has closed.
  ended.then((how) => {
    closed = how;
    for (const call of waiting.values()) call.failed(gone());
  });
  const ask = (method, params, sessionId) => new Promise((done, failed) => {
    if (closed) throw gone();
    last += 1;
    waiting.set(last, { method, done, failed });
    toBrowser.write(`${JSON.stringify({ id: last, method, params, sessionId })}\0`);
  });

  /** Wait for something, but not longer than this. */
  const within = (ms, what) => Promise.race([what, sleep(ms, null, { ref: false })]);
  const tidy = async () => {
    await within(5000, ended);
    child.kill(); // Does nothing if it has ended.
    await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 }).catch(() => {});
  };

  /** The browser's first page, as soon as there is one. */
  const firstPage = async () => {
    let page;
    while (!page) {
      page = (await ask('Target.getTargets')).targetInfos.find((t) => t.type === 'page');
      if (!page) await sleep(50);
    }
    return page;
  };

  try {
    const tab = await within(LIMIT, firstPage().catch(() => null));
    if (!tab) throw new Error(`${name} didn't start${closed && ` and closed with ${closed}`}. It said: ${complained.trim() || 'nothing'}`);
    const { sessionId } = await ask('Target.attachToTarget', { targetId: tab.targetId, flatten: true });
    const send = (method, params = {}) => ask(method, params, sessionId);
    const evaluate = async (expression) => {
      const { result, exceptionDetails: wrong } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (wrong) throw new Error(wrong.exception?.description ?? wrong.text);
      return result.value;
    };
    await send('Page.enable');
    if (process.env.SLOW) await send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
    // A page that is in the background slows its timers down. This one always counts as in front.
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    const { userAgent } = await send('Browser.getVersion');
    await send('Emulation.setUserAgentOverride', { userAgent: userAgent.replace('Headless', ''), acceptLanguage: 'en-US' });

    let before = { x: -100, y: -100, at: 0 }; // The last click

    return {
      name,
      async go(url) {
        await send('Page.navigate', { url });
        await until(() => evaluate('document.readyState === "complete" && location.href !== "about:blank"'), `${url} to load`);
      },
      /** Run a script in every page from now on, before any of the page's own. */
      beforePages: (source) => send('Page.addScriptToEvaluateOnNewDocument', { source }),
      evaluate: (fn, ...args) => evaluate(callOf(fn, args)),
      /** Click a control as a hand does, which doesn't wait for the page before a second click. `during` is something that happens while the button is down. */
      async click(selector, { times = 1, during } = {}) {
        const spot = await evaluate(callOf(aim, [selector]));
        if (spot.problem) throw new Error(`Can't click ${selector}: it ${spot.problem}.`);
        // TeamTime takes a quick second click in the same place for a double click. A person who has found something new
        // there needs longer than this.
        const isNew = selector !== before.selector || !selector.startsWith('#');
        if (isNew && Math.hypot(spot.x - before.x, spot.y - before.y) < 30) await sleep(Math.max(0, before.at + 600 - Date.now()));
        const mouse = (type, clickCount) => send('Input.dispatchMouseEvent', { type, x: spot.x, y: spot.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount });
        await mouse('mouseMoved', 0);
        await Promise.all(Array.from({ length: times }, async (_, i) => {
          const pressed = mouse('mousePressed', i + 1);
          if (during) await pressed.then(during);
          await mouse('mouseReleased', i + 1);
        }));
        // TeamTime redraws the page just after a click. A click that leaves the page ends the wait too.
        await evaluate('new Promise((done) => { setTimeout(done); })').catch(() => {});
        before = { selector, ...spot, at: Date.now() };
      },
      /** Press a key. Held down for `hold` milliseconds, it repeats the way a keyboard does. */
      async press(key, { shift = false, ctrl = false, hold = 0 } = {}) {
        const event = { key, modifiers: (shift ? 8 : 0) + (ctrl ? 2 : 0), ...KEYS[key] };
        const down = { type: event.text ? 'keyDown' : 'rawKeyDown', ...event };
        await send('Input.dispatchKeyEvent', down);
        for (const end = Date.now() + hold; Date.now() < end;) {
          await sleep(50);
          await send('Input.dispatchKeyEvent', { ...down, autoRepeat: true });
        }
        await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event, text: undefined });
      },
      type: (text) => send('Input.insertText', { text }),
      /** Move the mouse to the middle of something, or away from everything. */
      async point(selector) {
        const { x, y } = selector ? await evaluate(callOf(aim, [selector])) : { x: 0, y: 0 };
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      },
      /**
       * Resize the window, or turn it into a phone's screen, and wait until the page has redrawn itself for it. `scale`
       * is how much the computer enlarges everything: 1.5 is the 150% that Windows picks for many laptops.
       */
      async size([width, height, scale = 1], { phone = false } = {}) {
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: phone });
        await send('Emulation.setTouchEmulationEnabled', { enabled: phone });
        await evaluate('new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); })');
      },
      /** Settings of the computer: a light or dark theme, less motion, and high contrast. Or the page as it is on `paper`. */
      async settings({ scheme = 'light', lessMotion = false, highContrast = false, paper = false } = {}) {
        await send('Emulation.setEmulatedMedia', {
          media: paper ? 'print' : '',
          features: [
            { name: 'prefers-color-scheme', value: scheme },
            { name: 'prefers-reduced-motion', value: lessMotion ? 'reduce' : 'no-preference' },
            { name: 'forced-colors', value: highContrast ? 'active' : 'none' },
          ],
        });
      },
      /** A PNG of the window, or of `clip`, a part of it. */
      async picture(clip) {
        // The browser counts from the top of the page, and the tests from the top of the window.
        const [left, top] = await evaluate('[scrollX, scrollY]');
        const part = clip && { clip: { ...clip, x: clip.x + left, y: clip.y + top, scale: 1 } };
        const { data } = await send('Page.captureScreenshot', { format: 'png', ...part });
        return Buffer.from(data, 'base64');
      },
      /** How many sheets of A4 the page takes when it is printed. */
      async sheets() {
        const { data } = await send('Page.printToPDF', { paperWidth: 8.27, paperHeight: 11.69, preferCSSPageSize: true });
        return Buffer.from(data, 'base64').toString('latin1').match(/\/Type\s*\/Page\b/g).length;
      },
      /** What the browser tells a screen reader: a { role, name } for everything on the page. */
      async spoken() {
        const { nodes } = await send('Accessibility.getFullAXTree');
        return nodes.filter((n) => !n.ignored).map((n) => ({ role: n.role?.value, name: n.name?.value ?? '' }));
      },
      /** Why this page can't be installed as an app, if there is anything. */
      async installProblems() {
        const { installabilityErrors } = await send('Page.getInstallabilityErrors');
        const { errors } = await send('Page.getAppManifest');
        return [...installabilityErrors.map((e) => e.errorId), ...errors.map((e) => e.message)];
      },
      async close() {
        await within(3000, ask('Browser.close').catch(() => {}));
        await tidy();
      },
    };
  } catch (error) {
    child.kill();
    await tidy();
    throw error;
  }
}

/** Open the browser that BROWSER names, or Edge or Chrome, whichever is on this computer. */
export async function openBrowser(wanted = process.env.BROWSER) {
  const name = wanted || ['edge', 'chrome'].find(find);
  if (!name) throw new Error('The browser tests need Microsoft Edge or Google Chrome on this computer.');
  if (!PLACES[name]) throw new Error(`BROWSER is ${JSON.stringify(name)}. Use chrome or edge.`);
  const path = find(name);
  if (!path) throw new Error(`BROWSER is ${name}, but it isn't on this computer.`);
  return openChromium(name, path);
}

export { until };
