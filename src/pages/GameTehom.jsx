import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLanguage } from '../context/LanguageContext';
import { GamePage, Modal, RefLink, ResultCard, Rules } from '../components/games/GameKit';
import { shareTitle, useSecondsLeft } from '../components/games/gameHooks';
import { gameStrings } from '../components/games/gameStrings';
import { PX_PER_METRE, drawDove, drawOcean, sizeCanvas } from '../components/games/ocean';
import Confetti from '../components/live/Confetti';
import TierIcon from '../components/games/TierIcon';
import { playDive, playLine } from '../lib/games/diveSound';
import { getKept, getStats, keep, liveStreak, recordResult, useSavedGame } from '../lib/games/progress';
import { BEARINGS, GEAR, MARKS, METRES_PER_POINT, PROMPTS, PROMPT_SECONDS, TIERS, bearingOf, flattenAnswers } from '../lib/games/rules';
import { isExact, matchAnswer, say as inLanguage } from '../lib/games/text';
import styles from './GameTehom.module.css';

const READY_MS = 3000; // to read the question before the clock starts
const EMOJI = { 0: '⬛', 10: '⬜', 15: '🟧', 30: '🟦', 60: '🟥', 85: '🟪', 100: '🟨' };
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const pointsOf = (answers) => answers.reduce((sum, a) => sum + a.points, 0);
const easeInOut = (f) => (f < 0.5 ? 2 * f * f : 1 - ((-2 * f + 2) ** 2) / 2);

// Where the dove swims on the screen, as shares of its width and height. It
// stays out of the way of the question and the result.
const SPOTS = { intro: [0.5, 0.6], ask: [0.12, 0.66], sinking: [0.5, 0.4], reveal: [0.09, 0.32], final: [0.86, 0.2] };

// The sea behind the game. It sinks to `depth` whenever that changes, writing
// the number into `depthLabel` on the way, and then calls onArrive. `from`: the
// depth it starts at, if it isn't there yet. `lines` are the tiers to pass on
// the way ({ depth, tier, label }); onLine(i) is called at each one. Everything
// that moves is written straight to the page, so React isn't involved 60 times
// a second.
function Ocean({ depth, from = depth, depthLabel, onArrive, onLine, lines = [], marks, you, gear, spot }) {
  const canvas = useRef(null);
  const ruler = useRef(null);
  const tiers = useRef(null);
  const trip = useRef({ from, to: from, at: from, start: 0, ms: 0, arrived: true });
  const calls = useRef({ onArrive, onLine });
  const here = useRef(null);
  const wearing = useRef(gear);
  const anchor = useRef(null); // how far down the screen the current depth is, 0–1
  const dove = useRef(null); // [x, y], like SPOTS
  const target = useRef(spot);
  useEffect(() => { wearing.current = gear; target.current = spot; }, [gear, spot]);
  useEffect(() => { calls.current = { onArrive, onLine }; }, [onArrive, onLine]);

  useEffect(() => {
    const { at } = trip.current;
    const far = depth - at;
    // Slow enough to wonder how deep it goes. Coming back up is quicker.
    const ms = !far || reducedMotion() ? 0 : far > 0 ? 2600 + far * 1.9 : Math.min(4000, 1500 - far * 0.6);
    trip.current = { from: at, to: depth, at, start: performance.now(), ms, arrived: !far };
  }, [depth]);

  useEffect(() => {
    let frame;
    const draw = (time) => {
      frame = requestAnimationFrame(draw);
      const el = canvas.current;
      if (!el || !el.clientWidth) return;
      const still = reducedMotion();
      const move = trip.current;
      const f = move.ms ? Math.min(1, (time - move.start) / move.ms) : 1;
      move.at = move.from + (move.to - move.from) * easeInOut(Math.max(0, f));
      if (depthLabel?.current) depthLabel.current.textContent = `${Math.round(move.at).toLocaleString('en')} m`;
      sizeCanvas(el);
      const height = el.clientHeight;
      const wanted = target.current === 'intro' ? 0.6 : 0.4;
      anchor.current = anchor.current === null || still ? wanted : anchor.current + (wanted - anchor.current) * 0.06;
      const diverY = height * anchor.current;
      const [toX, toY] = SPOTS[target.current];
      const [x, y] = dove.current === null || still ? [toX, toY] : dove.current.map((v, i) => v + ([toX, toY][i] - v) * 0.07);
      dove.current = [x, y];
      here.current.style.transform = `translateY(${diverY - 12}px)`;
      const surface = drawOcean(el, {
        depth: move.at, diverY, t: still ? 0 : time / 1000, gear: wearing.current,
        sinking: f < 1 && move.to > move.from ? Math.sin(f * Math.PI) : 0,
        dove: { x, y: y * height, left: toX - x < -0.02 },
      });
      for (const node of ruler.current.children) {
        const top = surface + Number(node.dataset.depth) * PX_PER_METRE;
        node.style.transform = `translateY(${top}px)`;
        node.style.visibility = top > -30 && top < height + 30 ? 'visible' : 'hidden';
      }
      [...tiers.current.children].forEach((node, i) => {
        const at = Number(node.dataset.depth);
        node.style.transform = `translateY(${surface + at * PX_PER_METRE}px)`;
        if (move.at >= at - 0.5 && !node.dataset.passed) {
          node.dataset.passed = 'yes';
          if (move.ms) calls.current.onLine?.(i);
        }
      });
      if (f === 1 && !move.arrived) { move.arrived = true; calls.current.onArrive?.(); }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [depthLabel]);

  return (
    <div className={styles.sea} data-spot={spot} aria-hidden="true">
      <canvas ref={canvas} />
      <div ref={ruler}>
        {Array.from({ length: 71 }, (_, i) => <span key={i} data-depth={i * 100} className={styles.tick}>{i * 100} m</span>)}
        {marks.map((m, i) => <span key={m} data-depth={MARKS[i].depth + 40} className={`${styles.mark} ${i % 2 ? styles.markEnd : ''}`}><b>{MARKS[i].depth.toLocaleString('en')} m</b>{m}</span>)}
      </div>
      <div ref={tiers}>
        {lines.map((line) => <span key={line.depth} data-depth={line.depth} className={`${styles.line} ${styles[line.tier]}`}><b><TierIcon tier={line.tier} size={18} />{line.label}</b></span>)}
      </div>
      <span ref={here} className={styles.you}>{you}</span>
    </div>
  );
}

// A number that counts up when it changes.
function Count({ value }) {
  const node = useRef(null);
  const shown = useRef(value);
  useEffect(() => {
    const from = shown.current;
    const start = performance.now();
    let frame;
    const step = (now) => {
      const f = reducedMotion() ? 1 : Math.min(1, Math.max(0, now - start) / 600);
      shown.current = Math.round(from + (value - from) * f);
      node.current.textContent = shown.current;
      if (f < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span ref={node} />;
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

// The clock: a sonar.
function Sonar({ seconds }) {
  return <span className={styles.sonar} role="timer" data-quick-clock aria-label={String(seconds)}><b>{seconds}</b></span>;
}

// How deep each answer went, one drop per question.
function DiveChart({ answers, language }) {
  const k = gameStrings(language).tehom;
  return (
    <div className={styles.chart}>
      <h3>{k.diveLog} <small>{k.deeper}</small></h3>
      <ol dir="ltr" aria-hidden="true">
        {Array.from({ length: PROMPTS }, (_, i) => {
          const points = answers[i]?.points || 0;
          return (
            <li key={i} className={styles[TIERS[points]] || styles.missed}>
              <span style={{ height: `${points}%` }}>{points ? <TierIcon tier={TIERS[points]} size={26} /> : <i />}</span>
              <small>{i + 1}</small>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// What the whole score is worth, with this dive's row lit up.
function Bearing({ score, language }) {
  const k = gameStrings(language).tehom;
  const mine = bearingOf(score);
  return (
    <div className={styles.bearing}>
      <h3>{k.bearing}</h3>
      <ul>
        {BEARINGS.map(({ from, tier }, i) => (
          <li key={tier} className={tier === mine ? styles.mine : ''}>
            <span className={styles[tier]}><TierIcon tier={tier} size={20} /></span>
            <b dir="ltr" className={styles[tier]}>{BEARINGS[i + 1] ? `${from}–${BEARINGS[i + 1].from - 1}` : `${from}+`}</b>
            <span><strong>{k.tiers[tier]}.</strong> {k.bearings[tier]}</span>
          </li>
        ))}
      </ul>
    </div>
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
  const tier = TIERS[last?.points]; // undefined if nothing landed
  const score = pointsOf(answers);

  const [sinking, setSinking] = useState(false);
  const [open, setOpen] = useState(null); // the pop-up: 'gear' | 'log' | 'list'
  const [kept, setKept] = useState(() => ({ gear: null, deepest: 0, ...getKept('tehom') }));
  const wear = (gear) => { keep('tehom', { gear }); setKept((old) => ({ ...old, gear })); };
  const [typed, setTyped] = useState('');
  const [refused, setRefused] = useState(null); // the last answer that isn't on the list
  const [meant, setMeant] = useState(null); // a near miss, waiting to be confirmed: { typed, answer }
  const [surfacing, setSurfacing] = useState(false); // on the way up, after the last answer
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
    setRefused(null);
    setMeant(null);
    setSinking(given.points > 0);
    playDive(given.points === 0 ? 'missed' : 'plop');
  }, [save, setTyped]);

  // Time's up. A near miss that wasn't confirmed yet still counts.
  const expired = phase === 'ask' && left === 0;
  useEffect(() => {
    if (!expired) return undefined;
    const timer = setTimeout(() => answer(meant?.answer || { points: 0 }), 0);
    return () => clearTimeout(timer);
  }, [expired, answer, meant]);

  useEffect(() => { if (phase === 'ask' && !isReady && [5, 3, 1].includes(seconds)) playDive('heartbeat'); }, [phase, isReady, seconds]);

  const arrived = () => {
    setSinking(false);
    playDive(tier);
  };
  const revealing = phase === 'reveal' && !sinking;
  useEffect(() => { if (revealing) next.current?.focus(); }, [revealing]);

  const nextPrompt = () => {
    playDive('descend');
    // Focus in the same tap, or iPhones won't open the keyboard.
    flushSync(() => save((g) => ({ ...g, phase: 'ask', startsAt: Date.now() + READY_MS })));
    input.current?.focus();
  };
  const finish = () => {
    playDive('surface');
    setSurfacing(true);
    window.scrollTo(0, 0);
    if (day.isReplay) { // only a test: the real result, streak and gear stay as they are
      save((g) => ({ ...g, phase: 'final', done: true, before: kept.deepest }));
      return;
    }
    const { best } = getStats('tehom');
    const after = recordResult('tehom', day.date, { won: score > 0, bucket: Math.min(7, Math.floor(score / 100)) }).best;
    const won = GEAR.find((g) => g.days > best && g.days <= after)?.id;
    const patch = { deepest: Math.max(kept.deepest, score * METRES_PER_POINT), ...(won && { gear: won }) };
    keep('tehom', patch);
    setKept((old) => ({ ...old, ...patch }));
    save((g) => ({ ...g, phase: 'final', done: true, won, before: kept.deepest }));
  };

  const submit = (e) => {
    e.preventDefault();
    if (phase !== 'ask' || isReady || !typed.trim() || expired) return;
    const list = flattenAnswers(prompt.answers);
    const at = matchAnswer(typed, list.map((a) => a.text));
    if (at < 0) {
      setRefused(typed.trim());
      setMeant(null);
      playDive('refused');
      input.current?.select();
      input.current?.animate([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 300 });
      return;
    }
    const given = { typed: meant?.typed || typed.trim(), text: list[at].text, points: list[at].points };
    if (!isExact(typed, given.text)) { // a typo: show what we understood first
      setMeant({ typed: typed.trim(), answer: given });
      setRefused(null);
      setTyped(inLanguage(given.text, language));
      playDive('meant');
      return;
    }
    answer(given);
  };

  const metres = score * METRES_PER_POINT;
  const streak = liveStreak('tehom', day.date);
  const grid = answers.map((a) => EMOJI[a.points]).join('');

  if (phase === 'final') {
    const mine = bearingOf(score);
    return (
      <div className={styles.final}>
        <div className={styles.behind}><Ocean depth={0} from={surfacing ? metres : 0} marks={k.marks} you={k.you} gear={kept.gear} spot="final" /></div>
        {(mine === 'tehom' || game.won) && <Confetti duration={3200} count={110} />}
        <div className={styles.report}>
          <ResultCard
            game="tehom"
            day={day}
            title={<span className={styles[mine]}>{k.tiers[mine]}</span>}
            grid={grid}
            shareText={`${shareTitle('Tehom', day.date, `· ${score}/700 · ${metres.toLocaleString('en')} m`)}\n${grid}`}
            buckets={[0, 1, 2, 3, 4, 5, 6, 7]}
            today={Math.min(7, Math.floor(score / 100))}
          >
            <p className={styles.total} dir="ltr"><b>{score}</b> <span>/700</span> <em>−{metres.toLocaleString('en')} m</em></p>
            <DiveChart answers={answers} language={language} />
            <Bearing score={score} language={language} />
            <button type="button" className={styles.prize} onClick={() => setOpen('gear')}>
              <Dove gear={kept.gear} />
              <span>{game.won ? <><b>{k.newGear}</b>{k.gearNames[game.won]}</> : <><b>{k.gear}</b>{k.days(streak)}</>}</span>
            </button>
            <div className={styles.review}>
              <h3>{k.review}</h3>
              {prompts.map((p, i) => (
                <details key={p.q}>
                  <summary>
                    <span>{inLanguage(p.q, language)}</span>
                    <small className={styles[TIERS[answers[i]?.points]] || styles.missed}>
                      {answers[i]?.text ? <>{inLanguage(answers[i].text, language)} <bdi dir="ltr">+{answers[i].points}</bdi></> : k.none}
                    </small>
                  </summary>
                  <AnswerList prompt={p} mine={answers[i]?.text} language={language} />
                </details>
              ))}
            </div>
            <div className={styles.review}>
              <h3>{k.log}</h3>
              <SeaLog language={language} deepest={Math.max(kept.deepest, metres)} before={game.before} />
            </div>
          </ResultCard>
        </div>
        {open === 'gear' && <GearPicker language={language} gear={kept.gear} onWear={wear} onClose={() => setOpen(null)} />}
      </div>
    );
  }

  const spot = phase === 'intro' ? 'intro' : phase === 'ask' ? 'ask' : sinking ? 'sinking' : 'reveal';
  const lines = sinking
    ? Object.entries(TIERS).map(([points, name]) => ({ depth: metres + (points - last.points) * METRES_PER_POINT, tier: name, label: `${k.tiers[name]} · ${points}` }))
    : [];
  return (
    <div className={styles.screen} ref={screen}>
      <Ocean depth={metres} depthLabel={depthLabel} onArrive={arrived} onLine={playLine} lines={lines} marks={k.marks} you={k.you} gear={kept.gear} spot={spot} />
      {revealing && last.points === 100 && <Confetti duration={2200} count={70} />}

      {phase !== 'intro' && (
        <div className={styles.hud}>
          <div className={styles.box}><small>{k.depth}</small><b ref={depthLabel} dir="ltr" className={styles.depth} /></div>
          <div className={styles.progress}>
            <span className={styles.pips} aria-hidden="true">
              {Array.from({ length: PROMPTS }, (_, i) => <i key={i} className={i < answers.length && !(sinking && i === index) ? styles.past : i === index ? styles.now : ''} />)}
            </span>
            <small>{revealing && answers.length === PROMPTS ? k.complete : k.promptOf(index + 1, PROMPTS)}</small>
          </div>
          <div className={`${styles.box} ${styles.boxEnd}`}><small>{k.score}</small><b className={styles.score}><Count value={sinking ? score - last.points : score} /></b></div>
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
        {phase === 'ask' && (
          <div className={styles.card} key={index}>
            <p className={styles.cardTop}>{k.promptOf(index + 1, PROMPTS)}</p>
            <h2>{inLanguage(prompt.q, language)}</h2>
            <p className={styles.cardHint}>▼ {k.hint} ▼</p>
          </div>
        )}
        {sinking && <p className={`${styles.plaque} ${styles[tier]} ${tier === 'tehom' ? styles.gold : ''}`}>“{inLanguage(last.text, language)}” <span aria-hidden="true">▼</span></p>}
        {revealing && (
          <div className={`${styles.card} ${styles.reveal} ${styles[tier] || styles.missed}`} role="status">
            {tier && <span className={styles.creature}><TierIcon tier={tier} size={58} /></span>}
            <p className={styles.tier}>{tier ? k.tiers[tier] : k.noAnswer}</p>
            {last.text && <p className={styles.given}>“{inLanguage(last.text, language)}”</p>}
            <p className={styles.gain}><b className={styles[tier] || styles.missed}><bdi dir="ltr">+{last.points}</bdi> {k.points}</b>{last.points > 0 && <> · {k.sink((last.points * METRES_PER_POINT).toLocaleString('en'))}</>}</p>
            <p className={styles.says}>{tier ? k.says[tier] : k.tooLate}</p>
            <button type="button" className={styles.quiet} onClick={() => setOpen('list')}>{k.seeList}</button>
          </div>
        )}
      </div>

      <div className={styles.dock}>
        {phase === 'intro' && (
          <div className={styles.start}>
            <p className={styles.streak}>
              <span aria-hidden="true">{Array.from({ length: 7 }, (_, i) => <i key={i} className={i < (streak && ((streak - 1) % 7) + 1) ? styles.lit : ''} />)}</span>
              {k.days(streak)}
            </p>
            <button type="button" className={`${styles.big} ${styles.wide}`} onClick={nextPrompt}>▼ {k.begin} ▼</button>
            <div className={styles.extras}>
              <button type="button" onClick={() => setOpen('gear')}>{k.gear}</button>
              <button type="button" onClick={() => setOpen('log')}>{k.log}</button>
            </div>
          </div>
        )}
        {phase === 'ask' && (
          <>
            {isReady && <p className={styles.starts} role="status">{k.starts} <b>{Math.ceil(left - PROMPT_SECONDS)}</b></p>}
            {/* There from the start, though unseen, so the phone's keyboard opens and stays open */}
            <form className={`${styles.console} ${isReady ? styles.waiting : ''} ${!isReady && seconds <= 5 ? styles.hurry : ''}`} key={index} onSubmit={submit}>
              <p className={styles.echo} role="status">
                {meant && <span className={styles.meant}>“{meant.typed}” → <b>“{inLanguage(meant.answer.text, language)}”</b><small>{k.meant}</small></span>}
                {refused !== null && <span className={styles.refused}>{k.notFound(refused)}</span>}
              </p>
              <Sonar seconds={seconds} />
              <div className={styles.field}>
                <input
                  ref={input}
                  autoFocus
                  value={typed}
                  onChange={(e) => { setTyped(e.target.value); setMeant(null); }}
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
                <i className={styles.time}><i style={{ transform: `scaleX(${Math.min(1, (left ?? 0) / PROMPT_SECONDS)})` }} /></i>
              </div>
              <button type="submit" className={styles.go} disabled={isReady || !typed.trim()}>{k.dive}</button>
            </form>
          </>
        )}
        {revealing && (
          <button ref={next} type="button" className={styles.big} onClick={answers.length === PROMPTS ? finish : nextPrompt}>
            {answers.length === PROMPTS ? <>{k.surface} ▲</> : <>{k.descend} ▼</>}
          </button>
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
      <GamePage game="tehom" sound="on" look={styles.look} help={<Rules list={k.rules} />}>
        {(day) => <Game key={day.id} day={day} language={language} />}
      </GamePage>
    </>
  );
}
