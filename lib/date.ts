/**
 * All dates in this app are calendar dates with no time component.
 *
 * Postgres DATE columns come back through Prisma as JS Date objects set to
 * UTC midnight. Using local-time getters such as getDate() on those returns
 * the PREVIOUS day for anyone west of UTC, which would silently misfile
 * attendance. Every date operation must go through these helpers, which use
 * UTC getters exclusively.
 */

/** Format a UTC-midnight Date as 'YYYY-MM-DD'. */
export function toDateKey(d: Date): string {
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Parse 'YYYY-MM-DD' to a UTC-midnight Date. */
export function fromDateKey(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

/**
 * Half-open range [start, end) covering the given month.
 * Half-open avoids the classic bug of an inclusive end boundary missing
 * entries timestamped later in the final day. `month` is 1-12.
 */
export function monthRange(year: number, month: number): { start: Date; end: Date } {
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 1)),
  };
}

/** Number of days in the given month. `month` is 1-12. */
export function daysInMonth(year: number, month: number): number {
  // Day 0 of the next month is the last day of this one.
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The `n` months ending with (and including) the given one, oldest first. */
export function lastNMonths(year: number, month: number, n: number): { year: number; month: number }[] {
  const out: { year: number; month: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(year, month - 1 - i, 1));
    out.push({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
  }
  return out;
}

// Convert an instant to the business calendar only at the boundary.
// Arithmetic on an explicit YYYY-MM-DD continues to use UTC midnight.
const businessCalendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });
export function businessDate(instant = new Date()): string {
  return businessCalendar.format(instant);
}
export function businessHour(instant = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23',
  }).format(instant));
}
