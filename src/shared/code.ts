/** No vowels, so codes never spell words, and no letters that look alike. */
export const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
const VALID = new RegExp(`^[${CODE_LETTERS}]{4}$`);

export function parseCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return VALID.test(code) ? code : null;
}
