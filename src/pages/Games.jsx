import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import HomeLogo from '../components/HomeLogo';
import LanguageSwitcher from '../components/LanguageSwitcher';
import ThemeSwitcher from '../components/ThemeSwitcher';
import { useCanPlay, useProgressSync } from '../components/games/gameHooks';
import { GAMES, gameStrings, slotOf } from '../components/games/gameStrings';
import { gameNumber } from '../lib/games/day';
import { useCountdown, useToday } from '../lib/games/puzzles';
import { getStats, savedGame } from '../lib/games/progress';
import { opensAt } from '../lib/games/release';
import styles from './Games.module.css';

// A small picture of each game.
const ART = {
  shem: (
    <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="160" height="90" fill="#eef3e6" />
      {['#4f8f49', '#6f7376', '#a5801b', '#6f7376', '#4f8f49'].map((c, i) => <rect key={i} x={17 + i * 26} y="19" width="23" height="23" rx="2" fill={c} />)}
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={17 + i * 26} y="47" width="23" height="23" rx="2" fill="#4f8f49" />)}
    </svg>
  ),
  degalim: (
    <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="160" height="90" fill="#efe9f6" />
      <rect x="22" y="12" width="116" height="14" rx="4" fill="#f3d768" />
      <rect x="22" y="30" width="116" height="14" rx="4" fill="#a6c665" />
      {[0, 1].map((r) => [0, 1, 2, 3].map((i) => <rect key={`${r}${i}`} x={22 + i * 30} y={48 + r * 18} width="26" height="14" rx="4" fill={(r + i) % 3 ? '#cfc7b4' : '#5a5546'} />))}
    </svg>
  ),
  tehom: (
    <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" shapeRendering="crispEdges" aria-hidden="true">
      <rect width="160" height="90" fill="#bfe3f3" />
      <rect y="24" width="160" height="16" fill="#34709f" /><rect y="40" width="160" height="16" fill="#234e84" /><rect y="56" width="160" height="16" fill="#132e58" /><rect y="72" width="160" height="18" fill="#081630" />
      <path d="M58 18h40v4h-4v4H62v-4h-4z" fill="#16243a" /><path d="M78 4h2v14h-2z" fill="#16243a" /><path d="M66 6h12v6H66z" fill="#e0607e" />
      <path d="M70 58h4v-4h16v4h4v4h4v4h-4v4H74v-4h-4v4h-6V54h6z" fill="#ff8a3d" /><rect x="88" y="58" width="4" height="4" fill="#fff" />
      <path d="M96 46h3v3h-3zM102 38h4v4h-4zM98 30h3v3h-3z" fill="#cdeefa" />
    </svg>
  ),
  sefer: (
    <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="160" height="90" fill="#f1d9a7" />
      <rect x="22" y="10" width="116" height="74" rx="3" fill="#7f4820" /><rect x="28" y="16" width="104" height="60" fill="#4a2711" />
      {['#8c2f2b', '#2d5f45', '#28497c', '#8a5a1c', '#59356f', '#1f6068', '#8c2f2b'].map((c, i) => (
        <g key={i}><rect x={31 + i * 14} y={i === 3 ? 17 : 24 + (i % 3) * 3} width="12" height={i === 3 ? 53 : 52 - (i % 3) * 3} rx="1.5" fill={c} /><rect x={31 + i * 14} y={i === 3 ? 25 : 34} width="12" height="2" fill="#e2bd62" /></g>
      ))}
    </svg>
  ),
};

function Clock({ s }) {
  const left = useCountdown();
  if (!left) return <a className={styles.clock} href="/games">{s.newReady} · {s.playNew}</a>;
  return <span className={styles.clock}>{s.nextIn} <b dir="ltr">{left}</b></span>;
}

export default function Games() {
  const { language } = useLanguage();
  const s = gameStrings(language);
  const { day } = useToday();
  const canPlay = useCanPlay();
  const { ready } = useProgressSync(); // drawn again when progress arrives

  return (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <div className={styles.top}>
        <HomeLogo />
        <div className={styles.topEnd}><LanguageSwitcher /><ThemeSwitcher /></div>
      </div>
      <header className={styles.header}>
        <h1>{s.hubTitle}</h1>
        <p>{s.hubLead}</p>
        <p className={styles.today}>{day && <span>{s.number(gameNumber(day.date))}</span>}<Clock s={s} /></p>
      </header>
      <ul className={styles.games}>
        {GAMES.map((game) => {
          const open = canPlay(game);
          const saved = open && day && ready && savedGame(slotOf(game, language), day.id);
          const { streak } = getStats(game);
          const card = (
            <>
              <span className={styles.art}>{ART[game]}</span>
              <span className={styles.body}>
                <h2>{s[game].name}</h2>
                <span className={styles.text}>{s[game].card}</span>
                <span className={styles.foot}>
                  {open
                    ? <span className={styles.cta}>{saved?.done ? s.seeResult : saved ? s.keepGoing : s.play}</span>
                    : <span className={styles.opens}>{s.opens(opensAt(game, language))}</span>}
                  {saved?.done ? <span className={styles.done}>✓ {s.done}</span> : streak > 1 && <span className={styles.done}>{s.streak}: {streak}</span>}
                </span>
              </span>
            </>
          );
          return (
            <li key={game}>
              {open
                ? <Link to={`/games/${game}`} className={styles.game}>{card}</Link>
                : <div className={`${styles.game} ${styles.locked}`}>{card}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
