// Small helpers the games share: short messages, clocks and the shared title.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { gameNumber } from '../../lib/games/day';
import { isOpen } from '../../lib/games/release';
import styles from './GameKit.module.css';

// ---- Which games can be played ----

// canPlay('tehom'): the game has opened, or an admin is trying it early.
export function useCanPlay() {
  const { isAdmin } = useAuth();
  return (game) => isAdmin || isOpen(game);
}

// ---- Short messages over the board ----

// [toast, show]: show('Not in the word list') appears for a moment.
export function useToast() {
  const [message, setMessage] = useState(null);
  const timer = useRef(null);
  const show = useCallback((text, ms = 1600) => {
    clearTimeout(timer.current);
    setMessage({ text, key: Date.now() });
    timer.current = setTimeout(() => setMessage(null), ms);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const node = (
    <div className={styles.toastSpot} role="status" aria-live="polite">
      {message && <span key={message.key} className={styles.toast}>{message.text}</span>}
    </div>
  );
  return [node, show];
}

// ---- Clock for timed questions ----

// Seconds left until `deadline` (a timestamp, so a reload doesn't give extra
// time). Null while there's nothing to time.
export function useSecondsLeft(deadline) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return undefined;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 100);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [deadline]);
  return deadline ? Math.max(0, (deadline - now) / 1000) : null;
}

// ---- Sharing ----

export const shareTitle = (name, date, rest) => `Tanaj ${name} #${gameNumber(date)} ${rest}`.trim();
