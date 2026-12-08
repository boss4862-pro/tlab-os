import { unveil } from './lib/veil';
// Trade Like a Boss — Adaptive v3.08 Strategy Engine, Compliance Content Studio & Cloud Dispatch
// Mirrors TLAB_MT5_Alert_Bridge_v3.08.mq5 (4 regimes + playbooks + PLAN|/SWITCH| protocol).
// Levels come only from live candles (liquidity highs/lows, VWAP, Asia range). With no live price there is no plan.

import { getEcosystemConfig } from './cloudFallback';

export type TlabRegime = 'REGIME_TREND' | 'REGIME_SIDEWAYS' | 'REGIME_TRANSITION' | 'REGIME_SHOCK';

export interface TlabPlaybookCard {
  id: string;
  code: string;
  name_th: string;
  active_now: boolean;
  side: 'Buy' | 'Sell';
  confirm_mode: 'LIMIT' | 'H1_CONFIRM' | 'PINBAR_STRONG' | 'MARKET';
  zone_low: number;
  zone_high: number;
  sl: number;
  tp1: number;
  tp2: number;
  tp3: number;
  be_points: number;
  risk_mult: number;
  rr_tp1: number;
  rationale_th: string;
  v308_pipe_line: string;
}

export interface TlabStrategySuite {
  regime: TlabRegime;
  regime_label_th: string;
  regime_advice_th: string;
  bull_weight_pct: number;
  bear_weight_pct: number;
  invalidation_price: number;
  anti_chase_blocked: boolean;
  h1_atr: number;
  adx_h1: number | null;
  day_range_atr: number | null;
  playbooks: TlabPlaybookCard[];
  switch_rule_line: string;
}

const positive = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** The live XAUUSD price, or null when only a stale or missing value is available. */
function liveSpotOf(termData: any, livePrice?: number, liveQuote?: any): number | null {
  if (liveQuote) return liveQuote.stale ? null : positive(liveQuote.price ?? livePrice);
  if (termData?.market?.stale) return null;
  return positive(livePrice ?? termData?.market?.price);
}

export function buildTlabV308Strategies(termData: any, livePrice?: number, liveQuote?: any): TlabStrategySuite | null {
  const smc = termData?.smc;
  if (!smc || !termData?.market || termData.market.symbol !== 'XAUUSD') return null;

  const spot = liveSpotOf(termData, livePrice, liveQuote);
  const gm = termData.global_macro;
  const h1Raw = positive(gm?.spot_atr_h1) ?? positive(Number(smc.atr14) * 1.8);
  const bsl = positive(smc.smc?.bsl);
  const ssl = positive(smc.smc?.ssl);
  const vwap = positive(smc.vwap);
  if (!spot || !h1Raw || !bsl || !ssl || !vwap) return null;

  const adr = termData.adr;
  const asia = termData.asia_range;
  const candles = termData.market.candles || [];
  const lastBar = candles[candles.length - 1];
  const lastBarRange = lastBar ? Math.abs(lastBar.high - lastBar.low) : 0;

  const h1Atr = Math.max(4.0, h1Raw);
  const adxH1 = positive(gm?.spot_adx_h1);
  const dayRange = positive(adr?.today_range_usd);
  const dayRangeAtr = dayRange ? +(dayRange / h1Atr).toFixed(2) : null;
  const antiChaseBlocked = lastBarRange > 2.6 * h1Atr;
  const slope = Math.abs(smc.channel?.slope_pips_per_bar || 0);

  // 1) Market regime (the 4-regime model of the v3.08 EA)
  let regime: TlabRegime = 'REGIME_TRANSITION';
  let regime_label_th = 'REGIME_TRANSITION (เปลี่ยนโครงสร้าง — เน้น Reclaim / Switch)';
  let regime_advice_th = 'ราคาอยู่ช่วงเปลี่ยนเฟส เน้น PB_RECLAIM กวาดสภาพคล่อง หรือรอ Breakout Switch Phase 2';

  if (termData.in_news_blackout || (dayRangeAtr ?? 0) >= 3.2 || Number(gm?.vix?.price) >= 28) {
    regime = 'REGIME_SHOCK';
    regime_label_th = 'REGIME_SHOCK (ผันผวนแรง / ข่าวสำคัญ — ลด Risk & รอ H1 Confirm)';
    regime_advice_th = 'ตลาดผันผวนสูงกว่าปกติ บังคับ H1_CONFIRM ลด Risk Mult เหลือ 0.65× และเปิด Anti-Chase 2.6× ATR';
  } else if (adxH1 ? adxH1 >= 24 && slope >= 8 : slope >= 15) {
    regime = 'REGIME_TREND';
    regime_label_th = 'REGIME_TREND (เทรนด์ชัด — เปิด PB_TREND + PB_SWITCH)';
    regime_advice_th = 'โมเมนตัมและโครงสร้างไปทางเดียวกัน โฟกัสย่อตัวเข้าโซน FVG/EMA (PB_TREND) หรือ Breakout Retest';
  } else if (slope < 8 && (!adxH1 || adxH1 < 22)) {
    regime = 'REGIME_SIDEWAYS';
    regime_label_th = 'REGIME_SIDEWAYS (ไซด์เวย์ในกรอบสภาพคล่อง — เปิด PB_RANGE + PB_M15)';
    regime_advice_th = 'ราคาแกว่งในกรอบ เล่นกลับตัวที่ขอบสภาพคล่องบน/ล่าง และจังหวะกวาด Asia High/Low';
  }

  // 2) Weighted directional bias with an invalidation level
  const isTrendBull = smc.trend === 'BULLISH';
  let bullScore = 50;
  bullScore += isTrendBull ? 14 : -14;
  const macroBias = liveQuote?.macro_bias ?? gm?.macro_bias ?? 'NEUTRAL';
  if (macroBias === 'BULLISH') bullScore += 10;
  else if (macroBias === 'BEARISH') bullScore -= 10;
  bullScore += spot >= vwap ? 6 : -6;
  if (smc.rsi14_now > 55 && smc.rsi14_now < 72) bullScore += 5;
  else if (smc.rsi14_now < 45 && smc.rsi14_now > 28) bullScore -= 5;
  const bull_weight_pct = Math.max(20, Math.min(82, Math.round(bullScore)));
  const bear_weight_pct = 100 - bull_weight_pct;

  const asiaHigh = positive(asia?.high);
  const asiaLow = positive(asia?.low);

  const primarySide: 'Buy' | 'Sell' = bull_weight_pct >= 50 ? 'Buy' : 'Sell';
  const invalidation_price = +(primarySide === 'Buy' ? Math.min(ssl - 4, spot - h1Atr * 1.6) : Math.max(bsl + 4, spot + h1Atr * 1.6)).toFixed(2);

  const expUnix = Math.floor(Date.now() / 1000) + 18 * 3600;
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });

  const mkPipe = (
    name: string,
    side: 'Buy' | 'Sell',
    zLow: number,
    zHigh: number,
    sl: number,
    tp1: number,
    tp2: number,
    tp3: number,
    bePts: number,
    riskMult: number,
    confirmMode: string,
    align: string,
    tags: string
  ) =>
    `PLAN|${name}|${side}|${zLow.toFixed(2)}|${zHigh.toFixed(2)}|${sl.toFixed(2)}|${tp1.toFixed(2)}|${tp2.toFixed(2)}|${tp3.toFixed(2)}|${bePts.toFixed(1)}|Pending|${expUnix}||${riskMult.toFixed(2)}|${confirmMode}|${align}|${tags}`;

  const riskMultBase = regime === 'REGIME_SHOCK' ? 0.65 : 1.0;

  // Enforce strict monotonic TP ordering (Buy: TP1 < TP2 < TP3, Sell: TP1 > TP2 > TP3)
  const sortTps = (side: 'Buy' | 'Sell', a: number, b: number, c: number): [number, number, number] => {
    const arr = [a, b, c].sort((x, y) => (side === 'Buy' ? x - y : y - x));
    const step = Math.max(4, h1Atr * 0.45);
    const t1 = +arr[0].toFixed(2);
    const t2 = +(side === 'Buy' ? Math.max(arr[1], t1 + step) : Math.min(arr[1], t1 - step)).toFixed(2);
    const t3 = +(side === 'Buy' ? Math.max(arr[2], t2 + step) : Math.min(arr[2], t2 - step)).toFixed(2);
    return [t1, t2, t3];
  };

  // PB 1: PB_TREND (H1/H4 trend pullback + FVG)
  const trZLow = +(primarySide === 'Buy' ? spot - h1Atr * 0.9 : spot + h1Atr * 0.45).toFixed(2);
  const trZHigh = +(primarySide === 'Buy' ? spot - h1Atr * 0.35 : spot + h1Atr * 0.95).toFixed(2);
  const trMid = (trZLow + trZHigh) / 2;
  const trSl = +(primarySide === 'Buy' ? trZLow - h1Atr * 0.9 : trZHigh + h1Atr * 0.9).toFixed(2);
  const trRisk = Math.max(6, Math.abs(trMid - trSl));
  const [trTp1, trTp2, trTp3] = sortTps(
    primarySide,
    +(primarySide === 'Buy' ? trMid + trRisk * 1.5 : trMid - trRisk * 1.5).toFixed(2),
    +(primarySide === 'Buy' ? trMid + trRisk * 2.4 : trMid - trRisk * 2.4).toFixed(2),
    +(primarySide === 'Buy' ? Math.max(trMid + trRisk * 3.4, bsl - 2) : Math.min(trMid - trRisk * 3.4, ssl + 2)).toFixed(2)
  );

  // PB 2: PB_RANGE (liquidity-edge mean reversion — PINBAR_STRONG)
  const rngSide: 'Buy' | 'Sell' = Math.abs(bsl - spot) < Math.abs(spot - ssl) ? 'Sell' : 'Buy';
  const rngZLow = +(rngSide === 'Sell' ? bsl - 5 : ssl - 4).toFixed(2);
  const rngZHigh = +(rngSide === 'Sell' ? bsl + 4 : ssl + 5).toFixed(2);
  const rngMid = (rngZLow + rngZHigh) / 2;
  const rngSl = +(rngSide === 'Sell' ? rngZHigh + 9 : rngZLow - 9).toFixed(2);
  const rngRisk = Math.max(8, Math.abs(rngMid - rngSl));
  const [rngTp1, rngTp2, rngTp3] = sortTps(
    rngSide,
    +(rngSide === 'Sell' ? rngMid - rngRisk * 1.2 : rngMid + rngRisk * 1.2).toFixed(2),
    +(rngSide === 'Sell' ? Math.min(rngMid - rngRisk * 2.0, vwap) : Math.max(rngMid + rngRisk * 2.0, vwap)).toFixed(2),
    +(rngSide === 'Sell' ? ssl + 4 : bsl - 4).toFixed(2)
  );

  // PB 4: PB_RECLAIM (liquidity sweep and VWAP reclaim)
  const recSide: 'Buy' | 'Sell' = primarySide;
  const recZLow = +(vwap - 4).toFixed(2);
  const recZHigh = +(vwap + 4).toFixed(2);
  const recSl = +(recSide === 'Buy' ? recZLow - 9.5 : recZHigh + 9.5).toFixed(2);
  const recRisk = Math.max(8, Math.abs(vwap - recSl));
  const [recTp1, recTp2, recTp3] = sortTps(
    recSide,
    +(recSide === 'Buy' ? vwap + recRisk * 1.6 : vwap - recRisk * 1.6).toFixed(2),
    +(recSide === 'Buy' ? bsl : ssl).toFixed(2),
    +(recSide === 'Buy' ? bsl + 18 : ssl - 18).toFixed(2)
  );

  // PB 5: PB_SWITCH (breakout switch phase 2 — LIMIT if the bar range <= 1.6*ATR, else H1_CONFIRM)
  const swTrigger = +(primarySide === 'Buy' ? bsl + 3 : ssl - 3).toFixed(2);
  const swMode: 'LIMIT' | 'H1_CONFIRM' = lastBarRange <= 1.6 * h1Atr ? 'LIMIT' : 'H1_CONFIRM';
  const swZLow = +(swTrigger - 3.5).toFixed(2);
  const swZHigh = +(swTrigger + 3.5).toFixed(2);
  const swSl = +(primarySide === 'Buy' ? swZLow - 11 : swZHigh + 11).toFixed(2);
  const swTp1 = +(primarySide === 'Buy' ? swTrigger + 16 : swTrigger - 16).toFixed(2);
  const swTp2 = +(primarySide === 'Buy' ? swTrigger + 28 : swTrigger - 28).toFixed(2);
  const swTp3 = +(primarySide === 'Buy' ? swTrigger + 42 : swTrigger - 42).toFixed(2);

  const switch_rule_line = `SWITCH|TLAB-Switch-${todayStr}|${primarySide === 'Buy' ? 'CLOSE_ABOVE' : 'CLOSE_BELOW'}|${swTrigger.toFixed(2)}|${primarySide === 'Buy' ? 'Sell' : 'Buy'}|${primarySide}|${swZLow.toFixed(2)}|${swZHigh.toFixed(2)}|${swSl.toFixed(2)}|${swTp1.toFixed(2)}|${swTp2.toFixed(2)}|${swTp3.toFixed(2)}|14.0|${todayStr} 23:30|${expUnix}|${swMode}|1.60`;

  const playbooks: TlabPlaybookCard[] = [
    {
      id: 'pb_trend',
      code: 'PB_TREND',
      name_th: 'Trend Pullback (H1/H4)',
      active_now: regime === 'REGIME_TREND' && !antiChaseBlocked,
      side: primarySide,
      confirm_mode: 'H1_CONFIRM',
      zone_low: trZLow,
      zone_high: trZHigh,
      sl: trSl,
      tp1: trTp1,
      tp2: trTp2,
      tp3: trTp3,
      be_points: 14.0,
      risk_mult: riskMultBase,
      rr_tp1: 1.5,
      rationale_th: `ตามโครงสร้างหลัก (${smc.trend}) รอราคาถอยเข้าโซน EMA20/FVG แล้วยืนยันปิดแท่ง H1 (Body ≥ 0.15×ATR)`,
      v308_pipe_line: mkPipe(`TLAB-Trend-${todayStr}`, primarySide, trZLow, trZHigh, trSl, trTp1, trTp2, trTp3, 14, riskMultBase, 'H1_CONFIRM', 'WITH_TREND', 'TREND,FVG'),
    },
    {
      id: 'pb_range',
      code: 'PB_RANGE',
      name_th: 'Liquidity Edge Fade (Mean-Reversion Scalp)',
      active_now: regime === 'REGIME_SIDEWAYS',
      side: rngSide,
      confirm_mode: 'PINBAR_STRONG',
      zone_low: rngZLow,
      zone_high: rngZHigh,
      sl: rngSl,
      tp1: rngTp1,
      tp2: rngTp2,
      tp3: rngTp3,
      be_points: 10.0,
      risk_mult: +(riskMultBase * 0.85).toFixed(2),
      rr_tp1: 1.2,
      rationale_th: `ดักกลับตัวที่${rngSide === 'Sell' ? `สภาพคล่องด้านบน ${bsl.toFixed(2)}` : `สภาพคล่องด้านล่าง ${ssl.toFixed(2)}`} เป้ากลางกรอบที่ VWAP ${vwap.toFixed(2)} รอ Pinbar ไส้ ≥ 2× เนื้อเทียน`,
      v308_pipe_line: mkPipe(`TLAB-Range-${todayStr}`, rngSide, rngZLow, rngZHigh, rngSl, rngTp1, rngTp2, rngTp3, 10, +(riskMultBase * 0.85).toFixed(2), 'PINBAR_STRONG', 'RANGE_EDGE', 'LIQ_EDGE,VWAP'),
    },
  ];

  // PB 3: PB_M15 needs a measured Asia range
  if (asiaHigh && asiaLow) {
    const m15Side: 'Buy' | 'Sell' = spot >= (asiaHigh + asiaLow) / 2 ? 'Sell' : 'Buy';
    const m15ZLow = +(m15Side === 'Buy' ? asiaLow - 3 : asiaHigh - 3).toFixed(2);
    const m15ZHigh = +(m15Side === 'Buy' ? asiaLow + 3 : asiaHigh + 3).toFixed(2);
    const m15Mid = (m15ZLow + m15ZHigh) / 2;
    const m15Sl = +(m15Side === 'Buy' ? m15ZLow - 7.5 : m15ZHigh + 7.5).toFixed(2);
    const m15Risk = Math.max(6, Math.abs(m15Mid - m15Sl));
    const [m15Tp1, m15Tp2, m15Tp3] = sortTps(
      m15Side,
      +(m15Side === 'Buy' ? m15Mid + m15Risk * 1.2 : m15Mid - m15Risk * 1.2).toFixed(2),
      +(m15Side === 'Buy' ? asiaHigh : asiaLow).toFixed(2),
      +(m15Side === 'Buy' ? m15Mid + m15Risk * 2.6 : m15Mid - m15Risk * 2.6).toFixed(2)
    );
    playbooks.push({
      id: 'pb_m15',
      code: 'PB_M15',
      name_th: 'M15 Cash-Flow (Asia Sweep + Time-Stop)',
      active_now: Boolean(termData.killzone?.active),
      side: m15Side,
      confirm_mode: 'LIMIT',
      zone_low: m15ZLow,
      zone_high: m15ZHigh,
      sl: m15Sl,
      tp1: m15Tp1,
      tp2: m15Tp2,
      tp3: m15Tp3,
      be_points: 8.0,
      risk_mult: +(riskMultBase * 0.75).toFixed(2),
      rr_tp1: 1.2,
      rationale_th: `ช่วง London/NY Killzone ที่ขอบ Asia Range (${asiaLow}–${asiaHigh}) พร้อม Auto Partial BE + Intraday Time-Stop (จำกัด 2 ไม้ Scalp/วัน)`,
      v308_pipe_line: mkPipe(`TLAB-M15-${todayStr}`, m15Side, m15ZLow, m15ZHigh, m15Sl, m15Tp1, m15Tp2, m15Tp3, 8, +(riskMultBase * 0.75).toFixed(2), 'LIMIT', 'KILLZONE', 'M15,ASIA_SWEEP'),
    });
  }

  playbooks.push(
    {
      id: 'pb_reclaim',
      code: 'PB_RECLAIM',
      name_th: 'Liquidity Sweep & VWAP Reclaim',
      active_now: regime === 'REGIME_TRANSITION' || Math.abs(spot - vwap) <= 15,
      side: recSide,
      confirm_mode: 'H1_CONFIRM',
      zone_low: recZLow,
      zone_high: recZHigh,
      sl: recSl,
      tp1: recTp1,
      tp2: recTp2,
      tp3: recTp3,
      be_points: 12.0,
      risk_mult: riskMultBase,
      rr_tp1: 1.6,
      rationale_th: `จับจังหวะราคากวาดจุดตัดขาดทุนรอบ VWAP (${vwap.toFixed(2)}) แล้วดึงกลับปิดในกรอบ`,
      v308_pipe_line: mkPipe(`TLAB-Reclaim-${todayStr}`, recSide, recZLow, recZHigh, recSl, recTp1, recTp2, recTp3, 12, riskMultBase, 'H1_CONFIRM', 'RECLAIM', 'SWEEP,VWAP'),
    },
    {
      id: 'pb_switch',
      code: 'PB_SWITCH',
      name_th: 'Breakout Switch Phase 2 (Auto-Flip Plan)',
      active_now: regime === 'REGIME_TREND' || regime === 'REGIME_SHOCK',
      side: primarySide,
      confirm_mode: swMode,
      zone_low: swZLow,
      zone_high: swZHigh,
      sl: swSl,
      tp1: swTp1,
      tp2: swTp2,
      tp3: swTp3,
      be_points: 14.0,
      risk_mult: riskMultBase,
      rr_tp1: 1.5,
      rationale_th: `เมื่อ H1 ปิดทะลุ ${swTrigger.toFixed(2)} ยกเลิกฝั่งตรงข้ามทันทีและเปิด Retest (${swMode === 'LIMIT' ? 'แท่งไม่เกิน 1.6×ATR → LIMIT ทันที' : 'แท่งยาวเกิน 1.6×ATR → รอ H1_CONFIRM'})`,
      v308_pipe_line: switch_rule_line,
    }
  );

  return {
    regime,
    regime_label_th,
    regime_advice_th,
    bull_weight_pct,
    bear_weight_pct,
    invalidation_price,
    anti_chase_blocked: antiChaseBlocked,
    h1_atr: +h1Atr.toFixed(2),
    adx_h1: adxH1 ? +adxH1.toFixed(1) : null,
    day_range_atr: dayRangeAtr,
    playbooks,
    switch_rule_line,
  };
}

// =========================================================
// COMPLIANCE-SAFE POST & SCRIPT GENERATOR
// =========================================================
// Stored encoded (see lib/veil.ts) so these words never appear as plain text in the public bundle.
const FORBIDDEN_MAIN_CAPTION: string[] = [
  "ขำฤาบถึ",
  "ขิๅฤโบ้บฮบ",
  "ฤศรแฤ่ศ",
  "ๅย้ยึฃำตธูบ",
  "ตฺโฦฟฮฤํถ",
  "UNHN",
  "แผีตฟฮฤํถ",
  "ใปบาห",
  "ฤึแปธ",
  "Ausbefmjlfbcptt",
].map(unveil);

const DISCLAIMER = 'บทวิเคราะห์นี้จัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน';
const FIRST_COMMENT_CTA = '💬 พิมพ์ "แผน" หรือ "ทอง" ใต้โพสต์ เดี๋ยวระบบส่งให้ทางแชท (Inbox) ทันที · หากมีข้อสงสัย สอบถามผมได้โดยตรงทาง LINE OA 👉 https://lin.ee/S8m3XSx';

export function generateTlabCompliancePost(
  mode: 'morning_post' | 'boss_brief_script' | 'post_news_wrap',
  termData: any,
  livePrice?: number,
  liveQuote?: any
) {
  const suite = buildTlabV308Strategies(termData, livePrice, liveQuote);
  const spot = liveSpotOf(termData, livePrice, liveQuote);
  if (!spot || !suite) {
    return {
      ready: false,
      mainCaption: 'ยังไม่มีราคา Spot สดและแท่งเทียนครบ จึงยังไม่สร้างร่างโพสต์ (ระบบไม่ใช้ตัวเลขสมมติ)',
      firstCommentCta: FIRST_COMMENT_CTA,
      compliant: false,
      violations: [] as string[],
    };
  }

  const gm = termData?.global_macro;
  const tg = liveQuote?.thai_gold ?? gm?.thai_gold;
  const smc = termData.smc;
  const bsl = Number(smc.smc.bsl);
  const ssl = Number(smc.smc.ssl);
  const dateTh = new Date().toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' });
  const baht10 = positive(tg?.baht_per_10usd);
  const thaiBarLine = tg?.bar_buy
    ? `ทองคำแท่งไทย 96.5% (สมาคมฯ ${tg.update_time}): รับซื้อ ${tg.bar_buy} / ขายออก ${tg.bar_sell} บาท`
    : '';
  const bahtLine = baht10 ? `ทองโลกขยับทุก $10 ≈ ทองไทยขยับราว ${Math.round(baht10)} บาท` : '';
  const macroLine = [
    gm?.dxy?.price ? `DXY ${gm.dxy.price}${typeof gm.dxy.change_pct === 'number' ? ` (${gm.dxy.change_pct}%)` : ''}` : '',
    gm?.us10y?.price ? `US10Y ${gm.us10y.price}%` : '',
    gm?.silver?.price ? `Silver ${gm.silver.price}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const lines: (string | false)[] = [];
  if (mode === 'boss_brief_script') {
    lines.push(
      `[fast] เช้านี้ ${dateTh} ทองโลก Spot ยืนที่ ${spot.toFixed(2)} ดอลลาร์`,
      thaiBarLine && `[fast] ${thaiBarLine}`,
      '[long pause]',
      `[fast] บนกราฟ Spot สภาพคล่องด้านบนอยู่แถว ${bsl.toFixed(0)} ส่วนด้านล่างอยู่แถว ${ssl.toFixed(0)}`,
      '[long pause]',
      `[fast] น้ำหนักทิศทางวันนี้ ฝั่งขึ้น ${suite.bull_weight_pct}% เทียบฝั่งลง ${suite.bear_weight_pct}% จุดเสียทรงอยู่ที่ ${suite.invalidation_price}`,
      '[long pause]',
      `[fast] คนถือทองไทยอยู่แล้ว อย่าเพิ่งไล่ซื้อตอนชิดแนวต้าน ส่วนคนถือเงินสดรอช้อน ให้จับตาโซนรับ ${ssl.toFixed(0)}`,
      bahtLine && `[fast] ${bahtLine}ครับ`,
      '[long pause]',
      '[fast] วันนี้คุณมองทองไปทางไหน พิมพ์ A ขึ้นต่อ หรือพิมพ์ B ย่อพักฐาน ไว้ใต้คลิปนี้เลยครับ'
    );
  } else if (mode === 'post_news_wrap') {
    lines.push(
      `สรุปทองคำหลังข่าว ${dateTh} — ราคา Spot อยู่ที่ ${spot.toFixed(2)} ดอลลาร์ (${suite.regime})`,
      '',
      macroLine && `ภาพมหภาค: ${macroLine}`,
      '---',
      'โครงสร้างราคาบนกราฟ Spot:',
      `- สภาพคล่องด้านบน: ${bsl.toFixed(2)}`,
      `- สภาพคล่องด้านล่าง: ${ssl.toFixed(2)}`,
      `- VWAP: ${Number(smc.vwap).toFixed(2)}`,
      '---',
      'มุมมอง 2 กลุ่มนักลงทุน:',
      `1. คนถือทองคำแท่งอยู่แล้ว: ${thaiBarLine ? `${thaiBarLine} ` : ''}หากไม่หลุดแนวเสียทรง ${suite.invalidation_price} ยังคุมจังหวะได้ ไม่จำเป็นต้องตื่นตระหนกตามไส้ข่าว`,
      `2. คนถือเงินสดรอจังหวะ: รอแท่ง H1 ปิดยืนยันในโซนสภาพคล่อง ลดการไล่ราคา${bahtLine ? ` (${bahtLine})` : ''}`,
      '---',
      'คืนนี้คุณถือฝั่งไหนอยู่ พิมพ์ A (รอช้อน) หรือ B (รอขายแนวต้าน) มาคุยกันครับ',
      '',
      DISCLAIMER
    );
  } else {
    lines.push(
      `วิเคราะห์ทองคำเช้า ${dateTh} — Spot XAUUSD ${spot.toFixed(2)} | น้ำหนักขึ้น ${suite.bull_weight_pct}% vs ลง ${suite.bear_weight_pct}%`,
      '',
      'เช้านี้ผมสรุปแผนที่สภาพคล่องและกลไกตลาดมาให้ครบทั้งฝั่งทองโลกและทองคำแท่งไทยครับ',
      '---',
      '1. ภาพรวมมหภาค:',
      `- XAUUSD Spot: ${spot.toFixed(2)}`,
      macroLine && `- ${macroLine}`,
      thaiBarLine && `- ${thaiBarLine}`,
      bahtLine && `- ${bahtLine}`,
      '---',
      '2. โซนสำคัญบนกราฟ Spot:',
      `- สภาพคล่องด้านบน: ${bsl.toFixed(2)}`,
      `- สภาพคล่องด้านล่าง: ${ssl.toFixed(2)}`,
      `- จุดเสียทรง (Invalidation): ${suite.invalidation_price}`,
      `- สภาวะตลาดปัจจุบัน: ${suite.regime_label_th}`,
      '---',
      '3. แผนรับมือ 2 ฝั่ง:',
      `- คนถือทองอยู่แล้ว: แบ่งบริหารความเสี่ยงเมื่อราคาเข้าใกล้ ${bsl.toFixed(0)}`,
      `- คนถือเงินสดรอช้อน: รอราคาย่อเข้าใกล้ ${ssl.toFixed(0)} หรือรอยืนยันแท่ง H1 ก่อนตัดสินใจ`,
      '---',
      'วันนี้คุณมองทองไปฝั่งไหนครับ พิมพ์ A (ขึ้นต่อ) หรือ พิมพ์ B (ย่อพักฐาน) ใต้โพสต์ได้เลยครับ',
      '',
      DISCLAIMER
    );
  }
  const mainCaption = lines.filter((l): l is string => typeof l === 'string').join('\n');
  const violations = FORBIDDEN_MAIN_CAPTION.filter((w) => mainCaption.toLowerCase().includes(w.toLowerCase()));

  return {
    ready: true,
    mainCaption,
    firstCommentCta: FIRST_COMMENT_CTA,
    compliant: violations.length === 0,
    violations,
  };
}

export const findForbiddenCaptionWords = (text: string): string[] =>
  FORBIDDEN_MAIN_CAPTION.filter((w) => text.toLowerCase().includes(w.toLowerCase()));

// =========================================================
// CLOUD ACTIONS DISPATCH (uses a token that stays on the admin's own device)
// =========================================================
export async function dispatchTlabCloudWorkflow(
  task: 'verify_cloud' | 'morning_analysis_dry' | 'morning_newsbrief_dry' | 'trend_radar' | 'weekly_retro',
  dryRun = true
) {
  const cfg = getEcosystemConfig();
  const repoSlug = (cfg.cloud_repo || '').trim();
  if (!cfg.github_pat.trim() || !repoSlug) {
    return { ok: false, message: 'กรุณาระบุชื่อ Cloud Repo (owner/repo) และ GitHub PAT ในหน้า Boss Admin ก่อนสั่ง Cloud Actions ครับ' };
  }
  try {
    const r = await fetch(
      `https://api.github.com/repos/${repoSlug}/actions/workflows/antigravity-cloud-runner.yml/dispatches`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.github_pat.trim()}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ref: 'main',
          inputs: {
            task,
            dry_run: String(dryRun),
            notify_telegram: 'false',
          },
        }),
      }
    );
    if (r.status === 204 || r.ok) {
      return { ok: true, message: `สั่งรัน Cloud Workflow "${task}" (dry_run=${dryRun}) บน ${repoSlug} สำเร็จแล้ว` };
    }
    const err = await r.text();
    return { ok: false, message: `GitHub API HTTP ${r.status}: ${err.slice(0, 140)}` };
  } catch (e: any) {
    return { ok: false, message: `เรียก GitHub Actions ไม่สำเร็จ: ${e.message}` };
  }
}
