/** Shared policy for NEW passwords only; existing passwords remain valid at sign-in. */
export const MIN_PASSWORD_LENGTH = 12;
export function newPasswordError(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return "අවම අකුරු 12ක් භාවිත කරන්න / Use at least 12 characters";
  if (new TextEncoder().encode(password).length > 72) return "Password එක UTF-8 bytes 72කට සීමා කරන්න / Maximum 72 UTF-8 bytes";
  if (/[\u0000\r\n]/.test(password)) return "Invalid password characters";
  const normalized = password.toLowerCase();
  if (/^(.)\1+$/.test(password) || /^(?:password|qwerty|123456|admin|letmein)[\d!@#$]*$/i.test(normalized)) return "පහසුවෙන් අනුමාන කළ නොහැකි මුරපදයක් භාවිත කරන්න / Choose a less predictable password";
  return null;
}
