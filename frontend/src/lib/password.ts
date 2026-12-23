/** Same rule as the server's IsStrongPassword. Returns what is wrong, or null. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters';
  if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/.test(password)) {
    return 'Use an uppercase and a lowercase letter, a number and one of @$!%*?&';
  }
  return null;
}
