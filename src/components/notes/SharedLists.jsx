import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COMMUNITY_PAGE, leaveSharedNote, listCommunityNotes, listSharedWithMe } from '../../lib/noteSharing';
import { NoteAnchor } from './NoteMeta';
import { CloseIcon } from './icons';
import { anchorRef } from './noteUtils';
import { shareError, shareStrings } from './shareStrings';
import styles from './Sharing.module.css';

function NoteRow({ to, note, language, who, extra, children }) {
  const s = shareStrings(language);
  return (
    <div className={styles.listItem}>
      <Link className={styles.listMain} to={to}>
        <span className={styles.listTitle} dir="auto">{note.title || anchorRef(note, language) || s.untitled}</span>
        <span className={styles.meta}>
          <span>{who}</span>
          <NoteAnchor note={note} language={language} link={false} />
          {extra && <span>{extra}</span>}
        </span>
      </Link>
      {children}
    </div>
  );
}

// Notes people shared with this account's email.
export function SharedWithMe({ user, language }) {
  const s = shareStrings(language);
  const [notes, setNotes] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    listSharedWithMe()
      .then((rows) => { if (active) setNotes(rows); })
      .catch((e) => { if (active) setError(shareError(e, shareStrings(language))); });
    return () => { active = false; };
  }, [user, language]);

  async function leave(id) {
    if (!window.confirm(s.leaveConfirm)) return;
    setError('');
    try {
      await leaveSharedNote(id);
      setNotes((list) => list.filter((n) => n.id !== id));
    } catch (e) {
      setError(shareError(e, s));
    }
  }

  if (!user) {
    return (
      <div className={`${styles.card} ${styles.center}`}>
        <p>{s.sharedLogin}</p>
        <Link className={styles.primary} to="/login" state={{ from: '/notes?tab=shared' }}>{s.login}</Link>
      </div>
    );
  }
  const permissions = { read: s.canRead, comment: s.canComment, edit: s.canEdit };
  return (
    <div className={styles.list}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!notes && !error && <p className={styles.center}>{s.loading}</p>}
      {notes?.length === 0 && <p className={`${styles.hint} ${styles.center}`}>{s.sharedEmpty}</p>}
      {notes?.map((n) => (
        <NoteRow
          key={n.id} to={`/shared/note/${n.id}`} note={n} language={language}
          who={s.from(n.owner_name || s.someone)} extra={permissions[n.permission]}
        >
          <button type="button" className={styles.iconBtn} onClick={() => leave(n.id)} aria-label={s.leave} title={s.leave}>
            <CloseIcon />
          </button>
        </NoteRow>
      ))}
    </div>
  );
}

// Approved notes, newest first, for everyone.
export function CommunityNotes({ language }) {
  const s = shareStrings(language);
  const [notes, setNotes] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    listCommunityNotes()
      .then((rows) => {
        if (!active) return;
        setNotes(rows);
        setHasMore(rows.length === COMMUNITY_PAGE);
      })
      .catch((e) => { if (active) setError(shareError(e, shareStrings(language))); });
    return () => { active = false; };
  }, [language]);

  async function more() {
    setError('');
    try {
      const rows = await listCommunityNotes(notes.length);
      // A note published in between shifts the pages; don't list one twice.
      setNotes((list) => [...list, ...rows.filter((r) => !list.some((n) => n.id === r.id))]);
      setHasMore(rows.length === COMMUNITY_PAGE);
    } catch (e) {
      setError(shareError(e, s));
    }
  }

  return (
    <div className={styles.list}>
      <p className={`${styles.hint} ${styles.center}`}>{s.communityIntro}</p>
      {!notes && !error && <p className={styles.center}>{s.loading}</p>}
      {notes?.length === 0 && <p className={`${styles.hint} ${styles.center}`}>{s.communityEmpty}</p>}
      {notes?.map((n) => (
        <NoteRow
          key={n.id} to={`/community/${n.id}`} note={n} language={language}
          who={n.author ? s.by(n.author) : s.anonymous}
        />
      ))}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {hasMore && <button type="button" className={styles.secondary} style={{ justifySelf: 'center' }} onClick={more}>{s.more}</button>}
    </div>
  );
}
