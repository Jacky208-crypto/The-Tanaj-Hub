// Today's puzzles. A cloud agent writes them into the daily_games table before
// the day starts (see scripts/games/GUIDE.md); the database refuses to show a
// day before it has begun somewhere in the world. If a day is missing, the site plays one of
// the starter sets in public/games/starter.json instead of showing nothing.

import { useCallback, useEffect, useState } from 'react';
import { gameNumber, localDate, msToNextGame } from './day';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY;

const loaded = new Map(); // date → Promise

async function fromDatabase(date) {
  if (!SUPABASE_URL) return null;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/daily_games?select=puzzles&play_date=eq.${date}`, {
    headers: { apikey: SUPABASE_KEY },
  });
  if (res.status === 404) return null; // the table hasn't been created yet
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json())[0]?.puzzles || null;
}

async function fromStarter(date) {
  const res = await fetch('/games/starter.json');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const sets = await res.json();
  const n = gameNumber(date) - 1;
  return sets[((n % sets.length) + sets.length) % sets.length];
}

function load(date) {
  if (!loaded.has(date)) {
    const promise = (async () => {
      const row = await fromDatabase(date);
      // `id` names the puzzle a saved game belongs to.
      return row
        ? { date, id: date, puzzles: row }
        : { date, id: `${date}-starter`, puzzles: await fromStarter(date) };
    })();
    promise.catch(() => loaded.delete(date));
    loaded.set(date, promise);
  }
  return loaded.get(date);
}

// { day, error, retry }: `day` is null while loading. A game that's open at
// midnight keeps its puzzle; the next game opened gets the new day's.
export function useToday() {
  const [date] = useState(() => localDate());
  const [day, setDay] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    load(date)
      .then((d) => { if (active) { setDay(d); setError(null); } })
      .catch((e) => { if (active) setError(e); });
    return () => { active = false; };
  }, [date, attempt]);

  const retry = useCallback(() => { setError(null); setAttempt((n) => n + 1); }, []);
  return { day, error, retry };
}

// Counts down to `at` (a timestamp), or to the next midnight:
// "07:41:09". Null once it has passed.
export function useCountdown(at) {
  const [end] = useState(() => at ?? Date.now() + msToNextGame());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.ceil((end - now) / 1000);
  if (left <= 0) return null;
  return [left / 3600, (left / 60) % 60, left % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':');
}

// ---- Words a Shem HaYom guess may use ----

let words = {};
export function loadWords(hebrew) {
  const file = hebrew ? 'words-he' : 'words-latin';
  words[file] ||= fetch(`/games/${file}.json`)
    .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
    .then((text) => new Set(text.match(/.{5}/gu)))
    .catch(() => { words = { ...words, [file]: undefined }; return null; }); // null = can't check, so accept
  return words[file];
}
