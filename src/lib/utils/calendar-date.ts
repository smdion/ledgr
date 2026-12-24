/** A calendar day, "YYYY-MM-DD", with no time or zone. */
export type CalendarDate = `${number}-${string}-${string}`;

/** The day `instant` falls on in `timeZone` (the runtime's own when undefined). */
export function calendarDayIn(instant: Date, timeZone?: string): string {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return format.format(instant);
}

/** The day `instant` falls on in the server's zone, which is the
 *  household's (server/data/household-timezone.ts sets `TZ`). */
export function calendarDateOf(instant: Date): CalendarDate {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${instant.getFullYear()}-${two(instant.getMonth() + 1)}-${two(instant.getDate())}`;
}
