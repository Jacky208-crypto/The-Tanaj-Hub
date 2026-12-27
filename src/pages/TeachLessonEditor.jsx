import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getLesson, saveLesson } from '../lib/supabaseClient';
import { MAX_BLOCKS, pesukimRef } from '../lib/lessons';
import { LANGUAGES } from '../lib/tests';
import { usePageTitle } from '../lib/pageTitle';
import { teachStrings } from '../components/teach/teachStrings';
import LessonBlock from '../components/teach/LessonBlock';
import AddPart from '../components/teach/AddPart';
import TeachShell from '../components/teach/TeachShell';
import base from './Classes.module.css';
import styles from './Lessons.module.css';

// A one-line description of a part, for the editor.
function blockLabel(block, language) {
  const s = teachStrings(language);
  switch (block.type) {
    case 'pesukim': return pesukimRef(block, language);
    case 'commentary': return language === 'hebrew' ? block.he_title : `${block.title}`;
    case 'question': return s.addQuestion;
    case 'choice': return s.addBank;
    default: return { heading: s.addHeading, private: s.addPrivate }[block.style] || s.addText;
  }
}

const PREVIEW = { translation: true, nikud: true, answers: true };

// One lesson: its name, its parts in order, and what to add next.
function Editor({ initial, startDirty }) {
  const navigate = useNavigate();
  const { language: site } = useLanguage();
  const s = teachStrings(site);
  const [lesson, setLesson] = useState(initial);
  const [dirty, setDirty] = useState(startDirty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  usePageTitle(lesson.title || s.newLesson);

  // Closing or reloading the tab with unsaved work asks first.
  useEffect(() => {
    if (!dirty) return undefined;
    const ask = (e) => { e.preventDefault(); };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [dirty]);

  const change = (fields) => { setLesson((l) => ({ ...l, ...fields })); setDirty(true); setError(''); };
  const { blocks } = lesson;
  const setBlock = (id, fields) => change({ blocks: blocks.map((b) => (b.id === id ? { ...b, ...fields } : b)) });
  const move = (i, d) => {
    const next = [...blocks];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    change({ blocks: next });
  };
  const add = (more) => {
    if (blocks.length + more.length > MAX_BLOCKS) { setError(s.errFull); return; }
    change({ blocks: [...blocks, ...more] });
  };

  // Saves if needed; returns the lesson's id, or null when it couldn't.
  async function save() {
    if (!lesson.title.trim()) { setError(s.errName); return null; }
    if (!dirty && lesson.id) return lesson.id;
    setBusy(true);
    setError('');
    try {
      const row = await saveLesson({ ...lesson, title: lesson.title.trim() });
      setLesson((l) => ({ ...l, id: row.id }));
      setDirty(false);
      if (!lesson.id) window.history.replaceState({ ...window.history.state, usr: null }, '', `/teach/lessons/${row.id}`);
      return row.id;
    } catch {
      setError(s.error);
      return null;
    } finally {
      setBusy(false);
    }
  }
  const saveAndOpen = async (page) => {
    const id = await save();
    if (id) navigate(`/teach/lessons/${id}/${page}`);
  };

  // New parts start where the lesson already is.
  const lastPesukim = [...blocks].reverse().find((b) => b.type === 'pesukim');
  const start = lastPesukim && { book: lastPesukim.book, chapter: String(lastPesukim.chapter), from: String(lastPesukim.from), to: '' };

  return (
    <>
      <button
        className={base.back}
        onClick={() => (!dirty || window.confirm(s.leaveConfirm)) && navigate('/teach/lessons')}
      >
        {s.backToLessons}
      </button>
      <h1 className={base.title} dir="auto">{lesson.title || s.newLesson}</h1>
      <div className={base.card} style={{ marginBottom: 16 }}>
        <div className={base.row}>
          <label className={base.label} style={{ flex: '3 1 240px' }}>
            {s.lessonName}
            <input className={base.input} dir="auto" maxLength={120} value={lesson.title} onChange={(e) => change({ title: e.target.value })} />
          </label>
          <label className={base.label}>
            {s.translation}
            <select className={base.input} value={lesson.language} onChange={(e) => change({ language: e.target.value })}>
              {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.id === 'hebrew' ? s.hebrewOnly : l.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      {blocks.length === 0 && <p className={base.empty} style={{ marginBottom: 12 }}>{s.emptyLesson}</p>}
      {blocks.map((b, i) => {
        const isPrivate = b.type === 'text' && b.style === 'private';
        return (
          <div key={b.id} className={`${styles.block} ${isPrivate ? styles.blockPrivate : ''}`}>
            <div className={styles.blockHead}>
              <span className={styles.blockName}>{i + 1}. {isPrivate ? s.privateLabel : blockLabel(b, site)}</span>
              <span className={styles.blockTools}>
                <button type="button" className={styles.iconBtn} aria-label={s.moveUp} title={s.moveUp} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button type="button" className={styles.iconBtn} aria-label={s.moveDown} title={s.moveDown} disabled={i === blocks.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button type="button" className={styles.iconBtn} aria-label={s.remove} title={s.remove} onClick={() => change({ blocks: blocks.filter((x) => x.id !== b.id) })}>✕</button>
              </span>
            </div>
            {b.type === 'text' && (b.style === 'heading'
              ? <input className={base.input} dir="auto" maxLength={200} aria-label={s.addHeading} placeholder={s.headingPlaceholder} value={b.text} onChange={(e) => setBlock(b.id, { text: e.target.value })} />
              : <textarea className={base.input} dir="auto" rows={3} maxLength={4000} aria-label={isPrivate ? s.addPrivate : s.addText} placeholder={isPrivate ? s.privatePlaceholder : s.textPlaceholder} value={b.text} onChange={(e) => setBlock(b.id, { text: e.target.value })} />
            )}
            {b.type === 'question' && (
              <div className={base.form}>
                <textarea className={base.input} dir="auto" rows={2} maxLength={1000} aria-label={s.addQuestion} placeholder={s.questionPlaceholder} value={b.text} onChange={(e) => setBlock(b.id, { text: e.target.value })} />
                <textarea className={base.input} dir="auto" rows={2} maxLength={2000} aria-label={s.reveal} placeholder={s.answerPlaceholder} value={b.answer} onChange={(e) => setBlock(b.id, { answer: e.target.value })} />
              </div>
            )}
            {!['text', 'question'].includes(b.type) && (
              <div className={styles.previewText}><LessonBlock block={b} language={lesson.language} view={PREVIEW} /></div>
            )}
          </div>
        );
      })}

      <AddPart language={lesson.language} start={start} onAdd={add} />

      <div className={styles.saveBar}>
        <span role="status">{busy ? s.saving : dirty ? s.unsaved : lesson.id ? s.saved : ''}</span>
        {error && <span className={base.error} role="alert">{error}</span>}
        <button className={base.secondary} disabled={busy || !blocks.length} onClick={() => saveAndOpen('sheet')}>{s.sourceSheet}</button>
        <button className={base.secondary} disabled={busy || !blocks.length} onClick={() => saveAndOpen('board')}>{s.present}</button>
        <button className={base.primary} disabled={busy || !dirty} onClick={save}>{s.save}</button>
      </div>
    </>
  );
}

// /teach/lessons/new (empty, or a draft handed over by the lessons page) and
// /teach/lessons/:lessonId.
export default function TeachLessonEditor() {
  const { lessonId } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user, isTeacher } = useAuth();
  const { language } = useLanguage();
  const s = teachStrings(language);
  const isNew = lessonId === 'new';
  const [row, setRow] = useState(undefined); // undefined = loading, null = not found
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isTeacher || isNew) return;
    getLesson(lessonId).then(setRow).catch(() => setFailed(true));
  }, [lessonId, isNew, isTeacher]);

  const lesson = isNew ? (state?.draft || { title: '', language, blocks: [] }) : row;
  if (!isNew && row && user && row.owner_id !== user.id) return <Navigate to="/teach/lessons" replace />;
  const back = <button className={base.back} onClick={() => navigate('/teach/lessons')}>{s.backToLessons}</button>;
  return (
    <TeachShell back={lesson && isTeacher ? null : back}>
      {lesson
        ? <Editor key={lessonId} initial={lesson} startDirty={isNew && Boolean(state?.draft)} />
        : <p className={base.empty}>{failed ? s.error : row === null ? s.lessonNotFound : s.loading}</p>}
    </TeachShell>
  );
}
