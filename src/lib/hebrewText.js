// Helpers for showing and printing pesukim in teacher tools.
//
// Hebrew marks: U+0591–05AF are te'amim (cantillation), U+05B0–05BC, 05BF,
// 05C1–05C2, 05C4–05C5 and 05C7 are nikud. U+05BE (maqaf), 05C0 (paseq) and
// 05C3 (sof pasuk) are punctuation, so they are handled on their own.

const TEAMIM = /[\u0591-\u05AF\u05BD]/g;
const NIKUD = /[\u05B0-\u05BC\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/g;
const ETNACHTA = '\u0591';
const M = '[\\u0591-\\u05BD\\u05BF\\u05C1\\u05C2\\u05C4\\u05C5\\u05C7\\u034F]*'; // any marks on a letter

export const stripTeamim = (s) => s.replace(TEAMIM, '').replace(/\s*\u05C0/g, '').replace(/\s+/g, ' ').trim();
export const stripNikud = (s) => stripTeamim(s).replace(NIKUD, '');

// Only the letters of a word (no marks or punctuation).
export const lettersOf = (s) => s.replace(/[^\u05D0-\u05EA]/g, '');

// Sefaria shows ketiv/qere pairs as "(ketiv) [qere]". Exercises use the qere,
// the way the pasuk is read.
export const readingText = (s) => s
  .replace(/\([^)]*\)\s*(?=\[)/g, '')
  .replace(/\[([^\]]*)\]/g, '$1')
  .replace(/\s+/g, ' ')
  .trim();

// Printed pages get thrown away, so the Name can be written ה׳ and Elokim
// with a kuf. The "אלהי" pattern needs the yud, so it leaves אלה ("these") alone.
const NAME = new RegExp(`י${M}ה${M}ו${M}ה${M}`, 'g');
const ELOKIM = new RegExp(`(א${M}ל${M})ה(${M}י)`, 'g');
export const softenNames = (s) => s.replace(NAME, 'ה׳').replace(ELOKIM, '$1ק$2');

export function isDivineName(word) {
  const w = lettersOf(word);
  return /יהוה$/.test(w) || /אל[הק]י/.test(w) || /^[ובכלמהש]?(אדני|שדי)$/.test(w);
}

// The two halves of a pasuk, divided at its etnachta (the pasuk's own
// half-way pause), or null when it has none.
export function splitAtEtnachta(pasuk) {
  const words = readingText(pasuk).split(' ').filter((w) => lettersOf(w));
  const at = words.findIndex((w) => w.includes(ETNACHTA));
  if (at < 0 || at === words.length - 1) return null;
  return [words.slice(0, at + 1), words.slice(at + 1)];
}
