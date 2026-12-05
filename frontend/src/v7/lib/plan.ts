// Live Plan Radar & Invalidation Engine — pure logic (no React).
// Two plans: SHORT (Intraday H1/M15, from the morning desk) and SWING (H4/D1, derived from daily structure + ATR).

import { num } from './format';
import { resolveBias } from './bias';

export type PlanSide = 'BUY' | 'SELL' | 'WAIT';
export type PlanStatusId = 'NO_PLAN' | 'WAIT_ZONE' | 'IN_ZONE' | 'MISSED' | 'TP1_HIT' | 'TP2_HIT' | 'INVALIDATED';

export interface TradePlan {
  id: 'short' | 'swing';
  title: string;
  frame: string;
  side: PlanSide;
  entryLow: number | null;
  entryHigh: number | null;
  sl: number | null;
  tps: number[];
  /** Price beyond which the plan is cancelled (the "turning point" / change-of-character level). */
  invalidation: number | null;
  invalidationNote: string;
  basis: string;
}

export interface PlanStatus {
  id: PlanStatusId;
  label: string;
  plain: string;
  tone: 'green' | 'red' | 'gold' | 'muted' | 'blue';
  distEntry: number | null;
  distSl: number | null;
  distTp1: number | null;
  distTp2: number | null;
}

const NUMS = /\d[\d,]*(?:\.\d+)?/g;
const toNum = (s: string) => parseFloat(s.replace(/,/g, ''));

function parseSetup(text: string | undefined | null) {
  const t = String(text || '');
  const entry = t.match(/Entry\s*\$?\s*([\d,\.]+)\s*[-–]\s*\$?\s*([\d,\.]+)/i);
  const sl = t.match(/SL\s*\$?\s*([\d,\.]+)/i);
  const tpPart = t.match(/TP\s*([^|(]*)/i);
  if (!entry || !sl) return null;
  const lo = Math.min(toNum(entry[1]), toNum(entry[2]));
  const hi = Math.max(toNum(entry[1]), toNum(entry[2]));
  const tps = tpPart ? (tpPart[1].match(NUMS) || []).map(toNum).filter((n) => Number.isFinite(n)) : [];
  if (![lo, hi, toNum(sl[1])].every(Number.isFinite)) return null;
  return { lo, hi, sl: toNum(sl[1]), tps };
}

export function buildPlans(intel: any, livePrice?: number): { short: TradePlan; swing: TradePlan; stale: boolean; dateLabel: string } {
  const switches: any[] = Array.isArray(intel?.switches) ? intel.switches : [];
  const key = intel?.key_levels || {};
  // Feeds carry either one level or a list of levels.
  const levels = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
  const res: number[] = levels(key.resistance).map((v) => num(v)).filter(Number.isFinite).sort((a: number, b: number) => a - b);
  const sup: number[] = levels(key.support).map((v) => num(v)).filter(Number.isFinite).sort((a: number, b: number) => b - a);
  // Without a measured ATR there is no swing plan; a typical value is never assumed.
  const atr = num(intel?.h1_atr14, 0);
  const atrD = atr * 4.5;
  const bias = resolveBias(intel);

  const sell = parseSetup(intel?.sell_setup);
  const buy = parseSetup(intel?.buy_setup);
  const upSwitch = switches.find((s) => s.condition === 'H1_CLOSE_ABOVE');
  const downSwitch = switches.find((s) => s.condition === 'H1_CLOSE_BELOW');

  let short: TradePlan;
  if (sell && (!buy || bias.down >= bias.up)) {
    const inv = num(upSwitch?.trigger, sell.sl);
    short = {
      id: 'short', title: 'แผนเทรดสั้น', frame: 'Intraday H1/M15', side: 'SELL',
      entryLow: sell.lo, entryHigh: sell.hi, sl: sell.sl, tps: sell.tps,
      invalidation: inv,
      invalidationNote: `ถ้าราคาทะลุ ${inv.toFixed(0)} (แท่ง H1 ปิดเหนือ) แผนขายถูกยกเลิก`,
      basis: 'แผนเช้าจากโต๊ะวิเคราะห์ TLAB',
    };
  } else if (buy) {
    const inv = num(downSwitch?.trigger, buy.sl);
    short = {
      id: 'short', title: 'แผนเทรดสั้น', frame: 'Intraday H1/M15', side: 'BUY',
      entryLow: buy.lo, entryHigh: buy.hi, sl: buy.sl, tps: buy.tps,
      invalidation: inv,
      invalidationNote: `ถ้าราคาหลุด ${inv.toFixed(0)} (แท่ง H1 ปิดใต้) แผนซื้อถูกยกเลิก`,
      basis: 'แผนเช้าจากโต๊ะวิเคราะห์ TLAB',
    };
  } else {
    short = {
      id: 'short', title: 'แผนเทรดสั้น', frame: 'Intraday H1/M15', side: 'WAIT',
      entryLow: null, entryHigh: null, sl: null, tps: [], invalidation: null,
      invalidationNote: 'ยังไม่มีจุดเข้าที่ได้เปรียบ — รอ', basis: 'แผนเช้าจากโต๊ะวิเคราะห์ TLAB',
    };
  }

  // SWING (H4/D1): derived mechanically from daily levels + ATR scaled to the day
  let swing: TradePlan;
  const swingBasis = 'คำนวณจากแนวรับ-แนวต้านรายวันและช่วงแกว่งรายวัน (ประมาณจาก ATR)';
  if (atr > 0 && bias.down >= 58 && res.length) {
    const lo0 = res[0];
    const hi0 = Math.max(res[res.length - 1], lo0 + atr * 0.6);
    const sl = hi0 + atrD * 0.5;
    const base = lo0;
    swing = {
      id: 'swing', title: 'แผนถือรอบ', frame: 'Swing H4/D1', side: 'SELL',
      entryLow: lo0, entryHigh: hi0, sl,
      tps: [base - atrD * 0.6, base - atrD * 1.2],
      invalidation: sl,
      invalidationNote: `ถ้าราคาปิดรายวันเหนือ ${sl.toFixed(0)} แผนถือรอบขายถูกยกเลิก`,
      basis: swingBasis,
    };
  } else if (atr > 0 && bias.up >= 58 && sup.length) {
    const hi0 = sup[0];
    const lo0 = Math.min(sup[sup.length - 1], hi0 - atr * 0.6);
    const sl = lo0 - atrD * 0.5;
    swing = {
      id: 'swing', title: 'แผนถือรอบ', frame: 'Swing H4/D1', side: 'BUY',
      entryLow: lo0, entryHigh: hi0, sl,
      tps: [hi0 + atrD * 0.6, hi0 + atrD * 1.2],
      invalidation: sl,
      invalidationNote: `ถ้าราคาปิดรายวันใต้ ${sl.toFixed(0)} แผนถือรอบซื้อถูกยกเลิก`,
      basis: swingBasis,
    };
  } else {
    swing = {
      id: 'swing', title: 'แผนถือรอบ', frame: 'Swing H4/D1', side: 'WAIT',
      entryLow: null, entryHigh: null, sl: null, tps: [], invalidation: null,
      invalidationNote: atr > 0 ? 'น้ำหนักขึ้น-ลงยังสูสี — ไม่ถือรอบ รอทิศทางชัดก่อน' : 'ยังไม่มีข้อมูลช่วงแกว่งล่าสุด จึงยังไม่คำนวณแผนถือรอบ', basis: swingBasis,
    };
  }

  const dateLabel = String(intel?.date_ict || '');
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const stale = Boolean(dateLabel && dateLabel < today);
  void livePrice;
  return { short, swing, stale, dateLabel };
}

export function evaluatePlan(plan: TradePlan, price: number | undefined | null): PlanStatus {
  const p = Number(price);
  const empty: PlanStatus = { id: 'NO_PLAN', label: 'ยังไม่มีแผน', plain: 'ตอนนี้ยังไม่มีจุดเข้าที่ได้เปรียบ แนะนำรอ', tone: 'muted', distEntry: null, distSl: null, distTp1: null, distTp2: null };
  if (plan.side === 'WAIT' || plan.entryLow === null || plan.entryHigh === null || plan.sl === null || !Number.isFinite(p) || p <= 0) return empty;

  const isSell = plan.side === 'SELL';
  const dir = isSell ? -1 : 1;
  const inv = plan.invalidation ?? plan.sl;
  const [tp1, tp2] = plan.tps;
  const distEntry = p > plan.entryHigh ? p - plan.entryHigh : p < plan.entryLow ? p - plan.entryLow : 0;
  const base = { distEntry, distSl: p - plan.sl, distTp1: tp1 !== undefined ? tp1 - p : null, distTp2: tp2 !== undefined ? tp2 - p : null };

  const beyondInv = isSell ? p >= inv : p <= inv;
  if (beyondInv) {
    return { ...base, id: 'INVALIDATED', label: 'แผนถูกยกเลิก', plain: 'ราคาทะลุจุดเปลี่ยนหน้าแล้ว แผนเดิมใช้ไม่ได้ ห้ามเข้าตามแผนนี้ รอแผนใหม่', tone: 'red' };
  }
  if (tp2 !== undefined && (isSell ? p <= tp2 : p >= tp2)) {
    return { ...base, id: 'TP2_HIT', label: 'ถึงเป้า TP2', plain: 'ราคาไปถึงเป้าไกลของแผนแล้ว ใครถือตามแผนควรเก็บกำไร', tone: 'green' };
  }
  if (tp1 !== undefined && (isSell ? p <= tp1 : p >= tp1)) {
    return { ...base, id: 'TP1_HIT', label: 'ถึงเป้า TP1', plain: 'ราคาไปถึงเป้าแรกแล้ว แบ่งเก็บกำไรและเลื่อนจุดตัดขาดทุนมาบังหน้าทุน', tone: 'green' };
  }
  if (p >= plan.entryLow && p <= plan.entryHigh) {
    return { ...base, id: 'IN_ZONE', label: 'อยู่ในโซนเข้า', plain: 'ราคาอยู่ในโซนที่แผนอนุญาตให้เข้า รอแท่งยืนยันก่อนกดเข้า', tone: 'gold' };
  }
  // SELL waits for a bounce UP into the zone; BUY waits for a dip DOWN into it.
  // Price already beyond the zone (but not yet cancelled) means the planned entry price is gone.
  const passedZone = isSell ? p > plan.entryHigh : p < plan.entryLow;
  if (passedZone) {
    return { ...base, id: 'MISSED', label: 'เลยโซนเข้าแล้ว', plain: 'ราคาวิ่งผ่านโซนเข้าไปแล้ว อย่าไล่ตาม รอรอบกลับมาทดสอบใหม่', tone: 'blue' };
  }
  void dir;
  return { ...base, id: 'WAIT_ZONE', label: 'รอเข้าโซน', plain: 'ราคายังไม่ถึงโซนเข้า รอให้ราคาวิ่งมาที่โซนก่อน อย่าเข้าก่อน', tone: 'muted' };
}

/** Marker positions (0-100) for the radar bar. */
export function radarScale(plan: TradePlan, price: number | undefined | null) {
  if (plan.entryLow === null || plan.entryHigh === null || plan.sl === null) return null;
  const pts = [plan.entryLow, plan.entryHigh, plan.sl, ...plan.tps, plan.invalidation ?? plan.sl];
  const p = Number(price);
  if (Number.isFinite(p) && p > 0) pts.push(p);
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const pad = Math.max((hi - lo) * 0.08, 1);
  const min = lo - pad;
  const max = hi + pad;
  const pos = (v: number) => ((v - min) / (max - min)) * 100;
  return { min, max, pos };
}
