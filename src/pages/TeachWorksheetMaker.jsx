import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { bankQuizFor, drawSource } from '../lib/library';
import { EMPTY_PASSAGE, loadPerek, pesukimRef, readPassage } from '../lib/lessons';
import { LANGUAGES, dirOf, field, optionsOf } from '../lib/tests';
import { EXERCISES, LEVELS, makeSheet } from '../lib/worksheetMaker';
import { usePageTitle } from '../lib/pageTitle';
import { teachStrings } from '../components/teach/teachStrings';
import PassagePicker from '../components/teach/PassagePicker';
import TeachShell from '../components/teach/TeachShell';
import base from './Classes.module.css';
import ws from '../components/Worksheet.module.css';
import styles from './WorksheetMaker.module.css';

const LETTERS = { hebrew: 'אבגדהו', english: 'ABCDEF', spanish: 'ABCDEF' };
const QUESTIONS = 5;
const newSeed = () => Math.floor(Math.random() * 1e6) + 1;

const Hebrew = ({ children }) => <span dir="rtl" lang="he" className={styles.he}>{children}</span>;

// One exercise on the student's page.
function Exercise({ ex, n, s, lang }) {
  const letters = LETTERS[lang];
  return (
    <section className={styles.exercise}>
      <h2 className={styles.exTitle}>{n}. {s[`do_${ex.type}`]}</h2>
      {ex.type === 'cloze' && (
        <>
          {ex.bank && <p className={styles.bank}><strong>{s.wordList}:</strong>{ex.bank.map((w, i) => <Hebrew key={i}>{w}</Hebrew>)}</p>}
          <ol className={styles.items}>
            {ex.items.map((it) => (
              <li key={it.verse} className={styles.heLine} dir="rtl" lang="he">
                <sup>{it.verse}</sup> {it.parts.map((p, i) => <span key={i}>{p === null ? <span className={styles.blank} /> : p} </span>)}
              </li>
            ))}
          </ol>
        </>
      )}
      {ex.type === 'match' && (
        <div className={styles.match} dir="rtl" lang="he">
          <ol className={styles.items}>
            {ex.starts.map((x) => <li key={x.verse} className={styles.heLine}><span className={styles.box} /> <sup>{x.verse}</sup> {x.text}</li>)}
          </ol>
          <ol className={styles.items}>
            {ex.ends.map((x, i) => <li key={i} className={styles.heLine}><strong>{letters[i]}.</strong> {x}</li>)}
          </ol>
        </div>
      )}
      {ex.type === 'order' && (
        <ol className={styles.items}>
          {ex.items.map((x) => (
            <li key={x.verse} className={x.he ? styles.heLine : styles.line} dir={x.he ? 'rtl' : 'ltr'}><span className={styles.box} /> {x.text}</li>
          ))}
        </ol>
      )}
      {ex.type === 'translate' && (
        <ol className={styles.items}>
          {ex.items.map((x) => (
            <li key={x.verse}>
              <p className={styles.heLine} dir="rtl" lang="he"><sup>{x.verse}</sup> {x.text}</p>
              <div className={ws.wsLines} aria-hidden="true"><span /><span /></div>
            </li>
          ))}
        </ol>
      )}
      {ex.type === 'questions' && (
        <ol className={styles.questions}>
          {ex.items.map((q) => (
            <li key={q.id}>
              <p dir="auto">{field(q, 'question', lang)}</p>
              {ex.open
                ? <div className={ws.wsLines} aria-hidden="true"><span /><span /></div>
                : <ul className={styles.options}>{optionsOf(q, lang).map((o, i) => <li key={i} dir="auto"><strong>{letters[i]}.</strong> {o}</li>)}</ul>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// The same exercise's answers.
function Key({ ex, n, s, lang }) {
  const letters = LETTERS[lang];
  return (
    <div className={styles.key}>
      <strong>{n}. {s[`ex_${ex.type}`]}</strong>
      <ol className={styles.keyList}>
        {ex.type === 'cloze' && ex.items.map((it) => <li key={it.verse}>{it.verse}: <Hebrew>{it.answers.join(' · ')}</Hebrew></li>)}
        {ex.type === 'match' && ex.starts.map((x, i) => <li key={x.verse}>{x.verse}: <strong>{letters[ex.answers[i]]}</strong></li>)}
        {ex.type === 'order' && <li>{ex.answers.join(' – ')}</li>}
        {ex.type === 'translate' && ex.items.map((x) => <li key={x.verse} className={styles.wideKey}>{x.verse}: {x.answer}</li>)}
        {ex.type === 'questions' && ex.items.map((q, i) => (
          <li key={q.id} dir="auto">{i + 1}: {!ex.open && <strong>{letters[q.correct_index]}. </strong>}{optionsOf(q, lang)[q.correct_index]}</li>
        ))}
      </ol>
    </div>
  );
}

// Printable worksheets made from any passage (lib/worksheetMaker.js), plus
// questions from the bank when the sefer has them.
export default function TeachWorksheetMaker() {
  const navigate = useNavigate();
  const { isTeacher } = useAuth();
  const { language } = useLanguage();
  const s = teachStrings(language);
  usePageTitle(s.worksheets);

  const [passage, setPassage] = useState(EMPTY_PASSAGE);
  const [lang, setLang] = useState(language);
  const [picked, setPicked] = useState(['cloze', 'match', 'order', 'questions']);
  const [level, setLevel] = useState('standard');
  const [versions, setVersions] = useState(1);
  const [softNames, setSoftNames] = useState(true);
  const [showKey, setShowKey] = useState(true);
  const [seed, setSeed] = useState(newSeed);
  const [perek, setPerek] = useState({ key: null, verses: null });
  const [bank, setBank] = useState({ key: null, sets: [] });
  const [attempt, setAttempt] = useState(0); // "Try again" after a failed load

  const p = readPassage(passage);
  const { book, chapter } = p || {};
  const perekKey = p && `${book}.${chapter}.${lang}.${attempt}`;
  useEffect(() => {
    if (!isTeacher || !perekKey) return undefined;
    let active = true;
    loadPerek(book, chapter, lang)
      .then((verses) => { if (active) setPerek({ key: perekKey, verses }); })
      .catch(() => { if (active) setPerek({ key: perekKey, verses: null }); });
    return () => { active = false; };
  }, [isTeacher, perekKey, book, chapter, lang]);

  // Bank questions, a separate draw for each version.
  const open = level === 'challenge';
  const wantsBank = picked.includes('questions');
  const bankKey = p && wantsBank ? `${book}.${chapter}.${open}.${versions}.${seed}` : null;
  useEffect(() => {
    if (!isTeacher || !bankKey) return undefined;
    let active = true;
    const draw = () => (bankQuizFor(book) ? drawSource({ book, chapters: String(chapter), count: QUESTIONS }, { free: open }) : Promise.resolve([]));
    Promise.all(Array.from({ length: versions }, draw))
      .then((sets) => { if (active) setBank({ key: bankKey, sets }); })
      .catch(() => { if (active) setBank({ key: bankKey, sets: [] }); });
    return () => { active = false; };
  }, [isTeacher, bankKey, book, chapter, open, versions]);

  const from = p?.from;
  const to = p?.to;
  const ready = p && perek.key === perekKey;
  const bankReady = !wantsBank || bank.key === bankKey;
  const sheets = useMemo(() => {
    if (!ready || !perek.verses) return null;
    const verses = perek.verses.filter((v) => v.verse >= from && (!to || v.verse <= to));
    return Array.from({ length: versions }, (_, i) => {
      const made = makeSheet(verses, { exercises: picked, level, softNames, seed: seed + i * 7919 });
      const items = wantsBank && bankReady ? bank.sets[i] || [] : [];
      return items.length ? [...made, { type: 'questions', items, open }] : made;
    });
  }, [ready, perek, from, to, picked, level, softNames, seed, versions, wantsBank, bankReady, bank, open]);

  const missing = sheets && bankReady ? picked.filter((x) => !sheets[0].some((e) => e.type === x)) : [];
  const last = perek.verses?.length;
  const title = p ? pesukimRef({ book, chapter, from, to: Math.min(to || last || from, last || from) }, lang) : '';
  const ls = teachStrings(lang);
  const toggle = (x) => setPicked((l) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]));
  const chips = (label, options) => (
    <div className={base.label} role="group" aria-label={label}>
      {label}
      <div className={ws.toolbarRow}>
        {options.map(([key, text, on, set]) => (
          <button key={key} type="button" aria-pressed={on} className={`${ws.chip} ${on ? ws.chipOn : ''}`} onClick={set}>{text}</button>
        ))}
      </div>
    </div>
  );

  return (
    <TeachShell
      wide
      print
      back={<button className={base.back} onClick={() => navigate('/teach')}>{s.backToTeach}</button>}
    >
      <div className={styles.setup}>
        <h1 className={base.title}>{s.worksheets}</h1>
        <p className={base.sub}>{s.wsLead}</p>
        <div className={`${base.card} ${base.form}`}>
          <PassagePicker value={passage} onChange={setPassage} />
          {chips(s.exercises, EXERCISES.filter((x) => x !== 'translate' || lang !== 'hebrew')
            .map((x) => [x, s[`ex_${x}`], picked.includes(x), () => toggle(x)]))}
          {chips(s.level, Object.keys(LEVELS).map((x) => [x, s[`level_${x}`], level === x, () => setLevel(x)]))}
          <p className={base.hint} style={{ marginTop: -6 }}>{s[`levelHint_${level}`]}</p>
          {chips(s.versions, [1, 2, 3].map((n) => [n, String(n), versions === n, () => setVersions(n)]))}
          <p className={base.hint} style={{ marginTop: -6 }}>{s.versionsHint}</p>
          {chips(s.sheetLanguage, LANGUAGES.map((l) => [l.id, l.label, lang === l.id, () => setLang(l.id)]))}
          <div className={ws.toolbarRow}>
            <label className={base.check}><input type="checkbox" checked={showKey} onChange={(e) => setShowKey(e.target.checked)} />{s.answerKey}</label>
            <label className={base.check}><input type="checkbox" checked={softNames} onChange={(e) => setSoftNames(e.target.checked)} />{s.softNames}</label>
          </div>
          <div className={base.buttonRow} style={{ marginTop: 0 }}>
            <button className={base.primary} type="button" disabled={!sheets?.[0].length || !bankReady} onClick={() => window.print()}>{s.print}</button>
            <button className={base.secondary} type="button" onClick={() => setSeed(newSeed())}>{s.newSheet}</button>
          </div>
        </div>
        {missing.filter((x) => x !== 'translate' || lang !== 'hebrew').length > 0 && (
          <p className={base.hint} role="status">{s.notPossible(missing.map((x) => s[`ex_${x}`]).join(', '))}</p>
        )}
        {!picked.length && <p className={base.hint}>{s.pickExercise}</p>}
        {p && !ready && <p className={base.empty} style={{ marginTop: 12 }}>{s.loading}</p>}
        {ready && !perek.verses && (
          <div className={base.error} role="alert" style={{ marginTop: 12 }}>
            {s.loadError} <button className={base.textBtn} onClick={() => setAttempt(attempt + 1)}>{s.retry}</button>
          </div>
        )}
      </div>

      {sheets?.map((exercises, v) => exercises.length > 0 && (
        <article key={v} className={styles.version} dir={dirOf(lang)}>
          <div className={`${ws.worksheet} ${styles.sheet}`}>
            <header className={ws.wsHead}>
              <div>
                {versions > 1 && <p className={ws.wsSubtitle}>{ls.versionN(LETTERS[lang][v])}</p>}
                <h2 className={ws.wsTitle}>{title}</h2>
              </div>
              <div className={ws.wsFields}>
                <span>{ls.name} ____________________</span>
                <span>{ls.date} ____________</span>
              </div>
            </header>
            {exercises.map((ex, i) => <Exercise key={ex.type} ex={ex} n={i + 1} s={ls} lang={lang} />)}
            {showKey && (
              <section className={ws.wsKey}>
                <h2 className={ws.wsKeyTitle}>{ls.answerKey}: {title}{versions > 1 && ` · ${ls.versionN(LETTERS[lang][v])}`}</h2>
                {exercises.map((ex, i) => <Key key={ex.type} ex={ex} n={i + 1} s={ls} lang={lang} />)}
              </section>
            )}
          </div>
        </article>
      ))}
    </TeachShell>
  );
}
