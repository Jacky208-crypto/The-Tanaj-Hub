import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { feedbackEnabled, sendFeedback } from '../lib/feedback';
import styles from './Feedback.module.css';

// The corner button is only on browsing pages, so it never covers a quiz or the reader.
const PAGES = ['/', '/torah', '/neviim', '/ketuvim', '/tests', '/summaries'];
const HELPED = ['yes', 'somewhat', 'no'];
const USES = ['olami', 'personal', 'school', 'other'];
// The pop-up opens on every page except a live class game or a lesson on the
// projector: there it would stop the whole class. It waits until they leave.
const IN_CLASS = /^\/live\/|^\/teach\/[^/]+\/live$|^\/teach\/lessons\/[^/]+\/board$/;
// Games mark a question with a few seconds on the clock with this attribute; the
// pop-up waits for the answer, so nobody loses the day's points to it.
const QUICK_CLOCK = '[data-quick-clock]';
const SEEN_KEY = 'tanaj-feedback'; // 'sent' or 'closed' ('nudged' is from the old bubble: ask again)
const MIN_COMMENT = 3; // the comment is required (also checked by the database)
const ASK_AFTER_SECONDS = 30; // on the site, adding up every page

const read = () => { try { return localStorage.getItem(SEEN_KEY); } catch { return null; } };
const isDone = () => ['sent', 'closed'].includes(read());
const write = (v) => { try { localStorage.setItem(SEEN_KEY, v); } catch { /* private mode */ } };

export default function Feedback() {
  const { pathname } = useLocation();
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const [typedName, setTypedName] = useState(null); // null = not edited yet
  const [open, setOpen] = useState(false);
  const [helped, setHelped] = useState(null);
  const [usedFor, setUsedFor] = useState([]);
  const [comment, setComment] = useState('');
  const [status, setStatus] = useState('idle'); // idle | sending | sent
  const [error, setError] = useState(null);
  const panel = useRef(null);
  const name = typedName ?? user?.user_metadata?.name ?? '';

  const secondsHere = useRef(0);
  const inClass = IN_CLASS.test(pathname);

  // Ask once, wherever they are. The seconds are kept in a ref, so changing page
  // doesn't start the minute again.
  useEffect(() => {
    if (!feedbackEnabled || open || isDone()) return undefined;
    const timer = setInterval(() => {
      if (document.hidden) return; // another tab is in front
      secondsHere.current += 1;
      if (secondsHere.current < ASK_AFTER_SECONDS || inClass || document.querySelector(QUICK_CLOCK)) return;
      clearInterval(timer);
      if (!isDone()) setOpen(true); // may have been answered in another tab
    }, 1000);
    return () => clearInterval(timer);
  }, [open, inClass]);

  // A native modal dialog: the page behind can't be clicked, typed in or tabbed to.
  useEffect(() => {
    if (!open) return;
    panel.current.showModal();
    panel.current.focus(); // not the ×, so a stray Enter doesn't close it
  }, [open]);

  if (!feedbackEnabled) return null;

  // Runs however the dialog closes (× or Escape). Closing after sending leaves
  // a fresh form for next time.
  const onClosed = () => {
    setOpen(false);
    if (!isDone()) write('closed');
    secondsHere.current = -Infinity; // private mode can't remember it: don't ask again this visit
    if (status !== 'sent') return; // keep a half-written answer
    setStatus('idle');
    setHelped(null);
    setUsedFor([]);
    setComment('');
  };
  const toggleUse = (u) => setUsedFor((list) => (list.includes(u) ? list.filter((x) => x !== u) : [...list, u]));

  async function onSubmit(e) {
    e.preventDefault();
    if (!helped) return setError(t('feedback.errPick'));
    if (name.trim().length < 2) return setError(t('feedback.errName'));
    if (comment.trim().length < MIN_COMMENT) return setError(t('feedback.errComment'));
    setError(null);
    setStatus('sending');
    try {
      await sendFeedback({ name, helped, usedFor, comment, language });
      write('sent');
      setStatus('sent');
    } catch {
      setStatus('idle');
      setError(t('feedback.err'));
    }
  }

  return (
    <div className={styles.dock} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <dialog
        className={styles.panel}
        aria-label={t('feedback.title')}
        tabIndex={-1}
        ref={panel}
        onClose={onClosed}
        onKeyDown={(e) => e.stopPropagation()} // typing here isn't typing in the game behind
      >
        <div className={styles.head}>
          <h2 className={styles.title}>{t('feedback.title')}</h2>
          <button type="button" className={styles.close} onClick={() => panel.current.close()} aria-label={t('feedback.close')}>×</button>
        </div>

        {status === 'sent' ? (
          <p className={styles.thanks} role="status">{t('feedback.thanks')}</p>
        ) : (
          <form onSubmit={onSubmit} className={styles.form} noValidate>
            <label className={styles.label}>
              {t('feedback.name')}
              <input className={styles.input} maxLength={80} required autoComplete="name" value={name} onChange={(e) => setTypedName(e.target.value)} />
            </label>

            <div className={styles.chips}>
              {HELPED.map((h) => (
                <button key={h} type="button" className={`${styles.chip} ${helped === h ? styles.on : ''}`} aria-pressed={helped === h} onClick={() => setHelped(h)}>
                  {t(`feedback.${h}`)}
                </button>
              ))}
            </div>

            <div className={styles.label}>{t('feedback.usedFor')}</div>
            <div className={styles.chips}>
              {USES.map((u) => (
                <button key={u} type="button" className={`${styles.chip} ${usedFor.includes(u) ? styles.on : ''}`} aria-pressed={usedFor.includes(u)} onClick={() => toggleUse(u)}>
                  {t(`feedback.${u}`)}
                </button>
              ))}
            </div>

            <label className={styles.label}>
              {t('feedback.how')}
              <textarea className={styles.input} rows={3} maxLength={1000} required value={comment} placeholder={t('feedback.howPh')} onChange={(e) => setComment(e.target.value)} />
            </label>
            <p className={styles.note}>{t('feedback.whoSees')}</p>

            {error && <div className={styles.error} role="alert">{error}</div>}
            <button type="submit" className={styles.send} disabled={status === 'sending'}>
              {status === 'sending' ? t('feedback.sending') : t('feedback.send')}
            </button>
          </form>
        )}
      </dialog>
      {PAGES.includes(pathname) && (
        <button type="button" className={styles.tab} onClick={() => setOpen(true)}>{t('feedback.tab')}</button>
      )}
    </div>
  );
}
