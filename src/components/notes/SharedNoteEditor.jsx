import { useEffect, useRef, useState } from 'react';
import { createUserNote, NoteConflictError } from '../../lib/supabaseClient';
import { saveSharedNote } from '../../lib/noteSharing';
import RichNoteEditor from './RichNoteEditor';
import ConflictNotice from './ConflictNotice';
import { shareError, shareStrings } from './shareStrings';
import { useUnsavedWarning } from './useUnsavedWarning';
import { CheckIcon } from './icons';
import styles from './Sharing.module.css';

const SAVE_DELAY = 900;

// Editing a note that other people may be editing too. Saves by itself a
// moment after typing stops. Each save says which revision it started from;
// if someone else got there first, saving stops until the person chooses.
export default function SharedNoteEditor({ note, token, language, onSaved, onDone }) {
  const s = shareStrings(language);
  const [title, setTitle] = useState(note.title);
  const [loaded, setLoaded] = useState({ body: note.body, key: 0 }); // what the text editor was opened with
  const [status, setStatus] = useState(null); // 'saving' | 'saved'
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState(null); // the version someone else saved
  const [copying, setCopying] = useState(false);

  const draft = useRef({ title: note.title, body: note.body });
  const revision = useRef(note.revision);
  const dirty = useRef(false);
  const blocked = useRef(false); // true while a conflict waits for an answer
  const timer = useRef(null);
  const mounted = useRef(true);
  const queue = useRef(Promise.resolve()); // saves run one after another

  const saveCopy = () =>
    createUserNote({ title: s.copyOf(draft.current.title || s.untitled), body: draft.current.body });

  function save() {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      if (!dirty.current || blocked.current) return;
      dirty.current = false;
      setStatus('saving');
      setError('');
      try {
        const saved = await saveSharedNote(note.id, token, { ...draft.current, revision: revision.current });
        revision.current = saved.revision;
        setStatus('saved');
        onSaved(saved);
      } catch (e) {
        dirty.current = true;
        setStatus(null);
        if (!mounted.current) {
          saveCopy().catch(() => {}); // they've left the page: keep their text
        } else if (e instanceof NoteConflictError) {
          blocked.current = true;
          setConflict(e.latest);
        } else {
          setError(shareError(e, s));
        }
      }
    });
    return queue.current;
  }

  function change(fields) {
    draft.current = { ...draft.current, ...fields };
    dirty.current = true;
    setMessage('');
    clearTimeout(timer.current);
    if (!blocked.current) timer.current = setTimeout(save, SAVE_DELAY);
  }

  // Leaving the page mid-sentence still saves; leaving with a conflict
  // unanswered keeps my version as a copy.
  const leave = useRef(null);
  useEffect(() => { leave.current = () => (blocked.current ? saveCopy() : save()); });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      leave.current()?.catch(() => {});
    };
  }, []);

  useUnsavedWarning(() => dirty.current);

  async function done() {
    await save();
    if (!dirty.current) onDone();
  }

  function loadTheirs() {
    draft.current = { title: conflict.title, body: conflict.body };
    revision.current = conflict.revision;
    dirty.current = false;
    blocked.current = false;
    setTitle(conflict.title);
    setLoaded((l) => ({ body: conflict.body, key: l.key + 1 }));
    onSaved(conflict);
    setConflict(null);
  }

  async function keepCopy() {
    setCopying(true);
    setError('');
    try {
      await saveCopy();
      if (conflict) loadTheirs();
      else dirty.current = false; // couldn't save here (e.g. no longer allowed to edit)
      setMessage(s.copyKept);
    } catch (e) {
      setError(shareError(e, s));
    }
    setCopying(false);
  }

  return (
    <>
      <input
        className={`${styles.input} ${styles.titleInput}`} value={title} maxLength={300} dir="auto"
        placeholder={s.title} aria-label={s.title}
        onChange={(e) => { setTitle(e.target.value); change({ title: e.target.value }); }}
      />
      <RichNoteEditor key={loaded.key} content={loaded.body} onChange={(body) => change({ body })} language={language} />
      {conflict && <ConflictNotice language={language} onLoadTheirs={loadTheirs} onKeepCopy={keepCopy} busy={copying} />}
      {error && (
        <div className={styles.row}>
          <p className={styles.error} role="alert">{error}</p>
          {!conflict && <button type="button" className={styles.secondary} onClick={keepCopy} disabled={copying}>{s.keepCopy}</button>}
        </div>
      )}
      <div className={styles.actions} style={{ marginTop: '0.75rem' }}>
        <button type="button" className={styles.primary} onClick={done} disabled={Boolean(conflict)}>{s.done}</button>
        <span className={styles.meta} style={{ margin: 0 }} aria-live="polite">
          {message || (status === 'saving' ? s.saving : status === 'saved' ? <><CheckIcon /> {s.saved}</> : '')}
        </span>
      </div>
    </>
  );
}
