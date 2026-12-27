import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import { formatDue } from '../../lib/dates';
import { assignmentSummary, assignmentTitle, isLater, isQuizKind } from '../../lib/assignments';
import { addAssignments } from '../../lib/supabaseClient';
import { csvCell, downloadText } from '../../lib/live';
import { isLate, pctText, perekStats, practiceFor, studentSummary, summarize } from '../../lib/results';
import { pick } from '../../lib/content';
import { translator } from '../../lib/translate';
import { bookLabel } from '../../data/books';
import QuizReport, { RESULT_POINTS, formatScore } from '../QuizReport';
import { teachStrings } from './teachStrings';
import styles from '../../pages/Classes.module.css';

const LOW_AVERAGE = 0.6; // below this a student needs attention
const kindOf = (a) => a.kind || 'quiz';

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

// The perakim with the largest missed share.
function weakSpots(attempts, perekLabel, minAnswers = 3, limit = 6) {
  return perekStats(attempts)
    .filter((r) => r.asked >= minAnswers && r.missed > 0)
    .map((r) => ({ ...r, label: perekLabel(r) }))
    .sort((a, b) => b.missed / b.asked - a.missed / a.asked || b.asked - a.asked)
    .slice(0, limit);
}

// The Results tab of a class: who did each assignment, scores, progress,
// weak spots, the leaderboard, and each student's full report.
//   data   getClassResults(): { cls, attempts, responses }
//   focusId  the assignment to open first
//   onChange  called after a practice quiz is assigned
export default function ClassResults({ data, quizzes, tests, board, focusId, onChange }) {
  const navigate = useNavigate();
  const { language, t } = useLanguage();
  const str = teachStrings(language);
  const [focus, setFocus] = useState(focusId); // assignment id shown in the detail section
  const [open, setOpen] = useState(null);   // { student, assignment, attempt } quiz report shown
  const [weakFor, setWeakFor] = useState(''); // '' = whole class, else a student id

  const [showLater, setShowLater] = useState(false); // also show work due later with nothing handed in
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedFor, setCopiedFor] = useState(null); // student id whose reminder was copied
  const reportRef = useRef(null);
  const detailRef = useRef(null);

  // The report and the detail can open outside the screen: bring them into view.
  useEffect(() => { if (open) reportRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [open]);
  useEffect(() => { if (focus) detailRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [focus]);

  const view = useMemo(() => {
    if (!data) return null;
    const { cls, attempts, responses = [] } = data;
    const started = new Set([...attempts, ...responses].map((x) => x.assignment_id));
    const all = [...(cls.assignments || [])].sort((a, b) => (a.due_at || a.created_at).localeCompare(b.due_at || b.created_at));
    const assignments = showLater ? all : all.filter((a) => !isLater(a) || started.has(a.id));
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
    return { cls, assignments, students, grid, answers, attempts, responses, memberCount: members.size, hidden: all.length - assignments.length };
  }, [data, showLater]);

  const title = (a) => assignmentTitle(a, quizzes, t, language, tests);
  const studentName = (s) => s.name ?? t('classes.leftClass');
  const when = (a) => (a.due_at
    ? t('classes.due', { date: formatDue(a.due_at, language) })
    : t('classes.assignedOn', { date: formatDue(a.created_at, language) }));
  const responseLate = (r, a) => isLate(r.done_at, a);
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
  const perekLabel = (d) => `${d.book ? bookLabel(d.book, language) : (pick(quizzes.find((q) => q.key === d.quiz_key) || {}, 'label', language) || d.quiz_key)} ${d.chapter}`;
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
    downloadText(`${cls.name.replace(/[^\p{L}\p{N}]+/gu, '-')}-results.csv`, `\ufeff${lines.join('\n')}`);
  }

  // Current students with overdue work or a low average.
  const attention = (view?.students ?? [])
    .filter((s) => s.name !== null)
    .map((s) => ({ s, sum: studentSummary(data, view.assignments, s.id) }))
    .filter(({ sum }) => sum.overdue.length > 0 || (sum.average !== null && sum.average < LOW_AVERAGE))
    .sort((a, b) => b.sum.overdue.length - a.sum.overdue.length || (a.sum.average ?? 1) - (b.sum.average ?? 1));

  // A message for one student, in the class's language, to paste anywhere.
  async function copyReminder(s, overdue) {
    const lang = view.cls.language || language;
    const items = overdue.map(({ a }) => assignmentTitle(a, quizzes, translator(lang), lang, tests)).join(', ');
    const text = teachStrings(lang).reminder(s.name, view.cls.name, items, `${window.location.origin}/my-classes`);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFor(s.id);
      setTimeout(() => setCopiedFor(null), 2000);
    } catch {
      window.prompt(str.copyReminder, text); // clipboard blocked: copy by hand
    }
  }

  async function assignPractice(row) {
    if (!window.confirm(str.practiceConfirm(row.label))) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await addAssignments([practiceFor(row, view.cls.id)]);
      setNotice(str.practiceDone(row.label));
      onChange();
    } catch {
      setError(str.error);
    } finally {
      setBusy(false);
    }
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
    <>
    {view.hidden > 0 && (
      <p className={styles.hint} style={{ margin: '0 0 12px' }}>
        {str.upcomingHidden(view.hidden)} <button className={styles.textBtn} onClick={() => setShowLater(true)}>{str.showUpcoming}</button>
      </p>
    )}
    {view.assignments.length === 0 ? (
      <div className={styles.card}><p className={styles.empty}>{t('classes.noResultsYet')}</p></div>
    ) : (
      <>
        {view.memberCount > 0 && (
          <div className={styles.card}>
            <div className={styles.cardHead}>
              <span className={styles.cardTitle}>{str.attentionTitle}</span>
              <button className={styles.secondary} onClick={() => navigate(`/teach/${view.cls.id}/report/all`)}>{str.allReports}</button>
            </div>
            {attention.length === 0 ? (
              <p className={styles.empty}>{str.attentionNone}</p>
            ) : (
              <ul className={styles.list}>
                {attention.map(({ s, sum }) => (
                  <li key={s.id} className={styles.item}>
                    <div className={styles.itemMain}>
                      <div><bdi>{s.name}</bdi></div>
                      <div className={styles.meta}>
                        {[
                          sum.overdue.length > 0 && str.missingN(sum.overdue.length),
                          sum.average !== null && sum.average < LOW_AVERAGE && str.averageLow(pctText(sum.average)),
                        ].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <div className={styles.rowActions}>
                      {sum.overdue.length > 0 && (
                        <button className={styles.textBtn} onClick={() => copyReminder(s, sum.overdue)}>
                          {copiedFor === s.id ? str.reminderCopied : str.copyReminder}
                        </button>
                      )}
                      <button className={styles.textBtn} onClick={() => navigate(`/teach/${view.cls.id}/report/${s.id}`)}>{str.studentReport}</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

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

        {focusAssignment && <div ref={detailRef} className={styles.card}>{detail(focusAssignment)}</div>}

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

        {open && (
          <div ref={reportRef} className={styles.card}>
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
            {error && <div className={styles.error} role="alert" style={{ marginBottom: 12 }}>{error}</div>}
            {notice && <div className={styles.notice} role="status">{notice}</div>}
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
                    {!weakFor && practiceFor(w, view.cls.id) && (
                      <button className={styles.textBtn} disabled={busy} onClick={() => assignPractice(w)}>{str.assignPractice}</button>
                    )}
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
      </>
    )}
    </>
  );
}
