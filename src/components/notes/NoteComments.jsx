import { useState } from 'react';
import { addNoteComment, deleteNoteComment } from '../../lib/noteSharing';
import { shareError, shareStrings } from './shareStrings';
import { TrashIcon } from './icons';
import styles from './Sharing.module.css';

const LOCALES = { english: 'en', spanish: 'es', hebrew: 'he' };

export default function NoteComments({ note, token, language, canComment, setComments }) {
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
      const comment = await addNoteComment(note.id, token, text);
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
      await deleteNoteComment(id);
      setComments((list) => list.filter((c) => c.id !== id));
    } catch (err) {
      setError(shareError(err, s));
    }
  }

  if (!canComment && !note.comments.length) return null;
  return (
    <section className={`${styles.card} ${styles.comments}`}>
      <h2>{s.comments}</h2>
      {!note.comments.length && <p className={styles.hint}>{s.noComments}</p>}
      {note.comments.map((c) => (
        <div key={c.id} className={styles.comment}>
          <div className={styles.commentHead}>
            <b dir="auto">{c.name || s.someone}</b>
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
          <button type="submit" className={styles.primary} disabled={busy || !text.trim()}>{s.send}</button>
        </form>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
