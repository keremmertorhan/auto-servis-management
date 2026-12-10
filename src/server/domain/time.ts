/**
 * Workshop calendar and timezone helpers.
 *
 * Containers typically run in UTC, whereas daily/monthly operational summaries
 * and sequential invoice year prefixes (INV-YYYY-NNNNNN) must follow the
 * workshop's local calendar (default: Europe/Istanbul, UTC+3).
 */
export const DEFAULT_WORKSHOP_TIMEZONE = 'Europe/Istanbul';

export function getWorkshopTimeZone(): string {
  return process.env.WORKSHOP_TIMEZONE?.trim() || DEFAULT_WORKSHOP_TIMEZONE;
}

type DateParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function partsInZone(date: Date, timeZone: string): DateParts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const map = Object.fromEntries(
    fmt.formatToParts(date).filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]),
  );
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/** Converts 00:00:00 of (year, month, day) in `timeZone` to an exact UTC Date. */
function zonedMidnightToUtc(year: number, month: number, day: number, timeZone: string): Date {
  const guess = Date.UTC(year, month - 1, day, 0, 0, 0);
  const p1 = partsInZone(new Date(guess), timeZone);
  const offset1 = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, p1.second) - guess;
  const candidate = guess - offset1;
  const p2 = partsInZone(new Date(candidate), timeZone);
  const offset2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, p2.second) - candidate;
  return new Date(guess - offset2);
}

export function workshopYear(now = new Date(), timeZone = getWorkshopTimeZone()): number {
  return partsInZone(now, timeZone).year;
}

export function workshopDayStart(now = new Date(), timeZone = getWorkshopTimeZone()): Date {
  const { year, month, day } = partsInZone(now, timeZone);
  return zonedMidnightToUtc(year, month, day, timeZone);
}

export function workshopMonthStart(now = new Date(), timeZone = getWorkshopTimeZone()): Date {
  const { year, month } = partsInZone(now, timeZone);
  return zonedMidnightToUtc(year, month, 1, timeZone);
}

export type MonthRange = {
  key: string; // YYYY-MM
  label: string; // e.g. "Dec 2026"
  start: Date; // inclusive UTC timestamp
  end: Date; // exclusive UTC timestamp
};

/** Returns the last `months` calendar months (oldest first) in the workshop timezone. */
export function workshopRecentMonthRanges(
  months: number,
  now = new Date(),
  timeZone = getWorkshopTimeZone(),
): MonthRange[] {
  const count = Math.min(24, Math.max(1, Math.floor(months)));
  const { year, month } = partsInZone(now, timeZone);
  const currentTotal = year * 12 + (month - 1);
  const labelFmt = new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', year: 'numeric' });
  const ranges: MonthRange[] = [];

  for (let offset = count - 1; offset >= 0; offset--) {
    const idx = currentTotal - offset;
    const y = Math.floor(idx / 12);
    const m = (idx % 12) + 1;
    const ny = Math.floor((idx + 1) / 12);
    const nm = ((idx + 1) % 12) + 1;
    const start = zonedMidnightToUtc(y, m, 1, timeZone);
    const end = zonedMidnightToUtc(ny, nm, 1, timeZone);
    ranges.push({
      key: `${y}-${String(m).padStart(2, '0')}`,
      label: labelFmt.format(new Date(start.getTime() + 12 * 60 * 60 * 1000)),
      start,
      end,
    });
  }
  return ranges;
}
