import Grade from '../models/Grade.js';
import Class from '../models/Class.js';
import Registration from '../models/Registration.js';
import asyncHandler from '../utils/asyncHandler.js';
import HttpError from '../utils/httpError.js';
import Student from '../models/Student.js';
import { alive } from '../utils/archive.js';
import { notifyUser } from '../utils/notify.js';
import Course from '../models/Course.js';

// GET /api/grades   (admin)
export const getGrades = asyncHandler(async (req, res) => {
  const list = await Grade.find().populate('studentId', 'name studentNo deletedAt').populate('courseId', 'code description units deletedAt');
  res.json(list.filter((g) => g.studentId && !g.studentId.deletedAt && g.courseId && !g.courseId.deletedAt));
});

// GET /api/grades/mine   (student)
export const getMyGrades = asyncHandler(async (req, res) => {
  const list = await Grade.find({ studentId: req.student._id }).populate('courseId', 'code description units deletedAt');
  res.json(list.filter((g) => g.courseId && !g.courseId.deletedAt));
});

// PUT /api/grades   body: { studentId, courseId, midterm, finals }   (admin)
// Creates the grade if it is new, updates it if it already exists.
export const saveGrade = asyncHandler(async (req, res) => {
  const { studentId, courseId } = req.body;
  const toScore = (v) => (v === '' || v == null ? null : Number(v));
  const midterm = toScore(req.body.midterm);
  const finals = toScore(req.body.finals);

  if (finals != null && midterm == null) throw new HttpError(400, 'Enter the midterm grade before the finals grade.');

  // Grades only make sense for courses the student is enrolled in.
  const classIds = (await Class.find({ courseId, ...alive }).select('_id')).map((c) => c._id);
  if (!(await Student.exists({ _id: studentId, ...alive }))) throw new HttpError(404, 'Student not found.');
  const enrolled = await Registration.exists({ studentId, classId: { $in: classIds }, status: 'enrolled' });
  if (!enrolled) throw new HttpError(400, 'This student is not enrolled in that course.');

  const before = await Grade.findOne({ studentId, courseId });
  const grade = await Grade.findOneAndUpdate(
    { studentId, courseId },
    { midterm, finals },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );
  const changed = before?.midterm !== grade.midterm || before?.finals !== grade.finals; // no notification if nothing changed
  if (changed && (grade.midterm != null || grade.finals != null)) {
    const [student, course] = await Promise.all([Student.findById(studentId).select('userId'), Course.findById(courseId).select('code')]);
    const rating = grade.finalRating;
    const text = rating != null
      ? `Your final rating for ${course?.code} was posted: ${rating.toFixed(2)}.`
      : `Your ${grade.midterm != null ? 'midterm' : 'finals'} grade for ${course?.code} was posted.`;
    if (student) await notifyUser(student.userId, text, 'records');
  }
  res.json(grade);
});

