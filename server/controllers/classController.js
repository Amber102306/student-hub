import Class from '../models/Class.js';
import Course from '../models/Course.js';
import Professor from '../models/Professor.js';
import Student from '../models/Student.js';
import Registration from '../models/Registration.js';
import asyncHandler from '../utils/asyncHandler.js';
import HttpError from '../utils/httpError.js';
import { meetingsOverlap } from '../utils/schedule.js';
import { alive, gradedStudents, takenSlots } from '../utils/archive.js';

const populate = (q) => q.populate('courseId', 'code description units').populate('professorId', 'name');

const pick = (b) => ({
  courseId: b.courseId,
  professorId: b.professorId,
  section: b.section?.trim().toUpperCase(),
  slots: b.slots === '' || b.slots == null ? 30 : Number(b.slots),
  meetings: (b.meetings || []).map((m) => ({ day: m.day, start: m.start, end: m.end, room: m.room?.trim() })),
});

// Looks for a professor, room or section that is already busy at the same time.
export const findConflict = async (data, ignoreId) => {
  const others = await Class.find(ignoreId ? { ...alive, _id: { $ne: ignoreId } } : alive).populate('courseId', 'code');
  for (const c of others) {
    for (const a of c.meetings) {
      for (const b of data.meetings) {
        if (!meetingsOverlap(a, b)) continue;
        const where = `${c.courseId?.code} (${c.section}) on ${a.day} ${a.start}-${a.end}`;
        if (String(c.professorId) === String(data.professorId)) return `Professor conflict: already teaches ${where}.`;
        if (a.room.toLowerCase() === b.room.toLowerCase()) return `Room conflict: ${a.room} is used by ${where}.`;
        if (c.section === data.section) return `Section conflict: ${data.section} already has ${where}.`;
      }
    }
  }
  return null;
};

const check = async (data, ignoreId) => {
  if (!(await Course.exists({ _id: data.courseId, ...alive }))) throw new HttpError(400, 'Course not found.');
  if (!(await Professor.exists({ _id: data.professorId, ...alive }))) throw new HttpError(400, 'Professor not found.');
  await new Class(data).validate(); // format, end after start, own slots do not overlap
  const conflict = await findConflict(data, ignoreId);
  if (conflict) throw new HttpError(409, conflict);
};

// GET /api/classes
export const getClasses = asyncHandler(async (req, res) => {
  const classes = await populate(Class.find(alive).sort('section')).lean();
  const liveStudents = (await Student.find(alive).select('_id')).map((s) => s._id);
  const counts = await Registration.aggregate([
    { $match: { status: 'enrolled', studentId: { $in: liveStudents } } },
    { $group: { _id: '$classId', n: { $sum: 1 } } },
  ]);
  const map = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  res.json(classes.map((c) => ({ ...c, slots: c.slots ?? 30, enrolled: map[String(c._id)] || 0 })));
});

// POST /api/classes
export const createClass = asyncHandler(async (req, res) => {
  const data = pick(req.body);
  await check(data);
  res.status(201).json(await Class.create(data));
});

// PUT /api/classes/:id
export const updateClass = asyncHandler(async (req, res) => {
  const cls = await Class.findOne({ _id: req.params.id, ...alive });
  if (!cls) throw new HttpError(404, 'Class not found.');
  const data = pick(req.body);
  await check(data, cls._id);
  const taken = await takenSlots(cls._id);
  if (data.slots < taken) throw new HttpError(400, `Slots cannot be lower than the ${taken} student(s) already enrolled.`);
  Object.assign(cls, data);
  await cls.save();
  res.json(cls);
});

// DELETE /api/classes/:id  (moves the class to the Archive. Registrations are kept.)
export const deleteClass = asyncHandler(async (req, res) => {
  const cls = await Class.findOne({ _id: req.params.id, ...alive });
  if (!cls) throw new HttpError(404, 'Class not found.');
  const graded = await gradedStudents(cls.courseId, cls._id);
  if (graded) throw new HttpError(400, `Cannot delete. ${graded} student(s) already have grades in this class.`);
  cls.deletedAt = new Date();
  await cls.save();
  res.json({ message: 'Class moved to the Archive.' });
});
