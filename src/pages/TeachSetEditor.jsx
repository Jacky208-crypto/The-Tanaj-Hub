import { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getSet, saveSet } from '../lib/supabaseClient';
import { allBooks, bookLabel, getBookById } from '../data/books';
import {
  bankBooks, drawBank, ownQuestion, ownQuestionFields, setSize, sourceError,
} from '../lib/library';
import { LANGUAGES, dirOf, field, freeFromQuestion, itemFromQuestion, withSefer } from '../lib/tests';
import { usePageTitle } from '../lib/pageTitle';
import styles from './Classes.module.css';

const LETTERS = 'ABCDEF';
const EMPTY_OWN = { type: 'mc', question: '', options: ['', '', '', ''], correct: 0, answer: '', source: '', book: '', chapter: '' };
const NEW_SOURCE = { book: '', chapters: '', count: '10' };

// The editor for one library quiz or test: settings, bank rules, the
// teacher's own questions and, for a fixed paper, the locked questions.
export default function TeachSetEditor() {
  const { setId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading, isTeacher } = useAuth();
  const { language, t } = useLanguage();
  const isNew = setId === 'new';

  const [set, setSet] = useState(null);
  const [bank, setBank] = useState(null); // locked bank items of a fixed paper (null = not drawn)
  const [bankStale, setBankStale] = useState(false); // rules changed since the draw
  const [own, setOwn] = useState(EMPTY_OWN); // the own-question form
  const [editing, setEditing] = useState(null); // index of the own question being edited
  const [error, setError] = useState('');
  const [ownError, setOwnError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!isTeacher) return;
    if (isNew) {
      const kind = params.get('kind') === 'test' ? 'test' : 'quiz';
      setSet({
        kind, title: '', language, draw: 'fixed', format: kind === 'test' ? 'mc' : null,
        minutes: kind === 'test' ? 60 : null, sources: [{ ...NEW_SOURCE }], own_questions: [], items: null,
      });
      return;
    }
    getSet(setId)
      .then((row) => {
        if (!row) { setError(t('library.notFound')); return; }
        setSet(row);
        setBank(row.items ? row.items.filter((i) => !i.own) : null);
      })
      .catch(() => setError(t('classes.errGeneric')));
    // A new set picks its kind and language once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setId, isTeacher]);

  usePageTitle(set ? (set.title || t(set.kind === 'test' ? 'library.newTest' : 'library.newQuiz')) : t('library.title'));
  const books = useMemo(() => bankBooks(allBooks), []);

  if (!loading && !user) return <Navigate to="/login" state={{ from: '/teach/library' }} replace />;
  if (!set) {
    return (
      <div className={styles.page}><div className={styles.inner}>
        <button className={styles.back} onClick={() => navigate('/teach/library')}>{t('library.backToLibrary')}</button>
        {error ? <div className={styles.error}>{error}</div> : <p className={styles.hint}>{t('content.loading')}</p>}
      </div></div>
    );
  }
  if (!isNew && set.owner_id && set.owner_id !== user?.id) {
    return <Navigate to="/teach/library" replace />;
  }

  const isTest = set.kind === 'test';
  const change = (fields) => { setSet((s) => ({ ...s, ...fields })); setSaved(false); };
  const changeBankRules = (fields) => { change(fields); setBankStale(true); };
  const setSource = (i, fields) => changeBankRules({ sources: set.sources.map((s, n) => (n === i ? { ...s, ...fields } : s)) });
  const writingDir = dirOf(set.language);

  // ---- own questions ----
  const setOwnField = (k, v) => { setOwn((o) => ({ ...o, [k]: v })); setOwnError(''); };
  function saveOwn(e) {
    e.preventDefault();
    const filled = own.options.filter((o) => o.trim());
    if (!own.question.trim()) return setOwnError(t('library.errQuestion'));
    if (own.type === 'mc' && (filled.length < 2 || !own.options[own.correct]?.trim())) return setOwnError(t('library.errOptions'));
    if (own.type === 'free' && !own.answer.trim()) return setOwnError(t('library.errAnswer'));
    if (own.book && own.chapter && (!Number.isInteger(Number(own.chapter)) || Number(own.chapter) < 1
      || Number(own.chapter) > getBookById(own.book).chapters)) {
      return setOwnError(t('classes.errChapters', { n: getBookById(own.book).chapters }));
    }
    const item = ownQuestion(own, set.language);
    const list = editing === null
      ? [...set.own_questions, item]
      : set.own_questions.map((q, i) => (i === editing ? item : q));
    change({ own_questions: list });
    setOwn({ ...EMPTY_OWN, type: own.type, book: own.book });
    setEditing(null);
    return undefined;
  }
  const editOwn = (i) => { setOwn(ownQuestionFields(set.own_questions[i], set.language)); setEditing(i); setOwnError(''); };
  const removeOwn = (i) => {
    change({ own_questions: set.own_questions.filter((_, n) => n !== i) });
    if (editing === i) { setEditing(null); setOwn(EMPTY_OWN); }
  };
  const moveOwn = (i, d) => {
    const list = [...set.own_questions];
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    change({ own_questions: list });
  };

  // ---- the locked paper (fixed draw) ----
  async function drawPaper() {
    const rules = set.sources.filter((s) => s.book);
    const bad = rules.map(sourceError).find(Boolean);
    if (bad) { setError(t(bad)); return null; }
    const rows = await drawBank({ ...set, sources: rules });
    const items = rows.map(isTest && set.format === 'free' ? freeFromQuestion : itemFromQuestion).map(withSefer);
    setBank(items);
    setBankStale(false);
    setSaved(false);
    return items;
  }
  const removeBankItem = (i) => { setBank((b) => b.filter((_, n) => n !== i)); setSaved(false); };

  async function save() {
    setError('');
    if (!set.title.trim()) { setError(t('library.errTitle')); return; }
    const rules = set.sources.filter((s) => s.book);
    const bad = rules.map(sourceError).find(Boolean);
    if (bad) { setError(t(bad)); return; }
    if (isTest && set.minutes !== null && (!Number.isInteger(Number(set.minutes)) || set.minutes < 1 || set.minutes > 300)) {
      setError(t('library.errMinutes'));
      return;
    }
    if (!rules.length && !set.own_questions.length) { setError(t('library.errEmpty')); return; }
    setBusy(true);
    try {
      let items = null;
      if (set.draw === 'fixed') {
        const locked = bank && !bankStale ? bank : await drawPaper();
        if (!locked) return;
        items = [...locked, ...set.own_questions.map((q) => ({ ...q, own: true }))];
      }
      const row = await saveSet({
        ...set,
        title: set.title.trim(),
        sources: rules.map((s) => ({ book: s.book, chapters: s.chapters.trim(), count: Number(s.count) })),
        minutes: isTest && set.minutes ? Number(set.minutes) : null,
        items,
      });
      setSet(row);
      setSaved(true);
      if (isNew) navigate(`/teach/library/${row.id}`, { replace: true });
    } catch {
      setError(t('classes.errGeneric'));
    } finally {
      setBusy(false);
    }
  }

  const ownText = (q) => field(q, 'question', set.language);
  const paper = bank ? [...bank, ...set.own_questions.map((q) => ({ ...q, own: true }))] : null;

  return (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <div className={styles.inner}>
        <button className={styles.back} onClick={() => navigate('/teach/library')}>{t('library.backToLibrary')}</button>
        <h1 className={styles.title}>
          {isNew ? t(isTest ? 'library.newTest' : 'library.newQuiz') : set.title}
        </h1>

        {/* ---- settings ---- */}
        <div className={styles.card}>
          <div className={styles.form}>
            <label className={styles.label}>
              {t('library.name')}
              <input
                className={styles.input}
                maxLength={120}
                value={set.title}
                onChange={(e) => change({ title: e.target.value })}
                placeholder={t(isTest ? 'library.namePlaceholderTest' : 'library.namePlaceholderQuiz')}
              />
            </label>
            <div className={styles.row}>
              <label className={styles.label}>
                {t('library.writingLanguage')}
                <select className={styles.input} value={set.language} onChange={(e) => change({ language: e.target.value })}>
                  {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                </select>
              </label>
              {isTest && (
                <label className={styles.label}>
                  {t('library.bankFormat')}
                  <select className={styles.input} value={set.format || 'mc'} onChange={(e) => changeBankRules({ format: e.target.value })}>
                    <option value="mc">{t('quiz.formatMultipleChoice')}</option>
                    <option value="free">{t('quiz.formatFreeResponse')}</option>
                  </select>
                </label>
              )}
              {isTest && (
                <label className={styles.label}>
                  {t('tests.timeLimit')}
                  <input
                    className={styles.input}
                    type="number"
                    min="1"
                    max="300"
                    value={set.minutes ?? ''}
                    placeholder={t('tests.untimed')}
                    onChange={(e) => change({ minutes: e.target.value === '' ? null : Number(e.target.value) })}
                  />
                </label>
              )}
            </div>
            <div role="radiogroup" aria-label={t('library.drawLabel')}>
              <p className={styles.sectionLabel} style={{ marginTop: 0 }}>{t('library.drawLabel')}</p>
              {['fixed', 'random'].map((d) => (
                <label key={d} className={styles.check}>
                  <input type="radio" name="draw" checked={set.draw === d} onChange={() => change({ draw: d })} />
                  <span>
                    <strong>{t(d === 'fixed' ? 'library.drawFixed' : 'library.drawRandom')}</strong>
                    {' — '}{t(d === 'fixed' ? 'library.drawFixedHint' : 'library.drawRandomHint')}
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* ---- bank questions ---- */}
        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span className={styles.cardTitle}>{t('library.bankTitle')}</span>
          </div>
          <p className={styles.hint}>{t('library.bankHint')}</p>
          {set.sources.map((s, i) => {
            const book = s.book && getBookById(s.book);
            return (
              <div key={i} className={styles.row} style={{ alignItems: 'flex-end', marginTop: 8 }}>
                <label className={styles.label}>
                  {t('classes.book')}
                  <select className={styles.input} value={s.book} onChange={(e) => setSource(i, { book: e.target.value, chapters: '' })}>
                    <option value="">—</option>
                    {books.map((b) => <option key={b.id} value={b.id}>{bookLabel(b.id, language)}</option>)}
                  </select>
                </label>
                <label className={styles.label}>
                  {t('classes.chapters')}
                  <input
                    className={styles.input}
                    dir="ltr"
                    value={s.chapters}
                    disabled={!book}
                    onChange={(e) => setSource(i, { chapters: e.target.value })}
                    placeholder={book ? t('quiz.chaptersAll', { n: book.chapters }) : ''}
                  />
                </label>
                <label className={styles.label} style={{ maxWidth: 110 }}>
                  {t('classes.questionCount')}
                  <input
                    className={styles.input}
                    type="number"
                    min="1"
                    max="100"
                    value={s.count}
                    onChange={(e) => setSource(i, { count: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  className={`${styles.textBtn} ${styles.danger}`}
                  aria-label={t('library.removeSource')}
                  onClick={() => changeBankRules({ sources: set.sources.filter((_, n) => n !== i) })}
                >
                  ✕
                </button>
              </div>
            );
          })}
          <div className={styles.buttonRow} style={{ marginTop: 10 }}>
            <button type="button" className={styles.secondary} onClick={() => changeBankRules({ sources: [...set.sources, { ...NEW_SOURCE }] })}>
              {t('library.addSource')}
            </button>
          </div>
        </div>

        {/* ---- own questions ---- */}
        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span className={styles.cardTitle}>{t('library.ownTitle', { n: set.own_questions.length })}</span>
          </div>
          {set.own_questions.length > 0 && (
            <ol className={styles.list}>
              {set.own_questions.map((q, i) => (
                <li key={i} className={styles.item}>
                  <div className={styles.itemMain}>
                    <div className={styles.clamp} dir={writingDir}>{ownText(q)}</div>
                    <div className={styles.meta}>
                      {[
                        t(q.type === 'free' ? 'library.typeFree' : 'library.typeMc'),
                        q.type === 'free' ? field(q, 'answer', set.language) : (field(q, 'options', set.language) || [])[q.correct_index],
                        q.book && `${bookLabel(q.book, language)}${q.chapter ? ` ${q.chapter}` : ''}`,
                      ].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className={styles.rowActions}>
                    <button type="button" className={styles.textBtn} aria-label={t('library.moveUp')} onClick={() => moveOwn(i, -1)} disabled={i === 0}>↑</button>
                    <button type="button" className={styles.textBtn} aria-label={t('library.moveDown')} onClick={() => moveOwn(i, 1)} disabled={i === set.own_questions.length - 1}>↓</button>
                    <button type="button" className={styles.textBtn} onClick={() => editOwn(i)}>{t('library.edit')}</button>
                    <button type="button" className={`${styles.textBtn} ${styles.danger}`} onClick={() => removeOwn(i)}>{t('classes.delete')}</button>
                  </div>
                </li>
              ))}
            </ol>
          )}

          <form className={styles.form} onSubmit={saveOwn} style={{ marginTop: 12 }}>
            <div className={styles.kindTabs} role="tablist">
              {['mc', 'free'].map((type) => (
                <button
                  key={type}
                  type="button"
                  role="tab"
                  aria-selected={own.type === type}
                  className={`${styles.kindTab} ${own.type === type ? styles.kindTabOn : ''}`}
                  onClick={() => setOwnField('type', type)}
                >
                  {t(type === 'free' ? 'library.typeFree' : 'library.typeMc')}
                </button>
              ))}
            </div>
            <label className={styles.label}>
              {t('library.question')}
              <textarea
                className={styles.input}
                rows={2}
                maxLength={1000}
                dir={writingDir}
                value={own.question}
                onChange={(e) => setOwnField('question', e.target.value)}
              />
            </label>
            {own.type === 'mc' ? (
              <div role="radiogroup" aria-label={t('library.correctOption')}>
                {own.options.map((o, i) => (
                  <div key={i} className={styles.row} style={{ alignItems: 'center', marginBottom: 6 }}>
                    <label className={styles.check} style={{ flex: '0 0 auto' }}>
                      <input type="radio" name="correct" checked={own.correct === i} onChange={() => setOwnField('correct', i)} />
                      {LETTERS[i]}
                    </label>
                    <input
                      className={styles.input}
                      maxLength={300}
                      dir={writingDir}
                      value={o}
                      aria-label={t('library.optionN', { n: LETTERS[i] })}
                      onChange={(e) => setOwnField('options', own.options.map((x, n) => (n === i ? e.target.value : x)))}
                    />
                  </div>
                ))}
                <p className={styles.hint}>{t('library.correctHint')}</p>
              </div>
            ) : (
              <label className={styles.label}>
                {t('library.modelAnswer')}
                <input className={styles.input} maxLength={500} dir={writingDir} value={own.answer} onChange={(e) => setOwnField('answer', e.target.value)} />
              </label>
            )}
            <div className={styles.row}>
              <label className={styles.label}>
                {t('library.seferOptional')}
                <select className={styles.input} value={own.book} onChange={(e) => setOwn((o) => ({ ...o, book: e.target.value, chapter: '' }))}>
                  <option value="">—</option>
                  {allBooks.map((b) => <option key={b.id} value={b.id}>{bookLabel(b.id, language)}</option>)}
                </select>
              </label>
              {own.book && (
                <label className={styles.label} style={{ maxWidth: 110 }}>
                  {t('library.perek')}
                  <input className={styles.input} type="number" min="1" max={getBookById(own.book).chapters} value={own.chapter} onChange={(e) => setOwnField('chapter', e.target.value)} />
                </label>
              )}
              <label className={styles.label}>
                {t('library.sourceOptional')}
                <input className={styles.input} maxLength={120} dir={writingDir} value={own.source} onChange={(e) => setOwnField('source', e.target.value)} placeholder={t('library.sourcePlaceholder')} />
              </label>
            </div>
            {ownError && <div className={styles.error}>{ownError}</div>}
            <div className={styles.buttonRow}>
              <button className={styles.secondary} type="submit">
                {editing === null ? t('library.addQuestion') : t('library.updateQuestion')}
              </button>
              {editing !== null && (
                <button className={styles.textBtn} type="button" onClick={() => { setEditing(null); setOwn(EMPTY_OWN); }}>
                  {t('library.cancel')}
                </button>
              )}
            </div>
          </form>
        </div>

        {/* ---- the locked paper ---- */}
        {set.draw === 'fixed' && (
          <div className={styles.card}>
            <div className={styles.cardHead}>
              <span className={styles.cardTitle}>{t('library.paperTitle')}</span>
              <button type="button" className={styles.secondary} onClick={() => { setError(''); drawPaper().catch(() => setError(t('classes.errGeneric'))); }}>
                {bank ? t('library.redraw') : t('library.drawNow')}
              </button>
            </div>
            <p className={styles.hint}>
              {!paper ? t('library.paperNotDrawn') : bankStale ? t('library.paperStale') : t('library.paperHint')}
            </p>
            {paper && (
              <ol className={styles.list}>
                {paper.map((q, i) => (
                  <li key={i} className={styles.item}>
                    <div className={styles.itemMain}>
                      <div className={styles.clamp} dir={dirOf(q.own ? set.language : 'english')}>
                        {i + 1}. {q.own ? ownText(q) : field(q, 'question', set.language)}
                      </div>
                      <div className={styles.meta}>
                        {[
                          q.own ? t('library.ownTag') : t('library.bankTag'),
                          q.book && `${bookLabel(q.book, language)}${q.chapter ? ` ${q.chapter}` : ''}`,
                        ].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    {!q.own && (
                      <button type="button" className={`${styles.textBtn} ${styles.danger}`} onClick={() => removeBankItem(i)}>
                        {t('library.drop')}
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        <div className={styles.card}>
          <p className={styles.hint} style={{ marginTop: 0 }}>
            {t('library.total', { n: set.draw === 'fixed' && paper ? paper.length : setSize(set) })}
          </p>
          {error && <div className={styles.error}>{error}</div>}
          {saved && <p className={styles.hint} role="status">{t('library.saved')}</p>}
          <div className={styles.buttonRow}>
            <button className={styles.primary} onClick={save} disabled={busy}>
              {busy ? t('login.pleaseWait') : t('library.save')}
            </button>
            {!isNew && saved && isTest && (
              <button className={styles.secondary} onClick={() => navigate(`/tests/custom/${set.id}?langs=${set.language}`)}>
                {t('library.preview')}
              </button>
            )}
            {!isNew && saved && (
              <button className={styles.secondary} onClick={() => navigate('/teach/library')}>{t('library.doneBack')}</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
