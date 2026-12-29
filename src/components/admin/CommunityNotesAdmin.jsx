import { useCallback, useEffect, useState } from 'react';
import { adminRpc } from '../../lib/adminApi';
import { RichNoteView } from '../notes/RichNoteEditor';
import { anchorRef } from '../notes/noteUtils';
import { Field, Loading, TextInput } from './AdminKit';
import styles from '../../pages/Admin.module.css';

// Notes visitors want in the Community tab (supabase/note_sharing_setup.sql).
// Nothing shows on the site until it's approved here, edits included.

const FILTERS = {
  pending: { label: 'Waiting', test: (p) => p.pending_at },
  live: { label: 'Published', test: (p) => p.live_at },
  rejected: { label: 'Not approved', test: (p) => p.rejected_at },
};

function Version({ heading, title, body, author }) {
  return (
    <div className={styles.suggestion}>
      <div className={styles.itemMeta}>{heading} · shown as {author || 'Anonymous'}</div>
      <p className={styles.suggestionQuestion} dir="auto">{title || '(Untitled)'}</p>
      <RichNoteView content={body} />
    </div>
  );
}

export default function CommunityNotesAdmin({ notify }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('pending');
  const [open, setOpen] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => adminRpc('admin_list_note_publications')
    .then((list) => { setRows(list); setError(''); })
    .catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const act = async (name, args, message) => {
    setBusy(true);
    setError('');
    try {
      await adminRpc(name, { pid: open.id, ...args });
      notify(message);
      setOpen(null);
      await load();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  if (!rows) return <Loading error={error} onRetry={load} />;

  if (open) {
    const seen = { seen_version: open.pending_version };
    return (
      <div className={styles.editor}>
        <div className={styles.editorHead}>
          <button className={styles.secondaryBtn} onClick={() => { setOpen(null); setError(''); load(); }} disabled={busy}>← Back</button>
          <h2 className={styles.editorTitle}>Community note</h2>
        </div>
        <p className={styles.itemMeta}>
          Sent by {open.owner_name || 'No name'} &lt;{open.owner_email}&gt;
          {anchorRef(open, 'english') ? ` · ${anchorRef(open, 'english')}` : ''}
          {open.last_editor_name ? ` · Last edited by ${open.last_editor_name}, who has edit access` : ''}
        </p>
        {open.pending_at && (
          <Version heading={open.live_at ? 'New version, waiting' : 'Waiting'} title={open.pending_title} body={open.pending_body} author={open.author} />
        )}
        {open.live_at && <Version heading="On the site now" title={open.live_title} body={open.live_body} author={open.live_author} />}
        {!open.pending_at && open.rejected_at && (
          <p className={styles.hint}>Last version not approved{open.reject_reason ? `: ${open.reject_reason}` : '.'}</p>
        )}
        {(open.pending_at || open.live_at) && (
          <Field label="Reason (optional)" hint="The writer sees this if you don’t approve the note or take it down.">
            <TextInput value={reason} onChange={setReason} maxLength={500} />
          </Field>
        )}
        {error && <div className={styles.error}>{error}</div>}
        <div className={styles.actions}>
          {open.pending_at && (
            <>
              <button className={styles.primaryBtn} disabled={busy} onClick={() => act('admin_approve_note', seen, 'Approved.')}>Approve and publish</button>
              <button className={styles.secondaryBtn} disabled={busy} onClick={() => act('admin_reject_note', { ...seen, reason }, 'Not approved.')}>Don’t approve</button>
            </>
          )}
          <span className={styles.spacer} />
          {open.live_at && (
            <button
              className={styles.dangerBtn} disabled={busy}
              onClick={() => { if (window.confirm('Take this note off the site?')) act('admin_take_down_note', { reason }, 'Taken down.'); }}
            >
              Take down
            </button>
          )}
        </div>
      </div>
    );
  }

  const shown = rows.filter(FILTERS[filter].test);
  return (
    <>
      <div className={styles.toolbar}>
        <select className={styles.select} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Show">
          {Object.entries(FILTERS).map(([id, f]) => (
            <option key={id} value={id}>{f.label} ({rows.filter(f.test).length})</option>
          ))}
        </select>
      </div>
      {error && <div className={styles.error}>{error}</div>}
      <ul className={styles.list}>
        {shown.map((p) => (
          <li key={p.id}>
            <button className={styles.item} onClick={() => { setOpen(p); setReason(''); setError(''); }}>
              <span className={styles.itemMain}>
                <span className={styles.itemTitle} dir="auto">{(filter === 'live' ? p.live_title : p.pending_title ?? p.live_title) || anchorRef(p, 'english') || '(Untitled)'}</span>
                <span className={styles.itemMeta}>{p.owner_name || p.owner_email} · shown as {p.author || 'Anonymous'}</span>
              </span>
              {p.pending_at && <span className={`${styles.badge} ${styles.badgeDraft}`}>{p.live_at ? 'edit waiting' : 'waiting'}</span>}
            </button>
          </li>
        ))}
        {!shown.length && <li className={styles.empty}>{filter === 'pending' ? 'No notes waiting. All caught up.' : 'Nothing here.'}</li>}
      </ul>
    </>
  );
}
