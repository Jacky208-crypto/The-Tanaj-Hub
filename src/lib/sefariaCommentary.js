import { cached, lookup, store, DAY } from './cache';

// Commentary for a single verse, pulled from Sefaria.
//
// Two steps, both lazy and cached in memory:
//   1. fetchVerseSources(book, chapter, verse) — Sefaria's /api/links for the
//      verse, grouped by commentator (Rashi, Ramban…) or midrash collection.
//      Genesis 1:1 alone has ~1,800 links, so we surface a short curated list
//      of commentators first and tuck the rest behind "More commentaries".
//   2. fetchSourceText(group) — the actual Hebrew + English text for one group,
//      fetched only when the user opens it.

// Shown first, in this order, whenever Sefaria has them for the verse.
const FEATURED_COMMENTATORS = [
  'Rashi',
  'Steinsaltz',
  'Ramban',
  'Ibn Ezra',
  'Sforno',
  'Rashbam',
  'Or HaChaim',
  'Radak',
  'Metzudat David',
  'Metzudat Zion',
  'Malbim',
  'Ralbag',
];

// Midrash texts are whole passages, so cap how many we fetch per collection.
const MAX_REFS_PER_GROUP = 8;

// Commentary on a verse is old and fixed, so each lookup is kept for a month
// (in memory and in IndexedDB): opening the same verse again needs no network.
const MAX_AGE = 30 * DAY;

// "Rashi on Genesis 1:2:3" → "Rashi on Genesis 1:2", so one request returns
// every comment the commentator made on the verse.
function collapseCommentaryRef(ref) {
  const m = ref.match(/^(.* \d+:\d+):\d+$/);
  return m ? m[1] : ref;
}

export function fetchVerseSources(sefariaBook, chapter, verse) {
  const key = `${sefariaBook}.${chapter}.${verse}`;
  return cached(`links:${key}`, () => loadVerseSources(key), { maxAge: MAX_AGE });
}

async function loadVerseSources(key) {

  const res = await fetch(
    `https://www.sefaria.org/api/links/${encodeURIComponent(key)}?with_text=0`
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const links = await res.json();
  if (!Array.isArray(links)) throw new Error(links?.error || 'Unexpected response');

  const groups = new Map();
  for (const link of links) {
    if (link.category !== 'Commentary' && link.category !== 'Midrash') continue;
    const title = link.collectiveTitle?.en || link.index_title;
    if (!title) continue;

    if (!groups.has(title)) {
      groups.set(title, {
        id: title,
        title,
        heTitle: link.collectiveTitle?.he || link.heTitle || title,
        category: link.category,
        refs: [],
      });
    }
    const group = groups.get(title);
    const ref = link.category === 'Commentary' ? collapseCommentaryRef(link.ref) : link.ref;
    if (!group.refs.includes(ref)) group.refs.push(ref);
  }

  const all = [...groups.values()];
  const byCount = (a, b) => b.refs.length - a.refs.length;

  const featured = FEATURED_COMMENTATORS
    .map((name) => groups.get(name))
    .filter((g) => g && g.category === 'Commentary');
  const otherCommentary = all
    .filter((g) => g.category === 'Commentary' && !FEATURED_COMMENTATORS.includes(g.title))
    .sort(byCount);
  const midrash = all.filter((g) => g.category === 'Midrash').sort(byCount);

  // Rashi doesn't comment on every verse; the panel still lists him so his
  // absence is explained rather than looking like a bug.
  return { featured, otherCommentary, midrash, hasRashi: groups.has('Rashi') };
}

// Keep Sefaria's light formatting (bold headwords, italics) but nothing else,
// and drop translator footnotes, which read as noise in a small panel.
function sanitize(html) {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  doc.querySelectorAll('sup.footnote-marker, i.footnote, .footnote').forEach((el) => el.remove());

  const ALLOWED = new Set(['B', 'STRONG', 'I', 'EM', 'BR', 'SMALL', 'BIG']);
  const walk = (node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      walk(child);
      if (ALLOWED.has(child.tagName)) {
        [...child.attributes].forEach((a) => child.removeAttribute(a.name));
      } else {
        child.replaceWith(...child.childNodes);
      }
    });
  };
  const root = doc.body.firstChild;
  walk(root);
  return root.innerHTML.trim();
}

function flatten(text) {
  if (Array.isArray(text)) return text.flatMap(flatten);
  return text ? [text] : [];
}

function fetchRef(ref) {
  return cached(`ref:${ref}`, () => loadRef(ref), { maxAge: MAX_AGE });
}

async function loadRef(ref) {
  const res = await fetch(
    `https://www.sefaria.org/api/v3/texts/${encodeURIComponent(ref)}?version=english&version=hebrew`
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error);

  const en = data.versions?.find((v) => v.language === 'en');
  const he = data.versions?.find((v) => v.language === 'he');
  return {
    ref: data.ref || ref,
    heRef: data.heRef || ref,
    en: flatten(en?.text).map(sanitize).filter(Boolean),
    he: flatten(he?.text).map(sanitize).filter(Boolean),
    enVersion: en?.versionTitle || null,
    heVersion: he?.versionTitle || null,
  };
}

// One commentator on a whole perek, in one request: a passage per pasuk that has
// a comment, [{ verse, ref, en: [html], he: [html] }].
export function fetchChapterCommentary(commentator, sefariaBook, chapter) {
  const ref = `${commentator} on ${sefariaBook} ${chapter}`;
  return cached(`perek:${ref}`, async () => {
    const res = await fetch(
      `https://www.sefaria.org/api/v3/texts/${encodeURIComponent(ref)}?version=english&version=hebrew`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const segments = (lang, i) => flatten(data.versions?.find((v) => v.language === lang)?.text?.[i]).map(sanitize).filter(Boolean);
    const count = Math.max(0, ...(data.versions || []).map((v) => v.text?.length || 0));
    return Array.from({ length: count }, (_, i) => ({
      verse: i + 1, ref: `${ref}:${i + 1}`, en: segments('en', i), he: segments('he', i),
    })).filter((p) => p.he.length || p.en.length);
  }, { maxAge: MAX_AGE });
}

// Returns an array of passages: [{ ref, heRef, en: [html], he: [html], ... }]
export async function fetchSourceText(group) {
  const refs = group.refs.slice(0, MAX_REFS_PER_GROUP);
  // Each passage is cached on its own, so a group that shares passages with
  // one opened before only fetches the new ones.
  const settled = await Promise.allSettled(refs.map(fetchRef));
  const passages = settled
    .filter((s) => s.status === 'fulfilled')
    .map((s) => s.value)
    .filter((p) => p.en.length || p.he.length);
  if (!passages.length) throw new Error('No text available for this source.');

  return { passages, truncated: group.refs.length > refs.length };
}

// ---- Machine translations --------------------------------------------------
// Sefaria has no Spanish commentary, and no English for many commentators
// (Metzudat Zion, Malbim on Neviim…). Those are translated with DeepL by
// api/translate-commentary.js and saved in Supabase's commentary_translations
// table. Saved ones are read straight from Supabase; the rest are translated
// (once, for every visitor) on first request.

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY;
const translationCache = new Map(); // `${lang}:${ref}` → [html], this visit only
const TRANSLATION_PREFIX = 'translation:';

async function readSavedTranslations(refs, lang) {
  if (!SUPABASE_URL || !SUPABASE_KEY) return [];
  const column = `segments_${lang}`;
  const list = refs.map((r) => `"${r.replace(/["\\]/g, '\\$&')}"`).join(',');
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/commentary_translations?select=ref,${column}&${column}=not.is.null&ref=in.(${encodeURIComponent(list)})`,
    { headers: { apikey: SUPABASE_KEY } }
  );
  // A missing table (setup SQL not run yet) shouldn't block translating.
  const rows = res.ok ? await res.json() : [];
  return rows.map((row) => ({ ref: row.ref, segments: row[column] }));
}

async function translateRef(ref, lang) {
  const res = await fetch('/api/translate-commentary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref, lang }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  return data.segments;
}

// Which passages have to be machine-translated to read them in `lang`
// ('es' or 'en'). Sefaria's own English is always preferred.
export function passagesToTranslate(passages, lang) {
  return lang === 'es' ? passages : passages.filter((p) => !p.en.length);
}

// Takes the passages from fetchSourceText and returns { [ref]: [html] } for
// those that need translating. Refs that fail are left out.
export async function fetchTranslation(passages, lang) {
  const refs = passagesToTranslate(passages, lang).map((p) => p.ref);
  const cacheKey = (ref) => `${lang}:${ref}`;
  const remember = (ref, segments) => {
    translationCache.set(cacheKey(ref), segments);
    store(TRANSLATION_PREFIX + cacheKey(ref), segments);
  };

  // Translations kept from earlier visits need no request at all.
  await Promise.all(refs.filter((r) => !translationCache.has(cacheKey(r))).map(async (r) => {
    const kept = await lookup(TRANSLATION_PREFIX + cacheKey(r), { maxAge: MAX_AGE });
    if (kept) translationCache.set(cacheKey(r), kept);
  }));
  const missing = refs.filter((r) => !translationCache.has(cacheKey(r)));

  if (missing.length) {
    for (const row of await readSavedTranslations(missing, lang)) {
      remember(row.ref, row.segments.map(sanitize).filter(Boolean));
    }
    const toTranslate = missing.filter((r) => !translationCache.has(cacheKey(r)));
    const settled = await Promise.allSettled(toTranslate.map((r) => translateRef(r, lang)));
    settled.forEach((s, i) => {
      if (s.status === 'fulfilled') remember(toTranslate[i], s.value.map(sanitize).filter(Boolean));
    });
    if (!refs.some((r) => translationCache.has(cacheKey(r)))) {
      throw settled.find((s) => s.status === 'rejected')?.reason || new Error('No translation available.');
    }
  }

  return Object.fromEntries(
    refs.filter((r) => translationCache.has(cacheKey(r))).map((r) => [r, translationCache.get(cacheKey(r))])
  );
}
