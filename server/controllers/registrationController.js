import Registration from '../models/Registration.js';
import Class from '../models/Class.js';
import Grade from '../models/Grade.js';
import asyncHandler from '../utils/asyncHandler.js';
import HttpError from '../utils/httpError.js';
import { classesOverlap, overlapDay } from '../utils/schedule.js';
import { MAX_UNITS } from '../utils/constants.js';
import { alive, takenSlots } from '../utils/archive.js';
import { notifyUser, notifyAdmins } from '../utils/notify.js';
import Student from '../models/Student.js';
import Course from '../models/Course.js';

// Hide registrations whose class or student is in the Archive.
const visible = (list) => list.filter((r) => r.classId && !r.classId.deletedAt && !(r.studentId?.deletedAt));

// A course counts as graded when a midterm or finals grade was posted.
const hasGrades = (studentId, courseId) =>
  Grade.exists({ studentId, courseId, $or: [{ midterm: { $ne: null } }, { finals: { $ne: null } }] });

const withClass = (q) =>
  q.populate({ path: 'classId', populate: [{ path: 'courseId', select: 'code description units' }, { path: 'professorId', select: 'name' }] });

// GET /api/registrations?status=pending   (admin)
export const getRegistrations = asyncHandler(async (req, res) => {
  const filter = req.query.status ? { status: req.query.status } : {};
  res.json(visible(await withClass(Registration.find(filter).populate('studentId', 'name studentNo deletedAt').sort('-createdAt'))));
});

// GET /api/registrations/mine   (student)
export const getMyRegistrations = asyncHandler(async (req, res) => {
  res.json(visible(await withClass(Registration.find({ studentId: req.student._id }))));
});

// POST /api/registrations   body: { classId }   (student)
export const createRegistration = asyncHandler(async (req, res) => {
  const cls = await Class.findOne({ _id: req.body.classId, ...alive }).populate('courseId');
  if (!cls) throw new HttpError(404, 'Class not found.');

  if ((await takenSlots(cls._id)) >= (cls.slots ?? 30)) throw new HttpError(400, 'This class is full.');

  const mine = visible(await withClass(Registration.find({ studentId: req.student._id, status: { $ne: 'rejected' } })));

  if (mine.some((r) => String(r.classId.courseId._id) === String(cls.courseId._id)))
    throw new HttpError(400, 'You already registered for this course.');

  const clash = mine.find((r) => classesOverlap(r.classId, cls));
  if (clash) throw new HttpError(400, `Overlaps with ${clash.classId.courseId.code} on ${overlapDay(clash.classId, cls)}.`);

  const units = mine.reduce((n, r) => n + r.classId.courseId.units, 0) + cls.courseId.units;
  if (units > MAX_UNITS) throw new HttpError(400, `This goes over the ${MAX_UNITS}-unit limit.`);

  // If this class was rejected before, send it again as pending.
  const old = await Registration.findOne({ studentId: req.student._id, classId: cls._id });
  if (old) {
    old.status = 'pending';
    await old.save();
    await notifyAdmins(`${req.student.name} registered for ${cls.courseId.code} (${cls.section}).`, 'registrations');
    return res.status(201).json(old);
  }

  // A brand new registration for this course must not show grades from an older, dropped one.
  const sameCourse = (await Class.find({ courseId: cls.courseId._id }).select('_id')).map((c) => c._id);
  if (!(await Registration.exists({ studentId: req.student._id, classId: { $in: sameCourse } })))
    await Grade.deleteMany({ studentId: req.student._id, courseId: cls.courseId._id });
  const created = await Registration.create({ studentId: req.student._id, classId: cls._id });
  await notifyAdmins(`${req.student.name} registered for ${cls.courseId.code} (${cls.section}).`, 'registrations');
  res.status(201).json(created);
});

// PUT /api/registrations/:id/status   body: { status }   (admin)
export const setStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  if (!['pending', 'enrolled', 'rejected'].includes(status)) throw new HttpError(400, 'Status is not valid.');
  const reg = await Registration.findById(req.params.id).populate('classId');
  if (!reg) throw new HttpError(404, 'Registration not found.');

  if (status === 'enrolled' && reg.status !== 'enrolled' && (await takenSlots(reg.classId._id)) >= (reg.classId.slots ?? 30))
    throw new HttpError(400, 'Cannot approve. This class is full.');

  if (status === 'enrolled') {
    const others = await Registration.find({ studentId: reg.studentId, status: 'enrolled', _id: { $ne: reg._id } }).populate('classId');
    if (others.some((r) => !r.classId.deletedAt && classesOverlap(r.classId, reg.classId)))
      throw new HttpError(400, 'Cannot enroll. It overlaps with another enrolled class.');
  }
  if (status !== 'enrolled' && (await hasGrades(reg.studentId, reg.classId.courseId)))
    throw new HttpError(400, 'This course already has grades, so it cannot be changed.');
  const changed = reg.status !== status;
  reg.status = status;
  await reg.save();
  if (changed && status !== 'pending') {
    const [student, course] = await Promise.all([Student.findById(reg.studentId).select('userId'), Course.findById(reg.classId.courseId).select('code')]);
    if (student) await notifyUser(student.userId, `Your registration for ${course?.code} (${reg.classId.section}) was ${status === 'enrolled' ? 'approved' : 'rejected'}.`, 'courses');
  }
  res.json(reg);
});

// DELETE /api/registrations/:id   (student drops own, admin removes any)
export const deleteRegistration = asyncHandler(async (req, res) => {
  const reg = await Registration.findById(req.params.id).populate('classId', 'courseId section');
  if (!reg) throw new HttpError(404, 'Registration not found.');
  if (req.user.role === 'student' && String(reg.studentId) !== String(req.student._id))
    throw new HttpError(403, 'You can only drop your own courses.');
  // A course with posted grades can no longer be dropped.
  const courseId = reg.classId?.courseId;
  if (courseId && (await hasGrades(reg.studentId, courseId)))
    throw new HttpError(400, 'This course already has grades, so it cannot be dropped.');
  await reg.deleteOne();
  if (req.user.role === 'admin' && reg.status !== 'rejected') {
    const [student, course] = await Promise.all([Student.findById(reg.studentId).select('userId'), Course.findById(courseId).select('code')]);
    if (student) await notifyUser(student.userId, `You were removed from ${course?.code} (${reg.classId.section}) by the admin.`, 'courses');
  }
  if (courseId) await Grade.deleteMany({ studentId: reg.studentId, courseId, midterm: null, finals: null }); // empty grade rows
  res.json({ message: 'Registration removed.' });
});

