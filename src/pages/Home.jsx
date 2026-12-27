import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import LanguageSwitcher from '../components/LanguageSwitcher';
import ThemeSwitcher from '../components/ThemeSwitcher';
import HomeLogo from '../components/HomeLogo';
import ClassStrip from '../components/ClassStrip';
import { getStudentClasses } from '../lib/supabaseClient';
import styles from './Home.module.css';

export default function Home() {
  const navigate = useNavigate();
  const { user, signOut, loading, isAdmin, isTeacher, teacherChecked, isAnonymous } = useAuth();

  // A class account has no email or password: logging out loses it for good.
  const handleSignOut = () => {
    if (isAnonymous && !window.confirm(t('classes.anonLogoutWarning'))) return;
    signOut();
  };
  const { t } = useLanguage();

  // The classes this account is a student in: { userId, classes }, where null
  // classes means they couldn't be loaded.
  const [joined, setJoined] = useState(null);
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    getStudentClasses()
      .then((list) => list.map((m) => m.classes))
      .catch(() => null)
      .then((classes) => { if (active) setJoined({ userId, classes }); });
    return () => { active = false; };
  }, [userId]);
  const mine = userId && joined?.userId === userId ? joined : null;
  const noClass = teacherChecked && !isTeacher && mine?.classes?.length === 0;

  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <div className={styles.topBarLeft}>
          <HomeLogo />
          <LanguageSwitcher />
          <ThemeSwitcher />
        </div>

        <div className={styles.authBar}>
          {loading ? null : user ? (
            <>
              {isAdmin && (
                <button className={styles.adminBtn} onClick={() => navigate('/admin')} title={t('home.admin')}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                  {t('home.admin')}
                </button>
              )}
              {noClass && (
                <button className={styles.adminBtn} onClick={() => navigate('/join')}>
                  {t('classes.joinCta')}
                </button>
              )}
              <button className={styles.welcome} onClick={() => navigate('/account')} title={t('account.title')}>
                {t('home.greeting', { name: user.user_metadata?.name || user.email || t('classes.guestName') })}
              </button>
              <button className={styles.authBtn} onClick={handleSignOut}>{t('home.logOut')}</button>
            </>
          ) : (
            <>
              <button className={styles.adminBtn} onClick={() => navigate('/join')}>
                {t('classes.joinCta')}
              </button>
              <button className={styles.authBtn} onClick={() => navigate('/login')}>
                {t('home.logIn')}
              </button>
              <button
                className={styles.authBtn}
                onClick={() => navigate('/login', { state: { mode: 'signup' } })}
              >
                {t('home.signUp')}
              </button>
            </>
          )}
        </div>
      </div>

      <header className={styles.header}>
        <h1 className={styles.title}>The Tanaj Study Hub</h1>
        <p className={styles.subtext}>{t('home.subtitle')}</p>
      </header>

      {user && <ClassStrip key={userId} isTeacher={isTeacher} joined={mine} />}

      <div className={styles.cards}>
        <div className={styles.featured}>
          <div className={styles.card}>
            <h2 className={styles.cardTitle}>{t('home.studyTexts')}</h2>
            <p className={styles.cardText}>{t('home.studyTextsDesc')}</p>
            <div className={styles.btnRow}>
              <button className={styles.cardBtn} onClick={() => navigate('/torah')}>{t('torah.title')}</button>
              <button className={styles.cardBtn} onClick={() => navigate('/neviim')}>{t('neviim.title')}</button>
              <button className={styles.cardBtn} onClick={() => navigate('/ketuvim')}>{t('ketuvim.title')}</button>
            </div>
          </div>
        </div>

        <div className={styles.grid}>
          {[
            ['home.practiceQuestions', 'home.practiceDesc', 'home.practiceBtn', '/quiz'],
            ['home.helpfulNotes', 'home.notesDesc', 'home.notesBtn', '/notes'],
            ['home.tanajSearch', 'home.searchDesc', 'home.searchBtn', '/search'],
            ['home.biblicalMap', 'home.mapDesc', 'home.mapBtn', '/map'],
          ].map(([title, desc, btn, path]) => (
            <div className={styles.card} key={path}>
              <h2 className={styles.cardTitle}>{t(title)}</h2>
              <p className={styles.cardText}>{t(desc)}</p>
              <div className={styles.btnRow}>
                <button className={styles.cardBtn} onClick={() => navigate(path)}>{t(btn)}</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className={styles.schoolsCta}>
        {t('home.schoolsCta')}{' '}
        <Link to="/schools">{t('home.schoolsCtaLink')}</Link>
      </p>

      <footer className={styles.footer}>
        <p>{t('home.footer')}</p>
        <p className={styles.footerLinks}>
          <Link to="/privacy">{t('home.privacyLink')}</Link>
          {' · '}
          <Link to="/schools">{t('home.schoolsLink')}</Link>
        </p>
      </footer>
    </div>

  );
}
