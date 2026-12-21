import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Worksheet from '../components/Worksheet';
import { useLanguage } from '../context/LanguageContext';
import { getPracticeTests, pick } from '../lib/content';
import { getSet } from '../lib/supabaseClient';
import { testItemsFor } from '../lib/library';
import { LANGUAGES, worksheetQuestions } from '../lib/tests';
import { usePageTitle } from '../lib/pageTitle';
import styles from '../components/Worksheet.module.css';

// A ready-made test as a printable A4 paper (answers, with sources, on a
// separate page). Short-answer tests print with writing lines.
export default function TestPrint() {
  const { slug, setId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { language, t } = useLanguage();
  const [test, setTest] = useState(undefined); // undefined = loading, null = not found

  useEffect(() => {
    // A library test prints its locked paper, or one random draw.
    const load = setId
      ? getSet(setId).then((set) => (set
        ? testItemsFor(set).then((questions) => ({ title_en: set.title, questions }))
        : null))
      : getPracticeTests().then((rows) => rows.find((r) => r.slug === slug) ?? null);
    load.then(setTest).catch(() => setTest(null));
  }, [slug, setId]);

  const langs = useMemo(() => {
    const picked = (params.get('langs') || '').split(',').filter((l) => LANGUAGES.some((x) => x.id === l));
    return picked.length ? picked : [language];
  }, [params, language]);
  const allFree = test?.questions.every((q) => q.type === 'free');
  const format = params.get('format') || (allFree ? 'free' : 'mc');
  const showKey = params.get('key') !== '0';
  const update = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) next.set(k, v);
    setParams(next, { replace: true });
  };
  const toggleLanguage = (id) => {
    const on = langs.includes(id);
    if (on && langs.length === 1) return;
    update({ langs: (on ? langs.filter((l) => l !== id) : [...langs, id]).join(',') });
  };
  const title = test ? pick(test, 'title', langs[0]) : '';
  usePageTitle(title ? t('quiz.printTitle', { name: title }) : null);

  return (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <div className={styles.inner}>
        <div className={`${styles.toolbar} ${styles.noPrint}`}>
          <button
            className={styles.back}
            // Opened from a class (teacher) or the tests page: go back there.
            onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/tests'))}
          >
            {t('nav.back')}
          </button>
          <div className={styles.toolbarRow} role="group" aria-label={t('quiz.printFormat')}>
            <span className={styles.toolbarLabel}>{t('quiz.printFormat')}</span>
            {['mc', 'free'].map((f) => (
              <button key={f} type="button" aria-pressed={format === f}
                className={`${styles.chip} ${format === f ? styles.chipOn : ''}`} onClick={() => update({ format: f })}>
                {t(f === 'mc' ? 'quiz.formatMultipleChoice' : 'quiz.formatFreeResponse')}
              </button>
            ))}
          </div>
          <div className={styles.toolbarRow} role="group" aria-label={t('quiz.printLanguages')}>
            <span className={styles.toolbarLabel}>{t('quiz.printLanguages')}</span>
            {LANGUAGES.map((l) => (
              <button key={l.id} type="button" aria-pressed={langs.includes(l.id)}
                className={`${styles.chip} ${langs.includes(l.id) ? styles.chipOn : ''}`} onClick={() => toggleLanguage(l.id)}>
                {l.label}
              </button>
            ))}
          </div>
          <div className={styles.toolbarRow}>
            <label className={styles.check}>
              <input type="checkbox" checked={showKey} onChange={(e) => update({ key: e.target.checked ? '1' : '0' })} />
              {t('quiz.printAnswerKey')}
            </label>
            <button className={styles.primary} onClick={() => window.print()} disabled={!test}>{t('classes.print')}</button>
          </div>
        </div>
        {test === undefined && <p className={styles.note}>{t('content.loading')}</p>}
        {test === null && <p className={styles.note}>{t('tests.notFound')}</p>}
        {test && (
          <Worksheet title={title} questions={worksheetQuestions(test.questions)} languages={langs} format={format} showKey={showKey} />
        )}
      </div>
    </div>
  );
}
