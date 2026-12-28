import styles from '../../pages/Admin.module.css';
import { Loading } from './AdminKit';
import { useAdminRows } from './adminHelpers';

// "Did the site help you?" answers (supabase/feedback_setup.sql), newest first.
const HELPED = { yes: 'Yes', somewhat: 'A little', no: 'Not really' };
const USES = { olami: 'Chidon (Olami)', personal: 'Personal study', school: 'School / class', other: 'Other' };

export default function FeedbackAdmin() {
  const { rows, error, reload } = useAdminRows('feedback', 'select=*&order=created_at.desc&limit=500');
  if (!rows) return <Loading error={error} onRetry={reload} />;
  const count = (key) => rows.filter((r) => r.helped === key).length;
  return (
    <>
      <div className={styles.toolbar}>
        <span className={styles.count}>
          {rows.length} answer{rows.length === 1 ? '' : 's'} · {Object.entries(HELPED).map(([k, label]) => `${label}: ${count(k)}`).join(' · ')}
        </span>
        <button type="button" className={styles.secondaryBtn} onClick={reload}>Refresh</button>
      </div>
      <ul className={styles.list}>
        {rows.map((r) => (
          <li key={r.id} className={styles.suggestion}>
            <div className={styles.itemMeta}>
              <b dir="auto">{r.name || 'No name'}</b>{r.email && <> · <a href={`mailto:${r.email}`}>{r.email}</a></>} · {HELPED[r.helped]} · {r.used_for.map((u) => USES[u]).join(', ') || 'no use picked'} · {r.language} · {new Date(r.created_at).toLocaleDateString()}
            </div>
            {r.comment && <p className={styles.suggestionQuestion} dir="auto">{r.comment}</p>}
          </li>
        ))}
        {!rows.length && <li className={styles.empty}>No feedback yet.</li>}
      </ul>
    </>
  );
}
