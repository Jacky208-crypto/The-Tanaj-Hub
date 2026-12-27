import { useLanguage } from '../../context/LanguageContext';
import { usePesukim, pesukimRef } from '../../lib/lessons';
import { softenNames, stripNikud, stripTeamim } from '../../lib/hebrewText';
import { dirOf, field, optionsOf } from '../../lib/tests';
import { teachStrings } from './teachStrings';
import styles from '../../pages/Lessons.module.css';

const LETTERS = 'ABCDEF';

// Hebrew as the view asks for it.
function hebrewText(text, view) {
  let out = view.nikud === false ? stripNikud(text) : view.teamim ? text : stripTeamim(text);
  if (view.softNames) out = softenNames(out);
  return out;
}

function Pesukim({ block, language, view, focus, onFocus }) {
  const { language: site } = useLanguage();
  const s = teachStrings(site);
  const rows = usePesukim(block, language);
  if (!rows) return <p className={styles.muted}>{s.loading}</p>;
  if (!rows.length) return <p className={styles.muted}>{s.loadError}</p>;
  const withTranslation = view.translation && language !== 'hebrew';
  return (
    <div className={styles.pesukim}>
      {rows.map((r) => {
        const inner = (
          <>
            <span className={styles.he} dir="rtl" lang="he"><sup className={styles.num}>{r.verse}</sup> {hebrewText(r.he, view)}</span>
            {withTranslation && r.tr && (
              <span className={styles.tr} dir="ltr" lang={language === 'spanish' ? 'es' : 'en'}><sup className={styles.num}>{r.verse}</sup> {r.tr}</span>
            )}
          </>
        );
        const cls = `${styles.pasuk} ${withTranslation ? styles.pasukTwo : ''} ${focus && focus !== r.verse ? styles.faded : ''}`;
        return onFocus
          ? <button key={r.verse} type="button" className={cls} aria-pressed={focus === r.verse} onClick={() => onFocus(focus === r.verse ? null : r.verse)}>{inner}</button>
          : <div key={r.verse} className={cls}>{inner}</div>;
      })}
    </div>
  );
}

// One part of a lesson as the class sees it: on the board, on the printed
// source sheet, and as the preview in the editor.
//   language  the lesson's language
//   view      { translation, nikud, teamim, softNames, answers, lines }
export default function LessonBlock({ block, language, view, focus, onFocus }) {
  const s = teachStrings(language);
  const dir = dirOf(language);

  if (block.type === 'pesukim') {
    return (
      <section>
        <h3 className={styles.ref} dir={dir}>{pesukimRef(block, language)}</h3>
        <Pesukim block={block} language={language} view={view} focus={focus} onFocus={onFocus} />
      </section>
    );
  }
  if (block.type === 'commentary') {
    const place = block.ref.match(/(\d+:\d+)\D*$/)?.[1];
    const tr = view.translation && language !== 'hebrew' ? block.tr || [] : [];
    return (
      <section className={styles.commentary}>
        <h3 className={styles.ref} dir={dir}>{language === 'hebrew' ? block.he_title : block.title}{place && ` · ${place}`}</h3>
        {block.he.map((p, i) => <p key={`h${i}`} className={styles.heSmall} dir="rtl" lang="he">{hebrewText(p, view)}</p>)}
        {tr.map((p, i) => <p key={`t${i}`} className={styles.trBlock} dir="ltr">{p}</p>)}
      </section>
    );
  }
  if (block.type === 'text') {
    return block.style === 'heading'
      ? <h2 className={styles.heading} dir="auto">{block.text}</h2>
      : <p className={styles.text} dir="auto">{block.text}</p>;
  }
  if (block.type === 'question') {
    return (
      <section className={styles.question}>
        <p className={styles.questionText} dir="auto">{block.text}</p>
        {view.answers && block.answer && <p className={styles.answer} dir="auto">{block.answer}</p>}
        {view.lines && !view.answers && <div className={styles.lines} aria-hidden="true"><span /><span /><span /></div>}
      </section>
    );
  }
  // choice: a bank question
  const options = optionsOf(block.q, language);
  return (
    <section className={styles.question} dir={dir}>
      <p className={styles.questionText} dir="auto">{field(block.q, 'question', language)}</p>
      <ol className={styles.options}>
        {options.map((o, i) => {
          const right = view.answers && i === block.q.correct_index;
          return (
            <li key={i} className={right ? styles.right : ''} dir="auto">
              <strong>{LETTERS[i]}.</strong> {o}{right && <span role="img" aria-label={s.answerKey}> ✓</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
