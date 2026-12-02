import { useState } from 'react';
import {
  LayoutDashboard, Users, BookOpen, Book, GraduationCap, ClipboardCheck, Award, Check, X, Edit2, Search, Archive, KeyRound, Copy,
} from 'lucide-react';
import ArchivePage from './ArchivePage';
import { Shell, PageHeader, Badge, StatCard, Modal, ConfirmModal, Field, EmptyState, Meetings, Group, GroupToolbar, useGroups } from './components';
import CrudPage from './CrudPage';
import {
  PROGRAMS, DAYS, ADMIN, SECTION_RE, toMin, timeRange, meetingsOverlap, classesOverlap, fmtDate, fmtUnits,
  gradeOf, finalRating, remarkOf, pct, loadPage, savePage, timeAgo,
} from './data';

// A "Forgot password?" request expires after this many days. Keep it the same as RESET_REQUEST_DAYS on the server.
const RESET_EXPIRY_DAYS = 3;

const PHONE_RE = /^\+?[0-9 -]{7,15}$/;
const NAME_RE = /^[\p{L}][\p{L} .'-]*$/u;

// Same 3 name inputs for students and professors.
const nameFields = () => [
  { name: 'firstName', label: 'First Name' },
  { name: 'middleName', label: 'Middle Name', optional: true },
  { name: 'lastName', label: 'Last Name' },
];
const checkName = (v) => {
  if (!v.firstName) return 'First name is required.';
  if (!v.lastName) return 'Last name is required.';
  for (const [label, val] of [['First name', v.firstName], ['Middle name', v.middleName], ['Last name', v.lastName]])
    if (val && !NAME_RE.test(val)) return `${label} can only have letters, spaces, dots, hyphens and apostrophes.`;
  return null;
};
// How many of these students have a posted grade in the course.
const gradedIn = (db, studentIds, courseId) =>
  studentIds.filter((id) => { const g = gradeOf(db.grades, id, courseId); return g && (g.midterm !== '' || g.finals !== ''); }).length;

const PAGES = ['dashboard', 'classes', 'professors', 'students', 'courses', 'registrations', 'grades', 'archive'];

const opts = (list, label) => list.map((x) => ({ value: x.id, label: label(x) }));

export default function AdminPortal({ db, theme, toggleTheme, onLogout, notify }) {
  const [page, setPageState] = useState(() => loadPage('admin', PAGES));
  const setPage = (p) => { setPageState(p); savePage('admin', p); }; // a refresh stays on the same page
  const [removeTarget, setRemoveTarget] = useState(null);
  const [resetTarget, setResetTarget] = useState(null); // the student whose password is being reset

  const course = (id) => db.courses.find((c) => c.id === id);
  const professor = (id) => db.professors.find((p) => p.id === id);
  const student = (id) => db.students.find((s) => s.id === id);
  const cls = (id) => db.classes.find((c) => c.id === id);
  const enrolledCount = (classId) => db.registrations.filter((r) => r.classId === classId && r.status === 'enrolled').length;
  const pending = db.registrations.filter((r) => r.status === 'pending');
  const classTitle = (c) => `${course(c.courseId)?.code} (${c.section})`;

  const sections = [
    { items: [{ key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
    {
      label: 'Academics',
      items: [
        { key: 'classes', label: 'Classes', icon: BookOpen },
        { key: 'professors', label: 'Professors', icon: Users },
        { key: 'students', label: 'Students', icon: GraduationCap, count: db.students.filter((s) => s.resetRequested).length },
        { key: 'courses', label: 'Courses', icon: Book },
      ],
    },
    {
      label: 'Enrollment',
      items: [
        { key: 'registrations', label: 'Registrations', icon: ClipboardCheck, count: pending.length },
        { key: 'grades', label: 'Grades', icon: Award },
      ],
    },
    { items: [{ key: 'archive', label: 'Archive', icon: Archive }] },
  ];
  const title = sections.flatMap((s) => s.items).find((i) => i.key === page).label;

  // ----- Registration actions -----
  const enroll = async (r) => {
    const target = cls(r.classId);
    const clash = db.registrations
      .filter((x) => x.studentId === r.studentId && x.status === 'enrolled' && x.id !== r.id)
      .map((x) => cls(x.classId))
      .find((c) => c && classesOverlap(c, target));
    if (clash) return notify(`Cannot enroll. It overlaps with ${course(clash.courseId)?.code} (${clash.section}).`, 'error');
    try {
      await db.setRegStatus(r.id, { status: 'enrolled' });
      notify('Student enrolled.');
    } catch (err) {
      notify(err.message, 'error');
    }
  };
  const reject = async (r) => {
    try {
      await db.setRegStatus(r.id, { status: 'rejected' });
      notify('Registration rejected.');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const confirmRemove = async () => {
    try {
      await db.dropReg(removeTarget.id);
      notify('Student removed from the class.');
    } catch (err) {
      notify(err.message, 'error');
    }
    setRemoveTarget(null);
  };

  // ----- Validation -----
  const validateStudent = (v) => {
    const nameErr = checkName(v);
    if (nameErr) return nameErr;
    if (v.phone && !PHONE_RE.test(v.phone)) return 'Phone must have 7 to 15 digits.';
    if (v.dob && (!/^\d{4}-\d{2}-\d{2}$/.test(v.dob) || new Date(v.dob) > new Date()))
      return 'Date of birth must be a past date (YYYY-MM-DD).';
    if (!PROGRAMS.includes(v.program)) return 'Pick a program from the list.';
    return null;
  };

  const validateProfessor = (v) => checkName(v);

  const validateCourse = (v, row, batch = []) => {
    if ([...db.courses, ...batch].some((c) => c.id !== row?.id && c.code.toLowerCase() === v.code.toLowerCase()))
      return 'That course code already exists.';
    if (!(v.units >= 1 && v.units <= 6 && (v.units * 2) % 1 === 0)) return 'Units must be from 1.0 to 6.0 (steps of 0.5).';
    return null;
  };

  const validateClass = (v, row) => {
    const section = v.section.toUpperCase();
    const slots = Number(v.slots);
    if (!Number.isInteger(slots) || slots < 1 || slots > 200) return 'Slots must be a whole number from 1 to 200.';
    if (row && slots < enrolledCount(row.id)) return `Slots cannot be lower than the ${enrolledCount(row.id)} student(s) already enrolled.`;
    if (!SECTION_RE.test(section)) return 'Section must be 3 letters and 3 numbers, like COM241 or COM242.';
    if (!v.meetings.length) return 'Add at least one time slot.';
    for (const m of v.meetings) {
      if (!m.start || !m.end || !m.room.trim()) return 'Fill in the day, times and room of every time slot.';
      if (toMin(m.end) <= toMin(m.start)) return `End time must be after the start time (${m.day}).`;
    }
    for (let i = 0; i < v.meetings.length; i += 1)
      for (let j = i + 1; j < v.meetings.length; j += 1)
        if (meetingsOverlap(v.meetings[i], v.meetings[j])) return 'Two of your time slots overlap each other.';

    for (const c of db.classes) {
      if (c.id === row?.id) continue;
      for (const a of c.meetings) {
        for (const b of v.meetings) {
          if (!meetingsOverlap(a, b)) continue;
          const where = `${classTitle(c)} on ${a.day} ${timeRange(a)}`;
          if (c.professorId === v.professorId) return `Professor conflict: ${professor(c.professorId)?.name} already teaches ${where}.`;
          if (a.room.toLowerCase() === b.room.trim().toLowerCase()) return `Room conflict: ${a.room} is used by ${where}.`;
          if (c.section === section) return `Section conflict: ${section} already has ${where}.`;
        }
      }
    }
    return null;
  };

  const normClass = (v) => ({
    ...v,
    section: v.section.toUpperCase(),
    slots: Number(v.slots),
    meetings: v.meetings.map((m) => ({ ...m, room: m.room.trim() })),
  });

  // ----- Pages -----
  const renderPage = () => {
    switch (page) {
      case 'dashboard': {
        const allMeetings = db.classes.flatMap((c) => c.meetings);
        const perDay = DAYS.map((d) => ({ d, n: allMeetings.filter((m) => m.day === d).length }));
        const max = Math.max(1, ...perDay.map((x) => x.n));
        // Enrolled students who still have no final rating.
        const toGrade = db.registrations.filter((r) => r.status === 'enrolled' && finalRating(gradeOf(db.grades, r.studentId, cls(r.classId)?.courseId)) == null).length;
        return (
          <>
            <div className="stats-grid">
              <StatCard label="Students" onClick={() => setPage('students')}>{db.students.length}</StatCard>
              <StatCard label="Classes" onClick={() => setPage('classes')}>{db.classes.length}</StatCard>
              <StatCard label="Pending Registrations" onClick={() => setPage('registrations')}>
                {pending.length}
                <Badge status={pending.length ? 'pending' : 'enrolled'}>{pending.length ? 'Review now' : 'All clear'}</Badge>
              </StatCard>
              <StatCard label="Grades To Enter" onClick={() => setPage('grades')}>
                {toGrade}
                <Badge status={toGrade ? 'pending' : 'enrolled'}>{toGrade ? 'Needs final rating' : 'All done'}</Badge>
              </StatCard>
            </div>

            <div className="dashboard-columns">
              <div className="table-container" style={{ padding: '1.5rem' }}>
                <div className="card-title-row">
                  <h3>Pending Registrations</h3>
                  <a href="#" className="link-accent" onClick={(e) => { e.preventDefault(); setPage('registrations'); }}>View all</a>
                </div>
                {pending.length === 0 ? (
                  <EmptyState text="No registrations are waiting for approval." />
                ) : (
                  <div className="table-scroll">
                    <table>
                      <thead><tr><th>Student</th><th>Class</th><th>Actions</th></tr></thead>
                      <tbody>
                        {pending.slice(0, 5).map((r) => (
                          <tr key={r.id}>
                            <td>{student(r.studentId)?.name}</td>
                            <td>{classTitle(cls(r.classId))}</td>
                            <td>
                              <RegActions r={r} enroll={enroll} reject={reject} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="table-container" style={{ padding: '1.5rem' }}>
                <h3 style={{ marginBottom: '1.5rem' }}>Class Meetings per Day</h3>
                {perDay.map(({ d, n }) => (
                  <div className="progress-group" key={d}>
                    <div className="progress-label"><span>{d}</span><span>{n}</span></div>
                    <div className="progress-bar"><div className="progress-fill fill-green" style={{ width: `${pct(n, max)}%` }} /></div>
                  </div>
                ))}
              </div>
            </div>
          </>
        );
      }

      case 'classes':
        return (
          <CrudPage
            noun="Class" notify={notify} rows={db.classes}
            nameOf={(c) => classTitle(c)}
            searchText={(c) => `${course(c.courseId)?.code} ${course(c.courseId)?.description} ${professor(c.professorId)?.name} ${c.section} ${c.meetings.map((m) => `${m.day} ${m.room}`).join(' ')}`}
            fields={[
              { name: 'courseId', label: 'Course', type: 'select', options: opts(db.courses, (c) => `${c.code} - ${c.description}`) },
              { name: 'section', label: 'Section', placeholder: 'COM241', hint: 'Examples: COM241, COM242' },
              { name: 'professorId', label: 'Professor', type: 'select', options: opts(db.professors, (p) => p.name) },
              { name: 'slots', label: 'Slots', type: 'number', min: 1, max: 200, step: 1, default: 30 },
              {
                name: 'meetings', label: 'Schedule', type: 'meetings',
                default: [{ day: 'Monday', start: '', end: '', room: '' }],
                hint: 'Add one time slot for each meeting in the week. Each slot can have its own time and room.',
              },
            ]}
            columns={[
              { label: 'Section', render: (c) => <strong>{c.section}</strong> },
              { label: 'Schedule', render: (c) => <Meetings meetings={c.meetings} /> },
              { label: 'Professor', render: (c) => professor(c.professorId)?.name },
              { label: 'Slots', render: (c) => `${enrolledCount(c.id)}/${c.slots}` },
            ]}
            groupBy={{
              keyOf: (c) => c.courseId,
              title: (id) => (course(id) ? `${course(id).code} - ${course(id).description}` : 'Unknown course'),
              subtitle: (id) => `${fmtUnits(course(id)?.units ?? 0)} units`,
              meta: (id, list) => (
                <>
                  <span className="count-pill">{list.length} section(s)</span>
                  <span className="count-pill">{list.reduce((n, c) => n + enrolledCount(c.id), 0)}/{list.reduce((n, c) => n + c.slots, 0)} slots</span>
                </>
              ),
            }}
            validate={validateClass}
            onAdd={(v) => db.addClass(normClass(v))}
            onEdit={(id, v) => db.editClass(id, normClass(v))}
            onDelete={db.removeClass}
            canDelete={(c) => {
              const n = gradedIn(db, db.registrations.filter((r) => r.classId === c.id).map((r) => r.studentId), c.courseId);
              return n ? `${n} student(s) already have grades in this class, so it cannot be deleted.` : null;
            }}
            deleteNote={(c) => (enrolledCount(c.id) ? `${enrolledCount(c.id)} enrolled student(s) will not see this class until it is restored.` : '')}
          />
        );

      case 'professors':
        return (
          <CrudPage
            noun="Professor" notify={notify} rows={db.professors}
            searchText={(p) => `${p.name} ${p.email}`}
            fields={nameFields()}
            columns={[
              { label: 'Name', render: (p) => p.name },
              { label: 'Email', render: (p) => p.email },
              { label: 'Classes', render: (p) => db.classes.filter((c) => c.professorId === p.id).length },
            ]}
            validate={validateProfessor}
            onAdd={db.addProfessor}
            onEdit={db.editProfessor}
            onDelete={db.removeProfessor}
            canDelete={(p) => {
              const n = db.classes.filter((c) => c.professorId === p.id).length;
              return n ? `${p.name} still teaches ${n} class(es). Reassign or delete those classes first.` : null;
            }}
            bulk={{
              fields: ['firstName', 'middleName', 'lastName'],
              hint: 'First Name, Middle Name, Last Name',
              onImport: db.addProfessors,
            }}
          />
        );

      case 'students':
        return (
          <CrudPage
            noun="Student" notify={notify} rows={db.students}
            searchText={(s) => `${s.name} ${s.studentNo} ${s.email} ${s.phone} ${s.program}`}
            fields={[
              ...nameFields(),
              { name: 'phone', label: 'Phone', optional: true, placeholder: '+639171234567' },
              { name: 'dob', label: 'Date of Birth', type: 'date', optional: true },
              { name: 'program', label: 'Program', type: 'select', default: PROGRAMS[0], options: PROGRAMS.map((p) => ({ value: p, label: p })) },
            ]}
            columns={[
              { label: 'Student No.', render: (s) => s.studentNo },
              {
                label: 'Name',
                render: (s) => (
                  <>
                    {s.name}
                    {s.resetRequested && <span className="stat-badge badge-yellow reset-tag"><KeyRound size={12} /> Reset requested</span>}
                  </>
                ),
              },
              { label: 'Email', render: (s) => s.email },
              { label: 'Phone', render: (s) => s.phone || '—' },
              { label: 'Date of Birth', render: (s) => fmtDate(s.dob) },
            ]}
            groupBy={{
              keyOf: (s) => s.program, title: (p) => p,
              meta: (key, list) => {
                const n = list.filter((s) => s.resetRequested).length;
                return (
                  <>
                    {n > 0 && <span className="stat-badge badge-yellow">{n} password reset{n > 1 ? 's' : ''}</span>}
                    <span className="count-pill">{list.length}</span>
                  </>
                );
              },
            }}
            // The reset button only exists while the student has used "Forgot password?"
            extraActions={(s) => s.resetRequested && (
              <button className="action-reset" title="Reset password" aria-label={`Reset password of ${s.name}`} onClick={() => setResetTarget(s)}><KeyRound size={16} /></button>
            )}
            validate={validateStudent}
            onAdd={db.addStudent}
            onEdit={db.editStudent}
            onDelete={db.removeStudent}
            deleteNote={(s) => {
              const n = db.registrations.filter((r) => r.studentId === s.id).length;
              return n ? 'They cannot log in until restored. Their registrations and grades are kept.' : '';
            }}
            bulk={{
              fields: ['firstName', 'middleName', 'lastName', 'phone', 'dob'],
              hint: 'First Name, Middle Name, Last Name, Phone, Date of Birth (YYYY-MM-DD)',
              note: 'The default password is Welcome123. Students must change it at first login.',
              defaults: { program: PROGRAMS[0] },
              onImport: db.addStudents,
            }}
          />
        );

      case 'courses':
        return (
          <CrudPage
            noun="Course" notify={notify} rows={db.courses}
            nameOf={(c) => `${c.code} - ${c.description}`}
            searchText={(c) => `${c.code} ${c.description}`}
            fields={[
              { name: 'code', label: 'Course Code', placeholder: 'CCDIGFOL' },
              { name: 'description', label: 'Course Description', placeholder: 'INTRODUCTION TO DIGITAL FORENSICS' },
              { name: 'units', label: 'Units', type: 'number', min: 1, max: 6, step: 0.5, default: 3 },
            ]}
            columns={[
              { label: 'Course Code', render: (c) => <strong>{c.code}</strong> },
              { label: 'Course Description', render: (c) => c.description },
              { label: 'Units', render: (c) => fmtUnits(c.units) },
              { label: 'Classes', render: (c) => db.classes.filter((x) => x.courseId === c.id).length },
            ]}
            validate={validateCourse}
            onAdd={(v) => db.addCourse({ ...v, code: v.code.toUpperCase(), description: v.description.toUpperCase() })}
            onEdit={(id, v) => db.editCourse(id, { ...v, code: v.code.toUpperCase(), description: v.description.toUpperCase() })}
            onDelete={db.removeCourse}
            canDelete={(c) => {
              const n = gradedIn(db, db.students.map((s) => s.id), c.id);
              return n ? `${n} student(s) already have grades in this course, so it cannot be deleted.` : null;
            }}
            deleteNote={(c) => {
              const n = db.classes.filter((x) => x.courseId === c.id).length;
              return n ? `Its ${n} class(es) are archived too. Registrations and grades are kept.` : '';
            }}
            bulk={{
              fields: ['code', 'description', 'units'],
              hint: 'Course Code, Course Description, Units',
              onImport: (list) => db.addCourses(list.map((c) => ({ ...c, code: c.code.toUpperCase(), description: c.description.toUpperCase() }))),
            }}
          />
        );

      case 'registrations':
        return <RegistrationsPage db={db} student={student} cls={cls} course={course} professor={professor} enroll={enroll} reject={reject} remove={setRemoveTarget} />;

      case 'grades':
        return <GradesPage db={db} notify={notify} />;

      case 'archive':
        return <ArchivePage db={db} notify={notify} />;

      default:
        return <div>Page not found</div>;
    }
  };

  return (
    <Shell
      notifications={db.notifications} onReadNotifications={db.markNotificationsRead}
      brand="SemLoad Admin" headerTitle="SEMLOAD ADMIN" userLabel={ADMIN.name} sections={sections} active={page} onNav={setPage}
      theme={theme} toggleTheme={toggleTheme} onLogout={onLogout}
    >
      <PageHeader title={title} />
      {renderPage()}
      {resetTarget && (
        <ResetPasswordModal
          student={resetTarget}
          reset={db.resetStudentPassword}
          dismiss={db.dismissResetRequest}
          notify={notify}
          onClose={() => setResetTarget(null)}
        />
      )}

      {removeTarget && (
        <ConfirmModal
          title="Remove Student" confirmLabel="Remove"
          message={<p>Remove <strong>{student(removeTarget.studentId)?.name}</strong> from <strong>{classTitle(cls(removeTarget.classId))}</strong>? The student will be notified and can register again.</p>}
          onConfirm={confirmRemove} onClose={() => setRemoveTarget(null)}
        />
      )}
    </Shell>
  );
}

// ---------------- Registrations (grouped by course) ----------------
function RegistrationsPage({ db, student, cls, course, professor, enroll, reject, remove }) {
  const [tab, setTab] = useState('pending');
  const count = (st) => db.registrations.filter((r) => st === 'all' || r.status === st).length;
  const rows = db.registrations.filter((r) => tab === 'all' || r.status === tab);

  return (
    <>
      <div className="tabs no-print">
        {['pending', 'enrolled', 'rejected', 'all'].map((t) => (
          <button key={t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)} ({count(t)})
          </button>
        ))}
      </div>
      {/* key={tab}: groups start fresh when the tab changes. Pending groups start open. */}
      <RegistrationGroups
        key={tab} tab={tab} rows={rows} defaultOpen={tab === 'pending'}
        db={db} student={student} cls={cls} course={course} professor={professor} enroll={enroll} reject={reject} remove={remove}
      />
    </>
  );
}

function RegistrationGroups({ tab, rows, defaultOpen, db, student, cls, course, professor, enroll, reject, remove }) {
  const ui = useGroups(defaultOpen);

  // Course -> section -> the registrations in it
  const byCourse = {};
  rows.forEach((r) => {
    const c = cls(r.classId);
    if (!c) return;
    const sections = (byCourse[c.courseId] ||= {});
    (sections[c.id] ||= { c, items: [] }).items.push(r);
  });
  const groups = Object.entries(byCourse)
    .map(([id, sections]) => ({
      id, course: course(id),
      sections: Object.values(sections).sort((a, b) => a.c.section.localeCompare(b.c.section)),
    }))
    .sort((a, b) => (a.course?.code || '').localeCompare(b.course?.code || ''));
  const keys = groups.flatMap((g) => [`c:${g.id}`, ...g.sections.map((x) => `k:${x.c.id}`)]);
  const pendingIn = (items) => items.filter((r) => r.status === 'pending').length;

  if (!groups.length)
    return <div className="table-container"><EmptyState text={`No ${tab === 'all' ? '' : `${tab} `}registrations.`} /></div>;

  return (
    <>
      <GroupToolbar
        label={`${rows.length} registration(s) in ${groups.length} course(s)`}
        onExpand={() => ui.setAll(keys, true)}
        onCollapse={() => ui.setAll(keys, false)}
      />
      {groups.map((g) => {
        const all = g.sections.flatMap((x) => x.items);
        return (
          <Group
            key={g.id}
            title={`${g.course?.code} - ${g.course?.description}`}
            subtitle={`${fmtUnits(g.course?.units ?? 0)} units`}
            meta={
              <>
                {tab !== 'pending' && pendingIn(all) > 0 && <Badge status="pending">{pendingIn(all)} pending</Badge>}
                <span className="count-pill">{g.sections.length} section(s)</span>
                <span className="count-pill">{all.length} total</span>
              </>
            }
            open={ui.isOpen(`c:${g.id}`)}
            onToggle={() => ui.toggle(`c:${g.id}`)}
          >
            {g.sections.map(({ c, items }) => {
              const taken = db.registrations.filter((r) => r.classId === c.id && r.status === 'enrolled').length;
              return (
                <Group
                  key={c.id}
                  title={c.section}
                  subtitle={professor(c.professorId)?.name}
                  meta={
                    <>
                      {tab !== 'pending' && pendingIn(items) > 0 && <Badge status="pending">{pendingIn(items)} pending</Badge>}
                      <span className="count-pill">{taken}/{c.slots} slots</span>
                      <span className="count-pill">{items.length} student(s)</span>
                    </>
                  }
                  open={ui.isOpen(`k:${c.id}`)}
                  onToggle={() => ui.toggle(`k:${c.id}`)}
                >
                  <div className="table-scroll table-white">
                    <table>
                      <thead><tr><th>Student</th><th>Status</th><th>Actions</th></tr></thead>
                      <tbody>
                        {items.map((r) => (
                          <tr key={r.id}>
                            <td>{student(r.studentId)?.name}<br /><small className="muted">{student(r.studentId)?.studentNo}</small></td>
                            <td><Badge status={r.status} /></td>
                            <td><RegActions r={r} enroll={enroll} reject={reject} remove={remove} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Group>
              );
            })}
          </Group>
        );
      })}
    </>
  );
}

// ---------------- Grades (course -> class -> students) ----------------
function GradesPage({ db, notify }) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ midterm: '', finals: '' });
  const [error, setError] = useState('');
  const ui = useGroups(false);

  const q = query.trim().toLowerCase();
  const has = (text) => text.toLowerCase().includes(q);

  // Course -> its classes -> the students enrolled in each class.
  const courses = db.courses
    .map((course) => {
      const classes = db.classes
        .filter((c) => c.courseId === course.id)
        .map((c) => {
          const professor = db.professors.find((p) => p.id === c.professorId);
          const all = db.registrations
            .filter((r) => r.classId === c.id && r.status === 'enrolled')
            .map((r) => ({
              key: r.id, course,
              student: db.students.find((s) => s.id === r.studentId),
              grade: gradeOf(db.grades, r.studentId, course.id),
            }))
            .filter((x) => x.student)
            .sort((a, b) => a.student.name.localeCompare(b.student.name));
          const wholeClass = !q || has(`${course.code} ${course.description} ${c.section}`);
          const students = wholeClass ? all : all.filter((x) => has(`${x.student.name} ${x.student.studentNo}`));
          return { cls: c, professor, students };
        })
        .filter((x) => x.students.length)
        .sort((a, b) => a.cls.section.localeCompare(b.cls.section));
      return { course, classes };
    })
    .filter((x) => x.classes.length)
    .sort((a, b) => a.course.code.localeCompare(b.course.code));

  const gradedIn = (students) => students.filter((x) => finalRating(x.grade) != null).length;
  const keys = courses.flatMap((x) => [`c:${x.course.id}`, ...x.classes.map((k) => `k:${k.cls.id}`)]);

  const fields = [
    { name: 'midterm', label: 'Midterm Grade', type: 'number', min: 1, max: 5, step: 0.25, optional: true, hideOptional: true, hint: '1.00 is the best. 5.00 is the lowest.' },
    {
      name: 'finals', label: 'Finals Grade', type: 'number', min: 1, max: 5, step: 0.25, optional: true, hideOptional: true,
      disabled: form.midterm === '', hint: form.midterm === '' ? 'Enter the midterm grade first.' : undefined,
    },
  ];

  const openEdit = (x) => {
    setError('');
    setForm({ midterm: x.grade?.midterm ?? '', finals: x.grade?.finals ?? '' });
    setEditing(x);
  };

  const save = async (e) => {
    e.preventDefault();
    const vals = ['midterm', 'finals'].map((k) => (form[k] === '' ? '' : Number(form[k])));
    if (vals.some((v) => v !== '' && (Number.isNaN(v) || v < 1 || v > 5))) return setError('Grades must be from 1.00 to 5.00.');
    if (vals[0] === '' && vals[1] !== '') return setError('Enter the midterm grade before the finals grade.');
    try {
      await db.saveGrade(editing.student.id, editing.course.id, vals[0], vals[1]);
      notify('Grades saved.');
      setEditing(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const show = (v) => (v === '' || v == null ? '—' : Number(v).toFixed(2));

  return (
    <>
      <div className="toolbar no-print">
        <div className="search-bar">
          <input type="text" placeholder="Search course, section or student..." aria-label="Search grades" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="btn-icon"><Search size={18} /></div>
        </div>
      </div>

      {courses.length === 0 ? (
        <div className="table-container"><EmptyState text={q ? 'No results.' : 'No enrolled students yet. Enroll a student to enter grades.'} /></div>
      ) : (
        <>
          <GroupToolbar
            label={`${courses.length} course(s)`}
            onExpand={() => ui.setAll(keys, true)}
            onCollapse={() => ui.setAll(keys, false)}
          />
          {courses.map(({ course, classes }) => {
            const everyone = classes.flatMap((k) => k.students);
            return (
              <Group
                key={course.id}
                title={`${course.code} - ${course.description}`}
                subtitle={`${fmtUnits(course.units)} units`}
                meta={
                  <>
                    <span className="count-pill">{classes.length} class(es)</span>
                    <span className="count-pill">{gradedIn(everyone)}/{everyone.length} graded</span>
                  </>
                }
                open={q ? true : ui.isOpen(`c:${course.id}`)}
                onToggle={() => ui.toggle(`c:${course.id}`)}
              >
                {classes.map(({ cls: c, professor, students }) => (
                  <Group
                    key={c.id}
                    title={c.section}
                    subtitle={professor?.name}
                    meta={<span className="count-pill">{gradedIn(students)}/{students.length} graded</span>}
                    open={q ? true : ui.isOpen(`k:${c.id}`)}
                    onToggle={() => ui.toggle(`k:${c.id}`)}
                  >
                    <div className="table-scroll table-white">
                      <table>
                        <thead><tr><th>Student</th><th>Midterm</th><th>Finals</th><th>Final Rating</th><th>Remarks</th><th>Actions</th></tr></thead>
                        <tbody>
                          {students.map((x) => {
                            const rating = finalRating(x.grade);
                            const remark = remarkOf(rating);
                            return (
                              <tr key={x.key}>
                                <td>{x.student.name}<br /><small className="muted">{x.student.studentNo}</small></td>
                                <td>{show(x.grade?.midterm)}</td>
                                <td>{show(x.grade?.finals)}</td>
                                <td><strong>{rating == null ? '—' : rating.toFixed(2)}</strong></td>
                                <td>{remark ? <Badge status={remark} /> : <span className="muted">{x.grade?.midterm !== '' && x.grade ? 'Awaiting finals' : '—'}</span>}</td>
                                <td><div className="actions-cell"><button className="action-edit" title="Edit grades" aria-label="Edit grades" onClick={() => openEdit(x)}><Edit2 size={16} /></button></div></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </Group>
                ))}
              </Group>
            );
          })}
        </>
      )}

      {editing && (
        <Modal title={`Grades: ${editing.student.name}`} onClose={() => setEditing(null)}>
          <form onSubmit={save}>
            <p style={{ marginBottom: '1rem' }}>{editing.course.code} - {editing.course.description}</p>
            {error && <div className="form-error" role="alert">{error}</div>}
            {fields.map((f) => <Field key={f.name} field={f} value={form[f.name]} onChange={(e) => setForm({ ...form, [e.target.name]: e.target.value })} />)}
            <div className="modal-actions">
              <button type="button" className="btn-cancel" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn-primary">Save Grades</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

function RegActions({ r, enroll, reject, remove }) {
  const [busy, setBusy] = useState(false);
  const run = async (fn) => {
    setBusy(true);
    try { await fn(r); } finally { setBusy(false); }
  };
  // Enrolled: the student can only be removed. Pending: approve or reject. Rejected: approve again.
  if (r.status === 'enrolled')
    return (
      <div className="actions-cell">
        <button className="btn-danger btn-sm" onClick={() => remove(r)}><X size={14} /> Remove</button>
      </div>
    );
  return (
    <div className="actions-cell">
      <button className="btn-primary btn-sm" disabled={busy} onClick={() => run(enroll)}><Check size={14} /> Approve</button>
      {r.status === 'pending' && (
        <button className="btn-danger btn-sm" disabled={busy} onClick={() => run(reject)}><X size={14} /> Reject</button>
      )}
    </div>
  );
}

// ---------------- Reset a student's password ----------------
// Step 1: the admin confirms. Step 2: the temporary password is shown ONCE. The pop-up is locked
// in step 2 so it cannot be closed by accident (the password cannot be shown again).
function ResetPasswordModal({ student, reset, dismiss, notify, onClose }) {
  const [tempPassword, setTempPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await reset(student.id);
      setTempPassword(res.tempPassword);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const dismissRequest = async () => {
    setBusy(true);
    setError('');
    try {
      await dismiss(student.id);
      notify('Reset request dismissed.');
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(tempPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* the password is on screen, so it can still be typed */ }
  };

  if (tempPassword) {
    return (
      <Modal title="Temporary Password" onClose={onClose} locked>
        <p>Give this password to <strong>{student.name}</strong>. They must choose a new one when they log in.</p>
        <div className="temp-password">
          <code aria-label="Temporary password">{tempPassword}</code>
          <button type="button" className="btn-secondary btn-sm" onClick={copy}>
            {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
          </button>
        </div>
        <p className="form-hint">This is shown only once. It is not saved anywhere readable, so write it down or copy it before you close this window.</p>
        <div className="modal-actions"><button type="button" className="btn-primary" onClick={onClose}>Done</button></div>
      </Modal>
    );
  }

  return (
    <Modal title="Reset Password" onClose={onClose}>
      {error && <div className="form-error" role="alert">{error}</div>}
      <p>Reset the password of <strong>{student.name}</strong> ({student.studentNo})?</p>
      {student.resetRequestedAt && (
        <p className="form-hint">Requested {timeAgo(student.resetRequestedAt)}. Requests expire after {RESET_EXPIRY_DAYS} days.</p>
      )}
      <ul className="reset-points">
        <li>Only continue after you are sure this is really the student, for example by checking their school ID.</li>
        <li>A random temporary password is made. Their old password stops working right away.</li>
        <li>Any device where they are still logged in is signed out.</li>
      </ul>
      <div className="reset-dismiss">
        <span>Not the real student?</span>
        <button type="button" className="link-btn" onClick={dismissRequest} disabled={busy}>Dismiss this request</button>
      </div>
      <div className="modal-actions">
        <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary" onClick={confirm} disabled={busy}>{busy ? 'Resetting...' : 'Reset Password'}</button>
      </div>
    </Modal>
  );
}
