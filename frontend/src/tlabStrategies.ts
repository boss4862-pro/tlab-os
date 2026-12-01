// Trade Like a Boss — Adaptive v3.08 Strategy Engine, Compliance Content Studio & Ecosystem Connectors
// Mirrors Boss's real TLAB_MT5_Alert_Bridge_v3.08.mq5 (4 Regimes + 5 Auto Playbooks + PLAN|/SWITCH| protocol),
// Institutional CME Options/GEX Playbooks, GEMINI.md Compliance Rules, Apps Script Webhook & GitHub Cloud Dispatch.

import { getEcosystemConfig } from './cloudFallback';

export type TlabRegime = 'REGIME_TREND' | 'REGIME_SIDEWAYS' | 'REGIME_TRANSITION' | 'REGIME_SHOCK';

export interface TlabPlaybookCard {
  id: string;
  code: string;
  category: 'v308' | 'options_macro';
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
  adx_h1: number;
  day_range_atr: number;
  playbooks: TlabPlaybookCard[];
  switch_rule_line: string;
}

export function buildTlabV308Strategies(termData: any, livePrice?: number, liveQuote?: any): TlabStrategySuite | null {
  if (!termData?.smc || !termData?.market) return null;

  const spot = Number(livePrice || termData.market.price);
  const smc = termData.smc;
  const oi = termData.oi_gex;
  const gm = termData.global_macro;
  const adr = termData.adr;
  const asia = termData.asia_range;
  const candles = termData.market.candles || [];
  const lastBar = candles[candles.length - 1];
  const lastBarRange = lastBar ? Math.abs(lastBar.high - lastBar.low) : 6.0;

  const h1Atr = Math.max(4.0, Number(gm?.spot_atr_h1 || smc.atr14 * 1.8 || 12.0));
  const adxH1 = Number(gm?.spot_adx_h1 || (Math.abs(smc.channel?.slope_pips_per_bar || 0) > 15 ? 29 : 19));
  const dayRange = Number(adr?.today_range_usd || h1Atr * 2.2);
  const dayRangeAtr = +(dayRange / Math.max(1, h1Atr)).toFixed(2);
  const antiChaseBlocked = lastBarRange > 2.6 * h1Atr;

  // 1) Classify Live Market Regime (exact TLAB_MT5_Alert_Bridge_v3.08.mq5 4-regime model)
  let regime: TlabRegime = 'REGIME_TRANSITION';
  let regime_label_th = 'REGIME_TRANSITION (เปลี่ยนโครงสร้าง — เน้น Reclaim / Switch)';
  let regime_advice_th = 'ราคาอยู่ช่วงเปลี่ยนเฟส เน้น PB_RECLAIM กวาดสภาพคล่อง หรือรอ Breakout Switch Phase 2';

  if (termData.in_news_blackout || dayRangeAtr >= 3.2 || (gm?.vix?.price && gm.vix.price >= 28)) {
    regime = 'REGIME_SHOCK';
    regime_label_th = 'REGIME_SHOCK (ผันผวนแรง / ข่าวสำคัญ — ลด Risk & รอ H1 Confirm)';
    regime_advice_th = 'ตลาดผันผวนสูงกว่าปกติ บังคับ H1_CONFIRM ลด Risk Mult เหลือ 0.65× และเปิด Anti-Chase 2.6× ATR';
  } else if (adxH1 >= 24 && Math.abs(smc.channel?.slope_pips_per_bar || 0) >= 8) {
    regime = 'REGIME_TREND';
    regime_label_th = 'REGIME_TREND (เทรนด์ชัด — เปิด PB_TREND + PB_SWITCH)';
    regime_advice_th = 'โมเมนตัมและโครงสร้างไปทางเดียวกัน โฟกัสย่อตัวเข้าโซน FVG/EMA (PB_TREND) หรือ Breakout Retest';
  } else if (oi?.dealer_regime === 'POSITIVE_GAMMA' && adxH1 < 22) {
    regime = 'REGIME_SIDEWAYS';
    regime_label_th = 'REGIME_SIDEWAYS (ไซด์เวย์ในกรอบ GEX — เปิด PB_RANGE + PB_M15)';
    regime_advice_th = 'Positive Gamma คุมกรอบ เด้งตาม Call Wall / Put Wall และเก็บ Cash-Flow จาก Asia High/Low Sweep';
  }

  // 2) Weighted Directional Bias (GEMINI.md 200-Channel Strategy: Bull X% / Bear Y% + Invalidation)
  const isTrendBull = smc.trend === 'BULLISH';
  let bullScore = 50;
  bullScore += isTrendBull ? 14 : -14;
  const macroBias = liveQuote?.macro_bias ?? gm?.macro_bias ?? 'NEUTRAL';
  if (macroBias === 'BULLISH') bullScore += 10;
  else if (macroBias === 'BEARISH') bullScore -= 10;
  if (oi) {
    bullScore += spot >= oi.gamma_flip_cfd ? 6 : -6;
  }
  if (smc.rsi14_now > 55 && smc.rsi14_now < 72) bullScore += 5;
  else if (smc.rsi14_now < 45 && smc.rsi14_now > 28) bullScore -= 5;
  const bull_weight_pct = Math.max(20, Math.min(82, Math.round(bullScore)));
  const bear_weight_pct = 100 - bull_weight_pct;

  const liveBasis =
    liveQuote?.futures_gc && spot ? +(liveQuote.futures_gc - spot).toFixed(2) : Number(oi?.basis_offset || 22.0);
  const callWall = oi ? +(oi.call_wall.futures_strike - liveBasis).toFixed(2) : +(spot + h1Atr * 2.2).toFixed(2);
  const putWall = oi ? +(oi.put_wall.futures_strike - liveBasis).toFixed(2) : +(spot - h1Atr * 2.2).toFixed(2);
  const maxPain = oi ? +(oi.max_pain.futures_strike - liveBasis).toFixed(2) : spot;
  const gammaFlip = oi ? Number(oi.gamma_flip_cfd) : +(spot - h1Atr).toFixed(2);
  const asiaHigh = asia?.high || +(spot + h1Atr).toFixed(2);
  const asiaLow = asia?.low || +(spot - h1Atr).toFixed(2);

  const primarySide: 'Buy' | 'Sell' = bull_weight_pct >= 50 ? 'Buy' : 'Sell';
  const invalidation_price = +(primarySide === 'Buy' ? Math.min(putWall - 4, spot - h1Atr * 1.6) : Math.max(callWall + 4, spot + h1Atr * 1.6)).toFixed(2);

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

  // PB 1: PB_TREND (H1/H4 Trend Pullback + FVG)
  const trZLow = +(primarySide === 'Buy' ? spot - h1Atr * 0.9 : spot + h1Atr * 0.45).toFixed(2);
  const trZHigh = +(primarySide === 'Buy' ? spot - h1Atr * 0.35 : spot + h1Atr * 0.95).toFixed(2);
  const trMid = (trZLow + trZHigh) / 2;
  const trSl = +(primarySide === 'Buy' ? trZLow - h1Atr * 0.9 : trZHigh + h1Atr * 0.9).toFixed(2);
  const trRisk = Math.max(6, Math.abs(trMid - trSl));
  const [trTp1, trTp2, trTp3] = sortTps(
    primarySide,
    +(primarySide === 'Buy' ? trMid + trRisk * 1.5 : trMid - trRisk * 1.5).toFixed(2),
    +(primarySide === 'Buy' ? trMid + trRisk * 2.4 : trMid - trRisk * 2.4).toFixed(2),
    +(primarySide === 'Buy' ? Math.max(trMid + trRisk * 3.4, callWall - 2) : Math.min(trMid - trRisk * 3.4, putWall + 2)).toFixed(2)
  );

  // PB 2: PB_RANGE (CME OI Wall Mean-Reversion Scalp — PINBAR_STRONG)
  const rngSide: 'Buy' | 'Sell' = Math.abs(callWall - spot) < Math.abs(spot - putWall) ? 'Sell' : 'Buy';
  const rngZLow = +(rngSide === 'Sell' ? callWall - 5 : putWall - 4).toFixed(2);
  const rngZHigh = +(rngSide === 'Sell' ? callWall + 4 : putWall + 5).toFixed(2);
  const rngMid = (rngZLow + rngZHigh) / 2;
  const rngSl = +(rngSide === 'Sell' ? rngZHigh + 9 : rngZLow - 9).toFixed(2);
  const rngRisk = Math.max(8, Math.abs(rngMid - rngSl));
  const [rngTp1, rngTp2, rngTp3] = sortTps(
    rngSide,
    +(rngSide === 'Sell' ? rngMid - rngRisk * 1.2 : rngMid + rngRisk * 1.2).toFixed(2),
    +(rngSide === 'Sell' ? Math.min(rngMid - rngRisk * 2.0, maxPain) : Math.max(rngMid + rngRisk * 2.0, maxPain)).toFixed(2),
    +(rngSide === 'Sell' ? putWall + 4 : callWall - 4).toFixed(2)
  );

  // PB 3: PB_M15 (M15 Cash-Flow — Asia Range Liquidity Sweep + MSS)
  const m15Side: 'Buy' | 'Sell' = spot >= (asiaHigh + asiaLow) / 2 ? 'Sell' : 'Buy';
  const m15ZLow = +(m15Side === 'Buy' ? asiaLow - 3 : asiaHigh - 3).toFixed(2);
  const m15ZHigh = +(m15Side === 'Buy' ? asiaLow + 3 : asiaHigh + 3).toFixed(2);
  const m15Mid = (m15ZLow + m15ZHigh) / 2;
  const m15Sl = +(m15Side === 'Buy' ? m15ZLow - 7.5 : m15ZHigh + 7.5).toFixed(2);
  const m15Risk = Math.max(6, Math.abs(m15Mid - m15Sl));
  const m15Tp1 = +(m15Side === 'Buy' ? m15Mid + m15Risk * 1.2 : m15Mid - m15Risk * 1.2).toFixed(2);
  const m15Tp2 = +(m15Side === 'Buy' ? asiaHigh : asiaLow).toFixed(2);
  const m15Tp3 = +(m15Side === 'Buy' ? m15Mid + m15Risk * 2.6 : m15Mid - m15Risk * 2.6).toFixed(2);

  // PB 4: PB_RECLAIM (Gamma Flip / SSL-BSL Sweep & Reclaim)
  const recSide: 'Buy' | 'Sell' = primarySide;
  const recZLow = +(gammaFlip - 4).toFixed(2);
  const recZHigh = +(gammaFlip + 4).toFixed(2);
  const recSl = +(recSide === 'Buy' ? recZLow - 9.5 : recZHigh + 9.5).toFixed(2);
  const recRisk = Math.max(8, Math.abs(gammaFlip - recSl));
  const recTp1 = +(recSide === 'Buy' ? gammaFlip + recRisk * 1.6 : gammaFlip - recRisk * 1.6).toFixed(2);
  const recTp2 = +(recSide === 'Buy' ? callWall : putWall).toFixed(2);
  const recTp3 = +(recSide === 'Buy' ? callWall + 18 : putWall - 18).toFixed(2);

  // PB 5: PB_SWITCH (Breakout Switch Phase 2 — LIMIT if barRange <= 1.6*ATR else H1_CONFIRM)
  const swTrigger = +(primarySide === 'Buy' ? callWall + 3 : putWall - 3).toFixed(2);
  const swMode: 'LIMIT' | 'H1_CONFIRM' = lastBarRange <= 1.6 * h1Atr ? 'LIMIT' : 'H1_CONFIRM';
  const swZLow = +(swTrigger - 3.5).toFixed(2);
  const swZHigh = +(swTrigger + 3.5).toFixed(2);
  const swSl = +(primarySide === 'Buy' ? swZLow - 11 : swZHigh + 11).toFixed(2);
  const swTp1 = +(primarySide === 'Buy' ? swTrigger + 16 : swTrigger - 16).toFixed(2);
  const swTp2 = +(primarySide === 'Buy' ? swTrigger + 28 : swTrigger - 28).toFixed(2);
  const swTp3 = +(primarySide === 'Buy' ? swTrigger + 42 : swTrigger - 42).toFixed(2);

  const switch_rule_line = `SWITCH|TLAB-Switch-${todayStr}|${primarySide === 'Buy' ? 'CLOSE_ABOVE' : 'CLOSE_BELOW'}|${swTrigger.toFixed(2)}|${primarySide === 'Buy' ? 'Sell' : 'Buy'}|${primarySide}|${swZLow.toFixed(2)}|${swZHigh.toFixed(2)}|${swSl.toFixed(2)}|${swTp1.toFixed(2)}|${swTp2.toFixed(2)}|${swTp3.toFixed(2)}|14.0|${todayStr} 23:30|${expUnix}|${swMode}|1.60`;

  // Options / Macro Institutional Strategies
  const gexBreakSide: 'Buy' | 'Sell' = spot < gammaFlip ? 'Sell' : 'Buy';
  const gexZLow = +(gammaFlip - 2.5).toFixed(2);
  const gexZHigh = +(gammaFlip + 2.5).toFixed(2);
  const gexSl = +(gexBreakSide === 'Sell' ? gammaFlip + 12 : gammaFlip - 12).toFixed(2);
  const gexTp1 = +(gexBreakSide === 'Sell' ? gammaFlip - 20 : gammaFlip + 20).toFixed(2);
  const gexTp2 = +(gexBreakSide === 'Sell' ? putWall - 12 : callWall + 12).toFixed(2);
  const gexTp3 = +(gexBreakSide === 'Sell' ? putWall - 28 : callWall + 28).toFixed(2);

  const mpSide: 'Buy' | 'Sell' = maxPain >= spot ? 'Buy' : 'Sell';
  const mpZLow = +(spot - 4).toFixed(2);
  const mpZHigh = +(spot + 4).toFixed(2);
  const mpSl = +(mpSide === 'Buy' ? spot - 11 : spot + 11).toFixed(2);
  const mpTp1 = +(mpSide === 'Buy' ? Math.max(spot + 12, maxPain) : Math.min(spot - 12, maxPain)).toFixed(2);
  const mpTp2 = +(mpSide === 'Buy' ? callWall - 4 : putWall + 4).toFixed(2);
  const mpTp3 = +(mpSide === 'Buy' ? callWall + 10 : putWall - 10).toFixed(2);

  const playbooks: TlabPlaybookCard[] = [
    {
      id: 'pb_trend',
      code: 'PB_TREND',
      category: 'v308',
      name_th: 'Trend Pullback (H1/H4 Institutional Flow)',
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
      category: 'v308',
      name_th: 'CME OI Wall Fade (Mean-Reversion Scalp)',
      active_now: regime === 'REGIME_SIDEWAYS' || oi?.dealer_regime === 'POSITIVE_GAMMA',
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
      rationale_th: `ดักกลับตัวที่กำแพง CME ${rngSide === 'Sell' ? `Call Wall Spot ${callWall}` : `Put Wall Spot ${putWall}`} (หัก Basis −${liveBasis.toFixed(2)} แล้ว) รอ Pinbar ไส้ ≥ 2× เนื้อเทียน`,
      v308_pipe_line: mkPipe(`TLAB-Range-${todayStr}`, rngSide, rngZLow, rngZHigh, rngSl, rngTp1, rngTp2, rngTp3, 10, +(riskMultBase * 0.85).toFixed(2), 'PINBAR_STRONG', 'RANGE_WALL', 'OI_WALL,GEX'),
    },
    {
      id: 'pb_m15',
      code: 'PB_M15',
      category: 'v308',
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
      rationale_th: `เก็บ Cash-Flow ช่วง London/NY Killzone ที่ขอบ Asia Range (${asiaLow}–${asiaHigh}) พร้อม Auto Partial BE + Intraday Time-Stop (จำกัด 2 ไม้ Scalp/วัน)`,
      v308_pipe_line: mkPipe(`TLAB-M15-${todayStr}`, m15Side, m15ZLow, m15ZHigh, m15Sl, m15Tp1, m15Tp2, m15Tp3, 8, +(riskMultBase * 0.75).toFixed(2), 'LIMIT', 'KILLZONE', 'M15,ASIA_SWEEP'),
    },
    {
      id: 'pb_reclaim',
      code: 'PB_RECLAIM',
      category: 'v308',
      name_th: 'Liquidity Sweep & Gamma Flip Reclaim',
      active_now: regime === 'REGIME_TRANSITION' || Math.abs(spot - gammaFlip) <= 15,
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
      rationale_th: `จับจังหวะเจ้ามือกวาด SL ใต้/เหนือ Gamma Flip (${gammaFlip.toFixed(2)}) แล้วดึงกลับปิดในกรอบ ยิงสวนตาม Smart Money`,
      v308_pipe_line: mkPipe(`TLAB-Reclaim-${todayStr}`, recSide, recZLow, recZHigh, recSl, recTp1, recTp2, recTp3, 12, riskMultBase, 'H1_CONFIRM', 'RECLAIM', 'SWEEP,GEX_FLIP'),
    },
    {
      id: 'pb_switch',
      code: 'PB_SWITCH',
      category: 'v308',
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
      rationale_th: `เมื่อ H1 ปิดทะลุกำแพง ${swTrigger.toFixed(2)} ยกเลิกฝั่งตรงข้ามทันทีและเปิด Retest (${swMode === 'LIMIT' ? 'แท่งไม่เกิน 1.6×ATR → LIMIT ทันที' : 'แท่งยาวเกิน 1.6×ATR → รอ H1_CONFIRM'})`,
      v308_pipe_line: switch_rule_line,
    },
    {
      id: 'opt_neg_gex',
      code: 'NEG_GEX_ACCEL',
      category: 'options_macro',
      name_th: 'Negative Gamma Breakout Accelerator',
      active_now: oi?.dealer_regime === 'NEGATIVE_GAMMA',
      side: gexBreakSide,
      confirm_mode: 'H1_CONFIRM',
      zone_low: gexZLow,
      zone_high: gexZHigh,
      sl: gexSl,
      tp1: gexTp1,
      tp2: gexTp2,
      tp3: gexTp3,
      be_points: 15.0,
      risk_mult: 0.9,
      rr_tp1: 1.7,
      rationale_th: `เมื่อราคาหลุดใต้ Gamma Flip (${gammaFlip.toFixed(2)}) Dealer ต้อง Hedge ตามทิศราคา เกิดแรงเร่งวิ่งทะลุแนวรับ/ต้านเดิม`,
      v308_pipe_line: mkPipe(`TLAB-NegGEX-${todayStr}`, gexBreakSide, gexZLow, gexZHigh, gexSl, gexTp1, gexTp2, gexTp3, 15, 0.9, 'H1_CONFIRM', 'NEG_GEX', 'OPTIONS,GEX'),
    },
    {
      id: 'opt_max_pain',
      code: 'MAX_PAIN_DRIFT',
      category: 'options_macro',
      name_th: 'CME Max Pain Magnet & Basis Convergence',
      active_now: Math.abs(maxPain - spot) >= 10 && oi?.dealer_regime === 'POSITIVE_GAMMA',
      side: mpSide,
      confirm_mode: 'LIMIT',
      zone_low: mpZLow,
      zone_high: mpZHigh,
      sl: mpSl,
      tp1: mpTp1,
      tp2: mpTp2,
      tp3: mpTp3,
      be_points: 10.0,
      risk_mult: 0.75,
      rr_tp1: 1.1,
      rationale_th: `ช่วงใกล้หมดอายุ Weekly/0DTE Options ราคามักถูกดึงเข้าหา Max Pain Spot ${maxPain.toFixed(2)} (GC ${oi?.max_pain?.futures_strike || '—'} หัก Basis −${liveBasis.toFixed(2)})`,
      v308_pipe_line: mkPipe(`TLAB-MaxPain-${todayStr}`, mpSide, mpZLow, mpZHigh, mpSl, mpTp1, mpTp2, mpTp3, 10, 0.75, 'LIMIT', 'MAX_PAIN', 'OPTIONS,BASIS'),
    },
  ];

  return {
    regime,
    regime_label_th,
    regime_advice_th,
    bull_weight_pct,
    bear_weight_pct,
    invalidation_price,
    anti_chase_blocked: antiChaseBlocked,
    h1_atr: +h1Atr.toFixed(2),
    adx_h1: +adxH1.toFixed(1),
    day_range_atr: dayRangeAtr,
    playbooks,
    switch_rule_line,
  };
}

// =========================================================
// GEMINI.md COMPLIANCE-SAFE POST & SCRIPT GENERATOR
// =========================================================
const FORBIDDEN_MAIN_CAPTION = ['การันตี', 'กำไรแน่นอน', 'รวยเร็ว', 'ไม่มีขาดทุน', 'ดูแลพอร์ต', 'TMGM', 'เปิดพอร์ต', 'โบนัส', 'รีเบท', '@tradelikeaboss'];

export function generateTlabCompliancePost(
  mode: 'morning_post' | 'boss_brief_script' | 'post_news_wrap',
  termData: any,
  livePrice?: number,
  liveQuote?: any
) {
  const spot = Number(livePrice || termData?.market?.price || 3640);
  const gm = termData?.global_macro;
  const oi = termData?.oi_gex;
  const tg = liveQuote?.thai_gold ?? gm?.thai_gold;
  const futuresGc = liveQuote?.futures_gc ?? gm?.futures_gc;
  const basis = futuresGc ? +(futuresGc - spot).toFixed(2) : Number(oi?.basis_offset || 22);
  const callSpot = oi ? +(oi.call_wall.futures_strike - basis).toFixed(2) : +(spot + 30).toFixed(2);
  const putSpot = oi ? +(oi.put_wall.futures_strike - basis).toFixed(2) : +(spot - 30).toFixed(2);
  const suite = buildTlabV308Strategies(termData, spot, liveQuote);
  const dateTh = new Date().toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' });
  const baht10 = tg?.baht_per_10usd || 160;
  const thaiBarLine = tg
    ? `ทองคำแท่งไทย 96.5% (สมาคมฯ ${tg.update_time}): รับซื้อ ${tg.bar_buy} / ขายออก ${tg.bar_sell} บาท`
    : `อ้างอิงสูตร World-to-Baht: ทองโลกขยับทุก $10 ≈ ทองไทยขยับ ~${baht10} บาท`;

  let mainCaption = '';
  if (mode === 'boss_brief_script') {
    mainCaption = [
      `[fast] เช้านี้ ${dateTh} ทองโลก Spot ยืนที่ ${spot.toFixed(2)} ดอลลาร์ และ${thaiBarLine}`,
      `[long pause]`,
      `[fast] จุดที่หลายคนมองข้ามคือฝั่ง Futures COMEX GC1! อยู่ที่ ${futuresGc ? futuresGc.toFixed(2) : (spot + basis).toFixed(2)} ส่วนต่าง Basis ${basis.toFixed(2)} ดอลลาร์`,
      `[long pause]`,
      `[fast] พอหัก Basis ลงมาบนกราฟ Spot แล้ว กำแพงต้าน Call Wall สถาบันอยู่แถว ${callSpot.toFixed(0)} ส่วนกำแพงรับ Put Wall พยุงไว้แถว ${putSpot.toFixed(0)}`,
      `[long pause]`,
      `[fast] น้ำหนักทิศทางวันนี้ ฝั่งขึ้น ${suite?.bull_weight_pct ?? 55}% เทียบฝั่งลง ${suite?.bear_weight_pct ?? 45}% จุดเสียทรงอยู่ที่ ${suite?.invalidation_price ?? putSpot.toFixed(0)}`,
      `[long pause]`,
      `[fast] คนถือทองไทยอยู่แล้ว อย่าเพิ่งไล่ซื้อตอนชิดแนวต้าน ส่วนคนถือเงินสดรอช้อน ให้จับตาโซนรับ ${putSpot.toFixed(0)} ทุก 10 ดอลลาร์เท่ากับทองไทยราว ${baht10} บาทครับ`,
      `[long pause]`,
      `[fast] วันนี้คุณมองทองไปทางไหน พิมพ์ A ขึ้นต่อ หรือพิมพ์ B ย่อพักฐาน ไว้ใต้คลิปนี้เลยครับ`,
    ].join('\n');
  } else if (mode === 'post_news_wrap') {
    mainCaption = [
      `สรุปทองคำหลังข่าว ${dateTh} — ราคา Spot อยู่ที่ ${spot.toFixed(2)} ดอลลาร์ (${suite?.regime || 'REGIME_TRANSITION'})`,
      ``,
      `ตลาดเพิ่งผ่านช่วงผันผวนของ DXY (${gm?.dxy?.price ?? '—'}, ${gm?.dxy?.change_pct ?? 0}%) และบอนด์ยีลด์ US10Y (${gm?.us10y?.price ?? '—'}%)`,
      `---`,
      `ภาพรวมโครงสร้าง CME Options (หัก Basis จริง −${basis.toFixed(2)} ลงบน Spot):`,
      `- โซนต้าน Call Wall: ${callSpot.toFixed(2)} (GC ${oi?.call_wall?.futures_strike || '—'})`,
      `- โซนรับ Put Wall: ${putSpot.toFixed(2)} (GC ${oi?.put_wall?.futures_strike || '—'})`,
      `- Gamma Flip: ${oi?.gamma_flip_cfd ?? '—'} (${oi?.dealer_regime === 'POSITIVE_GAMMA' ? 'เจ้ามือคุมกรอบ' : 'ระวังแรงเร่ง Breakout'})`,
      `---`,
      `มุมมอง 2 กลุ่มนักลงทุน:`,
      `1. คนถือทองคำแท่งอยู่แล้ว: ${thaiBarLine} หากไม่หลุดแนวเสียทรง ${suite?.invalidation_price} ยังคุมจังหวะได้ ไม่จำเป็นต้องตื่นตระหนกตามไส้ข่าว`,
      `2. คนถือเงินสดรอจังหวะ: รอแท่ง H1 ปิดยืนยันในโซนสภาพคล่อง ลดการไล่ราคา (ทองโลกทุก $10 ≈ ทองไทย ~${baht10} บาท)`,
      `---`,
      `คืนนี้คุณถือฝั่งไหนอยู่ พิมพ์ A (รอช้อน) หรือ B (รอขายแนวต้าน) มาคุยกันครับ`,
      ``,
      `บทวิเคราะห์นี้จัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน`,
    ].join('\n');
  } else {
    mainCaption = [
      `วิเคราะห์ทองคำเช้า ${dateTh} — Spot XAUUSD ${spot.toFixed(2)} | น้ำหนักขึ้น ${suite?.bull_weight_pct ?? 55}% vs ลง ${suite?.bear_weight_pct ?? 45}%`,
      ``,
      `เช้านี้ผมสรุปแผนที่สภาพคล่องและกลไกตลาดจริงมาให้ครบทั้งฝั่งทองโลกและทองคำแท่งไทยครับ`,
      `---`,
      `1. ภาพรวมมหภาค & Basis จริง:`,
      `- XAUUSD Spot: ${spot.toFixed(2)} | COMEX GC1!: ${futuresGc ? futuresGc.toFixed(2) : '—'} (Basis +${basis.toFixed(2)})`,
      `- DXY: ${gm?.dxy?.price ?? '—'} (${gm?.dxy?.change_pct ?? 0}%) | US10Y: ${gm?.us10y?.price ?? '—'}% | Silver: ${gm?.silver?.price ?? '—'} (GSR ${gm?.gold_silver_ratio ?? '—'})`,
      `- ${thaiBarLine} (ทองโลกขยับทุก $10 ≈ ทองไทย ~${baht10} บาท)`,
      `---`,
      `2. กำแพง CME Options ที่หัก Basis ลงบนกราฟ Spot แล้ว:`,
      `- แนวต้านหลัก Call Wall: ${callSpot.toFixed(2)} (Strike GC ${oi?.call_wall?.futures_strike || '—'})`,
      `- แนวรับหลัก Put Wall: ${putSpot.toFixed(2)} (Strike GC ${oi?.put_wall?.futures_strike || '—'})`,
      `- จุดเสียทรง (Invalidation): ${suite?.invalidation_price ?? putSpot.toFixed(2)}`,
      `- สภาวะตลาดปัจจุบัน: ${suite?.regime_label_th || 'Transition'}`,
      `---`,
      `3. แผนรับมือ 2 ฝั่ง (Dual-Audience):`,
      `- คนถือทองอยู่แล้ว: แบ่งบริหารความเสี่ยงเมื่อราคาเข้าใกล้โซนต้าน ${callSpot.toFixed(0)}`,
      `- คนถือเงินสดรอช้อน: รอราคาย่อเข้าโซนรับ ${putSpot.toFixed(0)} หรือรอยืนยันแท่ง H1 ก่อนตัดสินใจ`,
      `---`,
      `วันนี้คุณมองทองไปฝั่งไหนครับ พิมพ์ A (ขึ้นต่อ) หรือ พิมพ์ B (ย่อพักฐาน) ใต้โพสต์ได้เลยครับ`,
      ``,
      `บทวิเคราะห์นี้จัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน`,
    ].join('\n');
  }

  const firstCommentCta =
    `💬 ติดตามแผนทองคำรายวัน หรืออยากปรึกษาเรื่องการดูแลบัญชีเทรดและเงื่อนไขการใช้งานกับผมโดยตรง ทัก LINE OA ได้เลยครับ 👉 https://lin.ee/S8m3XSx`;

  const violations = FORBIDDEN_MAIN_CAPTION.filter((w) => mainCaption.toLowerCase().includes(w.toLowerCase()));

  return {
    mainCaption,
    firstCommentCta,
    compliant: violations.length === 0,
    violations,
  };
}

// =========================================================
// LIVE ECOSYSTEM CONNECTORS (Apps Script v3.08 + GitHub Cloud)
// =========================================================
export async function pushPlanToAppsScript(pipeLine: string, meta?: Record<string, any>) {
  const cfg = getEcosystemConfig();
  if (!cfg.apps_script_url.trim()) {
    return { ok: false, message: 'กรุณาใส่ Google Apps Script Web App URL (ของ Trading Bridge v3.08) ในหน้า Boss Admin ก่อนครับ' };
  }
  try {
    const payload = {
      secret: cfg.webhook_secret,
      source: 'TLAB_OS_ADMIN',
      event: 'PLAN_PUSH',
      pipe_line: pipeLine,
      status: 'Pending',
      ...meta,
    };
    const r = await fetch(cfg.apps_script_url.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload),
    });
    const txt = await r.text();
    return {
      ok: r.ok,
      message: r.ok ? `ส่งแผนเข้า Trading Bridge v3.08 สำเร็จ (Status=Pending): ${txt.slice(0, 120)}` : `Apps Script HTTP ${r.status}: ${txt.slice(0, 120)}`,
    };
  } catch (e: any) {
    return { ok: false, message: `เชื่อมต่อ Apps Script ไม่สำเร็จ: ${e.message}` };
  }
}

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
