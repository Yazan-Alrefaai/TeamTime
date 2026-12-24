// Starts the app and connects the saved data to the screens.

import { dayOf, minuteOf, yearOf } from './dates.js';
import { createClock } from './clock.js';
import { openDay, openDayOff, openForgotten, openPlan, openRules } from './dialogs.js';
import { finish, GAP, looksForgotten, planOn } from './hours.js';
import { setupScreen, teamNotice } from './setup.js';
import { dueReminder } from './reminders.js';
import { holidayEntries, holidayNames, readRules, rulesInLink } from './rules.js';
import { createStore, fillNewRules, fromBackup, KEY, newState, toBackup } from './store.js';
import { DEFAULT_TEAM, readTeam } from './team.js';
import { button, guardDoubleClicks, h, hideToast, icon, openDialog, pickFile, saveFile, toast } from './ui.js';
import { daysOffView, monthView, settingsView, weekView } from './views.js';
import { countDays, dateRange, dayOffName, duration, fullDay, setLanguage, t, timeOfDay, weekdayName } from './words.js';
import { monthWorkbook } from './xlsx.js';

const TEAM_KEY = 'teamtime:team';
const DISMISSED_KEY = 'teamtime:install-dismissed';
const SEEN_KEY = 'teamtime:seen';
const RULES_KEY = 'teamtime:rules';
const REMINDERS_KEY = 'teamtime:reminders';
const VIEWS = { week: weekView, month: monthView, daysOff: daysOffView, settings: settingsView };
const root = document.getElementById('app');
const version = document.querySelector('meta[name=version]').content;

/** A file's name in a sentence, read from left to right in Arabic too, the way the computer shows it. */
const inLine = (fileName) => `\u2066${fileName}\u2069`;

const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

// Safari has no install button, only a menu item, and the installed copy starts with empty storage.
const userAgent = navigator.userAgent;
const safari = /Safari\//.test(userAgent) && !/Chrome|Chromium|CriOS|Edg|FxiOS|Firefox|OPR|Android/.test(userAgent);
const touchApple = /iPhone|iPad|iPod/.test(userAgent) || navigator.maxTouchPoints > 1;
// Phones have notifications too, but not for a page that only runs while it's in front.
const canNotify = 'Notification' in window && !/Android|iPhone|iPad|iPod/.test(userAgent);

function openStorage() {
  try {
    const storage = window.localStorage;
    storage.setItem('teamtime:check', '1');
    storage.removeItem('teamtime:check');
    return storage;
  } catch {
    try {
      // Nothing fits in a full storage any more, but the hours in it can still be seen and saved in a backup.
      return window.localStorage.getItem(KEY) === null ? null : window.localStorage;
    } catch {
      return null;
    }
  }
}

function applyLanguage(lang) {
  setLanguage(lang, navigator.language, navigator.languages);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
const deviceLanguage = () => (navigator.language.startsWith('ar') ? 'ar' : 'en');

function run(storage) {
  const store = createStore(storage);
  let clock;
  let view;
  let tabs;
  let draft = null;
  let shownMinute = 0;
  let shownDay = null;
  let lastToggle = 0;
  let snoozed = false;
  let dismissed = false; // The install offer
  let nextPart = null;

  /** Run something that saves. Returns false, with a message on screen, if the browser couldn't store it. */
  function saving(action) {
    hideToast();
    try {
      action();
      return true;
    } catch (error) {
      console.error(error);
      toast(t('saveFailed'));
      return false;
    }
  }
  const undoTo = (before) => ({ id: 'undo', label: t('undo'), keys: 'Control+Z Meta+Z', run: () => { if (saving(() => store.replace(before))) redrawSettings(); } });

  // A dialog about a day has the hours it opened with, and saving it would put those back over newer ones.

  let dayDialog = null;

  /** Everything recorded for a day, to see whether it has changed. */
  function recordOf(day) {
    const { days, marks, halfDays, active } = store.state ?? {};
    return JSON.stringify([days?.[day], marks?.[day], Boolean(halfDays?.includes(day)), active?.day === day && active]);
  }

  /** Another window has saved something. Close the dialog if that was about its day. */
  function closeOldDialog() {
    if (!dayDialog?.dialog.isOpen() || recordOf(dayDialog.day) === dayDialog.was) return;
    dayDialog.dialog.close();
    toast(t('dayChanged', { day: fullDay(dayDialog.day) }));
  }

  /** Whose backup it is, when it was saved and how far its hours go, so nobody picks the wrong file. */
  function aboutBackup({ name, days, lastBackup }) {
    const date = (day) => dateRange(day, day, yearOf(dayOf(Date.now())));
    const recorded = Object.keys(days).filter((day) => days[day].length).sort();
    const row = (label, value) => [h('dt', {}, label), h('dd', {}, value)];
    return h(
      'dl',
      { class: 'rules' },
      name && row(t('nameLabel'), name),
      lastBackup && row(t('savedOn'), date(dayOf(lastBackup))),
      row(t('hoursTitle'), recorded.length ? t('backupHours', { days: countDays(recorded.length), day: date(recorded.at(-1)) }) : t('noHours')),
    );
  }

  const app = {
    get state() { return store.state; },
    team: DEFAULT_TEAM,
    now: Date.now(),
    version,
    tab: 'week',
    weekDay: null, // null follows today
    monthDay: null,
    showEarlier: false, // The earlier days off, open or closed.
    savedOff: null, // The id or key of the days off just saved, until the page has shown them.
    installPrompt: null,
    showInstallOffer() {}, // Set by a page that has a place for it.
    showShareLink() {}, // Set by Settings.

    update: (change) => saving(() => store.update(change)),
    /** Save a change, say so, and offer to undo it. */
    change(message, change) {
      const before = store.state;
      const saved = app.update(change);
      if (saved) toast(message, undoTo(before));
      return saved;
    },
    go(change) {
      Object.assign(app, change);
      render();
    },
    /** Open the next page at one of its parts instead of at the top. */
    showNext: (id) => { nextPart = id; },
    openDay: (day) => { dayDialog = { day, was: recordOf(day), dialog: openDay(app, day) }; },
    openDayOff: (entry) => openDayOff(app, entry),
    openPlan: (plan) => openPlan(app, plan),

    toggleClock(click) {
      // A double click must not start and stop at once. Neither must a second click by someone whose busy computer
      // hadn't shown the first one yet, so this goes by when they clicked, not by when the app hears of it.
      const now = Date.now();
      const late = click.timeStamp ? performance.now() - click.timeStamp : 0; // Without a time, it counts as just clicked.
      if (now - late < lastToggle + 700) return;
      const before = store.state;
      const undo = undoTo(before);
      const { active } = before;
      if (!active) {
        const started = app.update((s) => { s.active ??= { day: dayOf(now), in: minuteOf(now), since: now }; });
        if (started) toast(t('started', { time: timeOfDay(minuteOf(now)) }), undo);
      } else if (looksForgotten(active, planOn(before.plans, active.day), now)) askForgotten();
      else {
        const entry = finish(active, now);
        if (entry.out > entry.in) app.stopWith(entry, undo);
        else if (app.update((s) => { s.active = null; })) toast(t('tooShort'), undo);
      }
      lastToggle = Date.now();
    },
    /** Stop the clock with these hours. `startNow` starts it again at once, for someone back at work the next day. */
    stopWith(entry, undo = undoTo(store.state), startNow = false) {
      const { day } = store.state.active;
      const now = Date.now();
      const stopped = app.update((s) => {
        s.active = startNow ? { day: dayOf(now), in: minuteOf(now), since: now } : null;
        s.days[day] = [...(s.days[day] ?? []), entry].sort((a, b) => a.in - b.in);
      });
      if (stopped) {
        const added = duration(entry.out - entry.in);
        const said = day === dayOf(now) ? t('stopped', { h: added }) : t('stoppedOn', { h: added, day: fullDay(day) });
        toast(startNow ? `${said} ${t('started', { time: timeOfDay(minuteOf(now)) })}` : said, undo);
      }
      return stopped;
    },

    /** Change a festival, a team holiday or an own day off that repeats, for one year: dates, null for not taken, undefined for as calculated. */
    changeHoliday(holiday, change) {
      const said = change === null ? 'offSkipped' : 'offSaved';
      return app.change(t(holiday.removed ? 'offBack' : said, { name: dayOffName(holiday), year: holiday.year }), (s) => {
        if (change === undefined) delete s.changes[holiday.key];
        else s.changes[holiday.key] = change;
      });
    },

    async exportMonth(month, days, summary) {
      const who = store.state.name.replace(/[\\/:*?"<>|\s]+/g, '-');
      const name = month.from.slice(0, 7);
      const file = monthWorkbook(days, {
        date: t('dateLabel'), day: t('dayLabel'), in: t('startTime'), out: t('endTime'), hours: t('hoursTitle'), planned: t('plannedLabel'),
        note: t('noteLabel'), total: t('total'), nextDay: t('nextDay'), running: t('stillRunning'), weekday: weekdayName, dayOff: dayOffName,
      }, { name, summary, rightToLeft: document.documentElement.dir === 'rtl' });
      const fileName = `${['TeamTime', who, name].filter(Boolean).join('-')}.xlsx`;
      const saved = await saveFile(fileName, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', file);
      if (saved) toast(t('exported', { file: inLine(fileName) }));
    },

    async saveBackup() {
      const now = Date.now();
      const text = toBackup({ ...store.state, lastBackup: now }, new Date(now).toISOString());
      const fileName = `TeamTime-backup-${dayOf(now)}.json`;
      if (await saveFile(fileName, 'application/json', text)) {
        let said = 'backupSaved';
        try {
          store.update((s) => { s.lastBackup = now; });
        } catch (error) {
          // The file is safe. Only its date couldn't be noted here.
          console.warn(error);
          said = 'backupSavedOnly';
        }
        render();
        toast(t(said, { file: inLine(fileName) }));
      }
    },
    async chooseBackup() {
      const file = await pickFile('.json,application/json');
      if (!file) return;
      let restored;
      try {
        restored = fromBackup(await file.text());
      } catch (error) {
        console.warn(error);
        toast(t('badBackup'));
        return;
      }
      restored.lang ??= draft?.lang ?? deviceLanguage();
      const apply = () => {
        const before = store.state;
        const ok = saving(() => store.replace(restored));
        if (ok) {
          render();
          toast(t('restored'), before && undoTo(before));
          // A backup from before vacation days and free hours gets the team's values.
          loadTeam();
        }
        return ok;
      };
      if (!store.state) apply();
      else {
        openDialog({
          title: t('restoreTitle'),
          body: [aboutBackup(restored), h('p', {}, t('restoreBody'))],
          submitLabel: t('replace'),
          danger: true,
          submit: apply,
        });
      }
    },
    erase: () => openDialog({
      title: t('eraseTitle'),
      body: h('p', {}, t('eraseBody')),
      submitLabel: t('erase'),
      danger: true,
      submit: () => {
        hideToast();
        storage.removeItem(SEEN_KEY);
        storage.removeItem(REMINDERS_KEY);
        store.erase();
        window.scrollTo(0, 0);
      },
      secondary: { label: t('saveBackup'), run: app.saveBackup },
    }),

    canInstall: () => {
      const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
      return !installed && Boolean(app.installPrompt || safari);
    },
    /** How to install in Safari, which has no button for it. */
    installSteps: () => t(touchApple ? 'safariIos' : 'safariMac'),
    installDismissed: () => dismissed || storage.getItem(DISMISSED_KEY) !== null,
    async install() {
      const prompt = app.installPrompt;
      app.installPrompt = null;
      await prompt.prompt();
      app.showInstallOffer();
    },
    dismissInstall() {
      dismissed = true;
      try {
        storage.setItem(DISMISSED_KEY, '1');
      } catch {
        // Then it stays away until TeamTime is opened again.
      }
      app.showInstallOffer();
    },

    /** When the app was last open while the clock ran. A computer often sleeps soon after its owner leaves. */
    lastSeen: () => Number(storage.getItem(SEEN_KEY)) || null,

    canRemind: canNotify,
    remindersOn: () => Notification.permission === 'granted' && reminded() !== null,
    /** Turn reminders on or off, and return what they are now. Browsers only ask for permission after a click. */
    async setReminders(on) {
      if (!on) {
        storage.removeItem(REMINDERS_KEY);
        return false;
      }
      try {
        if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked.');
        if (!saving(() => storage.setItem(REMINDERS_KEY, '{}'))) return false;
        // Also shows right away if the computer itself is hiding notifications.
        notify(t('remindersOn'), t('remindersSample'), 'sample');
      } catch (error) {
        console.warn(error);
        storage.removeItem(REMINDERS_KEY);
        toast(t('remindersBlocked'));
        return false;
      }
      return true;
    },
  };

  /** The last reminder of each kind, or null while they are off. Not part of the hours, so a backup doesn't carry them. */
  function reminded() {
    try {
      return JSON.parse(storage.getItem(REMINDERS_KEY));
    } catch {
      return null;
    }
  }

  /** Two windows showing the same one use the same tag, so it appears once. */
  function notify(title, body, tag) {
    const { lang, dir } = document.documentElement;
    const note = new Notification(title, { body, tag, lang, dir, icon: 'icons/icon-192.png' });
    note.onclick = () => {
      window.focus();
      note.close();
    };
  }

  function remind() {
    if (!app.canRemind || !app.remindersOn()) return;
    const due = dueReminder(store.state, app.team, app.now);
    const last = reminded();
    if (!due || last[due.kind] === due.id) return;
    try {
      storage.setItem(REMINDERS_KEY, JSON.stringify({ ...last, [due.kind]: due.id }));
    } catch {
      return; // With no record of it, it would come back every minute.
    }
    if (due.kind === 'stop') {
      const { day } = store.state.active;
      const h = duration(due.minutes);
      notify(day === dayOf(app.now) ? t('doneToday', { h }) : t('doneOn', { h, day: weekdayName(day) }), t('remindStopBody'), due.id);
    }
    else notify(t('remindStart'), t('remindStartBody', { time: timeOfDay(due.time) }), due.id);
  }

  function markSeen() {
    if (!store.state?.active) return;
    const { active, plans } = store.state;
    const now = Date.now();
    // Opened again after the person had left: until they say when that was, the last time before it is what helps them.
    if (now - app.lastSeen() > GAP && looksForgotten(active, planOn(plans, active.day), now)) return;
    try {
      storage.setItem(SEEN_KEY, String(now));
    } catch {
      // Only a hint for later, so a full storage doesn't matter here.
    }
  }

  // Rules from a link someone shared. A new person starts setup with them. Anyone else is asked first.

  let setupRules = null;

  /** The rules in the # part of an address, once. The address loses them, so reloading doesn't ask again. */
  function takeLink(hash) {
    if (!hash.startsWith('#rules=')) return null;
    if (location.hash === hash) history.replaceState(null, '', location.pathname + location.search);
    try {
      return rulesInLink(hash);
    } catch (error) {
      console.warn('This link has rules that can’t be read.', error);
      toast(t('badLink'));
      return null;
    }
  }

  /** Kept until setup is done, in storage too, so installing the app halfway through setup doesn't lose them. */
  function keepForSetup(rules) {
    setupRules = rules;
    draft = null;
    try {
      storage.setItem(RULES_KEY, JSON.stringify(rules.raw));
    } catch {
      // This window still has them.
    }
  }

  function rulesForSetup() {
    if (setupRules) return setupRules;
    try {
      const text = storage.getItem(RULES_KEY);
      return text ? readRules(JSON.parse(text)) : null;
    } catch {
      return null;
    }
  }

  /** A new person's first state: from the link's rules if there are any, otherwise from the team's. */
  function startDraft(rules) {
    const today = dayOf(Date.now());
    const state = { ...newState(rules?.team ?? app.team, today), lang: deviceLanguage() };
    if (rules) state.daysOff = holidayEntries(rules.team, today);
    return state;
  }

  // The team's settings can also come late, or not at all, while a new person is already at setup.

  let teamKnown = false; // Until then, app.team is only a general start.
  let draftBefore = null; // The draft as it was before the person changed anything.
  let draftLacksTeam = false;

  const contents = (state) => JSON.stringify({ ...state, lang: null });
  const teamState = () => (draftLacksTeam ? (teamKnown ? 'arrived' : 'missing') : null);
  const teamActions = {
    async retryTeam() {
      if (!await loadTeam()) toast(t('teamStillMissing'));
    },
    /** Start again from the team's settings, with the language and name already given. */
    useTeam() {
      const { lang, name } = draft;
      newDraft();
      Object.assign(draft, { lang, name });
      build();
      document.querySelector('.plan select').focus({ preventScroll: true });
    },
  };

  function newDraft() {
    const rules = rulesForSetup();
    draft = startDraft(rules);
    draftBefore = contents(draft);
    draftLacksTeam = !rules && !teamKnown;
  }

  /** Fill in the team's settings that just arrived, but only offer them to someone who has already chosen something. */
  function showTeamInSetup() {
    if (!draft || rulesForSetup()) return;
    if (contents(draft) !== draftBefore) {
      // Only the notice, because redrawing the form would disturb someone who is typing.
      const notice = document.getElementById('team-notice');
      const onButton = notice.contains(document.activeElement);
      notice.replaceWith(teamNotice(teamState(), teamActions));
      if (onButton) document.getElementById('team-button').focus({ preventScroll: true });
    } else if (draftLacksTeam || contents(startDraft(null)) !== draftBefore) {
      const { lang } = draft;
      newDraft();
      draft.lang = lang;
      refocus(build);
    }
  }

  /** A link that arrives while TeamTime is already open. */
  function openLink(hash) {
    const rules = takeLink(hash);
    if (!rules) return;
    if (store.state) openRules(app, rules.team);
    else {
      keepForSetup(rules);
      refocus(build);
    }
  }

  // Screens

  function build() {
    if (!store.state) {
      // Whatever was open before everything was erased, a new start begins with this week.
      Object.assign(app, { tab: 'week', weekDay: null, monthDay: null });
      if (VIEWS[location.hash.slice(1)]) history.replaceState(null, '', location.pathname + location.search);
      const rules = rulesForSetup();
      if (!draft) newDraft();
      applyLanguage(draft.lang);
      root.dataset.tab = 'setup';
      root.removeAttribute('data-compact');
      document.title = 'TeamTime';
      navigator.clearAppBadge?.().catch(() => {});
      root.replaceChildren(...setupScreen(draft, {
        damaged: store.damaged,
        fromLink: rules && { holidays: holidayNames(draft.daysOff) },
        team: teamState(),
        ...teamActions,
        installSteps: app.canInstall() && !app.installPrompt ? app.installSteps() : null,
        begin: (state) => {
          if (!saving(() => store.replace(state))) return;
          window.scrollTo(0, 0);
          navigator.storage?.persist?.();
        },
        restore: app.chooseBackup,
        redraw: () => refocus(build),
      }));
      clock = null;
      return;
    }
    draft = null;
    // Rules from a shared link were used in setup, or a restored backup took their place.
    setupRules = null;
    storage.removeItem(RULES_KEY);
    applyLanguage(store.state.lang ?? deviceLanguage());
    clock = createClock(app);
    view = h('main', { class: 'view', id: 'content', tabindex: -1 });
    // The first stop for the Tab key. It doesn't change the address, because that says which page is open.
    const skip = h('a', {
      href: '#content',
      class: 'skip',
      id: 'skip',
      onclick: (e) => {
        e.preventDefault();
        view.focus();
      },
    }, t('skip'));
    tabs = h('nav', { class: 'tabs' }, Object.keys(VIEWS).map((id) => h('a', { href: `#${id}`, id: `tab-${id}`, onclick: () => comeBack(id) }, icon(id), h('span', { 'data-label': t(id) }, t(id)))));
    root.replaceChildren(skip, clock.el, tabs, view);
    render();
  }

  /** The tab of the page that is already open changes no address, so its click comes here. */
  function comeBack(tab) {
    if (tab !== app.tab || !(app.weekDay || app.monthDay)) return;
    followToday();
    render();
  }

  /** Redraw while keeping the keyboard focus on the same control. */
  function refocus(draw) {
    const { id } = document.activeElement ?? {};
    draw();
    if (id) document.getElementById(id)?.focus({ preventScroll: true });
  }

  function render() {
    if (!clock) return;
    refocus(() => {
      app.now = Date.now();
      root.dataset.tab = app.tab;
      root.toggleAttribute('data-compact', app.tab !== 'week');
      for (const link of tabs.children) {
        if (link.id === `tab-${app.tab}`) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
      clock.refresh();
      view.replaceChildren(VIEWS[app.tab](app));
      view.querySelector('[data-new]')?.scrollIntoView({ block: 'nearest' });
      app.savedOff = null;
      drawnOn = dayOf(app.now);
      outOfDate = false;
    });
    showBadge();
  }

  /** The dot on the installed app's icon while the clock runs. */
  function showBadge() {
    if (store.state.active) navigator.setAppBadge?.().catch(() => {});
    else navigator.clearAppBadge?.().catch(() => {});
  }

  // Redrawing a page between the press and the release of a click would swallow the click, so it waits until after.
  let pressed = false;
  let redrawAfter = false;
  const release = () => setTimeout(() => {
    pressed = false;
    if (redrawAfter) showChanges();
  });
  window.addEventListener('pointerdown', () => { pressed = true; }, true);
  // The last two are for a button whose release the page never hears of, as after a right click on a Mac.
  for (const ending of ['pointerup', 'pointercancel', 'contextmenu', 'blur']) window.addEventListener(ending, release);

  /**
   * Show new data. Settings already shows what the person changes in it, so it's left alone, unless something else
   * changed it: another window, Undo, or a new day, which can bring other planned hours.
   */
  let outOfDate = false;
  let drawnOn;
  function showChanges() {
    redrawAfter = pressed;
    if (pressed) return;
    if (!clock) showTeamInSetup();
    else if (app.tab !== 'settings') render();
    else if (outOfDate || dayOf(Date.now()) !== drawnOn) {
      const typing = halfTyped();
      if (typing) renderAround(typing);
      else render();
    } else {
      app.now = Date.now();
      clock.refresh();
      showBadge();
      app.showShareLink();
    }
  }

  function redrawSettings() {
    outOfDate = true;
    if (app.tab === 'settings') showChanges();
  }

  /** The field on the page with text in it that isn't saved yet, if there is one. */
  function halfTyped() {
    const el = document.activeElement;
    return view.contains(el) && el.matches('input[type=text], input[type=date]') && el.value !== el.defaultValue ? el : null;
  }

  /** Redraw all of the page but one field. */
  function renderAround(field) {
    const swap = (old, fresh) => {
      if (old === field) return;
      if (old.contains(field)) {
        const parts = [...fresh.children]; // A part leaves the new page when it goes into the old one.
        [...old.children].forEach((child, i) => swap(child, parts[i]));
      } else old.replaceWith(fresh);
    };
    app.now = Date.now();
    clock.refresh();
    swap(view.firstChild, VIEWS[app.tab](app));
    field.dispatchEvent(new Event('redrawn')); // What is said about the field was redrawn too.
    drawnOn = dayOf(app.now);
    outOfDate = false;
  }

  let shownLanguage;
  store.subscribe((state) => {
    const language = state && (state.lang ?? deviceLanguage());
    const rebuild = !state || !clock || language !== shownLanguage;
    shownLanguage = language;
    if (rebuild) refocus(build);
    else showChanges();
  });

  /** The week and the month a person went to with the arrows are only for as long as they stay there. */
  function followToday() {
    app.weekDay = null;
    app.monthDay = null;
  }

  function showTab() {
    if (location.hash.startsWith('#rules=')) {
      openLink(location.hash);
      return;
    }
    // A field saves what was typed when the person leaves it, and the Back button leaves it without a word.
    const field = document.activeElement;
    if (view?.contains(field) && field.matches('input')) field.blur();
    const tab = location.hash.slice(1);
    app.tab = VIEWS[tab] ? tab : 'week';
    followToday();
    render();
    const part = nextPart && document.getElementById(nextPart);
    nextPart = null;
    if (part) {
      part.focus({ preventScroll: true });
      part.scrollIntoView();
    } else window.scrollTo(0, 0);
  }

  // Time passing

  function askForgotten() {
    if (document.querySelector('dialog[open]')) return;
    const { day } = store.state.active;
    dayDialog = { day, was: recordOf(day), dialog: openForgotten(app, { oncancel: () => { snoozed = true; } }) };
  }

  function tick() {
    if (!clock) return;
    app.now = Date.now();
    const minute = Math.floor(app.now / 60_000);
    if (minute === shownMinute) {
      clock.tick();
      return;
    }
    shownMinute = minute;
    const today = dayOf(app.now);
    if (today !== shownDay) followToday();
    shownDay = today;
    showChanges();
    const { active, plans } = store.state;
    if (active && !snoozed && looksForgotten(active, planOn(plans, active.day), app.now)) askForgotten();
    else remind();
    markSeen();
  }

  // The team's shared settings

  /** Returns false if they couldn't be loaded. */
  async function loadTeam() {
    try {
      const response = await fetch('team.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(`team.json: ${response.status}`);
      const raw = await response.json();
      const { team, problems } = readTeam(raw);
      for (const problem of problems) console.warn(`team.json: ${problem}`);
      app.team = team;
      teamKnown = true;
      try {
        storage.setItem(TEAM_KEY, JSON.stringify(raw));
      } catch {
        // Only a copy for when there is no connection.
      }
      // Only from a team.json fetched just now: the copy saved earlier can be older than these settings.
      const s = store.state;
      if (s && (s.vacationDays === undefined || s.freeMinutes === undefined)) {
        try {
          store.update((next) => fillNewRules(next, team));
        } catch (error) {
          console.warn(error);
        }
      }
      showChanges();
      return true;
    } catch (error) {
      console.warn('Using the last known team settings.', error);
      return false;
    }
  }

  async function begin() {
    store.open();
    const known = storage.getItem(TEAM_KEY);
    if (known) {
      try {
        app.team = readTeam(JSON.parse(known)).team;
        teamKnown = true;
      } catch (error) {
        console.warn('The saved copy of the team settings can’t be read.', error);
      }
    }
    const loading = loadTeam();
    let startHash = location.hash;
    const link = takeLink(startHash);
    if (link && !store.state) keepForSetup(link);
    // Only a new person without a link waits, because their week starts from the team's settings.
    if (!store.state && !link) await Promise.race([loading, wait(3000)]);
    app.tab = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'week';
    shownLanguage = store.state ? store.state.lang ?? deviceLanguage() : null;
    build();
    if (link && store.state) openRules(app, link.team);
    tick();
    setInterval(tick, 1000);
    // In an installed app that's already open, a link someone opens arrives here, not in the address.
    window.launchQueue?.setConsumer((params) => {
      if (!params.targetURL) return;
      const { hash } = new URL(params.targetURL);
      // A window that a link opened gets the link twice: in its address, used above, and here.
      if (hash === startHash) startHash = null;
      else openLink(hash);
    });
  }

  // Ctrl+Z, or Cmd+Z on a Mac, presses the Undo button while there is one. Fields keep their own undo, and nothing may
  // change behind a dialog.
  window.addEventListener('keydown', (e) => {
    const undo = document.getElementById('undo');
    if (!undo || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
    if (e.target.closest?.('input, select') || document.querySelector('dialog')) return;
    // An Arabic keyboard has another letter on that key.
    const isZ = e.key.toLowerCase() === 'z' || (e.code === 'KeyZ' && !/^[a-z]$/i.test(e.key));
    if (!isZ) return;
    e.preventDefault();
    undo.click();
  });
  window.addEventListener('hashchange', showTab);
  window.addEventListener('storage', (e) => {
    // Undo would also take back what the other window just did.
    if (!store.reload(e.key)) return;
    hideToast();
    closeOldDialog();
    redrawSettings();
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    app.installPrompt = e;
    app.showInstallOffer();
  });
  window.addEventListener('appinstalled', () => {
    app.installPrompt = null;
    app.showInstallOffer();
  });
  window.addEventListener('pagehide', markSeen);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') {
      markSeen();
      return;
    }
    snoozed = false;
    shownMinute = 0;
    tick();
    loadTeam();
  });
  begin().catch((error) => {
    console.error(error);
    clock = null;
    delete root.dataset.tab;
    root.replaceChildren(h(
      'main',
      { class: 'view' },
      h('h1', {}, 'TeamTime'),
      h('p', {}, t('startFailed')),
      h('div', { class: 'buttons' }, button(t('reload'), () => location.reload(), { cls: 'btn-main', id: 'reload' })),
    ));
  });
}

/** Keep a copy of the app for use offline, and offer new versions when they are ready. */
async function keepOffline() {
  if (version === 'dev' || !('serviceWorker' in navigator)) return;
  let registration;
  let asked = false; // Someone pressed Reload in this window.
  let switched = false; // Someone did in another window, so this one still shows the old version.
  const offer = () => toast(t('updateReady'), {
    label: t('reload'),
    run: () => {
      const { waiting } = registration;
      if (!waiting) {
        location.reload();
        return;
      }
      asked = true;
      waiting.postMessage('activate');
    },
  }, { stay: true });
  const isUpdate = () => Boolean(navigator.serviceWorker.controller);
  let controlled = isUpdate();
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (asked) location.reload();
    else if (controlled) {
      switched = true;
      offer();
    }
    controlled = true; // The first time is only the first visit.
  });
  registration = await navigator.serviceWorker.register('sw.js');
  if (registration.waiting && isUpdate()) offer();
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && isUpdate()) offer();
    });
  });
  // Any later message replaces the offer, so it comes back whenever the app is in front again.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (switched || (registration.waiting && isUpdate())) offer();
    registration.update().catch(() => {});
  });
}

applyLanguage(deviceLanguage());
const storage = openStorage();
if (storage) {
  guardDoubleClicks();
  run(storage);
  keepOffline().catch((error) => console.warn('Offline use is not available.', error));
} else {
  root.replaceChildren(h('main', { class: 'view' }, h('h1', {}, 'TeamTime'), h('p', {}, t('noStorage'))));
}
