import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import { formatDue } from '../../lib/dates';
import { assignmentSummary, isQuizKind } from '../../lib/assignments';
import EditAssignment from './EditAssignment';
import { teachStrings } from './teachStrings';
import styles from '../../pages/Classes.module.css';

// One assignment in the class's Assignments tab: how many finished it, and
// what the teacher can do with it.
//   done / total   students who finished it, and all of them
export default function AssignmentRow({ a, cls, title, done, total, tests, onChange, onDelete }) {
  const navigate = useNavigate();
  const { language, t } = useLanguage();
  const [editing, setEditing] = useState(false);
  const share = total ? done / total : 0;
  const overdue = a.due_at && new Date(a.due_at) < new Date();
  return (
    <li className={styles.item} style={{ flexWrap: 'wrap' }}>
      <div className={styles.itemMain}>
        <div className={styles.clamp}>{title}</div>
        <div className={styles.meta}>
          {a.due_at && <>{t(overdue ? 'classes.wasDue' : 'classes.due', { date: formatDue(a.due_at, language) })} · </>}
          {assignmentSummary(a, t, language, tests)}
        </div>
        <div className={styles.meta} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
          <span className={styles.progressBar} style={{ width: 120 }} aria-hidden="true">
            <span className={styles.progressFill} style={{ width: `${Math.round(share * 100)}%` }} />
          </span>
          {t('classes.doneOf', { done, n: total })}
        </div>
      </div>
      <div className={styles.rowActions}>
        {done > 0 && (
          <button className={styles.textBtn} onClick={() => navigate(`/teach/${cls.id}?tab=results&a=${a.id}`)}>{t('classes.tab_results')}</button>
        )}
        {(a.kind === 'test' || a.set_id) && (
          <button
            className={styles.textBtn}
            onClick={() => navigate(a.set_id
              ? `/tests/custom/${a.set_id}/print?langs=${a.teacher_sets?.language || cls.language || language}`
              : `/tests/${a.test_slug}/print?langs=${cls.language || language}`)}
          >
            {t('tests.print')}
          </button>
        )}
        {isQuizKind(a) && a.kind !== 'test' && !a.set_id && (
          <button className={styles.textBtn} onClick={() => navigate(`/teach/${cls.id}/worksheet/${a.id}`)}>
            {t('classes.worksheet')}
          </button>
        )}
        <button className={styles.textBtn} aria-expanded={editing} onClick={() => setEditing(!editing)}>
          {teachStrings(language).editAssignment}
        </button>
        <button
          className={`${styles.textBtn} ${styles.danger}`}
          onClick={() => window.confirm(t('classes.deleteAssignmentConfirm')) && onDelete()}
        >
          {t('classes.delete')}
        </button>
      </div>
      {editing && <EditAssignment a={a} onCancel={() => setEditing(false)} onDone={() => { setEditing(false); onChange(); }} />}
    </li>
  );
}
