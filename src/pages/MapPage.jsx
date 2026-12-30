import { useState, useMemo, useRef, useEffect, useCallback, Component } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import { createRoot } from 'react-dom/client';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import 'leaflet.markercluster';
import { PLACE_TYPES, TIME_PERIODS } from '../data/places';
import { getPlaces, pick, placeName } from '../lib/content';
import ContentStatus from '../components/ContentStatus';
import {
  torahBooks, neviimRishonimBooks, neviimAjaranimBooks, ketuvimBooks, getBookById, parseChapters, bookLabel,
} from '../data/books';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { getAssignment, getMyResponses, saveResponse } from '../lib/supabaseClient';
import { usePageTitle } from '../lib/pageTitle';
import { readerPath } from '../lib/readerUrl';
import styles from './MapPage.module.css';

class MapErrorBoundary extends Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  render() {
    if (this.state.err) {
      return (
        <pre style={{ padding: 20, whiteSpace: 'pre-wrap', color: 'var(--danger)', fontSize: 12 }}>
          {String(this.state.err && this.state.err.stack || this.state.err)}
        </pre>
      );
    }
    return this.props.children;
  }
}

const TYPE_META = {
  city:       { color: '#1d3a8a', labelKey: 'map.cityTown' },
  region:     { color: '#7c3aed', labelKey: 'map.regionNation' },
  mountain:   { color: '#92400e', labelKey: 'map.mountain' },
  river:      { color: '#0369a1', labelKey: 'map.river' },
  water:      { color: '#0d9488', labelKey: 'map.seaLake' },
  wilderness: { color: '#b45309', labelKey: 'map.wilderness' },
};

const BASEMAPS = {
  map: {
    labelKey: 'map.basemapMap',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
  },
  terrain: {
    labelKey: 'map.basemapTerrain',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenTopoMap (CC-BY-SA)',
  },
  satellite: {
    labelKey: 'map.basemapSatellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
  },
};

const BOOK_GROUPS = [
  { section: 'Torah', title: 'torah.title', books: torahBooks },
  { section: 'Neviim Rishonim', title: 'neviim.rishonim', books: neviimRishonimBooks },
  { section: 'Neviim Ajaronim', title: 'neviim.ajaronim', books: neviimAjaranimBooks },
  { section: 'Ketuvim', title: 'ketuvim.title', books: ketuvimBooks },
];

function pinIcon(type) {
  const color = (TYPE_META[type] || TYPE_META.city).color;
  return L.divIcon({
    className: styles.pinWrap,
    html: `<span class="${styles.pin}" style="background:${color}"></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -10],
  });
}

// Ensures Leaflet recomputes its size once the flex container has settled,
// avoiding the partial-tile render on first paint.
function MapResizer() {
  const map = useMap();
  useEffect(() => {
    const fix = () => map.invalidateSize();
    const t = setTimeout(fix, 0);
    map.whenReady(fix);
    window.addEventListener('resize', fix);
    return () => { clearTimeout(t); window.removeEventListener('resize', fix); };
  }, [map]);
  return null;
}

// Cluster layer driving leaflet.markercluster directly.
// Built imperatively in an effect so it is safe under React StrictMode
// (mount → cleanup → mount recreates the group cleanly).
function ClusterLayer({ places, selected, onSelect, navigate, t, language, chapterFilter }) {
  const map = useMap();
  const groupRef = useRef(null);
  const markersRef = useRef(new Map());
  const rootsRef = useRef([]);

  useEffect(() => {
    const group = L.markerClusterGroup({ chunkedLoading: true, maxClusterRadius: 45 });
    const markers = new Map();
    const roots = [];

    for (const p of places) {
      // title gives each pin a name for screen readers (and a hover tip).
      const marker = L.marker([p.lat, p.lng], { icon: pinIcon(p.type), title: placeName(p, language), alt: placeName(p, language) });
      marker.on('click', () => onSelect(p));

      // Render the React popup into a detached node, bound lazily on open.
      const container = document.createElement('div');
      const root = createRoot(container);
      root.render(<PlacePopup place={p} navigate={navigate} t={t} language={language} chapterFilter={chapterFilter} />);
      roots.push(root);
      marker.bindPopup(container, { minWidth: 200, maxWidth: 260 });

      markers.set(p.id, marker);
      group.addLayer(marker);
    }

    map.addLayer(group);
    groupRef.current = group;
    markersRef.current = markers;
    rootsRef.current = roots;

    return () => {
      map.removeLayer(group);
      // Defer root unmount to avoid unmounting during React's render phase.
      const toUnmount = roots;
      setTimeout(() => toUnmount.forEach(r => r.unmount()), 0);
      groupRef.current = null;
      markersRef.current = new Map();
      rootsRef.current = [];
    };
  }, [places, map, onSelect, navigate, t, language, chapterFilter]);

  // Expand cluster to reveal the selected marker, then open its popup.
  useEffect(() => {
    const group = groupRef.current;
    if (!selected || !group) return;
    const marker = markersRef.current.get(selected.id);
    if (!marker) return;
    map.flyTo([selected.lat, selected.lng], Math.max(map.getZoom(), 9), { duration: 0.7 });
    group.zoomToShowLayer(marker, () => marker.openPopup());
  }, [selected, map]);

  return null;
}

// Fits the map to the filtered set whenever the filter signature changes
function FitBounds({ signature, points }) {
  const map = useMap();
  const last = useRef(null);
  useEffect(() => {
    if (last.current === signature) return;
    last.current = signature;
    if (!points.length) return;
    const bounds = L.latLngBounds(points.map(p => [p.lat, p.lng]));
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 10, animate: true });
  }, [signature, points, map]);
  return null;
}

export default function MapPage() {
  return (
    <MapErrorBoundary>
      <MapPageInner />
    </MapErrorBoundary>
  );
}

function MapPageInner() {
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const [places, setPlaces] = useState(null); // from Supabase
  const [placesError, setPlacesError] = useState(null);
  const [placesReload, setPlacesReload] = useState(0);
  const [search, setSearch] = useState('');
  const [activePeriods, setActivePeriods] = useState([]);
  const [activeTypes, setActiveTypes] = useState([]);
  const [book, setBook] = useState('');
  const [chapterText, setChapterText] = useState(''); // perakim of the chosen book: "1-20, 24-28"
  const [selected, setSelected] = useState(null);

  // ---- Map activity (a teacher's "find these places", ?activity=<assignment id>) ----
  const [params, setParams] = useSearchParams();
  const activityId = params.get('activity');
  const { user, loading: authLoading } = useAuth();
  const [activity, setActivity] = useState(null); // the assignment, or false if unavailable
  const [found, setFound] = useState([]);           // place ids found so far
  const [doneSaved, setDoneSaved] = useState(false);
  const progressKey = `tanaj-map-activity-${activityId}:${user?.id}`; // only used signed in

  useEffect(() => {
    if (!activityId || authLoading || !user) return;
    let active = true;
    Promise.all([getAssignment(activityId), getMyResponses()])
      .then(([a, responses]) => {
        if (!active) return;
        if (!a || a.kind !== 'map') { setActivity(false); return; }
        const done = responses.some((r) => r.assignment_id === a.id);
        let saved = [];
        try { saved = JSON.parse(localStorage.getItem(progressKey) || '[]'); } catch { /* storage unavailable */ }
        setActivity(a);
        setDoneSaved(done);
        setFound(done ? a.place_ids : saved.filter((id) => a.place_ids.includes(id)));
      })
      .catch(() => { if (active) setActivity(false); });
    return () => { active = false; };
  }, [activityId, user, authLoading, progressKey]);

  // Clicking a pin on the map (not a list item) is what counts as finding it.
  const markerHandler = useRef(setSelected);
  useEffect(() => {
    markerHandler.current = (p) => {
      setSelected(p);
      if (!activity || !activity.place_ids.includes(p.id) || found.includes(p.id)) return;
      const next = [...found, p.id];
      setFound(next);
      try { localStorage.setItem(progressKey, JSON.stringify(next)); } catch { /* storage unavailable */ }
      if (next.length === activity.place_ids.length && !doneSaved) {
        saveResponse(activity.id).then(() => setDoneSaved(true)).catch(() => {});
      }
    };
  }, [activity, found, doneSaved, progressKey]);
  const onMarkerClick = useCallback((p) => markerHandler.current(p), []);
  const exitActivity = () => setParams({});
  // Logged out: the activity can't be loaded (it belongs to a class).
  const shownActivity = activityId && !authLoading && !user ? false : activity;
  usePageTitle(shownActivity
    ? t('a11y.mapActivity')
    : selected ? t('a11y.onMap', { name: placeName(selected, language) }) : null);

  useEffect(() => {
    let active = true;
    getPlaces()
      .then((rows) => { if (active) setPlaces(rows); })
      .catch((e) => { if (active) setPlacesError(e.message); });
    return () => { active = false; };
  }, [placesReload]);

  const toggle = (setter, list) => (v) =>
    setter(list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

  // The perakim typed so far; a half-typed or invalid box filters nothing.
  const chapterParse = useMemo(() => {
    const max = getBookById(book)?.chapters;
    if (!book || !max || !chapterText.trim()) return { chapters: null, error: null };
    try {
      return { chapters: parseChapters(chapterText, max), error: null };
    } catch (e) {
      return { chapters: null, error: t('quiz.chaptersInvalid', { book: bookLabel(book, language), part: e.message, n: max }) };
    }
  }, [book, chapterText, t, language]);
  const chapterFilter = useMemo(
    () => (chapterParse.chapters ? { book, chapters: chapterParse.chapters } : null),
    [book, chapterParse]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (places ?? []).filter(p => {
      if (q) {
        // Matches the name in any language, so searching still works for
        // someone who knows the English or transliterated spelling.
        const hit = [p.name, p.name_es, p.name_he].some(n => n && n.toLowerCase().includes(q)) ||
          (p.aliases || []).some(a => a.toLowerCase().includes(q));
        if (!hit) return false;
      }
      if (activePeriods.length && !activePeriods.some(pr => p.periods.includes(pr))) return false;
      if (activeTypes.length && !activeTypes.includes(p.type)) return false;
      if (book && !p.books.includes(book)) return false;
      if (chapterFilter && !Object.keys(p.refs?.[book] ?? {}).some((c) => chapterFilter.chapters.includes(Number(c)))) return false;
      return true;
    });
  }, [places, search, activePeriods, activeTypes, book, chapterFilter]);

  // Includes whether places have loaded, so the map fits them once they arrive.
  const signature = useMemo(
    () => `${Boolean(places)}|${search}|${activePeriods.join(',')}|${activeTypes.join(',')}|${book}|${chapterFilter?.chapters.join(',') ?? ''}`,
    [places, search, activePeriods, activeTypes, book, chapterFilter]
  );

  const hasFilters = search || activePeriods.length || activeTypes.length || book || chapterText;
  const clearAll = () => { setSearch(''); setActivePeriods([]); setActiveTypes([]); setBook(''); setChapterText(''); };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <button className="back-btn" onClick={() => navigate('/')}>{t('nav.home')}</button>
        <h1 className={styles.title}>{t('map.title')}</h1>
        <span className={styles.count}>{places && t('map.count', { filtered: filtered.length, total: places.length })}</span>
      </header>

      <div className={styles.body}>
        <aside className={styles.sidebar}>
          {activityId && shownActivity === false && (
            <div className={styles.activity}>
              <p>{t('classes.mapUnavailable')}</p>
              <button className={styles.clearBtn} onClick={exitActivity}>{t('classes.exitActivity')}</button>
            </div>
          )}
          {activityId && shownActivity && (
            <div className={styles.activity}>
              <div className={styles.filterLabel}>{t('classes.mapActivity')}</div>
              <p className={styles.activityTitle}>{t('classes.findPlaces')}</p>
              {shownActivity.prompt && <p className={styles.activityPrompt} dir="auto">{shownActivity.prompt}</p>}
              <p className={styles.activityProgress}>
                {t('classes.foundOf', { found: found.length, n: shownActivity.place_ids.length })}
              </p>
              <ul className={styles.activityList}>
                {shownActivity.place_ids.map((id) => {
                  const place = places?.find((p) => p.id === id);
                  const isFound = found.includes(id);
                  return (
                    <li key={id} className={isFound ? styles.activityFound : undefined}>
                      <span aria-hidden="true">{isFound ? '✓' : '○'}</span> {place ? placeName(place, language) : id}
                    </li>
                  );
                })}
              </ul>
              {doneSaved && <p className={styles.activityDone}>{t('classes.mapDone')}</p>}
              <button className={styles.clearBtn} onClick={exitActivity}>{t('classes.exitActivity')}</button>
            </div>
          )}
          {!(activityId && shownActivity) && (<>
          <input
            className={styles.searchInput}
            aria-label={t('map.searchPlaceholder')}
            placeholder={t('map.searchPlaceholder')}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />

          <div className={styles.filterGroup}>
            <div className={styles.filterLabel}>{t('map.timePeriod')}</div>
            <div className={styles.chips}>
              {TIME_PERIODS.map(pr => (
                <button
                  key={pr}
                  className={`${styles.chip} ${activePeriods.includes(pr) ? styles.chipOn : ''}`}
                  onClick={() => toggle(setActivePeriods, activePeriods)(pr)}
                >{t(`map.periods.${pr}`)}</button>
              ))}
            </div>
          </div>

          <div className={styles.filterGroup}>
            <div className={styles.filterLabel}>{t('map.type')}</div>
            <div className={styles.chips}>
              {PLACE_TYPES.map(pt => (
                <button
                  key={pt}
                  className={`${styles.chip} ${activeTypes.includes(pt) ? styles.chipOn : ''}`}
                  onClick={() => toggle(setActiveTypes, activeTypes)(pt)}
                >
                  <span className={styles.dot} style={{ background: TYPE_META[pt].color }} />
                  {t(TYPE_META[pt].labelKey)}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.filterGroup}>
            <div className={styles.filterLabel}>{t('map.book')}</div>
            <select className={styles.select} value={book} onChange={e => { setBook(e.target.value); setChapterText(''); }} aria-label={t('map.book')}>
              <option value="">{t('map.allBooks')}</option>
              {BOOK_GROUPS.map(g => (
                <optgroup key={g.section} label={t(g.title)}>
                  {g.books.map(b => <option key={b.id} value={b.id}>{bookLabel(b.id, language)}</option>)}
                </optgroup>
              ))}
            </select>
            {book && (
              <>
                <input
                  className={styles.select}
                  value={chapterText}
                  placeholder={t('quiz.chaptersAll', { n: getBookById(book).chapters })}
                  onChange={e => setChapterText(e.target.value)}
                  aria-label={t('map.chapters')}
                  aria-invalid={Boolean(chapterParse.error)}
                  dir="ltr"
                />
                <div className={styles.filterHint}>{t('map.chaptersHint')}</div>
                {chapterParse.error && <div className={styles.filterError} role="alert">{chapterParse.error}</div>}
              </>
            )}
          </div>

          {hasFilters && (
            <button className={styles.clearBtn} onClick={clearAll}>{t('map.clearFilters')}</button>
          )}

          <ul className={styles.resultList}>
            {filtered.map(p => (
              <li key={p.id}>
                <button
                  type="button"
                  className={`${styles.resultItem} ${selected?.id === p.id ? styles.resultOn : ''}`}
                  aria-pressed={selected?.id === p.id}
                  onClick={() => setSelected(p)}
                >
                  <span className={styles.dot} style={{ background: TYPE_META[p.type].color }} />
                  <span className={styles.resultName}>{placeName(p, language)}</span>
                  <span className={styles.resultType}>{t(TYPE_META[p.type].labelKey)}</span>
                </button>
              </li>
            ))}
            {places && !filtered.length && <li className={styles.empty}>{t('map.noMatches')}</li>}
            {!places && (
              <li>
                <ContentStatus
                  error={placesError}
                  onRetry={() => { setPlacesError(null); setPlacesReload((k) => k + 1); }}
                />
              </li>
            )}
          </ul>
          </>)}
        </aside>

        <div className={styles.mapWrap}>
          <MapContainer center={[31.5, 35.2]} zoom={7} className={styles.map} scrollWheelZoom>
            <BasemapControl />
            <MapResizer />
            <FitBounds signature={signature} points={filtered} />
            <ClusterLayer
              places={filtered}
              selected={selected}
              onSelect={onMarkerClick}
              navigate={navigate}
              t={t}
              language={language}
              chapterFilter={chapterFilter}
            />
          </MapContainer>
        </div>
      </div>
    </div>
  );
}

// Basemap switcher rendered inside the map so it can swap the TileLayer
function BasemapControl() {
  const { t } = useLanguage();
  const [key, setKey] = useState('map');
  const bm = BASEMAPS[key];
  return (
    <>
      <TileLayer key={key} url={bm.url} attribution={bm.attribution} />
      <div className={styles.basemapSwitch}>
        {Object.entries(BASEMAPS).map(([k, v]) => (
          <button
            key={k}
            className={`${styles.basemapBtn} ${k === key ? styles.basemapOn : ''}`}
            onClick={() => setKey(k)}
          >{t(v.labelKey)}</button>
        ))}
      </div>
    </>
  );
}

function PlacePopup({ place, navigate, t, language, chapterFilter }) {
  const [openBook, setOpenBook] = useState(null); // book whose verses are listed
  const description = pick(place, 'description', language);
  const meta = TYPE_META[place.type] || TYPE_META.city;

  // The verses naming this place in a book as [chapter, verse] pairs, limited
  // to the perakim being filtered when this is the filtered book.
  const versesIn = (id) => {
    const only = chapterFilter?.book === id ? chapterFilter.chapters : null;
    return Object.entries(place.refs?.[id] ?? {})
      .filter(([c]) => !only || only.includes(Number(c)))
      .sort((a, b) => a[0] - b[0])
      .flatMap(([c, verses]) => verses.map((v) => [Number(c), v]));
  };
  const goTo = (id, chapter, verse) =>
    navigate(readerPath({ book: id, chapter, verse, lang: language }));
  const onBook = (id) => {
    const verses = versesIn(id);
    if (!verses.length) navigate(`/book/${id}`);
    else if (verses.length === 1) goTo(id, ...verses[0]);
    else setOpenBook(openBook === id ? null : id);
  };

  return (
    <div className={styles.popup}>
      <div className={styles.popupHead}>
        <span className={styles.dot} style={{ background: meta.color }} />
        <strong>{placeName(place, language)}</strong>
        <span className={styles.popupType}>{t(meta.labelKey)}</span>
      </div>
      {place.aliases?.length > 0 && (
        <div className={styles.popupAliases}>{t('map.also')} {place.aliases.join(', ')}</div>
      )}
      {description && <div className={styles.popupComment}>{description}</div>}

      <div className={styles.popupSubhead}>{t('map.appearsIn')}</div>
      <div className={styles.popupBooks}>
        {place.books.map(id => {
          const b = getBookById(id);
          if (!b) return null;
          const n = versesIn(id).length;
          return (
            <button
              key={id}
              className={styles.bookTag}
              aria-expanded={n > 1 ? openBook === id : undefined}
              onClick={() => onBook(id)}
            >
              {bookLabel(id, language)}{n > 0 && ` · ${n}`}
            </button>
          );
        })}
      </div>
      {openBook && (
        <div className={styles.popupVerses} role="group" aria-label={t('map.verses')}>
          {versesIn(openBook).map(([c, v]) => (
            <button key={`${c}:${v}`} className={styles.verseTag} onClick={() => goTo(openBook, c, v)}>
              {c}:{v}
            </button>
          ))}
        </div>
      )}

      <div className={styles.popupPeriods}>
        {place.periods.map(pr => <span key={pr} className={styles.periodTag}>{t(`map.periods.${pr}`)}</span>)}
      </div>
    </div>
  );
}
