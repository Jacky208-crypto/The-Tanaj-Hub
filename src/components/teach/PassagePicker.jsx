import { useLanguage } from '../../context/LanguageContext';
import { allBooks, bookLabel, getBookById } from '../../data/books';
import { teachStrings } from './teachStrings';
import styles from '../../pages/Classes.module.css';

// Sefer, perek and (optionally) from/to pasuk. `single` asks for one pasuk.
export default function PassagePicker({ value, onChange, single = false, range = true }) {
  const { language } = useLanguage();
  const s = teachStrings(language);
  const set = (fields) => onChange({ ...value, ...fields });
  const number = (label, key, extra) => (
    <label className={styles.label} style={{ flex: '1 1 80px' }}>
      {label}
      <input
        className={styles.input}
        type="number"
        min="1"
        value={value[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        {...extra}
      />
    </label>
  );
  return (
    <div className={styles.row}>
      <label className={styles.label}>
        {s.sefer}
        <select className={styles.input} value={value.book} onChange={(e) => set({ book: e.target.value, chapter: '1', from: '', to: '' })}>
          {allBooks.map((b) => <option key={b.id} value={b.id}>{bookLabel(b.id, language)}</option>)}
        </select>
      </label>
      {number(s.perek, 'chapter', { max: getBookById(value.book).chapters, required: true })}
      {single && number(s.pickPasuk, 'from', { placeholder: '1' })}
      {!single && range && number(s.fromPasuk, 'from', { placeholder: '1' })}
      {!single && range && number(s.toPasuk, 'to', { placeholder: s.toEnd })}
    </div>
  );
}
