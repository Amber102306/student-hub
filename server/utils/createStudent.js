import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import User from '../models/User.js';
import Student from '../models/Student.js';
import HttpError from './httpError.js';
import { DEFAULT_PASSWORD } from './constants.js';
import { makeEmail } from './identity.js';

// Random student number like 2026-1003637: current year, a dash, 7 random digits. Always unique.
export const generateStudentNo = async () => {
  for (let i = 0; i < 20; i += 1) {
    const no = `${new Date().getFullYear()}-${randomInt(1000000, 10000000)}`;
    if (!(await Student.exists({ studentNo: no }))) return no;
  }
  throw new HttpError(500, 'Could not make a student number. Please try again.');
};

// Makes the login (User) and the profile (Student) together.
// The email is made from the name. With no password given, the student gets the default
// password and must change it at the first login.
export default async function createStudent({ firstName, middleName, lastName, phone, dob, program, password }) {
  if (!firstName?.trim()) throw new HttpError(400, 'First name is required.');
  if (!lastName?.trim()) throw new HttpError(400, 'Last name is required.');
  if (password && password.length < 8) throw new HttpError(400, 'Password must have at least 8 characters.');

  const email = await makeEmail('student', { firstName, middleName, lastName }, (e) => User.exists({ email: e }));

  const user = await User.create({
    email,
    passwordHash: await bcrypt.hash(password || DEFAULT_PASSWORD, 10),
    role: 'student',
    mustChangePassword: !password,
  });
  try {
    return await Student.create({
      userId: user._id,
      studentNo: await generateStudentNo(),
      firstName, middleName: middleName || undefined, lastName,
      phone: phone || undefined,
      dob: dob || undefined,
      program,
    });
  } catch (err) {
    await User.deleteOne({ _id: user._id }); // undo the login if the profile fails
    throw err;
  }
}
