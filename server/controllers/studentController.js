import Student from '../models/Student.js';
import asyncHandler from '../utils/asyncHandler.js';
import HttpError from '../utils/httpError.js';
import createStudent from '../utils/createStudent.js';
import { alive } from '../utils/archive.js';

const withEmail = (s) => ({ ...s, email: s.userId?.email, userId: s.userId?._id });

// GET /api/students?q=maria
export const getStudents = asyncHandler(async (req, res) => {
  const q = req.query.q?.trim();
  const filter = q ? { ...alive, $or: [{ name: new RegExp(q, 'i') }, { studentNo: new RegExp(q, 'i') }, { program: new RegExp(q, 'i') }] } : alive;
  const list = await Student.find(filter).populate('userId', 'email').sort('studentNo').lean();
  res.json(list.map(withEmail));
});

// POST /api/students  (admin adds one student)
export const createStudentByAdmin = asyncHandler(async (req, res) => {
  res.status(201).json(await createStudent(req.body));
});

// POST /api/students/bulk  body: { students: [...] }
export const bulkCreateStudents = asyncHandler(async (req, res) => {
  const { students } = req.body;
  if (!Array.isArray(students) || !students.length) throw new HttpError(400, 'Send a list of students.');
  const created = [];
  const skipped = [];
  for (const [i, row] of students.entries()) {
    try {
      created.push(await createStudent(row));
    } catch (err) {
      skipped.push({ row: i + 1, reason: err.message });
    }
  }
  res.status(201).json({ created: created.length, skipped });
});

// PUT /api/students/:id  (admin edits)
export const updateStudent = asyncHandler(async (req, res) => {
  // The student number and the email never change here.
  const { firstName, middleName, lastName, phone, dob, program } = req.body;
  const student = await Student.findOne({ _id: req.params.id, ...alive });
  if (!student) throw new HttpError(404, 'Student not found.');
  Object.assign(student, { firstName, middleName: middleName || undefined, lastName, phone: phone || undefined, dob: dob || undefined, program });
  await student.save();
  res.json(student);
});

// PUT /api/students/me  (student edits own phone and birthday only)
export const updateMe = asyncHandler(async (req, res) => {
  const { phone, dob } = req.body;
  Object.assign(req.student, { phone: phone || undefined, dob: dob || undefined });
  await req.student.save();
  res.json(req.student);
});

// DELETE /api/students/:id  (moves the student to the Archive and blocks their login.
// Registrations and grades are kept, so everything comes back when the student is restored.)
export const deleteStudent = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ _id: req.params.id, ...alive });
  if (!student) throw new HttpError(404, 'Student not found.');
  student.deletedAt = new Date();
  await student.save();
  res.json({ message: 'Student moved to the Archive.' });
});
