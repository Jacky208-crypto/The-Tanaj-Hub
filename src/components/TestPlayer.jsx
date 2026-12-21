import { useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { allBooks, bookLabel } from '../data/books';
import { ReportAnalysis } from './QuizReport';
import { MARKS, answerTexts, dirOf, field, formatTime, optionsOf, variants } from '../lib/tests';
import styles from './TestPlayer.module.css';

const LETTERS = 'ABCDEF';

// Saved progress, so a refresh (or a failed submit) never loses answers.
const load = (key) => {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
};
const save = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
};

// A full-length test: jump between questions, skip and flag, no feedback until
// you submit. Multiple-choice items are marked automatically; short-answer
// items are self-checked against the model answer afterwards.
//
//   items          [{type: 'mc' | 'free', …}] in paper order
//   minutes        time limit (null = untimed, shows a stopwatch)
//   languages      shown together, e.g. ['english', 'hebrew']
//   storageKey     where progress is kept in localStorage
//   onExit         back to wherever the test was started
//   onResult       called once with {score, total, mode, details} on the results page
//   saveNote       a line under the score ("Saved for your class")
export default function TestPlayer({
  title, items, minutes, languages, storageKey, onExit, onRestart, exitLabel, onResult, saveNote,
}) {
  const { t, language } = useLanguage();
  const saved = useMemo(() => load(storageKey), [storageKey]);
  const [index, setIndex] = useState(saved?.index ?? 0);
  const [answers, setAnswers] = useState(saved?.answers ?? {}); // item index → option index | typed text
  const [flags, setFlags] = useState(new Set(saved?.flags ?? []));
  const [phase, setPhase] = useState('taking'); // taking → confirm → grading → done
  const [marks, setMarks] = useState({}); // free item index → 'right' | 'partly' | 'missed'
  const [onlyMissed, setOnlyMissed] = useState(false);
  const [now, setNow] = useState(Date.now());
  // Start time is remembered so the clock keeps running across a refresh.
  const [startedAt] = useState(saved?.startedAt ?? Date.now());
  const limit = minutes ? minutes * 60 : null;
  const elapsed = Math.floor((now - startedAt) / 1000);
  const remaining = limit ? limit - elapsed : null;
  const timeUp = remaining !== null && remaining <= 0;
  const topRef = useRef(null);

  const hasFree = items.some((i) => i.type === 'free');
  const answered = (i) => (items[i].type === 'free' ? String(answers[i] ?? '').trim() !== '' : answers[i] !== undefined);
  const blankCount = items.filter((_, i) => !answered(i)).length;

  // Persist progress while taking the test.
  useEffect(() => {
    if (phase === 'taking' || phase === 'confirm') save(storageKey, { index, answers, flags: [...flags], startedAt });
  }, [storageKey, index, answers, flags, startedAt, phase]);

  // Clock, only while the test is open.
  useEffect(() => {
    if (phase === 'done' || phase === 'grading') return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [phase]);

  // Time's up: hand the paper in.
  useEffect(() => {
    if (timeUp && (phase === 'taking' || phase === 'confirm')) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp, phase]);

  const go = (i) => {
    setIndex(Math.min(Math.max(i, 0), items.length - 1));
    topRef.current?.scrollIntoView({ block: 'nearest' });
  };
  const setAnswer = (i, value) => setAnswers((a) => {
    const next = { ...a };
    if (value === undefined || value === '') delete next[i]; else next[i] = value;
    return next;
  });
  const toggleFlag = (i) => setFlags((f) => {
    const next = new Set(f);
    if (next.has(i)) next.delete(i); else next.add(i);
    return next;
  });

  const finish = () => {
    try { localStorage.removeItem(storageKey); } catch { /* ignore */ }
    setPhase(hasFree ? 'grading' : 'done');
  };

  // ---- results ----
  const result = (i) => {
    const item = items[i];
    if (item.type === 'free') {
      if (!answered(i) && !marks[i]) return 'blank';
      return marks[i] || 'missed';
    }
    if (answers[i] === undefined) return 'blank';
    return answers[i] === item.correct_index ? 'right' : 'wrong';
  };
  const points = (i) => {
    const r = result(i);
    return r === 'right' ? 1 : r === 'partly' ? MARKS.partly : 0;
  };
  const score = items.reduce((sum, _, i) => sum + points(i), 0);

  // Points per sefer, and per section for papers that have sections.
  const breakdowns = () => {
    const group = (keyOf, labelOf) => {
      const rows = [];
      items.forEach((item, i) => {
        const key = keyOf(item);
        if (!key) return;
        let row = rows.find((r) => r.key === key);
        if (!row) {
          row = { key, label: labelOf(item), points: 0, count: 0 };
          rows.push(row);
        }
        row.points += points(i);
        row.count += 1;
      });
      return rows;
    };
    const order = (id) => allBooks.findIndex((b) => b.id === id);
    return {
      // In Tanach order.
      bySefer: group((item) => item.book, (item) => bookLabel(item.book, language))
        .sort((a, b) => order(a.key) - order(b.key)),
      bySection: group((item) => field(item, 'section', 'english'), (item) => field(item, 'section', languages[0])),
    };
  };

  // The report as QuizReport details (saved with an assignment attempt).
  const details = () => items.map((item, i) => {
    const r = result(i);
    const lang = languages[0];
    return {
      quiz_key: null,
      book: item.book || null,
      chapter: item.chapter || null,
      mode: item.type === 'free' ? 'free' : 'choice',
      lang,
      question: field(item, 'question', lang),
      answer: item.type === 'free'
        ? String(answers[i] ?? '').trim()
        : answers[i] === undefined ? '' : optionsOf(item, lang)[answers[i]],
      correct: answerTexts(item, [lang])[0]?.text || '',
      result: r === 'right' ? 'right' : r === 'partly' ? 'half' : 'wrong',
    };
  });

  // Hand the results to the page once (an assignment saves them).
  const reported = useRef(false);
  useEffect(() => {
    if (phase !== 'done' || reported.current || !onResult) return;
    reported.current = true;
    onResult({
      score,
      total: items.length,
      mode: items.every((item) => item.type === 'free') ? 'free' : 'choice',
      details: details(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const questionLines = (item) => variants(languages, (l) => field(item, 'question', l));
  const status = (i) => {
    const a = answered(i);
    const f = flags.has(i);
    return a && f ? 'answeredFlagged' : a ? 'answered' : f ? 'flagged' : 'blank';
  };

  // ---- grading short answers ----
  if (phase === 'grading') {
    const free = items.map((item, i) => [item, i]).filter(([item]) => item.type === 'free');
    const unmarked = free.filter(([, i]) => !marks[i]).length;
    return (
      <div className={styles.wrap}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.lead}>{t('tests.gradeIntro')}</p>
        <ol className={styles.reviewList} dir={dirOf(languages[0])}>
          {free.map(([item, i]) => (
            <li key={i} className={styles.reviewItem} value={i + 1}>
              {questionLines(item).map((v) => (
                <p key={v.lang} className={styles.qText} dir={dirOf(v.lang)}>{v.text}</p>
              ))}
              <p className={styles.yours}>
                <span className={styles.label}>{t('tests.yourAnswer')}</span>{' '}
                <bdi>{String(answers[i] ?? '').trim() || t('tests.blank')}</bdi>
              </p>
              <p className={styles.model}>
                <span className={styles.label}>{t('tests.modelAnswer')}</span>{' '}
                {answerTexts(item, languages).map((v, n) => (
                  <span key={v.lang}>{n > 0 && ' / '}<bdi dir={dirOf(v.lang)}>{v.text}</bdi></span>
                ))}
                {variants(languages, (l) => field(item, 'source', l)).map((v) => (
                  <span key={v.lang} className={styles.source}> · <bdi dir={dirOf(v.lang)}>{v.text}</bdi></span>
                ))}
              </p>
              <div className={styles.marks} role="group" aria-label={t('tests.markYourself')}>
                {Object.keys(MARKS).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={marks[i] === m}
                    className={`${styles.markBtn} ${styles[`mark_${m}`]} ${marks[i] === m ? styles.markOn : ''}`}
                    onClick={() => setMarks((prev) => ({ ...prev, [i]: m }))}
                  >
                    {t(`tests.mark_${m}`)}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ol>
        <div className={styles.actions}>
          <button className={styles.primary} onClick={() => setPhase('done')}>
            {unmarked ? t('tests.skipMarking', { n: unmarked }) : t('tests.seeResults')}
          </button>
        </div>
      </div>
    );
  }

  // ---- results ----
  if (phase === 'done') {
    const shown = items.map((item, i) => [item, i]).filter(([, i]) => !onlyMissed || !['right'].includes(result(i)));
    const counts = { right: 0, partly: 0, wrong: 0, blank: 0 };
    items.forEach((_, i) => {
      const r = result(i);
      counts[r === 'missed' ? 'wrong' : r] += 1;
    });
    const { bySefer, bySection } = breakdowns();
    return (
      <div className={styles.wrap}>
        <h1 className={styles.title}>{title}</h1>
        <div className={styles.report}>
          <h2 className={styles.reportTitle}>{t('tests.reportTitle')}</h2>
          <ReportAnalysis
            rows={bySefer}
            score={score}
            total={items.length}
            extra={[{ title: t('tests.bySection'), rows: bySection }]}
          >
            <div className={styles.scoreParts}>
              <span>{t('tests.countRight', { n: counts.right })}</span>
              {counts.partly > 0 && <span>{t('tests.countPartly', { n: counts.partly })}</span>}
              <span>{t('tests.countWrong', { n: counts.wrong })}</span>
              <span>{t('tests.countBlank', { n: counts.blank })}</span>
              {limit && <span>{t('tests.timeUsed', { time: formatTime(Math.min(elapsed, limit)) })}</span>}
            </div>
            {saveNote && <p className={styles.saveNote}>{saveNote}</p>}
          </ReportAnalysis>
        </div>
        <h2 className={styles.reportTitle}>{t('quizReport.questions')}</h2>
        <label className={styles.check}>
          <input type="checkbox" checked={onlyMissed} onChange={(e) => setOnlyMissed(e.target.checked)} />
          {t('tests.onlyMissed')}
        </label>
        <ol className={styles.reviewList} dir={dirOf(languages[0])}>
          {shown.map(([item, i]) => {
            const r = result(i);
            return (
              <li key={i} className={`${styles.reviewItem} ${styles[`res_${r}`]}`} value={i + 1}>
                {item.book && (
                  <p className={styles.itemMeta}>
                    {bookLabel(item.book, language)}
                    {item.chapter ? ` · ${t('quizReport.perek', { n: item.chapter })}` : ''}
                  </p>
                )}
                {questionLines(item).map((v) => (
                  <p key={v.lang} className={styles.qText} dir={dirOf(v.lang)}>{v.text}</p>
                ))}
                <p className={styles.yours}>
                  <span className={styles.label}>{t('tests.yourAnswer')}</span>{' '}
                  <bdi>
                    {item.type === 'free'
                      ? String(answers[i] ?? '').trim() || t('tests.blank')
                      : answers[i] === undefined ? t('tests.blank') : optionsOf(item, languages[0])[answers[i]]}
                  </bdi>
                  <span className={styles.badge}>{t(`tests.result_${r}`)}</span>
                </p>
                {r !== 'right' && (
                  <p className={styles.model}>
                    <span className={styles.label}>{t('tests.modelAnswer')}</span>{' '}
                    {answerTexts(item, languages).map((v, n) => (
                      <span key={v.lang}>{n > 0 && ' / '}<bdi dir={dirOf(v.lang)}>{v.text}</bdi></span>
                    ))}
                    {variants(languages, (l) => field(item, 'source', l)).map((v) => (
                      <span key={v.lang} className={styles.source}> · <bdi dir={dirOf(v.lang)}>{v.text}</bdi></span>
                    ))}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
        <div className={styles.actions}>
          {onRestart && <button className={styles.primary} onClick={onRestart}>{t('tests.tryAgain')}</button>}
          <button className={styles.secondary} onClick={onExit}>{exitLabel || t('tests.backToTests')}</button>
        </div>
      </div>
    );
  }

  // ---- taking the test ----
  const item = items[index];
  const flagged = flags.has(index);
  return (
    <div className={styles.wrap} ref={topRef}>
      <div className={styles.bar}>
        <button className={styles.back} onClick={() => { if (window.confirm(t('tests.leaveConfirm'))) onExit(); }}>
          {t('tests.leave')}
        </button>
        <h1 className={styles.barTitle}>{title}</h1>
        <div
          className={`${styles.clock} ${remaining !== null && remaining <= 60 ? styles.clockLow : ''}`}
          role="timer"
          aria-label={remaining !== null ? t('tests.timeLeft') : t('tests.timeElapsed')}
        >
          {formatTime(remaining !== null ? remaining : elapsed)}
        </div>
        <button className={styles.submit} onClick={() => setPhase('confirm')}>{t('tests.submit')}</button>
      </div>

      <div className={styles.grid} role="group" aria-label={t('tests.navigator')}>
        {items.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-current={i === index ? 'true' : undefined}
            aria-label={t('tests.gotoQuestion', { n: i + 1, status: t(`tests.status_${status(i)}`) })}
            className={`${styles.cell} ${styles[`cell_${status(i)}`]} ${i === index ? styles.cellNow : ''}`}
            onClick={() => go(i)}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <div className={styles.legend}>
        {['answered', 'flagged', 'answeredFlagged', 'blank'].map((s) => (
          <span key={s}><i className={`${styles.swatch} ${styles[`cell_${s}`]}`} />{t(`tests.status_${s}`)}</span>
        ))}
      </div>

      {phase === 'confirm' && (
        <div className={styles.confirm} role="alertdialog" aria-label={t('tests.submit')}>
          <p><strong>{t('tests.confirmTitle')}</strong></p>
          <p>{t('tests.confirmBody', { blank: blankCount, flagged: flags.size })}</p>
          <div className={styles.actions}>
            <button className={styles.secondary} onClick={() => setPhase('taking')}>{t('tests.keepGoing')}</button>
            {(blankCount > 0 || flags.size > 0) && (
              <button
                className={styles.secondary}
                onClick={() => {
                  const first = items.findIndex((_, i) => !answered(i) || flags.has(i));
                  setPhase('taking');
                  go(first < 0 ? 0 : first);
                }}
              >
                {t('tests.reviewMarked')}
              </button>
            )}
            <button className={styles.primary} onClick={finish}>{t('tests.submitNow')}</button>
          </div>
        </div>
      )}

      <section className={styles.card} aria-labelledby="q-heading">
        <div className={styles.cardHead}>
          <span id="q-heading" className={styles.qCount}>{t('tests.questionOf', { n: index + 1, total: items.length })}</span>
          <button
            type="button"
            aria-pressed={flagged}
            className={`${styles.flag} ${flagged ? styles.flagOn : ''}`}
            onClick={() => toggleFlag(index)}
          >
            ⚑ {t('tests.flag')}
          </button>
        </div>

        {variants(languages, (l) => field(item, 'section', l)).length > 0 && (
          <p className={styles.section}>
            {variants(languages, (l) => field(item, 'section', l)).map((v, n) => (
              <span key={v.lang}>{n > 0 && ' / '}<bdi dir={dirOf(v.lang)}>{v.text}</bdi></span>
            ))}
          </p>
        )}
        {questionLines(item).map((v) => (
          <p key={v.lang} className={styles.qText} dir={dirOf(v.lang)} lang={v.lang.slice(0, 2)}>{v.text}</p>
        ))}

        {item.type === 'free' ? (
          <textarea
            className={styles.textarea}
            value={answers[index] ?? ''}
            onChange={(e) => setAnswer(index, e.target.value)}
            placeholder={t('tests.typeAnswer')}
            aria-label={t('tests.typeAnswer')}
            rows={4}
          />
        ) : (
          <div className={styles.options} role="radiogroup" aria-label={t('tests.options')}>
            {(item.options_en || []).map((_, i) => {
              const on = answers[index] === i;
              return (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={`${styles.option} ${on ? styles.optionOn : ''}`}
                  // Pressing the chosen option again clears it.
                  onClick={() => setAnswer(index, on ? undefined : i)}
                >
                  <span className={styles.letter}>{LETTERS[i]}.</span>
                  <span className={styles.optionText}>
                    {variants(languages, (l) => optionsOf(item, l)[i]).map((v) => (
                      <span key={v.lang} dir={dirOf(languages[0])}>
                        <bdi dir={dirOf(v.lang)}>{v.text}</bdi>
                      </span>
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <div className={styles.nav}>
        <button className={styles.secondary} disabled={index === 0} onClick={() => go(index - 1)}>{t('tests.previous')}</button>
        <button className={styles.secondary} disabled={index === items.length - 1} onClick={() => go(index + 1)}>
          {answered(index) ? t('tests.next') : t('tests.skip')}
        </button>
      </div>
    </div>
  );
}
