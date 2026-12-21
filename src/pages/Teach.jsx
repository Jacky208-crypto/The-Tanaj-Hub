import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { createClass, getTeacherClasses, listSets } from '../lib/supabaseClient';
import { usePageTitle } from '../lib/pageTitle';
import styles from './Classes.module.css';

// Teacher home: my classes (each opens its own page) and my library.
// Teachers are added by email in /admin → Teachers.
export default function Teach() {
  const navigate = useNavigate();
  const { user, loading, isTeacher, teacherChecked } = useAuth();
  const { language, t } = useLanguage();
  usePageTitle(t('classes.teachTitle'));
  const [classes, setClasses] = useState(null);
  const [sets, setSets] = useState([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Errors clear on success, not up front: load() runs inside an effect.
  const load = useCallback(() => {
    Promise.all([getTeacherClasses(), listSets().catch(() => [])])
      .then(([c, ss]) => { setClasses(c); setSets(ss || []); setError(''); })
      .catch(() => setError(t('classes.errGeneric')));
  }, [t]);

  useEffect(() => { if (isTeacher) load(); }, [isTeacher, load]);

  if (!loading && !user) return <Navigate to="/login" state={{ from: '/teach' }} replace />;

  async function handleCreate(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const created = await createClass(name.trim());
      setName('');
      const id = created?.id ?? created;
      if (typeof id === 'string') navigate(`/teach/${id}?tab=students`);
      else load();
    } catch {
      setError(t('classes.errGeneric'));
    } finally {
      setBusy(false);
    }
  }

  const steps = t('classes.howSteps');
  const now = new Date();
  // Assignments still open (no due date, or not due yet).
  const openCount = (cls) => (cls.assignments || []).filter((a) => !a.due_at || new Date(a.due_at) >= now).length;

  return (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <div className={styles.inner}>
        <button className={styles.back} onClick={() => navigate('/')}>{t('nav.home')}</button>
        <h1 className={styles.title}>{t('classes.teachTitle')}</h1>

        {teacherChecked && !isTeacher && (
          <div className={styles.card}>
            <p className={styles.empty}>
              {t('classes.notTeacher')} <Link to="/schools">{t('home.schoolsLink')}</Link>
            </p>
          </div>
        )}

        {isTeacher && (
          <>
            {classes && (
              <details className={styles.howTo} open={classes.length === 0}>
                <summary>{t('classes.howTitle')}</summary>
                <ol>
                  {steps.map((s) => <li key={s}>{s}</li>)}
                </ol>
              </details>
            )}

            <p className={styles.sectionLabel}>{t('classes.myClasses')}</p>
            {classes === null && !error && <p className={styles.empty}>{t('content.loading')}</p>}
            {classes?.length > 0 && (
              <div className={styles.classList}>
                {classes.map((cls) => {
                  const n = (cls.class_members || []).length;
                  const open = openCount(cls);
                  return (
                    <button key={cls.id} type="button" className={styles.classTile} onClick={() => navigate(`/teach/${cls.id}`)}>
                      <span className={styles.classTileName}>{cls.name}</span>
                      <span className={styles.meta}>
                        {t('classes.students', { n })} · {t('classes.openAssignments', { n: open })}
                      </span>
                      <span className={styles.meta}>{t('classes.codeLabel')} <strong dir="ltr">{cls.join_code}</strong></span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className={styles.card} style={{ marginTop: 12 }}>
              <form className={styles.row} onSubmit={handleCreate}>
                <label className={styles.label}>
                  {t('classes.createLabel')}
                  <input
                    className={styles.input}
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('classes.createPlaceholder')}
                  />
                </label>
                <button className={styles.primary} type="submit" disabled={busy || !name.trim()}>
                  {t('classes.createBtn')}
                </button>
              </form>
              {error && <div className={styles.error} style={{ marginTop: 10 }}>{error}</div>}
              {classes?.length === 0 && <p className={styles.hint}>{t('classes.noClasses')}</p>}
            </div>

            <p className={styles.sectionLabel}>{t('library.title')}</p>
            <button type="button" className={styles.classTile} onClick={() => navigate('/teach/library')}>
              <span className={styles.classTileName}>{t('library.title')}</span>
              <span className={styles.meta}>
                {t('library.tileSummary', {
                  tests: sets.filter((s) => s.kind === 'test').length,
                  quizzes: sets.filter((s) => s.kind === 'quiz').length,
                })}
              </span>
              <span className={styles.meta}>{t('library.tileHint')}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
