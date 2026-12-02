import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Student from '../models/Student.js';
import asyncHandler from '../utils/asyncHandler.js';
import HttpError from '../utils/httpError.js';
import { DEFAULT_PASSWORD } from '../utils/constants.js';
import { passwordProblem } from '../utils/password.js';

const sign = (user) => jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });

const payload = async (user) => ({
  user: { id: user._id, email: user.email, role: user.role, mustChangePassword: !!user.mustChangePassword },
  student: user.role === 'student' ? await Student.findOne({ userId: user._id }) : null,
});

// POST /api/auth/login
export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: String(email || '').toLowerCase().trim() });
  if (!user || !(await bcrypt.compare(password || '', user.passwordHash)))
    throw new HttpError(401, 'Wrong email or password. Please try again.');
  const data = await payload(user);
  if (user.role === 'student' && (!data.student || data.student.deletedAt))
    throw new HttpError(403, 'This account is not active. Please contact the admin.');
  res.json({ token: sign(user), ...data });
});

// GET /api/auth/me
export const me = asyncHandler(async (req, res) => res.json(await payload(req.user)));

// PUT /api/auth/password
export const changePassword = asyncHandler(async (req, res) => {
  const { current, next } = req.body;
  const user = await User.findById(req.user._id);
  if (!(await bcrypt.compare(current || '', user.passwordHash))) throw new HttpError(400, 'Current password is wrong.');
  const problem = passwordProblem(next);
  if (problem) throw new HttpError(400, problem.replace('Password', 'New password'));
  if (next === DEFAULT_PASSWORD) throw new HttpError(400, 'Please choose a password other than the default one.');
  if (next === current) throw new HttpError(400, 'New password must be different from the current one.');
  user.passwordHash = await bcrypt.hash(next, 10);
  user.mustChangePassword = false;
  await user.save();
  res.json({ message: 'Password changed.' });
});
