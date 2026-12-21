import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { feedbackEnabled, sendFeedback } from '../lib/feedback';
import styles from './Feedback.module.css';

// Only on browsing pages, so it never covers a quiz, test, reader or live game.
const PAGES = ['/', '/torah', '/neviim', '/ketuvim', '/tests', '/summaries'];
const HELPED = ['yes', 'somewhat', 'no'];
const USES = ['olami', 'personal', 'school', 'other'];
const SEEN_KEY = 'tanaj-feedback'; // set once the pop-up bubble has been dealt with
const MIN_COMMENT = 3; // the comment is required (also checked by the database)
const NUDGE_AFTER_MS = 20000;

const read = () => { try { return localStorage.getItem(SEEN_KEY); } catch { return null; } };
const write = (v) => { try { localStorage.setItem(SEEN_KEY, v); } catch { /* private mode */ } };

export default function Feedback() {
  const { pathname } = useLocation();
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const [typedName, setTypedName] = useState(null); // null = not edited yet
  const [seen, setSeen] = useState(read);
  const [open, setOpen] = useState(false);
  const [nudge, setNudge] = useState(false);
  const [helped, setHelped] = useState(null);
  const [usedFor, setUsedFor] = useState([]);
  const [comment, setComment] = useState('');
  const [status, setStatus] = useState('idle'); // idle | sending | sent
  const [error, setError] = useState(null);
  const panel = useRef(null);
  const name = typedName ?? user?.user_metadata?.name ?? '';

  const visible = feedbackEnabled && PAGES.includes(pathname);

  // The one-time "tell us" bubble.
  useEffect(() => {
    if (!visible || seen) return;
    const timer = setTimeout(() => setNudge(true), NUDGE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [visible, seen]);

  useEffect(() => { if (open) panel.current?.focus(); }, [open]);

  if (!visible) return null;

  const dismissNudge = () => {
    setNudge(false);
    write('nudged');
    setSeen('nudged');
  };
  // Closing after sending leaves a fresh form for next time.
  const closePanel = () => {
    setOpen(false);
    if (status !== 'sent') return; // keep a half-written answer
    setStatus('idle');
    setHelped(null);
    setUsedFor([]);
    setComment('');
  };
  const openPanel = () => {
    if (!seen) dismissNudge();
    setOpen(true);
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
      setStatus('sent');
    } catch {
      setStatus('idle');
      setError(t('feedback.err'));
    }
  }

  return (
    <div className={styles.dock} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      {open ? (
        <div
          className={styles.panel}
          role="dialog"
          aria-label={t('feedback.title')}
          tabIndex={-1}
          ref={panel}
          onKeyDown={(e) => { if (e.key === 'Escape') closePanel(); }}
        >
          <div className={styles.head}>
            <h2 className={styles.title}>{t('feedback.title')}</h2>
            <button type="button" className={styles.close} onClick={closePanel} aria-label={t('feedback.close')}>×</button>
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
        </div>
      ) : (
        <>
          {nudge && (
            <div className={styles.nudge} role="status">
              <p>{t('feedback.nudge')}</p>
              <div className={styles.chips}>
                <button type="button" className={`${styles.chip} ${styles.on}`} onClick={openPanel}>{t('feedback.nudgeYes')}</button>
                <button type="button" className={styles.chip} onClick={dismissNudge}>{t('feedback.nudgeNo')}</button>
              </div>
            </div>
          )}
          <button type="button" className={styles.tab} onClick={openPanel}>{t('feedback.tab')}</button>
        </>
      )}
    </div>
  );
}
