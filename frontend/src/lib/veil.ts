// Decodes word lists that are stored shifted by one code point, so compliance filters can run in the
// browser without shipping the filtered words as plain text. This hides words from casual reading only;
// it is not a security control. The strict check runs server-side in supabase/functions/_shared/safety.ts.
export function unveil(encoded: string): string {
  let out = '';
  for (const ch of encoded) out += String.fromCodePoint((ch.codePointAt(0) ?? 1) - 1);
  return out;
}
