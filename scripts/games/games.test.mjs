// npm run test:games
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addDays, gameNumber, localDate, msToNextGame, startOfDay } from '../../src/lib/games/day.js';
import { mergeProgress, sameProgress } from '../../src/lib/games/merge.js';
import { OPENS, canReplay, isOpen, nextOpening } from '../../src/lib/games/release.js';
import { hebrewNumber, isExact, matchAnswer, parts, say } from '../../src/lib/games/text.js';
import { bearingOf, flattenAnswers, perekPoints, scoreGuess, seferPoints } from '../../src/lib/games/rules.js';
import { checkDay, summary } from './lib.mjs';

const example = JSON.parse(readFileSync(new URL('./example.json', import.meta.url), 'utf8'));
const day = () => structuredClone(example['2026-12-30']);

// Runs `check` as if the device were in that time zone.
function inZone(zone, check) {
  const was = process.env.TZ;
  process.env.TZ = zone;
  try { check(); } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
}
// The UTC moment December 31st begins in each place.
const MIDNIGHTS = {
  'Asia/Jerusalem': '2026-12-30T22:00:00Z',
  'America/Panama': '2026-12-31T05:00:00Z',
  'America/Mexico_City': '2026-12-31T06:00:00Z',
  'America/Argentina/Buenos_Aires': '2026-12-31T03:00:00Z',
  'Australia/Sydney': '2026-12-30T13:00:00Z',
  'Asia/Kolkata': '2026-12-30T18:30:00Z',
  'Pacific/Kiritimati': '2026-12-30T10:00:00Z',
};

test('the day changes at midnight where the player is', () => {
  for (const [zone, iso] of Object.entries(MIDNIGHTS)) inZone(zone, () => {
    const at = Date.parse(iso);
    assert.equal(localDate(at - 1000), '2026-12-30', zone);
    assert.equal(localDate(at), '2026-12-31', zone);
    assert.equal(startOfDay('2026-12-31'), at, zone);
    assert.equal(msToNextGame(at - 1000), 1000, zone);
    assert.equal(msToNextGame(at), 24 * 3600000, zone);
  });
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(gameNumber('2026-12-30'), 2);
});

test('the countdown is right on clock-change days too', () => {
  const hours = (iso) => msToNextGame(Date.parse(iso)) / 3600000;
  inZone('Asia/Jerusalem', () => {
    assert.equal(hours('2027-03-25T22:00:00Z'), 23); // clocks go forward
    assert.equal(hours('2027-10-30T21:00:00Z'), 25); // and back
  });
  inZone('America/New_York', () => {
    assert.equal(hours('2027-03-14T05:00:00Z'), 23);
    assert.equal(hours('2027-11-07T04:00:00Z'), 25);
  });
});

test('Shem HaYom marks repeated letters only as often as the answer has them', () => {
  assert.deepEqual(scoreGuess('AARON', 'NAVAL'), ['present', 'correct', 'absent', 'absent', 'present']);
  assert.deepEqual(scoreGuess('LLAMA', 'NAVAL'), ['present', 'absent', 'present', 'absent', 'present']);
  assert.deepEqual(scoreGuess('NAVAL', 'NAVAL'), Array(5).fill('correct'));
});

test('answers are recognised in any language and spelling', () => {
  const kings = flattenAnswers(day().tehom.prompts[2].answers).map((a) => a.text);
  const found = (typed) => { const i = matchAnswer(typed, kings); return i < 0 ? null : parts(kings[i])[0]; };
  for (const typed of ['Chizkiyahu', 'hizkiyahu', 'Jizkiyahu', 'Hezekiah', 'Ezequías', 'ezequias', 'חזקיהו', 'חִזְקִיָּהוּ', 'king Hezekiah', 'המלך חזקיהו']) {
    assert.equal(found(typed), 'Chizkiyahu', typed);
  }
  assert.equal(found('Yehoshafat'), 'Yehoshafat');
  assert.equal(found('Yehoshaphat'), 'Yehoshafat');
  assert.equal(found('Yehosafat'), 'Yehoshafat');
  assert.equal(found('Josaphat'), 'Yehoshafat'); // one letter from "Josafat"
  assert.equal(found('Asa'), 'Asa');
  for (const typed of ['Achav', 'Shlomo', 'Ana', 'x', '', '!!!', 'אחאב']) assert.equal(found(typed), null, typed);
});

test("a father's name, a title or the kind of place doesn't spoil an answer", () => {
  const ask = (date, n) => {
    const texts = flattenAnswers(example[date].tehom.prompts[n].answers).map((a) => a.text);
    return (typed) => { const i = matchAnswer(typed, texts); return i < 0 ? null : parts(texts[i])[0]; };
  };
  const spy = ask('2026-12-31', 1);
  for (const typed of ['Setur ben Mijael', 'Setur ben Michael', 'Setur son of Michael', 'Setur hijo de Mijael', 'Setur, ben Michael', 'Satur ben Michael', 'סתור בן מיכאל', 'סיתור', 'סתור']) assert.equal(spy(typed), 'Setur', typed);
  assert.equal(spy('Gadi ben Susi'), 'Gadi');
  assert.equal(spy('Gadiel ben Sodi'), 'Gadiel');
  assert.equal(spy('Yehoshua bin Nun'), 'Yehoshua');
  assert.equal(spy('Nachbi ben Vofsi'), 'Nachbi');
  assert.equal(spy('ben Michael'), null);
  assert.equal(spy('Moshe ben Amram'), null);
  const mountain = ask('2026-12-31', 4);
  for (const typed of ['Har HaMor', 'Hamor', 'הר המור', 'Monte de la mirra']) assert.equal(mountain(typed), 'Har HaMor', typed);
  for (const typed of ['Givat HaLevonah', 'Guivat Halevoná', 'Har HaLevonah', 'גבעת הלבונה']) assert.equal(mountain(typed), 'Givat HaLevonah', typed);
  assert.equal(mountain('Levanon'), 'Levanon');
  assert.equal(mountain('Har HaKarmel'), 'Karmel');
  assert.equal(mountain('Mount of Olives'), 'Har HaZeitim');
  const king = ask('2027-01-01', 4);
  assert.equal(king('Og melech HaBashan'), 'Og');
  assert.equal(king('Sijón rey de Jeshbón'), 'Sichon');
  assert.equal(king('Ben Hadad'), 'Ben Hadad');
  assert.equal(king('בלק בן צפור'), 'Balak');
  const warrior = ask('2027-01-01', 5);
  assert.equal(warrior('Uriyah HaChiti'), 'Uriyah');
  assert.equal(warrior('Benayahu ben Yehoyada'), 'Benayahu');
  assert.ok(!isExact('Setur ben Mijael', 'Setur | Setur | סתור')); // the player sees "Setur" before it counts
});

test('every answer in the example is recognised as itself, in all spellings', () => {
  for (const d of Object.values(example)) for (const p of d.tehom.prompts) {
    const texts = flattenAnswers(p.answers).map((a) => a.text);
    texts.forEach((text, i) => parts(text).forEach((spelling) => assert.equal(matchAnswer(spelling, texts), i, `${spelling} in ${p.q}`)));
  }
});

test('puzzle strings show the right language', () => {
  assert.equal(say('Noah | Noá | נח', 'spanish'), 'Noá');
  assert.equal(say('Noah |  | נח', 'spanish'), 'Noah');
  assert.deepEqual([15, 16, 24, 115, 119].map(hebrewNumber), ['טו', 'טז', 'כד', 'קטו', 'קיט']);
});

test('sefer and perek points', () => {
  assert.equal(seferPoints('shmuel', 'shmuel'), 100);
  assert.equal(seferPoints('shoftim', 'shmuel'), 60);
  assert.equal(seferPoints('yehoshua', 'shmuel'), 40);
  assert.equal(seferPoints('treiasar', 'shmuel'), 20);
  assert.equal(seferPoints('devarim', 'yehoshua'), 0);
  const at = (book, chapter) => ({ book, chapter });
  assert.equal(perekPoints(at('shmuela', 17), at('shmuela', 17)), 100);
  assert.equal(perekPoints(at('shmuela', 16), at('shmuela', 17)), 60);
  assert.equal(perekPoints(at('shmuela', 14), at('shmuela', 17)), 30);
  assert.equal(perekPoints(at('shmuelb', 17), at('shmuela', 17)), 0);
  assert.equal(perekPoints(null, at('shmuela', 17)), 0);
});

test('the example days pass the checker', () => {
  for (const [date, d] of Object.entries(example)) assert.deepEqual(checkDay(d).errors, [], date);
});

test('the checker catches mistakes', () => {
  const errorsAfter = (change) => { const d = day(); change(d); return checkDay(d).errors.join('\n'); };
  assert.match(errorsAfter((d) => { d.shem.english.answer = 'MOSES6'; }), /isn't 5 letters/);
  assert.match(errorsAfter((d) => { d.shem.hebrew.ref = 'shmuela 5:1'; }), /isn't in shmuela 5:1/);
  assert.match(errorsAfter((d) => { d.degalim.groups[0].items[0] = d.degalim.groups[1].items[0]; }), /appears twice/);
  assert.match(errorsAfter((d) => { delete d.degalim.traps; }), /at least one false group/);
  assert.match(errorsAfter((d) => { d.degalim.traps[0].items = d.degalim.groups[0].items.map((x) => x.split(' | ')[0]); }), /no more than 2/);
  assert.match(errorsAfter((d) => { d.degalim.groups[0].why = 'Elah is a valley too, but the kings need it. | a | א'; }), /fits another group too/);
  assert.match(errorsAfter((d) => { d.tehom.prompts.pop(); }), /needs 7 prompts/);
  assert.match(errorsAfter((d) => { d.tehom.prompts[0].answers['100'].push('Yosef | Yosef | יוסף'); }), /can't be told apart/);
  assert.match(errorsAfter((d) => { d.tehom.prompts[0].answers['100'].push(d.tehom.prompts[0].answers['85'].pop()); }), /exactly one 100-point/);
  assert.match(errorsAfter((d) => { d.sefer.pesukim[0].quote = 'לא כתוב כאן'; }), /quote isn't in that pasuk/);
  assert.match(errorsAfter((d) => { d.sefer.pesukim[0] = { ref: 'vaikra 1:1', quote: 'וידבר יהוה אליו' }; d.sefer.pesukim[0] = { ref: 'vaikra 4:1', quote: 'וידבר יהוה אל משה לאמר' }; }), /same words are also in/);
  assert.match(errorsAfter((d) => { d.sefer.pesukim[0].ref = 'shoftim 99:1'; }), /doesn't exist/);
  assert.match(errorsAfter((d) => { delete d.sefer.pesukim[0].means; }), /quoted words only/);
  assert.match(checkDay(day(), [summary(day())]).errors.join('\n'), /used recently/);
});

test('games open at the player\'s own midnight, and Tehom at 5 pm in Panama at the latest', () => {
  const open = (at) => Object.keys(OPENS).filter((g) => isOpen(g, at)).sort().join();
  const everywhere = Date.parse('2026-12-31T22:00:00Z');
  for (const [zone, iso] of Object.entries(MIDNIGHTS)) inZone(zone, () => {
    const dec31 = Date.parse(iso);
    const tehom = Math.min(dec31 + 24 * 3600000, everywhere);
    assert.equal(open(dec31 - 1000), 'sefer', zone);
    assert.equal(open(dec31), 'degalim,sefer,shem', zone);
    assert.equal(open(tehom - 1000), 'degalim,sefer,shem', zone);
    assert.equal(open(tehom), 'degalim,sefer,shem,tehom', zone);
    assert.equal(nextOpening(dec31 - 1000), dec31, zone);
    assert.equal(nextOpening(dec31), tehom, zone);
    assert.equal(nextOpening(tehom), null, zone);
  });
  // In the Americas that is still December 31st, so they play that day's puzzle first.
  inZone('America/Panama', () => assert.equal(localDate(everywhere), '2026-12-31'));
});
test('progress from two devices is put together', () => {
  const game = (id, done, at) => ({ id, at, state: { done, at } });
  const games = (mine, theirs) => mergeProgress({ games: { sefer: mine } }, { games: { sefer: theirs } }).games.sefer;
  const today = '2026-12-30';
  const done = game(today, true, 1);
  const playing = game(today, false, 9);
  assert.equal(games(playing, done), done);
  assert.equal(games(done, playing), done);
  assert.equal(games(game(today, false, 1), playing), playing);
  assert.equal(games(game('2026-12-29', true, 99), playing), playing);
  assert.equal(games(playing, game(`${today}-starter`, true, 99)), playing);
  // Games played on only one of them are all kept.
  assert.deepEqual(Object.keys(mergeProgress({ games: { sefer: done } }, { games: { tehom: done } }).games).sort(), ['sefer', 'tehom']);

  const stats = (played, last, best) => ({ played, last, best, wins: 0, streak: 0, spread: {} });
  const merged = mergeProgress({ stats: { shem: stats(1, today, 1) } }, { stats: { shem: stats(5, '2026-12-29', 4) } }).stats.shem;
  assert.deepEqual([merged.played, merged.best], [5, 4]);
  assert.equal(mergeProgress({ kept: { tehom: { deepest: 500, gear: 'a', at: 1 } } }, { kept: { tehom: { deepest: 90, gear: 'b', at: 2 } } }).kept.tehom.deepest, 500);

  assert.ok(sameProgress({ a: { x: 1, y: [2] }, b: 1 }, { b: 1, a: { y: [2], x: 1 } }));
  assert.ok(!sameProgress({ a: 1 }, { a: 2 }));
});

test('Tehom tells an exact answer from a near miss, and names every score', () => {
  const king = 'Yehoshafat | Yehoshafat | יהושפט | Jehoshaphat | Josafat';
  assert.ok(isExact('Josafat', king));
  assert.ok(!isExact('Josaphatt x', king));
  assert.ok(!isExact('Yehoshafit', king));
  assert.equal(matchAnswer('Yehoshafit', [king]), 0);
  assert.deepEqual([0, 150, 151, 250, 251, 350, 351, 449, 450, 700].map(bearingOf), ['plankton', 'plankton', 'schooler', 'schooler', 'rare', 'rare', 'deepcut', 'deepcut', 'tehom', 'tehom']);
});

test('games can be replayed only until the test day is over', () => {
  inZone('America/Panama', () => {
    assert.ok(canReplay(Date.parse('2027-01-01T04:59:59Z')));
    assert.ok(!canReplay(Date.parse('2027-01-01T05:00:00Z')));
  });
});
