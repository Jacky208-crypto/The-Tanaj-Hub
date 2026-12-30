// Small helpers the games share: short messages, clocks and the shared title.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { gameNumber } from '../../lib/games/day';
import { syncProgress } from '../../lib/games/progress';
import { isOpen, nextOpening } from '../../lib/games/release';
import styles from './GameKit.module.css';

// ---- Which games can be played ----

// canPlay('tehom'): the game has opened, or an admin is trying it early. Draws
// the page again the moment another game opens, so nobody has to reload.
export function useCanPlay() {
  const { isAdmin } = useAuth();
  const [opening, setOpening] = useState(nextOpening);
  useEffect(() => {
    if (!opening) return undefined;
    const timer = setTimeout(() => setOpening(nextOpening()), opening - Date.now() + 50);
    return () => clearTimeout(timer);
  }, [opening]);
  return (game) => isAdmin || isOpen(game);
}

// ---- Progress from the account ----

const SYNC_WAIT_MS = 2500;

// Fetches what this account played on other devices, on opening the page and
// on coming back to it. `ready` turns true once it's here, or after a short
// wait so a bad connection never blocks a game. `version` goes up when
// something new arrived: use it as a key to draw the games again.
export function useProgressSync() {
  const { user, loading } = useAuth();
  const userId = user?.id;
  const [syncedFor, setSyncedFor] = useState(null);
  const [waited, setWaited] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), SYNC_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    const sync = () => syncProgress()
      .catch(() => false)
      .then((changed) => {
        if (!active) return;
        if (changed) setVersion((v) => v + 1);
        setSyncedFor(userId);
      });
    const onVisible = () => { if (document.visibilityState === 'visible') sync(); };
    sync();
    document.addEventListener('visibilitychange', onVisible);
    return () => { active = false; document.removeEventListener('visibilitychange', onVisible); };
  }, [userId]);

  return { ready: waited || (!loading && (!userId || syncedFor === userId)), version };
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
