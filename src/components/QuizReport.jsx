import { useEffect, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { getQuizzes, pick } from '../lib/content';
import { bookLabel } from '../data/books';
import styles from './QuizReport.module.css';

// Points for each result. Free-response answers are graded by the player.
export const RESULT_POINTS = { right: 1, half: 0.5, wrong: 0 };

// 7 → "7", 7.5 → "7.5"
export function formatScore(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

// The sefer a question belongs to: multi-book quizzes store the book id on
// each question; single-book quizzes are named by their quiz key.
function seferLabel(item, quizzes, language) {
  if (item.book) return bookLabel(item.book, language);
  const quiz = quizzes?.find((q) => q.key === item.quiz_key);
  return quiz ? pick(quiz, 'label', language) : item.quiz_key || '—';
}

// One bar per group (sefer, section…): points out of questions.
function Breakdown({ title, rows }) {
  return (
    <>
      <h3 className={styles.sectionTitle}>{title}</h3>
      <div className={styles.seferList}>
        {rows.map((r) => {
          const share = r.count ? r.points / r.count : 0;
          return (
            <div key={r.key} className={styles.seferRow}>
              <span className={styles.seferName} title={r.label}>{r.label}</span>
              <span className={styles.bar} aria-hidden="true">
                <span className={styles.barFill} style={{ width: `${Math.round(share * 100)}%` }} />
              </span>
              <strong>{formatScore(r.points)}/{r.count}</strong>
            </div>
          );
        })}
      </div>
    </>
  );
}

// The score, a line of feedback and the per-sefer breakdown. Shared by the
// quiz report and the full-length tests.
//   rows    [{ key, label, points, count }] per sefer
//   extra   more breakdowns after it: [{ title, rows }]
//   children  shown under the score (counts, time…)
export function ReportAnalysis({ rows, score, total, extra = [], children }) {
  const { t } = useLanguage();
  const pct = total ? score / total : 0;

  // The sefer with the lowest share of points, if anything was missed there.
  const weakest = [...rows]
    .filter((r) => r.points < r.count)
    .sort((a, b) => a.points / a.count - b.points / b.count)[0];

  const message =
    pct >= 0.9 ? t('quizReport.feedbackGreat')
      : pct >= 0.7 ? t('quizReport.feedbackGood')
      : pct >= 0.5 ? t('quizReport.feedbackOk')
      : t('quizReport.feedbackLow');

  return (
    <>
      <p className={styles.bigScore}>
        {formatScore(score)} / {total}
        <span className={styles.pct}> ({Math.round(pct * 100)}%)</span>
      </p>
      {children}

      <div className={styles.feedback}>
        <p>{message}</p>
        {weakest && rows.length > 1 && (
          <p>{t('quizReport.reviewSefer', { sefer: weakest.label })}</p>
        )}
      </div>

      {rows.length > 0 && <Breakdown title={t('quizReport.bySefer')} rows={rows} />}
      {extra.filter((b) => b.rows.length > 1).map((b) => <Breakdown key={b.title} title={b.title} rows={b.rows} />)}
    </>
  );
}

// details: [{ quiz_key, book, chapter, mode, question, answer, correct, result, lang }]
export default function QuizReport({ details, score, total, onClose, closeLabel }) {
  const { t, language } = useLanguage();
  const [quizzes, setQuizzes] = useState(null);

  useEffect(() => {
    let active = true;
    getQuizzes().then((rows) => { if (active) setQuizzes(rows); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const items = details || [];

  // Points per sefer, in the order they first appear.
  const rows = [];
  for (const item of items) {
    const key = item.book || item.quiz_key || '?';
    let row = rows.find((r) => r.key === key);
    if (!row) {
      row = { key, label: seferLabel(item, quizzes, language), points: 0, count: 0 };
      rows.push(row);
    }
    row.points += RESULT_POINTS[item.result] ?? 0;
    row.count += 1;
  }

  const rtl = language === 'hebrew';

  return (
    <div className={styles.report} dir={rtl ? 'rtl' : 'ltr'}>
      <h2 className={styles.title}>{t('quizReport.title')}</h2>
      <ReportAnalysis rows={rows} score={score} total={total} />

      <h3 className={styles.sectionTitle}>{t('quizReport.questions')}</h3>
      <ol className={styles.list}>
        {items.map((item, i) => {
          const itemRtl = item.lang === 'hebrew';
          return (
            <li key={i} className={`${styles.item} ${styles[item.result] || ''}`}>
              <div className={styles.itemHead}>
                <span className={`${styles.resultTag} ${styles[`tag_${item.result}`] || ''}`}>
                  {t(`quizPlayer.grade.${item.result}`)}
                </span>
                <span className={styles.meta}>
                  {seferLabel(item, quizzes, language)}
                  {item.chapter ? ` · ${t('quizReport.perek', { n: item.chapter })}` : ''}
                  {' · '}
                  {item.mode === 'free' ? t('quizReport.modeFree') : t('quizReport.modeChoice')}
                </span>
              </div>
              <p className={styles.question} dir={itemRtl ? 'rtl' : 'ltr'}>{item.question}</p>
              <p className={styles.answer} dir={itemRtl ? 'rtl' : 'ltr'}>
                <span className={styles.label}>{t('quizReport.yourAnswer')}</span> {item.answer || '—'}
              </p>
              {item.result !== 'right' && (
                <p className={styles.answer} dir={itemRtl ? 'rtl' : 'ltr'}>
                  <span className={styles.label}>{t('quizReport.correctAnswer')}</span> {item.correct}
                </p>
              )}
              {item.mode === 'free' && (
                <p className={styles.selfGrade}>
                  {t('quizReport.selfGraded', { grade: t(`quizPlayer.grade.${item.result}`) })}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {onClose && (
        <button className={styles.closeBtn} onClick={onClose}>
          {closeLabel || t('quizReport.close')}
        </button>
      )}
    </div>
  );
}
