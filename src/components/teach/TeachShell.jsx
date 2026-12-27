import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import styles from '../../pages/Classes.module.css';

// The page around a teacher tool: sends visitors to log in, tells accounts
// that aren't teachers, and otherwise shows the tool.
//   back   the back link (a node)      wide   use the wide column
//   print  the page is also a printed sheet (its chrome is hidden on paper)
export default function TeachShell({ back, wide = false, print = false, children }) {
  const { user, loading, isTeacher, teacherChecked } = useAuth();
  const { language, t } = useLanguage();
  const { pathname } = useLocation();
  if (!loading && !user) return <Navigate to="/login" state={{ from: pathname }} replace />;
  return (
    <div className={`${styles.page} ${print ? styles.printPage : ''}`} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <div className={`${styles.inner} ${wide ? styles.wide : ''}`}>
        <div className={print ? styles.screenOnly : undefined}>{back}</div>
        {teacherChecked && !isTeacher && (
          <div className={styles.card}>
            <p className={styles.empty}>
              {t('classes.notTeacher')} <Link to="/schools">{t('home.schoolsLink')}</Link>
            </p>
          </div>
        )}
        {isTeacher && children}
      </div>
    </div>
  );
}
