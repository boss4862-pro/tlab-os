// Ask Boss AI — answers grounded on LIVE TLAB data (plans, Thai gold, lot size, stuck positions, zones, news).
// Deterministic and member-safe: no source names, no raw contract data, no investment advice.

import { loadFeed, type LiquidityPayload } from '../data';
import { resolveBias } from './bias';
import { computeFairValue, readThaiQuote, theoretical, BAHT_FACTOR } from './thaiGold';
import { buildPlans, evaluatePlan, type TradePlan } from './plan';
import { computeMacroBias } from './macroBias';
import { countdownTh, fmt0, fmt2, fmtInt, fmtSigned, num, round } from './format';
import { sanitizeForMembers } from '../../memberSafe';

export const LINE_CTA = 'https://lin.ee/S8m3XSx';
export const DISCLAIMER = 'บทวิเคราะห์นี้จัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน';

export interface AskContext {
  termData: any;
  price?: number;
  quote?: any;
}

interface Ground {
  intel: any;
  price?: number;
  usdthb?: number;
  thaiGold: any;
  nextNews: any;
  /** Set when the price shown is the last synced value, not a live tick. */
  staleNote: string;
  macro: ReturnType<typeof computeMacroBias> | null;
}

function ground(ctx: AskContext): Ground {
  const gm = ctx.termData?.global_macro;
  const q = ctx.quote;
  const dxy = q?.dxy ?? gm?.dxy;
  const us10y = q?.us10y ?? gm?.us10y;
  return {
    intel: ctx.termData?.morning_intel,
    price: Number(ctx.price ?? q?.price ?? ctx.termData?.market?.price) || undefined,
    usdthb: round(q?.usdthb ?? gm?.usdthb, 2),
    thaiGold: q?.thai_gold ?? gm?.thai_gold,
    nextNews: ctx.termData?.next_high_impact,
    staleNote: q?.stale ? `หมายเหตุ: ${q.source}` : '',
    macro: dxy || us10y ? computeMacroBias(dxy, us10y, q?.vix ?? gm?.vix, q?.silver ?? gm?.silver) : null,
  };
}

const SIDE_TH: Record<string, string> = { BUY: 'ซื้อ', SELL: 'ขาย', WAIT: 'รอ' };

function planLine(p: TradePlan, price?: number): string {
  if (p.side === 'WAIT' || p.entryLow === null || p.entryHigh === null || p.sl === null) {
    return `${p.title} (${p.frame}): ตอนนี้ยังไม่มีจุดเข้าที่ได้เปรียบ แนะนำรอ — ${p.invalidationNote}`;
  }
  const st = evaluatePlan(p, price);
  const tps = p.tps.map((t, i) => `เป้า ${i + 1}: ${fmt2(t)}`).join(' · ');
  return [
    `${p.title} (${p.frame}) ฝั่ง${SIDE_TH[p.side]}`,
    `โซนเข้า ${fmt2(p.entryLow)}–${fmt2(p.entryHigh)} · จุดยอมถอย ${fmt2(p.sl)} · ${tps}`,
    `สถานะตอนนี้: ${st.label} — ${st.plain}`,
    `จุดเปลี่ยนหน้า: ${p.invalidationNote}`,
  ].join('\n');
}

export function planAnswer(g: Ground, which: 'both' | 'short' | 'swing' = 'both'): string {
  const plans = buildPlans(g.intel, g.price);
  const parts: string[] = [];
  if (g.price) parts.push(`ทองโลกล่าสุด $${fmt2(g.price)}`);
  if (g.staleNote) parts.push(g.staleNote);
  if (which !== 'swing') parts.push(planLine(plans.short, g.price));
  if (which !== 'short') parts.push(planLine(plans.swing, g.price));
  if (plans.stale) parts.push('หมายเหตุ: แผนเช้าเป็นของรอบวันก่อน กำลังรออัปเดตรอบล่าสุด');
  return parts.join('\n\n');
}

export function thaiAnswer(g: Ground): string {
  const q = readThaiQuote(g.thaiGold);
  if (!q || !g.price || !g.usdthb) return 'ตอนนี้ยังไม่ได้รับราคาทองไทยล่าสุด ลองกดรีเฟรชแล้วถามใหม่อีกครั้งครับ';
  const fv = computeFairValue(g.price, g.usdthb, q);
  return [
    `ทองแท่ง 96.5% สมาคมฯ ล่าสุด รับซื้อ ${fmtInt(q.buy)} / ขายออก ${fmtInt(q.sell)} บาท ${q.updateText ? `(${q.updateText})` : ''}`,
    g.staleNote,
    `ราคาแฟร์ล่าสุดประมาณ ${fmtInt(fv.fairSell)} บาท (คำนวณจากทองโลก $${fmt2(g.price)} และค่าเงิน ${fmt2(g.usdthb)} บาท/ดอลลาร์)`,
    fv.verdictPlain,
    fv.predictionPlain,
    'ราคาแฟร์เป็นการประมาณ ไม่ใช่ราคาทางการของสมาคมฯ',
  ].filter(Boolean).join('\n');
}

export function stuckAnswer(g: Ground, q: string): string {
  const nums = (q.replace(/,/g, '').match(/\d+(?:\.\d+)?/g) || []).map(Number);
  const cost = nums.find((n) => n >= 20000 && n <= 200000);
  const baht = nums.find((n) => n > 0 && n < 1000 && n !== cost);
  const tq = readThaiQuote(g.thaiGold);
  if (!tq || !cost) {
    return 'บอกต้นทุนต่อบาททองและจำนวนที่ถือหน่อยครับ เช่น "ติดดอยทองแท่ง 60,000 อยู่ 10 บาท" แล้วผมจะคำนวณจุดคืนทุนและทางเลือกให้จากราคาล่าสุดครับ';
  }
  const w = baht ?? 1;
  const gap = cost - tq.buy; // per baht-weight, vs the price the shop buys back at
  const pnl = (tq.buy - cost) * w;
  const thb = g.usdthb && g.usdthb > 20 ? g.usdthb : 0;
  const usdMove = gap > 0 && thb ? gap / (thb * BAHT_FACTOR) : 0;
  const lines = [
    `ถือ ${fmt2(w)} บาททอง ต้นทุน ${fmtInt(cost)} บาท/บาททอง · ราคารับซื้อตอนนี้ ${fmtInt(tq.buy)}`,
    `กำไร/ขาดทุนตอนนี้ ${fmtSigned(pnl)} บาท (${fmtSigned((tq.buy - cost) / cost * 100, 1)}%)`,
  ];
  if (gap > 0) {
    lines.push(`จุดคืนทุน: ราคารับซื้อต้องขึ้นอีก ${fmtInt(gap)} บาท${usdMove ? ` ซึ่งเทียบเท่าทองโลกต้องขึ้นประมาณ $${fmt2(usdMove)} (ถ้าค่าเงินคงที่)` : ''}`);
    const n = Math.max(1, Math.round(w));
    const avg = (cost * w + tq.sell * n) / (w + n);
    lines.push(`ทางเลือกที่ 1 ถือต่อ: ไม่ต้องทำอะไร แต่ต้องรับความเสี่ยงราคาลงต่อ`);
    lines.push(`ทางเลือกที่ 2 ทยอยซื้อเพิ่ม: ถ้าซื้อเพิ่ม ${n} บาททองที่ราคาขายออก ${fmtInt(tq.sell)} ต้นทุนเฉลี่ยจะเหลือ ${fmtInt(avg)} (จุดคืนทุนขยับใกล้ราคาตลาดขึ้น แต่ทุนที่เสี่ยงก็เพิ่มเท่าตัว)`);
    lines.push('ทางเลือกที่ 3 ตัดขาดทุนบางส่วน: ลดขนาดพอร์ตให้อยู่ในระดับที่นอนหลับได้ แล้วรอจังหวะใหม่');
    lines.push('กฎวินัย: ห้ามซื้อเพิ่มด้วยเงินที่จำเป็นต้องใช้ และกำหนดวงเงินสูงสุดที่ยอมเสียล่วงหน้าเสมอ');
  } else {
    lines.push('ตอนนี้ราคารับซื้อสูงกว่าต้นทุนแล้ว คุณสามารถวางแผนทยอยขายบางส่วนหรือเลื่อนจุดยอมถอยขึ้นมาบังหน้าทุนได้');
  }
  return lines.join('\n');
}

export async function zonesAnswer(g: Ground): Promise<string> {
  const r = await loadFeed<LiquidityPayload>('liquidity_map.json');
  if (!r) return 'ยังโหลดแผนที่สภาพคล่องไม่ได้ในตอนนี้ ลองใหม่อีกครั้งครับ';
  const d = r.data;
  const spot = g.price ?? d.spot;
  const zones = [...d.zones].sort((a, b) => Math.abs(a.mid - spot) - Math.abs(b.mid - spot)).slice(0, 4);
  return [
    `ราคาอ้างอิง ${fmt2(spot)} · ${d.reading_th}`,
    ...zones.map((z) => `• ${z.kind_th} ${fmt0(z.low)}–${fmt0(z.high)} (${fmtSigned(z.mid - spot, 1)} จากราคาอ้างอิง): ${z.explain_th}`),
    `แหล่งข้อมูล: ${d.badge} · ${d.badge_note_th}`,
  ].join('\n');
}

export function newsAnswer(g: Ground): string {
  const e = g.nextNews;
  if (!e) return 'ตอนนี้ยังไม่มีข่าวแรงที่กระทบทองในช่วงใกล้ๆ ครับ';
  const pb = sanitizeForMembers(String(e.gold_playbook?.playbook || ''));
  return [
    `ข่าวแรงถัดไป: ${e.country} ${e.title} · ${e.thai_date} ${e.thai_time} (${countdownTh(Number(e.minutes_until))})`,
    `ตัวเลขคาด ${e.forecast} · ก่อนหน้า ${e.previous}`,
    pb ? `แนวรับมือ: ${pb}` : '',
  ].filter(Boolean).join('\n');
}

export function overviewAnswer(g: Ground): string {
  const b = resolveBias(g.intel);
  const plans = buildPlans(g.intel, g.price);
  const st = evaluatePlan(plans.short, g.price);
  return [
    g.price ? `ทองโลก $${fmt2(g.price)}` : '',
    `น้ำหนักทิศทางวันนี้: ฝั่งขึ้น ${b.up}% / ฝั่งลง ${b.down}%`,
    g.macro ? `มหภาค: ${g.macro.verdict_th}` : '',
    `แผนสั้น: ${SIDE_TH[plans.short.side]} — ${st.label}`,
    g.nextNews ? `ข่าวถัดไป: ${g.nextNews.country} ${g.nextNews.title} (${countdownTh(Number(g.nextNews.minutes_until))})` : '',
  ].filter(Boolean).join('\n');
}

/** Returns null when the question is not covered (caller then uses the general engine). */
export async function groundedAnswer(question: string, ctx: AskContext): Promise<{ text: string; intent: string } | null> {
  const q = question.trim();
  const low = q.toLowerCase();
  const g = ground(ctx);
  const has = (re: RegExp) => re.test(low) || re.test(q);

  if (has(/ติดดอย|ติดลบ|ขาดทุน.*ทอง|ถัวเฉลี่ย|ต้นทุน.*บาท|เฉลี่ยต้นทุน|คืนทุน/)) return { text: stuckAnswer(g, q), intent: 'stuck' };
  if (has(/ทองไทย|ทองแท่ง|สมาคม|96\.5|บาททอง|ราคาแฟร์|ทองรูปพรรณ/)) return { text: thaiAnswer(g), intent: 'thai' };
  if (has(/ถือรอบ|swing|h4|d1|รายวัน.*แผน|แผน.*ยาว/)) return { text: planAnswer(g, 'swing'), intent: 'swing' };
  if (has(/แผนสั้น|ระยะสั้น|intraday|เล่นสั้น|h1|m15/)) return { text: planAnswer(g, 'short'), intent: 'short' };
  if (has(/แผน|plan|โซนเข้า|จุดเข้า|เป้า|tp1|ยกเลิกแผน|เปลี่ยนหน้า/)) return { text: planAnswer(g, 'both'), intent: 'plan' };
  if (has(/โซน|แนวรับ|แนวต้าน|สภาพคล่อง|กับดัก|stop hunt|แม่เหล็ก/)) return { text: await zonesAnswer(g), intent: 'zones' };
  if (has(/ข่าว|nfp|cpi|fomc|ปฏิทิน|adp|pce/)) return { text: newsAnswer(g), intent: 'news' };
  if (has(/ภาพรวม|วันนี้|ทิศทาง|ขึ้นหรือลง|ควร(ซื้อ|ขาย)|สรุป/)) return { text: overviewAnswer(g), intent: 'overview' };
  return null;
}

export function buildShareCard(ctx: AskContext): string {
  const g = ground(ctx);
  const b = resolveBias(g.intel);
  const plans = buildPlans(g.intel, g.price);
  const tq = readThaiQuote(g.thaiGold);
  const fv = tq && g.price && g.usdthb ? computeFairValue(g.price, g.usdthb, tq) : null;
  const dateTh = new Date().toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', year: 'numeric' });
  const short = evaluatePlan(plans.short, g.price);
  const swing = evaluatePlan(plans.swing, g.price);
  const lines = [
    `Trade Like a Boss · สรุปทองวันนี้ (${dateTh})`,
    ...(g.staleNote ? [g.staleNote] : []),
    `ทองโลก ${g.price ? `$${fmt2(g.price)}` : '—'}${tq ? ` | ทองแท่งไทยสมาคมฯ ขายออก ${fmtInt(tq.sell)} บาท` : ''}${fv ? ` (ราคาแฟร์ประมาณ ${fmtInt(fv.fairSell)})` : ''}`,
    `น้ำหนักทิศทาง: ฝั่งขึ้น ${b.up}% / ฝั่งลง ${b.down}%`,
    `แผนสั้น: ${SIDE_TH[plans.short.side]} · ${short.label}`,
    `แผนถือรอบ: ${SIDE_TH[plans.swing.side]} · ${swing.label}`,
    g.nextNews ? `ข่าวแรงถัดไป: ${g.nextNews.country} ${g.nextNews.title} (${countdownTh(Number(g.nextNews.minutes_until))})` : '',
    fv ? fv.predictionPlain : '',
    '',
    DISCLAIMER,
    `หากมีข้อสงสัย สอบถามบอสโดยตรงทาง LINE OA: ${LINE_CTA}`,
  ];
  return lines.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}

export { theoretical, num };
