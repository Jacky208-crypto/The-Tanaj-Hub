import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  getStudentClasses, getMyAssignmentAttempts, getMyResponses, leaveClass, saveResponse, removeResponse,
  getClassQuestions, getLeaderboards, getMyActivityDates, activeLiveGames, getSet,
} from '../lib/supabaseClient';
import { getPracticeTests, getQuizzes, pick } from '../lib/content';
import { formatScore } from '../components/QuizReport';
import QuizPlayer from '../components/QuizPlayer';
import { formatDue } from '../lib/dates';
import { setQuiz } from '../lib/library';
import {
  assignmentQuiz, assignmentSummary, assignmentTitle, countToDo, customQuiz, firstChapter, isLater, isQuizKind,
} from '../lib/assignments';
import styles from './Classes.module.css';

const POSTS_SHOWN = 2;
const BOARD_SHOWN = 5;

// Days in a row (ending today, or yesterday if nothing yet today) with any
// quiz, reading or answer.
function streakDays(isoDates) {
  const days = new Set(isoDates.map((d) => new Date(d).toDateString()));
  const day = new Date();
  if (!days.has(day.toDateString())) day.setDate(day.getDate() - 1);
  let n = 0;
  while (days.has(day.toDateString())) {
    n += 1;
    day.setDate(day.getDate() - 1);
  }
  return n;
}

// The class's points table (only when the teacher turned it on): the top
// few, plus my own row if I'm further down.
function Leaderboard({ rows }) {
  const { t } = useLanguage();
  if (!rows?.length) return null;
  const meIndex = rows.findIndex((r) => r.is_me);
  const shown = rows.slice(0, BOARD_SHOWN);
  const extra = meIndex >= BOARD_SHOWN ? [rows[meIndex]] : [];
  const rank = (r) => rows.indexOf(r) + 1;
  return (
    <>
      <p className={styles.sectionLabel}>{t('classes.leaderboard')}</p>
      <div className={styles.board}>
        {[...shown, ...extra].map((r) => (
          <div key={`${r.nickname}-${rank(r)}`} className={`${styles.boardRow} ${r.is_me ? styles.boardMe : ''}`}>
            <span><span className={styles.boardRank}>{rank(r)}.</span> {r.nickname}{r.is_me && ` (${t('classes.you')})`}</span>
            <span>{t('classes.points', { n: r.points })}</span>
          </div>
        ))}
      </div>
    </>
  );
}

// A discussion question: the student's answer, saved on demand.
function DiscussionAnswer({ a, response, onSave }) {
  const { t } = useLanguage();
  const [text, setText] = useState(response?.answer ?? '');
  const [state, setState] = useState('idle'); // idle | saving | saved | error
  const changed = text.trim() !== (response?.answer ?? '').trim();

  // The answer shows as saved straight away; if the save fails, the parent
  // puts the old answer back and this shows the error.
  async function save() {
    setState('saved');
    try {
      await onSave(a, text.trim());
    } catch {
      setState('error');
    }
  }

  return (
    <div className={styles.answerBox}>
      <textarea
        className={styles.input}
        rows={3}
        maxLength={4000}
        value={text}
        onChange={(e) => { setText(e.target.value); setState('idle'); }}
        placeholder={t('classes.yourAnswer')}
        dir="auto"
      />
      <div className={styles.buttonRow} style={{ marginTop: 6 }}>
        <button className={styles.primary} onClick={save} disabled={!text.trim() || !changed}>
          {t('classes.saveAnswer')}
        </button>
        {state === 'saved' && <span className={styles.done}>{t('classes.answerSaved')}</span>}
        {state === 'error' && <span className={styles.danger}>{t('classes.errGeneric')}</span>}
      </div>
    </div>
  );
}

// Student view: the classes I'm in, their announcements and assignments.
export default function MyClasses() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { user, loading } = useAuth();
  const { language, t } = useLanguage();
  const [classes, setClasses] = useState(null);
  const [attempts, setAttempts] = useState([]);
  const [responses, setResponses] = useState([]);
  const [quizzes, setQuizzes] = useState([]);
  const [tests, setTests] = useState([]);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(null); // the quiz object handed to QuizPlayer
  const [allPosts, setAllPosts] = useState({}); // class id → show every announcement
  const [boards, setBoards] = useState({}); // class id → leaderboard rows
  const [streak, setStreak] = useState(0);
  const [liveGames, setLiveGames] = useState({}); // class id → game in progress

  // Errors clear on success, not up front: load() runs inside an effect.
  const load = useCallback(() => {
    Promise.all([getStudentClasses(), getMyAssignmentAttempts(), getMyResponses(), getQuizzes(), getPracticeTests().catch(() => [])])
      .then(([c, a, r, q, tt]) => {
        setClasses(c); setAttempts(a); setResponses(r); setQuizzes(q || []); setTests(tt || []); setError('');
        const withBoard = c.filter((m) => m.classes.show_leaderboard);
        return getLeaderboards(withBoard.map((m) => m.classes.id)).then(setBoards);
      })
      .catch(() => setError(t('classes.errGeneric')));
    getMyActivityDates().then((dates) => setStreak(streakDays(dates))).catch(() => {});
  }, [t]);

  useEffect(() => { if (user) load(); }, [user, load]);

  // Look for live games now and every 15 s while this page is open.
  const classIds = (classes || []).map((m) => m.classes.id).join(',');
  useEffect(() => {
    if (!classIds) return undefined;
    const ids = classIds.split(',');
    const check = () => activeLiveGames(ids).then(setLiveGames).catch(() => {});
    check();
    const timer = setInterval(check, 15000);
    return () => clearInterval(timer);
  }, [classIds]);

  if (!loading && !user) return <Navigate to="/join" replace />;

  if (playing) {
    return <QuizPlayer quiz={playing} onBack={() => { setPlaying(null); load(); }} />;
  }

  const quizByKey = Object.fromEntries(quizzes.map((q) => [q.key, q]));
  const responseFor = Object.fromEntries(responses.map((r) => [r.assignment_id, r]));
  // Best attempt per quiz assignment.
  const best = {};
  for (const a of attempts) {
    const pct = a.total ? Number(a.score) / a.total : 0;
    if (!best[a.assignment_id] || pct > best[a.assignment_id].pct) best[a.assignment_id] = { ...a, pct };
  }

  async function handleLeave(classId) {
    if (!window.confirm(t('classes.leaveConfirm'))) return;
    try {
      await leaveClass(classId);
      go(null);
      load();
    } catch {
      setError(t('classes.errGeneric'));
    }
  }

  // Points and streak change when something is marked done; refresh just those.
  function refreshProgress() {
    const ids = (classes || []).filter((m) => m.classes.show_leaderboard).map((m) => m.classes.id);
    getLeaderboards(ids).then((b) => setBoards((prev) => ({ ...prev, ...b }))).catch(() => {});
    getMyActivityDates().then((dates) => setStreak(streakDays(dates))).catch(() => {});
  }

  // Shows the new state at once, saves in the background, and puts things
  // back with an error message if the save fails.
  async function changeResponse(assignmentId, answer, save) {
    const before = responses.find((r) => r.assignment_id === assignmentId) || null;
    const now = new Date().toISOString();
    setResponses((prev) => {
      const rest = prev.filter((r) => r.assignment_id !== assignmentId);
      return answer === undefined ? rest : [...rest, { assignment_id: assignmentId, answer, done_at: before?.done_at ?? now, updated_at: now }];
    });
    try {
      await save();
      setError('');
      refreshProgress();
    } catch (e) {
      setResponses((prev) => {
        const rest = prev.filter((r) => r.assignment_id !== assignmentId);
        return before ? [...rest, before] : rest;
      });
      setError(t('classes.errGeneric'));
      throw e;
    }
  }

  function toggleRead(a) {
    const done = Boolean(responseFor[a.id]);
    return changeResponse(a.id, done ? undefined : null, () => (done ? removeResponse(a.id) : saveResponse(a.id))).catch(() => {});
  }

  const saveAnswer = (a, text) => changeResponse(a.id, text, () => saveResponse(a.id, text));

  async function startFromLibrary(a) {
    try {
      const set = await getSet(a.set_id);
      if (!set) throw new Error('missing');
      setPlaying(setQuiz(set, a));
    } catch {
      setError(t('classes.errGeneric'));
    }
  }

  async function startCustom(a, classId) {
    try {
      const questions = await getClassQuestions(classId);
      setPlaying({ ...customQuiz(a, questions, 'Class questions'), displayLabel: t('classes.kindCustom') });
    } catch {
      setError(t('classes.errGeneric'));
    }
  }

  function renderAssignment(a, cls) {
    const kind = a.kind || 'quiz';
    const due = a.due_at && t('classes.due', { date: formatDue(a.due_at, language) });
    const chapter = firstChapter(a);
    const openText = a.book && (
      <Link className={styles.textLink} to={`/book/${a.book}?chapter=${chapter}`}>{t('classes.openText')}</Link>
    );

    if (kind === 'quiz' || kind === 'custom') {
      const quiz = quizByKey[a.quiz_key];
      const result = best[a.id];
      return (
        <li key={a.id} className={styles.item}>
          <div className={styles.itemMain}>
            <div>
              {a.set_id ? assignmentTitle(a, quizzes, t, language)
                : kind === 'custom' ? t('classes.kindCustom') : quiz ? pick(quiz, 'label', language) : a.quiz_key}
            </div>
            <div className={styles.meta}>{assignmentSummary(a, t, language)}</div>
            <div className={styles.meta}>
              {due && <>{due} · </>}
              {result
                ? <span className={styles.done}>{t('classes.done', { score: `${formatScore(Number(result.score))}/${result.total}` })}</span>
                : t('classes.notStarted')}
            </div>
          </div>
          {!(result && a.allow_retries === false) && (
            <button
              className={result ? styles.secondary : styles.primary}
              onClick={() => (a.set_id
                ? startFromLibrary(a)
                : kind === 'custom'
                ? startCustom(a, cls.id)
                : setPlaying({
                  ...assignmentQuiz(a, quiz ? pick(quiz, 'label', 'english') : a.quiz_key),
                  displayLabel: quiz ? pick(quiz, 'label', language) : a.quiz_key,
                }))}
            >
              {result ? t('classes.again') : t('classes.start')}
            </button>
          )}
        </li>
      );
    }

    if (kind === 'test') {
      const result = best[a.id];
      const langs = cls.language || language;
      return (
        <li key={a.id} className={styles.item}>
          <div className={styles.itemMain}>
            <div>{assignmentTitle(a, quizzes, t, language, tests)}</div>
            <div className={styles.meta}>{assignmentSummary(a, t, language, tests)}</div>
            <div className={styles.meta}>
              {due && <>{due} · </>}
              {result
                ? <span className={styles.done}>{t('classes.done', { score: `${formatScore(Number(result.score))}/${result.total}` })}</span>
                : t('classes.notStarted')}
            </div>
          </div>
          {!(result && a.allow_retries === false) && (
            <Link
              className={result ? styles.secondary : styles.primary}
              to={a.set_id
                ? `/tests/custom/${a.set_id}?assignment=${a.id}&langs=${a.teacher_sets?.language || langs}`
                : `/tests/${a.test_slug}?assignment=${a.id}&langs=${langs}`}
            >
              {result ? t('classes.again') : t('classes.start')}
            </Link>
          )}
        </li>
      );
    }

    if (kind === 'map') {
      const done = responseFor[a.id];
      return (
        <li key={a.id} className={styles.item}>
          <div className={styles.itemMain}>
            <div>{assignmentTitle(a, quizzes, t, language)}</div>
            {a.prompt && <div className={styles.meta} dir="auto">{a.prompt}</div>}
            <div className={styles.meta}>
              {due && <>{due} · </>}
              {done ? <span className={styles.done}>{t('classes.doneCheck')}</span> : t('classes.notDone')}
            </div>
          </div>
          <Link className={done ? styles.secondary : styles.primary} to={`/map?activity=${a.id}`}>
            {done ? t('classes.openMapAgain') : t('classes.openMap')}
          </Link>
        </li>
      );
    }

    if (kind === 'reading') {
      const done = responseFor[a.id];
      return (
        <li key={a.id} className={styles.item}>
          <div className={styles.itemMain}>
            <div>{assignmentTitle(a, quizzes, t, language)}</div>
            <div className={styles.meta}>
              {due && <>{due} · </>}
              {done ? <span className={styles.done}>{t('classes.doneCheck')}</span> : t('classes.notDone')}
              {' · '}{openText}
            </div>
          </div>
          <button className={done ? styles.secondary : styles.primary} onClick={() => toggleRead(a)}>
            {done ? t('classes.undo') : t('classes.markDone')}
          </button>
        </li>
      );
    }

    // discussion
    const response = responseFor[a.id];
    return (
      <li key={a.id} className={`${styles.item} ${styles.itemStack}`}>
        <div className={styles.itemMain}>
          <div className={styles.prompt} dir="auto">{a.prompt}</div>
          <div className={styles.meta}>
            {[t('classes.kindDiscussion'), due].filter(Boolean).join(' · ')}
            {response && <> · <span className={styles.done}>{t('classes.answered')}</span></>}
            {openText && <> · {openText}</>}
          </div>
        </div>
        <DiscussionAnswer key={a.id} a={a} response={response} onSave={saveAnswer} />
      </li>
    );
  }

  // Is this assignment finished (a quiz/test try, or marked done / answered)?
  const isDone = (a) => (isQuizKind(a) ? Boolean(best[a.id]) : Boolean(responseFor[a.id]));
  const toDoCount = (cls) => countToDo(cls.assignments, attempts, responses);

  // One class at a time, opened from the list (?class=).
  const list = classes || [];
  const pickedId = params.get('class');
  const picked = list.find((m) => m.classes.id === pickedId);
  const tab = ['todo', 'done', 'announcements', 'leaderboard'].includes(params.get('tab')) ? params.get('tab') : 'todo';
  const go = (classId, nextTab) => {
    const next = {};
    if (classId) next.class = classId;
    if (nextTab && nextTab !== 'todo') next.tab = nextTab;
    setParams(next);
  };

  function classView({ nickname, classes: cls }) {
    const all = cls.assignments || [];
    const open = all.filter((a) => !isDone(a))
      .sort((a, b) => (a.due_at || '9999').localeCompare(b.due_at || '9999') || a.created_at.localeCompare(b.created_at));
    // Work due more than a week from now is folded away, so it isn't a pile.
    const todo = open.filter((a) => !isLater(a));
    const later = open.filter((a) => isLater(a));
    const done = all.filter(isDone).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const posts = [...(cls.class_posts || [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
    const shownPosts = allPosts[cls.id] ? posts : posts.slice(0, POSTS_SHOWN);
    const tabs = [
      ['todo', todo.length],
      ['done', done.length],
      ['announcements', posts.length],
      ...(cls.show_leaderboard ? [['leaderboard', 0]] : []),
    ];
    const current = tabs.some(([k]) => k === tab) ? tab : 'todo';
    return (
      <>
        <div className={styles.classHeader}>
          <div>
            <h1 className={styles.title} style={{ marginBottom: 2 }}>{cls.name}</h1>
            <p className={styles.sub} style={{ margin: 0 }}>{t('classes.youAre', { name: nickname })}</p>
          </div>
          {streak > 0 && <span className={styles.streak}>{t('classes.streak', { n: streak })}</span>}
        </div>
        {liveGames[cls.id] && (
          <div className={styles.liveBanner}>
            <span>{t('live.bannerText')}</span>
            <Link className={styles.primary} to={`/live/${liveGames[cls.id]}`}>{t('live.joinGame')}</Link>
          </div>
        )}
        {/* The newest announcement stays in view from any tab. */}
        {posts[0] && current !== 'announcements' && (
          <div className={styles.post}>
            <div className={styles.postBody} dir="auto">{posts[0].body}</div>
            <div className={styles.meta}>{formatDue(posts[0].created_at, language)}</div>
          </div>
        )}

        <div className={styles.tabs} role="tablist" aria-label={cls.name}>
          {tabs.map(([k, n]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={current === k}
              className={`${styles.tab} ${current === k ? styles.tabOn : ''}`}
              onClick={() => go(cls.id, k)}
            >
              {t(`classes.studentTab_${k}`)}
              {n > 0 && <span className={styles.tabCount}>{n}</span>}
            </button>
          ))}
        </div>

        <div className={styles.card}>
          {current === 'todo' && (todo.length === 0
            ? <p className={styles.empty}>{all.length ? t('classes.allDone') : t('classes.noAssignments')}</p>
            : <ul className={styles.list}>{todo.map((a) => renderAssignment(a, cls))}</ul>)}
          {current === 'todo' && later.length > 0 && (
            <details className={styles.later}>
              <summary>{t('classes.laterTitle', { n: later.length })}</summary>
              <ul className={styles.list}>{later.map((a) => renderAssignment(a, cls))}</ul>
            </details>
          )}
          {current === 'done' && (done.length === 0
            ? <p className={styles.empty}>{t('classes.nothingDone')}</p>
            : <ul className={styles.list}>{done.map((a) => renderAssignment(a, cls))}</ul>)}
          {current === 'announcements' && (posts.length === 0
            ? <p className={styles.empty}>{t('classes.noPosts')}</p>
            : (
              <>
                {shownPosts.map((p) => (
                  <div key={p.id} className={styles.post}>
                    <div className={styles.postBody} dir="auto">{p.body}</div>
                    <div className={styles.meta}>{formatDue(p.created_at, language)}</div>
                  </div>
                ))}
                {posts.length > POSTS_SHOWN && !allPosts[cls.id] && (
                  <button className={styles.textBtn} onClick={() => setAllPosts((x) => ({ ...x, [cls.id]: true }))}>
                    {t('classes.showAllPosts', { n: posts.length })}
                  </button>
                )}
              </>
            ))}
          {current === 'leaderboard' && (boards[cls.id]?.length
            ? <Leaderboard rows={boards[cls.id]} />
            : <p className={styles.empty}>{t('classes.noPointsYet')}</p>)}
        </div>

        <p className={styles.hint}>
          <button className={`${styles.textBtn} ${styles.danger}`} onClick={() => handleLeave(cls.id)}>
            {t('classes.leave')}
          </button>
        </p>
      </>
    );
  }

  return (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <div className={styles.inner}>
        {picked
          ? <button className={styles.back} onClick={() => go(null)}>{t('classes.backToClasses')}</button>
          : <button className={styles.back} onClick={() => navigate('/')}>{t('nav.home')}</button>}
        {error && <div className={styles.error}>{error}</div>}

        {picked ? classView(picked) : (
          <>
            <h1 className={styles.title}>{t('classes.myTitle')}</h1>
            <p className={styles.sub}>{t('classes.mySubtitle')}</p>
            {streak > 0 && <span className={styles.streak}>{t('classes.streak', { n: streak })}</span>}
            {classes === null && !error && <p className={styles.empty}>{t('content.loading')}</p>}
            {classes && classes.length === 0 && (
              <div className={styles.card}>
                <p className={styles.empty}>{t('classes.myEmpty')}</p>
              </div>
            )}
            {list.length > 0 && (
              <div className={styles.classList}>
                {list.map(({ nickname, classes: cls }) => {
                  const n = toDoCount(cls);
                  return (
                    <button key={cls.id} type="button" className={styles.classTile} onClick={() => go(cls.id)}>
                      <span className={styles.classTileName}>{cls.name}</span>
                      <span className={styles.meta}>{t('classes.youAre', { name: nickname })}</span>
                      <span className={n ? styles.meta : styles.done}>
                        {n ? t('classes.toDoCount', { n }) : t('classes.allDone')}
                      </span>
                      {liveGames[cls.id] && <span className={styles.done}>{t('live.bannerText')}</span>}
                    </button>
                  );
                })}
              </div>
            )}
            {/* Always here: anyone can be in several classes, teachers too. */}
            <p style={{ marginTop: 16 }}>
              <Link className={styles.primary} to="/join">{t('classes.joinAnother')}</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
