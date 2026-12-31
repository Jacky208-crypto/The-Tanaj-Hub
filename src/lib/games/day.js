// The games change at midnight wherever the player is: a player in Panama gets
// the new ones at midnight in Panama. The device's own clock decides.
// Also used by the scripts in scripts/games, so no browser-only code here.

const EPOCH = '2026-12-28'; // the day before game no. 1

const two = (n) => String(n).padStart(2, '0');

// "2026-12-30": the date where the player is at that moment.
export function localDate(at = Date.now()) {
  const d = new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

const toUtc = (date) => Date.parse(`${date}T00:00:00Z`);

export function addDays(date, n) {
  return new Date(toUtc(date) + n * 86400000).toISOString().slice(0, 10);
}

// The moment (a timestamp) `date` begins where the player is.
export function startOfDay(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

// No. 1, 2, 3… shown to players and in shared results.
export function gameNumber(date) {
  return Math.round((toUtc(date) - toUtc(EPOCH)) / 86400000);
}

// Milliseconds until the player's date changes. Not always counted to 24:00:
// days when the clocks change have 23 or 25 hours.
export const msToNextGame = (now = Date.now()) => startOfDay(addDays(localDate(now), 1)) - now;
