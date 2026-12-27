import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { getBookById } from '../../data/books';
import { EMPTY_PASSAGE, commentaryBlock, loadPerek, questionBlocks, readPassage, withId } from '../../lib/lessons';
import { fetchSourceText, fetchVerseSources } from '../../lib/sefariaCommentary';
import { teachStrings } from './teachStrings';
import PassagePicker from './PassagePicker';
import styles from '../../pages/Classes.module.css';

// "Add to the lesson": text parts are added at once; pesukim, commentary and
// bank questions ask which passage first.
//   start  the passage to offer first (where the lesson already is)
//   onAdd  gets an array of blocks
export default function AddPart({ language, start, onAdd }) {
  const { language: site } = useLanguage();
  const s = teachStrings(site);
  const [open, setOpen] = useState(null); // 'pesukim' | 'commentary' | 'bank'
  const [passage, setPassage] = useState(null);
  const [count, setCount] = useState('3');
  const [sources, setSources] = useState(null); // commentators on the chosen pasuk
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const value = passage || start || EMPTY_PASSAGE;
  const picked = readPassage(value);
  const show = (kind) => { setOpen(open === kind ? null : kind); setSources(null); setError(''); };
  const run = async (fn) => {
    setBusy(true);
    setError('');
    try { await fn(); } catch { setError(s.loadError); }
    setBusy(false);
  };

  const submit = (e) => {
    e.preventDefault();
    if (!picked) return;
    run(async () => {
      if (open === 'pesukim') {
        // The perek's length is only known once its text is here.
        const last = (await loadPerek(picked.book, picked.chapter, language)).length;
        const from = Math.min(picked.from, last);
        onAdd([withId({ type: 'pesukim', book: picked.book, chapter: picked.chapter, from, to: Math.min(Math.max(picked.to || last, from), last) })]);
        setOpen(null);
      } else if (open === 'bank') {
        const blocks = await questionBlocks(picked.book, picked.chapter, Math.min(20, Math.max(1, Number(count) || 3)));
        if (!blocks.length) { setError(s.noBank); return; }
        onAdd(blocks);
        setOpen(null);
      } else {
        const found = await fetchVerseSources(getBookById(picked.book).sefaria, picked.chapter, picked.from);
        const list = [...found.featured, ...found.otherCommentary].slice(0, 24);
        setSources(list);
        if (!list.length) setError(s.noCommentary);
      }
    });
  };

  const addSource = (group) => run(async () => {
    const { passages } = await fetchSourceText(group);
    onAdd(await Promise.all(passages.map((p) => commentaryBlock(p, group.title, group.heTitle, language))));
  });

  const simple = [
    ['addHeading', { type: 'text', style: 'heading', text: '' }],
    ['addText', { type: 'text', style: 'body', text: '' }],
    ['addQuestion', { type: 'question', text: '', answer: '' }],
    ['addPrivate', { type: 'text', style: 'private', text: '' }],
  ];
  return (
    <div className={styles.card}>
      <p className={styles.sectionLabel} style={{ marginTop: 0 }}>{s.addPart}</p>
      <div className={styles.buttonRow} style={{ marginTop: 0 }}>
        {[['pesukim', 'addPesukim'], ['commentary', 'addCommentary'], ['bank', 'addBank']].map(([kind, label]) => (
          <button key={kind} type="button" className={styles.secondary} aria-expanded={open === kind} onClick={() => show(kind)}>+ {s[label]}</button>
        ))}
        {simple.map(([label, block]) => (
          <button key={label} type="button" className={styles.secondary} onClick={() => { setOpen(null); onAdd([withId(block)]); }}>+ {s[label]}</button>
        ))}
      </div>
      {open && (
        <form className={styles.form} style={{ marginTop: 14 }} onSubmit={submit}>
          <PassagePicker
            value={value}
            onChange={(p) => { setPassage(p); setSources(null); }}
            single={open === 'commentary'}
            range={open !== 'bank'}
          />
          {open === 'bank' && (
            <label className={styles.label} style={{ maxWidth: 120 }}>
              {s.bankCount}
              <input className={styles.input} type="number" min="1" max="20" value={count} onChange={(e) => setCount(e.target.value)} />
            </label>
          )}
          <div className={styles.buttonRow} style={{ marginTop: 0 }}>
            <button className={styles.primary} type="submit" disabled={busy || !picked}>
              {busy ? s.loading : open === 'commentary' ? s.findCommentary : s.add}
            </button>
          </div>
          {sources?.length > 0 && (
            <div className={styles.chipRow}>
              {sources.map((g) => (
                <button key={g.id} type="button" className={styles.placeChip} disabled={busy} onClick={() => addSource(g)}>
                  + {site === 'hebrew' ? g.heTitle : g.title}
                </button>
              ))}
            </div>
          )}
        </form>
      )}
      {error && <div className={styles.error} role="alert" style={{ marginTop: 10 }}>{error}</div>}
    </div>
  );
}
