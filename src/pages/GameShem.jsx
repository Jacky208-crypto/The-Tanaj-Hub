import { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { GamePage, Icon, RefLink, ResultCard, Rules } from '../components/games/GameKit';
import { shareTitle, useToast } from '../components/games/gameHooks';
import { gameStrings, slotOf } from '../components/games/gameStrings';
import Confetti from '../components/live/Confetti';
import { loadWords } from '../lib/games/puzzles';
import { recordResult, useSavedGame } from '../lib/games/progress';
import { MAX_GUESSES, WORD_LENGTH, scoreGuess } from '../lib/games/rules';
import { finalForm, plainHebrew } from '../lib/games/text';
import styles from './GameShem.module.css';

const FLIP_MS = 300; // between one tile and the next
const REVEAL_MS = FLIP_MS * WORD_LENGTH + 250;
const RANK = { absent: 1, present: 2, correct: 3 };
const EMOJI = { correct: '🟩', present: '🟨', absent: '⬛' };

const KEYBOARDS = {
  english: ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'],
  spanish: ['QWERTYUIOP', 'ASDFGHJKLÑ', 'ZXCVBNM'],
  hebrew: ['קראטופ', 'שדגכעיחל', 'זסבהנמצת'],
};
// The Israeli layout by physical key, so a Hebrew player doesn't have to switch
// the computer's keyboard. The final letters' keys type the normal letter.
const HEBREW_KEYS = {
  KeyE: 'ק', KeyR: 'ר', KeyT: 'א', KeyY: 'ט', KeyU: 'ו', KeyI: 'נ', KeyO: 'מ', KeyP: 'פ',
  KeyA: 'ש', KeyS: 'ד', KeyD: 'ג', KeyF: 'כ', KeyG: 'ע', KeyH: 'י', KeyJ: 'ח', KeyK: 'ל', KeyL: 'כ', Semicolon: 'פ',
  KeyZ: 'ז', KeyX: 'ס', KeyC: 'ב', KeyV: 'ה', KeyB: 'נ', KeyN: 'מ', KeyM: 'צ', Comma: 'ת', Period: 'צ',
};

function letterFrom(e, language) {
  if (language === 'hebrew') {
    return plainHebrew(e.key) || HEBREW_KEYS[e.code] || null;
  }
  const typed = e.key.length === 1 ? e.key.toUpperCase() : '';
  if (typed === 'Ñ') return language === 'spanish' ? 'Ñ' : null;
  const plain = typed.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/^[A-Z]$/.test(plain)) return plain;
  return /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : null; // typing with a Hebrew keyboard on
}

// Transliterated names aren't in any dictionary, so besides the word list a
// guess that could be a name (GIDON, YISHA) is fine; a jumble (XQZRT) isn't.
function couldBeName(word) {
  const vowels = (word.match(/[AEIOUY]/g) || []).length;
  const softened = word.replace(/SH|CH|TZ|KH|TH|PH/g, 'S');
  return vowels >= 2 && vowels <= 4 && !/[^AEIOUY]{3}/.test(softened) && !/(.)\1\1/.test(word);
}

function Game({ day, language }) {
  const s = gameStrings(language);
  const w = s.shem;
  const hebrew = language === 'hebrew';
  const puzzle = day.puzzles.shem[language];
  const answer = hebrew ? plainHebrew(puzzle.answer) : puzzle.answer;

  const [saved, save] = useSavedGame(slotOf('shem', language), day.id, { guesses: [], done: false });
  const { guesses } = saved;
  const [typed, setTyped] = useState('');
  const [revealing, setRevealing] = useState(-1); // the row turning over right now
  const [shaking, setShaking] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [toast, say] = useToast();
  const words = useRef(null);
  const timers = useRef([]);

  useEffect(() => {
    let active = true;
    loadWords(hebrew).then((set) => { if (active) words.current = set; });
    const pending = timers.current;
    return () => { active = false; pending.forEach(clearTimeout); };
  }, [hebrew]);

  const won = guesses.at(-1) === answer;
  const finished = won || guesses.length === MAX_GUESSES;
  const busy = revealing >= 0;
  const showResult = finished && !busy;

  const refuse = useCallback((message) => {
    say(message);
    setShaking(true);
    timers.current.push(setTimeout(() => setShaking(false), 500));
  }, [say]);

  const submit = useCallback(() => {
    if ([...typed].length < WORD_LENGTH) return refuse(w.short);
    if (guesses.includes(typed)) return refuse(w.repeated);
    const known = typed === answer || !words.current || words.current.has(typed) || (!hebrew && couldBeName(typed));
    if (!known) return refuse(w.unknown);

    const next = [...guesses, typed];
    const isWin = typed === answer;
    const isOver = isWin || next.length === MAX_GUESSES;
    save({ guesses: next, done: isOver });
    if (isOver) recordResult('shem', day.date, { won: isWin, bucket: isWin ? next.length : 'X' });
    setTyped('');
    setRevealing(next.length - 1);
    timers.current.push(setTimeout(() => {
      setRevealing(-1);
      if (isWin) { say(w.wins[next.length - 1], 2200); setCelebrate(true); }
      else if (isOver) say(w.lost, 2200);
    }, REVEAL_MS));
    return undefined;
  }, [typed, guesses, answer, hebrew, w, day.date, save, say, refuse]);

  const press = useCallback((key) => {
    if (finished || busy) return;
    if (key === 'enter') submit();
    else if (key === 'erase') setTyped((t) => t.slice(0, -1));
    else setTyped((t) => (t.length < WORD_LENGTH ? t + key : t));
  }, [finished, busy, submit]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      // Enter on a focused button presses that button, unless it's a key of
      // the board that was just clicked: then it sends the guess.
      if (e.key === 'Enter') { if (!e.target.closest('button:not([data-key]), a')) { e.preventDefault(); press('enter'); } return; }
      if (e.key === 'Backspace') { press('erase'); return; }
      const letter = letterFrom(e, language);
      if (letter) press(letter);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press, language]);

  // A key takes its best color so far, once its row has finished turning.
  const keyMarks = {};
  guesses.slice(0, busy ? revealing : undefined).forEach((g) => {
    scoreGuess(g, answer).forEach((mark, i) => {
      if (!keyMarks[g[i]] || RANK[mark] > RANK[keyMarks[g[i]]]) keyMarks[g[i]] = mark;
    });
  });

  const show = (letter, i) => (hebrew && i === WORD_LENGTH - 1 ? finalForm(letter) : letter);
  const rows = Array.from({ length: MAX_GUESSES }, (_, r) => {
    const word = guesses[r] ?? (r === guesses.length ? typed : '');
    const marks = r < guesses.length ? scoreGuess(word, answer) : null;
    const label = Array.from({ length: WORD_LENGTH }, (__, i) => (word[i] ? `${word[i]}${marks ? ` ${w.marks[marks[i]]}` : ''}` : w.empty)).join(', ');
    const classes = [styles.row];
    if (r === guesses.length && shaking) classes.push(styles.shake);
    if (celebrate && r === guesses.length - 1) classes.push(styles.hop);
    return (
      <div key={r} className={classes.join(' ')} role="img" aria-label={`${w.guess(r + 1)}: ${label}`}>
        {Array.from({ length: WORD_LENGTH }, (__, i) => (
          <span
            key={i}
            className={`${styles.tile} ${word[i] ? styles.filled : ''} ${marks ? styles[marks[i]] : ''} ${r === revealing ? styles.flip : ''}`}
            style={{ '--i': i }}
          >
            {word[i] ? show(word[i], i) : ''}
          </span>
        ))}
      </div>
    );
  });

  const grid = guesses.map((g) => {
    const line = scoreGuess(g, answer).map((m) => EMOJI[m]);
    return (hebrew ? line.reverse() : line).join('');
  }).join('\n');
  const tries = `${won ? guesses.length : 'X'}/${MAX_GUESSES}`;
  const shown = [...answer].map(show).join('');

  return (
    <div className={styles.game}>
      {toast}
      <div className={styles.board}>{rows}</div>
      {celebrate && <Confetti duration={3200} count={110} />}
      {showResult ? (
        <ResultCard
          game="shem"
          day={day}
          title={won ? w.wins[guesses.length - 1] : w.lost}
          grid={grid}
          shareText={`${shareTitle('Shem HaYom', day.date, tries)}\n\n${grid}`}
          buckets={[1, 2, 3, 4, 5, 6]}
          today={won ? guesses.length : 'X'}
        >
          <div className={styles.answer}>
            <p className={styles.answerName}>{shown}{!hebrew && <span lang="he" dir="rtl">{puzzle.he}</span>}</p>
            <p><b>{w[puzzle.kind]}.</b> {puzzle.about}</p>
            <RefLink to={puzzle.ref}>{s.readIt}</RefLink>
          </div>
        </ResultCard>
      ) : (
        <div className={styles.keyboard} dir="ltr">
          {KEYBOARDS[language].map((line, n) => (
            <div key={line} className={styles.keys}>
              {n === 2 && <button type="button" data-key className={`${styles.key} ${styles.wide}`} onClick={() => press('enter')}>{w.enter}</button>}
              {[...line].map((k) => (
                <button key={k} type="button" data-key className={`${styles.key} ${keyMarks[k] ? styles[keyMarks[k]] : ''}`} onClick={() => press(k)} aria-label={keyMarks[k] ? `${k}, ${w.marks[keyMarks[k]]}` : k}>
                  {k}
                </button>
              ))}
              {n === 2 && <button type="button" data-key className={`${styles.key} ${styles.wide}`} onClick={() => press('erase')} aria-label={w.erase}><Icon name="erase" /></button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Help({ language }) {
  const w = gameStrings(language).shem;
  const examples = { english: ['RIVKA', 'YOSEF', 'LAVAN'], spanish: ['RIVKA', 'YOSEF', 'LAVAN'], hebrew: ['אברהמ', 'יהושע', 'שמשונ'] }[language];
  const kinds = ['correct', 'present', 'absent'];
  const at = [0, 2, 3];
  return (
    <>
      <Rules list={w.rules} />
      {examples.map((word, n) => (
        <div key={word} className={styles.example}>
          <div className={styles.row} aria-hidden="true">
            {[...word].map((c, i) => <span key={i} className={`${styles.tile} ${styles.filled} ${i === at[n] ? styles[kinds[n]] : ''}`}>{i === 4 ? finalForm(c) : c}</span>)}
          </div>
          <p><b>{word[at[n]]}</b> {w[kinds[n]]}</p>
        </div>
      ))}
    </>
  );
}

export default function GameShem() {
  const { language } = useLanguage();
  return (
    <GamePage game="shem" firstHelp help={<Help language={language} />}>
      {(day) => <Game key={`${day.id}-${language}`} day={day} language={language} />}
    </GamePage>
  );
}
