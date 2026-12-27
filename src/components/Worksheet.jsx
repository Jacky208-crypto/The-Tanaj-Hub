import { pick } from '../lib/content';
import { translator } from '../lib/translate';
import styles from './Worksheet.module.css';

const SUFFIX = { english: 'en', spanish: 'es', hebrew: 'he' };
const LETTERS = 'ABCDEF';
const dirOf = (lang) => (lang === 'hebrew' ? 'rtl' : 'ltr');

// Options for one question in one language (English when it isn't translated).
const optionsIn = (q, lang) => q[`options_${SUFFIX[lang]}`] || q.options_en || [];

// The same text in several languages, without repeating a text that's
// identical to an earlier one (untranslated questions fall back to English).
function variants(languages, getText) {
  const seen = new Set();
  const out = [];
  for (const lang of languages) {
    const text = getText(lang);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push({ lang, text });
  }
  return out;
}

// A printable A4 quiz sheet. `languages` are shown together (each question
// and answer in every chosen language); `format` is 'mc' (A–D options, key
// lists letters) or 'free' (blank lines, key lists the correct answers). A
// question marked `free` always gets blank lines.
export default function Worksheet({ title, subtitle, questions, languages, format = 'mc', showKey = true }) {
  const langs = languages?.length ? languages : ['english'];
  const ts = translator(langs[0]);
  const isFree = (q) => format === 'free' || Boolean(q.free);

  const answerOf = (q) => {
    const letter = LETTERS[q.correct_index];
    const texts = variants(langs, (l) => optionsIn(q, l)[q.correct_index]);
    return { letter, texts };
  };

  return (
    <div className={styles.worksheet} dir={dirOf(langs[0])}>
      <div className={styles.wsHead}>
        <div>
          {subtitle && <p className={styles.wsSubtitle}>{subtitle}</p>}
          <h1 className={styles.wsTitle}>{title}</h1>
        </div>
        <div className={styles.wsFields}>
          <span>{ts('classes.wsName')} ____________________</span>
          <span>{ts('classes.wsDate')} ____________</span>
        </div>
      </div>

      <ol className={styles.wsQuestions}>
        {questions.map((q) => (
          <li key={q.id}>
            {variants(langs, (l) => pick(q, 'question', l)).map((v) => (
              <p key={v.lang} className={styles.wsQuestion} dir={dirOf(v.lang)} lang={SUFFIX[v.lang]}>{v.text}</p>
            ))}
            {isFree(q) ? (
              <div className={styles.wsLines} aria-hidden="true">
                <span /><span /><span />
              </div>
            ) : (
              <ol className={styles.wsOptions}>
                {(q.options_en || []).map((_, i) => (
                  <li key={i}>
                    <span className={styles.wsLetter}>{LETTERS[i]}.</span>
                    <span className={styles.wsOptionText}>
                      {variants(langs, (l) => optionsIn(q, l)[i]).map((v) => (
                        <span key={v.lang} className={styles.wsOptionLine} dir={dirOf(langs[0])}>
                          <bdi dir={dirOf(v.lang)} lang={SUFFIX[v.lang]}>{v.text}</bdi>
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </li>
        ))}
      </ol>

      {showKey && (
        <div className={styles.wsKey}>
          <h2 className={styles.wsKeyTitle}>{ts('classes.wsAnswerKey')}: {title}</h2>
          <ol className={questions.every(isFree) ? styles.wsKeyFree : styles.wsKeyList}>
            {questions.map((q) => {
              const { letter, texts } = answerOf(q);
              return (
                <li key={q.id}>
                  {!isFree(q) && <strong>{letter}</strong>}
                  {texts.length > 0 && (
                    <span className={styles.wsKeyText}>
                      {!isFree(q) && ' · '}
                      {texts.map((v, i) => (
                        <span key={v.lang}>
                          {i > 0 && ' / '}
                          <bdi dir={dirOf(v.lang)} lang={SUFFIX[v.lang]}>{v.text}</bdi>
                        </span>
                      ))}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
