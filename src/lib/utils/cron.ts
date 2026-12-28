/**
 * Five-field cron lines (minute hour day-of-month month day-of-week), as crontab(5) reads them:
 * numbers, `*`, ranges, steps and lists; no names. Times are the server's local time.
 */

/** A cron line's allowed values per field. */
export type CronLine = {
  minutes: ReadonlySet<number>;
  hours: ReadonlySet<number>;
  daysOfMonth: ReadonlySet<number>;
  months: ReadonlySet<number>;
  /** 0 is Sunday; a 7 reads as 0. */
  daysOfWeek: ReadonlySet<number>;
  /** Neither day field starts with `*`: a day matches either one (as Vixie cron reads it). */
  eitherDay: boolean;
};

const FIELDS = [
  { min: 0, max: 59 },
  { min: 0, max: 23 },
  { min: 1, max: 31 },
  { min: 1, max: 12 },
  { min: 0, max: 7 },
] as const;

const WHOLE = /^\d+$/;

/** One field's values, or null when a part isn't a number, range or step within bounds. */
function parseField(
  text: string,
  { min, max }: { min: number; max: number },
): Set<number> | null {
  const values = new Set<number>();
  for (const part of text.split(",")) {
    const [range, stepText, extra] = part.split("/");
    if (range === undefined || extra !== undefined) return null;
    if (stepText !== undefined && !WHOLE.test(stepText)) return null;
    const step = stepText === undefined ? 1 : Number(stepText);
    let low: number;
    let high: number;
    if (range === "*") {
      [low, high] = [min, max];
    } else {
      const [from, to, more] = range.split("-");
      if (from === undefined || more !== undefined || !WHOLE.test(from))
        return null;
      if (to !== undefined && !WHOLE.test(to)) return null;
      low = Number(from);
      // A step on a single number runs to the field's end, as in "5/15".
      high = to !== undefined ? Number(to) : stepText ? max : low;
    }
    if (step < 1 || low < min || high > max || low > high) return null;
    for (let v = low; v <= high; v += step) values.add(v);
  }
  return values;
}

/** The most days each month has (February in a leap year). */
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Whether some day of the year matches the line's day fields: never, for "30 2" alone. */
function namesARealDay(line: CronLine): boolean {
  if (line.eitherDay) return true;
  return [...line.months].some((m) =>
    [...line.daysOfMonth].some((d) => d <= MONTH_DAYS[m - 1]!),
  );
}

/** The cron line `text` names, or null when it isn't one this reader takes or names no day that
 *  ever comes (Feb 30). */
export function parseCronLine(text: string): CronLine | null {
  const parts = text.trim().split(/\s+/);
  if (parts.length !== FIELDS.length) return null;
  const sets = parts.map((p, i) => parseField(p, FIELDS[i]!));
  const [minutes, hours, daysOfMonth, months, week] = sets;
  if (!minutes || !hours || !daysOfMonth || !months || !week) return null;
  const line: CronLine = {
    minutes,
    hours,
    daysOfMonth,
    months,
    daysOfWeek: new Set([...week].map((d) => d % 7)),
    eitherDay: !parts[2]!.startsWith("*") && !parts[4]!.startsWith("*"),
  };
  return namesARealDay(line) ? line : null;
}

function dayMatches(line: CronLine, day: Date): boolean {
  if (!line.months.has(day.getMonth() + 1)) return false;
  const byMonth = line.daysOfMonth.has(day.getDate());
  const byWeek = line.daysOfWeek.has(day.getDay());
  return line.eitherDay ? byMonth || byWeek : byMonth && byWeek;
}

/** How many times a day the line names. */
export function timesADay(line: CronLine): number {
  return line.hours.size * line.minutes.size;
}

/** How far back the latest time is looked for: past any Feb 29 a line can name. */
const SEARCH_DAYS = 366 * 8;

/** The latest minute at or before `now` the line names, or null when none falls in the last
 *  eight years. A time the clock skips (a daylight-saving jump) is skipped, as crontab does. */
export function latestCronTime(line: CronLine, now: Date): Date | null {
  for (let back = 0; back <= SEARCH_DAYS; back++) {
    const day = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - back,
    );
    if (!dayMatches(line, day)) continue;
    for (let hour = 23; hour >= 0; hour--) {
      if (!line.hours.has(hour)) continue;
      for (let minute = 59; minute >= 0; minute--) {
        if (!line.minutes.has(minute)) continue;
        const time = new Date(
          day.getFullYear(),
          day.getMonth(),
          day.getDate(),
          hour,
          minute,
        );
        const real = time.getHours() === hour && time.getMinutes() === minute;
        if (real && time <= now) return time;
      }
    }
  }
  return null;
}
