// Pieces of the teacher's class pages (Teach, the class page, the library):
// the assignment form, announcements, class questions and co-teachers.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  addAssignments, addClassPost, deleteClassPost, addClassQuestion, deleteClassQuestion,
  listClassTeachers, addCoTeacher, removeCoTeacher,
} from '../../lib/supabaseClient';
import { getPlaces, pick } from '../../lib/content';
import { formatDue } from '../../lib/dates';
import { endOfDay } from '../../lib/teachPlan';
import { LANGUAGE_NAMES } from '../../lib/assignments';
import { QUIZ_BOOKS, QUIZ_CHAPTERS, allBooks, bookLabel, getBookById, parseChapters } from '../../data/books';
import { teachStrings } from './teachStrings';
import styles from '../../pages/Classes.module.css';

// New assignments pick one of these first. ('custom' — the old class
// questions — still plays for assignments made before the library.)
const KINDS = ['quiz', 'test', 'reading', 'discussion', 'map'];
const kindKey = (k) => `classes.kind${k[0].toUpperCase()}${k.slice(1)}`;
const MAX_PLACES = 20;
const EMPTY_FORM = {
  kind: null, quizKey: '', testSlug: '', due: '', count: '10', book: '', chapters: '', mode: '', retries: true, prompt: '', placeIds: [],
};

// Search the map's places and pick up to MAX_PLACES for a map activity.
function PlacePicker({ value, onChange }) {
  const { t } = useLanguage();
  const [places, setPlaces] = useState(null);
  const [search, setSearch] = useState('');
  useEffect(() => {
    getPlaces().then(setPlaces).catch(() => setPlaces([]));
  }, []);
  const byId = Object.fromEntries((places || []).map((p) => [p.id, p]));
  const q = search.trim().toLowerCase();
  const matches = (places || [])
    .filter((p) => !value.includes(p.id))
    .filter((p) => p.name.toLowerCase().includes(q) || (p.aliases || []).some((a) => a.toLowerCase().includes(q)))
    .slice(0, 8);

  return (
    <div className={styles.label}>
      {t('classes.placesLabel', { n: value.length, max: MAX_PLACES })}
      {value.length > 0 && (
        <div className={styles.chipRow}>
          {value.map((id) => (
            <button
              type="button"
              key={id}
              className={styles.placeChip}
              onClick={() => onChange(value.filter((x) => x !== id))}
              title={t('classes.remove')}
            >
              {byId[id]?.name ?? id} ×
            </button>
          ))}
        </div>
      )}
      {value.length < MAX_PLACES && (
        <>
          <input
            className={styles.input}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('classes.searchPlaces')}
          />
          {q && (
            <ul className={styles.placeResults}>
              {matches.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => { onChange([...value, p.id]); setSearch(''); }}>{p.name}</button>
                </li>
              ))}
              {matches.length === 0 && <li className={styles.meta}>{t('map.noMatches')}</li>}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

// `others` are the teacher's other classes, which can get the same assignment.
export function AssignForm({ cls, others = [], quizzes, tests, sets, onDone, onCancel }) {
  const { language, t } = useLanguage();
  const s = teachStrings(language);
  const [form, setForm] = useState(EMPTY_FORM);
  const [also, setAlso] = useState([]); // ids of other classes
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const { kind } = form;
  const isQuiz = kind === 'quiz';
  // Library sets are picked in the same lists, as "set:<id>".
  const quizSetId = isQuiz && form.quizKey.startsWith('set:') ? form.quizKey.slice(4) : null;
  const testSetId = kind === 'test' && form.testSlug.startsWith('set:') ? form.testSlug.slice(4) : null;
  const librarySets = (k) => sets.filter((x) => x.kind === k);
  const usesQuestions = isQuiz || kind === 'custom';
  const textKind = kind === 'reading' || kind === 'discussion';
  const bankSize = (cls.class_questions || []).length;
  const books = isQuiz && !quizSetId ? QUIZ_BOOKS[form.quizKey] : null;
  // Chapters can be narrowed for single-book quizzes, once a book is picked in
  // a multi-book quiz, and for any book in a reading or discussion.
  const maxChapters = isQuiz
    ? (books ? (form.book ? getBookById(form.book).chapters : null) : QUIZ_CHAPTERS[form.quizKey])
    : (textKind && form.book ? getBookById(form.book).chapters : null);
  const ready = {
    quiz: Boolean(form.quizKey),
    custom: bankSize > 0,
    reading: Boolean(form.book),
    discussion: Boolean(form.prompt.trim()),
    map: form.placeIds.length > 0,
    test: Boolean(form.testSlug),
  }[kind];
  const showOptions = (isQuiz && form.quizKey) || (kind === 'custom' && bankSize > 0);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!ready) {
      setError(t({
        quiz: 'classes.errGeneric', custom: 'classes.errBank', reading: 'classes.errBook',
        discussion: 'classes.errPrompt', map: 'classes.errPlaces', test: 'classes.errTest',
      }[kind]));
      return;
    }
    const count = Number(form.count);
    if (usesQuestions && (!Number.isInteger(count) || count < 1 || count > 50)) {
      setError(t('classes.errCount'));
      return;
    }
    let chapters = form.chapters.trim();
    if (chapters && maxChapters) {
      try {
        parseChapters(chapters, maxChapters);
      } catch {
        setError(t('classes.errChapters', { n: maxChapters }));
        return;
      }
    } else {
      chapters = '';
    }
    setBusy(true);
    try {
      const assignment = {
        kind,
        quizKey: quizSetId ? null : form.quizKey,
        setId: quizSetId || testSetId || undefined,
        dueAt: endOfDay(form.due),
        questionCount: usesQuestions && !quizSetId ? count : 10,
        chapters,
        book: isQuiz ? (books ? form.book : '') : textKind ? form.book : '',
        mode: usesQuestions ? form.mode : '',
        allowRetries: usesQuestions || kind === 'test' ? form.retries : true,
        prompt: form.prompt.trim(),
        placeIds: form.placeIds,
        testSlug: testSetId ? null : form.testSlug,
      };
      await addAssignments([cls.id, ...also].map((classId) => ({ ...assignment, classId })));
      setForm(EMPTY_FORM);
      onDone();
    } catch {
      setError(t('classes.errGeneric'));
    } finally {
      setBusy(false);
    }
  }

  // Step 1: what kind of assignment.
  if (!kind) {
    return (
      <div>
        <p className={styles.sectionLabel} style={{ marginTop: 0 }}>{t('classes.pickKind')}</p>
        <div className={styles.kindCards}>
          {KINDS.map((k) => (
            <button key={k} type="button" className={styles.kindCard} onClick={() => { setForm({ ...EMPTY_FORM, kind: k }); setError(''); }}>
              <strong>{t(kindKey(k))}</strong>
              <span>{t(`${kindKey(k)}Desc`)}</span>
            </button>
          ))}
        </div>
        {onCancel && (
          <div className={styles.buttonRow} style={{ marginTop: 10 }}>
            <button type="button" className={styles.textBtn} onClick={onCancel}>{t('library.cancel')}</button>
          </div>
        )}
      </div>
    );
  }

  // Step 2: only that kind's options.
  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.kindHead}>
        <strong>{t(kindKey(kind))}</strong>
        <button type="button" className={styles.textBtn} onClick={() => { setForm({ ...EMPTY_FORM, due: form.due }); setError(''); }}>
          {t('classes.changeKind')}
        </button>
      </div>

      {kind === 'custom' && (
        <p className={styles.hint}>
          {bankSize > 0 ? t('classes.customHint', { n: bankSize }) : t('classes.customEmpty')}
        </p>
      )}

      {kind === 'map' && <PlacePicker value={form.placeIds} onChange={(ids) => set('placeIds', ids)} />}

      {(kind === 'discussion' || kind === 'map') && (
        <label className={styles.label}>
          {kind === 'discussion' ? t('classes.prompt') : t('classes.mapInstructions')}
          <textarea
            className={styles.input}
            rows={kind === 'discussion' ? 3 : 2}
            maxLength={1000}
            value={form.prompt}
            onChange={(e) => set('prompt', e.target.value)}
            placeholder={kind === 'discussion' ? t('classes.promptPlaceholder') : t('classes.mapInstructionsPlaceholder')}
          />
        </label>
      )}

      {textKind && (
        <div className={styles.row}>
          <label className={styles.label}>
            {kind === 'reading' ? t('classes.book') : t('classes.bookOptional')}
            <select
              className={styles.input}
              value={form.book}
              onChange={(e) => setForm({ ...form, book: e.target.value, chapters: '' })}
            >
              <option value="">—</option>
              {allBooks.map((b) => <option key={b.id} value={b.id}>{bookLabel(b.id, language)}</option>)}
            </select>
          </label>
          {maxChapters && (
            <label className={styles.label}>
              {t('classes.chapters')}
              <input
                className={styles.input}
                dir="ltr"
                value={form.chapters}
                onChange={(e) => set('chapters', e.target.value)}
                placeholder={t('quiz.chaptersAll', { n: maxChapters })}
              />
            </label>
          )}
        </div>
      )}

      {kind === 'test' && (
        <p className={styles.hint}>{t('classes.testHint')}</p>
      )}

      <div className={styles.row}>
        {kind === 'test' && (
          <label className={styles.label}>
            {t('classes.assignTest')}
            <select className={styles.input} value={form.testSlug} onChange={(e) => set('testSlug', e.target.value)}>
              <option value="">—</option>
              {librarySets('test').length > 0 && (
                <optgroup label={t('library.title')}>
                  {librarySets('test').map((x) => <option key={x.id} value={`set:${x.id}`}>{x.title}</option>)}
                </optgroup>
              )}
              <optgroup label={t('library.readyMade')}>
                {tests.map((x) => (
                  <option key={x.slug} value={x.slug}>
                    {pick(x, 'title', language)} ({t('tests.questions', { n: x.questions.length })})
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        )}
        {isQuiz && (
          <label className={styles.label}>
            {t('classes.assignQuiz')}
            <select
              className={styles.input}
              value={form.quizKey}
              onChange={(e) => setForm({ ...form, quizKey: e.target.value, book: '', chapters: '' })}
            >
              <option value="">—</option>
              {librarySets('quiz').length > 0 && (
                <optgroup label={t('library.title')}>
                  {librarySets('quiz').map((x) => <option key={x.id} value={`set:${x.id}`}>{x.title}</option>)}
                </optgroup>
              )}
              <optgroup label={t('library.siteQuizzes')}>
                {quizzes.map((q) => <option key={q.key} value={q.key}>{pick(q, 'label', language)}</option>)}
              </optgroup>
            </select>
          </label>
        )}
        <label className={styles.label}>
          {t('classes.dueDate')}
          <input className={styles.input} type="date" value={form.due} onChange={(e) => set('due', e.target.value)} />
        </label>
      </div>

      {showOptions && (
        <>
          <div className={styles.row}>
            {!quizSetId && (
              <label className={styles.label}>
                {t('classes.questionCount')}
                <input
                  className={styles.input}
                  type="number"
                  min="1"
                  max="50"
                  value={form.count}
                  onChange={(e) => set('count', e.target.value)}
                />
              </label>
            )}
            <label className={styles.label}>
              {t('classes.answerMode')}
              <select className={styles.input} value={form.mode} onChange={(e) => set('mode', e.target.value)}>
                <option value="">{t('classes.modeStudentPicks')}</option>
                <option value="choice">{t('quizPlayer.modeChoice')}</option>
                <option value="free">{t('quizPlayer.modeFree')}</option>
              </select>
            </label>
          </div>
          {isQuiz && (
            <div className={styles.row}>
              {books && (
                <label className={styles.label}>
                  {t('classes.book')}
                  <select
                    className={styles.input}
                    value={form.book}
                    onChange={(e) => setForm({ ...form, book: e.target.value, chapters: '' })}
                  >
                    <option value="">{t('classes.allBooks')}</option>
                    {books.map((b) => <option key={b} value={b}>{bookLabel(b, language)}</option>)}
                  </select>
                </label>
              )}
              {maxChapters && (
                <label className={styles.label}>
                  {t('classes.chapters')}
                  <input
                    className={styles.input}
                    dir="ltr"
                    value={form.chapters}
                    onChange={(e) => set('chapters', e.target.value)}
                    placeholder={t('quiz.chaptersAll', { n: maxChapters })}
                  />
                </label>
              )}
            </div>
          )}
          <label className={styles.check}>
            <input type="checkbox" checked={form.retries} onChange={(e) => set('retries', e.target.checked)} />
            {t('classes.allowRetries')}
          </label>
        </>
      )}
      {kind === 'test' && form.testSlug && (
        <label className={styles.check}>
          <input type="checkbox" checked={form.retries} onChange={(e) => set('retries', e.target.checked)} />
          {t('classes.allowRetries')}
        </label>
      )}
      {(isQuiz || kind === 'test') && (
        <p className={styles.hint}>
          {t('library.makeOwnHint')} <Link to="/teach/library">{t('library.title')}</Link>
        </p>
      )}
      {others.length > 0 && kind !== 'custom' && (
        <div className={styles.label} role="group" aria-label={s.alsoAssign}>
          {s.alsoAssign}
          <div className={styles.kindTabs}>
            {others.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={also.includes(c.id)}
                className={`${styles.kindTab} ${also.includes(c.id) ? styles.dayOn : ''}`}
                onClick={() => setAlso(also.includes(c.id) ? also.filter((x) => x !== c.id) : [...also, c.id])}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {error && <div className={styles.error}>{error}</div>}
      <div className={styles.buttonRow}>
        <button className={styles.primary} type="submit" disabled={!ready || busy}>
          {busy ? t('login.pleaseWait') : t('classes.assignBtn')}
        </button>
        {onCancel && <button type="button" className={styles.textBtn} onClick={onCancel}>{t('library.cancel')}</button>}
      </div>
    </form>
  );
}

const EMPTY_QUESTION = { question: '', options: ['', '', '', ''], correct: 0 };

// The class's own question bank (assigned with the "Class questions" kind).
export function ClassQuestions({ cls, onChange }) {
  const { t } = useLanguage();
  const questions = cls.class_questions || [];
  const [form, setForm] = useState(EMPTY_QUESTION);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function add(e) {
    e.preventDefault();
    setError('');
    const filled = form.options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
    if (!form.question.trim() || filled.length < 2) {
      setError(t('classes.errQuestion'));
      return;
    }
    const correctIndex = filled.findIndex((x) => x.i === form.correct);
    if (correctIndex < 0) {
      setError(t('classes.errCorrect'));
      return;
    }
    setBusy(true);
    try {
      await addClassQuestion({
        classId: cls.id, question: form.question.trim(), options: filled.map((x) => x.o), correctIndex,
      });
      setForm(EMPTY_QUESTION);
      onChange();
    } catch {
      setError(t('classes.errGeneric'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className={styles.bank}>
      <summary>{t('classes.classQuestions', { n: questions.length })}</summary>
      {questions.length > 0 && (
        <ul className={styles.list}>
          {questions.map((q) => (
            <li key={q.id} className={styles.item}>
              <div className={styles.itemMain} dir="auto">
                <div>{q.question}</div>
                <div className={styles.meta}>{t('classes.correctAnswer', { a: q.options[q.correct_index] })}</div>
              </div>
              <button
                type="button"
                className={`${styles.textBtn} ${styles.danger}`}
                onClick={async () => {
                  if (!window.confirm(t('classes.deleteQuestionConfirm'))) return;
                  try { await deleteClassQuestion(q.id); onChange(); } catch { setError(t('classes.errGeneric')); }
                }}
              >
                {t('classes.delete')}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className={styles.form} onSubmit={add} style={{ marginTop: 10 }}>
        <label className={styles.label}>
          {t('classes.newQuestion')}
          <textarea
            className={styles.input}
            rows={2}
            maxLength={500}
            dir="auto"
            value={form.question}
            onChange={(e) => setForm({ ...form, question: e.target.value })}
          />
        </label>
        <div className={styles.optionGrid}>
          {form.options.map((o, i) => (
            <label key={i} className={styles.optionRow}>
              <input
                type="radio"
                name={`correct-${cls.id}`}
                checked={form.correct === i}
                onChange={() => setForm({ ...form, correct: i })}
                aria-label={t('classes.markCorrect')}
              />
              <input
                className={styles.input}
                dir="auto"
                maxLength={200}
                value={o}
                onChange={(e) => setForm({ ...form, options: form.options.map((x, j) => (j === i ? e.target.value : x)) })}
                placeholder={t('classes.optionN', { n: i + 1 })}
              />
            </label>
          ))}
        </div>
        <p className={styles.hint}>{t('classes.optionsHint')}</p>
        {error && <div className={styles.error}>{error}</div>}
        <button className={styles.secondary} type="submit" disabled={busy} style={{ alignSelf: 'flex-start' }}>
          {t('classes.addQuestion')}
        </button>
      </form>
    </details>
  );
}

export function Announcements({ cls, onChange }) {
  const { language, t } = useLanguage();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const posts = [...(cls.class_posts || [])].sort((a, b) => b.created_at.localeCompare(a.created_at));

  async function post(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    try {
      await addClassPost(cls.id, text.trim());
      setText('');
      onChange();
    } catch {
      setError(t('classes.errGeneric'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className={styles.sectionLabel}>{t('classes.announcements')}</p>
      <form className={styles.form} onSubmit={post}>
        <textarea
          className={styles.input}
          rows={2}
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('classes.postPlaceholder')}
        />
        <button className={styles.secondary} type="submit" disabled={busy || !text.trim()} style={{ alignSelf: 'flex-start' }}>
          {t('classes.postBtn')}
        </button>
      </form>
      {error && <div className={styles.error}>{error}</div>}
      {posts.length > 0 && (
        <ul className={styles.list} style={{ marginTop: 10 }}>
          {posts.map((p) => (
            <li key={p.id} className={styles.item}>
              <div className={styles.itemMain}>
                <div className={styles.postBody}>{p.body}</div>
                <div className={styles.meta}>{formatDue(p.created_at, language)}</div>
              </div>
              <button
                className={`${styles.textBtn} ${styles.danger}`}
                onClick={async () => {
                  if (!window.confirm(t('classes.deletePostConfirm'))) return;
                  try { await deleteClassPost(p.id); onChange(); } catch { setError(t('classes.errGeneric')); }
                }}
              >
                {t('classes.delete')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}


// Everyone teaching this class. The creator adds and removes co-teachers;
// a co-teacher can remove themselves.
export function ClassTeachers({ cls, isCreator, onLeave }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [teachers, setTeachers] = useState(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    listClassTeachers(cls.id).then(setTeachers).catch(() => setTeachers([]));
  }, [cls.id]);
  useEffect(() => { load(); }, [load]);

  async function add(e) {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setError('');
    try {
      await addCoTeacher(cls.id, email.trim());
      setEmail('');
      load();
    } catch (err) {
      setError(/no teacher account/i.test(err.message || '') ? t('classes.errNoTeacher') : t('classes.errGeneric'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(teacher) {
    const self = teacher.user_id === user.id;
    if (!window.confirm(self ? t('classes.leaveTeachingConfirm') : t('classes.removeTeacherConfirm', { name: teacher.name || teacher.email }))) return;
    try {
      await removeCoTeacher(cls.id, teacher.user_id);
      if (self) onLeave(); else load();
    } catch {
      setError(t('classes.errGeneric'));
    }
  }

  return (
    <details className={styles.bank}>
      <summary>{t('classes.teachersTitle', { n: teachers?.length ?? 1 })}</summary>
      <ul className={styles.list}>
        {(teachers || []).map((tch) => (
          <li key={tch.user_id} className={styles.item}>
            <div className={styles.itemMain}>
              <div>{tch.name || tch.email}</div>
              <div className={styles.meta}>
                <span dir="ltr">{tch.email}</span>{tch.is_creator && <> · {t('classes.creator')}</>}
              </div>
            </div>
            {!tch.is_creator && (isCreator || tch.user_id === user.id) && (
              <button type="button" className={`${styles.textBtn} ${styles.danger}`} onClick={() => remove(tch)}>
                {tch.user_id === user.id ? t('classes.leaveTeaching') : t('classes.remove')}
              </button>
            )}
          </li>
        ))}
      </ul>
      {isCreator && (
        <form className={styles.row} onSubmit={add} style={{ marginTop: 8 }}>
          <label className={styles.label}>
            {t('classes.addTeacher')}
            <input
              className={styles.input}
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teacher@school.org"
            />
          </label>
          <button className={styles.secondary} type="submit" disabled={busy || !email.trim()}>{t('classes.addTeacherBtn')}</button>
        </form>
      )}
      {isCreator && <p className={styles.hint}>{t('classes.addTeacherHint')}</p>}
      {error && <div className={styles.error}>{error}</div>}
    </details>
  );
}
