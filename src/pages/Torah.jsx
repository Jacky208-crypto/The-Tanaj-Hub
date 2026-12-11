import { useNavigate } from 'react-router-dom';
import { torahBooks, bookLabel } from '../data/books';
import { useLanguage } from '../context/LanguageContext';
import styles from './SectionPage.module.css';

export default function Torah() {
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t('torah.title')}</h1>
      <p className={styles.subtext}>{t('torah.subtext')}</p>
      <div className={styles.btnGroup}>
        {torahBooks.map((book) => (
          <button key={book.id} className="nav-btn" onClick={() => navigate(`/book/${book.id}`)}>
            {bookLabel(book.id, language)}
          </button>
        ))}
      </div>
      <button className="nav-btn" style={{ marginTop: 30, backgroundColor: 'var(--text-muted)' }} onClick={() => navigate('/')}>
        {t('nav.home')}
      </button>
    </div>
  );
}
