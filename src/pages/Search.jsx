import { useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  searchTanaj,
  findMatchRanges,
  TRANSLATION_LABELS,
} from '../lib/tanajSearch';
import { bookLabel } from '../data/books';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../lib/pageTitle';
import { readerPath } from '../lib/readerUrl';
import styles from './Search.module.css';

const LANGUAGES = ['hebrew', 'english', 'spanish'];
const LANG_LABELS = { hebrew: 'עברית', english: 'English', spanish: 'Español' };

const PLACEHOLDERS = {
  hebrew: 'חפש מילה…  (e.g. ברית)',
  english: 'Search a word…  (e.g. covenant)',
  spanish: 'Busca una palabra…  (ej. pacto)',
};

// Wrap exactly the spans that the search matched. Uses the same
// findMatchRanges as the search itself, so the highlight can never disagree
// with why the verse was returned.
function Highlighted({ text, query, lang, matchWhole }) {
  const ranges = findMatchRanges(text, query, lang, matchWhole);
  if (ranges.length === 0) return <>{text}</>;

  const pieces = [];
  let cursor = 0;
  ranges.forEach((r, i) => {
    if (r.start > cursor) pieces.push(text.slice(cursor, r.start));
    pieces.push(
      <mark key={i} className={styles.mark}>
        {text.slice(r.start, r.stop)}
      </mark>
    );
    cursor = r.stop;
  });
  if (cursor < text.length) pieces.push(text.slice(cursor));

  return <>{pieces}</>;
}

export default function Search() {
  const navigate = useNavigate();
  const { t, language: uiLanguage } = useLanguage();

  const [language, setLanguage] = useState('hebrew');
  const [query, setQuery] = useState('');
  const [matchWhole, setMatchWhole] = useState(false);

  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(0);
  const [searched, setSearched] = useState(false);
  const [searchedTerm, setSearchedTerm] = useState('');
  const [searchedLang, setSearchedLang] = useState('hebrew');
  const [searchedWhole, setSearchedWhole] = useState(false);
  usePageTitle(searched && searchedTerm ? t('a11y.searchFor', { q: searchedTerm }) : null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState(null);

  const abortRef = useRef(null);

  const performSearch = useCallback(async (term, lang, whole) => {
    if (!term) return;

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setProgress(t('search.searching'));
    setError(null);
    setResults([]);
    setTotal(0);
    setSearched(true);
    setSearchedTerm(term);
    setSearchedLang(lang);
    setSearchedWhole(whole);

    try {
      const { total: t, results: r } = await searchTanaj(term, lang, {
        matchWhole: whole,
        signal: controller.signal,
        onProgress: setProgress,
      });
      setResults(r);
      setTotal(t);
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const runSearch = useCallback(
    (e) => {
      if (e) e.preventDefault();
      performSearch(query.trim(), language, matchWhole);
    },
    [performSearch, query, language, matchWhole]
  );

  // Toggling "whole word" re-runs the search so non-whole matches drop out.
  const handleWholeToggle = (checked) => {
    setMatchWhole(checked);
    if (searched && searchedTerm) {
      performSearch(searchedTerm, searchedLang, checked);
    }
  };

  const isRTL = searchedLang === 'hebrew';

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t('search.title')}</h1>

      <button
        className="nav-btn"
        style={{ display: 'block', margin: '0 auto 24px' }}
        onClick={() => navigate('/')}
      >
        {t('nav.home')}
      </button>

      <p className={styles.subtext}>
        {t('search.subtext')}
      </p>

      <div className={styles.langToggle}>
        {LANGUAGES.map((lang) => (
          <button
            key={lang}
            className={`${styles.langBtn} ${language === lang ? styles.langActive : ''}`}
            onClick={() => setLanguage(lang)}
          >
            {LANG_LABELS[lang]}
          </button>
        ))}
      </div>

      <form className={styles.searchBar} onSubmit={runSearch}>
        <input
          className={styles.input}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={PLACEHOLDERS[language]}
          aria-label={PLACEHOLDERS[language]}
          dir={language === 'hebrew' ? 'rtl' : 'ltr'}
          autoFocus
        />
        <button className={styles.searchBtn} type="submit" disabled={loading}>
          {loading ? t('search.searching') : t('search.searchButton')}
        </button>
      </form>

      <label className={styles.wholeWord}>
        <input
          type="checkbox"
          checked={matchWhole}
          onChange={(e) => handleWholeToggle(e.target.checked)}
        />
        {t('search.matchWhole')}
      </label>

      <p className={styles.editionNote}>{t('search.searchingEdition', { edition: TRANSLATION_LABELS[language] })}</p>

      {loading && <p className={styles.status}>{progress || t('search.defaultStatus')}</p>}

      {error && (
        <div className={styles.error}>
          <p>{t('search.errorPrefix', { message: error })}</p>
          <button className="chapter-btn" onClick={() => runSearch()}>
            {t('search.tryAgain')}
          </button>
        </div>
      )}

      {!loading && !error && searched && (
        <>
          <p className={styles.count}>
            {total === 0
              ? t('search.noMatches', { term: searchedTerm })
              : t('search.matchesCount', { n: total, term: searchedTerm })}
          </p>

          <div className={styles.results}>
            {results.map((r) => (
              <button
                key={r.key}
                className={styles.result}
                onClick={() => navigate(readerPath({ book: r.bookId, chapter: r.chapter, verse: r.verse, lang: searchedLang }))}
              >
                <span className={styles.ref}>
                  {bookLabel(r.bookId, uiLanguage)} {r.chapter}:{r.verse}
                </span>
                <span
                  className={styles.verse}
                  dir={isRTL ? 'rtl' : 'ltr'}
                  style={{ textAlign: isRTL ? 'right' : 'left' }}
                >
                  <Highlighted
                    text={r.text}
                    query={searchedTerm}
                    lang={searchedLang}
                    matchWhole={searchedWhole}
                  />
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
