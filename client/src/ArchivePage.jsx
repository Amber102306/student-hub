import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { EmptyState, Meetings } from './components';
import { fmtDate, fmtUnits } from './data';

const TABS = [
  { key: 'courses', label: 'Courses', type: 'course' },
  { key: 'classes', label: 'Classes', type: 'class' },
  { key: 'professors', label: 'Professors', type: 'professor' },
  { key: 'students', label: 'Students', type: 'student' },
];
const when = (iso) => fmtDate(String(iso).slice(0, 10));

// Deleted items are kept here. "Restore" puts them back.
export default function ArchivePage({ db, notify }) {
  const [tab, setTab] = useState('courses');
  const [busy, setBusy] = useState(null);
  const current = TABS.find((t) => t.key === tab);
  const rows = db.archive[tab];

  const columns = {
    courses: [
      ['Course Code', (c) => <strong>{c.code}</strong>],
      ['Course Description', (c) => c.description],
      ['Units', (c) => fmtUnits(c.units)],
    ],
    classes: [
      ['Course', (c) => c.courseLabel],
      ['Section', (c) => <strong>{c.section}</strong>],
      ['Professor', (c) => c.professorName],
      ['Schedule', (c) => <Meetings meetings={c.meetings} />],
    ],
    professors: [
      ['Name', (p) => p.name],
      ['Email', (p) => p.email],
    ],
    students: [
      ['Student No.', (s) => s.studentNo],
      ['Name', (s) => s.name],
      ['Program', (s) => s.program],
    ],
  }[tab];

  const restore = async (row) => {
    setBusy(row.id);
    try {
      const res = await db.restoreItem(current.type, row.id);
      notify(res.message);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="tabs no-print">
        {TABS.map((t) => (
          <button key={t.key} className={`tab ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>
            {t.label} ({db.archive[t.key].length})
          </button>
        ))}
      </div>

      <div className="table-container">
        {rows.length === 0 ? (
          <EmptyState text={`No deleted ${current.label.toLowerCase()}.`} />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {columns.map(([label]) => <th key={label}>{label}</th>)}
                  <th>Deleted On</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    {columns.map(([label, render]) => <td key={label}>{render(row)}</td>)}
                    <td>{when(row.deletedAt)}</td>
                    <td>
                      <button className="btn-primary btn-sm" disabled={busy === row.id} onClick={() => restore(row)}>
                        <RotateCcw size={14} /> Restore
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
