import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { getBookById, bookLabel } from '../data/books';
import { MIDRASH_PREFIX, sourceFromSegment } from '../lib/readerUrl';
import ChapterReader from '../components/ChapterReader';
import { useLanguage } from '../context/LanguageContext';
import styles from './BookPage.module.css';

// The address says what to open (lib/readerUrl.js). Links from before the
// perek and pasuk were part of the path (?chapter=3&verse=5) still work.
export default function BookPage() {
  const { bookId, chapter, verse, source, parashaId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, language } = useLanguage();
  const book = getBookById(bookId);
  const chapterParam = Number(chapter ?? searchParams.get('chapter'));
  const initialChapter =
    book && Number.isInteger(chapterParam) && chapterParam >= 1 && chapterParam <= book.chapters ? chapterParam : null;
  const initialParasha = parashaId || searchParams.get('parasha');
  const verseParam = Number(verse ?? searchParams.get('verse'));
  const initialVerse = Number.isInteger(verseParam) && verseParam >= 1 ? verseParam : null;
  const langParam = searchParams.get('lang');
  const initialLanguage = ['hebrew', 'english', 'spanish'].includes(langParam) ? langParam : null;
  const midrash = searchParams.get('midrash');
  const initialSource = midrash ? MIDRASH_PREFIX + midrash : sourceFromSegment(source);

  if (!book) {
    return (
      <div className={styles.notFound}>
        <p>{t('bookPage.notFound')}</p>
        <button className="nav-btn" onClick={() => navigate('/')}>{t('nav.home')}</button>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <button className="back-btn" onClick={() => navigate(-1)}>{t('nav.back')}</button>
        <h1 className={styles.title}>{bookLabel(book.id, language)}</h1>
      </div>
      <ChapterReader book={book} initialChapter={initialChapter} initialParasha={initialParasha} initialVerse={initialVerse} initialLanguage={initialLanguage} initialSource={initialSource} />
    </div>
  );
}
