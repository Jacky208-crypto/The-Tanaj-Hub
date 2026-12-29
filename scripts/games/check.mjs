// Checks drafted puzzles and gets them ready to save.
//
//   npm run games:check -- draft.json                 only check
//   npm run games:check -- draft.json --recent r.json also against past days
//                                                     (the result of recent.sql)
//   npm run games:check -- draft.json --sql out.sql   write the SQL that saves them
//   npm run games:check -- draft.json --save          save them (needs .env)
//   npm run games:check -- draft.json --starter       write public/games/starter.json
//
// draft.json is { "2026-12-30": { shem, degalim, tehom, sefer }, … };
// scripts/games/GUIDE.md explains the shape. Nothing is saved if any day has an
// error, and a day that already has puzzles is never overwritten.

import { readFileSync, writeFileSync } from 'node:fs';
import { checkDay, summary } from './lib.mjs';

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const file = args[0];
if (!file || file.startsWith('--')) {
  console.error('Which file? npm run games:check -- draft.json');
  process.exit(1);
}

const days = JSON.parse(readFileSync(file, 'utf8'));
let recent = option('--recent') ? JSON.parse(readFileSync(option('--recent'), 'utf8')) : [];
if (!Array.isArray(recent)) recent = [recent];

const ready = {};
let failed = false;
for (const [date, day] of Object.entries(days).sort()) {
  const { errors, warnings, filled } = checkDay(day, recent);
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) errors.push(`"${date}" isn't a date like 2026-12-30`);
  console.log(`\n${date}: ${errors.length ? `${errors.length} ERRORS` : 'OK'}${warnings.length ? `, ${warnings.length} to look at` : ''}`);
  errors.forEach((e) => console.log(`  ERROR  ${e}`));
  warnings.forEach((w) => console.log(`  look   ${w}`));
  if (errors.length) failed = true;
  else { ready[date] = filled; recent = [...recent, summary(filled)]; }
}
if (failed) {
  console.log('\nNothing was saved. Fix the errors and run it again.');
  process.exit(1);
}

const rows = Object.entries(ready).map(([play_date, puzzles]) => ({ play_date, puzzles }));

if (option('--sql')) {
  const values = rows.map((r) => `('${r.play_date}', $games$${JSON.stringify(r.puzzles)}$games$::jsonb)`);
  writeFileSync(option('--sql'), `insert into public.daily_games (play_date, puzzles) values\n${values.join(',\n')}\non conflict (play_date) do nothing\nreturning play_date;\n`);
  console.log(`\nWrote ${option('--sql')}`);
}
if (args.includes('--starter')) {
  writeFileSync(new URL('../../public/games/starter.json', import.meta.url), `${JSON.stringify(rows.map((r) => r.puzzles))}\n`);
  console.log(`\nWrote public/games/starter.json (${rows.length} days)`);
}
if (args.includes('--save')) {
  const { adminClient } = await import('../lib/supabaseAdmin.mjs');
  const db = adminClient();
  const taken = await db.select('daily_games', `select=play_date&play_date=in.(${rows.map((r) => r.play_date).join(',')})`);
  const fresh = rows.filter((r) => !taken.some((t) => t.play_date === r.play_date));
  taken.forEach((t) => console.log(`${t.play_date} already has puzzles; left as they are`));
  if (fresh.length) await db.insert('daily_games', fresh);
  console.log(`Saved ${fresh.length} days`);
}
