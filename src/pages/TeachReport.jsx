import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getClassResults } from '../lib/supabaseClient';
import { getPracticeTests, getQuizzes, pick } from '../lib/content';
import { LANGUAGE_NAMES, assignmentTitle, isLater } from '../lib/assignments';
import { pctText, studentSummary } from '../lib/results';
import { translator } from '../lib/translate';
import { formatDue } from '../lib/dates';
import { bookLabel } from '../data/books';
import { formatScore } from '../components/QuizReport';
import { usePageTitle } from '../lib/pageTitle';
import { teachStrings } from '../components/teach/teachStrings';
import TeachShell from '../components/teach/TeachShell';
import styles from './Classes.module.css';

const MIN_ANSWERS = 3; // answers on a perek before it says anything

// One student's page: totals, strong and weak perakim, every assignment.
function StudentPage({ student, data, assignments, quizzes, tests, lang }) {
  const s = teachStrings(lang);
  const t = translator(lang);
  const sum = studentSummary(data, assignments, student.user_id);
  const perek = (r) => `${r.book ? bookLabel(r.book, lang) : pick(quizzes.find((q) => q.key === r.quiz_key), 'label', lang)} ${r.chapter}`;
  const known = sum.perakim.filter((r) => r.asked >= MIN_ANSWERS).map((r) => ({ ...r, right: 1 - r.missed / r.asked }));
  const strong = known.filter((r) => r.right >= 0.8).sort((a, b) => b.right - a.right).slice(0, 6);
  const weak = known.filter((r) => r.right < 0.6).sort((a, b) => a.right - b.right).slice(0, 6);
  const stat = (value, label) => <div className={styles.reportStat}><strong>{value}</strong><span>{label}</span></div>;
  return (
    <article className={styles.reportPage} dir={lang === 'hebrew' ? 'rtl' : 'ltr'}>
      <header className={styles.classHeader}>
        <div>
          <p className={styles.meta}>{s.reportTitle} · {data.cls.name}</p>
          <h2 className={styles.title} style={{ marginBottom: 0 }}><bdi>{student.nickname}</bdi></h2>
        </div>
        <span className={styles.meta}>{formatDue(new Date().toISOString(), lang)}</span>
      </header>
      <div className={styles.reportStats}>
        {stat(`${sum.done} / ${assignments.length}`, s.reportDone)}
        {stat(sum.average === null ? '—' : pctText(sum.average), s.reportAverage)}
        {stat(sum.late, s.reportLate)}
      </div>
      {strong.length > 0 && <p className={styles.reportLine}><strong>{s.reportStrong}:</strong> {strong.map(perek).join(', ')}</p>}
      {weak.length > 0 && <p className={styles.reportLine}><strong>{s.reportWeak}:</strong> {weak.map(perek).join(', ')}</p>}
      <table className={styles.table} style={{ marginTop: 14 }}>
        <thead><tr><th>{s.reportAssignment}</th><th>{s.reportDue}</th><th>{s.reportResult}</th></tr></thead>
        <tbody>
          {sum.rows.map(({ a, quiz, done, late, overdue }) => (
            <tr key={a.id}>
              <td className={styles.wrapCell}><bdi>{assignmentTitle(a, quizzes, t, lang, tests)}</bdi></td>
              <td>{a.due_at ? formatDue(a.due_at, lang) : '—'}</td>
              <td>
                {quiz ? `${formatScore(Number(quiz.best.score))}/${quiz.best.total} (${pctText(quiz.pct)})`
                  : done ? s.reportDoneMark : overdue ? s.reportMissing : s.reportOpen}
                {late && ` · ${t('classes.late')}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className={`${styles.label} ${styles.reportComment}`}>
        {s.reportComment}
        <textarea className={styles.input} rows={3} dir="auto" placeholder={s.reportCommentHint} />
      </label>
    </article>
  );
}

// /teach/:classId/report/:studentId — a progress report to print or save as
// PDF for parents. studentId 'all' prints the whole class, a page each.
export default function TeachReport() {
  const { classId, studentId } = useParams();
  const navigate = useNavigate();
  const { isTeacher } = useAuth();
  const { language } = useLanguage();
  const s = teachStrings(language);
  const [loaded, setLoaded] = useState(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState(null); // report language, once chosen

  useEffect(() => {
    if (!isTeacher) return;
    Promise.all([getClassResults(classId), getQuizzes(), getPracticeTests().catch(() => [])])
      .then(([data, quizzes, tests]) => { if (data) setLoaded({ data, quizzes, tests }); else setFailed(true); })
      .catch(() => setFailed(true));
  }, [classId, isTeacher]);

  const data = loaded?.data;
  const lang = picked || data?.cls.language || language;
  const students = (data?.cls.class_members || [])
    .filter((m) => studentId === 'all' || m.user_id === studentId)
    .sort((a, b) => a.nickname.localeCompare(b.nickname));
  // Work that isn't due for a while isn't part of the report yet.
  const assignments = (data?.cls.assignments || [])
    .filter((a) => !isLater(a))
    .sort((a, b) => (a.due_at || a.created_at).localeCompare(b.due_at || b.created_at));
  usePageTitle(data ? `${s.reportTitle}: ${studentId !== 'all' && students[0] ? students[0].nickname : data.cls.name}` : null);

  return (
    <TeachShell
      print
      back={<button className={styles.back} onClick={() => navigate(`/teach/${classId}?tab=results`)}>{s.backToClass}</button>}
    >
      <div className={styles.screenOnly}>
        <h1 className={styles.title}>{s.reportTitle}</h1>
        <div className={styles.buttonRow} style={{ margin: '0 0 18px', alignItems: 'center' }}>
          <label className={styles.inlineLabel}>
            {s.reportLanguage}
            <select className={styles.inputSmall} value={lang} onChange={(e) => setPicked(e.target.value)}>
              {Object.entries(LANGUAGE_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <button className={styles.primary} disabled={!students.length} onClick={() => window.print()}>{s.print}</button>
        </div>
      </div>
      {!data && <p className={styles.empty}>{failed ? s.error : s.loading}</p>}
      {data && !students.length && <p className={styles.empty}>{s.reportNoStudents}</p>}
      {data && students.map((st) => (
        <StudentPage key={st.user_id} student={st} data={data} assignments={assignments} quizzes={loaded.quizzes} tests={loaded.tests} lang={lang} />
      ))}
    </TeachShell>
  );
}
