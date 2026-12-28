/**
 * Today's date in Saint-Barthélemy (UTC-4), as YYYY-MM-DD. The server runs in
 * UTC, where the date already changes at 8 pm on the island.
 */
export function todayInStBarth(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/St_Barthelemy",
  }).format(now);
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Whether a date is still to come everywhere the user can reasonably be: the
 * forms cap dates at the current UTC day, which is ahead of the island.
 */
export function isFutureDate(isoDate: string, now: Date = new Date()): boolean {
  return isoDate > now.toISOString().slice(0, 10);
}
