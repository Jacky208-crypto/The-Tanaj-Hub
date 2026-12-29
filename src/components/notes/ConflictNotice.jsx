import { shareStrings } from './shareStrings';
import styles from './Sharing.module.css';

// Shown when someone else saved the note first: take their version, or keep
// your own as a separate note. Nothing is thrown away until one is chosen.
export default function ConflictNotice({ language, onLoadTheirs, onKeepCopy, busy }) {
  const s = shareStrings(language);
  return (
    <div className={styles.conflict} role="alert">
      <p>{s.conflict}</p>
      <div className={styles.row}>
        <button type="button" className={styles.primary} onClick={onKeepCopy} disabled={busy}>{s.keepCopy}</button>
        <button type="button" className={styles.secondary} onClick={onLoadTheirs} disabled={busy}>{s.loadTheirs}</button>
      </div>
    </div>
  );
}
