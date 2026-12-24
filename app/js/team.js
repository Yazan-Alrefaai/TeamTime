// team.json: the starting rules for new people, and holidays shared with everyone.

import { daysBetween, isDay, makeDay } from './dates.js';
import { FESTIVALS } from './daysoff.js';

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** The longest festival or holiday, in days. */
export const MAX_DAYS = 30;

/** Used only if team.json can't be read. */
export const DEFAULT_TEAM = {
  weekStart: 0,
  minutes: [480, 480, 480, 480, 480, 0, 0],
  festivals: {},
  holidays: [],
  vacationDays: 0,
  freeMinutes: 0,
};

/** The most vacation days a year and free hours a month that can be set. */
export const MAX_VACATION_DAYS = 60;
export const MAX_FREE_HOURS = 40;

const isMonthDay = (v) => typeof v === 'string' && /^\d{2}-\d{2}$/.test(v) && isDay(`2024-${v}`);
const isCount = (v) => Number.isInteger(v) && v >= 1 && v <= MAX_DAYS;

/**
 * Read the contents of team.json. The file is edited by hand, so every mistake is reported and
 * skipped instead of stopping the app. The tests fail if the published file has any problem.
 */
export function readTeam(raw) {
  const team = structuredClone(DEFAULT_TEAM);
  const problems = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { team, problems: ['The file must be a JSON object.'] };

  if (raw.weekStartsOn !== undefined) {
    const index = WEEKDAYS.indexOf(raw.weekStartsOn);
    if (index >= 0) team.weekStart = index;
    else problems.push(`weekStartsOn must be a day name like "sunday", not ${JSON.stringify(raw.weekStartsOn)}.`);
  }

  // A day left out has no hours, not the usual ones: Friday must not become a workday because nobody mentioned it.
  if (raw.hoursPerDay) team.minutes.fill(0);
  for (const [name, hours] of Object.entries(raw.hoursPerDay ?? {})) {
    const index = WEEKDAYS.indexOf(name);
    const minutes = hours * 60;
    if (index < 0) problems.push(`hoursPerDay has an unknown day: ${JSON.stringify(name)}.`);
    else if (typeof hours !== 'number' || !(hours >= 0 && hours <= 24) || !Number.isInteger(minutes / 15)) {
      problems.push(`hoursPerDay.${name} must be a number from 0 to 24 in steps of 0.25.`);
    } else team.minutes[index] = minutes;
  }

  if (raw.vacationDaysPerYear !== undefined) {
    const days = raw.vacationDaysPerYear;
    if (Number.isInteger(days) && days >= 0 && days <= MAX_VACATION_DAYS) team.vacationDays = days;
    else problems.push(`vacationDaysPerYear must be a whole number from 0 to ${MAX_VACATION_DAYS}.`);
  }

  if (raw.freeHoursPerMonth !== undefined) {
    const hours = raw.freeHoursPerMonth;
    const minutes = hours * 60;
    if (typeof hours === 'number' && hours >= 0 && hours <= MAX_FREE_HOURS && Number.isInteger(minutes / 15)) team.freeMinutes = minutes;
    else problems.push(`freeHoursPerMonth must be a number from 0 to ${MAX_FREE_HOURS} in steps of 0.25.`);
  }

  for (const [id, days] of Object.entries(raw.festivals ?? {})) {
    if (!FESTIVALS.some((f) => f.id === id)) problems.push(`festivals has an unknown name: ${JSON.stringify(id)}.`);
    else if (!isCount(days)) problems.push(`festivals.${id} must be a number of days from 1 to ${MAX_DAYS}.`);
    else team.festivals[id] = days;
  }

  const holidays = raw.holidays ?? [];
  if (!Array.isArray(holidays)) problems.push('holidays must be a list.');
  else {
    holidays.forEach((h, i) => {
      const where = `holidays[${i}]`;
      const name = typeof h?.name === 'string' ? h.name.trim().slice(0, 80) : '';
      if (!name) problems.push(`${where} needs a name.`);
      else if (h.everyYear !== undefined) {
        const days = h.days ?? 1;
        if (!isMonthDay(h.everyYear)) problems.push(`${where}.everyYear must be a month and day like "04-17".`);
        else if (!isCount(days)) problems.push(`${where}.days must be a number from 1 to ${MAX_DAYS}.`);
        else team.holidays.push({ name, everyYear: h.everyYear, days });
      } else {
        const to = h.to ?? h.from;
        if (!isDay(h.from) || !isDay(to)) problems.push(`${where} needs dates like "2027-04-17".`);
        else if (to < h.from || daysBetween(h.from, to) >= MAX_DAYS) problems.push(`${where} must end after it starts, within ${MAX_DAYS} days.`);
        else team.holidays.push({ name, from: h.from, to });
      }
    });
  }
  return { team, problems };
}

/** The weekday names used in team.json, with their usual order. */
export { WEEKDAYS };

/** A date inside a week starting on Sunday, for showing weekday names. */
export const sampleDay = (weekday) => makeDay(2023, 1, 1 + weekday);
