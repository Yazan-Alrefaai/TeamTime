// Which reminder is due, if any. They are off until someone turns them on in Settings.

import { dayOf, minuteOf } from './dates.js';
import { daysIn, usualStart } from './hours.js';

const LATE = 15;

/**
 * 'stop' once the day's hours are done while the clock runs, and 'start' on a workday without hours, from 15 minutes
 * after the person's usual start. `id` stays the same for the same start or stop, so each is only shown once.
 */
export function dueReminder(state, team, now) {
  const today = dayOf(now);
  const { active } = state;
  const day = active?.day ?? today;
  const [d] = daysIn(state, team, day, day, now);
  if (!d.target) return null;
  if (active) {
    // Someone who goes on after their hours were already done knows it.
    const doneBefore = d.worked - d.running.minutes >= d.target;
    return d.worked >= d.target && !doneBefore ? { kind: 'stop', id: `stop ${active.since}`, minutes: d.target } : null;
  }
  const start = usualStart(state, today);
  const late = start !== null && minuteOf(now) - start;
  // By the time the whole day's hours have gone by, they're not coming.
  return !d.entries.length && late !== false && late >= LATE && late < d.target ? { kind: 'start', id: `start ${today}`, time: start } : null;
}
