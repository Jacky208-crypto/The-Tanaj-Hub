import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { fetchVerseSources, fetchSourceText, fetchTranslation, passagesToTranslate } from '../lib/sefariaCommentary';
import { bookLabel } from '../data/books';
import { getMidrashimForVerse, parseAnchor, localized, useMidrashIndex } from '../lib/midrashim';
// The rich-text editor behind "My note" is a large download; fetch it only when the panel opens.
const PassukNotes = lazy(() => import('./notes/PassukNotes'));
import ClassVerseNotes from './notes/ClassVerseNotes';
import { MIDRASH_PREFIX, readerPath } from '../lib/readerUrl';
import { noteStrings } from './notes/noteStrings';
import styles from './CommentaryPanel.module.css';
import { EditIcon } from './notes/icons';

// Midrash collections shown before "More midrash" (sorted by how many
// passages each has on the verse).
const MIDRASH_PREVIEW = 5;

// Side panel (bottom sheet on phones) listing the commentators for the
// selected verse. Stays mounted while the user clicks through verses, so an
// open commentator (e.g. Rashi) follows them from verse to verse.
export default function CommentaryPanel({
  book, chapter, verse, verseText, verseRTL, readerLanguage, initialSelected = null, onSourceChange, onClose,
  notes, setNotes, notesReady, notesError, pendingAction, onActionDone, width, onResize,
}) {
  const { t, language } = useLanguage();
  const midrashIndex = useMidrashIndex();
  const bodyRef = useRef(null);
  const [resizing, setResizing] = useState(false);

  // Dragging the left edge: the panel's width is the distance to the window's right edge.
  function startResize(e) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setResizing(true);
  }
  function moveResize(e) {
    if (resizing) onResize(window.innerWidth - e.clientX);
  }
  const [sources, setSources] = useState(null);
  const [sourcesError, setSourcesError] = useState(null);
  const [selected, setSelected] = useState(initialSelected); // commentator title or midrash:<id> (one of our curated entries)
  // The reader puts what is open in the address and the tab name.
  useEffect(() => { onSourceChange(selected); }, [selected, onSourceChange]);
  const [text, setText] = useState(null);
  const [textError, setTextError] = useState(null);
  // Visitors start in their own language. Hebrew readers start on the original
  // rather than on a machine translation of it.
  const [textLang, setTextLang] = useState(
    language === 'spanish' ? 'es' : language === 'hebrew' ? 'he' : 'en'
  );
  const [translation, setTranslation] = useState(null); // { lang, byRef: { [ref]: [html] } }
  const [translationError, setTranslationError] = useState(null);
  const [showMore, setShowMore] = useState(false);
  const [showMoreMidrash, setShowMoreMidrash] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Load the list of commentators for this verse.
  useEffect(() => {
    let cancelled = false;
    setSources(null);
    setSourcesError(null);
    setShowMore(false);
    setShowMoreMidrash(false);
    fetchVerseSources(book.sefaria, chapter, verse)
      .then((s) => { if (!cancelled) setSources(s); })
      .catch((e) => { if (!cancelled) setSourcesError(e.message); });
    return () => { cancelled = true; };
  }, [book.sefaria, chapter, verse, reloadKey]);

  const allGroups = sources
    ? [...sources.featured, ...sources.otherCommentary, ...sources.midrash]
    : [];
  const group = allGroups.find((g) => g.id === selected) || null;

  const midrashim = getMidrashimForVerse(midrashIndex, book.sefaria, chapter, verse);
  const isMidrashSelected = selected?.startsWith(MIDRASH_PREFIX);
  const midrash = isMidrashSelected
    ? midrashim.find((m) => MIDRASH_PREFIX + m.id === selected) || null
    : null;

  // An open midrash that isn't anchored to the newly clicked verse → back to the list.
  // (Wait for the entries to load, or a midrash opened from a link would be dropped.)
  useEffect(() => {
    if (midrashIndex && isMidrashSelected && !midrash) setSelected(null);
  }, [midrashIndex, isMidrashSelected, midrash]);

  // Load the text of the open commentator. If it has nothing on this verse,
  // fall back to the list.
  useEffect(() => {
    if (!sources || !selected || isMidrashSelected) return;
    if (!group) { setSelected(null); return; }
    let cancelled = false;
    setText(null);
    setTextError(null);
    fetchSourceText(group)
      .then((r) => { if (!cancelled) setText(r); })
      .catch((e) => { if (!cancelled) setTextError(e.message); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources, selected]);

  const hasHe = text?.passages.some((p) => p.he.length);
  // A commentary with no Hebrew on Sefaria has no עברית button to stay on.
  const lang = textLang === 'he' && text && !hasHe ? 'en' : textLang;
  const needsTranslation = !!text && lang !== 'he' && passagesToTranslate(text.passages, lang).length > 0;

  // Translated only when asked for — it costs DeepL characters the first time
  // anyone opens a commentary in that language.
  useEffect(() => {
    if (!needsTranslation) return;
    let cancelled = false;
    setTranslation(null);
    setTranslationError(null);
    fetchTranslation(text.passages, lang)
      .then((byRef) => { if (!cancelled) setTranslation({ lang, byRef }); })
      .catch(() => { if (!cancelled) setTranslationError(t('commentary.translateError')); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, text]);

  const uiRTL = language === 'hebrew';

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const refLabel = `${bookLabel(book.id, language)} ${chapter}:${verse}`;

  const renderRow = (g) => (
    <li key={g.id}>
      <button className={styles.row} onClick={() => setSelected(g.id)}>
        <span className={styles.rowTitle}>{g.title}</span>
        <span className={styles.rowHe}>{g.heTitle}</span>
        {g.refs.length > 1 && <span className={styles.count}>{g.refs.length}</span>}
        <span className={styles.chevron}>›</span>
      </button>
    </li>
  );

  const translated = needsTranslation && translation?.lang === lang ? translation.byRef : null;
  const translating = needsTranslation && !translated && !translationError;

  return (
    <aside
      className={`${styles.panel} ${resizing ? styles.resizing : ''}`}
      style={{ '--panel-width': `${width}px` }}
      aria-label={t('commentary.title')}
    >
      <div
        className={styles.resizeHandle}
        onPointerDown={startResize}
        onPointerMove={moveResize}
        onPointerUp={() => setResizing(false)}
        onPointerCancel={() => setResizing(false)}
        role="separator"
        aria-orientation="vertical"
      />
      <header className={styles.header}>
        {group || midrash ? (
          <button className={styles.iconBtn} onClick={() => setSelected(null)} aria-label={t('commentary.back')}>
            ←
          </button>
        ) : (
          <span className={styles.iconSpacer} />
        )}
        <div className={styles.headerTitle}>
          <div className={styles.headerMain}>
            {midrash ? `${t('commentary.highlights')}` : group ? group.title : t('commentary.title')}
          </div>
          <div className={styles.headerSub}>{refLabel}</div>
        </div>
        <button
          className={styles.iconBtn}
          onClick={() => bodyRef.current?.querySelector('#passuk-notes')?.scrollIntoView({ behavior: 'smooth' })}
          aria-label={noteStrings(language).myNote}
          title={noteStrings(language).myNote}
        >
          <EditIcon size={18} />
        </button>
        <button className={styles.iconBtn} onClick={onClose} aria-label={t('commentary.close')}>
          ✕
        </button>
      </header>

      <div className={styles.body} ref={bodyRef}>
        <blockquote className={styles.verseQuote} dir={verseRTL ? 'rtl' : 'ltr'}>
          {verseText}
        </blockquote>

        {midrash && (
          <article className={styles.midrash} dir={uiRTL ? 'rtl' : 'ltr'}>
            <span className={styles.typeBadge}>{t(`commentary.types.${midrash.type}`)}</span>
            <h2 className={styles.midrashTitle}>{localized(midrash.title, language)}</h2>
            <p className={styles.midrashStory}>{localized(midrash.story, language)}</p>

            {midrash.otherView && (
              <div className={styles.otherView}>
                <div className={styles.otherViewLabel}>{t('commentary.otherView')}</div>
                <p>{localized(midrash.otherView, language)}</p>
              </div>
            )}

            <h3 className={styles.sectionLabel}>{t('commentary.sources')}</h3>
            <ul className={styles.sourceList}>
              {midrash.sources.map((ref) => (
                <li key={ref}>
                  <a
                    href={`https://www.sefaria.org/${encodeURIComponent(ref.replace(/ /g, '_'))}`}
                    target="_blank"
                    rel="noreferrer"
                    dir="ltr"
                  >
                    {ref} ↗
                  </a>
                </li>
              ))}
            </ul>

            {midrash.anchors.length > 1 && (
              <>
                <h3 className={styles.sectionLabel}>{t('commentary.alsoIn')}</h3>
                <div className={styles.anchorChips}>
                  {midrash.anchors.map(parseAnchor).filter(Boolean).map((a) => {
                    const current = a.book.id === book.id && a.chapter === chapter && a.verse === verse;
                    if (current) return null;
                    return (
                      <Link
                        key={a.label}
                        className={styles.anchorChip}
                        dir="ltr"
                        to={readerPath({ book: a.book.id, chapter: a.chapter, verse: a.verse, source: MIDRASH_PREFIX + midrash.id, lang: readerLanguage })}
                      >
                        {bookLabel(a.book.id, language)} {a.chapter}:{a.verse}
                      </Link>
                    );
                  })}
                </div>
              </>
            )}
          </article>
        )}

        {!group && !midrash && midrashim.length > 0 && (
          <section>
            <h3 className={`${styles.sectionLabel} ${styles.highlightLabel}`}>{t('commentary.highlights')}</h3>
            <ul className={styles.list}>
              {midrashim.map((m) => (
                <li key={m.id}>
                  <button className={`${styles.row} ${styles.midrashRow}`} onClick={() => setSelected(MIDRASH_PREFIX + m.id)}>
                    <span className={styles.midrashRowText} dir={uiRTL ? 'rtl' : 'ltr'}>
                      <span className={styles.typeBadgeSmall}>{t(`commentary.types.${m.type}`)}</span>
                      <span className={styles.rowTitle}>{localized(m.title, language)}</span>
                    </span>
                    <span className={styles.chevron}>›</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!group && !midrash && (
          <>
            {!sources && !sourcesError && <p className={styles.status}>{t('commentary.loading')}</p>}
            {sourcesError && (
              <div className={styles.status}>
                <p>{t('commentary.error')}</p>
                <button className={styles.linkBtn} onClick={() => setReloadKey((k) => k + 1)}>
                  {t('chapterReader.tryAgain')}
                </button>
              </div>
            )}
            {sources && allGroups.length === 0 && midrashim.length === 0 && (
              <p className={styles.status}>{t('commentary.none')}</p>
            )}

            {sources && (sources.featured.length > 0 || sources.otherCommentary.length > 0 || !sources.hasRashi) && (
              <section>
                <h3 className={styles.sectionLabel}>{t('commentary.commentary')}</h3>
                <ul className={styles.list}>
                  {!sources.hasRashi && (
                    <li>
                      <div className={`${styles.row} ${styles.rowDisabled}`}>
                        <span className={styles.rowTitle}>Rashi</span>
                        <span className={styles.rowNote}>{t('commentary.noRashi')}</span>
                        <span className={styles.rowHe}>רש"י</span>
                      </div>
                    </li>
                  )}
                  {sources.featured.map(renderRow)}
                </ul>
                {sources.otherCommentary.length > 0 && (
                  <>
                    <button className={styles.moreBtn} onClick={() => setShowMore((v) => !v)}>
                      {showMore ? '▾' : '▸'} {t('commentary.more', { count: sources.otherCommentary.length })}
                    </button>
                    {showMore && <ul className={styles.list}>{sources.otherCommentary.map(renderRow)}</ul>}
                  </>
                )}
              </section>
            )}

            {sources?.midrash.length > 0 && (
              <section>
                <h3 className={styles.sectionLabel}>{t('commentary.midrash')}</h3>
                <ul className={styles.list}>
                  {sources.midrash.slice(0, MIDRASH_PREVIEW).map(renderRow)}
                </ul>
                {sources.midrash.length > MIDRASH_PREVIEW && (
                  <>
                    <button className={styles.moreBtn} onClick={() => setShowMoreMidrash((v) => !v)}>
                      {showMoreMidrash ? '▾' : '▸'}{' '}
                      {t('commentary.moreMidrash', { count: sources.midrash.length - MIDRASH_PREVIEW })}
                    </button>
                    {showMoreMidrash && (
                      <ul className={styles.list}>{sources.midrash.slice(MIDRASH_PREVIEW).map(renderRow)}</ul>
                    )}
                  </>
                )}
              </section>
            )}
          </>
        )}

        {group && (
          <>
            {!text && !textError && <p className={styles.status}>{t('commentary.loading')}</p>}
            {textError && <p className={styles.status}>{textError}</p>}

            {text && (
              <>
                <div className={styles.langToggle}>
                  <button
                    className={`${styles.langBtn} ${lang === 'es' ? styles.langActive : ''}`}
                    onClick={() => setTextLang('es')}
                  >
                    Español
                  </button>
                  <button
                    className={`${styles.langBtn} ${lang === 'en' ? styles.langActive : ''}`}
                    onClick={() => setTextLang('en')}
                  >
                    English
                  </button>
                  {hasHe && (
                    <button
                      className={`${styles.langBtn} ${lang === 'he' ? styles.langActive : ''}`}
                      onClick={() => setTextLang('he')}
                    >
                      עברית
                    </button>
                  )}
                </div>

                {needsTranslation && (
                  translationError ? <p className={styles.status}>{translationError}</p>
                    : translating ? <p className={styles.status}>{t('commentary.loading')}</p>
                    : <p className={styles.machineNote}>{t('commentary.machineTranslated')}</p>
                )}

                {!translating && text.passages.map((p) => {
                  // A passage that couldn't be translated falls back to the original.
                  const machine = translated?.[p.ref];
                  const useHe = !machine && (lang === 'he' ? p.he.length > 0 : p.en.length === 0);
                  const segments = machine || (useHe ? p.he : p.en);
                  const version = useHe || !p.en.length ? p.heVersion : p.enVersion;
                  return (
                    <article key={p.ref} className={styles.passage}>
                      {group.category === 'Midrash' && (
                        <div className={styles.passageRef}>{useHe ? p.heRef : p.ref}</div>
                      )}
                      {segments.map((html, i) => (
                        <p
                          key={i}
                          className={useHe ? styles.segmentHe : styles.segment}
                          dir={useHe ? 'rtl' : 'ltr'}
                          dangerouslySetInnerHTML={{ __html: html }}
                        />
                      ))}
                      <div className={styles.attribution}>
                        {t('commentary.via')}{' '}
                        <a
                          href={`https://www.sefaria.org/${encodeURIComponent(p.ref.replace(/ /g, '_'))}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Sefaria
                        </a>
                        {version && ` · ${version}`}
                        {machine && ` · DeepL`}
                      </div>
                    </article>
                  );
                })}

                {text.truncated && (
                  <a
                    className={styles.linkBtn}
                    href={`https://www.sefaria.org/${encodeURIComponent(`${book.sefaria}.${chapter}.${verse}`)}?with=${encodeURIComponent(group.title)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t('commentary.seeAll', { count: group.refs.length })}
                  </a>
                )}
              </>
            )}
          </>
        )}

        <ClassVerseNotes book={book} chapter={chapter} verse={verse} />

        <Suspense fallback={null}>
        <PassukNotes
          book={book}
          chapter={chapter}
          verse={verse}
          verseText={verseText}
          readerLanguage={readerLanguage}
          notes={notes}
          setNotes={setNotes}
          notesReady={notesReady}
          notesError={notesError}
          pendingAction={pendingAction}
          onActionDone={onActionDone}
        />
        </Suspense>
      </div>
    </aside>
  );
}
