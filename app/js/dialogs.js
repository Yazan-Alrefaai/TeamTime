// Dialogs for correcting a day, adding days off and closing a forgotten clock.

import { addDays, dayOf, daysBetween, eachDay, fromClock, fullYear, isDay, minuteOf, msAt, toClock, yearOf } from './dates.js';
import { daysOffByDay, everyYearFrom, listDaysOff } from './daysoff.js';
import { planEditor } from './editors.js';
import {
  changePlan, clockProblem, DAY_MINUTES, elapsed, entryProblems, GAP, isVeryLong, likelyEnd, planBeside, planOn, startsLastNight,
  toEntry, usualStart, weekPlanOn,
} from './hours.js';
import { applyRules, holidayEntries, holidayNames, usesRules } from './rules.js';
import { sampleDay } from './team.js';
import { button, choice, field, h, icon, openDialog, toast } from './ui.js';
import {
  countDays, dateRange, dayOffName, duration, festivalName, fullDay, listOf, t, timeOfDay, weekdayName,
} from './words.js';

const timeInput = (value, label, oninput, props = {}) => h('input', { type: 'time', value, 'aria-label': label, oninput: (e) => oninput(e.target.value), ...props });

/** Correct the hours of a day, or say what kind of day it is. Returns the dialog. */
export function openDay(app, day) {
  const { state, team } = app;
  const now = Date.now();
  const isFuture = day > dayOf(now);
  let active = state.active?.day === day ? state.active : null;
  // The person threw the running clock away, because it was started by mistake.
  let discarded = false;
  let activeStart = active && toClock(active.in);
  // Filled in only when the person forgot to stop: the clock then stops at that time.
  let activeEnd = '';
  let rows = (state.days[day] ?? []).map((e) => ({ start: toClock(e.in), end: toClock(e.out) }));
  if (!rows.length && !active && !isFuture) rows = [{ start: '', end: '' }];

  // What the day would be without a mark on it, for example a festival.
  const usual = daysOffByDay({ ...state, marks: {} }, team, day, day).get(day);
  const usualKind = usual?.kind ?? 'work';
  let kind = state.marks[day] ?? usualKind;
  // A holiday the person skipped still has its name here, so it can be chosen again. Only a holiday: a day marked as
  // vacation or sick gets no name from a skipped one (see listDaysOff), so the dialog mustn't promise it.
  const skipped = listDaysOff(state, team, day, day, { withRemoved: true }).find((d) => d.removed && d.kind === 'holiday');
  const kindLabel = (k) => {
    const named = [usual, skipped].find((d) => d?.kind === k);
    return named ? dayOffName(named) : t(k);
  };

  const list = h('div', { class: 'entries' });
  const sum = h('p', { class: 'entries-sum', 'aria-live': 'polite' });
  // The boxes and the error of the running clock, like those of a row.
  const activeRow = { error: h('p', { class: 'error', role: 'alert' }) };
  const toEntries = () => rows.map((r) => toEntry(fromClock(r.start), fromClock(r.end)));
  const isWhole = (e) => e.in != null && e.out != null && e.out !== e.in;
  const yesterday = addDays(day, -1);
  /** Whether the running clock's new start is last night. The clock then moves to that day. */
  const isLastNight = () => Boolean(active) && startsLastNight(day, fromClock(activeStart), planOn(state.plans, yesterday), Date.now());
  const lengthOf = (e) => duration(e.out - e.in) + (e.out > DAY_MINUTES ? `, ${t('nextDay')}` : '');

  /** Several times on one day are added up, so nobody has to. */
  function addUp() {
    const stopped = active && !isLastNight() ? [toEntry(fromClock(activeStart), fromClock(activeEnd))] : [];
    const whole = [...toEntries(), ...stopped].filter(isWhole);
    sum.textContent = whole.length > 1 ? t('dayTotal', { h: duration(whole.reduce((all, e) => all + e.out - e.in, 0)) }) : '';
  }

  function drawRow(row) {
    const result = h('span', { class: 'entry-length' });
    const remove = h('button', {
      type: 'button',
      class: 'arrow',
      'aria-label': t('remove'),
      onclick: () => {
        rows = rows.filter((r) => r !== row);
        draw();
      },
    }, icon('trash'));
    row.error = h('p', { class: 'error', role: 'alert' });
    const measure = () => {
      const e = toEntry(fromClock(row.start), fromClock(row.end));
      remove.hidden = rows.length === 1 && !row.start && !row.end;
      result.textContent = isWhole(e) ? lengthOf(e) : '';
      row.error.textContent = '';
      addUp();
    };
    measure();
    row.input = timeInput(row.start, t('startTime'), (v) => { row.start = v; measure(); });
    row.endInput = timeInput(row.end, t('endTime'), (v) => { row.end = v; measure(); });
    return h(
      'div',
      { class: 'entry' },
      row.input,
      h('span', { 'aria-hidden': 'true' }, '–'),
      row.endInput,
      result,
      remove,
      row.error,
    );
  }

  function draw() {
    list.replaceChildren(...rows.map(drawRow));
    if (active) {
      const length = h('span', { class: 'entry-now' });
      const moved = h('p', { class: 'note', role: 'status' });
      const measure = () => {
        const e = toEntry(fromClock(activeStart), fromClock(activeEnd));
        length.textContent = isWhole(e) ? lengthOf(e) : t('stillRunning');
        activeRow.error.textContent = '';
        moved.textContent = isLastNight() ? t('startedYesterday', { day: fullDay(yesterday) }) : '';
        addUp();
      };
      measure();
      activeRow.input = timeInput(activeStart, t('startTime'), (v) => { activeStart = v; measure(); });
      activeRow.endInput = timeInput(activeEnd, t('endTime'), (v) => { activeEnd = v; measure(); }, { id: 'active-end' });
      list.append(
        h(
          'div',
          { class: 'entry' },
          activeRow.input,
          h('span', { 'aria-hidden': 'true' }, '–'),
          activeRow.endInput,
          length,
          h('button', {
            type: 'button',
            class: 'arrow',
            id: 'remove-active',
            'aria-label': t('remove'),
            onclick: () => {
              active = null;
              discarded = true;
              draw();
              document.getElementById('add-hours').focus();
            },
          }, icon('trash')),
          activeRow.error,
        ),
        moved,
        h('p', { class: 'note' }, t('stopEarlier')),
      );
    }
    if (discarded) list.append(h('p', { class: 'note', role: 'status' }, t('clockRemoved')));
    addUp();
  }
  draw();

  const planned = planOn(state.plans, day);

  // Going home ill at noon, or a free afternoon.
  const half = h('input', { type: 'checkbox', id: 'half-day', checked: Boolean(state.halfDays?.includes(day)) });
  const halfLine = h('label', { class: 'check' }, half, h('span', {}, t('halfDay')));
  const canBeHalf = () => planned > 0 && (kind === 'vacation' || kind === 'sick');
  halfLine.hidden = !canBeHalf();

  /** A day nobody recorded is one click: the person's usual start, for as long as the day's plan. */
  function usualHours() {
    const start = usualStart(state, day);
    const end = start + planned;
    if (rows[0]?.start !== '' || kind !== 'work' || !planned || start === null || msAt(day, end) > now) return null;
    const offer = button(t('useUsual', { start: timeOfDay(start), end: timeOfDay(end) }), () => {
      rows = [{ start: toClock(start), end: toClock(end) }];
      draw();
      offer.remove();
      rows[0].input.focus();
    }, { id: 'use-usual' });
    return offer;
  }

  // Very long hours are saved the second time, if they are still the same. The ones already there are not asked about.
  const isSame = (a) => (b) => a.in === b.in && a.out === b.out;
  const savedBefore = state.days[day] ?? [];
  let asked = savedBefore;

  function explain(problem, entry) {
    if (problem === 'veryLong') return t(problem, { h: duration(entry.out - entry.in) });
    if (problem === 'clockRunning') return t(problem, { day: fullDay(state.active.day), time: timeOfDay(state.active.in) });
    return t(problem);
  }

  /** Which box to change: the end, unless it's the start that is missing, still to come or in other hours. */
  function boxToChange(problem, entry, row, isTooLate) {
    const start = entry.in == null || problem === 'overlap' || problem === 'clockRunning' || (problem === 'future' && isTooLate);
    return start ? row.input : row.endInput;
  }

  function submit() {
    // Not the time the dialog opened: people get called away and come back to it.
    const now = Date.now();
    rows = rows.filter((r) => r.start || r.end);
    const entries = toEntries();
    const activeIn = active && fromClock(activeStart);
    // An end time on the running clock stops it then, and that time is checked like any other entry.
    const stopped = active && activeEnd ? toEntry(activeIn, fromClock(activeEnd)) : null;
    const lastNight = isLastNight();
    const clockDay = lastNight ? yesterday : day;
    const checked = stopped && !lastNight ? [...entries, stopped] : entries;
    const tooLong = (e, plan) => (isVeryLong(e, plan) && !asked.some(isSame(e)) ? 'veryLong' : null);
    const rowProblems = entryProblems(stopped || discarded ? { ...state, active: null } : state, day, checked, now, activeIn ?? active?.in)
      .slice(0, entries.length).map((p, i) => p ?? tooLong(entries[i], planned));
    let activeProblem = null;
    if (active && (stopped || activeIn !== active.in)) {
      const edited = { ...state, days: { ...state.days, [day]: entries.filter(isWhole) } };
      const others = lastNight ? state.days[yesterday] ?? [] : entries;
      activeProblem = clockProblem(edited, clockDay, stopped ?? { in: activeIn, out: null }, others, now)
        ?? (stopped && tooLong(stopped, planOn(state.plans, clockDay)));
    }
    if (activeProblem || rowProblems.some(Boolean)) {
      draw();
      const wrong = rowProblems.map((p, i) => [p, entries[i], rows[i]]);
      wrong.push([activeProblem, stopped ?? { in: activeIn, out: null }, activeRow]);
      const found = wrong.filter(([p]) => p);
      asked = [...asked, ...found.filter(([p]) => p === 'veryLong').map(([, e]) => e)];
      for (const [p, entry, row] of found) row.error.textContent = explain(p, entry);
      // Of two that overlap, the one the person changed.
      const [p, entry, row] = found.find(([, e]) => !savedBefore.some(isSame(e))) ?? found[0];
      boxToChange(p, entry, row, msAt(row === activeRow ? clockDay : day, entry.in) > now).focus();
      return false;
    }
    // The dialog's day, whatever day the clock moved to: its rows and its mark are saved too.
    return app.change(t('daySaved', { day: fullDay(day) }), (s) => {
      if (checked.length) s.days[day] = checked.sort((a, b) => a.in - b.in);
      else delete s.days[day];
      if (stopped && lastNight) s.days[yesterday] = [...(s.days[yesterday] ?? []), stopped].sort((a, b) => a.in - b.in);
      if (stopped || discarded) s.active = null;
      else if (s.active && active && activeIn !== active.in) Object.assign(s.active, { day: clockDay, in: activeIn, since: msAt(clockDay, activeIn) });
      const isHalf = canBeHalf() && half.checked;
      s.halfDays = (s.halfDays ?? []).filter((d) => d !== day);
      if (isHalf) s.halfDays.push(day);
      if (kind === usualKind && !isHalf) delete s.marks[day];
      else s.marks[day] = kind;
    });
  }

  return openDialog({
    title: fullDay(day),
    subtitle: planned ? t('planned', { h: duration(planned) }) : t('noPlan'),
    body: [
      isFuture
        ? h('p', { class: 'note' }, t('notYet'))
        : h('fieldset', {}, h('legend', {}, t('hoursTitle')), list, sum, h('div', { class: 'buttons' }, usualHours(), button(t('addHours'), () => {
          rows.push({ start: '', end: '' });
          draw();
          rows.at(-1).input.focus();
        }, { iconName: 'plus', id: 'add-hours' }))),
      choice('day-kind', t('dayIs'), [
        ['work', t('normalDay')],
        ...['holiday', 'vacation', 'sick'].map((k) => [k, kindLabel(k), k]),
      ], kind, (value) => {
        kind = value;
        halfLine.hidden = !canBeHalf();
      }),
      halfLine,
    ],
    submitLabel: t('save'),
    submit,
  });
}

const newId = () => Math.random().toString(36).slice(2);

/** Add days off (`entry` is null), or change ones that exist. Shared holidays only change for one year. */
export function openDayOff(app, entry) {
  const today = dayOf(Date.now());
  const shared = entry && entry.source !== 'own';
  const saved = entry && !shared ? app.state.daysOff.find((d) => d.id === entry.id) : null;
  // Most days people add themselves are vacation. Office closures are holidays.
  let kind = entry?.kind ?? 'vacation';
  const first = h('input', { type: 'date', id: 'off-from', value: entry?.from ?? today, required: true });
  const last = h('input', { type: 'date', id: 'off-to', value: entry?.to ?? today, required: true });
  const name = h('input', { type: 'text', id: 'off-name', value: saved?.name ?? '', maxlength: 80, placeholder: t('namePlaceholder') });
  const yearly = h('input', { type: 'checkbox', id: 'off-yearly', checked: saved?.yearly });
  const since = saved?.yearly && yearOf(saved.from);
  const error = h('p', { class: 'error', role: 'alert' });
  const chosen = () => ({ from: fullYear(first.value), to: fullYear(last.value) });
  // The last day follows the first, so a holiday that moves keeps its length, until the person chooses a last day.
  // It never ends before the first.
  const length = daysBetween(first.value, last.value);
  let lastChosen = false;
  first.addEventListener('change', () => {
    const { from, to } = chosen();
    if (isDay(from) && (!lastChosen || from > to)) last.value = addDays(from, lastChosen ? 0 : length);
    showClashes();
  });
  last.addEventListener('change', () => {
    lastChosen = true;
    showClashes();
  });

  /** Days that are already off, or that have hours, are usually a slip. Saying so is enough: it can be meant. */
  const clashes = h('div', { id: 'off-clashes', class: 'clashes', 'aria-live': 'polite' });
  function showClashes() {
    const { from, to } = chosen();
    clashes.replaceChildren();
    // Someone still typing a year can be centuries away for a moment.
    if (!isDay(from) || !isDay(to) || to < from || daysBetween(from, to) > 366) return;
    const { state, team } = app;
    // A shared holiday often lies inside someone's vacation, so only their own days off are compared with the others.
    const off = shared ? new Map() : daysOffByDay({ ...state, daysOff: state.daysOff.filter((d) => d.id !== saved?.id) }, team, from, to);
    const worked = eachDay(from, to).filter((day) => state.days[day]?.length);
    const say = (days) => {
      const [start, end] = [days[0], days.at(-1)];
      return daysBetween(start, end) === days.length - 1 ? dateRange(start, end, yearOf(today)) : countDays(days.length);
    };
    const taken = [...off.keys()].sort();
    const names = listOf([...new Set(taken.map((day) => dayOffName(off.get(day))))]);
    if (taken.length) clashes.append(h('p', { class: 'note' }, t('alreadyOff', { days: say(taken), names })));
    if (worked.length) clashes.append(h('p', { class: 'note' }, t('alreadyWorked', { days: say(worked) })));
  }
  showClashes();

  function submit() {
    const dates = chosen();
    const problem = (!isDay(dates.from) && 'noFirstDay') || (!isDay(dates.to) && 'noLastDay') || (dates.to < dates.from && 'badDates');
    if (problem) {
      error.textContent = t(problem);
      (problem === 'noFirstDay' ? first : last).focus();
      return false;
    }
    app.savedOff = shared ? entry.key : saved?.id ?? newId();
    if (shared) return app.changeHoliday(entry, dates);
    const next = { id: app.savedOff, name: name.value.trim(), kind, ...dates, yearly: yearly.checked };
    if (saved?.yearly && next.yearly) Object.assign(next, everyYearFrom(saved, entry, dates, today));
    const kept = saved?.yearly && !next.yearly ? otherYears() : [];
    return app.change(t('offSaved', { name: dayOffName(next) }), (s) => {
      s.daysOff = saved ? [...s.daysOff.map((d) => (d.id === saved.id ? next : d)), ...kept] : [...s.daysOff, next];
    });
  }

  /** When days off stop repeating, the other years they were already taken in stay, each on its own. */
  function otherYears() {
    const until = entry.from > today ? entry.from : today;
    return listDaysOff({ ...app.state, daysOff: [saved], festivals: {}, marks: {} }, { holidays: [] }, saved.from, until)
      .filter((d) => d.from <= until && d.key !== entry.key)
      .map(({ name: called, kind: was, from, to }) => ({ id: newId(), name: called, kind: was, from, to, yearly: false }));
  }

  const remove = {
    label: shared ? t('notThisYear', { year: entry.year }) : t(saved?.yearly ? 'removeEveryYear' : 'remove'),
    cls: 'btn-danger-quiet',
    run: () => (shared
      ? app.changeHoliday(entry, null)
      : app.change(t('offRemoved', { name: dayOffName(saved) }), (s) => {
        s.daysOff = s.daysOff.filter((d) => d.id !== saved.id);
        for (const key of Object.keys(s.changes)) if (key.startsWith(`own:${saved.id}@`)) delete s.changes[key];
      })),
  };
  const dialog = openDialog({
    title: shared ? dayOffName(entry) : t(entry ? 'editDaysOff' : 'addDaysOff'),
    subtitle: shared ? dateRange(entry.from, entry.to, yearOf(today)) : null,
    body: [
      !shared && choice('off-kind', t('typeLabel'), ['vacation', 'holiday', 'sick'].map((k) => [k, t(k), k]), kind, (value) => { kind = value; }),
      !shared && app.state.vacationDays > 0 && h('p', { class: 'note' }, t('kindNote')),
      !shared && field(t('nameLabel'), name),
      h('div', { class: 'pair' }, field(t('firstDay'), first), field(t('lastDay'), last)),
      error,
      clashes,
      !shared && h('label', { class: 'check' }, yearly, h('span', {}, since && since < yearOf(entry.from) ? t('everyYearSince', { year: since }) : t('everyYear'))),
      saved?.yearly && button(t('notThisYear', { year: entry.year }), () => {
        app.changeHoliday(entry, null);
        dialog.close();
      }, { id: 'skip-year' }),
      entry?.changed && button(t('usualDates'), () => {
        app.changeHoliday(entry, undefined);
        dialog.close();
      }),
    ],
    submitLabel: t('save'),
    submit,
    secondary: entry && remove,
  });
}

/** The clock has been running for a very long time: ask when the person really left. Returns the dialog. */
export function openForgotten(app, { oncancel }) {
  const { state, team } = app;
  const { active } = state;
  const now = Date.now();
  const earlier = (state.days[active.day] ?? []).reduce((sum, e) => sum + e.out - e.in, 0);
  const off = daysOffByDay(state, team, active.day, active.day).get(active.day);
  const remaining = planBeside(off, planOn(state.plans, active.day)) - earlier;
  const input = h('input', { type: 'time', id: 'left-at', value: toClock(likelyEnd(active, remaining, now)) });
  const result = h('p', { class: 'note' });
  const error = h('p', { class: 'error', role: 'alert' });
  const entry = () => toEntry(active.in, fromClock(input.value));
  const measure = () => {
    const e = entry();
    error.textContent = '';
    const added = e.out != null && e.out !== e.in && t('willAdd', { h: duration(e.out - e.in), day: fullDay(active.day) });
    result.textContent = [added, added && e.out > DAY_MINUTES && t('leftNextDay')].filter(Boolean).join(' ');
  };
  input.addEventListener('input', measure);
  measure();

  // Someone who sees this at work the next morning needs today's clock too. The dialog may be there since the evening.
  const startNow = h('input', { type: 'checkbox', id: 'start-now' });
  const startLine = h('label', { class: 'check' }, startNow, h('span', {}, t('startNow')));
  const offerStart = () => { startLine.hidden = active.day >= dayOf(Date.now()); };
  offerStart();
  const offering = setInterval(() => {
    if (startLine.isConnected) offerStart();
    else clearInterval(offering);
  }, 1000);

  // If the app stopped being open well before now, but less than a day after the start, offer that time.
  const seen = app.lastSeen();
  const lastOpen = seen > active.since && seen - active.since < DAY_MINUTES * 60_000 && now - seen > GAP && button(
    t('lastOpen', { time: timeOfDay(minuteOf(seen)) }),
    () => {
      input.value = toClock(minuteOf(seen));
      measure();
      input.focus();
    },
    { id: 'use-last-open' },
  );

  return openDialog({
    title: t('forgotTitle'),
    body: [
      h('p', {}, t('forgotBody', { day: fullDay(active.day), time: timeOfDay(active.in), h: duration(elapsed(active, now)) })),
      field(t('whenLeft'), input),
      lastOpen,
      result,
      error,
      startLine,
    ],
    submitLabel: t('saveHours'),
    submit() {
      const e = entry();
      const [problem] = entryProblems({ ...state, active: null }, active.day, [e], Date.now());
      if (problem) {
        error.textContent = t(problem);
        input.focus();
        return false;
      }
      return app.stopWith(e, undefined, !startLine.hidden && startNow.checked);
    },
    // Someone who is at work the next day means that day's work, and the clock would add the night to it.
    secondary: active.day === dayOf(now) && {
      label: t('stillWorking'),
      replacesCancel: true,
      // An answer just after midnight still belongs to that evening.
      run: () => app.update((s) => { if (s.active) s.active.stillWorkingAt = Math.min(Date.now(), msAt(s.active.day, DAY_MINUTES - 1)); }),
    },
    oncancel,
  });
}

/** Planned hours from a day that has passed or one ahead. `plan` is one still to come that the person changes, or null. */
export function openPlan(app, plan) {
  const { state } = app;
  const today = dayOf(Date.now());
  let minutes = plan?.minutes ?? weekPlanOn(state.plans, today);
  // Settings itself changes the hours from today, so this starts with tomorrow.
  const from = h('input', { type: 'date', id: 'new-plan-from', value: plan?.from ?? addDays(today, 1), required: true });
  const error = h('p', { class: 'error', role: 'alert' });
  const dayName = (day) => dateRange(day, day, yearOf(today));
  const without = (plans) => plans.filter((p) => p.from !== plan?.from);
  // Settings doesn't redraw on its own while it's open, and it has to show the new hours.
  const change = (message, how) => {
    const ok = app.change(message, (s) => { s.plans = how(without(s.plans)); });
    if (ok) app.go({});
    return ok;
  };
  openDialog({
    title: t(plan ? 'laterPlan' : 'newPlan'),
    body: [
      field(t('planStarts'), from, t('newPlanNote')),
      error,
      h('div', { class: 'group' }, planEditor(h('h3', {}, t('setupHours')), minutes, state.weekStart, (next) => { minutes = next; }, 'new-plan')),
    ],
    submitLabel: t('save'),
    submit() {
      const day = fullYear(from.value);
      if (!isDay(day)) {
        error.textContent = t('noPlanDay');
        from.focus();
        return false;
      }
      return change(t('planSaved', { day: dayName(day) }), (plans) => changePlan(plans, day, [...minutes], today));
    },
    secondary: plan && {
      label: t('remove'),
      cls: 'btn-danger-quiet',
      run: () => change(t('planRemoved', { day: dayName(plan.from) }), (plans) => plans),
    },
  });
}

/** Ask before using the rules from a link someone shared. */
export function openRules(app, team) {
  const today = dayOf(Date.now());
  if (usesRules(app.state, team, today)) {
    toast(t('rulesSame'));
    return;
  }
  const workdays = Array.from({ length: 7 }, (_, i) => (team.weekStart + i) % 7).filter((d) => team.minutes[d] > 0);
  const week = team.minutes.reduce((sum, m) => sum + m, 0);
  const festivals = Object.entries(team.festivals).map(([id, days]) => (days > 1 ? `${festivalName(id)} (${countDays(days)})` : festivalName(id)));
  const added = holidayEntries(team, today, app.state.daysOff);
  const row = (label, value) => [h('dt', {}, label), h('dd', {}, value)];
  openDialog({
    title: t('rulesTitle'),
    body: [
      h('p', {}, t('rulesIntro')),
      h(
        'dl',
        { class: 'rules' },
        row(t('setupHours'), `${listOf(workdays.map((d) => `${weekdayName(sampleDay(d))} ${duration(team.minutes[d])}`))} · ${t('aWeek', { h: duration(week) })}`),
        row(t('weekStarts'), weekdayName(sampleDay(team.weekStart))),
        row(t('vacationPerYear'), team.vacationDays ? countDays(team.vacationDays) : t('notCounted')),
        row(t('freePerMonth'), team.freeMinutes ? duration(team.freeMinutes) : t('noFreeHours')),
        row(t('officeHolidays'), festivals.length ? listOf(festivals) : t('none')),
        added.length > 0 && row(t('rulesHolidays'), listOf(holidayNames(added))),
      ),
      h('p', { class: 'note' }, t('rulesNote')),
    ],
    submitLabel: t('useRules'),
    submit: () => {
      const ok = app.update((s) => applyRules(s, team, dayOf(Date.now())));
      if (ok) {
        // Settings doesn't redraw on its own while it's open, and it has to show the new rules.
        app.go({});
        toast(t('rulesUsed'));
      }
      return ok;
    },
  });
}
