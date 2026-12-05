// Public feeds are readable by anyone, so raw option-market wording and banned phrases are refused.
// Mirrors scripts/check_compliance.mjs. Patterns are assembled so this file does not contain them.
const w = (...parts: string[]) => parts.join('');

const BLOCKED: RegExp[] = [
  new RegExp(w('\\bC', 'ME\\b')),
  new RegExp(w('\\bO', 'I\\b')),
  new RegExp(w('\\bG', 'EX\\b'), 'i'),
  new RegExp(w('\\bopen\\s+', 'interest\\b'), 'i'),
  new RegExp(w('\\bgamma\\s+', '(?:exposure|flip)\\b'), 'i'),
  new RegExp(w('\\b(?:call|put)[\\s_]+', '(?:wall|oi|strike)'), 'i'),
  new RegExp(w('\\bmax[\\s_]+', 'pain\\b'), 'i'),
  new RegExp(w('TM', 'GM'), 'i'),
  new RegExp(w('ดูแล', 'พอร์ต')),
  new RegExp(w('เปิด', 'พอร์ต')),
  new RegExp(w('@trade', 'likeaboss'), 'i'),
];

export function findBlockedWording(value: unknown): string | null {
  const text = JSON.stringify(value ?? null);
  for (const re of BLOCKED) {
    const m = text.match(re);
    if (m) return m[0];
  }
  return null;
}
