import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  archiveClass, deleteAssignment, getClassResults, getLeaderboard, listSets, removeStudent, updateClass,
} from '../lib/supabaseClient';
import { getPracticeTests, getQuizzes } from '../lib/content';
import { formatDue } from '../lib/dates';
import { LANGUAGE_NAMES, assignmentSummary, assignmentTitle, isQuizKind } from '../lib/assignments';
import { usePageTitle } from '../lib/pageTitle';
import { AssignForm, Announcements, ClassTeachers } from '../components/teach/ClassParts';
import ClassResults from '../components/teach/ClassResults';
import styles from './Classes.module.css';

const TABS = ['assignments', 'announcements', 'students', 'results', 'settings'];

// One class, for its teachers: a header (join code, live game) and a tab for
// each job — assignments, announcements, students, results, settings.
export default function TeachClass() {
  const { classId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading, isTeacher, teacherChecked } = useAuth();
  const { language, t } = useLanguage();
  const [data, setData] = useState(null); // { cls, attempts, responses }
  const [quizzes, setQuizzes] = useState([]);
  const [tests, setTests] = useState([]);
  const [sets, setSets] = useState([]);
  const [board, setBoard] = useState([]);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState(null); // the rename field (null = untouched)
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'assignments';

  const load = useCallback(() => {
    Promise.all([
      getClassResults(classId), getQuizzes(), getPracticeTests().catch(() => []),
      listSets().catch(() => []), getLeaderboard(classId).catch(() => []),
    ])
      .then(([d, q, tt, ss, b]) => {
        setData(d); setQuizzes(q || []); setTests(tt || []); setSets(ss || []); setBoard(b || []); setError('');
      })
      .catch(() => setError(t('classes.errGeneric')));
  }, [classId, t]);
  useEffect(() => { if (isTeacher) load(); }, [isTeacher, load]);

  const cls = data?.cls;
  usePageTitle(cls ? cls.name : t('classes.teachTitle'));
  if (!loading && !user) return <Navigate to="/login" state={{ from: `/teach/${classId}` }} replace />;

  const setTab = (next) => setParams(next === 'assignments' ? {} : { tab: next }, { replace: true });
  const run = async (fn) => {
    setError('');
    try { await fn(); load(); } catch { setError(t('classes.errGeneric')); }
  };

  const chrome = (content) => (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <div className={`${styles.inner} ${tab === 'results' ? styles.wide : ''}`}>
        <button className={styles.back} onClick={() => navigate('/teach')}>{t('classes.backToTeach')}</button>
        {content}
      </div>
    </div>
  );
  if (teacherChecked && !isTeacher) return chrome(<p className={styles.empty}>{t('classes.notTeacher')}</p>);
  if (!cls) {
    return chrome(error
      ? <div className={styles.error}>{error}</div>
      : <p className={styles.empty}>{data === null ? t('content.loading') : t('classes.classNotFound')}</p>);
  }

  const isCreator = cls.teacher_id === user?.id;
  const joinUrl = `${window.location.origin}/join?code=${cls.join_code}`;
  const students = [...(cls.class_members || [])].sort((a, b) => a.nickname.localeCompare(b.nickname));
  const assignments = [...(cls.assignments || [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const posts = cls.class_posts || [];
  const title = (a) => assignmentTitle(a, quizzes, t, language, tests);

  // Current students who finished each assignment.
  const memberIds = new Set(students.map((s) => s.user_id));
  const doneBy = (a) => {
    const rows = isQuizKind(a)
      ? data.attempts.filter((x) => x.assignment_id === a.id)
      : data.responses.filter((x) => x.assignment_id === a.id);
    return new Set(rows.map((x) => x.user_id).filter((id) => memberIds.has(id))).size;
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked: the link is shown anyway */ }
  };

  const counts = { assignments: assignments.length, announcements: posts.length, students: students.length };

  return chrome(
    <>
      <div className={styles.classHeader}>
        <div>
          <h1 className={styles.title} style={{ marginBottom: 2 }}>{cls.name}</h1>
          <p className={styles.sub} style={{ margin: 0 }}>
            {t('classes.students', { n: students.length })} · {t('classes.codeLabel')} <strong dir="ltr">{cls.join_code}</strong>
            {!isCreator && <> · {t('classes.coTeaching')}</>}
          </p>
        </div>
        <div className={styles.buttonRow}>
          <button className={styles.secondary} onClick={copy}>{copied ? t('classes.copied') : t('classes.copyLink')}</button>
          <button className={styles.primary} onClick={() => navigate(`/teach/${cls.id}/live`)}>{t('live.startLive')}</button>
        </div>
      </div>

      <div className={styles.tabs} role="tablist" aria-label={cls.name}>
        {TABS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={`${styles.tab} ${tab === k ? styles.tabOn : ''}`}
            onClick={() => setTab(k)}
          >
            {t(`classes.tab_${k}`)}
            {counts[k] > 0 && <span className={styles.tabCount}>{counts[k]}</span>}
          </button>
        ))}
      </div>

      {error && <div className={styles.error} style={{ marginBottom: 10 }}>{error}</div>}

      {/* ---- Assignments ---- */}
      {tab === 'assignments' && (
        <>
          <div className={styles.card}>
            {adding ? (
              <AssignForm
                cls={cls}
                quizzes={quizzes}
                tests={tests}
                sets={sets}
                onCancel={() => setAdding(false)}
                onDone={() => { setAdding(false); load(); }}
              />
            ) : (
              <div className={styles.kindHead}>
                <span className={styles.hint} style={{ margin: 0 }}>{t('classes.assignmentsHint')}</span>
                <button className={styles.primary} onClick={() => setAdding(true)}>{t('classes.newAssignment')}</button>
              </div>
            )}
          </div>
          <div className={styles.card}>
            {assignments.length === 0 ? (
              <p className={styles.empty}>{t('classes.noAssignments')}</p>
            ) : (
              <ul className={styles.list}>
                {assignments.map((a) => {
                  const done = doneBy(a);
                  const share = students.length ? done / students.length : 0;
                  const overdue = a.due_at && new Date(a.due_at) < new Date();
                  return (
                    <li key={a.id} className={styles.item}>
                      <div className={styles.itemMain}>
                        <div className={styles.clamp}>{title(a)}</div>
                        <div className={styles.meta}>
                          {a.due_at && <>{t(overdue ? 'classes.wasDue' : 'classes.due', { date: formatDue(a.due_at, language) })} · </>}
                          {assignmentSummary(a, t, language, tests)}
                        </div>
                        <div className={styles.meta} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                          <span className={styles.progressBar} style={{ width: 120 }} aria-hidden="true">
                            <span className={styles.progressFill} style={{ width: `${Math.round(share * 100)}%` }} />
                          </span>
                          {t('classes.doneOf', { done, n: students.length })}
                        </div>
                      </div>
                      <div className={styles.rowActions}>
                        {(done > 0) && (
                          <button className={styles.textBtn} onClick={() => setTab('results')}>{t('classes.tab_results')}</button>
                        )}
                        {a.kind === 'test' && (
                          <button
                            className={styles.textBtn}
                            onClick={() => navigate(a.set_id
                              ? `/tests/custom/${a.set_id}/print?langs=${a.teacher_sets?.language || cls.language || language}`
                              : `/tests/${a.test_slug}/print?langs=${cls.language || language}`)}
                          >
                            {t('tests.print')}
                          </button>
                        )}
                        {isQuizKind(a) && a.kind !== 'test' && !a.set_id && (
                          <button className={styles.textBtn} onClick={() => navigate(`/teach/${cls.id}/worksheet/${a.id}`)}>
                            {t('classes.worksheet')}
                          </button>
                        )}
                        <button
                          className={`${styles.textBtn} ${styles.danger}`}
                          onClick={() => window.confirm(t('classes.deleteAssignmentConfirm')) && run(() => deleteAssignment(a.id))}
                        >
                          {t('classes.delete')}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}

      {/* ---- Announcements ---- */}
      {tab === 'announcements' && (
        <div className={styles.card}><Announcements cls={cls} onChange={load} /></div>
      )}

      {/* ---- Students ---- */}
      {tab === 'students' && (
        <>
          <div className={styles.card}>
            <p className={styles.sectionLabel} style={{ marginTop: 0 }}>{t('classes.inviteTitle')}</p>
            <div className={styles.codeBox}>
              <span className={styles.code} dir="ltr">{cls.join_code}</span>
              <button className={styles.secondary} onClick={copy}>{copied ? t('classes.copied') : t('classes.copyLink')}</button>
              <button className={styles.secondary} onClick={() => navigate(`/teach/${cls.id}/print`)}>{t('classes.printInstructions')}</button>
            </div>
            <p className={styles.hint}>{t('classes.shareHint')} <span dir="ltr">{joinUrl}</span></p>
          </div>
          <div className={styles.card}>
            <p className={styles.sectionLabel} style={{ marginTop: 0 }}>{t('classes.students', { n: students.length })}</p>
            {students.length === 0 ? (
              <p className={styles.empty}>{t('classes.noStudents')}</p>
            ) : (
              <ul className={styles.list}>
                {students.map((s) => (
                  <li key={s.user_id} className={styles.item}>
                    <div className={styles.itemMain}>
                      <div>{s.nickname}</div>
                      <div className={styles.meta}>{t('classes.joined', { date: formatDue(s.joined_at, language) })}</div>
                    </div>
                    <button
                      className={`${styles.textBtn} ${styles.danger}`}
                      onClick={() => window.confirm(t('classes.removeConfirm', { name: s.nickname }))
                        && run(() => removeStudent(cls.id, s.user_id))}
                    >
                      {t('classes.remove')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {/* ---- Results ---- */}
      {tab === 'results' && <ClassResults data={data} quizzes={quizzes} tests={tests} board={board} />}

      {/* ---- Settings ---- */}
      {tab === 'settings' && (
        <div className={styles.card}>
          <form
            className={styles.row}
            onSubmit={(e) => {
              e.preventDefault();
              if (name?.trim() && name.trim() !== cls.name) run(() => updateClass(cls.id, { name: name.trim() })).then(() => setName(null));
            }}
          >
            <label className={styles.label}>
              {t('classes.className')}
              <input className={styles.input} maxLength={80} value={name ?? cls.name} onChange={(e) => setName(e.target.value)} />
            </label>
            <button className={styles.secondary} type="submit" disabled={!name?.trim() || name.trim() === cls.name}>
              {t('library.save')}
            </button>
          </form>
          <div className={styles.settingsRow}>
            <label className={styles.inlineLabel}>
              {t('classes.classLanguage')}
              <select
                className={styles.inputSmall}
                value={cls.language || ''}
                onChange={(e) => run(() => updateClass(cls.id, { language: e.target.value || null }))}
              >
                <option value="">{t('classes.languageNotSet')}</option>
                {Object.entries(LANGUAGE_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={Boolean(cls.show_leaderboard)}
                onChange={(e) => run(() => updateClass(cls.id, { show_leaderboard: e.target.checked }))}
              />
              {t('classes.showLeaderboard')}
            </label>
          </div>
          <ClassTeachers cls={cls} isCreator={isCreator} onChange={load} />
          {isCreator && (
            <>
              <p className={styles.sectionLabel}>{t('classes.dangerZone')}</p>
              <button
                className={`${styles.secondary} ${styles.danger}`}
                onClick={() => window.confirm(t('classes.archiveConfirm'))
                  && archiveClass(cls.id).then(() => navigate('/teach')).catch(() => setError(t('classes.errGeneric')))}
              >
                {t('classes.archive')}
              </button>
            </>
          )}
          <p className={styles.hint}>
            {t('classes.questionsMoved')} <Link to="/teach/library">{t('library.title')}</Link>
          </p>
        </div>
      )}
    </>,
  );
}
