// Dialogs for correcting a day, adding days off and closing a forgotten clock.

import { addDays, dayOf, fromClock, fullYear, isDay, minuteOf, msAt, toClock, yearOf } from './dates.js';
import { daysOffByDay } from './daysoff.js';
import { planEditor } from './editors.js';
import {
  changePlan, DAY_MINUTES, elapsed, entryProblems, likelyEnd, planOn, toEntry, usualStart, weekPlanOn,
} from './hours.js';
import { applyRules, holidayEntries, holidayNames, usesRules } from './rules.js';
import { sampleDay } from './team.js';
import { button, choice, field, h, icon, openDialog, toast } from './ui.js';
import {
  countDays, dateRange, dayOffName, duration, festivalName, fullDay, listOf, t, timeOfDay, weekdayName,
} from './words.js';

const timeInput = (value, label, oninput, props = {}) => h('input', { type: 'time', value, 'aria-label': label, oninput: (e) => oninput(e.target.value), ...props });

/** Correct the hours of a day, or say what kind of day it is. */
export function openDay(app, day) {
  const { state, team } = app;
  const now = Date.now();
  const isFuture = day > dayOf(now);
  const active = state.active?.day === day ? state.active : null;
  let activeStart = active && toClock(active.in);
  // Filled in only when the person forgot to stop: the clock then stops at that time.
  let activeEnd = '';
  let rows = (state.days[day] ?? []).map((e) => ({ start: toClock(e.in), end: toClock(e.out) }));
  if (!rows.length && !active && !isFuture) rows = [{ start: '', end: '' }];

  // What the day would be without a mark on it, for example a festival.
  const usual = daysOffByDay({ ...state, marks: {} }, team, day, day).get(day);
  const usualKind = usual?.kind ?? 'work';
  let kind = state.marks[day] ?? usualKind;
  const kindLabel = (k) => (usual && usual.kind === k ? dayOffName(usual) : t(k));

  const list = h('div', { class: 'entries' });
  const sum = h('p', { class: 'entries-sum', 'aria-live': 'polite' });
  const activeError = h('p', { class: 'error', role: 'alert' });
  const toEntries = () => rows.map((r) => toEntry(fromClock(r.start), fromClock(r.end)));
  const isWhole = (e) => e.in != null && e.out != null && e.out !== e.in;

  /** Several times on one day are added up, so nobody has to. */
  function addUp() {
    const stopped = active ? [toEntry(fromClock(activeStart), fromClock(activeEnd))] : [];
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
      result.textContent = isWhole(e) ? duration(e.out - e.in) + (e.out > DAY_MINUTES ? `, ${t('nextDay')}` : '') : '';
      row.error.textContent = '';
      addUp();
    };
    measure();
    row.input = timeInput(row.start, t('startTime'), (v) => { row.start = v; measure(); });
    return h(
      'div',
      { class: 'entry' },
      row.input,
      h('span', { 'aria-hidden': 'true' }, '–'),
      timeInput(row.end, t('endTime'), (v) => { row.end = v; measure(); }),
      result,
      remove,
      row.error,
    );
  }

  function draw() {
    list.replaceChildren(...rows.map(drawRow));
    if (active) {
      const length = h('span', { class: 'entry-now' });
      const measure = () => {
        const e = toEntry(fromClock(activeStart), fromClock(activeEnd));
        length.textContent = isWhole(e) ? duration(e.out - e.in) : t('stillRunning');
        activeError.textContent = '';
        addUp();
      };
      measure();
      list.append(
        h(
          'div',
          { class: 'entry' },
          timeInput(activeStart, t('startTime'), (v) => { activeStart = v; measure(); }),
          h('span', { 'aria-hidden': 'true' }, '–'),
          timeInput(activeEnd, t('endTime'), (v) => { activeEnd = v; measure(); }, { id: 'active-end' }),
          length,
          activeError,
        ),
        h('p', { class: 'note' }, t('stopEarlier')),
      );
    }
    addUp();
  }
  draw();

  const planned = planOn(state.plans, day);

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

  function submit() {
    rows = rows.filter((r) => r.start || r.end);
    const entries = toEntries();
    const activeIn = active && fromClock(activeStart);
    // An end time on the running clock stops it then, and that time is checked like any other entry.
    const stopped = active && activeEnd ? toEntry(activeIn, fromClock(activeEnd)) : null;
    const checked = stopped ? [...entries, stopped] : entries;
    const problems = entryProblems(stopped ? { ...state, active: null } : state, day, checked, now, activeIn ?? active?.in);
    const rowProblems = stopped ? problems.slice(0, -1) : problems;
    let activeProblem = null;
    if (active && activeIn == null) activeProblem = 'missing';
    else if (active && msAt(day, activeIn) > now) activeProblem = 'future';
    else if (stopped) activeProblem = problems.at(-1);
    if (activeProblem || rowProblems.some(Boolean)) {
      draw();
      rowProblems.forEach((p, i) => { if (p) rows[i].error.textContent = t(p); });
      if (activeProblem) activeError.textContent = t(activeProblem);
      rows[rowProblems.findIndex(Boolean)]?.input.focus();
      return false;
    }
    return app.change(t('daySaved', { day: fullDay(day) }), (s) => {
      if (checked.length) s.days[day] = checked.sort((a, b) => a.in - b.in);
      else delete s.days[day];
      if (stopped) s.active = null;
      else if (s.active && active && activeIn !== active.in) Object.assign(s.active, { in: activeIn, since: msAt(day, activeIn) });
      if (kind === usualKind) delete s.marks[day];
      else s.marks[day] = kind;
    });
  }

  openDialog({
    title: fullDay(day),
    subtitle: planned ? `${duration(planned)} ${t('planned')}` : t('noPlan'),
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
      ], kind, (value) => { kind = value; }),
    ],
    submitLabel: t('save'),
    submit,
  });
}

/** Add days off (`entry` is null), or change ones that exist. Shared holidays only change for one year. */
export function openDayOff(app, entry) {
  const today = dayOf(Date.now());
  const shared = entry && entry.source !== 'own';
  const saved = entry && !shared ? app.state.daysOff.find((d) => d.id === entry.id) : null;
  // Most days people add themselves are vacation. Office closures are holidays.
  let kind = entry?.kind ?? 'vacation';
  const first = h('input', { type: 'date', id: 'off-from', value: saved?.from ?? entry?.from ?? today, required: true });
  const last = h('input', { type: 'date', id: 'off-to', value: saved?.to ?? entry?.to ?? today, required: true });
  const name = h('input', { type: 'text', id: 'off-name', value: saved?.name ?? '', maxlength: 80, placeholder: t('namePlaceholder') });
  const yearly = h('input', { type: 'checkbox', id: 'off-yearly', checked: saved?.yearly });
  const error = h('p', { class: 'error', role: 'alert' });
  // While adding, the last day follows the first until the person chooses one. It never ends before the first.
  let lastChosen = Boolean(entry);
  first.addEventListener('change', () => { if (!lastChosen || first.value > last.value) last.value = first.value; });
  last.addEventListener('change', () => { lastChosen = true; });

  function submit() {
    const dates = { from: fullYear(first.value), to: fullYear(last.value) };
    if (!isDay(dates.from) || !isDay(dates.to) || dates.to < dates.from) {
      error.textContent = t('badDates');
      last.focus();
      return false;
    }
    if (shared) return app.changeHoliday(entry, dates);
    const next = { id: saved?.id ?? Math.random().toString(36).slice(2), name: name.value.trim(), kind, ...dates, yearly: yearly.checked };
    return app.change(t('offSaved', { name: dayOffName(next) }), (s) => {
      s.daysOff = saved ? s.daysOff.map((d) => (d.id === saved.id ? next : d)) : [...s.daysOff, next];
    });
  }

  const remove = {
    label: t(shared ? 'notThisYear' : 'remove'),
    cls: 'btn-danger-quiet',
    run: () => (shared
      ? app.changeHoliday(entry, null)
      : app.change(t('offRemoved', { name: dayOffName(saved) }), (s) => { s.daysOff = s.daysOff.filter((d) => d.id !== saved.id); })),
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
      !shared && h('label', { class: 'check' }, yearly, h('span', {}, t('everyYear'))),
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

/** The clock has been running for a very long time: ask when the person really left. */
export function openForgotten(app, { oncancel }) {
  const { state, team } = app;
  const { active } = state;
  const now = Date.now();
  const earlier = (state.days[active.day] ?? []).reduce((sum, e) => sum + e.out - e.in, 0);
  const isOff = daysOffByDay(state, team, active.day, active.day).has(active.day);
  const remaining = isOff ? 0 : planOn(state.plans, active.day) - earlier;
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

  // If the app stopped being open well before now, but less than a day after the start, offer that time.
  const seen = app.lastSeen();
  const lastOpen = seen > active.since && seen - active.since < DAY_MINUTES * 60_000 && now - seen > 15 * 60_000 && button(
    t('lastOpen', { time: timeOfDay(minuteOf(seen)) }),
    () => {
      input.value = toClock(minuteOf(seen));
      measure();
      input.focus();
    },
    { id: 'use-last-open' },
  );

  openDialog({
    title: t('forgotTitle'),
    body: [
      h('p', {}, t('forgotBody', { day: fullDay(active.day), time: timeOfDay(active.in), h: duration(elapsed(active, now)) })),
      field(t('whenLeft'), input),
      lastOpen,
      result,
      error,
    ],
    submitLabel: t('saveHours'),
    submit() {
      const e = entry();
      const [problem] = entryProblems({ ...state, active: null }, active.day, [e], now);
      if (problem) {
        error.textContent = t(problem);
        input.focus();
        return false;
      }
      return app.stopWith(e);
    },
    // Nobody is still working after a whole day, and a clock kept on from there would only record nonsense.
    secondary: elapsed(active, now) < DAY_MINUTES && {
      label: t('stillWorking'),
      replacesCancel: true,
      run: () => app.update((s) => { if (s.active) s.active.stillWorkingAt = now; }),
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
