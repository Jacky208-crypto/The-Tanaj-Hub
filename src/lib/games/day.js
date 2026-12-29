// The games change at midnight in Israel, wherever the player is.
// Also used by the scripts in scripts/games, so no browser-only code here.

const ISRAEL = 'Asia/Jerusalem';
const EPOCH = '2026-12-28'; // the day before game no. 1

const isoDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: ISRAEL, year: 'numeric', month: '2-digit', day: '2-digit',
});

// "2026-12-30": the date in Israel at that moment.
export function israelDate(at = Date.now()) {
  return isoDay.format(at);
}

const toUtc = (date) => Date.parse(`${date}T00:00:00Z`);

export function addDays(date, n) {
  return new Date(toUtc(date) + n * 86400000).toISOString().slice(0, 10);
}

// The moment (a timestamp) `date` begins in Israel, which is 2 or 3 hours ahead of UTC.
export function startOfDay(date) {
  let at = toUtc(date) - 3 * 3600000;
  while (israelDate(at) < date) at += 3600000;
  return at;
}

// No. 1, 2, 3… shown to players and in shared results.
export function gameNumber(date) {
  return Math.round((toUtc(date) - toUtc(EPOCH)) / 86400000);
}

// Milliseconds until the date changes in Israel. Found by searching rather
// than counting to 24:00, so the two clock-change days (23 and 25 hours) work.
export function msToNextGame(now = Date.now()) {
  const today = israelDate(now);
  let lo = 0;
  let hi = 26 * 3600000;
  while (hi - lo > 250) {
    const mid = (lo + hi) / 2;
    if (israelDate(now + mid) === today) lo = mid; else hi = mid;
  }
  return Math.ceil(hi);
}
