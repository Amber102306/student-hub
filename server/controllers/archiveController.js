import Course from '../models/Course.js';
import Class from '../models/Class.js';
import Professor from '../models/Professor.js';
import Student from '../models/Student.js';
import asyncHandler from '../utils/asyncHandler.js';
import HttpError from '../utils/httpError.js';
import { alive } from '../utils/archive.js';
import Registration from '../models/Registration.js';
import { findConflict } from './classController.js';
import { classesOverlap } from '../utils/schedule.js';
import { MAX_UNITS } from '../utils/constants.js';
import { notifyUser } from '../utils/notify.js';

const withClass = (q) => q.populate({ path: 'classId', populate: { path: 'courseId', select: 'code units' } }).populate('studentId', 'userId deletedAt');

// While a class (or a student) was in the Archive, the student may have registered for other classes.
// When the old registrations come back, the ones that now clash (same course, overlapping time, or
// over the unit limit) are cancelled (set to rejected, not deleted) and the student is told.
// The registrations the student already holds always win.
const settle = async (returning, others) => {
  let cancelled = 0;
  for (const reg of returning) {
    const c = reg.classId;
    const units = others.reduce((n, o) => n + o.classId.courseId.units, 0) + c.courseId.units;
    const clash =
      others.some((o) => String(o.classId.courseId._id) === String(c.courseId._id)) ||
      others.some((o) => classesOverlap(o.classId, c)) ||
      units > MAX_UNITS;
    if (!clash) { others.push(reg); continue; }
    reg.status = 'rejected';
    await reg.save();
    cancelled += 1;
    if (reg.studentId?.userId)
      await notifyUser(reg.studentId.userId, `Your registration for ${c.courseId.code} (${c.section}) was cancelled because it clashes with your current classes.`, 'courses');
  }
  return cancelled;
};

const liveRegs = async (filter) =>
  (await withClass(Registration.find({ ...filter, status: { $ne: 'rejected' } }).sort('createdAt')))
    .filter((r) => r.classId && !r.classId.deletedAt && r.studentId && !r.studentId.deletedAt);

// Classes that just came back.
const settleClasses = async (classIds) => {
  const returning = await liveRegs({ classId: { $in: classIds } });
  let cancelled = 0;
  for (const studentId of new Set(returning.map((r) => String(r.studentId._id)))) {
    const mine = returning.filter((r) => String(r.studentId._id) === studentId);
    const others = (await liveRegs({ studentId })).filter((r) => !classIds.some((id) => String(id) === String(r.classId._id)));
    cancelled += await settle(mine, others);
  }
  return cancelled;
};
const cancelledNote = (n) => (n ? ` ${n} registration(s) were cancelled because the student registered for something that clashes.` : '');

const gone = { deletedAt: { $ne: null } };
const newest = '-deletedAt';

// GET /api/archive  (admin) everything that was deleted
export const getArchive = asyncHandler(async (req, res) => {
  const [courses, classes, professors, students] = await Promise.all([
    Course.find(gone).sort(newest).lean(),
    Class.find(gone).populate('courseId', 'code description').populate('professorId', 'name').sort(newest).lean(),
    Professor.find(gone).sort(newest).lean(),
    Student.find(gone).sort(newest).lean(),
  ]);
  res.json({ courses, classes, professors, students });
});

// A class can only come back if nothing else uses its professor, room or section now.
const classProblem = async (cls) => {
  if (!(await Course.exists({ _id: cls.courseId, ...alive }))) return 'Restore its course first.';
  if (!(await Professor.exists({ _id: cls.professorId, ...alive }))) return 'Restore its professor first.';
  return findConflict({ professorId: cls.professorId, section: cls.section, meetings: cls.meetings }, cls._id);
};

const restorers = {
  async course(id) {
    const course = await Course.findOne({ _id: id, ...gone });
    if (!course) throw new HttpError(404, 'Course not found in the Archive.');
    const stamp = course.deletedAt;
    course.deletedAt = null;
    await course.save();
    // Bring back the classes that were archived together with this course.
    const classes = await Class.find({ courseId: course._id, deletedAt: stamp });
    let back = 0;
    const restoredIds = [];
    for (const c of classes) {
      if (await classProblem(c)) continue;
      c.deletedAt = null;
      await c.save();
      restoredIds.push(c._id);
      back += 1;
    }
    const cancelled = await settleClasses(restoredIds);
    const left = classes.length - back;
    return `Course restored with ${back} class(es).${cancelledNote(cancelled)}${left ? ` ${left} class(es) stay in the Archive because of a schedule conflict or a missing professor.` : ''}`;
  },
  async class(id) {
    const cls = await Class.findOne({ _id: id, ...gone });
    if (!cls) throw new HttpError(404, 'Class not found in the Archive.');
    const problem = await classProblem(cls);
    if (problem) throw new HttpError(409, `Cannot restore this class. ${problem}`);
    cls.deletedAt = null;
    await cls.save();
    return `Class restored.${cancelledNote(await settleClasses([cls._id]))}`;
  },
  async professor(id) {
    const p = await Professor.findOne({ _id: id, ...gone });
    if (!p) throw new HttpError(404, 'Professor not found in the Archive.');
    p.deletedAt = null;
    await p.save();
    return 'Professor restored.';
  },
  async student(id) {
    const s = await Student.findOne({ _id: id, ...gone });
    if (!s) throw new HttpError(404, 'Student not found in the Archive.');
    s.deletedAt = null;
    await s.save();
    const cancelled = await settle(await liveRegs({ studentId: s._id }), []);
    return `Student restored. Their registrations and grades are back, and they can log in again.${cancelledNote(cancelled)}`;
  },
};

// PUT /api/archive/:type/:id/restore  (admin)
export const restoreItem = asyncHandler(async (req, res) => {
  const restore = restorers[req.params.type];
  if (!restore) throw new HttpError(400, 'Unknown type.');
  res.json({ message: await restore(req.params.id) });
});
