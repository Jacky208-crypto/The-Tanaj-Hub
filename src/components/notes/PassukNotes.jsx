import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { bookLabel } from '../../data/books';
import { createUserNote, updateUserNote, NoteConflictError } from '../../lib/supabaseClient';
import { discardEmptyNote } from '../../lib/noteSharing';
// The editor is the biggest dependency on the page, so it downloads only for signed-in users.
const RichNoteEditor = lazy(() => import('./RichNoteEditor'));
import { noteStrings } from './noteStrings';
import { shareStrings } from './shareStrings';
import ConflictNotice from './ConflictNotice';
import { useUnsavedWarning } from './useUnsavedWarning';
import { PASSUK_COLORS, anchorRef, isEmptyHtml } from './noteUtils';
import styles from './PassukNotes.module.css';
import { EditIcon, CheckIcon, ContinueIcon, QuoteIcon, QuestionIcon, ArrowRightIcon } from './icons';

const SAVE_DELAY = 700;

// Does this pasuk note cover `verse`?
const covers = (note, verse) => note.verse_from && note.verse_from <= verse && verse <= (note.verse_to || note.verse_from);

// "My note" section at the bottom of the commentary panel. Two kinds of note:
//  - Whole perek: one note per chapter that stays open while clicking from
//    pasuk to pasuk.
//  - This pasuk: a note on the selected pasuk. On the next pasuk the user can
//    "continue" it (it then covers 2:4–5) or start a separate one.
// Saves automatically. `notes` are the user's notes on this chapter (owned by
// the reader so it can highlight quoted pesukim).
export default function PassukNotes({
  book, chapter, verse, verseText, readerLanguage, notes, setNotes, notesReady, notesError, pendingAction, onActionDone,
}) {
  const { user } = useAuth();
  const { language } = useLanguage();
  const s = noteStrings(language);
  const [scope, setScope] = useState('passuk'); // 'passuk' | 'perek'
  const [color, setColor] = useState('yellow');
  const [status, setStatus] = useState(null); // 'saving' | 'saved' | 'error'
  const [error, setError] = useState('');
  const [separateAt, setSeparateAt] = useState(null); // verse where "start a separate note" was chosen
  const [editor, setEditor] = useState(null);
  const slotIds = useRef({}); // editor slot → note id (bridges the gap before `notes` updates)
  const chains = useRef({}); // editor slot → promise of its last save, so saves run in order
  // One session per slot, kept while the panel is open:
  //   revision  the version of the note the editor started from, so a save
  //             never overwrites what someone it's shared with wrote meanwhile
  //   html      text not saved yet (null = all saved); reopening the slot
  //             shows this instead of the saved note
  //   conflict  the version someone else saved, until the user chooses
  const [sessions] = useState(() => new Map());
  const session = useRef(null); // the open editor's
  const [conflicts, setConflicts] = useState({}); // slot → their version, for display
  const mounted = useRef(true);
  const [copying, setCopying] = useState(false);
  const [reloads, setReloads] = useState(0); // bumped to reopen the editor with their version
  const pending = useRef(null); // { timer, run } — debounced save not sent yet

  const perekNote = notes.find((n) => !n.verse_from);
  const passukNote = notes.find((n) => covers(n, verse));
  const prevNote = !passukNote && separateAt !== verse
    ? notes.find((n) => n.verse_from && (n.verse_to || n.verse_from) === verse - 1)
    : null;
  const activeNote = scope === 'perek' ? perekNote : passukNote;

  // One editor "slot" per note: the perek, or the first pasuk a pasuk note
  // covers. A note that grows to 2:4–5 keeps the same slot (and editor).
  const slot = scope === 'perek' ? 'perek' : `v${passukNote?.verse_from ?? verse}`;
  const slotKey = `${book.id}:${chapter}:${slot}`;
  if (activeNote) slotIds.current[slotKey] = activeNote.id;
  const anchor = scope === 'perek'
    ? { book_id: book.id, chapter, verse_from: null, verse_to: null }
    : { book_id: book.id, chapter, verse_from: verse, verse_to: verse };

  const upsert = (note) => setNotes((prev) => [note, ...prev.filter((n) => n.id !== note.id)]);

  // Sends a session's newest text, after any save of the same slot still running.
  function persist(from) {
    const { key } = from;
    if (from.conflict) return; // from.html waits until they choose
    setStatus('saving');
    const run = async () => {
      const html = from.html;
      if (from.conflict || html === null) return;
      const id = slotIds.current[key];
      // Revisions start at 1, so 0 = "opened before this note was known": asks
      // instead of overwriting it.
      const revision = from.revision ?? 0;
      if (id) {
        const empty = isEmptyHtml(html);
        const saved = await updateUserNote(id, { body: empty ? '' : html }, revision);
        from.revision = saved.revision;
        if (empty && await discardEmptyNote(id)) {
          delete slotIds.current[key];
          from.revision = undefined;
          setNotes((prev) => prev.filter((n) => n.id !== id));
        } else {
          upsert(saved);
        }
      } else if (!isEmptyHtml(html)) {
        const created = await createUserNote({ title: '', body: html, anchor: from.anchor });
        slotIds.current[key] = created.id;
        from.revision = created.revision;
        upsert(created);
      }
      from.failed = false;
      if (from.html === html) from.html = null; // nothing typed since
    };
    const next = (chains.current[key] || Promise.resolve()).then(run);
    chains.current[key] = next.catch(() => {});
    next
      .then(() => { if (!from.conflict) setStatus('saved'); })
      .catch((e) => {
        if (e instanceof NoteConflictError) {
          from.conflict = e.latest;
          if (!mounted.current) { saveCopy(from).catch(() => {}); return; }
          setStatus(null);
          setConflicts((c) => ({ ...c, [key]: e.latest }));
          return;
        }
        from.failed = true;
        setStatus('error');
        setError(/book_id|verse_from|column/i.test(e.message) ? s.migrationNeeded : e.message || s.saveError);
      });
  }

  function flush() {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    const { run } = pending.current;
    pending.current = null;
    run();
  }

  function onChange(html) {
    if (pending.current) clearTimeout(pending.current.timer);
    const from = session.current;
    from.html = html;
    from.anchor = anchor;
    const run = () => persist(from);
    pending.current = { run, timer: setTimeout(() => { pending.current = null; run(); }, SAVE_DELAY) };
  }

  // Opening a slot: carry on with its unsaved text if there is any. Leaving it
  // (or closing the panel) saves right away.
  useEffect(() => {
    if (sessions.get(slotKey)?.html == null) {
      sessions.set(slotKey, { key: slotKey, revision: activeNote?.revision, html: null, conflict: null });
    }
    session.current = sessions.get(slotKey);
    return flush;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotKey, reloads, notesReady]);

  // My text as a note of its own (not tied to the pasuk, where theirs stays).
  async function saveCopy({ html, conflict }) {
    if (isEmptyHtml(html)) return;
    const name = conflict.title || anchorRef(conflict, language) || s.myNote;
    await createUserNote({ title: shareStrings(language).copyOf(name), body: html });
  }

  // The panel closed: keep both versions of anything still unanswered, and
  // try failed saves once more.
  const onClose = useRef(null);
  useEffect(() => {
    onClose.current = () => {
      for (const from of sessions.values()) {
        if (from.conflict) saveCopy(from).catch(() => {});
        else if (from.failed) persist(from);
      }
    };
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onClose.current();
    };
  }, []);

  useUnsavedWarning(() => [...sessions.values()].some((from) => from.html !== null));

  function loadTheirs(from = session.current) {
    if (from === session.current && pending.current) {
      clearTimeout(pending.current.timer);
      pending.current = null;
    }
    sessions.delete(from.key);
    upsert(from.conflict);
    setConflicts((c) => ({ ...c, [from.key]: undefined }));
    setReloads((n) => n + 1);
  }

  async function keepCopy() {
    const from = session.current;
    setCopying(true);
    try {
      await saveCopy(from);
      loadTheirs(from);
    } catch (e) {
      setStatus('error');
      setError(e.message || s.saveError);
    }
    setCopying(false);
  }

  async function continueNote() {
    flush();
    try {
      upsert(await updateUserNote(prevNote.id, { verse_to: verse }));
    } catch (e) {
      setStatus('error');
      setError(e.message || s.saveError);
    }
  }

  async function endBefore() {
    flush();
    try {
      upsert(await updateUserNote(passukNote.id, { verse_to: verse - 1 }));
      setSeparateAt(verse);
    } catch (e) {
      setStatus('error');
      setError(e.message || s.saveError);
    }
  }

  const label = (from, to) => `${bookLabel(book.id, readerLanguage)} ${chapter}:${to && to > from ? `${from}–${to}` : from}`;

  function quote(text, from = verse, to = null, range = null) {
    if (!editor) return;
    editor.chain().focus().insertPassukQuote({
      bookId: book.id, chapter, verse: from, verseTo: to && to > from ? to : null,
      label: label(from, to), text, lang: readerLanguage, color,
      start: range?.start ?? null, end: range?.end ?? null,
    }, { atEnd: true }).run();
  }

  function askQuestion(from = verse, to = null) {
    if (!editor) return;
    editor.chain().focus().insertCallout({ kind: 'question', ref: label(from, to) }, '', { atEnd: true }).run();
  }

  // Actions started from a text selection in the reader ("Highlight & quote",
  // "Question on this"). Wait until the right pasuk's editor is ready.
  useEffect(() => {
    if (!pendingAction || !editor || pendingAction.verse !== verse) return;
    const { type, text, verse: from, verseTo, range } = pendingAction;
    quote(text, from, verseTo, range);
    if (type === 'question') askQuestion(from, verseTo);
    onActionDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAction, editor, verse]);

  if (!user) {
    return (
      <section className={styles.section}>
        <h3 className={styles.title}><EditIcon /> {s.myNote}</h3>
        <p className={styles.muted}>{s.loginToNote}</p>
        <Link className={styles.loginBtn} to="/login">{s.login}</Link>
      </section>
    );
  }

  const ref = anchorRef(activeNote, language);

  return (
    <section className={styles.section} id="passuk-notes">
      <div className={styles.headRow}>
        <h3 className={styles.title}><EditIcon /> {s.myNote}</h3>
        <span className={styles.status} aria-live="polite">
          {status === 'saving' ? s.saving : status === 'saved' ? <><CheckIcon /> {s.saved}</> : ''}
        </span>
      </div>

      <div className={styles.scopeToggle} role="tablist">
        {[['passuk', s.thisPassuk], ['perek', s.wholePerek]].map(([id, text]) => (
          <button
            key={id}
            role="tab"
            aria-selected={scope === id}
            className={`${styles.scopeBtn} ${scope === id ? styles.scopeActive : ''}`}
            onClick={() => { flush(); setScope(id); }}
          >
            {text}
          </button>
        ))}
      </div>

      {notesError && <p className={styles.error}>{s.migrationNeeded}</p>}

      {scope === 'passuk' && prevNote ? (
        <div className={styles.continueBox}>
          <button className={styles.continueBtn} onClick={continueNote}>
            <ContinueIcon /> {s.continueFrom(anchorRef(prevNote, language))}
          </button>
          <p className={styles.muted}>{s.continueHint}</p>
          <button className={styles.linkBtn} onClick={() => setSeparateAt(verse)}>{s.newPassukNote}</button>
        </div>
      ) : (
        <>
          <div className={styles.actions}>
            <button className={styles.actionBtn} onClick={() => quote(verseText)} disabled={!editor}>
              <QuoteIcon /> {s.quotePassuk}
            </button>
            <span className={styles.colors}>
              {PASSUK_COLORS.map((c) => (
                <button
                  key={c}
                  className={`${styles.dot} ${styles[`dot_${c}`]} ${color === c ? styles.dotActive : ''}`}
                  onClick={() => setColor(c)}
                  aria-label={`${s.highlight}: ${c}`}
                  title={s.highlight}
                />
              ))}
            </span>
            <button className={styles.actionBtn} onClick={() => askQuestion()} disabled={!editor}>
              <QuestionIcon /> {s.askQuestion}
            </button>
          </div>

          {ref && scope === 'passuk' && passukNote.verse_to > passukNote.verse_from && (
            <p className={styles.rangeNote}>
              <span dir="ltr">{ref}</span>
              {verse === passukNote.verse_to && (
                <button className={styles.linkBtn} onClick={endBefore}>
                  {s.endHere(label(verse - 1))}
                </button>
              )}
            </p>
          )}

          {/* Not before the notes load: typing would start a second note. */}
          {notesReady && <Suspense fallback={null}>
          <RichNoteEditor
            key={`${slotKey}:${reloads}`}
            content={sessions.get(slotKey)?.html ?? activeNote?.body ?? ''}
            onChange={onChange}
            language={language}
            placeholder={scope === 'perek' ? s.perekPh : s.passukPh}
            onReady={setEditor}
            compact
          />
          </Suspense>}
        </>
      )}

      {conflicts[slotKey] && (
        <ConflictNotice language={language} onLoadTheirs={() => loadTheirs()} onKeepCopy={keepCopy} busy={copying} />
      )}
      {status === 'error' && <p className={styles.error}>{error}</p>}

      {activeNote && (
        <Link className={styles.openLink} to={`/notes?tab=mine&note=${activeNote.id}`}>
          {s.openInMyNotes} <ArrowRightIcon />
        </Link>
      )}
    </section>
  );
}
