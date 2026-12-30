// Puts together the progress saved on this device and the one saved in the
// account, when they differ. Shape: { games, stats, kept } (see progress.js).

// A saved game's id is its date, or "<date>-starter" for a fallback puzzle.
function newerGame(mine, theirs) {
  const [a, b] = [mine, theirs].map((g) => g.id.slice(0, 10));
  if (a !== b) return a > b ? mine : theirs;
  if (mine.id !== theirs.id) return mine.id === a ? mine : theirs; // the real puzzle of the day
  // The same puzzle: a finished game stays finished, and the first one to
  // reach the account counts.
  if (theirs.state.done) return theirs;
  if (mine.state.done) return mine;
  return (theirs.at || 0) > (mine.at || 0) ? theirs : mine;
}

function fullerStats(mine, theirs) {
  const pick = mine.played !== theirs.played
    ? (mine.played > theirs.played ? mine : theirs)
    : (mine.last > theirs.last ? mine : theirs);
  return { ...pick, best: Math.max(mine.best, theirs.best) };
}

function newerKept(mine, theirs) {
  const pick = (mine.at || 0) > (theirs.at || 0) ? { ...theirs, ...mine } : { ...mine, ...theirs };
  return { ...pick, deepest: Math.max(mine.deepest || 0, theirs.deepest || 0) };
}

function each(mine = {}, theirs = {}, choose) {
  const out = { ...theirs, ...mine };
  for (const key of Object.keys(out)) {
    if (mine[key] && theirs[key]) out[key] = choose(mine[key], theirs[key]);
  }
  return out;
}

export const mergeProgress = (mine, theirs) => ({
  games: each(mine.games, theirs.games, newerGame),
  stats: each(mine.stats, theirs.stats, fullerStats),
  kept: each(mine.kept, theirs.kept, newerKept),
});

// The database gives keys back in its own order, so compare them sorted.
const sorted = (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
export const sameProgress = (a, b) => JSON.stringify(a, sorted) === JSON.stringify(b, sorted);
