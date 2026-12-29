import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { GamePage, ResultCard, Rules } from '../components/games/GameKit';
import { shareTitle, useToast } from '../components/games/gameHooks';
import { gameStrings } from '../components/games/gameStrings';
import Confetti from '../components/live/Confetti';
import { recordResult, useSavedGame } from '../lib/games/progress';
import { MAX_MISTAKES } from '../lib/games/rules';
import { say as inLanguage } from '../lib/games/text';
import styles from './GameDegalim.module.css';

const EMOJI = ['🟨', '🟩', '🟦', '🟪'];
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

// Everyone starts from the same mixed board: the date decides the order.
function mixed(list, seed) {
  let n = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const random = () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
  return shuffled(list, random);
}
function shuffled(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// A tile is a number: group * 4 + place in the group.
const groupOf = (tile) => Math.floor(tile / 4);
const ALL = Array.from({ length: 16 }, (_, i) => i);
const keyOf = (tiles) => [...tiles].sort((a, b) => a - b).join();

// Smaller letters for long names, measured by their longest word.
function sizeClass(text) {
  const longest = Math.max(...text.split(/[\s-]/).map((x) => x.length));
  if (longest > 10 || text.length > 20) return styles.tiny;
  if (longest > 7 || text.length > 13) return styles.small;
  return '';
}

// Brings four tiles to the first row by swapping them with the ones there, so
// the rest of the board stays put.
function toFront(tiles, from) {
  const order = [...from];
  for (let i = 0; i < 4; i += 1) {
    if (tiles.includes(order[i])) continue;
    const j = order.findIndex((t, at) => at > 3 && tiles.includes(t));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// Tiles glide to their new place when `order` changes.
function useGlide(order) {
  const nodes = useRef(new Map());
  const before = useRef(new Map());
  useLayoutEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const now = new Map();
    nodes.current.forEach((node, tile) => {
      const box = node.getBoundingClientRect();
      const at = { x: box.left + window.scrollX, y: box.top + window.scrollY };
      now.set(tile, at);
      const was = before.current.get(tile);
      if (!was || still || (was.x === at.x && was.y === at.y)) return;
      node.animate([{ transform: `translate(${was.x - at.x}px, ${was.y - at.y}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.3,.7,.3,1)' });
    });
    before.current = now;
  }, [order]);
  return (tile) => (node) => { if (node) nodes.current.set(tile, node); else nodes.current.delete(tile); };
}

function Game({ day, language }) {
  const s = gameStrings(language);
  const c = s.degalim;
  const { groups } = day.puzzles.degalim;
  const [game, save] = useSavedGame('degalim', day.id, { order: mixed(ALL, day.date), guesses: [], done: false });
  const { order, guesses, done } = game;
  const update = (changes) => save((old) => ({ ...old, ...changes }));

  const [picked, setPicked] = useState([]);
  const [motion, setMotion] = useState(null); // 'hop' | 'shake' while a guess is checked
  const [fresh, setFresh] = useState(null); // the group that has just appeared
  const [busy, setBusy] = useState(false);
  const [held, setHeld] = useState(null); // the groups on show while a guess is being animated
  const [celebrate, setCelebrate] = useState(false);
  const [toast, say] = useToast();
  const register = useGlide(order);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  // What's solved is worked out from the guesses, so a reload can't lose it.
  const isRight = (g) => new Set(g.map(groupOf)).size === 1;
  const solved = guesses.filter(isRight).map((g) => groupOf(g[0]));
  const mistakes = guesses.length - solved.length;
  const won = done && mistakes < MAX_MISTAKES;
  const shown = held ?? (done ? [...solved, ...[0, 1, 2, 3].filter((g) => !solved.includes(g))] : solved);
  const left = order.filter((t) => !shown.includes(groupOf(t)));

  const toggle = (tile) => {
    if (busy || done) return;
    setPicked((p) => (p.includes(tile) ? p.filter((x) => x !== tile) : p.length < 4 ? [...p, tile] : p));
  };

  const submit = async () => {
    if (picked.length !== 4 || busy || done) return;
    if (guesses.some((g) => keyOf(g) === keyOf(picked))) { say(c.already); return; }
    setBusy(true);
    setHeld(solved);
    const counts = picked.map((t) => picked.filter((x) => groupOf(x) === groupOf(t)).length);
    const most = Math.max(...counts);
    const right = most === 4;
    const nowMistakes = mistakes + (right ? 0 : 1);
    const nowSolved = right ? [...solved, groupOf(picked[0])] : solved;
    const over = nowSolved.length === 4 || nowMistakes === MAX_MISTAKES;
    // Saved before the animation, so closing the page can't undo a mistake.
    update({ guesses: [...guesses, picked], done: over });
    if (over) recordResult('degalim', day.date, { won: nowSolved.length === 4, bucket: nowMistakes });

    setMotion('hop');
    await wait(650);
    if (!alive.current) return;
    if (right) {
      setMotion(null);
      const front = toFront(picked, left);
      update({ order: front });
      await wait(430);
      if (!alive.current) return;
      setPicked([]);
      setFresh(groupOf(picked[0]));
      setHeld(nowSolved);
      if (nowSolved.length === 4) {
        await wait(500);
        if (!alive.current) return;
        say(c.wins[nowMistakes], 2200);
        setCelebrate(true);
      }
    } else {
      setMotion('shake');
      if (!over && most === 3) say(c.oneAway, 2200);
      if (over) say(c.lost, 2200);
      await wait(480);
      if (!alive.current) return;
      setMotion(null);
      if (over) {
        // Show the groups that were missing, one at a time.
        setPicked([]);
        let rest = left;
        let open = nowSolved;
        for (const g of [0, 1, 2, 3].filter((x) => !nowSolved.includes(x))) {
          const tiles = rest.filter((t) => groupOf(t) === g);
          update({ order: toFront(tiles, rest) });
          await wait(520);
          if (!alive.current) return;
          rest = rest.filter((t) => groupOf(t) !== g);
          open = [...open, g];
          setFresh(g);
          setHeld(open);
          await wait(520);
          if (!alive.current) return;
        }
      }
    }
    setHeld(null);
    setBusy(false);
  };

  const grid = guesses.map((g) => g.map((t) => EMOJI[groupOf(t)]).join('')).join('\n');

  return (
    <div className={styles.game}>
      {toast}
      {celebrate && <Confetti duration={3200} count={110} />}
      {!done && <p className={styles.prompt}>{c.prompt}</p>}
      <div className={styles.board}>
        {shown.map((g) => (
          <div key={`g${g}`} className={`${styles.group} ${styles[`level${g}`]} ${fresh === g ? styles.fresh : ''}`}>
            <h2>{inLanguage(groups[g].title, language)}</h2>
            <p>{groups[g].items.map((i) => inLanguage(i, language)).join(', ')}</p>
          </div>
        ))}
        {left.length > 0 && (
          <div className={styles.tiles}>
            {left.map((tile) => {
              const text = inLanguage(groups[groupOf(tile)].items[tile % 4], language);
              const on = picked.includes(tile);
              return (
                <button
                  key={tile}
                  ref={register(tile)}
                  type="button"
                  aria-pressed={on}
                  className={`${styles.tile} ${sizeClass(text)} ${on ? styles.on : ''} ${on && motion ? styles[motion] : ''}`}
                  style={{ '--i': picked.indexOf(tile) }}
                  onClick={() => toggle(tile)}
                >
                  {text}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {done && !busy ? (
        <ResultCard
          game="degalim"
          day={day}
          title={won ? c.wins[mistakes] : c.lost}
          grid={grid}
          shareText={`${shareTitle('Degalim', day.date, '')}\n${grid}`}
          buckets={[0, 1, 2, 3, 4]}
          today={mistakes}
        >
          <ul className={styles.why}>
            {[0, 1, 2, 3].map((g) => (
              <li key={g}><span className={styles[`level${g}`]} aria-hidden="true" /><div><b>{inLanguage(groups[g].title, language)}</b><br />{inLanguage(groups[g].why, language)}</div></li>
            ))}
          </ul>
        </ResultCard>
      ) : (
        <>
          <p className={styles.mistakes}>
            {c.mistakes}
            <span className={styles.dots} role="img" aria-label={String(MAX_MISTAKES - mistakes)}>
              {Array.from({ length: MAX_MISTAKES }, (_, i) => <i key={i} className={i < MAX_MISTAKES - mistakes ? '' : styles.gone} />)}
            </span>
          </p>
          <div className={styles.actions}>
            <button type="button" onClick={() => update({ order: shuffled(left).concat(order.filter((t) => !left.includes(t))) })} disabled={busy}>{c.shuffle}</button>
            <button type="button" onClick={() => setPicked([])} disabled={busy || !picked.length}>{c.deselect}</button>
            <button type="button" className={styles.submit} onClick={submit} disabled={busy || picked.length !== 4}>{c.submit}</button>
          </div>
        </>
      )}
    </div>
  );
}

function Help({ language }) {
  const c = gameStrings(language).degalim;
  return (
    <>
      <Rules list={c.rules} />
      <p className={styles.orderNote}>{c.order}</p>
      <ul className={styles.levels}>
        {c.levels.map((l, i) => <li key={l}><span className={styles[`level${i}`]} aria-hidden="true" />{l}</li>)}
      </ul>
    </>
  );
}

export default function GameDegalim() {
  const { language } = useLanguage();
  return (
    <GamePage game="degalim" firstHelp help={<Help language={language} />}>
      {(day) => <Game key={day.id} day={day} language={language} />}
    </GamePage>
  );
}
