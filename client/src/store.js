import { useState, useEffect, useCallback } from 'react';
import { api } from './api';

const NO_ARCHIVE = { courses: [], classes: [], professors: [], students: [] };
const EMPTY = { students: [], professors: [], courses: [], classes: [], registrations: [], grades: [], archive: NO_ARCHIVE, notifications: [] };
const idOf = (x) => (x && typeof x === 'object' ? x._id : x);

// The server uses _id and populated objects. These turn them into the
// simple shapes the pages already use (id, courseId, '' for empty grades).
const toStudent = (s, email) => ({
  id: s._id, studentNo: s.studentNo, name: s.name, firstName: s.firstName || '', middleName: s.middleName || '',
  lastName: s.lastName || '', email: s.email ?? email ?? '',
  phone: s.phone || '', dob: s.dob ? s.dob.slice(0, 10) : '', program: s.program,
  resetRequested: !!s.resetRequestedAt, // the student tapped "Forgot password?" (the server hides expired requests)
  resetRequestedAt: s.resetRequestedAt || null,
});
const toProfessor = (p) => ({
  id: p._id, name: p.name, firstName: p.firstName || '', middleName: p.middleName || '', lastName: p.lastName || '', email: p.email,
});
const toCourse = (c) => ({ id: c._id, code: c.code, description: c.description, units: c.units });
const toClass = (c) => ({
  id: c._id, courseId: idOf(c.courseId), professorId: idOf(c.professorId), section: c.section,
  slots: c.slots ?? 30, enrolled: c.enrolled ?? 0,
  meetings: c.meetings.map((m) => ({ day: m.day, start: m.start, end: m.end, room: m.room })),
});
const toReg = (r) => ({
  id: r._id, studentId: idOf(r.studentId), classId: idOf(r.classId), status: r.status, createdAt: r.createdAt, updatedAt: r.updatedAt,
});
const toNotification = (n) => ({ id: n._id, text: n.text, page: n.page, read: n.read, createdAt: n.createdAt });
const toGrade = (g) => ({
  id: g._id, studentId: idOf(g.studentId), courseId: idOf(g.courseId), midterm: g.midterm ?? '', finals: g.finals ?? '', updatedAt: g.updatedAt,
});

// Things in the Archive (deleted, can be restored).
const toArchive = (a) => ({
  courses: a.courses.map((c) => ({ ...toCourse(c), deletedAt: c.deletedAt })),
  classes: a.classes.map((c) => ({
    ...toClass(c), deletedAt: c.deletedAt,
    courseLabel: c.courseId ? `${c.courseId.code} - ${c.courseId.description}` : '—', professorName: c.professorId?.name || '—',
  })),
  professors: a.professors.map((p) => ({ ...toProfessor(p), deletedAt: p.deletedAt })),
  students: a.students.map((s) => ({ ...toStudent(s), deletedAt: s.deletedAt })),
});

export const buildSession = ({ user, student }) =>
  user.role === 'admin'
    ? { role: 'admin', user }
    : { role: 'student', user, student: toStudent(student, user.email), id: student._id };

// Same actions as before, but now they call the API and then reload the data.
export function useDB(session) {
  const [data, setData] = useState(EMPTY);
  const [loadedFor, setLoadedFor] = useState(null);
  const [loadError, setLoadError] = useState('');

  const reload = useCallback(async () => {
    // Nothing can be loaded until the default password is changed (the server blocks it).
    if (!session || session.user.mustChangePassword) return;
    if (session.role === 'admin') {
      const [students, professors, courses, classes, registrations, grades, archive, notifications] = await Promise.all([
        api.get('/students'), api.get('/professors'), api.get('/courses'),
        api.get('/classes'), api.get('/registrations'), api.get('/grades'), api.get('/archive'),
        api.get('/notifications'),
      ]);
      setData({
        students: students.map((s) => toStudent(s)),
        professors: professors.map(toProfessor),
        courses: courses.map(toCourse),
        classes: classes.map(toClass),
        registrations: registrations.map(toReg),
        grades: grades.map(toGrade),
        archive: toArchive(archive),
        notifications: notifications.map(toNotification),
      });
    } else {
      const [me, professors, courses, classes, registrations, grades, notifications] = await Promise.all([
        api.get('/auth/me'), api.get('/professors'), api.get('/courses'),
        api.get('/classes'), api.get('/registrations/mine'), api.get('/grades/mine'), api.get('/notifications'),
      ]);
      setData({
        archive: NO_ARCHIVE,
        notifications: notifications.map(toNotification),
        students: [toStudent(me.student, me.user.email)],
        professors: professors.map(toProfessor),
        courses: courses.map(toCourse),
        classes: classes.map(toClass),
        registrations: registrations.map(toReg),
        grades: grades.map(toGrade),
      });
    }
    setLoadedFor(session.user.id);
  }, [session]);

  useEffect(() => {
    if (!session) { setData(EMPTY); setLoadedFor(null); setLoadError(''); return; }
    setLoadError('');
    reload().catch((e) => setLoadError(e.message));
  }, [session, reload]);

  // Every 30 seconds, check for new notifications. If there is a new one, refresh the lists too.
  useEffect(() => {
    if (!session || session.user.mustChangePassword) return undefined;
    const timer = setInterval(async () => {
      try {
        const list = (await api.get('/notifications')).map(toNotification);
        setData((d) => {
          if (list[0]?.id !== d.notifications[0]?.id) reload().catch(() => {});
          return d;
        });
      } catch { /* ignore, the next check will try again */ }
    }, 30000);
    return () => clearInterval(timer);
  }, [session, reload]);

  // Run an API call, then refresh the lists. Errors go back to the page.
  const run = (fn) => async (...args) => {
    const result = await fn(...args);
    await reload();
    return result;
  };

  return {
    ...data,
    loading: !!session && !session.user.mustChangePassword && loadedFor !== session.user.id && !loadError,
    loadError,
    reload,

    // Professors
    addProfessor: run((v) => api.post('/professors', v)),
    editProfessor: run((id, v) => api.put(`/professors/${id}`, v)),
    removeProfessor: run((id) => api.del(`/professors/${id}`)),
    addProfessors: run((list) => api.post('/professors/bulk', { professors: list })),

    // Courses
    addCourse: run((v) => api.post('/courses', v)),
    editCourse: run((id, v) => api.put(`/courses/${id}`, v)),
    removeCourse: run((id) => api.del(`/courses/${id}`)),
    addCourses: run((list) => api.post('/courses/bulk', { courses: list })),

    // Classes
    addClass: run((v) => api.post('/classes', v)),
    editClass: run((id, v) => api.put(`/classes/${id}`, v)),
    removeClass: run((id) => api.del(`/classes/${id}`)),

    // Students (admin)
    addStudent: run((v) => api.post('/students', v)),
    addStudents: run((list) => api.post('/students/bulk', { students: list })),
    editStudent: run((id, v) => api.put(`/students/${id}`, v)),
    removeStudent: run((id) => api.del(`/students/${id}`)),
    // Only works while the student has asked for a reset. Returns { tempPassword } (shown once).
    resetStudentPassword: run((id) => api.put(`/students/${id}/reset-password`, {})),
    dismissResetRequest: run((id) => api.del(`/students/${id}/reset-request`)),

    // Student (own account)
    updateMyProfile: run((v) => api.put('/students/me', v)),
    changePassword: (current, next) => api.put('/auth/password', { current, next }),

    // Registrations
    register: run((classId) => api.post('/registrations', { classId })),
    setRegStatus: run((id, patch) => api.put(`/registrations/${id}/status`, { status: patch.status })),
    dropReg: run((id) => api.del(`/registrations/${id}`)),

    // Archive (admin)
    restoreItem: run((type, id) => api.put(`/archive/${type}/${id}/restore`, {})),

    // Notifications (the bell)
    markNotificationsRead: async () => {
      await api.put('/notifications/read', {});
      setData((d) => ({ ...d, notifications: d.notifications.map((n) => ({ ...n, read: true })) }));
    },

    // Grades
    saveGrade: run((studentId, courseId, midterm, finals) =>
      api.put('/grades', { studentId, courseId, midterm, finals })),
  };
}
