import { EMAIL_DOMAIN } from './constants.js';

// Keeps letters only, in lower case, without accents. "Dela Cruz" -> "delacruz"
const clean = (s = '') => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z]/g, '').toLowerCase();
const initial = (s) => clean(s).charAt(0);

export const tidy = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');

// Same name format for students and professors: "Ramon T. Villanueva"
export const fullName = ({ firstName, middleName, lastName }) => {
  const mi = initial(middleName);
  return [tidy(firstName), mi && `${mi.toUpperCase()}.`, tidy(lastName)].filter(Boolean).join(' ');
};

// Student:   surname + first initial + middle initial   -> geronimokj@students.national-u.edu.ph
// Professor: first initial + middle initial + surname   -> rtvillanueva@national-u.edu.ph
export const emailUser = (kind, { firstName, middleName, lastName }) =>
  kind === 'student'
    ? `${clean(lastName)}${initial(firstName)}${initial(middleName)}`
    : `${initial(firstName)}${initial(middleName)}${clean(lastName)}`;

// If the email is already taken, add a number: geronimokj2@...
export async function makeEmail(kind, parts, isTaken) {
  const user = emailUser(kind, parts);
  for (let n = 1; n < 100; n += 1) {
    const email = `${user}${n === 1 ? '' : n}@${EMAIL_DOMAIN[kind]}`;
    if (!(await isTaken(email))) return email;
  }
  throw new Error('Could not make a unique email.');
}
