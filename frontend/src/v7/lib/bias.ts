// TypeScript mirror of backend/engines/bias.py — every card must show the same Up/Down split.

export interface BiasSplit {
  up: number;
  down: number;
  source: 'bias_up_pct' | 'bull_pct' | 'daily_bias' | 'post_content' | 'default';
}

const NUM = '(\\d{1,3}(?:\\.\\d+)?)\\s*%';
const UP_RE = new RegExp(`(?:ฝั่งขึ้น|ขึ้น|bull(?:ish)?|up|buy|ซื้อ)\\s*[:：]?\\s*${NUM}`, 'i');
const DOWN_RE = new RegExp(`(?:ฝั่งลง|ลง|bear(?:ish)?|down|sell|ขาย)\\s*[:：]?\\s*${NUM}`, 'i');

function asPct(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  let n = Number(v);
  if (!Number.isFinite(n)) return null;
  if (n > 0 && n < 1) n *= 100;
  return n < 0 || n > 100 ? null : n;
}

export function parseBiasFromText(text?: string | null): { up: number; down: number } | null {
  if (!text) return null;
  const um = text.match(UP_RE);
  const dm = text.match(DOWN_RE);
  let up = um ? parseFloat(um[1]) : null;
  let down = dm ? parseFloat(dm[1]) : null;
  if (up === null && down === null) return null;
  if (up === null) up = 100 - (down as number);
  if (down === null) down = 100 - up;
  const total = up + down;
  if (total <= 0) return null;
  if (Math.abs(total - 100) > 1) up = (up / total) * 100;
  const upI = Math.round(up);
  return { up: upI, down: 100 - upI };
}

/** Explicit bias_up_pct/bias_down_pct -> real bull/bear split -> prose in daily_bias/post_content -> 50/50. */
export function resolveBias(intel: any): BiasSplit {
  if (!intel) return { up: 50, down: 50, source: 'default' };
  const up = asPct(intel.bias_up_pct);
  const down = asPct(intel.bias_down_pct);
  if (up !== null || down !== null) {
    const u = Math.round(up !== null ? up : 100 - (down as number));
    return { up: u, down: 100 - u, source: 'bias_up_pct' };
  }
  const bu = asPct(intel.bull_pct);
  const bd = asPct(intel.bear_pct);
  let numeric: { up: number; down: number } | null = null;
  if (bu !== null || bd !== null) {
    const u = Math.round(bu !== null ? bu : 100 - (bd as number));
    numeric = { up: u, down: 100 - u };
    if (!(numeric.up === 50 && numeric.down === 50)) return { ...numeric, source: 'bull_pct' };
  }
  const fromDaily = parseBiasFromText(intel.daily_bias);
  if (fromDaily) return { ...fromDaily, source: 'daily_bias' };
  const fromPost = parseBiasFromText(intel.post_content);
  if (fromPost) return { ...fromPost, source: 'post_content' };
  if (numeric) return { ...numeric, source: 'bull_pct' };
  return { up: 50, down: 50, source: 'default' };
}
