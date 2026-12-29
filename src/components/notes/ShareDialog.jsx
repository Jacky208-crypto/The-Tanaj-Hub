import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PERMISSIONS, getNoteSharing, setNoteLink, shareNoteWith, shareUrl, submitNotePublication,
  unshareNoteWith, withdrawNotePublication,
} from '../../lib/noteSharing';
import { shareError, shareStrings } from './shareStrings';
import { CheckIcon, CloseIcon } from './icons';
import styles from './Sharing.module.css';

function PermissionSelect({ s, value, onChange, label, off, disabled }) {
  const names = { read: s.canRead, comment: s.canComment, edit: s.canEdit };
  return (
    <select className={styles.select} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} disabled={disabled}>
      {off && <option value="">{s.linkOff}</option>}
      {PERMISSIONS.map((p) => <option key={p} value={p}>{names[p]}</option>)}
    </select>
  );
}

function PublicationStatus({ s, publication: p }) {
  const text = p.live
    ? (p.pending ? s.liveWaiting : p.rejected ? s.editRejected : s.live)
    : p.pending ? s.waiting : s.rejected;
  return (
    <div className={styles.status}>
      <p>{text}</p>
      {p.rejected && p.reason && <p dir="auto"><b>{s.reason}</b> {p.reason}</p>}
    </div>
  );
}

// "Share" on one of my notes: a link, people by email, or the Community tab.
// Every change saves right away and the database answers with the new state.
export default function ShareDialog({ note, title, language, onClose }) {
  const s = shareStrings(language);
  const dialog = useRef(null);
  const [sharing, setSharing] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [email, setEmail] = useState('');
  const [emailPermission, setEmailPermission] = useState('read');
  const [authorMode, setAuthorMode] = useState('anonymous');
  const [penName, setPenName] = useState('');

  const run = useCallback(async (request) => {
    setBusy(true);
    setError('');
    try {
      setSharing(await request());
      return true;
    } catch (e) {
      setError(shareError(e, shareStrings(language)));
      return false;
    } finally {
      setBusy(false);
    }
  }, [language]);

  useEffect(() => {
    let active = true;
    getNoteSharing(note.id)
      .then((state) => { if (active) setSharing(state); })
      .catch((e) => { if (active) setError(shareError(e, shareStrings(language))); });
    return () => { active = false; };
  }, [note.id, language]);

  // A native dialog keeps keyboard focus inside and closes on Escape.
  useEffect(() => { dialog.current?.showModal(); }, []);

  async function copy() {
    const url = shareUrl(sharing.link.token);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is in the box, ready to select.
      dialog.current?.querySelector(`.${styles.linkBox}`)?.select();
    }
  }

  async function addPerson(e) {
    e.preventDefault();
    if (await run(() => shareNoteWith(note.id, email, emailPermission, language))) setEmail('');
  }

  const link = sharing?.link;
  const publication = sharing?.publication;
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      dir={language === 'hebrew' ? 'rtl' : 'ltr'}
      aria-labelledby="share-title"
      onClose={onClose}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}
    >
      <div className={styles.dialogBody}>
        <div className={styles.dialogHead}>
          <div>
            <h2 id="share-title" className={styles.dialogTitle}>{s.shareTitle}</h2>
            <p className={styles.hint} dir="auto">{title}</p>
          </div>
          <button type="button" className={styles.iconBtn} onClick={() => dialog.current.close()} aria-label={s.close} title={s.close}>
            <CloseIcon />
          </button>
        </div>

        {error && <p className={styles.error} role="alert">{error}</p>}
        {!sharing && !error && <p className={styles.hint}>{s.loading}</p>}

        {sharing && (
          <>
            <section className={styles.section}>
              <div className={styles.sectionHead}>
                <h3>{s.linkTitle}</h3>
                <PermissionSelect
                  s={s} off label={s.linkLabel} value={link?.permission || ''} disabled={busy}
                  onChange={(p) => run(() => setNoteLink(note.id, p || null))}
                />
              </div>
              {link && (
                <div className={styles.row}>
                  <input className={`${styles.input} ${styles.linkBox}`} readOnly value={shareUrl(link.token)} dir="ltr" aria-label={s.linkTitle} onFocus={(e) => e.target.select()} />
                  <button type="button" className={styles.primary} onClick={copy}>
                    {copied ? <><CheckIcon /> {s.copied}</> : s.copy}
                  </button>
                </div>
              )}
              <p className={styles.hint}>{s.linkHint}{link ? ` ${s.linkOffHint}` : ''}</p>
            </section>

            <section className={styles.section}>
              <h3>{s.peopleTitle}</h3>
              <form className={styles.row} onSubmit={addPerson}>
                <input
                  className={styles.input} type="email" required value={email} dir="ltr"
                  onChange={(e) => setEmail(e.target.value)} placeholder={s.emailLabel} aria-label={s.emailLabel}
                />
                <PermissionSelect s={s} value={emailPermission} onChange={setEmailPermission} label={s.permissionFor(email || '…')} />
                <button type="submit" className={styles.primary} disabled={busy || !email.trim()}>{s.add}</button>
              </form>
              {sharing.people.length > 0 && (
                <ul className={styles.people}>
                  {sharing.people.map((p) => (
                    <li key={p.email}>
                      <span className={styles.email} dir="ltr">{p.email}</span>
                      <PermissionSelect
                        s={s} value={p.permission} label={s.permissionFor(p.email)} disabled={busy}
                        onChange={(next) => run(() => shareNoteWith(note.id, p.email, next, language))}
                      />
                      <button
                        type="button" className={styles.iconBtn} disabled={busy}
                        onClick={() => run(() => unshareNoteWith(note.id, p.email))}
                        aria-label={`${s.remove} ${p.email}`} title={s.remove}
                      >
                        <CloseIcon />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className={styles.hint}>{s.peopleHint}</p>
            </section>

            <section className={styles.section}>
              <h3>{s.publicTitle}</h3>
              {publication && <PublicationStatus s={s} publication={publication} />}
              {publication && (publication.live || publication.pending) ? (
                <div className={styles.row}>
                  {publication.live && <Link className={styles.secondary} to={`/community/${publication.id}`}>{s.view}</Link>}
                  <button
                    type="button" className={styles.danger} disabled={busy}
                    onClick={() => {
                      if (publication.live && !window.confirm(s.withdrawConfirm)) return;
                      run(() => withdrawNotePublication(note.id));
                    }}
                  >
                    {publication.live ? s.withdraw : s.cancelRequest}
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => { e.preventDefault(); run(() => submitNotePublication(note.id, authorMode, penName)); }}
                >
                  <div className={styles.row}>
                    <label className={styles.showAs}>
                      {s.showAs}
                      <select className={styles.select} value={authorMode} onChange={(e) => setAuthorMode(e.target.value)}>
                        <option value="anonymous">{s.anonymous}</option>
                        <option value="pen">{s.penName}</option>
                        {sharing.my_name && <option value="account">{s.accountName(sharing.my_name)}</option>}
                      </select>
                    </label>
                    {authorMode === 'pen' && (
                      <input
                        className={styles.input} value={penName} maxLength={40} required dir="auto"
                        onChange={(e) => setPenName(e.target.value)} placeholder={s.penName} aria-label={s.penName}
                      />
                    )}
                    <button type="submit" className={styles.primary} disabled={busy}>{publication ? s.resubmit : s.submit}</button>
                  </div>
                  <p className={styles.hint}>{s.publicHint}</p>
                </form>
              )}
            </section>
          </>
        )}
      </div>
    </dialog>
  );
}
