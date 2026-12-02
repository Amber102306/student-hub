import Course from '../models/Course.js';
import Class from '../models/Class.js';
import asyncHandler from '../utils/asyncHandler.js';
import HttpError from '../utils/httpError.js';
import { alive, gradedStudents } from '../utils/archive.js';

// A course code that sits in the Archive is still taken. Restore it instead of making a new one.
const checkArchivedCode = async (code) => {
  if (code && (await Course.exists({ code: String(code).trim().toUpperCase(), deletedAt: { $ne: null } })))
    throw new HttpError(409, 'A course with this code is in the Archive. Restore it from there instead.');
};

// GET /api/courses
export const getCourses = asyncHandler(async (req, res) => {
  res.json(await Course.find(alive).sort('code'));
});

// POST /api/courses
export const createCourse = asyncHandler(async (req, res) => {
  const { code, description, units } = req.body;
  await checkArchivedCode(code);
  res.status(201).json(await Course.create({ code, description, units }));
});

// POST /api/courses/bulk  body: { courses: [...] }
export const bulkCreateCourses = asyncHandler(async (req, res) => {
  const { courses } = req.body;
  if (!Array.isArray(courses) || !courses.length) throw new HttpError(400, 'Send a list of courses.');
  const skipped = [];
  let created = 0;
  for (const [i, c] of courses.entries()) {
    try {
      await checkArchivedCode(c.code);
      await Course.create({ code: c.code, description: c.description, units: Number(c.units) });
      created += 1;
    } catch (err) {
      skipped.push({ row: i + 1, reason: err.message });
    }
  }
  res.status(201).json({ created, skipped });
});

// PUT /api/courses/:id
export const updateCourse = asyncHandler(async (req, res) => {
  const { code, description, units } = req.body;
  const course = await Course.findOne({ _id: req.params.id, ...alive });
  if (!course) throw new HttpError(404, 'Course not found.');
  Object.assign(course, { code, description, units });
  await course.save();
  res.json(course);
});

// DELETE /api/courses/:id  (moves the course and its classes to the Archive.
// Registrations and grades are kept, so everything comes back when the course is restored.)
export const deleteCourse = asyncHandler(async (req, res) => {
  const course = await Course.findOne({ _id: req.params.id, ...alive });
  if (!course) throw new HttpError(404, 'Course not found.');
  const graded = await gradedStudents(course._id);
  if (graded) throw new HttpError(400, `Cannot delete. ${graded} student(s) already have grades in this course.`);
  const now = new Date();
  await Class.updateMany({ courseId: course._id, ...alive }, { deletedAt: now });
  course.deletedAt = now;
  await course.save();
  res.json({ message: 'Course moved to the Archive.' });
});
