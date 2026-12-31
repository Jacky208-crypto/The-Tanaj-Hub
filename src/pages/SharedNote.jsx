import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { addNoteComment, deleteNoteComment, getSharedNote } from '../lib/noteSharing';
import { usePageTitle } from '../lib/pageTitle';
import { RichNoteView } from '../components/notes/RichNoteEditor';
import SharedNoteEditor from '../components/notes/SharedNoteEditor';
import NoteComments from '../components/notes/NoteComments';
import { NoteAnchor, NotePageShell } from '../components/notes/NoteMeta';
import { anchorTitle } from '../components/notes/noteUtils';
import { noteStrings } from '../components/notes/noteStrings';
import { shareError, shareStrings } from '../components/notes/shareStrings';
import { EditIcon } from '../components/notes/icons';
import styles from '../components/notes/Sharing.module.css';

// A note someone shared: /shared/<token> from a link, /shared/note/<id> for
// people invited by email. The database decides what this visitor may do.
export default function SharedNote() {
  const { token, noteId } = useParams();
  const { user, loading } = useAuth();
  if (loading) return null;
  // Logging in or opening another link starts over.
  return <SharedNoteView key={`${token || noteId}:${user?.id || ''}`} token={token} noteId={noteId} user={user} />;
}

function SharedNoteView({ token, noteId, user }) {
  const { language } = useLanguage();
  const s = shareStrings(language);
  const [note, setNote] = useState(undefined); // undefined = loading, null = nothing to show
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let active = true;
    getSharedNote({ token, noteId })
      .then((row) => { if (active) setNote(row); })
      .catch((e) => {
        if (!active) return;
        // A mistyped link isn't a valid id at all: same as "not found".
        if (/uuid/i.test(e.message)) setNote(null);
        else setError(shareError(e, shareStrings(language)));
      });
    return () => { active = false; };
  }, [token, noteId, attempt, language]);

  const title = note && (note.title || anchorTitle(note, noteStrings(language), language) || s.untitled);
  usePageTitle(title || null);
  const loginState = { from: window.location.pathname };

  if (!note) {
    return (
      <NotePageShell language={language}>
        <div className={`${styles.card} ${styles.center}`}>
          {error ? (
            <>
              <p className={styles.error} role="alert">{error}</p>
              <button className={styles.secondary} onClick={() => { setError(''); setAttempt((n) => n + 1); }}>{s.retry}</button>
            </>
          ) : note === undefined ? <p>{s.loading}</p> : (
            <>
              <p>{s.notFound}</p>
              {!user && (
                <>
                  <p className={styles.hint}>{s.notFoundLogin}</p>
                  <p><Link className={styles.primary} to="/login" state={loginState}>{s.login}</Link></p>
                </>
              )}
            </>
          )}
        </div>
      </NotePageShell>
    );
  }

  const canEdit = note.access === 'owner' || note.access === 'edit';
  const canComment = canEdit || note.access === 'comment';
  const loginOffer = user ? null : { comment: s.loginToComment, edit: s.loginToEdit }[note.link_permission];

  return (
    <NotePageShell language={language}>
      <article className={styles.card}>
        <div className={styles.noteHead}>
          <div>
            <h1 className={styles.noteTitle} dir="auto">{title}</h1>
            <div className={styles.meta}>
              <span>{s.by(note.owner_name || s.someone)}</span>
              <NoteAnchor note={note} language={language} />
              {note.last_editor_name && <span>{s.lastEdited(note.last_editor_name)}</span>}
            </div>
          </div>
          {canEdit && !editing && (
            <button type="button" className={styles.secondary} onClick={() => setEditing(true)}><EditIcon /> {s.edit}</button>
          )}
        </div>
        {editing ? (
          <SharedNoteEditor
            note={note} token={token} language={language}
            onSaved={(saved) => setNote((n) => ({ ...n, ...saved }))}
            onDone={() => { setEditing(false); setAttempt((n) => n + 1); }}
          />
        ) : <RichNoteView content={note.body} language={language} />}
        {loginOffer && (
          <p className={styles.hint}>{loginOffer} <Link to="/login" state={loginState}>{s.login}</Link></p>
        )}
      </article>
      <NoteComments
        comments={note.comments} language={language} canComment={canComment} nameless={s.someone}
        onAdd={(text) => addNoteComment(note.id, token, text)} onDelete={deleteNoteComment}
        setComments={(update) => setNote((n) => ({ ...n, comments: update(n.comments) }))}
      />
    </NotePageShell>
  );
}
