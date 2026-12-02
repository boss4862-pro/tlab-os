// Small, dependency-free formatting helpers used across v7 (clean numbers, no float tails).

export function num(v: unknown, fallback = NaN): number {
  const n = typeof v === 'string' ? parseFloat(v.replace(/,/g, '')) : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/** Round to `dp` decimals and return a number without floating tails (34.06999969482422 -> 34.07). */
export function round(v: unknown, dp = 2): number {
  const n = num(v);
  if (!Number.isFinite(n)) return NaN;
  const f = 10 ** dp;
  return Math.round((n + Number.EPSILON) * f) / f;
}

/** Fixed 2dp string (used by every price / FX input). */
export function fmt2(v: unknown, fallback = '—'): string {
  const n = num(v);
  return Number.isFinite(n) ? n.toFixed(2) : fallback;
}

/** Whole-number string without separators (axis labels, zone edges). */
export function fmt0(v: unknown, fallback = '—'): string {
  const n = num(v);
  return Number.isFinite(n) ? String(Math.round(n)) : fallback;
}

export function fmtInt(v: unknown, fallback = '—'): string {
  const n = num(v);
  return Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : fallback;
}

export function fmtSigned(v: unknown, dp = 0, fallback = '—'): string {
  const n = num(v);
  if (!Number.isFinite(n)) return fallback;
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  return `${n >= 0 ? '+' : '−'}${s}`;
}

export function fmtUsd(v: unknown, dp = 2, fallback = '—'): string {
  const n = num(v);
  return Number.isFinite(n) ? `$${n.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })}` : fallback;
}

/** Keep text typed into a decimal <input> to at most `dp` decimals (blocks 34.06999969482422 style tails). */
export function cleanDecimalInput(raw: string, dp = 2): string {
  if (raw === '' || raw === '-') return raw;
  const m = raw.match(/^-?\d*\.?\d*/);
  const s = m ? m[0] : '';
  const [i, d] = s.split('.');
  return d === undefined ? i : `${i}.${d.slice(0, dp)}`;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function countdownTh(minutes: number): string {
  if (!Number.isFinite(minutes)) return '—';
  if (minutes <= 0 && minutes > -15) return 'กำลังประกาศ';
  if (minutes < 0) return 'ประกาศแล้ว';
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  if (d > 0) return `อีก ${d} วัน ${h} ชม.`;
  if (h > 0) return `อีก ${h} ชม. ${m} น.`;
  return `อีก ${m} น.`;
}
