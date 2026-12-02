import Student from '../models/Student.js';
import asyncHandler from '../utils/asyncHandler.js';
import HttpError from '../utils/httpError.js';
import createStudent from '../utils/createStudent.js';
import { alive } from '../utils/archive.js';
import User from '../models/User.js';
import bcrypt from 'bcryptjs';
import { generateTempPassword, resetRequestOpen } from '../utils/password.js';
import { notifyUser } from '../utils/notify.js';

const withEmail = (s) => ({ ...s, email: s.userId?.email, resetRequestedAt: resetRequestOpen(s.userId?.resetRequestedAt) ? s.userId.resetRequestedAt : undefined, userId: s.userId?._id });

// GET /api/students?q=maria
export const getStudents = asyncHandler(async (req, res) => {
  const q = req.query.q?.trim();
  const filter = q ? { ...alive, $or: [{ name: new RegExp(q, 'i') }, { studentNo: new RegExp(q, 'i') }, { program: new RegExp(q, 'i') }] } : alive;
  const list = await Student.find(filter).populate('userId', 'email resetRequestedAt').sort('studentNo').lean();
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

// PUT /api/students/:id/reset-password  (admin)
// Only works while the student has an open "Forgot password?" request. It makes a random temporary
// password, shows it once in the response, and makes the student choose a new one at the next login.
export const resetStudentPassword = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ _id: req.params.id, ...alive });
  if (!student) throw new HttpError(404, 'Student not found.');
  const user = await User.findById(student.userId);
  if (!user) throw new HttpError(404, 'Student account not found.');
  if (!user.resetRequestedAt) throw new HttpError(400, 'This student has not asked for a password reset.');
  if (!resetRequestOpen(user.resetRequestedAt)) throw new HttpError(400, 'This reset request has expired. The student needs to ask again.');

  const tempPassword = generateTempPassword();
  user.passwordHash = await bcrypt.hash(tempPassword, 10);
  user.mustChangePassword = true;
  user.resetRequestedAt = undefined;
  user.passwordResetAt = new Date();
  await user.save();
  await notifyUser(user._id, 'The admin reset your password. Log in with the temporary password you were given, then choose a new one.', 'dashboard');
  res.json({ tempPassword });
});

// DELETE /api/students/:id/reset-request  (admin)
// Dismisses a "Forgot password?" request without changing the password (for example when the
// person asking was not the real student).
export const dismissResetRequest = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ _id: req.params.id, ...alive });
  if (!student) throw new HttpError(404, 'Student not found.');
  const done = await User.updateOne({ _id: student.userId, resetRequestedAt: { $exists: true } }, { $unset: { resetRequestedAt: 1 } });
  if (!done.modifiedCount) throw new HttpError(400, 'There is no reset request to dismiss.');
  res.json({ message: 'Request dismissed.' });
});
