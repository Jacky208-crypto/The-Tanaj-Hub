import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminRpc } from '../../lib/adminApi';
import { deleteCommunityComment } from '../../lib/noteSharing';
import { Loading } from './AdminKit';
import styles from '../../pages/Admin.module.css';

// The newest comments on published community notes. They show on the site
// without approval, so this is where to look for ones to delete.
export default function CommunityCommentsAdmin({ notify }) {
  const [comments, setComments] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => adminRpc('admin_list_public_note_comments')
    .then((list) => { setComments(list); setError(''); })
    .catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const remove = async (id) => {
    if (!window.confirm('Delete this comment? This can’t be undone.')) return;
    setBusy(true);
    setError('');
    try {
      await deleteCommunityComment(id);
      setComments((list) => list.filter((c) => c.id !== id));
      notify('Comment deleted.');
    } catch {
      // Most likely its writer deleted it first: show what's really there.
      await load();
      setError('That comment couldn’t be deleted. It may already be gone.');
    }
    setBusy(false);
  };

  if (!comments) return <Loading error={error} onRetry={load} />;
  return (
    <>
      {error && <div className={styles.error}>{error}</div>}
      {!comments.length && <p className={styles.empty}>No comments yet.</p>}
      {comments.map((c) => (
        <div key={c.id} className={styles.suggestion}>
          <div className={styles.itemMeta}>
            {c.writer_name || 'No name'} &lt;{c.writer_email}&gt; · shown as {c.author || 'Anonymous'} · {new Date(c.created_at).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}
          </div>
          <p dir="auto" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.body}</p>
          <div className={styles.actions}>
            <Link to={`/community/${c.publication_id}`} dir="auto">{c.note_title || '(Untitled)'}</Link>
            <span className={styles.spacer} />
            <button className={styles.dangerBtn} disabled={busy} onClick={() => remove(c.id)}>Delete</button>
          </div>
        </div>
      ))}
    </>
  );
}
