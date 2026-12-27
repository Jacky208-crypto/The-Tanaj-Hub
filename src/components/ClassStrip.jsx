import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { getMyAssignmentAttempts, getMyResponses } from '../lib/supabaseClient';
import { countToDo } from '../lib/assignments';
import styles from './ClassStrip.module.css';

// Under the homepage title: the way into Teach (teachers) and into my classes
// (students, with what's left to do). Nothing for anyone else.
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

  // If the classes couldn't load, a student still needs a way in.
  const showClasses = inClass || Boolean(joined && !classes && !isTeacher);
  if (!isTeacher && !showClasses) return null;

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
      {showClasses && (
        <div className={styles.row}>
          <span className={styles.text}>
            <bdi className={styles.name}>{classes?.length === 1 ? classes[0].name : t('classes.navClasses')}</bdi>
            {toDo !== null && (
              <span className={styles.meta}>{toDo ? t('classes.toDoCount', { n: toDo }) : t('classes.allDone')}</span>
            )}
          </span>
          <Link className={styles.open} to="/my-classes">{t('classes.stripOpen')}</Link>
        </div>
      )}
    </nav>
  );
}
