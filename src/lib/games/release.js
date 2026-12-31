// The day each game opens to players, counted from midnight where the player
// is, like the puzzles. Until then its card counts down to it and its page can't be played,
// except by an admin (useCanPlay in gameHooks.jsx).
// Once a game has opened, its line no longer does anything.

import { localDate, startOfDay } from './day.js';

export const OPENS = {
  sefer: '2026-12-29',
  shem: '2026-12-31',
  degalim: '2026-12-31',
  tehom: '2027-01-01',
};

// A game can also open everywhere at one moment: Tehom at 5 pm in Panama on
// December 31st. Where its day has begun before that, it's open already.
const EVERYWHERE = { tehom: Date.parse('2026-12-31T22:00:00Z') };

// The moment (a timestamp) a game opens.
export const opensAt = (game) => Math.min(startOfDay(OPENS[game]), EVERYWHERE[game] ?? Infinity);

export const isOpen = (game, now = Date.now()) => now >= opensAt(game);

// Through this day an admin can play every game again and again, to test them
// (`again` in GameKit.jsx). Afterwards this no longer does anything.
const REPLAY_UNTIL = '2026-12-31';
export const canReplay = (now = Date.now()) => localDate(now) <= REPLAY_UNTIL;

// The next moment a game opens, or null when all of them have.
export const nextOpening = (now = Date.now()) => Object.keys(OPENS).map(opensAt).filter((at) => at > now).sort((a, b) => a - b)[0] ?? null;
