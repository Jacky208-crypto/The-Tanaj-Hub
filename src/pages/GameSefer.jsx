import { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { bookLabel, getBookById } from '../data/books';
import { GamePage, RefLink, ResultCard, Rules } from '../components/games/GameKit';
import { shareTitle, useSecondsLeft } from '../components/games/gameHooks';
import { gameStrings } from '../components/games/gameStrings';
import Confetti from '../components/live/Confetti';
import { play } from '../lib/liveSound';
import { fetchChapterVerses } from '../lib/verseText';
import { recordResult, useSavedGame } from '../lib/games/progress';
import { BEST_PEREK, BEST_SEFER, PASUK_SECONDS, PEREK_SECONDS, PESUKIM, SHELVES, booksIn, perekPoints, seferOf, seferPoints } from '../lib/games/rules';
import { hebrewNumber, parseRef, say } from '../lib/games/text';
import styles from './GameSefer.module.css';

const BEST = BEST_SEFER + BEST_PEREK;
const TRANSLATE_KEY = 'tanaj-games-translate';
const readTranslate = () => { try { return localStorage.getItem(TRANSLATE_KEY) === '1'; } catch { return false; } };

const seferName = (id, language) => gameStrings(language).sefer.books[id] || bookLabel(id, language);
const number = (n, language) => (language === 'hebrew' ? hebrewNumber(n) : n);
const placeName = (r, language) => `${bookLabel(r.book, language)} ${number(r.chapter, language)}${language === 'hebrew' ? ', ' : ':'}${number(r.verse, language)}`;
const emojiFor = (points) => (points === BEST ? '🟩' : points >= BEST_SEFER ? '🟨' : points > 0 ? '🟧' : '🟥');

function Candles() {
  return (
    <svg className={styles.candles} viewBox="0 0 64 92" aria-hidden="true">
      {[16, 48].map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <path className={styles.flame} d="M0 3c4 6 5 9 0 14-5-5-4-8 0-14z" fill="#ffd36b" />
          <rect x="-4.5" y="18" width="9" height="34" rx="1.5" fill="#fff8e6" />
          <path d="M-9 52h18l-3 6h-3v18h4l3 8h-20l3-8h4V58h-3z" fill="#c79a3b" />
          <rect x="-12" y="84" width="24" height="6" rx="2" fill="#a87c28" />
        </g>
      ))}
    </svg>
  );
}

const Credit = () => <p className={styles.credit} dir="ltr">Inspo by <a href="https://www.kipa.co.il/mare-makom/" target="_blank" rel="noopener">kipa.co.il</a></p>;

// `onPick` is missing when the shelf is only being looked at.
function Shelf({ language, onPick, picked, right }) {
  const s = gameStrings(language).sefer;
  return (
    <div className={`${styles.shelf} ${right ? styles.low : ''}`}>
      {SHELVES.map((row, n) => (
        <div key={n} className={styles.plank} role="group" aria-label={s.shelves[n]}>
          {row.map((sefer, i) => {
            const mark = sefer.id === right ? styles.right : sefer.id === picked ? styles.wrong : '';
            return (
              <button
                key={sefer.id}
                type="button"
                className={`${styles.book} ${styles[`c${(n * 2 + i) % 6}`]} ${mark}`}
                style={{ '--tall': `${88 + ((i * 7 + n * 5) % 4) * 4}%` }}
                onClick={() => onPick?.(sefer)}
                disabled={!onPick}
              >
                <span style={{ '--letters': seferName(sefer.id, language).length }}>{seferName(sefer.id, language)}</span>
              </button>
            );
          })}
          {n === 0 && <Candles />}
        </div>
      ))}
    </div>
  );
}

function PerekPicker({ sefer, language, onPick }) {
  const s = gameStrings(language).sefer;
  const books = booksIn(sefer);
  const [book, setBook] = useState(books.length === 1 ? books[0] : null);
  return (
    <div className={styles.picker}>
      <h2>{s.whichPerek(seferName(sefer.id, language))}</h2>
      {books.length > 1 && (
        <div className={styles.chips} role="group" aria-label={s.whichBook}>
          {books.map((b) => <button key={b} type="button" aria-pressed={b === book} className={b === book ? styles.chipOn : ''} onClick={() => setBook(b)}>{bookLabel(b, language)}</button>)}
        </div>
      )}
      {book ? (
        <div className={styles.perakim}>
          {Array.from({ length: getBookById(book).chapters }, (_, i) => (
            <button key={`${book}${i}`} type="button" onClick={() => onPick({ book, chapter: i + 1 })}>{number(i + 1, language)}</button>
          ))}
        </div>
      ) : <p className={styles.choose}>{s.whichBook}</p>}
    </div>
  );
}

// Only for a puzzle saved without `means`: the whole pasuk, and it says so.
function WholePasuk({ place, language }) {
  const s = gameStrings(language).sefer;
  const [text, setText] = useState(null);
  useEffect(() => {
    let active = true;
    fetchChapterVerses(getBookById(place.book).sefaria, place.chapter, language)
      .then((verses) => { if (active) setText(verses[place.verse - 1] || s.noText); })
      .catch(() => { if (active) setText(s.noText); });
    return () => { active = false; };
  }, [place.book, place.chapter, place.verse, language, s]);
  return <p className={styles.translation} dir="ltr">{text ? <><b>{s.wholePasuk}</b> {text}</> : s.loadingText}</p>;
}

function Game({ day, language }) {
  const s = gameStrings(language);
  const g = s.sefer;
  const { pesukim } = day.puzzles.sefer;
  // `until` is when the running clock ends (a timestamp).
  const [game, save] = useSavedGame('sefer', day.id, { phase: 'intro', results: [], until: 0, done: false });
  const { phase, results, until } = game;
  const [translate, setTranslate] = useState(readTranslate);
  const next = useRef(null);

  const asking = phase === 'book' || phase === 'perek';
  const index = asking ? results.length : Math.max(0, results.length - 1);
  const pasuk = pesukim[index];
  const place = parseRef(pasuk.ref);
  const rightSefer = seferOf(place.book);
  const result = results.at(-1);
  const score = results.reduce((sum, r) => sum + r.points, 0);

  const left = useSecondsLeft(asking ? until : null);
  const seconds = Math.min(PASUK_SECONDS, Math.ceil(left ?? 0));

  // The question is over: keep what was picked and show the answer.
  const close = useCallback((given) => {
    save((old) => (old.phase === 'book' || old.phase === 'perek' ? { ...old, phase: 'reveal', results: [...old.results, given] } : old));
    play(given.points >= BEST_SEFER ? 'correct' : 'wrong');
  }, [save]);

  const pickSefer = (sefer) => {
    if (left === 0) return;
    const points = seferPoints(sefer.id, rightSefer.id);
    if (points === BEST_SEFER) {
      play('join');
      save((old) => ({ ...old, phase: 'perek', until: Date.now() + PEREK_SECONDS * 1000 }));
    } else close({ sefer: sefer.id, points });
  };
  const pickPerek = (picked) => {
    if (left === 0) return;
    close({ sefer: rightSefer.id, picked, points: BEST_SEFER + perekPoints(picked, place) });
  };

  const expired = asking && left === 0;
  const rightId = rightSefer.id;
  useEffect(() => {
    if (!expired) return undefined;
    const timer = setTimeout(() => close(phase === 'perek' ? { sefer: rightId, points: BEST_SEFER, late: true } : { points: 0, late: true }), 0);
    return () => clearTimeout(timer);
  }, [expired, phase, rightId, close]);
  useEffect(() => { if (asking && seconds > 0 && seconds <= 5) play('tick'); }, [asking, seconds]);
  useEffect(() => { if (phase === 'reveal') next.current?.focus({ preventScroll: true }); }, [phase]);

  const start = () => { play('go'); save((old) => ({ ...old, phase: 'book', until: Date.now() + PASUK_SECONDS * 1000 })); };
  const finish = () => {
    save((old) => ({ ...old, phase: 'final', done: true }));
    recordResult('sefer', day.date, { won: score >= (PESUKIM * BEST) / 2, bucket: Math.min(10, Math.floor(score / 100)) });
    play('finish');
    window.scrollTo(0, 0);
  };
  const toggleTranslation = () => setTranslate((on) => {
    try { localStorage.setItem(TRANSLATE_KEY, on ? '0' : '1'); } catch { /* private window */ }
    return !on;
  });

  if (phase === 'final') {
    const best = PESUKIM * BEST;
    const grid = results.map((r) => emojiFor(r.points)).join('');
    return (
      <div className={styles.final}>
        {score >= best * 0.8 && <Confetti duration={3200} count={110} />}
        <ResultCard
          game="sefer"
          day={day}
          title={g.ranks[Math.min(5, Math.floor((score / best) * 5))]}
          grid={grid}
          shareText={`${shareTitle('Guess the Sefer', day.date, `${score}/${best}`)}\n${grid}`}
          buckets={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]}
          today={Math.min(10, Math.floor(score / 100))}
        >
          <p className={styles.total}>{g.final}: <b dir="ltr">{score} / {best}</b></p>
          <ul className={styles.recap}>
            {pesukim.map((p, i) => (
              <li key={p.ref}>
                <span aria-hidden="true">{emojiFor(results[i].points)}</span>
                <div>
                  <p lang="he" dir="rtl">{p.text.slice(...p.mark)}</p>
                  <RefLink to={p.ref}>{placeName(parseRef(p.ref), language)}</RefLink>
                </div>
                <b>+{results[i].points}</b>
              </li>
            ))}
          </ul>
        </ResultCard>
        <Credit />
      </div>
    );
  }

  const verdict = phase !== 'reveal' ? null
    : result.points === BEST ? 'perfect'
    : result.points >= BEST_SEFER ? 'sefer'
    : result.late ? 'time'
    : result.points >= 40 ? 'near'
    : result.points > 0 ? 'shelf' : 'no';

  return (
    <div className={styles.room}>
      {phase !== 'intro' && (
        <div className={styles.hud}>
          <span className={`${styles.pill} ${asking && seconds <= 5 ? styles.hurry : ''}`} role="timer" data-quick-clock={asking || undefined}>{asking ? seconds : '·'}</span>
          <span className={styles.dots} role="img" aria-label={g.pasukOf(index + 1, PESUKIM)}>
            {Array.from({ length: PESUKIM }, (_, i) => (
              <i key={i} className={i < results.length ? (results[i].points >= BEST_SEFER ? styles.good : results[i].points ? styles.fair : styles.bad) : i === results.length && asking ? styles.now : ''} />
            ))}
          </span>
          <span className={styles.pill}>{g.points(score)}</span>
        </div>
      )}

      {phase === 'perek'
        ? <PerekPicker key={`perek${index}`} sefer={rightSefer} language={language} onPick={pickPerek} />
        : <Shelf language={language} onPick={phase === 'book' ? pickSefer : undefined} picked={phase === 'reveal' ? result.sefer : null} right={phase === 'reveal' ? rightSefer.id : null} />}

      {phase === 'intro' && (
        <div className={`${styles.paper} ${styles.introPaper}`}>
          <h2>{g.name}</h2>
          <p>{g.tagline}</p>
          <ul className={styles.facts}>{g.facts.map(([n, label]) => <li key={label}><b>{n}</b>{label}</li>)}</ul>
          <button type="button" className={styles.go} onClick={start}>{g.begin}</button>
        </div>
      )}

      {asking && (
        <div className={styles.paper} key={`pasuk${index}`}>
          <p className={styles.paperTop}><span>{g.pasukOf(index + 1, PESUKIM)}</span>{phase === 'book' && <span>{g.tapSefer}</span>}</p>
          <p className={styles.quote} lang="he" dir="rtl">{pasuk.text.slice(...pasuk.mark)}</p>
          {language !== 'hebrew' && (
            <>
              {translate && (pasuk.means
                ? <p className={styles.translation} dir="ltr">{say(pasuk.means, language)}</p>
                : <WholePasuk key={pasuk.ref} place={place} language={language} />)}
              <button type="button" className={styles.translate} aria-pressed={translate} onClick={toggleTranslation}>{g.translate}</button>
            </>
          )}
        </div>
      )}

      {phase === 'reveal' && (
        <div className={`${styles.paper} ${result.points >= BEST_SEFER ? styles.paperGood : result.points ? '' : styles.paperBad}`} role="status">
          <div className={styles.verdict}>
            <div>
              <h2>{g.verdicts[verdict]}</h2>
              <p>{g.isFrom} <b>{placeName(place, language)}</b></p>
            </div>
            <span className={styles.stamp}><b>+{result.points}</b>{g.pts}</span>
          </div>
          <p className={styles.full} lang="he" dir="rtl">
            {pasuk.text.slice(0, pasuk.mark[0])}<mark>{pasuk.text.slice(...pasuk.mark)}</mark>{pasuk.text.slice(pasuk.mark[1])}
          </p>
          <RefLink to={pasuk.ref} className={styles.open}>{g.openIt}</RefLink>
          <button ref={next} type="button" className={styles.go} onClick={results.length === PESUKIM ? finish : start}>{results.length === PESUKIM ? g.finish : g.next}</button>
        </div>
      )}
      <Credit />
    </div>
  );
}

export default function GameSefer() {
  const { language } = useLanguage();
  const g = gameStrings(language).sefer;
  const help = (
    <>
      <Rules list={g.rules} />
      <table className={styles.table}><tbody>{g.table.map(([what, points]) => <tr key={what}><td>{what}</td><td dir="ltr">{points}</td></tr>)}</tbody></table>
    </>
  );
  return (
    <GamePage game="sefer" sound help={help} look={styles.look}>
      {(day) => <Game key={day.id} day={day} language={language} />}
    </GamePage>
  );
}
