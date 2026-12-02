import mongoose from 'mongoose';
import { NAME_RE } from '../utils/constants.js';
import { fullName } from '../utils/identity.js';

const part = (label, required) => ({
  type: String, trim: true, required: required && [true, `${label} is required.`],
  match: [NAME_RE, `${label} can only have letters, spaces, dots, hyphens and apostrophes.`],
});

const professorSchema = new mongoose.Schema({
  firstName: part('First name', true),
  middleName: part('Middle name', false), // can be just the initial, like "T"
  lastName: part('Last name', true),
  deletedAt: { type: Date, default: null }, // set = in the Archive
  name: { type: String }, // made from the 3 parts above: "Ramon T. Villanueva"
  email: { type: String, required: true, unique: true, lowercase: true, trim: true }, // made from the name
});

professorSchema.pre('validate', function (next) {
  this.name = fullName(this);
  next();
});

export default mongoose.model('Professor', professorSchema);
