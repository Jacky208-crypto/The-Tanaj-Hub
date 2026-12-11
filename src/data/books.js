// Torah
export const torahBooks = [
  { id: 'bereshit',  label: 'Bereshit',  sefaria: 'Genesis',      chapters: 50 },
  { id: 'shemot',   label: 'Shemot',    sefaria: 'Exodus',       chapters: 40 },
  { id: 'vaikra',   label: 'Vaikra',    sefaria: 'Leviticus',    chapters: 27 },
  { id: 'bamidbar', label: 'Bamidbar',  sefaria: 'Numbers',      chapters: 36 },
  { id: 'devarim',  label: 'Devarim',   sefaria: 'Deuteronomy',  chapters: 34 },
];

// Neviim Rishonim
export const neviimRishonimBooks = [
  { id: 'yehoshua',   label: 'Yehoshua',    sefaria: 'Joshua',          chapters: 24 },
  { id: 'shoftim',    label: 'Shoftim',     sefaria: 'Judges',          chapters: 21 },
  { id: 'shmuela',    label: 'Shmuel Alef', sefaria: 'I Samuel',        chapters: 31 },
  { id: 'shmuelb',    label: 'Shmuel Bet',  sefaria: 'II Samuel',       chapters: 24 },
  { id: 'melajima',   label: 'Melajim Alef',sefaria: 'I Kings',         chapters: 22 },
  { id: 'melajimb',   label: 'Melajim Bet', sefaria: 'II Kings',        chapters: 25 },
];

// Neviim Ajaronim
export const neviimAjaranimBooks = [
  { id: 'yeshayahu', label: 'Yeshayahu', sefaria: 'Isaiah',     chapters: 66 },
  { id: 'yirmiyahu', label: 'Yirmiyahu', sefaria: 'Jeremiah',   chapters: 52 },
  { id: 'yejezkel',  label: 'Yejezkel',  sefaria: 'Ezekiel',    chapters: 48 },
  { id: 'hoshea',    label: 'Hoshea',    sefaria: 'Hosea',      chapters: 14 },
  { id: 'yoel',      label: 'Yoel',      sefaria: 'Joel',       chapters: 4  },
  { id: 'amosh',     label: 'Amos',      sefaria: 'Amos',       chapters: 9  },
  { id: 'ovadia',    label: 'Ovadia',    sefaria: 'Obadiah',    chapters: 1  },
  { id: 'yona',      label: 'Yona',      sefaria: 'Jonah',      chapters: 4  },
  { id: 'mija',      label: 'Mija',      sefaria: 'Micah',      chapters: 7  },
  { id: 'nahum',     label: 'Nahum',     sefaria: 'Nahum',      chapters: 3  },
  { id: 'habakuk',   label: 'Habakuk',   sefaria: 'Habakkuk',   chapters: 3  },
  { id: 'tzefania',  label: 'Tzefania',  sefaria: 'Zephaniah',  chapters: 3  },
  { id: 'jagai',     label: 'Jagai',     sefaria: 'Haggai',     chapters: 2  },
  { id: 'zejaria',   label: 'Zejaria',   sefaria: 'Zechariah',  chapters: 14 },
  { id: 'malaji',    label: 'Malaji',    sefaria: 'Malachi',    chapters: 3  },
];

// Ketuvim
export const ketuvimBooks = [
  { id: 'tehilim',          label: 'Tehilim',           sefaria: 'Psalms',              chapters: 150 },
  { id: 'mishle',           label: 'Mishle',            sefaria: 'Proverbs',            chapters: 31  },
  { id: 'iyov',             label: 'Iyov',              sefaria: 'Job',                 chapters: 42  },
  { id: 'shir-hashirim',    label: 'Shir Hashirim',     sefaria: 'Song of Songs',       chapters: 8   },
  { id: 'rut',              label: 'Rut',               sefaria: 'Ruth',                chapters: 4   },
  { id: 'eja',              label: 'Eja',               sefaria: 'Lamentations',        chapters: 5   },
  { id: 'kohelet',          label: 'Kohelet',           sefaria: 'Ecclesiastes',        chapters: 12  },
  { id: 'ester',            label: 'Ester',             sefaria: 'Esther',              chapters: 10  },
  { id: 'daniel',           label: 'Daniel',            sefaria: 'Daniel',              chapters: 12  },
  { id: 'ezra',             label: 'Ezra',              sefaria: 'Ezra',                chapters: 10  },
  { id: 'nehemia',          label: 'Nehemia',           sefaria: 'Nehemiah',            chapters: 13  },
  { id: 'divre-hayamim-a',  label: 'Divre Hayamim Alef',sefaria: 'I Chronicles',        chapters: 29  },
  { id: 'divre-hayamim-b',  label: 'Divre Hayamim Bet', sefaria: 'II Chronicles',       chapters: 36  },
];

export const allBooks = [...torahBooks, ...neviimRishonimBooks, ...neviimAjaranimBooks, ...ketuvimBooks];

export function getBookById(id) {
  return allBooks.find(b => b.id === id);
}

// Quizzes that cover a single book → how many perakim it has. Questions in
// these quizzes carry a `chapter`, so players can pick perakim.
export const QUIZ_CHAPTERS = {
  bereshit: 50, shemot: 40, vaikra: 27, bamidbar: 36, devarim: 34,
  yehoshua: 24, shoftim: 21, shmuelAlef: 31, shmuelBet: 24, melajimAlef: 22, melajimBet: 25,
  iyov: 42, rut: 4, ester: 10, daniel: 12, ezra: 10, nehemia: 13,
};

// Quizzes that span several books → their book ids (above). Questions in
// these carry a `book` and a `chapter`, so players pick books, then perakim.
export const QUIZ_BOOKS = {
  neviimAjaronim: neviimAjaranimBooks.map((b) => b.id),
  ketuvimPoetry: ['tehilim', 'mishle', 'shir-hashirim', 'kohelet', 'eja'],
  divreHayamim: ['divre-hayamim-a', 'divre-hayamim-b'],
};

// Hebrew names of every book, shown instead of the transliterated label when
// the site is in Hebrew.
const HEBREW_NAMES = {
  bereshit: 'בראשית', shemot: 'שמות', vaikra: 'ויקרא', bamidbar: 'במדבר', devarim: 'דברים',
  yehoshua: 'יהושע', shoftim: 'שופטים', shmuela: 'שמואל א', shmuelb: 'שמואל ב',
  melajima: 'מלכים א', melajimb: 'מלכים ב',
  rut: 'רות', iyov: 'איוב', ester: 'אסתר', daniel: 'דניאל', ezra: 'עזרא', nehemia: 'נחמיה',
  yeshayahu: 'ישעיהו', yirmiyahu: 'ירמיהו', yejezkel: 'יחזקאל', hoshea: 'הושע', yoel: 'יואל',
  amosh: 'עמוס', ovadia: 'עובדיה', yona: 'יונה', mija: 'מיכה', nahum: 'נחום', habakuk: 'חבקוק',
  tzefania: 'צפניה', jagai: 'חגי', zejaria: 'זכריה', malaji: 'מלאכי',
  tehilim: 'תהילים', mishle: 'משלי', 'shir-hashirim': 'שיר השירים', kohelet: 'קהלת', eja: 'איכה',
  'divre-hayamim-a': 'דברי הימים א', 'divre-hayamim-b': 'דברי הימים ב',
};
export function bookLabel(id, language) {
  return (language === 'hebrew' && HEBREW_NAMES[id]) || getBookById(id)?.label || id;
}

// "1-20, 24-28" → [1, …, 20, 24, …, 28] (sorted, no repeats). Throws on
// anything that isn't a chapter or range between 1 and `max`.
export function parseChapters(text, max) {
  const out = new Set();
  for (const part of String(text).split(/[,;]/).map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)\s*(?:[-–]\s*(\d+))?$/);
    const a = m && Number(m[1]);
    const b = m && Number(m[2] ?? m[1]);
    if (!m || a < 1 || b > max || a > b) throw new Error(part);
    for (let c = a; c <= b; c++) out.add(c);
  }
  return [...out].sort((x, y) => x - y);
}
