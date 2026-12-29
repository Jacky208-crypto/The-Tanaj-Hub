// Addresses inside the reader, so any spot in the text can be shared:
//   /book/shemot/3                  a perek
//   /book/shemot/3/5                a pasuk
//   /book/shemot/3/5/Rashi          a pasuk with a commentary open
//   /book/shemot/3/5?midrash=<id>   a pasuk with one of our midrashim open
//   /book/bereshit/parasha/noach    a parasha (a pasuk read inside one keeps ?parasha=)
// ?lang= is added when reading in English or Spanish; Hebrew is the default.
// Also used by api/preview.js, so this file can't import browser-only code.

// Curated midrashim share the panel's "what is open" value with commentators.
export const MIDRASH_PREFIX = 'midrash:';

// "Or HaChaim" ↔ "Or_HaChaim". Quotes and brackets are escaped too, because
// chat apps cut a link short at them.
const toSegment = (title) => encodeURIComponent(title.replace(/ /g, '_'))
  .replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
export const sourceFromSegment = (segment) => (segment ? segment.replace(/_/g, ' ') : null);

// `source` is what is open in the commentary panel: a commentator's title or "midrash:<id>".
export function readerPath({ book, chapter, verse, source, parasha, lang }) {
  let path = `/book/${book}`;
  const params = new URLSearchParams();
  if (chapter) {
    path += `/${chapter}`;
    if (verse) {
      path += `/${verse}`;
      if (source?.startsWith(MIDRASH_PREFIX)) params.set('midrash', source.slice(MIDRASH_PREFIX.length));
      else if (source) path += `/${toSegment(source)}`;
    }
    if (parasha) params.set('parasha', parasha);
  } else if (parasha) {
    path += `/parasha/${parasha}`;
  }
  if (lang && lang !== 'hebrew') params.set('lang', lang);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
