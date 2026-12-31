import { useState } from 'react';
import { shareError, shareStrings } from './shareStrings';
import { TrashIcon } from './icons';
import styles from './Sharing.module.css';

const LOCALES = { english: 'en', spanish: 'es', hebrew: 'he' };

// The comments under a note. The page says how to save and delete them:
//   onAdd(text) → the saved comment     onDelete(id)
//   nameless — what to call a writer with no name
//   options  — extra fields for the form, next to the Send button
//   footer   — shown under the list, e.g. an offer to log in
export default function NoteComments({
  comments, setComments, language, canComment, onAdd, onDelete, nameless, options, footer,
}) {
  const s = shareStrings(language);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function add(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    try {
      const comment = await onAdd(text);
      setComments((list) => [...list, comment]);
      setText('');
    } catch (err) {
      setError(shareError(err, s));
    }
    setBusy(false);
  }

  async function remove(id) {
    if (!window.confirm(s.deleteCommentConfirm)) return;
    setError('');
    try {
      await onDelete(id);
      setComments((list) => list.filter((c) => c.id !== id));
    } catch (err) {
      setError(shareError(err, s));
    }
  }

  if (!canComment && !footer && !comments.length) return null;
  return (
    <section className={`${styles.card} ${styles.comments}`}>
      <h2>{s.comments}</h2>
      {!comments.length && <p className={styles.hint}>{s.noComments}</p>}
      {comments.map((c) => (
        <div key={c.id} className={styles.comment}>
          <div className={styles.commentHead}>
            <b dir="auto">{c.name || nameless}</b>
            <time dateTime={c.created_at}>{new Date(c.created_at).toLocaleString(LOCALES[language], { dateStyle: 'medium', timeStyle: 'short' })}</time>
            {c.can_delete && (
              <button type="button" className={styles.iconBtn} onClick={() => remove(c.id)} aria-label={s.deleteComment} title={s.deleteComment}>
                <TrashIcon />
              </button>
            )}
          </div>
          <p className={styles.commentBody} dir="auto">{c.body}</p>
        </div>
      ))}
      {canComment && (
        <form className={styles.commentForm} onSubmit={add}>
          <textarea
            className={styles.textarea} rows={3} maxLength={2000} value={text} dir="auto"
            onChange={(e) => setText(e.target.value)} placeholder={s.commentPh} aria-label={s.commentPh}
          />
          <div className={styles.row}>
            {options}
            <button type="submit" className={styles.primary} disabled={busy || !text.trim()}>{s.send}</button>
          </div>
        </form>
      )}
      {footer}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
