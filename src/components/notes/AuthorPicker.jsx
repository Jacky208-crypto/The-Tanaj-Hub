import styles from './Sharing.module.css';

// "Show me as": Anonymous, a pen name or the account's name. For anything
// the whole site can read.
export default function AuthorPicker({ s, myName, mode, onMode, penName, onPenName }) {
  return (
    <>
      <label className={styles.showAs}>
        {s.showAs}
        <select className={styles.select} value={mode} onChange={(e) => onMode(e.target.value)}>
          <option value="anonymous">{s.anonymous}</option>
          <option value="pen">{s.penName}</option>
          {myName && <option value="account">{s.accountName(myName)}</option>}
        </select>
      </label>
      {mode === 'pen' && (
        <input
          className={styles.input} value={penName} maxLength={40} required dir="auto"
          onChange={(e) => onPenName(e.target.value)} placeholder={s.penName} aria-label={s.penName}
        />
      )}
    </>
  );
}
