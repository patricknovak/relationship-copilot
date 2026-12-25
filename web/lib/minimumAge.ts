// The minimum age our Terms and Privacy pages state (minimumAge.test.ts reads
// both pages, so the number cannot drift from them).
export const MINIMUM_AGE = 13;

/**
 * The latest birthday (YYYY-MM-DD) someone of the minimum age can have today.
 * "Today" is the furthest-ahead time zone (UTC+14): we don't know where the
 * person is, and nobody should be turned away on the birthday itself.
 */
export function latestAllowedBirthday(now: Date = new Date()): string {
  const [y, m, d] = new Date(now.getTime() + 14 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
    .split("-") as [string, string, string];
  const year = Number(y) - MINIMUM_AGE;
  // February 29 minus 13 years is never a leap year; stay on a real date.
  const day = m === "02" && d === "29" ? "28" : d;
  return `${String(year).padStart(4, "0")}-${m}-${day}`;
}

/** Whether a YYYY-MM-DD birthday belongs to someone under the minimum age. */
export function isUnderMinimumAge(birthday: string, now: Date = new Date()): boolean {
  return birthday > latestAllowedBirthday(now);
}
