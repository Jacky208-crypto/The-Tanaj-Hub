import { Link } from 'react-router-dom';
import { anchorRef, readerLink } from './noteUtils';
import { BookIcon } from './icons';
import styles from './Sharing.module.css';

// The pasuk or perek a note is about, linked to the reader. Nothing for
// free-standing notes.
export function NoteAnchor({ note, language, link = true }) {
  const ref = anchorRef(note, language);
  if (!ref) return null;
  const label = <><BookIcon size={14} /> <span dir="ltr">{ref}</span></>;
  return link ? <Link to={readerLink(note.book_id, note.chapter, note.verse_from)}>{label}</Link> : <span>{label}</span>;
}

export function NotePageShell({ language, children }) {
  return (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      {children}
    </div>
  );
}
