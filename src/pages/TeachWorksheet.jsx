import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getAssignment, getClassQuestions } from '../lib/supabaseClient';
import { getQuizzes, getRandomQuestions, pick } from '../lib/content';
import { assignmentQuiz } from '../lib/assignments';
import { translator } from '../lib/translate';
import { usePageTitle } from '../lib/pageTitle';
import Worksheet from '../components/Worksheet';
import { teachStrings } from '../components/teach/teachStrings';
import styles from './Classes.module.css';


function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// A printable worksheet for a quiz assignment: fresh random questions in the
// chosen language, with the answer key on its own page.
export default function TeachWorksheet() {
  const { classId, assignmentId } = useParams();
  const navigate = useNavigate();
  const { user, loading, isTeacher } = useAuth();
  const { language, t } = useLanguage();
  const [assignment, setAssignment] = useState(null);
  const [quizzes, setQuizzes] = useState([]);
  const [sheetLanguage, setSheetLanguage] = useState(null);
  const [questions, setQuestions] = useState(null);
  const [round, setRound] = useState(0); // "New questions"
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!isTeacher) return;
    Promise.all([getAssignment(assignmentId), getQuizzes()])
      .then(([a, q]) => { setAssignment(a); setQuizzes(q || []); })
      .catch(() => setError(true));
  }, [assignmentId, isTeacher]);

  useEffect(() => {
    if (!assignment) return;
    const load = assignment.kind === 'custom'
      ? getClassQuestions(assignment.class_id).then((rows) => shuffled(rows).slice(0, assignment.question_count || 10)
        .map((q) => ({ id: q.id, question_en: q.question, options_en: q.options, correct_index: q.correct_index })))
      : (() => {
        const quiz = assignmentQuiz(assignment, '');
        return getRandomQuestions(quiz.quizKeys, quiz.count, quiz.chapters, quiz.books);
      })();
    load.then(setQuestions).catch(() => setError(true));
  }, [assignment, round]);

  const lang = sheetLanguage || assignment?.classes?.language || language;
  const ts = translator(lang);
  const quiz = quizzes.find((q) => q.key === assignment?.quiz_key);
  const title = assignment?.kind === 'custom' ? ts('classes.kindCustom') : quiz ? pick(quiz, 'label', lang) : '';
  usePageTitle(title ? t('a11y.worksheetOf', { name: title }) : null);

  if (!loading && !user) return <Navigate to="/login" state={{ from: `/teach/${classId}/worksheet/${assignmentId}` }} replace />;

  return (
    <div className={`${styles.page} ${styles.printPage}`} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <div className={styles.inner}>
        <div className={styles.noPrint}>
          <button className={styles.back} onClick={() => navigate(`/teach/${classId}`)}>{teachStrings(language).backToClass}</button>
          <div className={styles.buttonRow} style={{ marginTop: 0 }}>
            <select
              className={styles.inputSmall}
              value={lang}
              onChange={(e) => setSheetLanguage(e.target.value)}
              aria-label={t('classes.worksheetLanguage')}
            >
              <option value="english">English</option>
              <option value="spanish">Español</option>
              <option value="hebrew">עברית</option>
            </select>
            <button className={styles.secondary} onClick={() => { setQuestions(null); setRound((r) => r + 1); }}>
              {t('classes.newQuestions')}
            </button>
            <button className={styles.primary} onClick={() => window.print()} disabled={!questions?.length}>
              {t('classes.print')}
            </button>
          </div>
        </div>
        {error && <div className={styles.error}>{t('classes.errGeneric')}</div>}
        {!error && !questions && <p className={styles.empty}>{t('content.loading')}</p>}
        {questions && (
          <Worksheet
            title={title}
            subtitle={assignment.classes?.name}
            questions={questions}
            languages={[lang]}
          />
        )}
      </div>
    </div>
  );
}
