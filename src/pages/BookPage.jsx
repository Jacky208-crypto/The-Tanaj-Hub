import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { getBookById, bookLabel } from '../data/books';
import ChapterReader from '../components/ChapterReader';
import { useLanguage } from '../context/LanguageContext';
import styles from './BookPage.module.css';

export default function BookPage() {
  const { bookId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, language } = useLanguage();
  const book = getBookById(bookId);
  const chapterParam = Number(searchParams.get('chapter'));
  const initialChapter =
    book && chapterParam >= 1 && chapterParam <= book.chapters ? chapterParam : null;
  const initialParasha = searchParams.get('parasha');
  const verseParam = Number(searchParams.get('verse'));
  const initialVerse = verseParam >= 1 ? verseParam : null;
  const langParam = searchParams.get('lang');
  const initialLanguage = ['hebrew', 'english', 'spanish'].includes(langParam) ? langParam : null;
  const initialMidrash = searchParams.get('midrash');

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
      <ChapterReader book={book} initialChapter={initialChapter} initialParasha={initialParasha} initialVerse={initialVerse} initialLanguage={initialLanguage} initialMidrash={initialMidrash} />
    </div>
  );
}
