import mongoose from 'mongoose';
import { PROGRAMS, STUDENT_NO_RE, NAME_RE } from '../utils/constants.js';
import { fullName } from '../utils/identity.js';

const part = (label, required) => ({
  type: String, trim: true, required: required && [true, `${label} is required.`],
  match: [NAME_RE, `${label} can only have letters, spaces, dots, hyphens and apostrophes.`],
});

const studentSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  studentNo: {
    type: String, required: [true, 'Student number is required.'], unique: true, trim: true,
    match: [STUDENT_NO_RE, 'Student number must look like 2024-1003637.'],
  },
  firstName: part('First name', true),
  middleName: part('Middle name', false), // can be just the initial, like "B"
  lastName: part('Last name', true),
  deletedAt: { type: Date, default: null }, // set = in the Archive
  name: { type: String }, // made from the 3 parts above: "Bryce B. Udaundo"
  phone: { type: String, trim: true, match: [/^\+?[0-9 -]{7,15}$/, 'Phone must have 7 to 15 digits.'] },
  dob: { type: Date, validate: { validator: (d) => d <= new Date(), message: 'Date of birth must be in the past.' } },
  program: { type: String, required: [true, 'Program is required.'], enum: { values: PROGRAMS, message: 'Pick a valid program.' } },
});

studentSchema.pre('validate', function (next) {
  this.name = fullName(this);
  next();
});

export default mongoose.model('Student', studentSchema);
