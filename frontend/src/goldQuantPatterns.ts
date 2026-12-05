// Quantitative models computed from the loaded candles.

export interface QuantModelCard {
  id: string;
  name_en: string;
  name_th: string;
  value_display: string;
  status_label: string;
  status_tone: 'green' | 'red' | 'gold' | 'blue';
  what_it_is_th: string;
  live_reading_th: string;
  how_to_trade_th: string;
}

export interface InstitutionalQuantResult {
  hurst: number;
  zscore20: number;
  zscore50: number;
  parkinson_vol_ann_pct: number;
  vol_percentile: number;
  autocorr_lag1: number;
  var_95_1bar_usd: number;
  recommended_sl_usd: number;
  analytical_ror_pct: number;
  overall_regime_th: string;
  cards: QuantModelCard[];
}

// ---------- Math Helpers ----------
function calcEmaArr(arr: number[], p: number): number[] {
  if (!arr.length) return [];
  const k = 2 / (p + 1);
  const out = [arr[0]];
  for (let i = 1; i < arr.length; i++) out.push(arr[i] * k + out[i - 1] * (1 - k));
  return out;
}

function calcAtrArr(candles: any[], period = 14): number[] {
  if (!candles.length) return [];
  const trs = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const h = candles[i].high, l = candles[i].low, pc = candles[i - 1].close;
    trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
  }
  return calcEmaArr(trs, period);
}

// =========================================================================
// 5 QUANTITATIVE MODELS WITH SIMPLE THAI EXPLANATIONS
// =========================================================================
export function computeInstitutionalQuant(
  candles: any[],
  spot: number,
  balance = 10000,
  riskPct = 1.0,
  winRatePct = 58,
  rr = 2.0
): InstitutionalQuantResult | null {
  if (!Array.isArray(candles) || candles.length < 40) return null;
  const n = candles.length;
  const closes = candles.map((c) => Number(c.close));
  const returns: number[] = [];
  for (let i = 1; i < n; i++) {
    returns.push(Math.log(Math.max(1e-6, closes[i]) / Math.max(1e-6, closes[i - 1])));
  }

  // 1) Hurst Exponent via Rescaled Range (R/S) across sub-windows
  const rsForLag = (lag: number) => {
    const chunks = Math.floor(returns.length / lag);
    if (chunks < 1) return null;
    let sumRs = 0;
    let valid = 0;
    for (let c = 0; c < chunks; c++) {
      const seg = returns.slice(c * lag, (c + 1) * lag);
      const mean = seg.reduce((a, b) => a + b, 0) / lag;
      let cum = 0, minC = 0, maxC = 0, varSum = 0;
      for (const v of seg) {
        const d = v - mean;
        cum += d;
        if (cum < minC) minC = cum;
        if (cum > maxC) maxC = cum;
        varSum += d * d;
      }
      const s = Math.sqrt(varSum / lag);
      if (s > 1e-9) {
        sumRs += (maxC - minC) / s;
        valid++;
      }
    }
    return valid > 0 ? sumRs / valid : null;
  };
  const lags = [8, 16, 32, 64].filter((l) => l <= Math.floor(returns.length / 2));
  const pts: [number, number][] = [];
  lags.forEach((l) => {
    const rs = rsForLag(l);
    if (rs && rs > 0) pts.push([Math.log(l), Math.log(rs)]);
  });
  let hurst = 0.52;
  if (pts.length >= 2) {
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    let num = 0, den = 0;
    pts.forEach(([x, y]) => { num += (x - mx) * (y - my); den += (x - mx) ** 2; });
    hurst = +Math.max(0.15, Math.min(0.88, num / Math.max(1e-9, den))).toFixed(2);
  }

  // 2) Price Z-Score (20 & 50 bars)
  const calcZ = (win: number) => {
    const sl = closes.slice(-Math.min(win, n));
    const m = sl.reduce((a, b) => a + b, 0) / sl.length;
    const sd = Math.sqrt(sl.reduce((a, v) => a + (v - m) ** 2, 0) / sl.length) || 1;
    return +((spot - m) / sd).toFixed(2);
  };
  const z20 = calcZ(20);
  const z50 = calcZ(50);

  // 3) Parkinson High-Low Realized Volatility (Annualized %) + Regime Percentile
  const parkinson = (slice: any[]) => {
    const sum = slice.reduce((a, c) => {
      const r = Math.log(Math.max(1e-6, c.high) / Math.max(1e-6, c.low));
      return a + r * r;
    }, 0);
    const variance = sum / (4 * Math.LN2 * Math.max(1, slice.length));
    // Assume ~96 M15 bars/day * 252 days ≈ 24,192 bars/yr; scale conservatively by bars-per-day estimate
    const dtSec = n > 2 ? Math.max(60, candles[n - 1].time - candles[n - 2].time) : 900;
    const barsPerYear = (252 * 23 * 3600) / dtSec;
    return +(Math.sqrt(variance * barsPerYear) * 100).toFixed(1);
  };
  const recentVol = parkinson(candles.slice(-14));
  const rollingVols: number[] = [];
  for (let i = 14; i <= n; i += 4) rollingVols.push(parkinson(candles.slice(i - 14, i)));
  const belowCount = rollingVols.filter((v) => v <= recentVol).length;
  const volPct = Math.round((belowCount / Math.max(1, rollingVols.length)) * 100);

  // 4) Parametric 1-Bar Value at Risk (95%) + Recommended SL Buffer + Analytical Risk of Ruin
  const retMean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const retSd = Math.sqrt(returns.reduce((a, v) => a + (v - retMean) ** 2, 0) / returns.length) || 0.001;
  const var95Usd = +(spot * 1.645 * retSd).toFixed(2);
  const atrArr = calcAtrArr(candles, 14);
  const recSlUsd = +(Math.max(6.0, atrArr[n - 1] * 1.6)).toFixed(2);

  // Analytical Risk of Ruin for hitting 10% Drawdown (units = 10 / riskPct)
  const wr = Math.max(0.1, Math.min(0.95, winRatePct / 100));
  const lossP = 1 - wr;
  const edge = wr * rr - lossP;
  const unitsTo10Dd = Math.max(1, 10 / Math.max(0.1, riskPct));
  let rorPct = 0.1;
  if (edge <= 0) rorPct = 99.0;
  else {
    const qOverP = Math.min(0.99, lossP / Math.max(0.01, wr * Math.sqrt(rr)));
    rorPct = +Math.min(99, Math.max(0.1, Math.pow(qOverP, unitsTo10Dd) * 100)).toFixed(1);
  }

  // 5) Lag-1 Autocorrelation (Momentum Persistence vs Mean-Reversion Chop)
  let acNum = 0, acDen = 0;
  for (let i = 1; i < returns.length; i++) {
    acNum += (returns[i] - retMean) * (returns[i - 1] - retMean);
    acDen += (returns[i] - retMean) ** 2;
  }
  const autocorr = +(acNum / Math.max(1e-12, acDen)).toFixed(2);

  const overallRegime =
    hurst >= 0.56
      ? `ตลาดทองคำกำลังเป็น "เทรนด์มีแรงส่ง" (Hurst ${hurst}) → ใช้ท่า Follow Trend / Breakout (PB_TREND, PB_SWITCH)`
      : hurst <= 0.44
        ? `ตลาดทองคำกำลังเป็น "เด้งในกรอบ" (Hurst ${hurst}) → ใช้ท่า Mean-Reversion ดักสวนที่ขอบสภาพคล่อง (PB_RANGE)`
        : `ตลาดทองคำอยู่ในเฟส "เปลี่ยนโครงสร้าง / สุ่ม" (Hurst ${hurst}) → ลด Lot และรอแท่ง H1 ปิดยืนยันชัดเจน`;

  const cards: QuantModelCard[] = [
    {
      id: 'hurst',
      name_en: 'Hurst Exponent (H)',
      name_th: 'ตัววัดนิสัยตลาด (เทรนด์ vs ไซด์เวย์)',
      value_display: `H = ${hurst}`,
      status_label: hurst >= 0.56 ? 'TRENDING (วิ่งตามเทรนด์)' : hurst <= 0.44 ? 'MEAN-REVERTING (เด้งในกรอบ)' : 'RANDOM / TRANSITION',
      status_tone: hurst >= 0.56 ? 'green' : hurst <= 0.44 ? 'blue' : 'gold',
      what_it_is_th: 'สูตร Quant ระดับกองทุนเฮดจ์ฟันด์ใช้วัดว่ากราฟตอนนี้ "วิ่งเป็นเทรนด์จริง" (>0.55) หรือ "แกว่งกลับเข้าหาค่าเฉลี่ย" (<0.45)',
      live_reading_th: hurst >= 0.56 ? `ค่า ${hurst} สูงกว่า 0.55 แปลว่าแรงส่งต่อเนื่องดี การเบรกแนวมีโอกาสไปต่อสูง` : hurst <= 0.44 ? `ค่า ${hurst} ต่ำกว่า 0.45 แปลว่าราคามักเด้งกลับเข้าหาค่ากลาง ไม่ค่อยไปไกล` : `ค่า ${hurst} อยู่ช่วงกลาง 0.45–0.55 ตลาดยังเลือกทางไม่ขาด`,
      how_to_trade_th: hurst >= 0.56 ? 'ห้ามสวนเทรนด์! ใช้ PB_TREND ย่อเข้าหรือ PB_SWITCH ตาม Breakout' : hurst <= 0.44 ? 'เหมาะดัก Fade ที่แนวต้าน/แนวรับสภาพคล่อง' : 'ลดขนาด Lot ลง 25–35% และรอแท่งคอนเฟิร์มปิดก่อนเข้า',
    },
    {
      id: 'zscore',
      name_en: 'Price Z-Score (20 / 50)',
      name_th: 'ระยะยืดตัวทางสถิติ (Z-Score)',
      value_display: `Z20: ${z20 >= 0 ? '+' : ''}${z20}σ`,
      status_label: Math.abs(z20) >= 2.0 ? 'EXTREME STRETCH (ยืดเกิน!)' : Math.abs(z20) >= 1.2 ? 'EXTENDED (เริ่มตึง)' : 'FAIR VALUE (ใกล้ค่ากลาง)',
      status_tone: Math.abs(z20) >= 2.0 ? 'red' : Math.abs(z20) >= 1.2 ? 'gold' : 'green',
      what_it_is_th: 'วัดว่าราคาตอนนี้วิ่งห่างจากค่าเฉลี่ยกี่เท่าของส่วนเบี่ยงเบนมาตรฐาน (σ) — ปกติราคาจะอยู่ในกรอบ ±2σ ถึง 95% ของเวลา',
      live_reading_th: `Z20 = ${z20}σ · Z50 = ${z50}σ — ${z20 >= 2 ? 'ราคาดีดสูงกว่าปกติมาก (> +2σ)' : z20 <= -2 ? 'ราคาทุบลงลึกกว่าปกติมาก (< -2σ)' : 'ราคายังอยู่ในระยะปกติ ไม่ตึงเกินไป'}`,
      how_to_trade_th: z20 >= 1.8 ? 'ห้ามไล่ Buy เด็ดขาด! รอย่อกลับเข้าหา Z=0 (EMA20/VWAP) หรือรอพินบาร์กลับตัวลง' : z20 <= -1.8 ? 'ห้ามไล่ Sell! จับตาจังหวะดีดกลับขึ้นหาค่ากลาง' : 'สามารถวางแผนเข้าเทรดตามโครงสร้างและโซนสภาพคล่องได้ตามปกติ',
    },
    {
      id: 'parkinson',
      name_en: 'Parkinson Volatility Regime',
      name_th: 'ความผันผวนจริง & ระยะ SL ที่เหมาะสม',
      value_display: `${recentVol}% (P${volPct})`,
      status_label: volPct >= 80 ? 'HIGH VOLATILITY' : volPct <= 25 ? 'LOW VOL (บีบอัด)' : 'NORMAL VOL',
      status_tone: volPct >= 80 ? 'red' : volPct <= 25 ? 'blue' : 'green',
      what_it_is_th: 'วัดความผันผวนจริงจากกรอบ High–Low ของแท่งเทียน (แม่นกว่าดูแค่ราคาปิดถึง 5 เท่า) แล้วเทียบเปอร์เซ็นไทล์กับช่วงที่ผ่านมา',
      live_reading_th: `ความผันผวนตอนนี้อยู่ที่เปอร์เซ็นไทล์ ${volPct}% · ระยะเหวี่ยง 95% ต่อแท่ง (VaR 95%) = ±$${var95Usd}`,
      how_to_trade_th: `ตั้ง Stop Loss ทองคำตอนนี้ไม่ควรแคบกว่า $${recSlUsd} (1.6×ATR) เพื่อกันโดนไส้สะบัดกิน SL ฟรี`,
    },
    {
      id: 'ror',
      name_en: 'Risk of Ruin & VaR Guard',
      name_th: 'โอกาสชน DD 10% (คำนวณคณิตศาสตร์)',
      value_display: `${rorPct}%`,
      status_label: rorPct <= 5 ? 'INSTITUTIONAL SAFE' : rorPct <= 20 ? 'MODERATE RISK' : 'DANGER — ลด RISK!',
      status_tone: rorPct <= 5 ? 'green' : rorPct <= 20 ? 'gold' : 'red',
      what_it_is_th: 'คำนวณความน่าจะเป็นที่พอร์ตจะโดน Drawdown -10% จากค่า Risk%, Win Rate และ R:R ปัจจุบันของคุณ',
      live_reading_th: `พอร์ต $${balance.toLocaleString()} เสี่ยง ${riskPct}% ($${((balance * riskPct) / 100).toFixed(0)}/ไม้) ที่ WR ${winRatePct}% RR ${rr}R → โอกาสชน DD 10% = ${rorPct}%`,
      how_to_trade_th: rorPct <= 5 ? 'ความเสี่ยงอยู่ในระดับกองทุนปลอดภัย สามารถรันแผนต่อเนื่องได้' : 'ลด Risk/Trade ลงเหลือ 0.5–0.8% หรือเพิ่ม R:R อย่างน้อย 2.0R เพื่อให้โอกาสชน DD ต่ำกว่า 5%',
    },
    {
      id: 'autocorr',
      name_en: 'Lag-1 Autocorrelation (ρ₁)',
      name_th: 'แรงส่งต่อเนื่อง vs สับขาหลอก',
      value_display: `ρ₁ = ${autocorr >= 0 ? '+' : ''}${autocorr}`,
      status_label: autocorr >= 0.08 ? 'MOMENTUM PERSIST' : autocorr <= -0.08 ? 'CHOP / SNAPBACK' : 'NEUTRAL FLOW',
      status_tone: autocorr >= 0.08 ? 'green' : autocorr <= -0.08 ? 'red' : 'blue',
      what_it_is_th: 'วัดว่าแท่งเทียนถัดไปมักจะ "วิ่งต่อทางเดียวกับแท่งก่อนหน้า" (ค่าบวก) หรือ "สวนกลับแท่งก่อนหน้า" (ค่าลบ)',
      live_reading_th: autocorr >= 0.08 ? 'แท่งเทียนมีแรงส่งต่อเนื่อง (Momentum) ปิดเขียวแล้วมักเขียวต่อ' : autocorr <= -0.08 ? 'ตลาดกำลังสับขาหลอก (Snapback) ปิดแรงแล้วมักดึงสวนทันที' : 'การวิ่งแต่ละแท่งเป็นอิสระต่อกัน',
      how_to_trade_th: autocorr >= 0.08 ? 'เหมาะปล่อยรันกำไรไป TP2/TP3 และเลื่อน Trailing Stop' : autocorr <= -0.08 ? 'เน้นเก็บกำไรไวที่ TP1 (1.2R) แล้วกันหน้าทุน (BE) เร็วที่สุด' : 'แบ่งปิดครึ่งไม้ที่ TP1 และรันที่เหลือตามแผน v3.08',
    },
  ];

  return {
    hurst,
    zscore20: z20,
    zscore50: z50,
    parkinson_vol_ann_pct: recentVol,
    vol_percentile: volPct,
    autocorr_lag1: autocorr,
    var_95_1bar_usd: var95Usd,
    recommended_sl_usd: recSlUsd,
    analytical_ror_pct: rorPct,
    overall_regime_th: overallRegime,
    cards,
  };
}
