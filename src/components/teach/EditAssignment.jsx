import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { updateAssignment } from '../../lib/supabaseClient';
import { isQuizKind } from '../../lib/assignments';
import { dateInput, endOfDay } from '../../lib/teachPlan';
import { teachStrings } from './teachStrings';
import styles from '../../pages/Classes.module.css';

// Changes that are safe after students have started: the due date, whether
// they can try again, and the wording of a discussion or map activity. What
// the assignment asks stays the same, so results keep their meaning.
export default function EditAssignment({ a, onDone, onCancel }) {
  const { language, t } = useLanguage();
  const s = teachStrings(language);
  const before = a.due_at ? dateInput(new Date(a.due_at)) : '';
  const [due, setDue] = useState(before);
  const [retries, setRetries] = useState(a.allow_retries !== false);
  const [prompt, setPrompt] = useState(a.prompt || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const hasPrompt = a.kind === 'discussion' || a.kind === 'map';

  async function save(e) {
    e.preventDefault();
    if (a.kind === 'discussion' && !prompt.trim()) { setError(t('classes.errPrompt')); return; }
    setBusy(true);
    try {
      await updateAssignment(a.id, {
        ...(due !== before ? { due_at: endOfDay(due) } : {}),
        ...(isQuizKind(a) ? { allow_retries: retries } : {}),
        ...(hasPrompt ? { prompt: prompt.trim() || null } : {}),
      });
      onDone();
    } catch {
      setError(s.error);
      setBusy(false);
    }
  }

  return (
    <form className={styles.form} style={{ flexBasis: '100%', marginTop: 6 }} onSubmit={save}>
      {hasPrompt && (
        <label className={styles.label}>
          {t(a.kind === 'discussion' ? 'classes.prompt' : 'classes.mapInstructions')}
          <textarea className={styles.input} rows={3} maxLength={1000} dir="auto" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        </label>
      )}
      <label className={styles.label} style={{ maxWidth: 240 }}>
        {t('classes.dueDate')}
        <input className={styles.input} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        <span className={styles.hint} style={{ fontWeight: 'normal', marginTop: 0 }}>{s.noDueDate}</span>
      </label>
      {isQuizKind(a) && (
        <label className={styles.check}>
          <input type="checkbox" checked={retries} onChange={(e) => setRetries(e.target.checked)} />
          {t('classes.allowRetries')}
        </label>
      )}
      {error && <div className={styles.error} role="alert">{error}</div>}
      <div className={styles.buttonRow} style={{ marginTop: 0 }}>
        <button className={styles.primary} type="submit" disabled={busy}>{s.saveChanges}</button>
        <button className={styles.textBtn} type="button" onClick={onCancel}>{s.cancel}</button>
      </div>
    </form>
  );
}
