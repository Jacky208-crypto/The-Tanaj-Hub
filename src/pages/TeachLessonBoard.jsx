import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getLesson, getTeacherClasses } from '../lib/supabaseClient';
import { usePageTitle } from '../lib/pageTitle';
import { teachStrings } from '../components/teach/teachStrings';
import LessonBlock from '../components/teach/LessonBlock';
import TeachShell from '../components/teach/TeachShell';
import base from './Classes.module.css';
import styles from './Lessons.module.css';

const SIZES = [18, 22, 26, 31, 37, 44, 52];

// Calls on students at random, and on everyone once before anyone twice.
function StudentPicker({ s, onClose }) {
  const [classes, setClasses] = useState(null);
  const [classId, setClassId] = useState('');
  const [name, setName] = useState('');
  const called = useRef(new Set());

  const pick = useCallback((list, id) => {
    const all = (list.find((c) => c.id === id)?.class_members || []).map((m) => m.nickname);
    let left = all.filter((n) => !called.current.has(n));
    if (!left.length) { called.current = new Set(); left = all; }
    const next = left[Math.floor(Math.random() * left.length)] || '';
    if (next) called.current.add(next);
    setName(next);
  }, []);

  useEffect(() => {
    getTeacherClasses().then((list) => {
      const first = list.find((c) => c.class_members?.length) || list[0];
      setClasses(list);
      setClassId(first?.id || '');
      pick(list, first?.id);
    }).catch(() => setClasses([]));
  }, [pick]);

  return (
    <div className={styles.picked}>
      <label>
        {s.pickFrom}{' '}
        <select value={classId} onChange={(e) => { called.current = new Set(); setClassId(e.target.value); pick(classes, e.target.value); }}>
          {(classes || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <span className={styles.pickedName} aria-live="polite" dir="auto">{classes === null ? '…' : name || s.noStudentsToPick}</span>
      <button type="button" onClick={() => pick(classes, classId)} disabled={!name}>{s.next}</button>
      <button type="button" onClick={onClose}>{s.close}</button>
    </div>
  );
}

function Board({ lesson }) {
  const navigate = useNavigate();
  const { language: site } = useLanguage();
  const s = teachStrings(site);
  const rtl = site === 'hebrew';
  const main = useRef(null);
  // Private notes and parts left empty never reach the board.
  const slides = lesson.blocks.filter((b) => b.style !== 'private' && !(['text', 'question'].includes(b.type) && !b.text.trim()));
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState(false);
  const [focus, setFocus] = useState(null);
  const [size, setSize] = useState(3);
  const [view, setView] = useState({ translation: true, nikud: true, teamim: false });
  const [picking, setPicking] = useState(false);
  usePageTitle(lesson.title);

  const slide = slides[index];
  const hasAnswer = slide && (slide.type === 'choice' || (slide.type === 'question' && Boolean(slide.answer?.trim())));
  const go = (d) => {
    setIndex((i) => Math.min(slides.length - 1, Math.max(0, i + d)));
    setAnswers(false);
    setFocus(null);
    main.current?.scrollTo(0, 0);
  };
  const flip = (k) => setView((v) => ({ ...v, [k]: !v[k] }));
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };
  const close = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    if (window.history.state?.idx > 0) navigate(-1); else navigate('/teach/lessons');
  };

  // No dependency list: the keys act on what the board shows now.
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('select, input, textarea')) return;
      const k = e.key.toLowerCase();
      const onButton = e.target.closest?.('button');
      if (k === 'arrowright') go(rtl ? -1 : 1);
      else if (k === 'arrowleft') go(rtl ? 1 : -1);
      else if (k === 'pagedown') go(1);
      else if (k === 'pageup') go(-1);
      else if (k === ' ' && !onButton) { if (hasAnswer && !answers) setAnswers(true); else go(1); }
      else if (k === 't') flip('translation');
      else if (k === 'n') flip('nikud');
      else if (k === 'f') fullscreen();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toggle = (k, label) => (
    <button type="button" className={styles.boardBtn} aria-pressed={view[k]} onClick={() => flip(k)}>{label}</button>
  );
  return (
    <div className={styles.board} dir={rtl ? 'rtl' : 'ltr'}>
      <div className={styles.boardBar}>
        <button type="button" className={styles.boardBtn} onClick={close}>{s.close}</button>
        <h1 className={styles.boardTitle} style={{ fontSize: 16 }} dir="auto">{lesson.title}</h1>
        <button type="button" className={styles.boardBtn} aria-pressed={picking} onClick={() => setPicking(!picking)}>{s.pickStudent}</button>
        {lesson.language !== 'hebrew' && toggle('translation', s.showTranslation)}
        {toggle('nikud', s.showNikud)}
        <button type="button" className={styles.boardBtn} aria-pressed={view.teamim && view.nikud} disabled={!view.nikud} onClick={() => flip('teamim')}>{s.showTeamim}</button>
        <button type="button" className={styles.boardBtn} aria-label={s.smaller} title={s.smaller} disabled={size === 0} onClick={() => setSize(size - 1)}>A−</button>
        <button type="button" className={styles.boardBtn} aria-label={s.larger} title={s.larger} disabled={size === SIZES.length - 1} onClick={() => setSize(size + 1)}>A+</button>
        <button type="button" className={styles.boardBtn} onClick={fullscreen}>{s.fullscreen}</button>
      </div>
      {picking && <StudentPicker s={s} onClose={() => setPicking(false)} />}
      <div className={styles.boardMain} ref={main}>
        <div className={styles.boardInner} style={{ fontSize: SIZES[size] }}>
          {slide
            ? <LessonBlock key={slide.id} block={slide} language={lesson.language} view={{ ...view, answers }} focus={focus} onFocus={setFocus} />
            : <p>{s.nothingToShow}</p>}
        </div>
      </div>
      <div className={styles.boardFoot}>
        <button type="button" className={styles.boardBtn} disabled={index === 0} onClick={() => go(-1)}>{s.previous}</button>
        {hasAnswer
          ? <button type="button" className={styles.boardBtn} aria-pressed={answers} onClick={() => setAnswers(!answers)}>{answers ? s.hideAnswer : s.reveal}</button>
          : <span className={styles.boardCount}>{slides.length ? `${index + 1} / ${slides.length}` : ''}</span>}
        <button type="button" className={styles.boardBtn} disabled={index >= slides.length - 1} onClick={() => go(1)}>{s.next}</button>
      </div>
      <p className={styles.boardKeys}>{s.boardKeys}</p>
    </div>
  );
}

// The printed source sheet: every part in order, with the teacher's choices.
function Sheet({ lesson }) {
  const { language: site } = useLanguage();
  const s = teachStrings(site);
  const [view, setView] = useState({ translation: lesson.language !== 'hebrew', nikud: true, teamim: false, softNames: true, answers: false, lines: true });
  usePageTitle(`${s.sourceSheet}: ${lesson.title}`);
  const parts = lesson.blocks.filter((b) => b.style !== 'private');
  const box = (k, label) => (
    <label className={base.check}>
      <input type="checkbox" checked={view[k]} onChange={(e) => setView({ ...view, [k]: e.target.checked })} />
      {label}
    </label>
  );
  return (
    <>
      <div className={styles.controls}>
        {lesson.language !== 'hebrew' && box('translation', s.showTranslation)}
        {box('nikud', s.showNikud)}
        {box('softNames', s.softNames)}
        {box('lines', s.includeLines)}
        {box('answers', s.includeAnswers)}
        <button className={base.primary} onClick={() => window.print()}>{s.print}</button>
      </div>
      <article className={styles.sheet}>
        <header className={styles.sheetHead}><h1 className={styles.sheetTitle} dir="auto">{lesson.title}</h1></header>
        {parts.map((b) => <div key={b.id} className={styles.sheetPart}><LessonBlock block={b} language={lesson.language} view={view} /></div>)}
      </article>
    </>
  );
}

// /teach/lessons/:lessonId/board and /sheet.
export default function TeachLessonBoard({ sheet = false }) {
  const { lessonId } = useParams();
  const navigate = useNavigate();
  const { isTeacher } = useAuth();
  const { language } = useLanguage();
  const s = teachStrings(language);
  const [lesson, setLesson] = useState(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (isTeacher) getLesson(lessonId).then(setLesson).catch(() => setFailed(true));
  }, [lessonId, isTeacher]);

  const View = sheet ? Sheet : Board;
  return (
    <TeachShell
      print={sheet}
      back={(
        <button className={base.back} onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/teach/lessons'))}>
          {s.backToLessons}
        </button>
      )}
    >
      {lesson ? <View lesson={lesson} /> : <p className={base.empty}>{failed ? s.error : lesson === null ? s.lessonNotFound : s.loading}</p>}
    </TeachShell>
  );
}
