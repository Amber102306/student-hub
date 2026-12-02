import { randomInt } from 'node:crypto';

// Rules for a new password: 8 or more characters, an uppercase letter, a lowercase letter,
// and a number or symbol. (bcrypt only uses the first 72 characters, so that is the maximum.)
export const passwordProblem = (pw = '') => {
  if (pw.length < 8) return 'Password must have at least 8 characters.';
  if (pw.length > 72) return 'Password must have at most 72 characters.';
  if (!/[a-z]/.test(pw)) return 'Password needs a lowercase letter.';
  if (!/[A-Z]/.test(pw)) return 'Password needs an uppercase letter.';
  if (!/[^A-Za-z]/.test(pw)) return 'Password needs a number or a symbol.';
  return null;
};

// A random temporary password for the admin to hand to a student, like "Kd7mQx3Tpw".
// It skips look-alike characters (I, l, O, 0, 1) so it is easy to read out. It always passes
// passwordProblem(): 10 characters with an uppercase letter, a lowercase letter and a number.
export const generateTempPassword = () => {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digit = '23456789';
  const pick = (set) => set[randomInt(set.length)];
  const chars = [pick(upper), pick(lower), pick(digit)];
  while (chars.length < 10) chars.push(pick(upper + lower + digit));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
};

// A "Forgot password?" request stays open for this many days. After that the admin can no longer
// reset from it, and the student has to ask again.
export const RESET_REQUEST_DAYS = 3;
export const resetRequestOpen = (requestedAt) =>
  !!requestedAt && Date.now() - new Date(requestedAt).getTime() < RESET_REQUEST_DAYS * 24 * 60 * 60 * 1000;
