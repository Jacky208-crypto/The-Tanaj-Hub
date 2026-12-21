import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  addAssignment, countSetAssignments, deleteSet, getTeacherClasses, listSets, saveSet,
} from '../lib/supabaseClient';
import { ownQuestion, setQuiz, setSize } from '../lib/library';
import { ClassQuestions } from '../components/teach/ClassParts';
import { usePageTitle } from '../lib/pageTitle';
import QuizPlayer from '../components/QuizPlayer';
import styles from './Classes.module.css';

// A due date picked as YYYY-MM-DD means "by the end of that day" locally.
function endOfDay(dateText) {
  if (!dateText) return null;
  const [y, m, d] = dateText.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59).toISOString();
}

// "Assign to class…": pick a class and a due date.
function AssignBox({ set, classes, onDone, onCancel }) {
  const { t } = useLanguage();
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [due, setDue] = useState('');
  const [retries, setRetries] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    if (!classId) return;
    setBusy(true);
    setError('');
    try {
      await addAssignment({ classId, kind: set.kind, setId: set.id, dueAt: endOfDay(due), allowRetries: retries });
      onDone(classes.find((c) => c.id === classId)?.name);
    } catch {
      setError(t('classes.errGeneric'));
    } finally {
      setBusy(false);
    }
  }

  if (!classes.length) return <p className={styles.hint}>{t('library.noClasses')}</p>;
  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.row}>
        <label className={styles.label}>
          {t('library.toClass')}
          <select className={styles.input} value={classId} onChange={(e) => setClassId(e.target.value)}>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className={styles.label}>
          {t('classes.dueDate')}
          <input className={styles.input} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </label>
      </div>
      <label className={styles.check}>
        <input type="checkbox" checked={retries} onChange={(e) => setRetries(e.target.checked)} />
        {t('classes.allowRetries')}
      </label>
      {error && <div className={styles.error}>{error}</div>}
      <div className={styles.buttonRow}>
        <button className={styles.primary} type="submit" disabled={busy || !classId}>{t('classes.assignBtn')}</button>
        <button className={styles.secondary} type="button" onClick={onCancel}>{t('library.cancel')}</button>
      </div>
    </form>
  );
}

// A teacher's saved quizzes and tests (and their co-teachers'): build, edit,
// copy, preview, print, and assign them to a class.
export default function TeachLibrary() {
  const navigate = useNavigate();
  const { user, loading, isTeacher, teacherChecked } = useAuth();
  const { language, t } = useLanguage();
  usePageTitle(t('library.title'));
  const [sets, setSets] = useState(null);
  const [classes, setClasses] = useState([]);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState(null); // set id
  const [notice, setNotice] = useState('');
  const [playing, setPlaying] = useState(null); // a quiz being previewed

  const load = useCallback(() => {
    Promise.all([listSets(), getTeacherClasses()])
      .then(([s, c]) => { setSets(s); setClasses(c || []); setError(''); })
      .catch(() => setError(t('classes.errGeneric')));
  }, [t]);

  useEffect(() => { if (isTeacher) load(); }, [isTeacher, load]);

  if (!loading && !user) return <Navigate to="/login" state={{ from: '/teach/library' }} replace />;
  if (playing) return <QuizPlayer quiz={playing} onBack={() => setPlaying(null)} />;

  const run = async (fn) => {
    setError('');
    setNotice('');
    try { await fn(); load(); } catch { setError(t('classes.errGeneric')); }
  };

  const copy = (set) => run(async () => {
    const { id: _id, owner_id: _owner, created_at: _c, updated_at: _u, ...rest } = set;
    await saveSet({ ...rest, title: t('library.copyOf', { title: set.title }).slice(0, 120) });
  });

  const remove = async (set) => {
    let n = 0;
    try { n = await countSetAssignments(set.id); } catch { /* ask anyway */ }
    const message = n ? t('library.deleteAssignedConfirm', { n }) : t('library.deleteConfirm');
    if (window.confirm(message)) run(() => deleteSet(set.id));
  };

  // A class's old question bank becomes a library quiz (all its questions).
  const convertBank = (cls) => run(async () => {
    const lang = cls.language || language;
    const own = (cls.class_questions || []).map((q) => ownQuestion(
      { type: 'mc', question: q.question, options: q.options, correct: q.correct_index }, lang,
    ));
    const row = await saveSet({
      kind: 'quiz', title: t('library.bankQuizTitle', { name: cls.name }).slice(0, 120), language: lang,
      draw: 'fixed', sources: [], own_questions: own, items: own.map((q) => ({ ...q, own: true })),
    });
    setNotice(t('library.converted', { title: row.title }));
  });
  const banks = classes.filter((c) => (c.class_questions || []).length > 0);

  const preview = (set) => (set.kind === 'test'
    ? navigate(`/tests/custom/${set.id}?langs=${set.language}`)
    : setPlaying(setQuiz(set)));

  const section = (kind) => {
    const list = (sets || []).filter((s) => s.kind === kind);
    return (
      <div className={styles.card}>
        <div className={styles.cardHead}>
          <span className={styles.cardTitle}>{t(kind === 'test' ? 'library.tests' : 'library.quizzes')}</span>
          <button className={styles.primary} onClick={() => navigate(`/teach/library/new?kind=${kind}`)}>
            {t(kind === 'test' ? 'library.newTest' : 'library.newQuiz')}
          </button>
        </div>
        {sets && list.length === 0 && (
          <p className={styles.empty}>{t(kind === 'test' ? 'library.noTests' : 'library.noQuizzes')}</p>
        )}
        {list.length > 0 && (
          <ul className={styles.list}>
            {list.map((set) => {
              const mine = set.owner_id === user?.id;
              return (
                <li key={set.id} className={styles.item} style={{ flexWrap: 'wrap' }}>
                  <div className={styles.itemMain}>
                    <div className={styles.clamp}>{set.title}</div>
                    <div className={styles.meta}>
                      {[
                        t('tests.questions', { n: setSize(set) }),
                        t(set.draw === 'fixed' ? 'library.drawFixedShort' : 'library.drawRandomShort'),
                        kind === 'test' && (set.minutes ? t('tests.minutes', { n: set.minutes }) : t('tests.untimed')),
                        !mine && t('library.byCoTeacher'),
                      ].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className={styles.rowActions}>
                    <button className={styles.textBtn} onClick={() => { setAssigning(assigning === set.id ? null : set.id); setNotice(''); }}>
                      {t('library.assign')}
                    </button>
                    <button className={styles.textBtn} onClick={() => preview(set)}>{t('library.preview')}</button>
                    {kind === 'test' && (
                      <button className={styles.textBtn} onClick={() => navigate(`/tests/custom/${set.id}/print?langs=${set.language}`)}>
                        {t('tests.print')}
                      </button>
                    )}
                    {mine && (
                      <button className={styles.textBtn} onClick={() => navigate(`/teach/library/${set.id}`)}>{t('library.edit')}</button>
                    )}
                    <button className={styles.textBtn} onClick={() => copy(set)}>{t('library.copy')}</button>
                    {mine && (
                      <button className={`${styles.textBtn} ${styles.danger}`} onClick={() => remove(set)}>{t('classes.delete')}</button>
                    )}
                  </div>
                  {assigning === set.id && (
                    <div style={{ flexBasis: '100%', marginTop: 10 }}>
                      <AssignBox
                        set={set}
                        classes={classes}
                        onCancel={() => setAssigning(null)}
                        onDone={(name) => { setAssigning(null); setNotice(t('library.assigned', { title: set.title, name })); }}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  return (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <div className={styles.inner}>
        <button className={styles.back} onClick={() => navigate('/teach')}>{t('library.backToTeach')}</button>
        <h1 className={styles.title}>{t('library.title')}</h1>
        <p className={styles.sub}>{t('library.lead')}</p>

        {teacherChecked && !isTeacher && (
          <div className={styles.card}>
            <p className={styles.empty}>
              {t('classes.notTeacher')} <Link to="/schools">{t('home.schoolsLink')}</Link>
            </p>
          </div>
        )}

        {isTeacher && (
          <>
            {notice && <p className={styles.hint} role="status">{notice}</p>}
            {error && <div className={styles.error}>{error}</div>}
            {section('test')}
            {section('quiz')}
            {banks.length > 0 && (
              <div className={styles.card}>
                <div className={styles.cardHead}>
                  <span className={styles.cardTitle}>{t('library.banksTitle')}</span>
                </div>
                <p className={styles.hint}>{t('library.banksHint')}</p>
                {banks.map((cls) => (
                  <div key={cls.id}>
                    <div className={styles.kindHead} style={{ marginTop: 12 }}>
                      <strong>{cls.name}</strong>
                      <button className={styles.secondary} onClick={() => convertBank(cls)}>{t('library.convertBank')}</button>
                    </div>
                    <ClassQuestions cls={cls} onChange={load} />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
