import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLanguage } from '../context/LanguageContext';
import { GamePage, Modal, RefLink, ResultCard, Rules } from '../components/games/GameKit';
import { shareTitle, useSecondsLeft } from '../components/games/gameHooks';
import { gameStrings } from '../components/games/gameStrings';
import { PX_PER_METRE, drawDove, drawOcean, sizeCanvas } from '../components/games/ocean';
import Confetti from '../components/live/Confetti';
import { play } from '../lib/liveSound';
import { getKept, getStats, keep, liveStreak, recordResult, useSavedGame } from '../lib/games/progress';
import { GEAR, MARKS, METRES_PER_POINT, PROMPTS, PROMPT_SECONDS, TIERS, flattenAnswers } from '../lib/games/rules';
import { matchAnswer, say as inLanguage } from '../lib/games/text';
import styles from './GameTehom.module.css';

const READY_MS = 3000; // to read the question before the clock starts
const EMOJI = { 0: '⬜', 10: '🟦', 15: '🟦', 30: '🟩', 60: '🟨', 85: '🟧', 100: '🟥' };
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const pointsOf = (answers) => answers.reduce((sum, a) => sum + a.points, 0);
const easeInOut = (f) => (f < 0.5 ? 2 * f * f : 1 - ((-2 * f + 2) ** 2) / 2);

// The sea behind the game. It sinks to `depth` whenever that changes, writing
// the number into `depthLabel` on the way, and then calls onArrive. Everything
// that moves is written straight to the page, so React isn't involved 60 times
// a second.
function Ocean({ depth, depthLabel, onArrive, marks, you, gear, calm }) {
  const canvas = useRef(null);
  const ruler = useRef(null);
  const trip = useRef({ from: depth, to: depth, start: 0, ms: 0, arrived: true });
  const arrive = useRef(onArrive);
  const here = useRef(null);
  const wearing = useRef(gear);
  const diver = useRef(null); // how far down the screen the dove is, 0–1
  const wanted = calm ? 0.6 : 0.36; // higher during the game, to leave room for the question
  const target = useRef(wanted);
  useEffect(() => { wearing.current = gear; target.current = wanted; }, [gear, wanted]);
  useEffect(() => { arrive.current = onArrive; }, [onArrive]);

  useEffect(() => {
    const now = performance.now();
    const at = trip.current.at ?? depth;
    const far = Math.abs(depth - at);
    const ms = !far || reducedMotion() ? 0 : 1100 + far * 1.7;
    trip.current = { from: at, to: depth, at, start: now, ms, arrived: !far };
  }, [depth]);

  useEffect(() => {
    let frame;
    const draw = (time) => {
      frame = requestAnimationFrame(draw);
      const el = canvas.current;
      if (!el || !el.clientWidth) return;
      const move = trip.current;
      const f = move.ms ? Math.min(1, (time - move.start) / move.ms) : 1;
      move.at = move.from + (move.to - move.from) * easeInOut(Math.max(0, f));
      if (depthLabel.current) depthLabel.current.textContent = `${Math.round(move.at).toLocaleString('en')} m`;
      sizeCanvas(el);
      diver.current = diver.current === null || reducedMotion() ? target.current : diver.current + (target.current - diver.current) * 0.06;
      const diverY = el.clientHeight * diver.current;
      here.current.style.transform = `translateY(${diverY - 12}px)`;
      const surface = drawOcean(el, { depth: move.at, diverY, t: reducedMotion() ? 0 : time / 1000, sinking: f < 1 ? Math.sin(f * Math.PI) : 0, gear: wearing.current });
      for (const node of ruler.current.children) {
        const y = surface + Number(node.dataset.depth) * PX_PER_METRE;
        node.style.transform = `translateY(${y}px)`;
        node.style.visibility = y > -30 && y < el.clientHeight + 30 ? 'visible' : 'hidden';
      }
      if (f === 1 && !move.arrived) { move.arrived = true; arrive.current(); }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [depthLabel]);

  return (
    <div className={styles.sea} aria-hidden="true">
      <canvas ref={canvas} />
      <div ref={ruler}>
        {Array.from({ length: 71 }, (_, i) => <span key={i} data-depth={i * 100} className={styles.tick}>{i * 100} m</span>)}
        {marks.map((m, i) => <span key={m} data-depth={MARKS[i].depth + 40} className={`${styles.mark} ${i % 2 ? styles.markEnd : ''}`}><b>{MARKS[i].depth.toLocaleString('en')} m</b>{m}</span>)}
      </div>
      <span ref={here} className={styles.you}>{you}</span>
    </div>
  );
}

// Follows the part of the screen that isn't under the phone's keyboard.
function useVisibleHeight(ref) {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return undefined;
    const fit = () => {
      if (!ref.current) return;
      ref.current.style.setProperty('--seen', `${view.height}px`);
      ref.current.style.setProperty('--seen-top', `${view.offsetTop}px`);
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => { view.removeEventListener('resize', fit); view.removeEventListener('scroll', fit); };
  }, [ref]);
}

// The clock: a tank of air that empties.
function AirTank({ seconds, share, label }) {
  return (
    <span className={`${styles.tank} ${seconds <= 5 ? styles.hurry : ''}`} role="timer" aria-label={label}>
      <span className={styles.air}><i style={{ transform: `scaleY(${share})` }} /></span>
      <b>{seconds}</b>
    </span>
  );
}

function Dove({ gear }) {
  const canvas = useRef(null);
  useEffect(() => drawDove(canvas.current, gear), [gear]);
  return <canvas ref={canvas} className={styles.dove} aria-hidden="true" />;
}

function GearPicker({ language, gear, onWear, onClose }) {
  const s = gameStrings(language);
  const k = s.tehom;
  const [best] = useState(() => getStats('tehom').best);
  return (
    <Modal title={k.gear} onClose={onClose} closeLabel={s.close}>
      <p className={styles.lead}>{k.gearLead}</p>
      <ul className={styles.wardrobe}>
        {[{ id: null, days: 0 }, ...GEAR].map(({ id, days, ref }) => (
          <li key={id || 'plain'} className={days > best ? styles.locked : ''}>
            <button type="button" disabled={days > best} aria-pressed={gear === id} onClick={() => onWear(id)}>
              <Dove gear={id} />
              <b>{id ? k.gearNames[id] : k.plain}</b>
              {id && <small>{k.inARow(days)}</small>}
            </button>
            {ref && <RefLink to={ref}>{s.readIt}</RefLink>}
          </li>
        ))}
      </ul>
    </Modal>
  );
}

// The places passed on the way down. `before` is the deepest dive until today's.
function SeaLog({ language, deepest, before = deepest }) {
  const s = gameStrings(language);
  const k = s.tehom;
  return (
    <ol className={styles.log}>
      {MARKS.map(({ depth, ref }, i) => {
        const found = deepest >= depth;
        return (
          <li key={depth} className={found ? '' : styles.locked}>
            <b dir="ltr">{depth.toLocaleString('en')} m</b>
            <span>{found ? k.marks[i] : k.unknown}{found && before < depth && <em>{k.found}</em>}</span>
            {found && ref && <RefLink to={ref}>{s.readIt}</RefLink>}
          </li>
        );
      })}
    </ol>
  );
}

function AnswerList({ prompt, mine, language }) {
  const s = gameStrings(language);
  const k = s.tehom;
  return (
    <div className={styles.answers}>
      <dl>
        {Object.keys(prompt.answers).map(Number).sort((a, b) => b - a).map((points) => (
          <div key={points}>
            <dt className={styles[TIERS[points]]}>{points} · {k.tiers[TIERS[points]]}</dt>
            <dd>{prompt.answers[points].map((a, i) => (
              <span key={a}>{i > 0 && ', '}{a === mine ? <mark>{inLanguage(a, language)} ({k.yourPick})</mark> : inLanguage(a, language)}</span>
            ))}</dd>
          </div>
        ))}
      </dl>
      <RefLink to={prompt.ref}>{s.readIt}</RefLink>
    </div>
  );
}

function Game({ day, language }) {
  const s = gameStrings(language);
  const k = s.tehom;
  const { prompts } = day.puzzles.tehom;
  // `startsAt` is when the clock of the current question starts (a timestamp).
  const [game, save] = useSavedGame('tehom', day.id, { phase: 'intro', answers: [], startsAt: 0, done: false });
  const { phase, answers, startsAt } = game;
  // While asking, the current question is the next one; afterwards it's the last answered.
  const index = phase === 'ask' ? answers.length : Math.max(0, answers.length - 1);
  const prompt = prompts[index];
  const last = answers.at(-1);
  const lastPoints = last?.points || 0;
  const score = pointsOf(answers);

  const [sinking, setSinking] = useState(false);
  const [open, setOpen] = useState(null); // the pop-up: 'gear' | 'log' | 'list'
  const [kept, setKept] = useState(() => ({ gear: null, deepest: 0, ...getKept('tehom') }));
  const wear = (gear) => { keep('tehom', { gear }); setKept((old) => ({ ...old, gear })); };
  const [typed, setTyped] = useState('');
  const [refused, setRefused] = useState(0); // goes up with each answer that isn't on the list
  const depthLabel = useRef(null);
  const input = useRef(null);
  const next = useRef(null);
  const screen = useRef(null);
  useVisibleHeight(screen);

  const left = useSecondsLeft(phase === 'ask' ? startsAt + PROMPT_SECONDS * 1000 : null);
  const isReady = left !== null && left > PROMPT_SECONDS;
  const seconds = left === null ? 0 : Math.min(PROMPT_SECONDS, Math.ceil(left));

  const answer = useCallback((given) => {
    save((g) => (g.phase === 'ask' ? { ...g, phase: 'reveal', answers: [...g.answers, given] } : g));
    setTyped('');
    setRefused(0);
    setSinking(given.points > 0);
    play(given.points === 0 ? 'wrong' : 'sink');
  }, [save, setTyped]);

  // Time's up
  const expired = phase === 'ask' && left === 0;
  useEffect(() => {
    if (!expired) return undefined;
    const timer = setTimeout(() => answer({ points: 0 }), 0);
    return () => clearTimeout(timer);
  }, [expired, answer]);

  useEffect(() => { if (phase === 'ask' && !isReady && seconds <= 5 && seconds > 0) play('tick'); }, [phase, isReady, seconds]);

  const arrived = () => {
    setSinking(false);
    play(lastPoints >= 85 ? 'treasure' : 'reveal');
  };
  const revealing = phase === 'reveal' && !sinking;
  useEffect(() => { if (revealing) next.current?.focus(); }, [revealing]);

  const nextPrompt = () => {
    play('go');
    // Focus in the same tap, or iPhones won't open the keyboard.
    flushSync(() => save((g) => ({ ...g, phase: 'ask', startsAt: Date.now() + READY_MS })));
    input.current?.focus();
  };
  const finish = () => {
    const { best } = getStats('tehom');
    const after = recordResult('tehom', day.date, { won: score > 0, bucket: Math.min(7, Math.floor(score / 100)) }).best;
    const won = GEAR.find((g) => g.days > best && g.days <= after)?.id;
    const patch = { deepest: Math.max(kept.deepest, score * METRES_PER_POINT), ...(won && { gear: won }) };
    keep('tehom', patch);
    setKept((old) => ({ ...old, ...patch }));
    save((g) => ({ ...g, phase: 'final', done: true, won, before: kept.deepest }));
    play('finish');
    window.scrollTo(0, 0);
  };

  const submit = (e) => {
    e.preventDefault();
    if (phase !== 'ask' || isReady || !typed.trim() || expired) return;
    const list = flattenAnswers(prompt.answers);
    const at = matchAnswer(typed, list.map((a) => a.text));
    if (at < 0) {
      setRefused((n) => n + 1);
      play('wrong');
      input.current?.select();
      input.current?.animate([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 300 });
      return;
    }
    answer({ typed: typed.trim(), text: list[at].text, points: list[at].points });
  };

  const metres = score * METRES_PER_POINT;
  const streak = liveStreak('tehom', day.date);
  const grid = answers.map((a) => EMOJI[a.points]).join('');

  if (phase === 'final') {
    return (
      <>
        {open === 'gear' && <GearPicker language={language} gear={kept.gear} onWear={wear} onClose={() => setOpen(null)} />}
      <div className={styles.final}>
        {(score >= 500 || game.won) && <Confetti duration={3200} count={110} />}
        <ResultCard
          game="tehom"
          day={day}
          title={k.ranks[Math.min(7, Math.floor(score / 100))]}
          grid={grid}
          shareText={`${shareTitle('Tehom', day.date, `· ${metres.toLocaleString('en')} m`)}\n${grid}`}
          buckets={[0, 1, 2, 3, 4, 5, 6, 7]}
          today={Math.min(7, Math.floor(score / 100))}
        >
          <p className={styles.total}>{k.finalTitle} <b dir="ltr">{metres.toLocaleString('en')} m</b> · {score} {k.points}</p>
          <button type="button" className={styles.prize} onClick={() => setOpen('gear')}>
            <Dove gear={kept.gear} />
            <span>{game.won ? <><b>{k.newGear}</b>{k.gearNames[game.won]}</> : <><b>{k.gear}</b>{k.days(liveStreak('tehom', day.date))}</>}</span>
          </button>
          <div className={styles.review}>
            <h3>{k.log}</h3>
            <SeaLog language={language} deepest={Math.max(kept.deepest, metres)} before={game.before} />
          </div>
          <div className={styles.review}>
            <h3>{k.review}</h3>
            {prompts.map((p, i) => (
              <details key={p.q}>
                <summary>
                  <span>{inLanguage(p.q, language)}</span>
                  <small className={styles[TIERS[answers[i]?.points]] || ''}>
                    {answers[i]?.text ? `${inLanguage(answers[i].text, language)} +${answers[i].points}` : k.none}
                  </small>
                </summary>
                <AnswerList prompt={p} mine={answers[i]?.text} language={language} />
              </details>
            ))}
          </div>
        </ResultCard>
      </div>
      </>
    );
  }

  return (
    <div className={styles.screen} ref={screen}>
      <Ocean depth={metres} depthLabel={depthLabel} onArrive={arrived} marks={k.marks} you={k.you} gear={kept.gear} calm={phase === 'intro'} />
      {revealing && last.points === 100 && <Confetti duration={2200} count={70} />}

      {phase !== 'intro' && (
        <div className={styles.hud}>
          <div className={styles.box}><small>{k.depth}</small><b ref={depthLabel} dir="ltr" className={styles.depth} /></div>
          <div className={styles.progress}>
            <span className={styles.pips} aria-hidden="true">
              {Array.from({ length: PROMPTS }, (_, i) => (
                <i key={i} className={i < answers.length ? (answers[i].points ? styles[TIERS[answers[i].points]] : styles.missed) : i === answers.length && phase === 'ask' ? styles.now : ''} />
              ))}
            </span>
            <small>{k.promptOf(index + 1, PROMPTS)}</small>
          </div>
          <div className={`${styles.box} ${styles.boxEnd}`}><small>{k.score}</small><b className={styles.score}>{sinking ? score - last.points : score}</b></div>
        </div>
      )}

      <div className={styles.middle}>
        {phase === 'intro' && (
          <div className={styles.intro}>
            <p className={styles.logo} aria-hidden="true">{k.name}</p>
            <p className={styles.tagline}>{k.tagline}</p>
            <p className={styles.introLine}>{k.intro}</p>
          </div>
        )}
        {phase === 'reveal' && sinking && <p className={styles.plaque}>“{inLanguage(last.text, language)}”</p>}
      </div>

      <div className={styles.dock}>
        {phase === 'intro' && (
          <div className={styles.start}>
            <p className={styles.streak}>
              <span aria-hidden="true">{Array.from({ length: 7 }, (_, i) => <i key={i} className={i < (streak && ((streak - 1) % 7) + 1) ? styles.lit : ''} />)}</span>
              {k.days(streak)}
            </p>
            <button type="button" className={styles.big} onClick={nextPrompt}>▼ {k.begin} ▼</button>
            <div className={styles.extras}>
              <button type="button" onClick={() => setOpen('gear')}>{k.gear}</button>
              <button type="button" onClick={() => setOpen('log')}>{k.log}</button>
            </div>
          </div>
        )}
        {phase === 'ask' && (
          <form className={styles.tablet} key={index} onSubmit={submit}>
            <div className={styles.question}>
              <p className={styles.cardTop}><span>{k.promptOf(index + 1, PROMPTS)}</span><span>{isReady ? k.ready : k.hint}</span></p>
              <h2>{inLanguage(prompt.q, language)}</h2>
              <div className={styles.row}>
                <input
                  ref={input}
                  autoFocus
                  className={refused ? styles.refused : ''}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder={k.placeholder}
                  aria-label={k.placeholder}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck="false"
                  enterKeyHint="go"
                  maxLength={60}
                  dir={typed ? 'auto' : undefined}
                />
                <button type="submit" className={styles.go} disabled={isReady}>{k.dive}</button>
              </div>
              <span className={styles.notFound} role="status">{refused > 0 && k.notFound}</span>
            </div>
            <AirTank seconds={seconds} share={Math.min(1, (left ?? 0) / PROMPT_SECONDS)} label={String(seconds)} />
          </form>
        )}
        {revealing && (
          <div className={`${styles.tablet} ${styles.reveal}`}>
            <div className={styles.verdict} role="status">
              <span className={`${styles.pearl} ${last.points ? styles[TIERS[last.points]] : styles.missed}`} aria-hidden="true" />
              <div>
                <p className={styles.tier}>{last.points ? k.tiers[TIERS[last.points]] : k.noAnswer}</p>
                {last.text && <p className={styles.given}>“{inLanguage(last.text, language)}”</p>}
                <p className={styles.says}>{last.points ? k.says[TIERS[last.points]] : k.tooLate}</p>
              </div>
              <p className={styles.gain}><b dir="ltr">+{last.points}</b>{last.points > 0 && <small>{k.sink((last.points * METRES_PER_POINT).toLocaleString('en'))}</small>}</p>
            </div>
            <div className={styles.row}>
              <button type="button" className={styles.quiet} onClick={() => setOpen('list')}>{k.seeList}</button>
              <button ref={next} type="button" className={styles.go} onClick={answers.length === PROMPTS ? finish : nextPrompt}>
                {answers.length === PROMPTS ? k.surface : k.descend} ▼
              </button>
            </div>
          </div>
        )}
      </div>

      {open === 'gear' && <GearPicker language={language} gear={kept.gear} onWear={wear} onClose={() => setOpen(null)} />}
      {open === 'log' && (
        <Modal title={k.log} onClose={() => setOpen(null)} closeLabel={s.close}>
          <p className={styles.lead}>{k.logLead} {kept.deepest > 0 && <>{k.deepest}: <b dir="ltr">{kept.deepest.toLocaleString('en')} m</b></>}</p>
          <SeaLog language={language} deepest={kept.deepest} />
        </Modal>
      )}
      {open === 'list' && revealing && (
        <Modal title={inLanguage(prompt.q, language)} onClose={() => setOpen(null)} closeLabel={s.close}>
          <AnswerList prompt={prompt} mine={last.text} language={language} />
        </Modal>
      )}
    </div>
  );
}

export default function GameTehom() {
  const { language } = useLanguage();
  const k = gameStrings(language).tehom;
  return (
    <>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Miriam+Libre:wght@400;700&family=VT323&display=swap" />
      <GamePage game="tehom" sound look={styles.look} help={<Rules list={k.rules} />}>
        {(day) => <Game key={day.id} day={day} language={language} />}
      </GamePage>
    </>
  );
}
