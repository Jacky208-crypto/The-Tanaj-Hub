import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { deleteLesson, listLessons, saveLesson } from '../lib/supabaseClient';
import { EMPTY_PASSAGE, draftLesson, pesukimRef, readPassage } from '../lib/lessons';
import { formatDue } from '../lib/dates';
import { usePageTitle } from '../lib/pageTitle';
import { teachStrings } from '../components/teach/teachStrings';
import PassagePicker from '../components/teach/PassagePicker';
import TeachShell from '../components/teach/TeachShell';
import styles from './Classes.module.css';

// The teacher's lessons: make a draft from a passage, or open a saved one.
export default function TeachLessons() {
  const navigate = useNavigate();
  const { user, isTeacher } = useAuth();
  const { language } = useLanguage();
  const s = teachStrings(language);
  usePageTitle(s.lessons);
  const [lessons, setLessons] = useState(null);
  const [failed, setFailed] = useState(false);
  const [passage, setPassage] = useState(EMPTY_PASSAGE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    listLessons().then((rows) => { setLessons(rows); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => { if (isTeacher) load(); }, [isTeacher, load]);

  // The draft opens in the editor unsaved, so trying one leaves nothing behind.
  async function makeDraft(e) {
    e.preventDefault();
    const p = readPassage(passage);
    if (!p) return;
    setBusy(true);
    setError('');
    try {
      const blocks = await draftLesson(p, language);
      const pesukim = blocks.filter((b) => b.type === 'pesukim');
      const title = pesukimRef({ ...pesukim[0], to: pesukim.at(-1).to }, language);
      navigate('/teach/lessons/new', { state: { draft: { title, language, blocks } } });
    } catch {
      setError(s.loadError);
      setBusy(false);
    }
  }

  const run = async (fn) => {
    setError('');
    try { await fn(); load(); } catch { setError(s.error); }
  };

  return (
    <TeachShell back={<button className={styles.back} onClick={() => navigate('/teach')}>{s.backToTeach}</button>}>
      <h1 className={styles.title}>{s.lessons}</h1>
      <p className={styles.sub}>{s.lessonsLead}</p>
      {error && <div className={styles.error} role="alert" style={{ marginBottom: 12 }}>{error}</div>}

      <form className={`${styles.card} ${styles.form}`} onSubmit={makeDraft}>
        <h2 className={styles.cardTitle}>{s.quickTitle}</h2>
        <p className={styles.hint} style={{ marginTop: 0 }}>{s.quickHint}</p>
        <PassagePicker value={passage} onChange={setPassage} />
        <div className={styles.buttonRow} style={{ marginTop: 0 }}>
          <button className={styles.primary} type="submit" disabled={busy || !readPassage(passage)}>{busy ? s.quickBusy : s.quickBtn}</button>
          <button className={styles.secondary} type="button" onClick={() => navigate('/teach/lessons/new')}>{s.blankLesson}</button>
        </div>
      </form>

      <div className={styles.card} style={{ marginTop: 16 }}>
        {failed && <p className={styles.empty}>{s.lessonsUnavailable}</p>}
        {!failed && lessons === null && <p className={styles.empty}>{s.loading}</p>}
        {lessons?.length === 0 && <p className={styles.empty}>{s.noLessons}</p>}
        {lessons?.length > 0 && (
          <ul className={styles.list}>
            {lessons.map((x) => {
              const mine = x.owner_id === user?.id;
              return (
                <li key={x.id} className={styles.item} style={{ flexWrap: 'wrap' }}>
                  <div className={styles.itemMain}>
                    <div className={styles.clamp}><bdi>{x.title}</bdi></div>
                    <div className={styles.meta}>
                      {[s.parts(x.blocks.length), formatDue(x.updated_at, language), !mine && s.byCoTeacher].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className={styles.rowActions} style={{ flexWrap: 'wrap' }}>
                    <button className={styles.textBtn} onClick={() => navigate(`/teach/lessons/${x.id}/board`)}>{s.present}</button>
                    <button className={styles.textBtn} onClick={() => navigate(`/teach/lessons/${x.id}/sheet`)}>{s.sourceSheet}</button>
                    {mine && <button className={styles.textBtn} onClick={() => navigate(`/teach/lessons/${x.id}`)}>{s.edit}</button>}
                    <button
                      className={styles.textBtn}
                      onClick={() => run(() => saveLesson({ title: s.copyOf(x.title).slice(0, 120), language: x.language, blocks: x.blocks }))}
                    >
                      {s.copy}
                    </button>
                    {mine && (
                      <button
                        className={`${styles.textBtn} ${styles.danger}`}
                        onClick={() => window.confirm(s.deleteLessonConfirm) && run(() => deleteLesson(x.id))}
                      >
                        {s.deleteLesson}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </TeachShell>
  );
}
