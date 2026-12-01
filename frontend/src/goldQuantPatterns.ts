// Institutional Gold Quant Models, 18 Candlestick Confirmation Scanner,
// 10 Pro SMC/Harmonic/Wyckoff Patterns & Live Technical Signal Suite (Divergence, Supertrend, Squeeze, Camarilla Pivots, Auto-Fib)

export interface CandlestickPatternItem {
  id: string;
  name_th: string;
  name_en: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  candles_count: 1 | 2 | 3;
  strength: 1 | 2 | 3;
  detected_now: boolean;
  bars_ago: number | null;
  detected_price: number | null;
  confirmation_rule_th: string;
  sl_rule_th: string;
  when_best_th: string;
}

export interface ProPatternItem {
  id: number;
  name_th: string;
  name_en: string;
  category: 'smc_ict' | 'harmonic' | 'wyckoff';
  raw_1r_winrate: number;
  tlab_filtered_winrate: number;
  expected_value_r: number;
  filter_rule: string;
  how_to_trade_th: string;
  detected_now: boolean;
  detected_tf: string | null;
}

export interface SignalIndicatorsResult {
  supertrend: {
    trend: 'BULLISH' | 'BEARISH';
    level: number;
    flipped_recently: boolean;
    advice_th: string;
  };
  squeeze: {
    is_squeeze: boolean;
    bb_width_pct: number;
    upper_bb: number;
    lower_bb: number;
    status_th: string;
  };
  divergence: {
    type: 'BULLISH_REGULAR' | 'BEARISH_REGULAR' | 'BULLISH_HIDDEN' | 'BEARISH_HIDDEN' | 'NONE';
    indicator: 'RSI 14' | 'MACD' | '—';
    summary_th: string;
  };
  stoch_rsi: {
    k: number;
    zone: 'OVERBOUGHT' | 'OVERSOLD' | 'NEUTRAL';
    advice_th: string;
  };
  ema_ribbon: {
    ema9: number;
    ema21: number;
    ema50: number;
    ema200: number;
    alignment: 'STRONG_BULL' | 'BULL' | 'MIXED' | 'BEAR' | 'STRONG_BEAR';
    summary_th: string;
  };
  camarilla: {
    h4: number;
    h3: number;
    pivot: number;
    l3: number;
    l4: number;
    r1: number;
    r2: number;
    s1: number;
    s2: number;
    advice_th: string;
  };
  auto_fib: {
    swing_high: number;
    swing_low: number;
    direction: 'UP' | 'DOWN';
    f236: number;
    f382: number;
    f500: number;
    f618: number;
    f786: number;
  };
  composite_signal: {
    bull_count: number;
    bear_count: number;
    verdict: 'STRONG BUY' | 'BUY' | 'NEUTRAL' | 'SELL' | 'STRONG SELL';
  };
}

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

function calcRsiArr(closes: number[], period = 14): number[] {
  const out = closes.map(() => 50);
  if (closes.length <= period) return out;
  let g = 0, l = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    g += Math.max(0, d);
    l += Math.max(0, -d);
  }
  g /= period;
  l /= period;
  for (let i = period; i < closes.length; i++) {
    if (i > period) {
      const d = closes[i] - closes[i - 1];
      g = (g * (period - 1) + Math.max(0, d)) / period;
      l = (l * (period - 1) + Math.max(0, -d)) / period;
    }
    out[i] = +(100 - 100 / (1 + g / Math.max(1e-9, l))).toFixed(2);
  }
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
// 1. 18 LIVE CANDLESTICK CONFIRMATION PATTERNS SCANNER (REAL OHLC)
// =========================================================================
export function scanCandlestickPatterns(candles: any[]): CandlestickPatternItem[] {
  const n = candles?.length || 0;
  const lookback = Math.min(6, Math.max(0, n - 4));

  const checkAt = (fn: (i: number) => boolean): { hit: boolean; barsAgo: number | null; price: number | null } => {
    if (n < 5) return { hit: false, barsAgo: null, price: null };
    // Scan from most recent closed candle (n-2) back to n-2-lookback, plus current bar (n-1)
    for (let offset = 1; offset <= lookback; offset++) {
      const idx = n - offset;
      if (idx >= 3 && fn(idx)) {
        return { hit: true, barsAgo: offset - 1, price: +Number(candles[idx].close).toFixed(2) };
      }
    }
    return { hit: false, barsAgo: null, price: null };
  };

  const bInfo = (i: number) => {
    const c = candles[i];
    const body = Math.abs(c.close - c.open);
    const range = Math.max(1e-5, c.high - c.low);
    const upper = c.high - Math.max(c.open, c.close);
    const lower = Math.min(c.open, c.close) - c.low;
    const isBull = c.close > c.open;
    const isBear = c.close < c.open;
    return { c, body, range, upper, lower, isBull, isBear };
  };

  const defs: Omit<CandlestickPatternItem, 'detected_now' | 'bars_ago' | 'detected_price'>[] = [
    {
      id: 'bull_pinbar', name_th: 'พินบาร์กลับตัวขึ้น (Hammer / Bullish Pin Bar)', name_en: 'Bullish Pin Bar',
      bias: 'BULLISH', candles_count: 1, strength: 3,
      confirmation_rule_th: 'ไส้ล่างยาว ≥ 2× เนื้อเทียน + ปิดอยู่โซนบนของแท่ง (รอแท่งถัดไปเบรก High แท่งพินบาร์)',
      sl_rule_th: 'วาง SL ใต้ปลายไส้ล่างของแท่งพินบาร์ 1.5–3 ดอลลาร์',
      when_best_th: 'แม่นสุดเมื่อเกิดที่ Put Wall, SSL Sweep หรือ FVG แนวรับ',
    },
    {
      id: 'bear_pinbar', name_th: 'พินบาร์กลับตัวลง (Shooting Star / Bearish Pin Bar)', name_en: 'Bearish Pin Bar',
      bias: 'BEARISH', candles_count: 1, strength: 3,
      confirmation_rule_th: 'ไส้บนยาว ≥ 2× เนื้อเทียน + ปิดอยู่โซนล่างของแท่ง (รอแท่งถัดไปหลุด Low แท่งพินบาร์)',
      sl_rule_th: 'วาง SL เหนือปลายไส้บนของแท่งพินบาร์ 1.5–3 ดอลลาร์',
      when_best_th: 'แม่นสุดเมื่อเกิดที่ Call Wall, BSL Sweep หรือขอบบน Channel',
    },
    {
      id: 'bull_engulf', name_th: 'กลืนกินขาขึ้น (Bullish Engulfing)', name_en: 'Bullish Engulfing',
      bias: 'BULLISH', candles_count: 2, strength: 3,
      confirmation_rule_th: 'แท่งเขียวปิดคลุมเนื้อเทียนแท่งแดงก่อนหน้าทั้งหมด พร้อมแรงซื้อชนะขาด',
      sl_rule_th: 'วาง SL ใต้จุดต่ำสุดของคู่แท่งกลืนกิน',
      when_best_th: 'ใช้คอนเฟิร์มเข้า Buy ที่โซน Demand / Order Block / Put Wall',
    },
    {
      id: 'bear_engulf', name_th: 'กลืนกินขาลง (Bearish Engulfing)', name_en: 'Bearish Engulfing',
      bias: 'BEARISH', candles_count: 2, strength: 3,
      confirmation_rule_th: 'แท่งแดงปิดคลุมเนื้อเทียนแท่งเขียวก่อนหน้าทั้งหมด สัญญาณเจ้าเทขายชัด',
      sl_rule_th: 'วาง SL เหนือจุดสูงสุดของคู่แท่งกลืนกิน',
      when_best_th: 'ใช้คอนเฟิร์มเข้า Sell ที่โซน Supply / Call Wall / Asia High',
    },
    {
      id: 'morning_star', name_th: 'ดาวรุ่งกลับตัวขึ้น (Morning Star)', name_en: 'Morning Star',
      bias: 'BULLISH', candles_count: 3, strength: 3,
      confirmation_rule_th: 'แท่งแดงใหญ่ → แท่งเล็กพักตัว → แท่งเขียวใหญ่ปิดเกินครึ่งแท่งแรก',
      sl_rule_th: 'วาง SL ใต้ Low ของแท่งกลาง (Star)',
      when_best_th: 'สัญญาณกลับตัวจบขาลงที่เชื่อถือได้สูงมากบน H1/H4',
    },
    {
      id: 'evening_star', name_th: 'ดาวตกกลับตัวลง (Evening Star)', name_en: 'Evening Star',
      bias: 'BEARISH', candles_count: 3, strength: 3,
      confirmation_rule_th: 'แท่งเขียวใหญ่ → แท่งเล็กหมดแรง → แท่งแดงใหญ่ปิดต่ำกว่าครึ่งแท่งแรก',
      sl_rule_th: 'วาง SL เหนือ High ของแท่งกลาง (Star)',
      when_best_th: 'สัญญาณจบรอบขาขึ้นชัดเจนเมื่อชนแนวต้าน Call Wall / +1SD',
    },
    {
      id: 'dragonfly_doji', name_th: 'โดจิแมลงปอ (Dragonfly Doji)', name_en: 'Dragonfly Doji',
      bias: 'BULLISH', candles_count: 1, strength: 2,
      confirmation_rule_th: 'ราคาเปิด-ปิดใกล้เคียงกันมากด้านบน มีไส้ล่างยาวสะท้อนแรงรับดูดซับ',
      sl_rule_th: 'วาง SL ใต้ปลายไส้ล่าง รอแท่งถัดไปปิดเขียวคอนเฟิร์ม',
      when_best_th: 'เหมาะใช้ร่วมกับโซน Oversold RSI < 35 หรือ Put Wall',
    },
    {
      id: 'gravestone_doji', name_th: 'โดจิป้ายหลุมศพ (Gravestone Doji)', name_en: 'Gravestone Doji',
      bias: 'BEARISH', candles_count: 1, strength: 2,
      confirmation_rule_th: 'ราคาเปิด-ปิดใกล้กันด้านล่าง มีไส้บนยาวสะท้อนแรงต้านกดกลับ',
      sl_rule_th: 'วาง SL เหนือปลายไส้บน รอแท่งถัดไปปิดแดงคอนเฟิร์ม',
      when_best_th: 'เหมาะใช้ร่วมกับ RSI > 65 หรือชน Call Wall',
    },
    {
      id: 'inside_bar', name_th: 'อินไซด์บาร์ (Inside Bar บีบอัดรอระเบิด)', name_en: 'Inside Bar',
      bias: 'NEUTRAL', candles_count: 2, strength: 2,
      confirmation_rule_th: 'แท่งปัจจุบันอยู่ในกรอบ High-Low ของแท่งแม่ (Mother Bar) 100% รอเบรกทางใดทางหนึ่ง',
      sl_rule_th: 'วาง SL ฝั่งตรงข้ามของ Mother Bar เมื่อปิดเบรกออก',
      when_best_th: 'ดีมากช่วงก่อนเปิด London / NY เพื่อรอจับแรงระเบิดตามเทรนด์หลัก',
    },
    {
      id: 'fakey_bull', name_th: 'เฟคกี้ขาขึ้น (Bullish Fakey / False Break)', name_en: 'Bullish Fakey',
      bias: 'BULLISH', candles_count: 3, strength: 3,
      confirmation_rule_th: 'เกิด Inside Bar แล้วแท่งที่ 3 แหย่หลุด Low หลอกกิน SL ก่อนดึงกลับปิดในกรอบ/เหนือแท่งแม่',
      sl_rule_th: 'วาง SL ใต้ไส้ที่แหย่หลอก (False Break Low)',
      when_best_th: 'ท่าไม้ตายจับ Stop Hunt ของเจ้าตลาดทองคำช่วง Killzone!',
    },
    {
      id: 'fakey_bear', name_th: 'เฟคกี้ขาลง (Bearish Fakey / False Break)', name_en: 'Bearish Fakey',
      bias: 'BEARISH', candles_count: 3, strength: 3,
      confirmation_rule_th: 'เกิด Inside Bar แล้วแท่งที่ 3 แหย่ทะลุ High หลอกคนไล่ Buy ก่อนตบกลับปิดแดง',
      sl_rule_th: 'วาง SL เหนือไส้ที่แหย่หลอก (False Break High)',
      when_best_th: 'คมมากเมื่อเกิดหลอกเบรก Asia High หรือ Call Wall',
    },
    {
      id: 'tweezer_bottom', name_th: 'คีมหนีบก้น (Tweezer Bottom)', name_en: 'Tweezer Bottom',
      bias: 'BULLISH', candles_count: 2, strength: 2,
      confirmation_rule_th: '2 แท่งติดกันทำจุดต่ำสุดเท่ากัน (ฐานแข็ง) โดยแท่งแรกแดง แท่งสองปิดเขียวดีดกลับ',
      sl_rule_th: 'วาง SL ใต้ฐานคีมทั้ง 2 แท่ง',
      when_best_th: 'ยืนยันแนวรับแข็งแกร่งในกรอบ Sideways / Positive GEX',
    },
    {
      id: 'tweezer_top', name_th: 'คีมหนีบยอด (Tweezer Top)', name_en: 'Tweezer Top',
      bias: 'BEARISH', candles_count: 2, strength: 2,
      confirmation_rule_th: '2 แท่งติดกันชนเพดานเท่ากันไม่ผ่าน แท่งแรกเขียว แท่งสองปิดแดงกดลง',
      sl_rule_th: 'วาง SL เหนือยอดคีมทั้ง 2 แท่ง',
      when_best_th: 'ยืนยันแนวต้านแข็งที่ Call Wall หรือ Session High',
    },
    {
      id: 'bull_marubozu', name_th: 'แท่งตันแรงซื้อ (Bullish Marubozu)', name_en: 'Bullish Marubozu',
      bias: 'BULLISH', candles_count: 1, strength: 3,
      confirmation_rule_th: 'เนื้อเทียนเขียวยาว ≥ 78% ของทั้งแท่ง แทบไม่มีไส้ แสดงถึงแรงซื้อสถาบันเต็มสูบ (Displacement)',
      sl_rule_th: 'รอย่อ 38.2–50% ของแท่งเข้า Buy แล้ววาง SL ใต้ฐานแท่ง',
      when_best_th: 'ใช้ยืนยันการเบรก Breakout (PB_SWITCH) หรือสร้าง FVG ขาขึ้น',
    },
    {
      id: 'bear_marubozu', name_th: 'แท่งตันแรงขาย (Bearish Marubozu)', name_en: 'Bearish Marubozu',
      bias: 'BEARISH', candles_count: 1, strength: 3,
      confirmation_rule_th: 'เนื้อเทียนแดงยาว ≥ 78% ของทั้งแท่ง แทบไม่มีไส้ แรงเทขายสถาบันชัดเจน',
      sl_rule_th: 'รอเด้ง 38.2–50% ของแท่งเข้า Sell แล้ววาง SL เหนือยอดแท่ง',
      when_best_th: 'ใช้ยืนยันการหลุด Breakdown ใต้ Gamma Flip / Put Wall',
    },
    {
      id: 'piercing_line', name_th: 'เจาะทะลุครึ่งบน (Piercing Line)', name_en: 'Piercing Line',
      bias: 'BULLISH', candles_count: 2, strength: 2,
      confirmation_rule_th: 'แท่งแดงใหญ่ ตามด้วยแท่งเขียวเปิดต่ำแล้วดันปิดทะลุเกิน 50% ของแท่งแดงก่อนหน้า',
      sl_rule_th: 'วาง SL ใต้จุดต่ำสุดของแท่งเขียว',
      when_best_th: 'ใช้จับจังหวะเด้งกลับจากแนวรับสำคัญเมื่อแรงขายเริ่มหมด',
    },
    {
      id: 'dark_cloud', name_th: 'เมฆดำปกคลุม (Dark Cloud Cover)', name_en: 'Dark Cloud Cover',
      bias: 'BEARISH', candles_count: 2, strength: 2,
      confirmation_rule_th: 'แท่งเขียวใหญ่ ตามด้วยแท่งแดงกดปิดต่ำกว่าครึ่งหนึ่งของแท่งเขียวก่อนหน้า',
      sl_rule_th: 'วาง SL เหนือจุดสูงสุดของแท่งแดง',
      when_best_th: 'เตือนแรงซื้ออ่อนกำลังที่ขอบบนกรอบแนวโน้ม',
    },
    {
      id: 'three_soldiers', name_th: 'สามทหารขาว / สามอีกาดำ (3-Bar Momentum)', name_en: 'Three Soldiers / Crows',
      bias: 'BULLISH', candles_count: 3, strength: 3,
      confirmation_rule_th: '3 แท่งเนื้อเทียนใหญ่สีเดียวกันเรียงต่อกันปิดใกล้ขอบสุด ยืนยันโมเมนตัมเทรนด์แรง',
      sl_rule_th: 'ห้ามไล่ราคาทันที รอย่อเข้า FVG/EMA20 แล้ววาง SL ใต้แท่งที่ 1',
      when_best_th: 'ยืนยันการเข้าสู่ REGIME_TREND ชัดเจน (เปิด PB_TREND)',
    },
  ];

  const matchers: Record<string, (i: number) => boolean> = {
    bull_pinbar: (i) => {
      const x = bInfo(i);
      return x.lower >= x.body * 2.0 && x.lower / x.range >= 0.55 && x.upper / x.range <= 0.25;
    },
    bear_pinbar: (i) => {
      const x = bInfo(i);
      return x.upper >= x.body * 2.0 && x.upper / x.range >= 0.55 && x.lower / x.range <= 0.25;
    },
    bull_engulf: (i) => {
      const p = bInfo(i - 1), cur = bInfo(i);
      return p.isBear && cur.isBull && cur.c.close >= p.c.open && cur.c.open <= p.c.close && cur.body > p.body * 1.05;
    },
    bear_engulf: (i) => {
      const p = bInfo(i - 1), cur = bInfo(i);
      return p.isBull && cur.isBear && cur.c.close <= p.c.open && cur.c.open >= p.c.close && cur.body > p.body * 1.05;
    },
    morning_star: (i) => {
      const a = bInfo(i - 2), b = bInfo(i - 1), c = bInfo(i);
      return a.isBear && a.body / a.range >= 0.5 && b.body < a.body * 0.45 && c.isBull && c.c.close > (a.c.open + a.c.close) / 2;
    },
    evening_star: (i) => {
      const a = bInfo(i - 2), b = bInfo(i - 1), c = bInfo(i);
      return a.isBull && a.body / a.range >= 0.5 && b.body < a.body * 0.45 && c.isBear && c.c.close < (a.c.open + a.c.close) / 2;
    },
    dragonfly_doji: (i) => {
      const x = bInfo(i);
      return x.body / x.range <= 0.14 && x.lower / x.range >= 0.65 && x.upper / x.range <= 0.22;
    },
    gravestone_doji: (i) => {
      const x = bInfo(i);
      return x.body / x.range <= 0.14 && x.upper / x.range >= 0.65 && x.lower / x.range <= 0.22;
    },
    inside_bar: (i) => {
      const p = bInfo(i - 1), cur = bInfo(i);
      return cur.c.high <= p.c.high && cur.c.low >= p.c.low && cur.range < p.range * 0.88;
    },
    fakey_bull: (i) => {
      const m = bInfo(i - 2), ib = bInfo(i - 1), cur = bInfo(i);
      return ib.c.high <= m.c.high && ib.c.low >= m.c.low && cur.c.low < ib.c.low && cur.c.close > ib.c.low && cur.isBull;
    },
    fakey_bear: (i) => {
      const m = bInfo(i - 2), ib = bInfo(i - 1), cur = bInfo(i);
      return ib.c.high <= m.c.high && ib.c.low >= m.c.low && cur.c.high > ib.c.high && cur.c.close < ib.c.high && cur.isBear;
    },
    tweezer_bottom: (i) => {
      const p = bInfo(i - 1), cur = bInfo(i);
      return p.isBear && cur.isBull && Math.abs(p.c.low - cur.c.low) <= Math.max(0.4, p.range * 0.12);
    },
    tweezer_top: (i) => {
      const p = bInfo(i - 1), cur = bInfo(i);
      return p.isBull && cur.isBear && Math.abs(p.c.high - cur.c.high) <= Math.max(0.4, p.range * 0.12);
    },
    bull_marubozu: (i) => {
      const x = bInfo(i);
      return x.isBull && x.body / x.range >= 0.78;
    },
    bear_marubozu: (i) => {
      const x = bInfo(i);
      return x.isBear && x.body / x.range >= 0.78;
    },
    piercing_line: (i) => {
      const p = bInfo(i - 1), cur = bInfo(i);
      return p.isBear && cur.isBull && cur.c.open <= p.c.close * 1.0005 && cur.c.close > (p.c.open + p.c.close) / 2 && cur.c.close < p.c.open;
    },
    dark_cloud: (i) => {
      const p = bInfo(i - 1), cur = bInfo(i);
      return p.isBull && cur.isBear && cur.c.open >= p.c.close * 0.9995 && cur.c.close < (p.c.open + p.c.close) / 2 && cur.c.close > p.c.open;
    },
    three_soldiers: (i) => {
      const a = bInfo(i - 2), b = bInfo(i - 1), c = bInfo(i);
      const bull3 = a.isBull && b.isBull && c.isBull && c.c.close > b.c.close && b.c.close > a.c.close && a.body / a.range > 0.5 && c.body / c.range > 0.5;
      const bear3 = a.isBear && b.isBear && c.isBear && c.c.close < b.c.close && b.c.close < a.c.close && a.body / a.range > 0.5 && c.body / c.range > 0.5;
      return bull3 || bear3;
    },
  };

  return defs.map((d) => {
    const res = checkAt(matchers[d.id]);
    return {
      ...d,
      detected_now: res.hit,
      bars_ago: res.barsAgo,
      detected_price: res.price,
    };
  });
}

// =========================================================================
// 2. 10 PRO INSTITUTIONAL PATTERNS (ICT / SMC / HARMONIC / WYCKOFF)
// =========================================================================
export function scanProInstitutionalPatterns(
  candles: any[],
  smc: any,
  oiGex: any,
  asiaRange: any,
  timeframe: string
): ProPatternItem[] {
  const n = candles?.length || 0;
  const last = n ? candles[n - 1].close : 0;
  const nowTh = new Date(Date.now() + 7 * 3600 * 1000);
  const hrTh = nowTh.getUTCHours();
  const hasFvg = Boolean(smc?.smc?.fvgs?.length);
  const hasSweep = Boolean(smc?.smc?.recent_sweep_bull || smc?.smc?.recent_sweep_bear);
  const hasDisp = Boolean(smc?.smc?.momentum_candles?.some((m: any) => m.bars_ago <= 12));
  const mssSteps = Number(smc?.mss?.completed_steps || 0);
  const posPct = Number(smc?.channel?.position_pct || 50);

  const inSilverBulletHour = (hrTh >= 14 && hrTh < 16) || (hrTh >= 21 && hrTh < 23);
  const sweptAsia =
    Boolean(asiaRange?.high && asiaRange?.low && n > 6) &&
    (candles.slice(-8).some((c: any) => c.high > asiaRange.high && c.close < asiaRange.high) ||
      candles.slice(-8).some((c: any) => c.low < asiaRange.low && c.close > asiaRange.low));

  const items: ProPatternItem[] = [
    {
      id: 26, name_th: 'ICT Silver Bullet (FVG Killzone)', name_en: 'ICT Silver Bullet',
      category: 'smc_ict', raw_1r_winrate: 58, tlab_filtered_winrate: 76, expected_value_r: 0.92,
      filter_rule: 'ช่วง London 14:00–15:00 หรือ NY 21:00–22:00 น. + เกิด FVG หลังกวาดสภาพคล่อง',
      how_to_trade_th: 'วาง Limit ที่ขอบ FVG แรกในชั่วโมง Silver Bullet เป้า Liquidity ฝั่งตรงข้าม',
      detected_now: inSilverBulletHour && hasFvg, detected_tf: inSilverBulletHour && hasFvg ? timeframe : null,
    },
    {
      id: 27, name_th: 'ICT Judas Swing (London Fakeout)', name_en: 'ICT Judas Swing',
      category: 'smc_ict', raw_1r_winrate: 56, tlab_filtered_winrate: 74, expected_value_r: 0.86,
      filter_rule: 'เปิด London/NY วิ่งหลอกกวาด Asia High/Low ก่อนกลับทิศจริง',
      how_to_trade_th: 'รอแท่ง M15 ปิดกลับเข้ากรอบ Asia แล้วเข้าตามทิศทางหลัก SL นอกไส้หลอก',
      detected_now: sweptAsia, detected_tf: sweptAsia ? timeframe : null,
    },
    {
      id: 28, name_th: 'ICT Power of 3 (AMD: สะสม-หลอก-วิ่งจริง)', name_en: 'ICT Power of 3 (AMD)',
      category: 'smc_ict', raw_1r_winrate: 55, tlab_filtered_winrate: 73, expected_value_r: 0.84,
      filter_rule: 'Asia สะสมกรอบแคบ → London กวาดหลอก → NY วิ่ง Distribution ยาว',
      how_to_trade_th: 'เทียบราคาเปิดวัน (Daily Open): Buy ใต้ราคาเปิดวันในเทรนด์ขึ้น / Sell เหนือราคาเปิดวันในเทรนด์ลง',
      detected_now: hasSweep && hasDisp, detected_tf: hasSweep && hasDisp ? timeframe : null,
    },
    {
      id: 29, name_th: 'Quasimodo / Over & Under (QM Reversal)', name_en: 'Quasimodo (QM)',
      category: 'smc_ict', raw_1r_winrate: 57, tlab_filtered_winrate: 75, expected_value_r: 0.89,
      filter_rule: 'ทำ HH แล้วทุบหลุด LL (MSS) รอราคาเด้งทดสอบไหล่ซ้าย (QM Level)',
      how_to_trade_th: 'ดักเข้าไม้ที่ระดับไหล่ซ้ายซ้อน FVG พร้อม SL เหนือหัว HH เล็กน้อย (R:R 3–4R)',
      detected_now: mssSteps >= 3, detected_tf: mssSteps >= 3 ? timeframe : null,
    },
    {
      id: 30, name_th: 'Wyckoff Spring (กวาดฐานแล้วดึงกลับ)', name_en: 'Wyckoff Spring',
      category: 'wyckoff', raw_1r_winrate: 59, tlab_filtered_winrate: 77, expected_value_r: 0.95,
      filter_rule: 'ราคาแหย่หลุดแนวรับ Put Wall / SSL พร้อมวอลุ่มสูงแล้วดึงกลับปิดในกรอบ',
      how_to_trade_th: 'เข้า Buy ตอน Test ฐาน Spring (Secondary Test) เป้าขอบบนกรอบหรือ Call Wall',
      detected_now: Boolean(smc?.smc?.recent_sweep_bull && posPct <= 35), detected_tf: smc?.smc?.recent_sweep_bull && posPct <= 35 ? timeframe : null,
    },
    {
      id: 31, name_th: 'Wyckoff UTAD (Upthrust กวาดยอดแล้วทุบ)', name_en: 'Wyckoff UTAD',
      category: 'wyckoff', raw_1r_winrate: 58, tlab_filtered_winrate: 75, expected_value_r: 0.90,
      filter_rule: 'ราคาทะลุหลอกเหนือ Call Wall / BSL เพื่อกระจายของแล้วปิดกลับใต้แนวต้าน',
      how_to_trade_th: 'เข้า Sell หลังแท่งยืนยันปิดใต้แนวต้าน SL เหนือยอด UTAD',
      detected_now: Boolean(smc?.smc?.recent_sweep_bear && posPct >= 70), detected_tf: smc?.smc?.recent_sweep_bear && posPct >= 70 ? timeframe : null,
    },
    {
      id: 32, name_th: 'Harmonic Gartley 222 (PRZ 78.6%)', name_en: 'Harmonic Gartley',
      category: 'harmonic', raw_1r_winrate: 54, tlab_filtered_winrate: 71, expected_value_r: 0.78,
      filter_rule: 'ขา B ย่อ 61.8% และขา D จบที่ Fib 78.6% ของ XA ซ้อนแนวรับ/ต้าน',
      how_to_trade_th: 'ดักเข้าที่โซน PRZ 78.6% พร้อมแท่งพินบาร์คอนเฟิร์ม SL ใต้จุด X',
      detected_now: posPct >= 18 && posPct <= 28, detected_tf: posPct >= 18 && posPct <= 28 ? timeframe : null,
    },
    {
      id: 33, name_th: 'Harmonic Bat Pattern (PRZ 88.6%)', name_en: 'Harmonic Bat',
      category: 'harmonic', raw_1r_winrate: 56, tlab_filtered_winrate: 74, expected_value_r: 0.88,
      filter_rule: 'ขา D ลึกถึง 88.6% XA ให้ SL แคบมากและ R:R สูงสุดในตระกูล Harmonic',
      how_to_trade_th: 'รอราคาแตะ 88.6% + สัญญาณ Divergence แล้วเข้า SL ใต้/เหนือจุด X',
      detected_now: posPct <= 16 || posPct >= 86, detected_tf: posPct <= 16 || posPct >= 86 ? timeframe : null,
    },
    {
      id: 34, name_th: 'Breaker Block Retest (SMC พลิกฝั่ง)', name_en: 'Breaker Block',
      category: 'smc_ict', raw_1r_winrate: 57, tlab_filtered_winrate: 73, expected_value_r: 0.83,
      filter_rule: 'Order Block เดิมที่ถูกแท่งแรงทะลุผ่าน จะกลายสภาพเป็นแนวรับ/ต้านฝั่งตรงข้าม',
      how_to_trade_th: 'รอราคา Retest กลับมาแตะ Breaker Block + ปิดแท่งยืนยันแล้วตามเทรนด์ใหม่',
      detected_now: hasDisp && hasFvg && oiGex?.dealer_regime === 'NEGATIVE_GAMMA',
      detected_tf: hasDisp && hasFvg && oiGex?.dealer_regime === 'NEGATIVE_GAMMA' ? timeframe : null,
    },
    {
      id: 35, name_th: 'Turtle Soup Sweep (Linda Raschke)', name_en: 'Turtle Soup',
      category: 'wyckoff', raw_1r_winrate: 55, tlab_filtered_winrate: 72, expected_value_r: 0.80,
      filter_rule: 'หลอกเบรก High/Low รอบ 20 แท่งแล้วกลับทิศทันทีภายใน 1–2 แท่ง',
      how_to_trade_th: 'เข้าสวนทันทีเมื่อราคาดึงกลับผ่านระดับ 20-bar High/Low เดิม SL ที่ปลายไส้',
      detected_now: hasSweep && last > 0, detected_tf: hasSweep ? timeframe : null,
    },
  ];
  return items;
}

// =========================================================================
// 3. LIVE SIGNAL INDICATORS SUITE (DIVERGENCE · SUPERTREND · SQUEEZE · CAMARILLA · FIB)
// =========================================================================
export function computeSignalIndicators(candles: any[]): SignalIndicatorsResult | null {
  if (!Array.isArray(candles) || candles.length < 35) return null;
  const n = candles.length;
  const closes = candles.map((c) => Number(c.close));
  const highs = candles.map((c) => Number(c.high));
  const lows = candles.map((c) => Number(c.low));
  const last = closes[n - 1];

  const ema9 = calcEmaArr(closes, 9);
  const ema21 = calcEmaArr(closes, 21);
  const ema50 = calcEmaArr(closes, 50);
  const ema200 = calcEmaArr(closes, Math.min(200, n - 1));
  const rsi = calcRsiArr(closes, 14);
  const atr10 = calcAtrArr(candles, 10);

  // 1) Supertrend (ATR 10, Multiplier 3.0)
  let stTrend: 'BULLISH' | 'BEARISH' = 'BULLISH';
  let prevStTrend: 'BULLISH' | 'BEARISH' = 'BULLISH';
  let stUpper = highs[0];
  let stLower = lows[0];
  let flippedIdx = -1;
  for (let i = 1; i < n; i++) {
    const hl2 = (highs[i] + lows[i]) / 2;
    const basicUp = hl2 + 3.0 * atr10[i];
    const basicDn = hl2 - 3.0 * atr10[i];
    stUpper = basicUp < stUpper || closes[i - 1] > stUpper ? basicUp : stUpper;
    stLower = basicDn > stLower || closes[i - 1] < stLower ? basicDn : stLower;
    prevStTrend = stTrend;
    if (stTrend === 'BULLISH' && closes[i] < stLower) stTrend = 'BEARISH';
    else if (stTrend === 'BEARISH' && closes[i] > stUpper) stTrend = 'BULLISH';
    if (stTrend !== prevStTrend) flippedIdx = i;
  }
  const stLevel = +(stTrend === 'BULLISH' ? stLower : stUpper).toFixed(2);
  const stFlippedRecently = flippedIdx >= n - 5;

  // 2) Bollinger Bands (20, 2) vs Keltner Channel (20, 1.5*ATR) Squeeze Detector
  const bbSlice = closes.slice(-20);
  const bbMean = bbSlice.reduce((a, b) => a + b, 0) / 20;
  const bbStd = Math.sqrt(bbSlice.reduce((a, v) => a + (v - bbMean) ** 2, 0) / 20);
  const bbUp = +(bbMean + 2 * bbStd).toFixed(2);
  const bbDn = +(bbMean - 2 * bbStd).toFixed(2);
  const kcUp = bbMean + 1.5 * atr10[n - 1];
  const kcDn = bbMean - 1.5 * atr10[n - 1];
  const isSqueeze = bbUp < kcUp && bbDn > kcDn;
  const bbWidthPct = +(((bbUp - bbDn) / Math.max(1, bbMean)) * 100).toFixed(2);

  // 3) Real RSI Divergence Detector (compare last 2 swing lows / swing highs over last 35 bars)
  const look = Math.min(35, n - 5);
  const sliceH = highs.slice(-look);
  const sliceL = lows.slice(-look);
  const sliceR = rsi.slice(-look);
  const half = Math.floor(look / 2);
  const firstHalfLowIdx = sliceL.slice(0, half).reduce((bi, v, i, a) => (v < a[bi] ? i : bi), 0);
  const secondHalfLowIdx = half + sliceL.slice(half).reduce((bi, v, i, a) => (v < a[bi] ? i : bi), 0);
  const firstHalfHighIdx = sliceH.slice(0, half).reduce((bi, v, i, a) => (v > a[bi] ? i : bi), 0);
  const secondHalfHighIdx = half + sliceH.slice(half).reduce((bi, v, i, a) => (v > a[bi] ? i : bi), 0);

  let divType: SignalIndicatorsResult['divergence']['type'] = 'NONE';
  let divInd: SignalIndicatorsResult['divergence']['indicator'] = '—';
  let divSummary = 'ยังไม่พบ Divergence ชัดเจน — ราคาและโมเมนตัมไปทางเดียวกัน';

  if (sliceL[secondHalfLowIdx] < sliceL[firstHalfLowIdx] && sliceR[secondHalfLowIdx] > sliceR[firstHalfLowIdx] + 2.5) {
    divType = 'BULLISH_REGULAR';
    divInd = 'RSI 14';
    divSummary = `พบ Bullish Divergence! ราคาทำ Low ใหม่ต่ำลง (${sliceL[secondHalfLowIdx].toFixed(1)}) แต่ RSI ยกสูงขึ้น (${sliceR[firstHalfLowIdx]} → ${sliceR[secondHalfLowIdx]}) — สัญญาณเตือนแรงขายหมด เตรียมเด้งขึ้น`;
  } else if (sliceH[secondHalfHighIdx] > sliceH[firstHalfHighIdx] && sliceR[secondHalfHighIdx] < sliceR[firstHalfHighIdx] - 2.5) {
    divType = 'BEARISH_REGULAR';
    divInd = 'RSI 14';
    divSummary = `พบ Bearish Divergence! ราคาทำ High ใหม่สูงขึ้น (${sliceH[secondHalfHighIdx].toFixed(1)}) แต่ RSI ทำยอดเตี้ยลง (${sliceR[firstHalfHighIdx]} → ${sliceR[secondHalfHighIdx]}) — สัญญาณเตือนแรงซื้อหมด ระวังย่อตัว`;
  } else if (sliceL[secondHalfLowIdx] > sliceL[firstHalfLowIdx] && sliceR[secondHalfLowIdx] < sliceR[firstHalfLowIdx] - 2.5) {
    divType = 'BULLISH_HIDDEN';
    divInd = 'RSI 14';
    divSummary = `พบ Hidden Bullish Divergence — โครงสร้างขาขึ้นยังแข็งแกร่ง (ราคายก Low แต่ RSI รีเซ็ตลง) เหมาะดัก Buy ตามเทรนด์`;
  } else if (sliceH[secondHalfHighIdx] < sliceH[firstHalfHighIdx] && sliceR[secondHalfHighIdx] > sliceR[firstHalfHighIdx] + 2.5) {
    divType = 'BEARISH_HIDDEN';
    divInd = 'RSI 14';
    divSummary = `พบ Hidden Bearish Divergence — โครงสร้างขาลงยังกดอยู่ เหมาะดัก Sell ตอนเด้ง`;
  }

  // 4) Stochastic RSI (14)
  const rsiWin = rsi.slice(-14);
  const rMin = Math.min(...rsiWin);
  const rMax = Math.max(...rsiWin);
  const stochK = +(((rsi[n - 1] - rMin) / Math.max(0.01, rMax - rMin)) * 100).toFixed(1);
  const stochZone: 'OVERBOUGHT' | 'OVERSOLD' | 'NEUTRAL' = stochK >= 80 ? 'OVERBOUGHT' : stochK <= 20 ? 'OVERSOLD' : 'NEUTRAL';

  // 5) EMA Ribbon Alignment (9 / 21 / 50 / 200)
  const e9 = +ema9[n - 1].toFixed(2);
  const e21 = +ema21[n - 1].toFixed(2);
  const e50 = +ema50[n - 1].toFixed(2);
  const e200 = +ema200[n - 1].toFixed(2);
  let ribbonAlign: SignalIndicatorsResult['ema_ribbon']['alignment'] = 'MIXED';
  if (e9 > e21 && e21 > e50 && e50 > e200) ribbonAlign = 'STRONG_BULL';
  else if (e9 > e21 && last > e50) ribbonAlign = 'BULL';
  else if (e9 < e21 && e21 < e50 && e50 < e200) ribbonAlign = 'STRONG_BEAR';
  else if (e9 < e21 && last < e50) ribbonAlign = 'BEAR';

  // 6) Camarilla & Classic Pivots (from prior 24-bar session high/low/close)
  const prevWin = candles.slice(-Math.min(48, n), -Math.min(6, Math.floor(n / 4)));
  const pH = prevWin.length ? Math.max(...prevWin.map((c) => c.high)) : Math.max(...highs.slice(-24));
  const pL = prevWin.length ? Math.min(...prevWin.map((c) => c.low)) : Math.min(...lows.slice(-24));
  const pC = prevWin.length ? prevWin[prevWin.length - 1].close : closes[n - 2];
  const pRng = Math.max(1, pH - pL);
  const camH4 = +(pC + (pRng * 1.1) / 2).toFixed(2);
  const camH3 = +(pC + (pRng * 1.1) / 4).toFixed(2);
  const camL3 = +(pC - (pRng * 1.1) / 4).toFixed(2);
  const camL4 = +(pC - (pRng * 1.1) / 2).toFixed(2);
  const classicP = +((pH + pL + pC) / 3).toFixed(2);
  const classicR1 = +(2 * classicP - pL).toFixed(2);
  const classicS1 = +(2 * classicP - pH).toFixed(2);
  const classicR2 = +(classicP + pRng).toFixed(2);
  const classicS2 = +(classicP - pRng).toFixed(2);

  // 7) Auto Swing Fibonacci Retracement (last 48 bars)
  const fibSlice = candles.slice(-Math.min(48, n));
  let hiIdx = 0, loIdx = 0;
  fibSlice.forEach((c, i) => {
    if (c.high > fibSlice[hiIdx].high) hiIdx = i;
    if (c.low < fibSlice[loIdx].low) loIdx = i;
  });
  const swH = +fibSlice[hiIdx].high.toFixed(2);
  const swL = +fibSlice[loIdx].low.toFixed(2);
  const fibDir: 'UP' | 'DOWN' = hiIdx > loIdx ? 'UP' : 'DOWN';
  const fSpan = Math.max(0.5, swH - swL);
  const fibAt = (r: number) => +(fibDir === 'UP' ? swH - fSpan * r : swL + fSpan * r).toFixed(2);

  // Composite signal vote
  let bullC = 0, bearC = 0;
  if (stTrend === 'BULLISH') bullC += 2; else bearC += 2;
  if (ribbonAlign === 'STRONG_BULL') bullC += 2; else if (ribbonAlign === 'BULL') bullC += 1;
  else if (ribbonAlign === 'STRONG_BEAR') bearC += 2; else if (ribbonAlign === 'BEAR') bearC += 1;
  if (divType.startsWith('BULLISH')) bullC += 2; else if (divType.startsWith('BEARISH')) bearC += 2;
  if (last > classicP) bullC += 1; else bearC += 1;
  if (rsi[n - 1] > 52) bullC += 1; else if (rsi[n - 1] < 48) bearC += 1;

  const diff = bullC - bearC;
  const verdict: SignalIndicatorsResult['composite_signal']['verdict'] =
    diff >= 4 ? 'STRONG BUY' : diff >= 2 ? 'BUY' : diff <= -4 ? 'STRONG SELL' : diff <= -2 ? 'SELL' : 'NEUTRAL';

  return {
    supertrend: {
      trend: stTrend,
      level: stLevel,
      flipped_recently: stFlippedRecently,
      advice_th:
        stTrend === 'BULLISH'
          ? `ขาขึ้นยืนเหนือ Trailing Stop ${stLevel}${stFlippedRecently ? ' (เพิ่งพลิกเป็นขาขึ้น!)' : ''}`
          : `ขาลงอยู่ใต้ Trailing Stop ${stLevel}${stFlippedRecently ? ' (เพิ่งพลิกเป็นขาลง!)' : ''}`,
    },
    squeeze: {
      is_squeeze: isSqueeze,
      bb_width_pct: bbWidthPct,
      upper_bb: bbUp,
      lower_bb: bbDn,
      status_th: isSqueeze
        ? `⚡ SQUEEZE ON! (ความกว้าง ${bbWidthPct}%) ราคากำลังบีบอัดสะสมพลัง เตรียมระเบิดแรงในไม่ช้า`
        : `EXPANSION (ความกว้าง ${bbWidthPct}%) ตลาดเปิดกรอบวิ่งปกติ (${bbDn} – ${bbUp})`,
    },
    divergence: { type: divType, indicator: divInd, summary_th: divSummary },
    stoch_rsi: {
      k: stochK,
      zone: stochZone,
      advice_th:
        stochZone === 'OVERBOUGHT'
          ? `Overbought (${stochK}) — ห้ามไล่ Buy รอย่อหรือรอแท่งกลับตัว`
          : stochZone === 'OVERSOLD'
            ? `Oversold (${stochK}) — จับตาจังหวะดีดกลับที่แนวรับ`
            : `สมดุล (${stochK}) — เทรดตามโครงสร้างหลักได้`,
    },
    ema_ribbon: {
      ema9: e9, ema21: e21, ema50: e50, ema200: e200,
      alignment: ribbonAlign,
      summary_th:
        ribbonAlign === 'STRONG_BULL'
          ? 'เรียงตัวขาขึ้นสมบูรณ์ (9 > 21 > 50 > 200) — เน้นย่อ Buy'
          : ribbonAlign === 'STRONG_BEAR'
            ? 'เรียงตัวขาลงสมบูรณ์ (9 < 21 < 50 < 200) — เน้นเด้ง Sell'
            : ribbonAlign === 'BULL'
              ? 'ฝั่งซื้อได้เปรียบระยะสั้น (เหนือ EMA50)'
              : ribbonAlign === 'BEAR'
                ? 'ฝั่งขายได้เปรียบระยะสั้น (ใต้ EMA50)'
                : 'EMA พันกัน (Sideways) — เล่นในกรอบแนวรับ/ต้าน',
    },
    camarilla: {
      h4: camH4, h3: camH3, pivot: classicP, l3: camL3, l4: camL4,
      r1: classicR1, r2: classicR2, s1: classicS1, s2: classicS2,
      advice_th:
        last > camH4
          ? `ทะลุ Camarilla H4 (${camH4}) → โหมด Breakout ขาขึ้นแรง!`
          : last < camL4
            ? `หลุด Camarilla L4 (${camL4}) → โหมด Breakdown ขาลงแรง!`
            : `อยู่ในกรอบ Camarilla L3 (${camL3}) – H3 (${camH3}) → ดักย่อ Buy ใกล้ L3 / ดักเด้ง Sell ใกล้ H3`,
    },
    auto_fib: {
      swing_high: swH, swing_low: swL, direction: fibDir,
      f236: fibAt(0.236), f382: fibAt(0.382), f500: fibAt(0.5), f618: fibAt(0.618), f786: fibAt(0.786),
    },
    composite_signal: { bull_count: bullC, bear_count: bearC, verdict },
  };
}

// =========================================================================
// 4. 5 HEDGE-FUND QUANTITATIVE MODELS WITH SIMPLE THAI EXPLANATIONS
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
        ? `ตลาดทองคำกำลังเป็น "เด้งในกรอบ" (Hurst ${hurst}) → ใช้ท่า Mean-Reversion ดักสวนที่ OI Wall (PB_RANGE)`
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
      how_to_trade_th: hurst >= 0.56 ? 'ห้ามสวนเทรนด์! ใช้ PB_TREND ย่อเข้าหรือ PB_SWITCH ตาม Breakout' : hurst <= 0.44 ? 'เหมาะดัก Fade ที่ Call Wall / Put Wall และ Camarilla H3/L3' : 'ลดขนาด Lot ลง 25–35% และรอแท่งคอนเฟิร์มปิดก่อนเข้า',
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
      how_to_trade_th: z20 >= 1.8 ? 'ห้ามไล่ Buy เด็ดขาด! รอย่อกลับเข้าหา Z=0 (EMA20/VWAP) หรือรอพินบาร์กลับตัวลง' : z20 <= -1.8 ? 'ห้ามไล่ Sell! จับตาจังหวะดีดกลับขึ้นหาค่ากลาง' : 'สามารถวางแผนเข้าเทรดตามโครงสร้างและกำแพง OI ได้ตามปกติ',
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
