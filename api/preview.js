// Vercel function: GET /api/preview?path=/book/shemot/3/5/Rashi
//
// The card a chat app shows under a link. Chat apps don't run JavaScript, so
// they can't see the titles the site sets; vercel.json sends them (and only
// them — see the user-agent list there) here for every address that isn't one
// of the ready-made pages from scripts/prerender-meta.mjs. People always get
// the site itself.
//
// Names in the address are looked up before they are shown, so nobody can
// write their own text into our preview by editing a link.
//
// Environment variables: VITE_SUPABASE_URL and VITE_SUPABASE_KEY (public key:
// it can read exactly what a logged-out visitor can).

import { getBookById } from '../src/data/books.js';
import { FEATURED_COMMENTATORS } from '../src/data/commentators.js';
import { getParasha } from '../src/data/parashiot.js';
import { cleanVerse } from '../src/lib/cleanVerse.js';
import { applySpanishFixes } from '../src/lib/spanishText.js';
import { readerPath, sourceFromSegment, MIDRASH_PREFIX } from '../src/lib/readerUrl.js';

const SITE = 'https://thetanajhub.com';
const NAME = 'The Tanaj Hub';
const DEFAULT = {
  title: NAME,
  description: 'An interactive platform to learn the Tanach (Tanakh / Tanaj) with text, quizzes, summaries and discovery tools.',
};
// Chat apps give up after a few seconds; a plainer card beats no card.
const TIMEOUT = 2500;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function shorten(text, max = 200) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max).replace(/\s+\S*$/, '')}…`;
}

// The answer as JSON, or null if anything at all goes wrong.
async function getJson(url, options) {
  try {
    const res = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// ---- Sefaria ----
const VERSIONS = {
  hebrew: 'hebrew',
  english: 'english|Tanakh: The Holy Scriptures, published by JPS',
  spanish: 'spanish|Tanaj Español, trans. Rav Yehuda Ribco, 2026 [es]',
};
const sefariaText = (ref, version) =>
  getJson(`https://www.sefaria.org/api/v3/texts/${encodeURIComponent(ref)}?${version.map((v) => `version=${encodeURIComponent(v)}`).join('&')}`);

async function versesOf(book, chapter, lang) {
  const data = await sefariaText(`${book.sefaria} ${chapter}`, [VERSIONS[lang]]);
  const verses = data?.versions?.[0]?.text;
  if (!Array.isArray(verses)) return null;
  const fixed = lang === 'spanish' ? applySpanishFixes(book.sefaria, chapter, verses) : verses;
  return fixed.map((v) => cleanVerse(v, lang));
}

// What a commentator or midrash collection says on a pasuk: { title, text },
// or null if Sefaria doesn't list them there. The text can be empty.
async function commentaryOn(book, chapter, verse, source, lang) {
  const links = await getJson(`https://www.sefaria.org/api/links/${encodeURIComponent(`${book.sefaria}.${chapter}.${verse}`)}?with_text=0`);
  // Sefaria didn't answer: still name the well-known commentators.
  if (!Array.isArray(links)) return FEATURED_COMMENTATORS.includes(source) ? { title: source, text: '' } : null;
  const titleOf = (l) => l.collectiveTitle?.en || l.index_title;
  const link = links.find((l) => ['Commentary', 'Midrash'].includes(l.category) && titleOf(l) === source);
  if (!link) return null;
  const data = await sefariaText(link.ref, ['english', 'hebrew']);
  const textIn = (code) => {
    const text = data?.versions?.find((v) => v.language === code)?.text;
    return cleanVerse([text].flat(Infinity).filter(Boolean).join(' '), code === 'he' ? 'hebrew' : 'commentary');
  };
  const text = lang === 'hebrew' ? textIn('he') || textIn('en') : textIn('en') || textIn('he');
  return { title: titleOf(link), text };
}

// ---- Supabase ----
function supabase(path, body) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_KEY;
  if (!url || !key) return null;
  return getJson(`${url}/rest/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
}
const firstRow = async (path) => (await supabase(path))?.[0] || null;

// ---- One function per kind of address. Each returns { title, description, path? }. ----
async function bookCard([bookId, a, b, c], params) {
  const book = getBookById(bookId);
  if (!book) return null;
  const askedLang = params.get('lang');
  const lang = VERSIONS[askedLang] ? askedLang : 'hebrew';

  const parasha = a === 'parasha' && getParasha(book.id, b);
  if (parasha) {
    return {
      title: `Parashat ${parasha.label} (${book.label} ${parasha.from.join(':')}–${parasha.to.join(':')})`,
      description: `Read Parashat ${parasha.label} (${parasha.he}) in Hebrew, English or Spanish, with commentary on every pasuk.`,
      path: readerPath({ book: book.id, parasha: parasha.id, lang }),
    };
  }

  const chapter = Number(a);
  if (!Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters) {
    return {
      title: `${book.label} (${book.sefaria})`,
      description: `Read ${book.label} in Hebrew, English or Spanish, with commentary and practice questions.`,
      path: readerPath({ book: book.id }),
    };
  }
  const perek = {
    title: `${book.label} ${chapter} (${book.sefaria} ${chapter})`,
    description: `Read ${book.label}, perek ${chapter}, in Hebrew, English or Spanish, with commentary on every pasuk.`,
    path: readerPath({ book: book.id, chapter, lang }),
  };
  const verse = Number(b);
  if (!Number.isInteger(verse) || verse < 1) return perek;

  const midrashId = params.get('midrash');
  const source = sourceFromSegment(c);
  const [verses, commentary, midrash] = await Promise.all([
    versesOf(book, chapter, lang),
    source && !midrashId ? commentaryOn(book, chapter, verse, source, lang) : null,
    midrashId ? firstRow(`midrashim?id=eq.${encodeURIComponent(midrashId)}&select=id,anchors,title_en,title_es,title_he,story_en,story_es,story_he`) : null,
  ]);
  if (verses && verse > verses.length) return perek;

  const ref = `${book.label} ${chapter}:${verse}`;
  const at = { book: book.id, chapter, verse, lang, parasha: getParasha(book.id, params.get('parasha'))?.id };
  const pasuk = verses?.[verse - 1] || `Read ${ref} in Hebrew, English or Spanish, with commentary.`;
  if (commentary) {
    return {
      title: `${commentary.title} on ${ref}`,
      description: commentary.text || pasuk,
      path: readerPath({ ...at, source: commentary.title }),
    };
  }
  if (midrash?.anchors?.includes(`${book.sefaria} ${chapter}:${verse}`)) {
    const code = { hebrew: 'he', english: 'en', spanish: 'es' }[askedLang] || 'en';
    return {
      title: `${midrash[`title_${code}`] || midrash.title_en} – Midrash on ${ref}`,
      description: midrash[`story_${code}`] || midrash.story_en,
      path: readerPath({ ...at, source: MIDRASH_PREFIX + midrash.id }),
    };
  }
  return { title: `${ref} (${book.sefaria} ${chapter}:${verse})`, description: pasuk, path: readerPath(at) };
}

// "Shemot 2:4–6" for a note attached to the text.
function noteRef(note) {
  const book = note.book_id && getBookById(note.book_id);
  if (!book || !note.chapter) return null;
  const to = note.verse_to && note.verse_to !== note.verse_from ? `–${note.verse_to}` : '';
  return `${book.label} ${note.chapter}${note.verse_from ? `:${note.verse_from}${to}` : ''}`;
}

// A private note: the card shows its title and place, never its text or whose
// it is. Notes shared by email (/shared/note/<id>) need a login, so not even that.
async function sharedNoteCard([token, noteId]) {
  const note = noteId ? null : await supabase('rpc/get_shared_note', { nid: null, link_token: token });
  const ref = note && noteRef(note);
  return {
    title: note?.title || (ref ? `Notes on ${ref}` : 'A shared Tanaj note'),
    description: note?.title && ref ? `A study note on ${ref}, shared with you on ${NAME}.` : `A study note shared with you on ${NAME}.`,
  };
}

async function communityNoteCard([id]) {
  const note = await supabase('rpc/get_public_note', { pid: id });
  if (!note) return { title: 'Community note', description: `A Tanaj study note on ${NAME}.` };
  const ref = noteRef(note);
  return {
    title: note.title || (ref ? `Notes on ${ref}` : 'Community note'),
    description: `A Tanaj study note${ref ? ` on ${ref}` : ''}${note.author ? ` by ${note.author}` : ''}.`,
  };
}

async function testCard([slug]) {
  const row = ['custom', 'exam'].includes(slug) ? null
    : await firstRow(`practice_tests?slug=eq.${encodeURIComponent(slug)}&select=title_en,description_en`);
  return {
    title: row?.title_en || 'Tanaj test',
    description: row?.description_en || `Take this Tanaj test on ${NAME}.`,
  };
}

const CARDS = {
  book: bookCard,
  shared: sharedNoteCard,
  community: communityNoteCard,
  tests: testCard,
  live: () => ({ title: 'Join the live Tanaj game', description: 'Open the link to play along with your class.' }),
  teach: () => ({ title: 'Teacher Tools', description: 'Tanaj classes, assignments, lessons, worksheets and live quiz games for teachers.' }),
};

const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

export async function GET(request) {
  const url = new URL(request.url);
  const path = url.searchParams.get('path') || (url.pathname.startsWith('/api/') ? '/' : url.pathname);
  const [kind, ...rest] = path.split('/').filter(Boolean).map(decode);
  const card = (Object.hasOwn(CARDS, kind || '') && rest.length && await CARDS[kind](rest, url.searchParams)) || DEFAULT;

  const title = esc(card.title === NAME ? NAME : `${shorten(card.title, 120)} | ${NAME}`);
  const description = esc(shorten(card.description));
  const address = esc(SITE + (card.path || `/${[kind, ...rest].filter(Boolean).map(encodeURIComponent).join('/')}`));
  const image = `${SITE}/brand/apple-touch-icon.png`;

  return new Response(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<meta name="description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${NAME}">
<meta property="og:url" content="${address}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${image}">
</head>
<body><h1>${title}</h1><p>${description}</p></body>
</html>
`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // Never stored on Vercel's network: the same address gives people the site.
      'Cache-Control': 'private, no-store',
      Vary: 'User-Agent',
      'X-Robots-Tag': 'noindex',
    },
  });
}
