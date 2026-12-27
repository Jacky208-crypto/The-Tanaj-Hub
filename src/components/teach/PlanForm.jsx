import { useMemo, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { allBooks, bookLabel, getBookById } from '../../data/books';
import { addAssignments } from '../../lib/supabaseClient';
import { bankQuizFor } from '../../lib/library';
import { MAX_PLAN, buildPlan, dateInput, dayFrom, planAssignment } from '../../lib/teachPlan';
import { teachStrings } from './teachStrings';
import styles from '../../pages/Classes.module.css';

const LOCALE = { english: 'en', spanish: 'es', hebrew: 'he' };
// Sunday to Friday; Shabbat is never a lesson day.
const WEEK = [0, 1, 2, 3, 4, 5];

// "Plan a sefer": previews every assignment, then creates them together.
//   onDone  gets the new assignments' ids (so they can be undone)
export default function PlanForm({ classId, onDone, onCancel }) {
  const { language } = useLanguage();
  const s = teachStrings(language);
  const [form, setForm] = useState(() => ({
    book: 'bereshit', chapters: '', start: dateInput(new Date()), weekdays: [1, 2, 3, 4, 5], perLesson: '1', quizEvery: '5', skipYomTov: true,
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (fields) => { setForm((f) => ({ ...f, ...fields })); setError(''); };
  const info = getBookById(form.book);
  const hasBank = Boolean(bankQuizFor(form.book));

  const { rows, problem } = useMemo(() => {
    try {
      return { rows: buildPlan({ ...form, perLesson: Number(form.perLesson), quizEvery: Number(form.quizEvery) }), problem: '' };
    } catch {
      return { rows: [], problem: s.errPerakim(getBookById(form.book).chapters) };
    }
  }, [form, s]);
  const tooLong = rows.length > MAX_PLAN;
  const dayName = (d, weekday) => new Intl.DateTimeFormat(LOCALE[language], { weekday }).format(new Date(2026, 1, 1 + d)); // 1 Feb 2026 is a Sunday
  const dayText = (text) => new Intl.DateTimeFormat(LOCALE[language], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(dayFrom(text));
  const hebrewDay = (text) => new Intl.DateTimeFormat(`${LOCALE[language]}-u-ca-hebrew`, { day: 'numeric', month: 'long' }).format(dayFrom(text));
  const quizzes = rows.filter((r) => r.kind === 'quiz').length;

  async function create() {
    setBusy(true);
    setError('');
    try {
      const made = await addAssignments(rows.map((r) => planAssignment(r, { book: form.book, classId, questionCount: 10 })));
      onDone(made.map((a) => a.id));
    } catch {
      setError(s.error);
      setBusy(false);
    }
  }

  return (
    <div className={styles.form}>
      <div>
        <strong>{s.planTitle}</strong>
        <p className={styles.hint}>{s.planLead}</p>
      </div>
      <div className={styles.row}>
        <label className={styles.label}>
          {s.sefer}
          <select className={styles.input} value={form.book} onChange={(e) => set({ book: e.target.value, chapters: '' })}>
            {allBooks.map((b) => <option key={b.id} value={b.id}>{bookLabel(b.id, language)}</option>)}
          </select>
        </label>
        <label className={styles.label}>
          {s.perakimOptional}
          <input className={styles.input} dir="ltr" value={form.chapters} placeholder={s.allPerakim(info.chapters)} onChange={(e) => set({ chapters: e.target.value })} />
        </label>
        <label className={styles.label}>
          {s.planStart}
          <input className={styles.input} type="date" value={form.start} onChange={(e) => set({ start: e.target.value })} />
        </label>
      </div>
      <div className={styles.row}>
        <label className={styles.label}>
          {s.perLesson}
          <select className={styles.input} value={form.perLesson} onChange={(e) => set({ perLesson: e.target.value })}>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className={styles.label}>
          {s.quizEvery}
          <select className={styles.input} value={hasBank ? form.quizEvery : '0'} disabled={!hasBank} onChange={(e) => set({ quizEvery: e.target.value })}>
            <option value="0">{s.quizNone}</option>
            {[3, 5, 10].map((n) => <option key={n} value={n}>{s.quizAfter(n)}</option>)}
          </select>
        </label>
      </div>
      {!hasBank && <p className={styles.hint} style={{ marginTop: 0 }}>{s.quizNoBank}</p>}
      <div className={styles.label} role="group" aria-label={s.planDays}>
        {s.planDays}
        <div className={styles.kindTabs}>
          {WEEK.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={form.weekdays.includes(d)}
              aria-label={dayName(d, 'long')}
              className={`${styles.kindTab} ${form.weekdays.includes(d) ? styles.dayOn : ''}`}
              onClick={() => set({ weekdays: form.weekdays.includes(d) ? form.weekdays.filter((x) => x !== d) : [...form.weekdays, d] })}
            >
              {dayName(d, 'short')}
            </button>
          ))}
        </div>
      </div>
      <label className={styles.check}>
        <input type="checkbox" checked={form.skipYomTov} onChange={(e) => set({ skipYomTov: e.target.checked })} />
        {s.skipYomTov}
      </label>

      {rows.length > 0 && !tooLong && (
        <div>
          <p className={styles.hint} role="status">{s.planSummary(rows.length - quizzes, quizzes, dayText(rows.at(-1).date))}</p>
          <ul className={`${styles.list} ${styles.planList}`} tabIndex={0} aria-label={s.planTitle}>
            {rows.map((r) => (
              <li key={r.date} className={styles.item}>
                <span>{(r.kind === 'quiz' ? s.planQuiz : s.planRead)(`${bookLabel(form.book, language)} ${r.chapters}`)}</span>
                <span className={styles.meta}>{dayText(r.date)} · {hebrewDay(r.date)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {(error || problem || tooLong) && <div className={styles.error} role="alert">{error || problem || s.planTooLong(MAX_PLAN)}</div>}
      <div className={styles.buttonRow} style={{ marginTop: 0 }}>
        <button type="button" className={styles.primary} disabled={busy || !rows.length || tooLong} onClick={create}>{s.planCreate(tooLong ? 0 : rows.length)}</button>
        <button type="button" className={styles.textBtn} onClick={onCancel}>{s.cancel}</button>
      </div>
    </div>
  );
}
