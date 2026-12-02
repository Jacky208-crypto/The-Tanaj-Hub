import { Link, useLocation } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import styles from './HomeLogo.module.css';

// The book-and-crown logo. Clicking it always goes back to the homepage.
export default function HomeLogo() {
  const { isDark } = useTheme();
  const { t } = useLanguage();
  const src = isDark ? '/brand/tanaj-hub-icon-dark-512.png' : '/brand/tanaj-hub-icon-512.png';
  return (
    <Link to="/" className={styles.logo} aria-label={t('home.logoLabel')} title={t('home.logoLabel')}>
      <img src={src} alt="" width="36" height="36" />
    </Link>
  );
}

// The logo floats in the top-left corner of the inner pages (it doesn't take a
// line of its own). Same size and spot as the logo in the homepage's top bar.
const PAGES_WITH_BAR = ['/schools', '/torah', '/neviim', '/ketuvim', '/book/', '/quiz', '/search', '/map', '/notes', '/summaries'];

export function LogoBar() {
  const { pathname } = useLocation();
  if (!PAGES_WITH_BAR.some((p) => pathname === p || (p.endsWith('/') && pathname.startsWith(p)))) return null;
  return (
    <div className={styles.bar}>
      <HomeLogo />
    </div>
  );
}
