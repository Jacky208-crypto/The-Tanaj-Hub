import { cleanSpanishNames, unwrapSpanishBrackets } from './spanishText.js';

// Turning Sefaria's verse HTML into plain text. Shared by the site and
// api/preview.js, so this file can't import browser-only code.

// Sefaria's JPS English is HTML: translator footnotes sit inline as
// <sup class="footnote-marker">a</sup><i class="footnote">Meaning of Heb. uncertain.</i>,
// the divine name is small caps (L<small>ORD</small>), and poetry lines are
// split with <br>. Footnotes have to go while they are still tagged: once the
// tags are stripped their text is indistinguishable from the verse.
function stripSefariaHtml(text) {
  return String(text)
    .replace(/<sup class="footnote-marker">[\s\S]*?<\/sup>/g, '')
    .replace(/<i class="footnote">[\s\S]*?<\/i>/g, '')
    .replace(/<sup class="endFootnote">[\s\S]*?<\/sup>/g, '')
    // Small caps: L<small>ORD</small> → Lord, G<small>OD</small> → God.
    .replace(/([A-Z])<small>([A-Z]+)<\/small>/g, (_, first, rest) => first + rest.toLowerCase())
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&[#a-z0-9]+;/gi, ' ');
}

export function cleanVerse(text, lang) {
  if (!text) return '';

  let cleaned = stripSefariaHtml(text)
    // Ezekiel 24 carries the verse numbers of a reordered text, e.g. "{24}".
    .replace(/\{[^}]+\}/g, '')
    .replace(/^\d+\./, '');

  if (lang === 'english') {
    // JPS brackets words the translator supplied ("[Abraham] planted a
    // tamarisk"), and its parentheses are part of the verse: keep both texts,
    // drop only the bracket marks.
    cleaned = cleaned.replace(/\[([^\]]*)\]/g, '$1');
  }
  if (lang === 'spanish') {
    cleaned = cleanSpanishNames(unwrapSpanishBrackets(cleaned))
      .replace(/\([^)]*\)/g, '')
      .replace(/\[[^\]]*\]/g, '');
  }
  // Hebrew: keep ketiv (written) / qere (read) pairs exactly as Sefaria shows
  // them, e.g. "(מלך) [הַמֶּֽלֶךְ]" — stripping them drops words from the pasuk.
  return cleaned
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?’”])/g, '$1')
    .replace(/([“‘])\s+/g, '$1')
    .trim();
}
