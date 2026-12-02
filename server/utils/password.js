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
