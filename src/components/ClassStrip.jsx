import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { getMyAssignmentAttempts, getMyResponses } from '../lib/supabaseClient';
import { countToDo } from '../lib/assignments';
import styles from './ClassStrip.module.css';

// Under the homepage title, for anyone logged in: "Your classroom" (teachers)
// and "Your classes", the classes they're a student in. A teacher can have
// both. With no class yet, the second row leads straight to joining one.
//   joined  null while loading, else { classes }; null classes = couldn't load
export default function ClassStrip({ isTeacher, joined }) {
  const { language, t } = useLanguage();
  const [work, setWork] = useState(null); // { attempts, responses }
  const classes = joined?.classes;
  const inClass = Boolean(classes?.length);

  useEffect(() => {
    if (!inClass) return undefined;
    let active = true;
    Promise.all([getMyAssignmentAttempts(), getMyResponses()])
      .then(([attempts, responses]) => { if (active) setWork({ attempts, responses }); })
      .catch(() => {}); // the strip still works without the count
    return () => { active = false; };
  }, [inClass]);

  // If the classes couldn't load, "Your classes" is still the way in.
  const noClass = classes?.length === 0;
  if (!isTeacher && !joined) return null;

  const toDo = work && inClass
    ? classes.reduce((n, c) => n + countToDo(c.assignments, work.attempts, work.responses), 0)
    : null;

  return (
    <nav className={styles.strip} aria-label={t('classes.navClasses')} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      {isTeacher && (
        <div className={styles.row}>
          <span className={styles.name}>{t('classes.stripTeacher')}</span>
          <Link className={styles.open} to="/teach">{t('classes.navTeach')}</Link>
        </div>
      )}
      {joined && (
        <div className={styles.row}>
          <span className={styles.text}>
            <span className={styles.name}>{t('classes.navClasses')}</span>
            {toDo !== null && (
              <span className={styles.meta}>{toDo ? t('classes.toDoCount', { n: toDo }) : t('classes.allDone')}</span>
            )}
          </span>
          {noClass
            ? <Link className={styles.open} to="/join">{t('classes.joinCta')}</Link>
            : <Link className={styles.open} to="/my-classes">{t('classes.stripOpen')}</Link>}
        </div>
      )}
    </nav>
  );
}
