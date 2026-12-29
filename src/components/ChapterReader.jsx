import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { bookLabel } from '../data/books';
import { parashiot, getParasha, parashaChapters } from '../data/parashiot';
import { usePageTitle } from '../lib/pageTitle';
import { MIDRASH_PREFIX, readerPath } from '../lib/readerUrl';
import { useAuth } from '../context/AuthContext';
import { getUserNotesForChapter } from '../lib/supabaseClient';
import { noteStrings } from './notes/noteStrings';
import { quotedVerses } from './notes/noteUtils';
import CommentaryPanel from './CommentaryPanel';
import { getMidrashVersesInChapter, useMidrashIndex } from '../lib/midrashim';
import { fetchChapterText, fetchSpanishFromSefaria, prefetchChapter } from '../lib/verseText';
import { whenIdle } from '../lib/cache';
import styles from './ChapterReader.module.css';
import { EditIcon, HighlighterIcon, QuestionIcon } from './notes/icons';

const LANGUAGES = ['hebrew', 'english', 'spanish'];
const LANG_LABELS = {
  hebrew: 'Hebrew',
  english: 'English',
  spanish: 'Español',
};

// Character offsets of a selection inside the pasuk text, for quoting just
// that part: { start, end } (start in the first pasuk, end in the last), or
// null when the selection takes in the whole of the pesukim.
function selectedPart(range, verse, verseTo, chapter) {
  const textOf = (v) => document.querySelector(`[data-chapter="${chapter}"][data-verse="${v}"] [data-verse-text]`);
  const first = textOf(verse);
  const last = textOf(verseTo);
  if (!first || !last) return null;
  const offsetIn = (el, node, offset, fallback) => {
    if (!el.contains(node)) return fallback;
    const r = document.createRange();
    r.selectNodeContents(el);
    r.setEnd(node, offset);
    return r.toString().length;
  };
  let start = offsetIn(first, range.startContainer, range.startOffset, 0);
  let end = offsetIn(last, range.endContainer, range.endOffset, last.textContent.length);
  // Leave out spaces picked up at the edges of the selection.
  while (start < first.textContent.length && /\s/.test(first.textContent[start])) start++;
  while (end > 0 && /\s/.test(last.textContent[end - 1])) end--;
  if (start === 0 && end >= last.textContent.length) return null;
  return { start, end };
}

// The user's notes per perek, kept for this visit so reopening a perek shows
// them at once while the fresh copy loads in the background.
const notesCache = new Map();

const MIN_PANEL_WIDTH = 420;
const PANEL_WIDTH_KEY = 'tanaj-commentary-width';

export default function ChapterReader({ book, initialChapter = null, initialParasha = null, initialVerse = null, initialLanguage = null, initialSource = null }) {
  const { t, language: uiLanguage } = useLanguage();
  const { user } = useAuth();
  const ns = noteStrings(uiLanguage);
  const midrashIndex = useMidrashIndex();
  // What is open: null (the picker), or { chapters: [{ chapter, start, end }], parasha }.
  // A chapter is one section covering the whole perek; a parasha is several
  // sections, trimmed to the parasha's first and last verse.
  const [view, setView] = useState(null);
  const [texts, setTexts] = useState({}); // chapter → { hebrew, english }
  const [spanishTexts, setSpanishTexts] = useState({}); // chapter → verses
  const [mode, setMode] = useState(initialParasha && parashiot[book.id] ? 'parasha' : 'chapter');
  const [language, setLanguage] = useState(initialLanguage || 'hebrew');
  const [loading, setLoading] = useState(false);
  const [loadingSpanish, setLoadingSpanish] = useState(false);
  const [error, setError] = useState(null);
  const [spanishError, setSpanishError] = useState(null);
  const hasParashiot = !!parashiot[book.id];

  const verseRefs = useRef({}); // "chapter:verse" → element
  const pendingVerseRef = useRef(null); // { chapter, verse }
  const [highlightVerse, setHighlightVerse] = useState(null); // "chapter:verse"
  const [selected, setSelected] = useState(null); // { chapter, verse }
  const selectedVerse = selected?.verse ?? null;
  const selectedChapter = selected?.chapter ?? null;
  // A pasuk a link brought us to without opening its panel: { chapter, verse }.
  // It stays in the address until something else is opened.
  const [linkedVerse, setLinkedVerse] = useState(null);
  const setSelection = useCallback((chapter, verse) => {
    pendingVerseRef.current = null;
    setLinkedVerse(null);
    setSelected({ chapter, verse });
  }, []);
  // A commentary to open in the panel once the verse from the URL renders.
  const pendingSourceRef = useRef(null);
  const [panelStart, setPanelStart] = useState(null);
  // What the panel has open now: a commentator's title, midrash:<id>, or null for the list.
  const [openSource, setOpenSource] = useState(null);
  const closeCommentary = useCallback(() => setSelected(null), []);

  const chapterNums = useMemo(() => (view ? view.chapters.map((c) => c.chapter) : []), [view]);
  // The chapter whose notes and commentary are showing: the clicked pasuk's.
  const focusChapter = selectedChapter ?? chapterNums[0] ?? null;

  // Tab name: "Shmuel Alef 12", "Bereshit · Noach", "Shmuel Alef 12:2",
  // "Shmuel Alef 12:2 with commentary" or "Shmuel Alef 12:2 · Radak".
  const bookName = bookLabel(book.id, uiLanguage);
  usePageTitle(view
    ? (selectedVerse
      ? (openSource && !openSource.startsWith(MIDRASH_PREFIX)
        ? `${bookName} ${selectedChapter}:${selectedVerse} · ${openSource}`
        : t('a11y.withCommentary', { ref: `${bookName} ${selectedChapter}:${selectedVerse}` }))
      : linkedVerse ? `${bookName} ${linkedVerse.chapter}:${linkedVerse.verse}`
      : view.parasha ? `${bookName} · ${uiLanguage === 'hebrew' ? view.parasha.he : view.parasha.label}` : `${bookName} ${chapterNums[0]}`)
    : null);

  // The user's notes on the open chapters: shown in the panel, and any pasuk
  // quoted in them is highlighted in the text.
  const [notesByChapter, setNotesByChapter] = useState({});
  const [notesError, setNotesError] = useState(null);
  // Text selected in the reader → { left, top, chapter, verse, verseTo, text } for the popup.
  const [selectionBar, setSelectionBar] = useState(null);
  // "Highlight & quote" / "Question on this" waiting for the panel's editor.
  const [pendingAction, setPendingAction] = useState(null);
  const clearPendingAction = useCallback(() => setPendingAction(null), []);

  // Commentary panel width on desktop: at least the original 420px, and
  // always leaving room for the text. Remembered on this device.
  const [panelWidth, setPanelWidth] = useState(() => {
    try { return Number(localStorage.getItem(PANEL_WIDTH_KEY)) || MIN_PANEL_WIDTH; } catch { return MIN_PANEL_WIDTH; }
  });
  const resizePanel = useCallback((w) => {
    const next = Math.round(Math.max(MIN_PANEL_WIDTH, Math.min(w, window.innerWidth - 360)));
    setPanelWidth(next);
    try { localStorage.setItem(PANEL_WIDTH_KEY, String(next)); } catch { /* storage unavailable */ }
  }, []);

  // Fetch Spanish for each chapter shown (served from the shared cache once loaded).
  const loadSpanish = useCallback(async (chapters) => {
    setLoadingSpanish(true);
    setSpanishError(null);
    try {
      const all = await Promise.all(chapters.map((ch) => fetchSpanishFromSefaria(book.sefaria, ch)));
      if (all.some((v) => !v.length)) throw new Error('No verses returned — chapter may be empty.');
      setSpanishTexts((prev) => {
        const next = { ...prev };
        chapters.forEach((ch, i) => { next[ch] = all[i]; });
        return next;
      });
    } catch (e) {
      setSpanishError(e.message);
    } finally {
      setLoadingSpanish(false);
    }
  }, [book]);

  const loadView = useCallback(async (nextView, lang) => {
    const chapters = nextView.chapters.map((c) => c.chapter);
    pendingVerseRef.current = null;
    setView(nextView);
    setSelected(null);
    setLinkedVerse(null);
    setLoading(true);
    setError(null);
    setSpanishError(null);
    setTexts({});
    setSpanishTexts({});

    try {
      const all = await Promise.all(chapters.map((ch) => fetchChapterText(book.sefaria, ch)));
      const next = {};
      chapters.forEach((ch, i) => { next[ch] = all[i]; });
      setTexts(next);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
    if (lang === 'spanish') loadSpanish(chapters);
  }, [book, loadSpanish]);

  const openChapter = useCallback((num, lang) => loadView({ chapters: [{ chapter: num, start: 1, end: null }], parasha: null }, lang), [loadView]);
  const openParasha = useCallback((p, lang) => loadView({ chapters: parashaChapters(p), parasha: p }, lang), [loadView]);

  // When arriving from Tanaj Search or a shared link (lib/readerUrl.js), open
  // it in the requested language and remember the verse so it can be scrolled
  // to once rendered.
  useEffect(() => {
    const lang = initialLanguage || 'hebrew';
    setLanguage(lang);
    const parasha = initialParasha ? getParasha(book.id, initialParasha) : null;
    if (parasha) {
      setMode('parasha');
      openParasha(parasha, lang);
    } else if (initialChapter) {
      setMode('chapter');
      openChapter(initialChapter, lang);
    }
    pendingVerseRef.current = initialVerse ? { chapter: initialChapter || parasha?.from[0], verse: initialVerse } : null;
    pendingSourceRef.current = initialVerse ? initialSource : null;
    setHighlightVerse(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id, initialChapter, initialParasha, initialVerse, initialLanguage, initialSource]);

  const activeLoading = language === 'spanish' ? loadingSpanish : loading;
  const activeError = language === 'spanish' ? spanishError : error;

  // Verses of one chapter in the language being read.
  const versesOf = useCallback(
    (ch) => (language === 'spanish' ? spanishTexts[ch] : texts[ch]?.[language]) || [],
    [language, texts, spanishTexts]
  );
  const ready = !!view && !activeLoading && !activeError && chapterNums.every((ch) => versesOf(ch).length > 0);

  // Once the active language's verses have actually rendered, scroll to the
  // verse Tanaj Search sent us to and briefly highlight it.
  useEffect(() => {
    if (!ready) return;
    const target = pendingVerseRef.current;
    if (!target) return;

    const key = `${target.chapter}:${target.verse}`;
    const el = verseRefs.current[key];
    if (!el) return; // verse divs not painted yet — try again next render
    pendingVerseRef.current = null;

    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightVerse(key);
    if (pendingSourceRef.current) {
      setPanelStart(pendingSourceRef.current);
      setOpenSource(pendingSourceRef.current);
      setSelection(target.chapter, target.verse);
      pendingSourceRef.current = null;
    } else {
      setLinkedVerse(target);
    }
    const timer = setTimeout(() => setHighlightVerse(null), 2500);
    return () => clearTimeout(timer);
  }, [ready, setSelection]);

  // Keep the address on exactly what is open, so copying it (or refreshing)
  // comes back to the same perek, pasuk and commentary. It bypasses the router
  // on purpose: a router navigation would load the text again.
  const parashaId = view?.parasha?.id;
  const openChapterNum = view && !view.parasha ? view.chapters[0].chapter : null;
  const urlVerse = selected || linkedVerse;
  useEffect(() => {
    // Still on the way to the pasuk a link asked for: leave its address alone.
    if (pendingVerseRef.current) return;
    const path = readerPath({
      book: book.id,
      chapter: urlVerse?.chapter ?? openChapterNum,
      verse: urlVerse?.verse,
      source: selected ? openSource : null,
      parasha: parashaId,
      lang: view ? language : null,
    });
    if (path !== window.location.pathname + window.location.search) {
      window.history.replaceState(window.history.state, '', path);
    }
  }, [book.id, view, openChapterNum, parashaId, urlVerse, selected, openSource, language]);

  const notesKeys = useRef({});
  useEffect(() => {
    setNotesError(null);
    if (!user || chapterNums.length === 0) {
      notesKeys.current = {};
      setNotesByChapter({});
      return;
    }
    const keys = {};
    const initial = {};
    for (const ch of chapterNums) {
      keys[ch] = `${user.id}:${book.id}:${ch}`;
      if (notesCache.has(keys[ch])) initial[ch] = notesCache.get(keys[ch]); // left out = still loading
    }
    notesKeys.current = keys;
    setNotesByChapter(initial);
    let active = true;
    for (const ch of chapterNums) {
      getUserNotesForChapter(book.id, ch)
        .then((rows) => {
          notesCache.set(keys[ch], rows);
          if (active) setNotesByChapter((prev) => ({ ...prev, [ch]: rows }));
        })
        .catch((e) => { if (active) setNotesError(e.message); });
    }
    return () => { active = false; };
  }, [user, book.id, chapterNums]);

  // The panel's notes are the clicked pasuk's chapter; its edits are kept in the cache too.
  const chapterNotes = notesByChapter[focusChapter] || [];
  const updateChapterNotes = useCallback((update) => {
    setNotesByChapter((prev) => {
      const prevRows = prev[focusChapter] || [];
      const next = typeof update === 'function' ? update(prevRows) : update;
      const key = notesKeys.current[focusChapter];
      if (key) notesCache.set(key, next);
      return { ...prev, [focusChapter]: next };
    });
  }, [focusChapter]);

  // Fetch the next perek while these are being read, so "next" is instant.
  const lastChapter = chapterNums[chapterNums.length - 1];
  useEffect(() => {
    if (!lastChapter || loading || lastChapter >= book.chapters) return;
    whenIdle(() => prefetchChapter(book.sefaria, lastChapter + 1, language));
  }, [lastChapter, loading, book, language]);

  const highlightedByChapter = useMemo(() => {
    const out = {};
    for (const ch of chapterNums) out[ch] = quotedVerses(notesByChapter[ch] || [], book.id, ch);
    return out;
  }, [notesByChapter, book.id, chapterNums]);
  const notedByChapter = useMemo(() => {
    const out = {};
    for (const ch of chapterNums) {
      const set = new Set();
      for (const n of notesByChapter[ch] || []) {
        if (!n.verse_from) continue;
        for (let v = n.verse_from; v <= (n.verse_to || n.verse_from); v++) set.add(v);
      }
      out[ch] = set;
    }
    return out;
  }, [notesByChapter, chapterNums]);

  // Show the "Highlight & quote" popup when words of a pasuk are selected.
  useEffect(() => {
    if (!user) return;
    let timer;
    // A selection can start and end in different chapters of a parasha, so a
    // pasuk is identified by chapter and verse together.
    const verseOf = (node) => {
      const el = node?.nodeType === 1 ? node : node?.parentElement;
      const row = el?.closest('[data-verse]');
      const verse = Number(row?.getAttribute('data-verse'));
      const chapter = Number(row?.getAttribute('data-chapter'));
      return verse && chapter ? { chapter, verse } : null;
    };
    const onSelection = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const sel = window.getSelection();
        const text = sel?.toString().replace(/\s+/g, ' ').trim();
        const a = sel && verseOf(sel.anchorNode);
        const b = sel && verseOf(sel.focusNode);
        if (!text || !a || !b) { setSelectionBar(null); return; }
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        // Quotes live in one chapter, so a selection spanning chapters gets no popup.
        if (a.chapter !== b.chapter) { setSelectionBar(null); return; }
        const verse = Math.min(a.verse, b.verse);
        const verseTo = Math.max(a.verse, b.verse);
        setSelectionBar({
          left: rect.left + rect.width / 2,
          top: rect.bottom + 8,
          chapter: a.chapter,
          verse,
          verseTo,
          text,
          range: selectedPart(range, verse, verseTo, a.chapter),
        });
      }, 200);
    };
    // The popup is placed once, so hide it rather than leave it behind on scroll.
    const onScroll = () => setSelectionBar(null);
    document.addEventListener('selectionchange', onSelection);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', onSelection);
      window.removeEventListener('scroll', onScroll);
    };
  }, [user]);

  // A quote covers the whole pasuk unless it was of part of the text — and the
  // part's offsets only make sense in the language it was quoted in.
  function wholeMark(ch, num) {
    return highlightedByChapter[ch]?.get(num)?.find((m) => m.start === null || m.lang !== language);
  }

  // Wrap the quoted parts of a pasuk in colored <mark>s.
  function markParts(text, marks) {
    if (!marks?.length) return text;
    const ranges = marks
      .map((m) => ({ color: m.color, from: Math.max(0, m.start), to: Math.min(text.length, m.end ?? text.length) }))
      .filter((r) => r.to > r.from)
      .sort((x, y) => x.from - y.from);
    const out = [];
    let at = 0;
    for (const r of ranges) {
      const from = Math.max(r.from, at);
      if (r.to <= from) continue;
      if (from > at) out.push(text.slice(at, from));
      out.push(
        <mark key={from} className={`${styles.partMark} ${styles[`mark_${r.color}`]}`}>{text.slice(from, r.to)}</mark>
      );
      at = r.to;
    }
    if (at < text.length) out.push(text.slice(at));
    return out;
  }

  function runSelectionAction(type) {
    if (!selectionBar) return;
    const { chapter, verse, verseTo, text, range } = selectionBar;
    setPanelStart(null);
    setSelection(chapter, verse);
    setPendingAction({ type, verse, verseTo, text, range });
    window.getSelection()?.removeAllRanges();
    setSelectionBar(null);
  }

  // Clicking a pasuk opens the panel — but not when the click ended a text selection.
  function openVerse(ch, num) {
    if (window.getSelection()?.toString().trim()) return;
    setPanelStart(null);
    setSelection(ch, num);
  }

  const handleLanguageChange = (lang) => {
    setLanguage(lang);
    if (lang === 'spanish' && view) loadSpanish(chapterNums);
  };

  const handleSelectChapter = (num) => {
    openChapter(num, language);
  };

  const handleSelectParasha = (p) => {
    openParasha(p, language);
  };

  const switchMode = (next) => {
    if (next === mode) return;
    setMode(next);
    goBack();
  };

  const goBack = () => {
    pendingVerseRef.current = null;
    setView(null);
    setSelected(null);
    setLinkedVerse(null);
    setTexts({});
    setSpanishTexts({});
    setError(null);
    setSpanishError(null);
  };

  const isRTL = language === 'hebrew';
  const parashaList = parashiot[book.id] || [];
  const showPicker = !view || (mode === 'parasha') !== !!view.parasha;
  const activeParashaId = view?.parasha?.id;
  const activeChapter = !view?.parasha ? chapterNums[0] : null;

  return (
    <div
      className={`${styles.container} ${selectedVerse ? styles.withPanel : ''}`}
      style={{ '--panel-width': `${Math.max(MIN_PANEL_WIDTH, panelWidth)}px` }}
    >
      {hasParashiot && (
        <div className={styles.modeToggle} role="tablist">
          {['chapter', 'parasha'].map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              className={`${styles.modeBtn} ${mode === m ? styles.modeActive : ''}`}
              onClick={() => switchMode(m)}
            >
              {t(m === 'chapter' ? 'chapterReader.byChapter' : 'chapterReader.byParasha')}
            </button>
          ))}
        </div>
      )}

      {mode === 'chapter' ? (
        <>
          <p className={styles.selectLabel}>{t('chapterReader.selectChapter')}</p>
          <div className={styles.buttonGrid}>
            {Array.from({ length: book.chapters }, (_, i) => i + 1).map((num) => (
              <button
                key={num}
                className={`chapter-btn ${activeChapter === num ? 'active' : ''}`}
                onClick={() => handleSelectChapter(num)}
                onPointerEnter={() => prefetchChapter(book.sefaria, num, language)}
                onFocus={() => prefetchChapter(book.sefaria, num, language)}
              >
                {num}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className={styles.selectLabel}>{t('chapterReader.selectParasha')}</p>
          <div className={styles.buttonGrid}>
            {parashaList.map((p) => (
              <button
                key={p.id}
                className={`chapter-btn ${styles.parashaBtn} ${activeParashaId === p.id ? 'active' : ''}`}
                onClick={() => handleSelectParasha(p)}
                onPointerEnter={() => prefetchChapter(book.sefaria, p.from[0], language)}
                onFocus={() => prefetchChapter(book.sefaria, p.from[0], language)}
              >
                <span className={styles.parashaName}>{p.label}</span>
                <span className={styles.parashaHe}>{p.he}</span>
                <span className={styles.parashaRange}>{p.from.join(':')}–{p.from[0] === p.to[0] ? p.to[1] : p.to.join(':')}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {view && !showPicker && (
        <div className={styles.content}>
          <button className="back-btn" onClick={goBack}>
            {t(view.parasha ? 'chapterReader.backToParashiot' : 'chapterReader.backToChapters')}
          </button>

          <div className={styles.langToggle}>
            {LANGUAGES.map((lang) => (
              <button
                key={lang}
                className={`${styles.langBtn} ${language === lang ? styles.langActive : ''}`}
                onClick={() => handleLanguageChange(lang)}
              >
                {LANG_LABELS[lang]}
              </button>
            ))}
          </div>

          {loading && <p className={styles.loading}>{t(view.parasha ? 'chapterReader.loadingParasha' : 'chapterReader.loadingChapter')}</p>}
          {loadingSpanish && <p className={styles.loading}>{t('chapterReader.loadingSpanish')}</p>}

          {error && (
            <div className={styles.error}>
              <p>{view.parasha ? t('chapterReader.errorLoadingParasha') : t('chapterReader.errorLoading', { chapter: chapterNums[0] })}</p>
              <p>{error}</p>
              <button className="chapter-btn" onClick={() => loadView(view, language)}>
                {t('chapterReader.tryAgain')}
              </button>
            </div>
          )}

          {language === 'spanish' && spanishError && (
            <div className={styles.error}>
              <p>No se pudo cargar la traducción en español.</p>
              <p style={{ fontSize: '0.85em', opacity: 0.7 }}>{spanishError}</p>
              <button className="chapter-btn" onClick={() => handleLanguageChange('spanish')}>
                Reintentar
              </button>
            </div>
          )}

          {ready && (
            <>
              {view.parasha && (
                <h2 className={styles.parashaTitle}>
                  {view.parasha.he}
                  <span>{view.parasha.label} · {view.parasha.from.join(':')}–{view.parasha.to.join(':')}</span>
                </h2>
              )}
              {view.chapters.map(({ chapter, start, end }) => {
                const verses = versesOf(chapter);
                const midrashVerses = getMidrashVersesInChapter(midrashIndex, book.sefaria, chapter);
                const noted = notedByChapter[chapter] || new Set();
                const last = end ?? verses.length;
                return (
                  <section key={chapter}>
                    <h2 className={view.parasha ? styles.chapterDivider : styles.chapterTitle}>{`פרק ${chapter}`}</h2>
                    {verses.slice(start - 1, last).map((verse, k) => {
                      const num = start + k;
                      const key = `${chapter}:${num}`;
                      const whole = wholeMark(chapter, num);
                      const isSelected = selected?.chapter === chapter && selectedVerse === num;
                      return (
                        <div
                          key={key}
                          ref={(el) => { verseRefs.current[key] = el; }}
                          role="button"
                          tabIndex={0}
                          data-chapter={chapter}
                          data-verse={num}
                          onClick={() => openVerse(chapter, num)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setPanelStart(null);
                              setSelection(chapter, num);
                            }
                          }}
                          className={`${styles.verse} ${styles.verseClickable} ${isSelected ? styles.verseSelected : ''} ${highlightVerse === key ? styles.verseHighlight : ''} ${whole ? `${styles.verseMarked} ${styles[`mark_${whole.color}`]}` : ''}`}
                        >
                          <span className={styles.verseNumber}>
                            {num}.
                            {midrashVerses.has(num) && (
                              <span className={styles.midrashMark} title={t('commentary.highlights')}></span>
                            )}
                            {noted.has(num) && (
                              <span className={styles.noteMark} title={ns.myNote}><EditIcon size={12} /></span>
                            )}
                          </span>
                          <span data-verse-text style={{ direction: isRTL ? 'rtl' : 'ltr' }}>
                            {whole ? verse : markParts(verse, highlightedByChapter[chapter]?.get(num))}
                          </span>
                        </div>
                      );
                    })}
                  </section>
                );
              })}
            </>
          )}
        </div>
      )}

      {selected && versesOf(selected.chapter)[selected.verse - 1] && (
        <CommentaryPanel
          book={book}
          chapter={selected.chapter}
          verse={selected.verse}
          verseText={versesOf(selected.chapter)[selected.verse - 1]}
          verseRTL={isRTL}
          readerLanguage={language}
          initialSelected={panelStart}
          onSourceChange={setOpenSource}
          onClose={closeCommentary}
          notes={chapterNotes}
          setNotes={updateChapterNotes}
          notesReady={Boolean(notesError || notesByChapter[focusChapter])}
          notesError={notesError}
          pendingAction={pendingAction}
          onActionDone={clearPendingAction}
          width={Math.max(MIN_PANEL_WIDTH, panelWidth)}
          onResize={resizePanel}
        />
      )}

      {selectionBar && (
        <div
          className={styles.selectionBar}
          style={{ left: selectionBar.left, top: selectionBar.top }}
          onMouseDown={(e) => e.preventDefault()}
        >
          <button onClick={() => runSelectionAction('quote')}><HighlighterIcon /> {ns.highlightQuote}</button>
          <button onClick={() => runSelectionAction('question')}><QuestionIcon /> {ns.questionOnThis}</button>
        </div>
      )}
    </div>
  );
}
