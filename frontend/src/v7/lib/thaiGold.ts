// Thai 96.5% gold: fair value vs association announcement, next-announcement predictor,
// portfolio simulator and What-If news shock. Pure functions (estimates, not official prices).

import { clamp, num } from './format';

/** 15.244 g per baht-weight / 31.1035 g per oz * 0.965 purity. */
export const BAHT_FACTOR = 0.47295;
/** Association announces in 50-baht steps. */
export const STEP = 50;
/** Typical structural spread of the association sell price above the pure formula (assumption, tunable). */
export const TYPICAL_PREMIUM = 80;
/** Rough gold reaction per +1% move in the dollar index, in USD/oz (assumption used by the simulator). */
export const DXY_BETA_USD_PER_PCT = -35;

export interface ThaiQuote {
  buy: number;
  sell: number;
  updateText: string;
}

export function readThaiQuote(thaiGold: any): ThaiQuote | null {
  const sell = num(thaiGold?.bar_sell);
  const buy = num(thaiGold?.bar_buy);
  if (!Number.isFinite(sell) || sell < 10000) return null;
  return {
    sell,
    buy: Number.isFinite(buy) && buy > 10000 ? buy : sell - 200,
    updateText: [thaiGold?.update_date, thaiGold?.update_time].filter(Boolean).join(' · '),
  };
}

export const theoretical = (spot: number, usdthb: number) => spot * usdthb * BAHT_FACTOR;

export interface FairValue {
  fairSell: number;
  fairBuy: number;
  announcedSell: number;
  announcedBuy: number;
  /** fair - announced (positive = announcement is below fair value). */
  gap: number;
  verdict: 'ABOVE_FAIR' | 'BELOW_FAIR' | 'AT_FAIR';
  verdictPlain: string;
  predictedMove: number;
  moveProbPct: number;
  direction: 'UP' | 'DOWN' | 'HOLD';
  predictionPlain: string;
}

export function computeFairValue(spot: number, usdthb: number, q: ThaiQuote): FairValue {
  const fairSell = Math.round(theoretical(spot, usdthb) + TYPICAL_PREMIUM);
  const gap = fairSell - q.sell;
  const absGap = Math.abs(gap);
  const verdict: FairValue['verdict'] = absGap < 25 ? 'AT_FAIR' : gap > 0 ? 'BELOW_FAIR' : 'ABOVE_FAIR';
  const steps = Math.round(absGap / STEP);
  const predictedMove = absGap < 30 ? 0 : Math.max(1, steps) * STEP * (gap > 0 ? 1 : -1);
  const moveProbPct = Math.round(clamp(100 / (1 + Math.exp(-(absGap - 35) / 15)), 4, 96));
  const direction: FairValue['direction'] = predictedMove === 0 ? 'HOLD' : predictedMove > 0 ? 'UP' : 'DOWN';

  const verdictPlain =
    verdict === 'AT_FAIR'
      ? 'ราคาสมาคมฯ ตรงกับราคาแฟร์พอดี ไม่แพงไม่ถูกเกินไป'
      : verdict === 'BELOW_FAIR'
        ? `ราคาสมาคมฯ ถูกกว่าราคาแฟร์ประมาณ ${Math.round(absGap).toLocaleString()} บาท`
        : `ราคาสมาคมฯ แพงกว่าราคาแฟร์ประมาณ ${Math.round(absGap).toLocaleString()} บาท`;
  const predictionPlain =
    direction === 'HOLD'
      ? 'รอบถัดไปมีโอกาสสูงที่สมาคมฯ จะประกาศคงราคา'
      : `รอบถัดไปมีโอกาสราว ${moveProbPct}% ที่สมาคมฯ จะประกาศ${direction === 'UP' ? 'ขึ้น' : 'ลง'}ประมาณ ${Math.abs(predictedMove)} บาท`;
  return { fairSell, fairBuy: fairSell - 200, announcedSell: q.sell, announcedBuy: q.buy, gap, verdict, verdictPlain, predictedMove, moveProbPct, direction, predictionPlain };
}

export interface PortfolioInput {
  baht: number;
  costPerBaht: number;
}

export function simulatePortfolio(inp: PortfolioInput, q: ThaiQuote, nextMove = 0) {
  const w = Math.max(0, inp.baht);
  const invested = w * inp.costPerBaht;
  const valueNow = w * q.buy;
  const valueNext = w * (q.buy + nextMove);
  return {
    invested,
    valueNow,
    pnlNow: valueNow - invested,
    pnlPctNow: invested > 0 ? ((valueNow - invested) / invested) * 100 : 0,
    valueNext,
    pnlNext: valueNext - invested,
    breakevenBuy: inp.costPerBaht,
    gapToBreakeven: inp.costPerBaht - q.buy,
  };
}

export interface ShockInput {
  dXau: number;
  dDxyPct: number;
  dUsdthb: number;
}

export function simulateShock(spot: number, usdthb: number, q: ThaiQuote | null, s: ShockInput, portfolio?: PortfolioInput) {
  const xauAfter = spot + s.dXau + DXY_BETA_USD_PER_PCT * s.dDxyPct;
  const thbAfter = usdthb + s.dUsdthb;
  const dTheo = theoretical(xauAfter, thbAfter) - theoretical(spot, usdthb);
  const thaiMove = Math.round(dTheo / STEP) * STEP; // association rounds to 50-baht steps
  const out: any = {
    xauAfter,
    thbAfter,
    thaiDeltaExact: dTheo,
    thaiMove,
    thaiBuyAfter: q ? q.buy + thaiMove : null,
    thaiSellAfter: q ? q.sell + thaiMove : null,
  };
  if (q && portfolio) {
    const before = simulatePortfolio(portfolio, q, 0);
    const after = simulatePortfolio(portfolio, q, thaiMove);
    out.portfolioDelta = after.valueNext - before.valueNow;
    out.pnlAfter = after.pnlNext;
  }
  return out;
}

export const SHOCK_PRESETS: { id: string; label: string; plain: string; s: ShockInput }[] = [
  { id: 'nfp-weak', label: 'ตัวเลขจ้างงานแย่กว่าคาด', plain: 'ดอลลาร์อ่อน บาทแข็ง ทองโลกพุ่ง', s: { dXau: 30, dDxyPct: -0.6, dUsdthb: -0.15 } },
  { id: 'cpi-hot', label: 'เงินเฟ้อร้อนกว่าคาด', plain: 'ดอลลาร์แข็ง บาทอ่อน ทองโลกร่วง', s: { dXau: -25, dDxyPct: 0.5, dUsdthb: 0.2 } },
  { id: 'risk-off', label: 'ข่าวหนีความเสี่ยง', plain: 'คนแห่ซื้อทองหลบภัย ดอลลาร์แข็งเล็กน้อย', s: { dXau: 40, dDxyPct: 0.2, dUsdthb: 0.1 } },
  { id: 'calm', label: 'ตลาดนิ่ง', plain: 'ไม่มีแรงกระแทก ราคาไม่เปลี่ยน', s: { dXau: 0, dDxyPct: 0, dUsdthb: 0 } },
];
