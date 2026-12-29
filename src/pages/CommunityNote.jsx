import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { getCommunityNote } from '../lib/noteSharing';
import { usePageTitle } from '../lib/pageTitle';
import { RichNoteView } from '../components/notes/RichNoteEditor';
import { NoteAnchor, NotePageShell } from '../components/notes/NoteMeta';
import { anchorRef } from '../components/notes/noteUtils';
import { shareError, shareStrings } from '../components/notes/shareStrings';
import styles from '../components/notes/Sharing.module.css';

// One approved note from the Community tab. Read-only for everyone.
export default function CommunityNote() {
  const { id } = useParams();
  return <CommunityNoteView key={id} id={id} />;
}

function CommunityNoteView({ id }) {
  const { language } = useLanguage();
  const s = shareStrings(language);
  const [note, setNote] = useState(undefined);
  const [error, setError] = useState('');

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
      <p><Link to="/notes?tab=community">{s.communityTab}</Link></p>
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
    </NotePageShell>
  );
}
