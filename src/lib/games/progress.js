// Games in progress, results and streaks, kept on this device separately for
// each account that plays on it. For someone logged in they are also saved in
// the account, so all their devices show the same.

import { useCallback, useState } from 'react';
import { accountSuffix, getGameProgress, saveGameProgress } from '../supabaseClient';
import { addDays } from './day';
import { mergeProgress, sameProgress } from './merge';

const storageKey = () => `tanaj-games${accountSuffix()}`;

function read() {
  try { return JSON.parse(localStorage.getItem(storageKey())) || {}; } catch { return {}; }
}
function store(all) {
  try { localStorage.setItem(storageKey(), JSON.stringify(all)); } catch { /* private window: play on, unsaved */ }
}
function write(all) {
  store(all);
  syncSoon();
}

// ---- The copy in the account ----

async function syncNow() {
  if (!accountSuffix()) return false;
  const { userId, data } = await getGameProgress();
  if (accountSuffix() !== `:${userId}`) return false; // switched accounts meanwhile
  const mine = read();
  const merged = mergeProgress(mine, data || {});
  const changed = !sameProgress(merged, mergeProgress(mine, {}));
  if (changed) store(merged);
  if (!sameProgress(merged, mergeProgress(data || {}, {}))) await saveGameProgress(userId, merged);
  return changed;
}

// Brings this device and the account up to date with each other, one sync at
// a time. True if something new came from the account. Fails when offline: the
// device keeps its copy and the next sync catches up.
let last = Promise.resolve();
export function syncProgress() {
  last = last.then(syncNow, syncNow);
  return last;
}

let timer = null;
function syncSoon() {
  clearTimeout(timer);
  timer = setTimeout(() => syncProgress().catch(() => {}), 800);
}

// ---- Games in progress ----

export const savedGame = (slot, id) => {
  const saved = read().games?.[slot];
  return saved?.id === id ? saved.state : null;
};

// Like useState, but it survives a reload. `slot` is the game ("tehom",
// "shem-hebrew"); only the latest puzzle of each is kept. A replay (see
// replayId) is never saved, so it can't touch the real result.
const REPLAY = '#';
export const replayId = (id, round) => `${id}${REPLAY}${round}`;
export function useSavedGame(slot, id, initial) {
  const [state, setState] = useState(() => savedGame(slot, id) || initial);
  const save = useCallback((next) => {
    setState((old) => {
      const value = typeof next === 'function' ? next(old) : next;
      if (id.includes(REPLAY)) return value;
      const all = read();
      write({ ...all, games: { ...all.games, [slot]: { id, state: value, at: Date.now() } } });
      return value;
    });
  }, [slot, id]);
  return [state, save];
}

const EMPTY = { played: 0, wins: 0, streak: 0, best: 0, last: null, spread: {} };
export const getStats = (game) => ({ ...EMPTY, ...read().stats?.[game] });

// The streak as it stands on `date`: still alive if yesterday's game was won.
export function liveStreak(game, date) {
  const s = getStats(game);
  return s.last === date || s.last === addDays(date, -1) ? s.streak : 0;
}

// Anything else a game remembers between days (Tehom: deepest dive, gear worn).
export const getKept = (game) => read().kept?.[game] || {};
export function keep(game, patch) {
  const all = read();
  write({ ...all, kept: { ...all.kept, [game]: { ...all.kept?.[game], ...patch, at: Date.now() } } });
}

// Counts a finished game once per day. `bucket` is what the bar chart counts
// (number of guesses, mistakes…); `won` keeps the streak going.
export function recordResult(game, date, { won, bucket }) {
  const all = read();
  const s = { ...EMPTY, ...all.stats?.[game] };
  if (s.last === date) return s;
  const streak = won ? (s.last === addDays(date, -1) ? s.streak : 0) + 1 : 0;
  const next = {
    played: s.played + 1,
    wins: s.wins + (won ? 1 : 0),
    streak,
    best: Math.max(s.best, streak),
    last: date,
    spread: { ...s.spread, [bucket]: (s.spread[bucket] || 0) + 1 },
  };
  write({ ...all, stats: { ...all.stats, [game]: next } });
  return next;
}
