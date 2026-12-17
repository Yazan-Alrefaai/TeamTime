// The four pages: week, month, days off and settings.

import { addDays, dayOf, fullYear, isDay, makeDay, monthRange, weekRange, yearOf } from './dates.js';
import { listDaysOff } from './daysoff.js';
import { festivalEditor, freeTimeField, planEditor, vacationField, weekStartField } from './editors.js';
import { changePlan, daysIn, sumUp, vacationDaysUsed, withFreeTime } from './hours.js';
import { rulesLink, rulesOf } from './rules.js';
import { button, choice, field, h, icon, meter, toast } from './ui.js';
import {
  countDays, dateRange, dayNumber, dayOffName, describeDay, duration, fullDay, hoursMinutes, languages, monthName,
  standing, t, timeOfDay, weekdayName, weekdayShort,
} from './words.js';

const offTag = (off) => h('span', { class: `tag tag-${off.kind}` }, icon(off.kind), dayOffName(off));

/** Title with arrows to step through weeks or months, a way back to the current one, and the page's own actions. */
function stepper(title, step, isCurrent, labels, ...actions) {
  return h(
    'header',
    { class: 'stepper' },
    h('button', { type: 'button', class: 'arrow', id: 'step-back', 'aria-label': labels.previous, onclick: () => step(-1) }, icon('previous')),
    h('h2', { id: 'view-title', 'aria-live': 'polite' }, title),
    h('button', { type: 'button', class: 'arrow', id: 'step-on', 'aria-label': labels.next, onclick: () => step(1) }, icon('next')),
    h('div', { class: 'stepper-actions' }, !isCurrent && button(labels.current, () => step(0), { id: 'step-now' }), actions),
  );
}

/** A figure with its label, and what it's out of, a bar or a note when there is one. */
function stat(label, value, { of, bar, note, cls = '' } = {}) {
  return h(
    'div',
    { class: `stat ${cls}` },
    h('p', { class: 'stat-label' }, label),
    h('p', { class: 'stat-value' }, h('b', {}, value), of && h('span', {}, t('of', { h: of }))),
    bar && meter(...bar),
    note && h('p', { class: 'stat-note' }, note),
  );
}

// Week

function dayRow(app, d, today) {
  const times = d.entries.map((e) => `${timeOfDay(e.in)} – ${timeOfDay(e.out)}`);
  if (d.running) times.push(`${timeOfDay(d.running.in)} – ${t('now')}`);
  let status = null;
  if (d.off) status = offTag(d.off);
  else if (!times.length) {
    if (!d.plan) status = t('noPlan');
    else if (!d.target) status = t('beforeStart');
    else if (d.day <= today) status = t(d.day === today ? 'noHoursYet' : 'noHours');
  }
  const started = d.worked > 0 || d.running || (d.day <= today && d.target > 0);
  return h('li', {}, h(
    'button',
    { type: 'button', class: 'row', id: `day-${d.day}`, 'data-today': d.day === today, onclick: () => app.openDay(d.day) },
    h('span', { class: 'row-date' }, h('b', {}, dayNumber(d.day)), h('span', {}, weekdayName(d.day))),
    h(
      'span',
      { class: 'row-body' },
      h('span', { class: 'row-times' }, times.map((text) => h('span', {}, text)), status),
      d.target > 0 && meter(d.worked, d.target),
    ),
    h(
      'span',
      { class: 'row-hours' },
      started && h('b', {}, duration(d.worked)),
      d.target > 0 && h('span', {}, started ? t('of', { h: duration(d.target) }) : `${duration(d.target)} ${t('planned')}`),
    ),
  ));
}

export function weekView(app) {
  const { state, team, now } = app;
  const today = dayOf(now);
  const { from, to } = weekRange(app.weekDay ?? today, state.weekStart);
  const days = daysIn(state, team, from, to, now);
  const total = sumUp(days, today);
  const isCurrent = from <= today && today <= to;
  return h(
    'section',
    { 'aria-labelledby': 'view-title' },
    notices(app),
    stepper(dateRange(from, to, yearOf(today)), (by) => app.go({ weekDay: by ? addDays(from, by * 7) : null }), isCurrent, {
      previous: t('previousWeek'), next: t('nextWeek'), current: t('goThisWeek'),
    }),
    h(
      'div',
      { class: 'card' },
      h('ol', { class: 'rows' }, days.map((d) => dayRow(app, d, today))),
      h(
        'div',
        { class: 'total' },
        h('span', {}, t('total')),
        h('span', { class: 'total-standing' }, from <= today && standing(total, to < today)),
        h('span', { class: 'row-hours' }, h('b', {}, duration(total.worked)), h('span', {}, t('of', { h: duration(total.target) }))),
      ),
    ),
    total.saved > 0 && h('p', { class: 'note' }, t('savedWeek', { h: duration(total.saved) })),
    h('p', { class: 'note' }, t('chooseDay')),
  );
}

// Month

function monthCell(app, d, today, month) {
  const started = d.worked > 0 || d.running || (d.day < today && d.target > 0);
  return h(
    'button',
    {
      type: 'button',
      class: 'cell',
      id: `cell-${d.day}`,
      'aria-label': describeDay(d),
      'data-today': d.day === today,
      'data-outside': d.day < month.from || d.day > month.to,
      'data-off': Boolean(d.off),
      onclick: () => app.openDay(d.day),
    },
    h('span', { class: 'cell-day' }, dayNumber(d.day), d.off && icon(d.off.kind)),
    h('span', { class: 'cell-hours' }, started && hoursMinutes(d.worked)),
    started && d.target > 0 && meter(d.worked, d.target),
  );
}

/** A week's seven days and its total: beside them on wide screens, below them on phones. */
function monthWeek(app, week, today, month) {
  const { worked, target } = sumUp(week, today);
  const begun = worked > 0 || (week[0].day <= today && target > 0);
  return h(
    'li',
    { class: 'calendar-row' },
    week.map((d) => monthCell(app, d, today, month)),
    h(
      'p',
      { class: 'week-sum' },
      (begun || target > 0) && h('span', { class: 'week-sum-label' }, t('week')),
      begun && h('b', {}, hoursMinutes(worked)),
      begun ? h('span', {}, t('of', { h: hoursMinutes(target) })) : target > 0 && h('span', {}, `${hoursMinutes(target)} ${t('planned')}`),
    ),
  );
}

export function monthView(app) {
  const { state, team, now } = app;
  const today = dayOf(now);
  const month = monthRange(app.monthDay ?? today);
  const from = weekRange(month.from, state.weekStart).from;
  const { to } = weekRange(month.to, state.weekStart);
  const grid = daysIn(state, team, from, to, now);
  const days = grid.filter((d) => d.day >= month.from && d.day <= month.to);
  const total = withFreeTime(sumUp(days, today), state.freeMinutes);
  const weeks = Array.from({ length: grid.length / 7 }, (_, i) => grid.slice(i * 7, i * 7 + 7));
  const off = listDaysOff(state, team, month.from, month.to);
  return h(
    'section',
    { 'aria-labelledby': 'view-title' },
    stepper(monthName(month.from), (by) => app.go({ monthDay: by ? addDays(by < 0 ? month.from : month.to, by) : null }), month.from <= today && today <= month.to, {
      previous: t('previousMonth'), next: t('nextMonth'), current: t('goThisMonth'),
    }, button(t('exportMonth'), () => app.exportMonth(month, days), { id: 'export', iconName: 'download' })),
    h(
      'div',
      { class: 'stats' },
      stat(t('workedLabel'), duration(total.worked), {
        bar: [total.worked, total.target],
        note: month.from <= today && standing(total, month.to < today),
      }),
      stat(t('plannedLabel'), duration(total.target)),
      state.freeMinutes > 0 && stat(t('freeLeftLabel'), duration(total.free - total.freeUsed), { of: duration(total.free) }),
    ),
    h(
      'div',
      { class: 'card calendar-card' },
      h('p', { class: 'note' }, t('monthCaption')),
      // Each day's own label says which weekday it is, so this row is only for the eye.
      h('div', { class: 'calendar-row calendar-head', 'aria-hidden': 'true' }, weeks[0].map((d) => h('span', {}, weekdayShort(d.day))), h('span', { class: 'week-head' }, t('week'))),
      h('ol', { class: 'calendar' }, weeks.map((week) => monthWeek(app, week, today, month))),
    ),
    total.saved > 0 && h('p', { class: 'note' }, t('savedMonth', { h: duration(total.saved) })),
    off.length > 0 && [
      h('h3', {}, t('daysOffThisMonth')),
      h('ul', { class: 'legend' }, off.map((d) => h('li', {}, offTag(d), h('span', {}, dateRange(d.from, d.to, yearOf(today)))))),
    ],
  );
}

// Days off

function dayOffRow(app, d, thisYear) {
  const id = encodeURIComponent(d.key);
  const freed = daysIn({ ...app.state, startDate: d.from }, app.team, d.from, d.to, app.now)
    .reduce((sum, day) => sum + day.saved, 0);
  const dates = d.from === d.to && yearOf(d.from) === thisYear ? fullDay(d.from) : dateRange(d.from, d.to, thisYear);
  const inside = [
    h('span', { class: `sign sign-${d.kind}` }, icon(d.kind)),
    h('span', { class: 'off-name' }, h('b', {}, dayOffName(d)), h('span', {}, dates, d.source === 'team' && `, ${t('fromTeam')}`)),
  ];
  if (d.removed) {
    return h('li', { class: 'off off-removed' }, inside, h('span', { class: 'off-side' }, t('notTaken')), button(t('putBack'), () => app.changeHoliday(d.key, undefined), { id: `back-${id}` }));
  }
  return h('li', {}, h(
    'button',
    { type: 'button', class: 'off', id: `off-${id}`, onclick: () => (d.source === 'mark' ? app.openDay(d.from) : app.openDayOff(d)) },
    inside,
    h('span', { class: 'off-side' }, freed > 0 ? `−${duration(freed)}` : t('noPlan')),
  ));
}

/** How many of the year's vacation days are used, counting ones already planned. */
function vacationSummary(state, team, year) {
  const used = vacationDaysUsed(state, team, year);
  const left = state.vacationDays - used;
  return stat(t('vacationYear', { year }), String(used), {
    of: countDays(state.vacationDays),
    bar: [used, state.vacationDays],
    note: t(left < 0 ? 'vacationOver' : 'vacationLeft', { days: countDays(Math.abs(left)) }),
    cls: 'allowance',
  });
}

export function daysOffView(app) {
  const { state, team, now } = app;
  const today = dayOf(now);
  const thisYear = yearOf(today);
  const all = listDaysOff(state, team, makeDay(thisYear, 1, 1), addDays(today, 365), { withRemoved: true });
  const coming = all.filter((d) => d.to >= today);
  const earlier = all.filter((d) => d.to < today && d.to >= state.startDate && !d.removed);
  return h(
    'section',
    { 'aria-labelledby': 'view-title' },
    state.vacationDays > 0 && vacationSummary(state, team, thisYear),
    h('header', { class: 'view-head' }, h('h2', { id: 'view-title' }, t('comingUp')), button(t('addDaysOff'), () => app.openDayOff(null), { cls: 'btn-main', iconName: 'plus', id: 'add-off' })),
    coming.length ? h('ul', { class: 'offs' }, coming.map((d) => dayOffRow(app, d, thisYear))) : h('p', { class: 'note' }, t('nothingComing')),
    h('h3', {}, t('officeHolidays')),
    h('p', { class: 'note' }, t('holidaysNote')),
    festivalEditor(state.festivals, today, (id, days) => app.update((s) => {
      if (days) s.festivals[id] = days;
      else {
        delete s.festivals[id];
        // Switching a holiday on again starts fresh, without old edits to its dates.
        for (const key of Object.keys(s.changes)) if (key.startsWith(`${id}@`)) delete s.changes[key];
      }
    })),
    earlier.length > 0 && h('details', {}, h('summary', {}, t('earlier')), h('ul', { class: 'offs' }, earlier.map((d) => dayOffRow(app, d, thisYear)))),
  );
}

// Settings

export function settingsView(app) {
  const { state } = app;
  const today = dayOf(app.now);
  const plan = state.plans.at(-1).minutes;
  const savedOn = state.lastBackup && dayOf(state.lastBackup);
  return h(
    'section',
    { class: 'settings', 'aria-labelledby': 'view-title' },
    h('h2', { id: 'view-title', class: 'visually-hidden' }, t('settings')),
    h(
      'div',
      { class: 'group' },
      h('h3', {}, t('yourWeek')),
      planEditor(plan, state.weekStart, (minutes) => app.update((s) => {
        s.plans = changePlan(s.plans, weekRange(today, s.weekStart).from, minutes);
      })),
      h('p', { class: 'note' }, t('planNote')),
      weekStartField(state.weekStart, (weekStart) => {
        app.update((s) => { s.weekStart = weekStart; });
        app.go({});
      }),
      field(t('countFrom'), h('input', {
        type: 'date',
        id: 'start-date',
        value: state.startDate,
        max: today,
        onchange: (e) => {
          const day = fullYear(e.target.value);
          if (isDay(day) && day <= today) app.update((s) => { s.startDate = day; });
        },
      }), t('countNote')),
    ),
    h(
      'div',
      { class: 'group' },
      h('h3', {}, t('timeOff')),
      vacationField(state.vacationDays, (days) => app.update((s) => { s.vacationDays = days; })),
      freeTimeField(state.freeMinutes, (minutes) => app.update((s) => { s.freeMinutes = minutes; })),
    ),
    shareGroup(state, today),
    h(
      'div',
      { class: 'group' },
      h('h3', {}, t('nameAndLanguage')),
      field(t('yourName'), h('input', {
        type: 'text', id: 'name', value: state.name, maxlength: 80, autocomplete: 'given-name', onchange: (e) => app.update((s) => { s.name = e.target.value.trim(); }),
      }), t('nameNote')),
      choice('lang', t('language'), Object.entries(languages), state.lang, (lang) => app.update((s) => { s.lang = lang; })),
      app.canInstall() && installOffer(app),
    ),
    h(
      'div',
      { class: 'group' },
      h('h3', {}, t('backup')),
      h('p', {}, t('backupNote')),
      h('p', { class: 'note' }, savedOn ? t('lastBackup', { day: dateRange(savedOn, savedOn, yearOf(today)) }) : t('noBackup')),
      h(
        'div',
        { class: 'buttons' },
        button(t('saveBackup'), app.saveBackup, { cls: 'btn-main', id: 'save-backup' }),
        button(t('restoreBackup'), app.chooseBackup, { id: 'restore-backup' }),
        button(t('erase'), app.erase, { cls: 'btn-danger-quiet', id: 'erase' }),
      ),
    ),
    h('p', { class: 'note' }, t('version', { v: app.version })),
  );
}

/** A link with the person's rules, to send to the people they work with. */
function shareGroup(state, today) {
  const link = rulesLink(rulesOf(state, today), `${location.origin}${location.pathname}`);
  const input = h('input', {
    type: 'text', id: 'share-link', value: link, readonly: true, dir: 'ltr', 'aria-label': t('shareLabel'), onfocus: (e) => e.target.select(),
  });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast(t('linkCopied'));
    } catch {
      input.focus();
      toast(t('copyFailed'));
    }
  };
  return h(
    'div',
    { class: 'group' },
    h('h3', {}, t('shareTitle')),
    h('p', {}, t('shareNote')),
    h('div', { class: 'share' }, input, button(t('copyLink'), copy, { cls: 'btn-main', id: 'copy-link', iconName: 'link' })),
    h('p', { class: 'note' }, t('shareSafe')),
  );
}

// Notices

/** How to install the app. Safari has no install button, so it gets instructions instead. */
function installOffer(app, dismiss) {
  return h(
    'div',
    { class: 'notice' },
    h('p', {}, h('b', {}, t('installTitle')), ' ', app.installPrompt ? t('installNote') : t('installSafari', { steps: app.installSteps() })),
    h(
      'div',
      { class: 'buttons' },
      app.installPrompt
        ? button(t('install'), app.install, { cls: 'btn-main', id: 'install' })
        : button(t('saveBackup'), app.saveBackup, { cls: 'btn-main', id: 'install-backup' }),
      dismiss && button(t('notNow'), dismiss, { id: 'not-now' }),
    ),
  );
}

const BACKUP_EVERY = 30;

function notices(app) {
  const { state } = app;
  const today = dayOf(app.now);
  const since = addDays(today, -BACKUP_EVERY);
  const backupDue = Object.keys(state.days).length >= 10
    && (state.lastBackup ? dayOf(state.lastBackup) : Object.keys(state.days).sort()[0]) <= since;
  if (app.canInstall() && !app.installDismissed()) return installOffer(app, app.dismissInstall);
  return backupDue && h('div', { class: 'notice' }, h('p', {}, t('backupDue')), button(t('saveBackup'), app.saveBackup, { cls: 'btn-main', id: 'due-backup' }));
}
