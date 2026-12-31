// Pieces every game uses: the page around it, pop-ups, messages, the result
// card with statistics and sharing, and clocks.

import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { usePageTitle } from '../../lib/pageTitle';
import { useCountdown, useToday } from '../../lib/games/puzzles';
import { getStats, replayId, savedGame } from '../../lib/games/progress';
import { canReplay, opensAt } from '../../lib/games/release';
import { parseRef } from '../../lib/games/text';
import { readerPath } from '../../lib/readerUrl';
import { onSoundChange, setSoundOn, soundOn } from '../../lib/liveSound';
import ContentStatus from '../ContentStatus';
import HomeLogo from '../HomeLogo';
import LanguageSwitcher from '../LanguageSwitcher';
import { useCanPlay, useProgressSync } from './gameHooks';
import { GAMES, gameStrings, slotOf } from './gameStrings';
import styles from './GameKit.module.css';

const SITE = 'https://thetanajhub.com';

// ---- Pop-up ----

export function Modal({ title, onClose, children, closeLabel }) {
  const ref = useRef(null);
  const { language } = useLanguage();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.modal}
      dir={language === 'hebrew' ? 'rtl' : 'ltr'}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      <div className={styles.modalBody}>
        <div className={styles.modalHead}>
          <h2>{title}</h2>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label={closeLabel}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

const ICONS = {
  close: <path d="M6 6l12 12M18 6L6 18" />,
  help: <><circle cx="12" cy="12" r="9.2" /><path d="M9.3 9.3a2.8 2.8 0 1 1 4 2.6c-.9.5-1.3 1-1.3 2" /><path d="M12 17.2v.01" /></>,
  sound: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /></>,
  mute: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></>,
  back: <path d="M14.5 5.5L8 12l6.5 6.5" />,
  share: <><path d="M12 15V4M8 7.5L12 3.5l4 4" /><path d="M5 12v7.5h14V12" /></>,
  erase: <><path d="M8.5 5.5H21v13H8.5L3 12z" /><path d="M12 9.5l5 5M17 9.5l-5 5" /></>,
};
export function Icon({ name, size = 22 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

// ---- Sound ----

export function SoundButton({ byDefault = false }) {
  const { language } = useLanguage();
  const s = gameStrings(language);
  const [on, setOn] = useState(() => soundOn(byDefault));
  useEffect(() => onSoundChange(setOn), []);
  return (
    <button type="button" className={styles.iconBtn} onClick={() => setSoundOn(!on)} aria-label={on ? s.soundOff : s.soundOn} title={on ? s.soundOff : s.soundOn}>
      <Icon name={on ? 'sound' : 'mute'} />
    </button>
  );
}

// ---- The page around a game ----

const HELP_KEY = 'tanaj-games-help';
const helpSeen = (game) => { try { return (localStorage.getItem(HELP_KEY) || '').split(',').includes(game); } catch { return true; } };
const markHelpSeen = (game) => {
  try {
    const seen = (localStorage.getItem(HELP_KEY) || '').split(',').filter(Boolean);
    if (!seen.includes(game)) localStorage.setItem(HELP_KEY, [...seen, game].join(','));
  } catch { /* private window */ }
};

// "Opens in 07:41:09"
export function OpensIn({ game }) {
  const { language } = useLanguage();
  const left = useCountdown(opensAt(game));
  return <>{gameStrings(language).opensIn} <span className={styles.clock} dir="ltr">{left || '00:00:00'}</span></>;
}

// Shown in place of a game that hasn't opened yet (see release.js).
function NotOpen({ game }) {
  const { language } = useLanguage();
  const s = gameStrings(language);
  usePageTitle(`${s[game].name} · ${s.hubTitle}`);
  return (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <header className={styles.bar}>
        <div className={styles.barSide}><HomeLogo /></div>
        <h1 className={styles.barTitle}>{s[game].name}</h1>
        <div className={`${styles.barSide} ${styles.barEnd}`}><LanguageSwitcher /></div>
      </header>
      <div className={styles.notOpen}>
        <h2>{s.soon}</h2>
        <p><OpensIn game={game} /></p>
        <Link to="/games" className={styles.primary}>{s.allGames}</Link>
      </div>
    </div>
  );
}

export function GamePage(props) {
  // On the dev server every game can be tried early by its address.
  const canPlay = useCanPlay();
  const open = import.meta.env.DEV || canPlay(props.game);
  return open ? <OpenGame {...props} /> : <NotOpen game={props.game} />;
}

// children(day) draws the game once today's puzzle is here. `firstHelp` opens
// the rules by themselves the first time. `sound` shows the speaker button, and
// 'on' means the game has sound from the start. `look` is a class that restyles the page.
function OpenGame({ game, help, firstHelp = false, sound = false, look = '', children }) {
  const { language } = useLanguage();
  const s = gameStrings(language);
  const { day, error, retry } = useToday();
  const { ready, version } = useProgressSync();
  const { isAdmin } = useAuth();
  const [round, setRound] = useState(0); // goes up when an admin plays the same day again
  const [helpOpen, setHelpOpen] = useState(() => firstHelp && !helpSeen(game));
  usePageTitle(`${s[game].name} · ${s.hubTitle}`);
  const closeHelp = () => { markHelpSeen(game); setHelpOpen(false); };

  const again = (isAdmin || import.meta.env.DEV) && canReplay() ? () => { setRound((n) => n + 1); window.scrollTo(0, 0); } : null;
  const today = day && { ...day, id: round ? replayId(day.id, round) : day.id, isReplay: round > 0, again };

  return (
    <div className={`${styles.page} ${look}`} dir={language === 'hebrew' ? 'rtl' : 'ltr'} data-game={game}>
      <header className={styles.bar}>
        <div className={styles.barSide}>
          <span className={styles.barLogo}><HomeLogo /></span>
          <Link to="/games" className={styles.backLink} aria-label={s.allGames} title={s.allGames}>
            <Icon name="back" size={20} /><span>{s.allGames}</span>
          </Link>
        </div>
        <h1 className={styles.barTitle}>{s[game].name}</h1>
        <div className={`${styles.barSide} ${styles.barEnd}`}>
          <LanguageSwitcher />
          {sound && <SoundButton byDefault={sound === 'on'} />}
          <button type="button" className={styles.iconBtn} onClick={() => setHelpOpen(true)} aria-label={s.howTo} title={s.howTo}><Icon name="help" /></button>
        </div>
      </header>
      {day && ready ? <Fragment key={`${version}-${round}`}>{children(today)}</Fragment> : <ContentStatus error={error} onRetry={retry} />}
      {helpOpen && (
        <Modal title={s.howTo} onClose={closeHelp} closeLabel={s.close}>
          {help}
          <button type="button" className={styles.primary} onClick={closeHelp}>{s.gotIt}</button>
        </Modal>
      )}
    </div>
  );
}

export function Rules({ list }) {
  return <ul className={styles.rules}>{list.map((r) => <li key={r}>{r}</li>)}</ul>;
}

// ---- Sharing ----

function ShareButton({ text, game }) {
  const { language } = useLanguage();
  const s = gameStrings(language);
  const [said, setSaid] = useState(null);
  const full = `${text}\n${SITE}/games/${game}`;
  const share = async () => {
    // Phones get the share sheet; computers copy, like the original games.
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ text: full }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(full); setSaid(s.copied); } catch { setSaid(s.copyFailed); }
    setTimeout(() => setSaid(null), 2500);
  };
  return (
    <>
      <button type="button" className={styles.primary} onClick={share}><Icon name="share" size={18} />{s.share}</button>
      <span className={styles.said} role="status">{said}</span>
    </>
  );
}

export function RefLink({ to, children, className }) {
  const { language } = useLanguage();
  const r = parseRef(to);
  if (!r) return null;
  return <Link to={readerPath({ ...r, lang: language })} target="_blank" className={className}>{children}</Link>;
}

// ---- The end of a game ----

function Countdown() {
  const { language } = useLanguage();
  const s = gameStrings(language);
  const left = useCountdown();
  if (!left) return <p className={styles.countdown}><a href="/games">{s.newReady} · {s.playNew}</a></p>;
  return <p className={styles.countdown}>{s.nextIn} <span className={styles.clock} dir="ltr">{left}</span></p>;
}

// `buckets` are the rows of the bar chart, `today` the one to highlight.
export function ResultCard({ game, day, title, grid, shareText, buckets, today, children }) {
  const { language } = useLanguage();
  const s = gameStrings(language);
  const canPlay = useCanPlay();
  const [stats] = useState(() => getStats(game));
  const top = Math.max(1, ...buckets.map((b) => stats.spread[b] || 0));
  const others = GAMES.filter((g) => g !== game && canPlay(g) && !savedGame(slotOf(g, language), day.id.split('#')[0])?.done);
  const numbers = [
    [stats.played, s.played],
    [stats.played ? Math.round((stats.wins / stats.played) * 100) : 0, s.winRate],
    [stats.streak, s.streak],
    [stats.best, s.best],
  ];
  return (
    <section className={styles.result}>
      <h2 className={styles.resultTitle}>{title}</h2>
      {children}
      {grid && <pre className={styles.grid} dir="ltr" aria-hidden="true">{grid}</pre>}
      <div className={styles.shareRow}><ShareButton text={shareText} game={game} /></div>
      {day.again && <button type="button" className={styles.again} onClick={day.again}>↻ {s.again}</button>}
      <h3 className={styles.resultSub}>{s.stats}</h3>
      <dl className={styles.stats}>
        {numbers.map(([n, label]) => <div key={label}><dd>{n}</dd><dt>{label}</dt></div>)}
      </dl>
      <h3 className={styles.resultSub}>{s[game].chart}</h3>
      <ul className={styles.bars}>
        {buckets.map((b) => (
          <li key={b}>
            <span className={styles.barName}>{b}</span>
            <span className={`${styles.barFill} ${String(b) === String(today) ? styles.barToday : ''}`} style={{ width: `${8 + 92 * ((stats.spread[b] || 0) / top)}%` }}>{stats.spread[b] || 0}</span>
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <>
          <h3 className={styles.resultSub}>{s.alsoToday}</h3>
          <div className={styles.others}>
            {others.map((g) => <Link key={g} to={`/games/${g}`}>{s[g].name}</Link>)}
          </div>
        </>
      )}
      <Countdown />
    </section>
  );
}
