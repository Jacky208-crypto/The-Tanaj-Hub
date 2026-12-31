import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { addCommunityComment, deleteCommunityComment, getCommunityNote } from '../lib/noteSharing';
import { usePageTitle } from '../lib/pageTitle';
import { RichNoteView } from '../components/notes/RichNoteEditor';
import NoteComments from '../components/notes/NoteComments';
import AuthorPicker from '../components/notes/AuthorPicker';
import { NoteAnchor, NotePageShell } from '../components/notes/NoteMeta';
import { anchorRef } from '../components/notes/noteUtils';
import { shareError, shareStrings } from '../components/notes/shareStrings';
import styles from '../components/notes/Sharing.module.css';

// One approved note from the Community tab. Nobody can edit it here; people
// with an account can comment.
export default function CommunityNote() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  if (loading) return null;
  // Logging in or out changes which comments can be deleted.
  return <CommunityNoteView key={`${id}:${user?.id || ''}`} id={id} />;
}

function CommunityNoteView({ id }) {
  const navigate = useNavigate();
  const { user, isAnonymous } = useAuth();
  const { language } = useLanguage();
  const s = shareStrings(language);
  const [note, setNote] = useState(undefined);
  const [error, setError] = useState('');
  const [authorMode, setAuthorMode] = useState('anonymous');
  const [penName, setPenName] = useState('');

  useEffect(() => {
    let active = true;
    getCommunityNote(id)
      .then((row) => { if (active) setNote(row); })
      .catch((e) => {
        if (!active) return;
        if (/uuid/i.test(e.message)) setNote(null);
        else setError(shareError(e, shareStrings(language)));
      });
    return () => { active = false; };
  }, [id, language]);

  const title = note && (note.title || anchorRef(note, language) || s.untitled);
  usePageTitle(title || null);

  return (
    <NotePageShell language={language}>
      <button type="button" className="back-btn" onClick={() => navigate('/notes?tab=community')}>{s.backToCommunity}</button>
      <article className={styles.card}>
        {note ? (
          <>
            <div className={styles.noteHead}>
              <div>
                <h1 className={styles.noteTitle} dir="auto">{title}</h1>
                <div className={styles.meta}>
                  <span dir="auto">{note.author ? s.by(note.author) : s.anonymous}</span>
                  <NoteAnchor note={note} language={language} />
                </div>
              </div>
            </div>
            <RichNoteView content={note.body} language={language} />
          </>
        ) : <p className={styles.center}>{error || (note === undefined ? s.loading : s.notFound)}</p>}
      </article>
      {/* No list at all = the database doesn't have public comments yet. */}
      {note?.comments && (
        <NoteComments
          comments={note.comments} language={language} canComment={Boolean(user) && !isAnonymous} nameless={s.anonymous}
          setComments={(update) => setNote((n) => ({ ...n, comments: update(n.comments) }))}
          onAdd={(text) => addCommunityComment(note.id, text, authorMode, penName)}
          onDelete={deleteCommunityComment}
          options={(
            <AuthorPicker
              s={s} myName={note.my_name} mode={authorMode} onMode={setAuthorMode}
              penName={penName} onPenName={setPenName}
            />
          )}
          footer={!user ? (
            <p className={styles.hint}>{s.loginToComment} <Link to="/login" state={{ from: `/community/${id}` }}>{s.login}</Link></p>
          ) : isAnonymous ? <p className={styles.hint}>{s.errors.share_comment_account}</p> : null}
        />
      )}
    </NotePageShell>
  );
}
