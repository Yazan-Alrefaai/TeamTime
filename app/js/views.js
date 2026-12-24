// The four pages: week, month, days off and settings.

import { addDays, dayOf, eachDay, fullYear, isDay, makeDay, monthRange, weekRange, yearOf } from './dates.js';
import { appliedDaysOff, listDaysOff, ownOutside } from './daysoff.js';
import { festivalEditor, freeTimeField, planEditor, vacationField, weekStartField } from './editors.js';
import {
  allowanceOn, averageDay, changeAllowance, changePlan, DAY_MINUTES, dayBalance, daysIn, stillToWork, sumUp, vacationDaysUsed,
  weekPlanOn, withFreeTime,
} from './hours.js';
import { holidayNames, rulesLink, rulesOf } from './rules.js';
import { button, choice, field, h, icon, meter, toast } from './ui.js';
import {
  countDays, countWorkdays, dateRange, dayNumber, dayOffName, describeDay, duration, fullDay, hoursMinutes, languages, listOf,
  monthName, standing, t, timeOfDay, weekdayName, weekdayShort,
} from './words.js';

/** Whether these days have a plan to compare with. Hours worked on days off are still ahead of one. */
const isPlanned = ({ target, saved }) => target > 0 || saved > 0;

const offTag = (off) => h('span', { class: `tag tag-${off.kind}` }, icon(off.kind), dayOffName(off));

/**
 * The same top for every page: its title, and its own buttons at the other end. Weeks and months also get arrows.
 * Those come first, so they stay in place under the mouse while the title changes length.
 */
function pageHead(title, { step, isCurrent = true, labels } = {}, ...actions) {
  return h(
    'header',
    { class: 'page-head' },
    step && h(
      'div',
      { class: 'arrows' },
      h('button', { type: 'button', class: 'arrow', id: 'step-back', 'aria-label': labels.previous, onclick: () => step(-1) }, icon('previous')),
      h('button', { type: 'button', class: 'arrow', id: 'step-on', 'aria-label': labels.next, onclick: () => step(1) }, icon('next')),
    ),
    h('h2', { id: 'view-title', 'aria-live': step && 'polite' }, title),
    h('div', { class: 'page-actions' }, !isCurrent && button(labels.current, () => step(0), { id: 'step-now' }), actions),
  );
}

/** Whose week or month it is, only on paper: there the greeting isn't printed. */
const paperName = ({ name }) => name && h('p', { class: 'paper-name' }, name);

/** A figure with its label, and what it's out of, a bar or a note when there is one. */
function stat(label, value, { of, bar, note } = {}) {
  return h(
    'div',
    { class: 'stat' },
    h('p', { class: 'stat-label' }, label),
    h('p', { class: 'stat-value' }, h('b', {}, value), of && h('span', {}, t('of', { h: of }))),
    bar,
    note && h('p', { class: 'stat-note' }, note),
  );
}

// Week

/**
 * Planned and worked hours as a bar, on one scale for the whole week, so a long day has a long bar. Hours over the
 * plan come after a gap, like the extra floors above a building's roof line.
 */
function dayBar(d, longest) {
  const extra = Math.max(0, d.worked - d.target);
  const size = (minutes) => `${(minutes / longest) * 100}%`;
  return h(
    'span',
    { class: 'bar', 'aria-hidden': 'true' },
    d.target > 0 && h('span', { class: 'bar-plan', vars: { '--size': size(d.target), '--fill': Math.min(1, d.worked / d.target) } }),
    extra > 0 && h('span', { class: 'bar-extra', vars: { '--size': size(extra) } }),
  );
}

/** What a day's hours are out of. Once they can't change by themselves any more, also how far over or under that is. */
function dayPlan(d, today, started) {
  const plan = duration(d.target);
  if (!started) return h('span', {}, t('planned', { h: plan }));
  const balance = dayBalance(d, today);
  if (!balance || !d.worked) return h('span', {}, t('of', { h: plan }));
  return [
    h('span', { class: 'row-compared' }, t(balance > 0 ? 'dayOver' : 'dayUnder', { h: duration(Math.abs(balance)), plan })),
    // Phones have no room for more.
    h('span', { class: 'row-of' }, t('of', { h: plan })),
  ];
}

function dayRow(app, d, today, longest) {
  const endOf = (e) => (e.out > DAY_MINUTES ? t('timeNextDay', { time: timeOfDay(e.out) }) : timeOfDay(e.out));
  const times = d.entries.map((e) => `${timeOfDay(e.in)} – ${endOf(e)}`);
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
      (d.target > 0 || d.worked > 0) && dayBar(d, longest),
    ),
    h('span', { class: 'row-hours' }, started && h('b', {}, duration(d.worked)), d.target > 0 && dayPlan(d, today, started)),
    icon('next', 'row-more'),
  ));
}

/** The clock is forgotten most in the first week, so that is when the page says that reminders exist. */
function remindersHint(app, today) {
  const isNew = app.state.startDate > addDays(today, -7);
  return isNew && app.canRemind && !app.remindersOn() && h('p', { class: 'note', id: 'reminders-hint' }, t('remindersHint'), ' ', h('a', { href: '#settings', id: 'to-reminders', onclick: () => app.showNext('reminders-group') }, t('remindersChoose')));
}

export function weekView(app) {
  const { state, team, now } = app;
  const today = dayOf(now);
  const { from, to } = weekRange(app.weekDay ?? today, state.weekStart);
  const days = daysIn(state, team, from, to, now);
  const total = sumUp(days, today);
  const longest = Math.max(1, ...days.map((d) => Math.max(d.worked, d.target)));
  const counts = total.worked > 0 || total.target > 0;
  const compared = counts && isPlanned(total) && from <= today;
  return h(
    'section',
    { 'aria-labelledby': 'view-title' },
    backupNotice(app),
    paperName(state),
    pageHead(dateRange(from, to, yearOf(today)), {
      step: (by) => app.go({ weekDay: by ? addDays(from, by * 7) : null }),
      isCurrent: from <= today && today <= to,
      labels: { previous: t('previousWeek'), next: t('nextWeek'), current: t('goThisWeek') },
    }),
    h(
      'div',
      { class: 'card' },
      h('ol', { class: 'rows' }, days.map((d) => dayRow(app, d, today, longest))),
      h(
        'div',
        { class: 'total' },
        h('b', {}, t('total')),
        h('span', { class: 'row-body' }, compared && h('span', { class: 'total-standing' }, standing(total, to < today && !days.some((d) => d.running))), counts && meter(total.worked, total.target)),
        h('span', { class: 'row-hours' }, h('b', {}, duration(total.worked)), total.target > 0 && h('span', {}, t('of', { h: duration(total.target) }))),
      ),
    ),
    total.saved > 0 && h('p', { class: 'note' }, t('savedWeek', { h: duration(total.saved) })),
    h('p', { class: 'note', id: 'choose-day' }, t('chooseDay')),
    days.some((d) => d.day < state.startDate && d.plan > 0 && !d.target && !d.off) && h(
      'p',
      { class: 'note', id: 'before-start' },
      t('beforeStartNote', { day: dateRange(state.startDate, state.startDate, yearOf(today)) }),
      ' ',
      h('a', { href: '#settings', onclick: () => app.showNext('start-date') }, t('beforeStartChange')),
    ),
    from <= today && today <= to && remindersHint(app, today),
    installPlace(app, () => !app.installDismissed() && installOffer(app, app.dismissInstall)),
  );
}

// Month

function monthCell(app, d, today, month) {
  const started = d.worked > 0 || d.running || (d.day < today && d.target > 0);
  let inside = null;
  if (started) inside = [h('span', { class: 'cell-hours' }, hoursMinutes(d.worked)), d.target > 0 && meter(d.worked, d.target)];
  else if (d.off) inside = h('span', { class: 'cell-name' }, dayOffName(d.off));
  else if (d.target) inside = h('span', { class: 'cell-hours cell-planned' }, hoursMinutes(d.target));
  return h(
    'button',
    {
      type: 'button',
      class: 'cell',
      id: `cell-${d.day}`,
      'aria-label': describeDay(d, today),
      'data-today': d.day === today,
      'data-outside': d.day < month.from || d.day > month.to,
      'data-off': d.off?.kind,
      'data-free': !inside,
      onclick: () => app.openDay(d.day),
    },
    h('span', { class: 'cell-day' }, dayNumber(d.day), d.off && icon(d.off.kind)),
    inside,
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
      target > 0 && h('span', {}, begun ? t('of', { h: hoursMinutes(target) }) : t('planned', { h: hoursMinutes(target) })),
    ),
  );
}

// Nobody plans longer days than this to catch up.
const LONG_DAY = 12 * 60;

/** What is left to do in a month that isn't over, or the average day of one that is. */
function monthAhead(days, today, isOver) {
  if (isOver) {
    const average = averageDay(days);
    return stat(t('averageLabel'), duration(average.minutes), { note: t('averageNote', { n: average.days }) });
  }
  if (!days.some((d) => d.target)) return null;
  const { left, workdays, perDay } = stillToWork(days, today);
  const fits = perDay <= Math.max(LONG_DAY, ...days.map((d) => d.plan));
  const note = workdays ? t(fits ? 'leftNote' : 'leftTooMuch', { days: countWorkdays(workdays), h: duration(perDay) }) : t('leftNone');
  return stat(t('leftLabel'), duration(left), { note: left ? note : t('planDone') });
}

/** People look for a place to enter their free hours. There is none, so this says how they're used. */
function freeHours({ free, freeUsed }, isOver) {
  const left = free - freeUsed;
  const unused = t(isOver ? 'freeUnused' : 'freeHow');
  return stat(t('freeLeftLabel'), duration(left), {
    of: duration(free),
    bar: meter(left, free),
    note: freeUsed ? t('freeSpent', { h: duration(freeUsed) }) : unused,
  });
}

/** What the page says about the month, for whoever gets the Excel file. */
function monthSummary(name, month, total, compared) {
  const { free, freeUsed, saved } = total;
  return [
    [name, monthName(month.from)].filter(Boolean).join(t('comma')),
    compared,
    free > 0 && isPlanned(total) && t('exportFree', { used: duration(freeUsed), left: duration(free - freeUsed), free: duration(free) }),
    saved > 0 && t('savedMonth', { h: duration(saved) }),
  ].filter(Boolean);
}

export function monthView(app) {
  const { state, team, now } = app;
  const today = dayOf(now);
  const month = monthRange(app.monthDay ?? today);
  const from = weekRange(month.from, state.weekStart).from;
  const { to } = weekRange(month.to, state.weekStart);
  const grid = daysIn(state, team, from, to, now);
  const days = grid.filter((d) => d.day >= month.from && d.day <= month.to);
  const freeMinutes = allowanceOn(state, 'freeMinutes', month.from);
  const total = withFreeTime(sumUp(days, today), freeMinutes);
  const isOver = month.to < today;
  const compared = month.from <= today && isPlanned(total) && (total.worked > 0 || total.target > 0) && standing(total, isOver && !days.some((d) => d.running));
  const weeks = Array.from({ length: grid.length / 7 }, (_, i) => grid.slice(i * 7, i * 7 + 7));
  const off = appliedDaysOff(state, team, month.from, month.to);
  return h(
    'section',
    { 'aria-labelledby': 'view-title' },
    paperName(state),
    pageHead(monthName(month.from), {
      step: (by) => app.go({ monthDay: by ? addDays(by < 0 ? month.from : month.to, by) : null }),
      isCurrent: month.from <= today && !isOver,
      labels: { previous: t('previousMonth'), next: t('nextMonth'), current: t('goThisMonth') },
    }, button(t('exportMonth'), () => app.exportMonth(month, days, monthSummary(state.name, month, total, compared)), { id: 'export', iconName: 'download' })),
    h(
      'div',
      { class: 'stats' },
      stat(t('workedLabel'), duration(total.worked), {
        of: total.target > 0 && duration(total.target),
        bar: meter(total.worked, total.target),
        note: compared,
      }),
      monthAhead(days, today, isOver),
      freeMinutes > 0 && isPlanned(total) && freeHours(total, isOver),
    ),
    h(
      'div',
      { class: 'card calendar-card' },
      // Each day's own label says which weekday it is, so this row is only for the eye.
      h('div', { class: 'calendar-row calendar-head', 'aria-hidden': 'true' }, weeks[0].map((d) => h('span', {}, weekdayShort(d.day))), h('span', { class: 'week-head' }, t('week'))),
      h('ol', { class: 'calendar' }, weeks.map((week) => monthWeek(app, week, today, month))),
    ),
    h('p', { class: 'note' }, t('monthCaption')),
    off.length > 0 && [
      h('h3', {}, t('daysOffThisMonth')),
      h('ul', { class: 'legend' }, off.map((d) => h('li', {}, offTag(d), h('span', {}, dateRange(d.from, d.to, yearOf(today)))))),
      total.saved > 0 && h('p', { class: 'note' }, t('savedMonth', { h: duration(total.saved) })),
    ],
  );
}

// Days off

const isShared = (d) => d.source === 'festival' || d.source === 'team';

/** Whether a row is the one the person just saved. */
const isSaved = (app, d) => app.savedOff !== null && (d.id === app.savedOff || d.key === app.savedOff);

function dayOffRow(app, d) {
  const id = encodeURIComponent(d.key);
  const { marks } = app.state;
  // Another day off can have some of its days, and the person may work on others.
  const own = daysIn({ ...app.state, startDate: d.from }, app.team, d.from, d.to, app.now).filter((day) => day.off?.key === d.key);
  const freed = own.reduce((sum, day) => sum + day.saved, 0);
  const worked = own.length ? [] : eachDay(d.from, d.to).filter((day) => marks[day] === 'work');
  const dates = d.from === d.to ? fullDay(d.from) : dateRange(d.from, d.to, yearOf(d.from));
  const inside = [
    h('span', { class: `sign sign-${d.kind}` }, icon(d.kind)),
    h('span', { class: 'off-name' }, h('b', {}, dayOffName(d)), h('span', {}, dates, d.source === 'team' && `, ${t('fromTeam')}`)),
  ];
  if (d.removed) {
    return h('li', { class: 'off off-removed' }, inside, h('span', { class: 'off-side' }, t('notTaken', { year: d.year })), button(t('putBack'), () => app.changeHoliday(d, undefined), { id: `back-${id}` }));
  }
  if (worked.length && isShared(d)) {
    const takeIt = () => app.change(t('offBack', { name: dayOffName(d) }), (s) => { for (const day of worked) delete s.marks[day]; });
    return h('li', { class: 'off off-removed' }, inside, h('span', { class: 'off-side' }, t('workedThrough')), button(t('putBack'), takeIt, { id: `back-${id}` }));
  }
  const nothing = t(worked.length ? 'workedThrough' : 'notWorkday');
  return h('li', {}, h(
    'button',
    { type: 'button', class: 'off', id: `off-${id}`, 'data-new': isSaved(app, d), onclick: () => (d.source === 'mark' ? app.openDay(d.from) : app.openDayOff(d)) },
    inside,
    h('span', { class: 'off-side' }, freed > 0 ? t('hoursOff', { h: duration(freed) }) : nothing),
    icon('next', 'row-more'),
  ));
}

const dayOffList = (app, list) => h('ul', { class: 'offs' }, list.map((d) => dayOffRow(app, d)));

/** Days off with a heading for each year but this one. What began in an earlier year and isn't over is with this year's. */
function dayOffYears(app, list, thisYear) {
  const today = dayOf(app.now);
  const yearIn = (d) => (d.to >= today ? Math.max(thisYear, yearOf(d.from)) : yearOf(d.from));
  return [...new Set(list.map(yearIn))].map((year) => [
    year !== thisYear && h('h4', {}, String(year)),
    dayOffList(app, list.filter((d) => yearIn(d) === year)),
  ]);
}

/** What becomes of the vacation days that are left, while a year is ending. Early in the next one, how many were taken. */
function yearsTurn(state, team, today, left) {
  const year = yearOf(today);
  const month = Number(today.slice(5, 7));
  const allowed = (y) => allowanceOn(state, 'vacationDays', makeDay(y, 1, 1));
  if (month >= 10 && left > 0) return t('vacationEnds', { year: year + 1, days: countDays(allowed(year + 1)) });
  if (month > 2) return null;
  const taken = vacationDaysUsed(state, team, year - 1);
  return allowed(year - 1) > 0 && (taken > 0 || yearOf(state.startDate) < year) && t('vacationLast', { year: year - 1, taken, days: countDays(allowed(year - 1)) });
}

/** A year's vacation days, one block each: still free, coming up, and taken. */
function vacationCard(state, team, today, year) {
  const used = vacationDaysUsed(state, team, year);
  const taken = vacationDaysUsed(state, team, year, today);
  const left = state.vacationDays - used;
  const kindOf = (i) => {
    // Of a day that is half used, the block counts as used.
    if (i < Math.floor(left)) return 'left';
    return i < Math.floor(state.vacationDays - taken) ? 'booked' : 'taken';
  };
  const turn = year === yearOf(today) && yearsTurn(state, team, today, left);
  return h('div', { class: 'allowance', id: `vacation-${year}` }, stat(t('vacationYear', { year }), String(Math.max(0, left)), {
    of: countDays(state.vacationDays),
    bar: h('span', { class: 'allowance-days', 'data-many': state.vacationDays > 30, 'aria-hidden': 'true' }, Array.from({ length: state.vacationDays }, (_, i) => h('span', { 'data-day': kindOf(i) }))),
    note: [t('vacationSplit', { taken, booked: used - taken }), left < 0 && h('b', {}, ` ${t('vacationOver', { days: countDays(-left) })}`), turn && h('span', { class: 'allowance-turn' }, turn)],
  }));
}

export function daysOffView(app) {
  const { state, team, now } = app;
  const today = dayOf(now);
  const thisYear = yearOf(today);
  // Marked day by day as something else, or as a holiday after skipping it, so those days have rows of their own.
  const replaced = (d) => (isShared(d) || d.removed) && eachDay(d.from, d.to).every((day) => {
    const mark = state.marks[day] ?? 'work';
    return d.removed ? mark === 'holiday' : mark !== 'work';
  });
  const [first, last] = [makeDay(thisYear - 1, 1, 1), addDays(today, 365)];
  const outside = ownOutside(state, team, first, last);
  const all = [
    ...outside.filter((d) => d.to < first),
    ...listDaysOff(state, team, first, last, { withRemoved: true }),
    ...outside.filter((d) => d.from > last),
  ].filter((d) => !replaced(d));
  const coming = all.filter((d) => d.to >= today);
  // Vacation days count from January 1, so the person's own days off from before the start date are listed too. The
  // office's holidays from before it weren't theirs, unless they moved one there, maybe by a slip. Newest first, the way
  // a history reads.
  const earlier = all.filter((d) => d.to < today && (!isShared(d) || d.changed || d.to >= state.startDate)).reverse();
  // One that was just saved and is already over goes under Earlier, so that opens to show it.
  if (earlier.some((d) => isSaved(app, d)) && !coming.some((d) => isSaved(app, d))) app.showEarlier = true;
  // Someone who started counting this year may have taken days off before that, and not know they can be added.
  const askEarlier = state.startDate > makeDay(thisYear, 1, 1) && !earlier.some((d) => !isShared(d) && d.to < state.startDate);
  return h(
    'section',
    { 'aria-labelledby': 'view-title' },
    pageHead(t('daysOff'), {}, button(t('addDaysOff'), () => app.openDayOff(null), { cls: 'btn-main', iconName: 'plus', id: 'add-off' })),
    // Next year's days too, once some of them are booked.
    state.vacationDays > 0 && h('div', { class: 'stats' }, [thisYear, thisYear + 1]
      .filter((year) => year === thisYear || vacationDaysUsed(state, team, year) > 0)
      .map((year) => vacationCard(state, team, today, year))),
    askEarlier && h('p', { class: 'note', id: 'earlier-note' }, t('earlierNote', { year: thisYear })),
    h('h3', {}, t('comingUp')),
    !coming.some((d) => d.from <= last) && h('p', { class: 'note' }, t('nothingComing')),
    dayOffYears(app, coming, thisYear),
    h('p', { class: 'note' }, t('holidaysFilled'), ' ', h('a', { href: '#settings', id: 'to-holidays', onclick: () => app.showNext('office-holidays') }, t('holidaysChoose'))),
    earlier.length > 0 && h(
      'details',
      { id: 'earlier', open: app.showEarlier, ontoggle: (e) => { app.showEarlier = e.target.open; } },
      h('summary', { id: 'earlier-summary' }, icon('next'), t('earlier')),
      dayOffYears(app, earlier, thisYear),
    ),
  );
}

// Settings

/** The README, at the part for the people who use TeamTime. */
const GUIDE = {
  en: 'https://github.com/yazan-alrefaai/TeamTime#using-teamtime',
  ar: 'https://github.com/yazan-alrefaai/TeamTime#بالعربية',
};

/** The day the plan counts from. One that can't be used stays as it was entered, with the reason beside it. */
function startDateField(app, today) {
  const error = h('p', { class: 'error', id: 'start-date-error', role: 'alert' });
  const problemWith = (day) => {
    if (!isDay(day) || day > dayOf(Date.now())) return 'badStartDate';
    return day < '2000-01-01' ? 'badStartYear' : null;
  };
  const explain = (problem) => {
    const { startDate } = app.state;
    // Looked up, because the page around the field can have been redrawn while someone is in it, or be gone.
    const place = document.getElementById('start-date-error');
    if (place) place.textContent = problem ? t(problem, { day: dateRange(startDate, startDate, yearOf(today)) }) : '';
    if (problem) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  };
  // The box reports every digit of a date as it's typed, and the days on the way there aren't the one that is meant. So
  // a typed date waits until the person leaves the box or presses Enter. One chosen from the calendar is saved at once.
  let typing = false;
  let waiting = false;
  const save = () => {
    waiting = false;
    const day = fullYear(input.value);
    const problem = problemWith(day);
    if (!problem && day !== app.state.startDate) app.update((s) => { s.startDate = day; });
    explain(problem);
  };
  const input = h('input', {
    type: 'date',
    id: 'start-date',
    value: app.state.startDate,
    max: today,
    onkeydown: (e) => {
      typing = true;
      if (e.key === 'Enter' && waiting) save();
    },
    onchange: () => {
      if (!typing) save();
      else {
        waiting = true;
        explain(null);
      }
    },
    onblur: () => {
      typing = false;
      if (waiting) save();
    },
    onredrawn: () => { if (input.hasAttribute('aria-invalid')) explain(problemWith(fullYear(input.value))); },
  });
  return field(t('countFrom'), input, t('countNote'), error);
}

export function settingsView(app) {
  const { state } = app;
  const today = dayOf(app.now);
  const later = state.plans.slice(1).filter((p) => p.from > today);
  return h(
    'section',
    { class: 'settings', 'aria-labelledby': 'view-title' },
    pageHead(t('settings')),
    h(
      'div',
      { class: 'group' },
      planEditor(h('h3', {}, t('yourWeek')), weekPlanOn(state.plans, today), state.weekStart, (minutes) => app.update((s) => {
        s.plans = changePlan(s.plans, dayOf(Date.now()), minutes);
      })),
      h('p', { class: 'note' }, t('planNote')),
      h(
        'div',
        { class: 'buttons' },
        later.map((p) => button(
          t('planFrom', { day: dateRange(p.from, p.from, yearOf(today)), week: t('aWeek', { h: duration(p.minutes.reduce((a, b) => a + b)) }) }),
          () => app.openPlan(p),
          { iconName: 'pencil', id: `plan-from-${p.from}` },
        )),
        button(t('planOtherDay'), () => app.openPlan(null), { iconName: 'plus', id: 'plan-other-day' }),
      ),
      h(
        'div',
        { class: 'fields' },
        weekStartField(state.weekStart, (weekStart) => {
          app.update((s) => { s.weekStart = weekStart; });
          app.go({});
        }),
        startDateField(app, today),
      ),
    ),
    h(
      'div',
      { class: 'group' },
      h('h3', {}, t('timeOff')),
      h(
        'div',
        { class: 'fields' },
        vacationField(state.vacationDays, (days) => app.update((s) => changeAllowance(s, 'vacationDays', days, dayOf(Date.now())))),
        freeTimeField(state.freeMinutes, (minutes) => app.update((s) => changeAllowance(s, 'freeMinutes', minutes, dayOf(Date.now())))),
      ),
      h('p', { class: 'note' }, t('timeOffNote')),
    ),
    h(
      'div',
      { class: 'group', id: 'office-holidays', tabindex: -1, 'aria-label': t('officeHolidays') },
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
    ),
    h(
      'div',
      { class: 'group' },
      h('h3', {}, t('nameAndLanguage')),
      h(
        'div',
        { class: 'fields' },
        field(t('yourName'), h('input', {
          type: 'text', id: 'name', value: state.name, maxlength: 80, autocomplete: 'given-name', onchange: (e) => app.update((s) => { s.name = e.target.value.trim(); }),
        }), t('nameNote')),
        choice('lang', t('language'), Object.entries(languages), state.lang, (lang) => app.update((s) => { s.lang = lang; })),
      ),
    ),
    app.canRemind && remindersGroup(app),
    shareGroup(app),
    backupGroup(app, today),
    installPlace(app, () => installOffer(app)),
    h('p', { class: 'note version' }, t('version', { v: app.version }), ' · ', h('a', { href: GUIDE[document.documentElement.lang], id: 'guide', target: '_blank', rel: 'noopener' }, t('guide'))),
  );
}

function remindersGroup(app) {
  const tick = h('input', {
    type: 'checkbox',
    id: 'reminders',
    checked: app.remindersOn(),
    'aria-describedby': 'reminders-note',
    onchange: async () => { tick.checked = await app.setReminders(tick.checked); },
  });
  return h(
    'div',
    { class: 'group', id: 'reminders-group', tabindex: -1, 'aria-label': t('reminders') },
    h('h3', {}, t('reminders')),
    h('label', { class: 'check' }, tick, h('span', {}, t('remindMe'))),
    h('p', { class: 'note', id: 'reminders-note' }, t('remindNote')),
  );
}

/** A link with the person's rules, to send to the people they work with. */
function shareGroup(app) {
  const rules = () => rulesOf(app.state, dayOf(Date.now()));
  const link = () => rulesLink(rules(), `${location.origin}${location.pathname}`);
  const holidays = holidayNames(rules().holidays);
  const input = h('input', {
    type: 'text', id: 'share-link', value: link(), readonly: true, dir: 'ltr', 'aria-label': t('shareLabel'), onfocus: (e) => e.target.select(),
  });
  app.showShareLink = () => { input.value = link(); };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link());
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
    holidays.length > 0 && h('p', { class: 'note', id: 'share-holidays' }, t('shareHolidays', { names: listOf(holidays) })),
    h('p', { class: 'note' }, t('shareSafe')),
  );
}

function backupGroup(app, today) {
  const { lastBackup } = app.state;
  const savedOn = lastBackup && dayOf(lastBackup);
  return h(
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
    ),
    h('div', { class: 'erase' }, h('p', { class: 'note' }, t('eraseNote')), button(t('erase'), app.erase, { cls: 'btn-danger-quiet', id: 'erase' })),
  );
}

// Notices

/**
 * Browsers decide a moment later whether the app can be installed. The offer then appears at the end of the page, where
 * it moves nothing, and nothing else is redrawn, because that would swallow a click or half-typed text.
 */
function installPlace(app, offer) {
  const place = h('div', { class: 'install-place' });
  app.showInstallOffer = () => place.replaceChildren(...[app.canInstall() && offer()].filter(Boolean));
  app.showInstallOffer();
  return place;
}

/** How to install the app. Safari has no install button, so it gets instructions instead. */
function installOffer(app, dismiss) {
  return h(
    'div',
    { class: 'notice' },
    h('p', {}, h('b', {}, t('installTitle')), ' ', app.installPrompt ? t('installNote') : t('installSafari', { steps: app.installSteps() })),
    h(
      'div',
      { class: 'buttons' },
      dismiss && button(t('notNow'), dismiss, { id: 'not-now' }),
      app.installPrompt
        ? button(t('install'), app.install, { cls: 'btn-main', id: 'install' })
        : button(t('saveBackup'), app.saveBackup, { cls: 'btn-main', id: 'install-backup' }),
    ),
  );
}

const BACKUP_EVERY = 30;

function backupNotice(app) {
  const { state } = app;
  const recorded = Object.keys(state.days).sort();
  const last = state.lastBackup ? dayOf(state.lastBackup) : recorded[0];
  const due = recorded.length >= 10 && last <= addDays(dayOf(app.now), -BACKUP_EVERY);
  return due && h('div', { class: 'notice' }, h('p', {}, t('backupDue')), button(t('saveBackup'), app.saveBackup, { cls: 'btn-main', id: 'due-backup' }));
}
