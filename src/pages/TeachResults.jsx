import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getClassResults, getLeaderboard } from '../lib/supabaseClient';
import { usePageTitle } from '../lib/pageTitle';
import { getPracticeTests, getQuizzes } from '../lib/content';
import { formatDue } from '../lib/dates';
import { assignmentSummary, assignmentTitle, isQuizKind } from '../lib/assignments';
import { bookLabel } from '../data/books';
import QuizReport, { RESULT_POINTS, formatScore } from '../components/QuizReport';
import styles from './Classes.module.css';

const pctOf = (a) => (a.total ? Number(a.score) / a.total : 0);
const pctText = (p) => `${Math.round(p * 100)}%`;
const kindOf = (a) => a.kind || 'quiz';

// One student's attempts on one quiz assignment → best, tries, late.
function summarize(attempts, assignment) {
  if (!attempts?.length) return null;
  const best = attempts.reduce((b, a) => (pctOf(a) > pctOf(b) ? a : b));
  const first = attempts[0]; // attempts arrive oldest first
  const late = Boolean(assignment.due_at) && first.created_at > assignment.due_at;
  return { best, tries: attempts.length, late, pct: pctOf(best) };
}

// The questions most of the class missed (half credit counts as half a miss).
function hardestQuestions(attempts, limit = 5) {
  const byQuestion = new Map();
  for (const attempt of attempts) {
    for (const d of attempt.details || []) {
      const key = d.question_id || d.question;
      const row = byQuestion.get(key) || { question: d.question, correct: d.correct, lang: d.lang, asked: 0, missed: 0 };
      row.asked += 1;
      row.missed += 1 - (RESULT_POINTS[d.result] ?? 0);
      byQuestion.set(key, row);
    }
  }
  return [...byQuestion.values()]
    .filter((q) => q.missed > 0)
    .sort((a, b) => b.missed / b.asked - a.missed / a.asked || b.asked - a.asked)
    .slice(0, limit);
}

// ---- Progress over time (single series: one hue, no legend; hover = <title>) ----
function Sparkline({ points }) {
  const W = 96;
  const H = 26;
  const P = 4;
  if (!points.length) return null;
  const x = (i) => (points.length === 1 ? W / 2 : P + (i * (W - 2 * P)) / (points.length - 1));
  const y = (pct) => H - P - pct * (H - 2 * P);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.pct).toFixed(1)}`).join(' ');
  return (
    <svg className={styles.spark} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img"
      aria-label={points.map((p) => `${p.label}: ${pctText(p.pct)}`).join(', ')}>
      <line x1={P} x2={W - P} y1={y(0.5)} y2={y(0.5)} className={styles.sparkGrid} />
      {points.length > 1 && <path d={path} className={styles.sparkLine} />}
      {points.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.pct)} r={i === points.length - 1 ? 3 : 2.2} className={styles.sparkDot}>
          <title>{`${p.label}: ${pctText(p.pct)}`}</title>
        </circle>
      ))}
    </svg>
  );
}

function TrendChart({ points, label }) {
  const W = 600;
  const H = 170;
  const L = 40;
  const R = 50;
  const T = 12;
  const B = 28;
  const x = (i) => (points.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (points.length - 1));
  const y = (pct) => T + (1 - pct) * (H - T - B);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.pct)}`).join(' ');
  const last = points[points.length - 1];
  return (
    <svg className={styles.trend} viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`${label}: ${points.map((p) => `${p.label} ${pctText(p.pct)}`).join(', ')}`}>
      {[0, 0.5, 1].map((g) => (
        <g key={g}>
          <line x1={L} x2={W - R} y1={y(g)} y2={y(g)} className={styles.trendGrid} />
          <text x={L - 8} y={y(g) + 4} textAnchor="end" className={styles.trendAxis}>{pctText(g)}</text>
        </g>
      ))}
      <path d={path} className={styles.trendLine} />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.pct)} r="12" className={styles.trendHit}>
            <title>{`${p.label} (${p.when}): ${pctText(p.pct)}`}</title>
          </circle>
          <circle cx={x(i)} cy={y(p.pct)} r="4.5" className={styles.trendDot} pointerEvents="none" />
          <text x={x(i)} y={H - 8} textAnchor="middle" className={styles.trendAxis}>{i + 1}</text>
        </g>
      ))}
      <text x={x(points.length - 1) + 10} y={y(last.pct) + 4} className={styles.trendLabel}>{pctText(last.pct)}</text>
    </svg>
  );
}

// Missed share per perek, from the details of quiz attempts (questions without
// a perek, like teachers' own questions, are skipped).
function weakSpots(attempts, perekLabel, minAnswers = 3, limit = 6) {
  const rows = new Map();
  for (const attempt of attempts) {
    for (const d of attempt.details || []) {
      if (!d.chapter || !(d.book || d.quiz_key)) continue;
      const key = `${d.book || d.quiz_key}|${d.chapter}`;
      const row = rows.get(key) || { key, label: perekLabel(d), asked: 0, missed: 0 };
      row.asked += 1;
      row.missed += 1 - (RESULT_POINTS[d.result] ?? 0);
      rows.set(key, row);
    }
  }
  return [...rows.values()]
    .filter((r) => r.asked >= minAnswers && r.missed > 0)
    .sort((a, b) => b.missed / b.asked - a.missed / a.asked || b.asked - a.asked)
    .slice(0, limit);
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Teacher dashboard for one class: who did each assignment (quizzes,
// readings, discussion questions), scores, the hardest questions, the
// discussion answers, and each student's full quiz report.
export default function TeachResults() {
  const { classId } = useParams();
  const navigate = useNavigate();
  const { user, loading, isTeacher, teacherChecked } = useAuth();
  const { language, t } = useLanguage();
  const [data, setData] = useState(null);
  const [quizzes, setQuizzes] = useState([]);
  const [tests, setTests] = useState([]);
  const [error, setError] = useState('');
  const [focus, setFocus] = useState(null); // assignment id shown in the detail section
  const [open, setOpen] = useState(null);   // { student, assignment, attempt } quiz report shown
  const [weakFor, setWeakFor] = useState(''); // '' = whole class, else a student id
  const [board, setBoard] = useState([]);

  const load = useCallback(() => {
    Promise.all([getClassResults(classId), getQuizzes(), getLeaderboard(classId).catch(() => []), getPracticeTests().catch(() => [])])
      .then(([d, q, b, tt]) => { setData(d); setQuizzes(q || []); setBoard(b || []); setTests(tt || []); setError(''); })
      .catch(() => setError(t('classes.errGeneric')));
  }, [classId, t]);
  useEffect(() => { if (isTeacher) load(); }, [isTeacher, load]);

  const view = useMemo(() => {
    if (!data) return null;
    const { cls, attempts, responses = [] } = data;
    const assignments = [...(cls.assignments || [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const members = new Map((cls.class_members || []).map((m) => [m.user_id, m.nickname]));
    // Students who left still appear if they did assigned work.
    const studentIds = new Set([...members.keys(), ...attempts.map((a) => a.user_id), ...responses.map((r) => r.user_id)]);
    const students = [...studentIds]
      .map((id) => ({ id, name: members.get(id) ?? null }))
      .sort((a, b) => (a.name === null) - (b.name === null) || (a.name || '').localeCompare(b.name || ''));
    const grid = {};
    for (const a of attempts) ((grid[a.user_id] ??= {})[a.assignment_id] ??= []).push(a);
    const answers = {};
    for (const r of responses) (answers[r.user_id] ??= {})[r.assignment_id] = r;
    return { cls, assignments, students, grid, answers, attempts, responses, memberCount: members.size };
  }, [data]);

  usePageTitle(view ? t('a11y.resultsOf', { name: view.cls.name }) : null);

  if (!loading && !user) return <Navigate to="/login" state={{ from: `/teach/${classId}` }} replace />;

  const title = (a) => assignmentTitle(a, quizzes, t, language, tests);
  const studentName = (s) => s.name ?? t('classes.leftClass');
  const when = (a) => (a.due_at
    ? t('classes.due', { date: formatDue(a.due_at, language) })
    : t('classes.assignedOn', { date: formatDue(a.created_at, language) }));
  const responseLate = (r, a) => Boolean(a.due_at) && r.done_at > a.due_at;
  const quizAssignments = view ? view.assignments.filter(isQuizKind) : [];
  // One student's best % on each quiz assignment they did, in order.
  const progressOf = (s) => quizAssignments
    .map((a) => ({ a, r: summarize(view.grid[s.id]?.[a.id], a) }))
    .filter((x) => x.r)
    .map(({ a, r }) => ({ label: title(a), pct: r.pct }));
  // Class average (current students) on each quiz assignment with results.
  const classTrend = quizAssignments
    .map((a) => {
      const rows = view.students.filter((s) => s.name !== null)
        .map((s) => summarize(view.grid[s.id]?.[a.id], a)).filter(Boolean);
      return rows.length ? { label: title(a), when: when(a), pct: rows.reduce((sum, r) => sum + r.pct, 0) / rows.length } : null;
    })
    .filter(Boolean);
  const perekLabel = (d) => `${d.book ? bookLabel(d.book, language) : (quizzes.find((q) => q.key === d.quiz_key)?.label_en ?? d.quiz_key)} ${d.chapter}`;
  const weak = view ? weakSpots(view.attempts.filter((x) => !weakFor || x.user_id === weakFor), perekLabel) : [];

  function exportCsv() {
    const { cls, assignments, students, grid, answers } = view;
    const header = [t('classes.csvStudent')];
    for (const a of assignments) {
      const name = `${title(a)} (${when(a)})`;
      if (isQuizKind(a)) header.push(name, `${name} – ${t('classes.csvTries')}`, `${name} – ${t('classes.csvLate')}`);
      else header.push(name);
    }
    const lines = [header.map(csvCell).join(',')];
    for (const s of students) {
      const row = [studentName(s)];
      for (const a of assignments) {
        if (isQuizKind(a)) {
          const r = summarize(grid[s.id]?.[a.id], a);
          row.push(r ? `${formatScore(Number(r.best.score))}/${r.best.total}` : '', r ? r.tries : 0, r?.late ? t('classes.yes') : '');
        } else {
          const r = answers[s.id]?.[a.id];
          row.push(kindOf(a) === 'discussion' ? (r?.answer ?? '') : (r ? t('classes.yes') : ''));
        }
      }
      lines.push(row.map(csvCell).join(','));
    }
    // The BOM makes Excel read Hebrew and accents correctly.
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${cls.name.replace(/[^\p{L}\p{N}]+/gu, '-')}-results.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  // Default detail: the newest assignment anyone has done (else the newest one).
  const hasWork = (a) => view.attempts.some((x) => x.assignment_id === a.id) || view.responses.some((x) => x.assignment_id === a.id);
  const focusAssignment = view?.assignments.find((a) => a.id === focus)
    ?? [...(view?.assignments ?? [])].reverse().find(hasWork)
    ?? view?.assignments.at(-1);

  function cell(s, a) {
    if (isQuizKind(a)) {
      const r = summarize(view.grid[s.id]?.[a.id], a);
      if (!r) return <td key={a.id} className={styles.notStarted}>{t('classes.notStarted')}</td>;
      const band = r.pct >= 0.8 ? styles.good : r.pct >= 0.5 ? styles.ok : styles.low;
      return (
        <td key={a.id}>
          <button
            className={`${styles.cell} ${band}`}
            onClick={() => setOpen({ student: studentName(s), assignment: a, attempt: r.best })}
            title={t('classes.seeReport')}
          >
            {formatScore(Number(r.best.score))}/{r.best.total}
            {r.tries > 1 && <span className={styles.tries}> ×{r.tries}</span>}
            {r.late && <span className={styles.lateTag}>{t('classes.late')}</span>}
          </button>
        </td>
      );
    }
    const r = view.answers[s.id]?.[a.id];
    if (!r) return <td key={a.id} className={styles.notStarted}>{t('classes.notDone')}</td>;
    const late = responseLate(r, a) && <span className={styles.lateTag}>{t('classes.late')}</span>;
    if (kindOf(a) === 'reading' || kindOf(a) === 'map') return <td key={a.id} className={styles.good}>✓{late}</td>;
    return (
      <td key={a.id}>
        <button className={`${styles.cell} ${styles.good}`} onClick={() => setFocus(a.id)}>
          {t('classes.answered')}{late}
        </button>
      </td>
    );
  }

  function detail(a) {
    const kind = kindOf(a);
    if (isQuizKind(a)) {
      const hardest = hardestQuestions(view.attempts.filter((x) => x.assignment_id === a.id));
      return (
        <>
          <div className={styles.cardHead}>
            <span className={styles.cardTitle}>{t('classes.hardestTitle')}</span>
            <span className={styles.meta}>{title(a)}</span>
          </div>
          {hardest.length === 0 ? (
            <p className={styles.empty}>{t('classes.hardestNone')}</p>
          ) : (
            <ul className={styles.list}>
              {hardest.map((q) => (
                <li key={q.question} className={styles.item}>
                  <div className={styles.itemMain} dir={q.lang === 'hebrew' ? 'rtl' : undefined}>
                    <div>{q.question}</div>
                    <div className={styles.meta}>{t('classes.correctAnswer', { a: q.correct })}</div>
                  </div>
                  <span className={styles.missRate}>{t('classes.missedBy', { n: formatScore(q.missed), asked: q.asked })}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      );
    }
    if (kind === 'discussion') {
      const rows = view.students.map((s) => ({ s, r: view.answers[s.id]?.[a.id] })).filter((x) => x.r);
      return (
        <>
          <div className={styles.cardHead}>
            <span className={styles.cardTitle}>{t('classes.answersTitle')}</span>
          </div>
          <p className={styles.prompt} dir="auto">{a.prompt}</p>
          {rows.length === 0 ? (
            <p className={styles.empty}>{t('classes.noAnswers')}</p>
          ) : (
            <div className={styles.answerList}>
              {rows.map(({ s, r }) => (
                <div key={s.id} className={styles.answerItem}>
                  <div className={styles.answerWho}>
                    {studentName(s)} <span className={styles.meta}>· {formatDue(r.updated_at, language)}</span>
                    {responseLate(r, a) && <span className={styles.lateTag}>{t('classes.late')}</span>}
                  </div>
                  <div className={styles.answerText} dir="auto">{r.answer}</div>
                </div>
              ))}
            </div>
          )}
        </>
      );
    }
    // reading
    const missing = view.students.filter((s) => s.name !== null && !view.answers[s.id]?.[a.id]);
    return (
      <>
        <div className={styles.cardHead}>
          <span className={styles.cardTitle}>{t('classes.notDoneYet')}</span>
          <span className={styles.meta}>{title(a)}</span>
        </div>
        <p className={styles.empty}>
          {missing.length === 0 ? t('classes.everyoneDone') : missing.map((s) => s.name).join(', ')}
        </p>
      </>
    );
  }

  return (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <div className={`${styles.inner} ${styles.wide}`}>
        <button className={styles.back} onClick={() => navigate('/teach')}>{t('classes.backToClasses')}</button>
        <h1 className={styles.title}>{view ? view.cls.name : t('classes.resultsTitle')}</h1>
        {error && <div className={styles.error}>{error}</div>}
        {teacherChecked && !isTeacher && <p className={styles.empty}>{t('classes.notTeacher')}</p>}
        {data === null && isTeacher && !error && <p className={styles.empty}>{t('content.loading')}</p>}
        {view && (
          <>
            <p className={styles.sub}>
              {t('classes.students', { n: view.memberCount })} · {t('classes.assignmentsCount', { n: view.assignments.length })}
            </p>

            {view.assignments.length === 0 ? (
              <div className={styles.card}><p className={styles.empty}>{t('classes.noResultsYet')}</p></div>
            ) : (
              <>
                <div className={styles.statGrid}>
                  {view.assignments.map((a) => {
                    // Counts and averages cover current students only.
                    const current = view.students.filter((s) => s.name !== null);
                    const isQuiz = isQuizKind(a);
                    const rows = isQuiz
                      ? current.map((s) => summarize(view.grid[s.id]?.[a.id], a)).filter(Boolean)
                      : current.map((s) => view.answers[s.id]?.[a.id]).filter(Boolean);
                    const avg = isQuiz && rows.length ? rows.reduce((sum, r) => sum + r.pct, 0) / rows.length : null;
                    const lateCount = isQuiz ? rows.filter((r) => r.late).length : rows.filter((r) => responseLate(r, a)).length;
                    return (
                      <button
                        key={a.id}
                        className={`${styles.stat} ${focusAssignment?.id === a.id ? styles.statOn : ''}`}
                        onClick={() => setFocus(a.id)}
                      >
                        <span className={`${styles.statTitle} ${styles.clamp}`}>{title(a)}</span>
                        <span className={styles.meta}>{a.due_at ? when(a) : assignmentSummary(a, t, language, tests)}</span>
                        <span className={styles.statNumber}>
                          {t(isQuiz ? 'classes.finishedOf' : 'classes.doneOf', { done: rows.length, n: view.memberCount })}
                        </span>
                        <span className={styles.meta}>
                          {isQuiz && (avg === null ? t('classes.noAverage') : t('classes.average', { pct: pctText(avg) }))}
                          {lateCount > 0 && `${isQuiz ? ' · ' : ''}${t('classes.lateCount', { n: lateCount })}`}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className={styles.card}>
                  <div className={styles.cardHead}>
                    <span className={styles.cardTitle}>{t('classes.byStudent')}</span>
                    <button className={styles.secondary} onClick={exportCsv}>{t('classes.exportCsv')}</button>
                  </div>
                  {view.students.length === 0 ? (
                    <p className={styles.empty}>{t('classes.noStudents')}</p>
                  ) : (
                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th>{t('classes.csvStudent')}</th>
                            {quizAssignments.length > 1 && <th>{t('classes.progress')}</th>}
                            {view.assignments.map((a) => (
                              <th key={a.id} className={styles.thTitle}>
                                <span className={styles.clamp}>{title(a)}</span>
                                <span className={styles.thMeta}>{when(a)}</span>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {view.students.map((s) => (
                            <tr key={s.id}>
                              <th className={s.name === null ? styles.leftClass : undefined}>{studentName(s)}</th>
                              {quizAssignments.length > 1 && <td><Sparkline points={progressOf(s)} /></td>}
                              {view.assignments.map((a) => cell(s, a))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {classTrend.length > 1 && (
                  <div className={styles.card}>
                    <div className={styles.cardHead}>
                      <span className={styles.cardTitle}>{t('classes.trendTitle')}</span>
                    </div>
                    <TrendChart points={classTrend} label={t('classes.trendTitle')} />
                    <ol className={styles.trendKey}>
                      {classTrend.map((p, i) => (
                        <li key={i}><span className={styles.meta}>{i + 1}.</span> {p.label} · {pctText(p.pct)}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {quizAssignments.length > 0 && (
                  <div className={styles.card}>
                    <div className={styles.cardHead}>
                      <span className={styles.cardTitle}>{t('classes.weakTitle')}</span>
                      <select className={styles.inputSmall} value={weakFor} onChange={(e) => setWeakFor(e.target.value)}
                        aria-label={t('classes.weakFor')}>
                        <option value="">{t('classes.wholeClass')}</option>
                        {view.students.map((s) => <option key={s.id} value={s.id}>{studentName(s)}</option>)}
                      </select>
                    </div>
                    {weak.length === 0 ? (
                      <p className={styles.empty}>{t('classes.weakNone')}</p>
                    ) : (
                      <ul className={styles.list}>
                        {weak.map((w) => (
                          <li key={w.key} className={styles.item}>
                            <div className={styles.itemMain}>
                              <div>{w.label}</div>
                              <div className={styles.barTrack}>
                                <div className={styles.barFill} style={{ width: `${Math.round((w.missed / w.asked) * 100)}%` }} />
                              </div>
                            </div>
                            <span className={styles.missRate}>
                              {t('classes.weakRate', { pct: pctText(w.missed / w.asked), n: w.asked })}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {board.length > 0 && (
                  <div className={styles.card}>
                    <div className={styles.cardHead}>
                      <span className={styles.cardTitle}>{t('classes.leaderboard')}</span>
                      <span className={styles.meta}>
                        {view.cls.show_leaderboard ? t('classes.boardVisible') : t('classes.boardHidden')}
                      </span>
                    </div>
                    <div className={styles.board}>
                      {board.map((r, i) => (
                        <div key={`${r.nickname}-${i}`} className={styles.boardRow}>
                          <span><span className={styles.boardRank}>{i + 1}.</span> {r.nickname}</span>
                          <span>{t('classes.points', { n: r.points })}</span>
                        </div>
                      ))}
                    </div>
                    <p className={styles.hint}>{t('classes.pointsRule')}</p>
                  </div>
                )}

                {open && (
                  <div className={styles.card}>
                    <div className={styles.cardHead}>
                      <span className={styles.cardTitle}>{open.student} · {title(open.assignment)}</span>
                      <span className={styles.meta}>{formatDue(open.attempt.created_at, language)}</span>
                    </div>
                    <QuizReport
                      details={open.attempt.details}
                      score={Number(open.attempt.score)}
                      total={open.attempt.total}
                      onClose={() => setOpen(null)}
                      closeLabel={t('classes.closeReport')}
                    />
                  </div>
                )}

                {focusAssignment && <div className={styles.card}>{detail(focusAssignment)}</div>}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
