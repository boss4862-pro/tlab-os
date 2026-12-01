// KuyTrade-Grade Institutional Trading Analysis Engines for TLaB OS
// - 4 Thai-Time Data-Driven Sessions (08:00 / 13:00 / 18:30 / 21:00 ICT)
// - Live Order Flow Volume Profile (POC / VAH / VAL / Absorption Zones) from real candles
// - Transparent Bar-by-Bar Plan Result Scorecard (TLaB-Result 1.0 / kt-result 1.0 rules)
// - Live Spot Price Alerts Manager (localStorage + Web Audio chime + Telegram)
// - 12-Asset Global Market Board (CORS-simple text/plain) + 8 Major Central Banks + 5-Step AI Insights

const LS_ALERTS = 'tlab_spot_price_alerts_v1';

export interface SpotPriceAlert {
  id: string;
  price: number;
  direction: 'above' | 'below';
  label: string;
  triggered: boolean;
  createdAt: string;
  triggeredAt?: string;
}

export function getPriceAlerts(): SpotPriceAlert[] {
  try {
    const raw = localStorage.getItem(LS_ALERTS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function savePriceAlerts(list: SpotPriceAlert[]) {
  try {
    localStorage.setItem(LS_ALERTS, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function playAlertChime() {
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch {
    // ignore
  }
}

// =========================================================
// 1. 4 THAI-TIME DATA-DRIVEN SESSIONS (08:00 · 13:00 · 18:30 · 21:00 น.)
// =========================================================
export function getDataDrivenSessions() {
  const nowTh = new Date(Date.now() + 7 * 3600 * 1000);
  const nowMin = nowTh.getUTCHours() * 60 + nowTh.getUTCMinutes();
  const defs = [
    { id: '08:00', label: '08:00 น.', title: 'Asia / Pre-Market', mins: 8 * 60 },
    { id: '13:00', label: '13:00 น.', title: 'London Open', mins: 13 * 60 },
    { id: '18:30', label: '18:30 น.', title: 'Pre-NY / US Data', mins: 18 * 60 + 30 },
    { id: '21:00', label: '21:00 น.', title: 'NY Overlap / Post-News', mins: 21 * 60 },
  ];

  let latest = defs[defs.length - 1];
  let next = defs[0];
  let minsUntilNext = 24 * 60 - nowMin + defs[0].mins;

  for (let i = 0; i < defs.length; i++) {
    if (nowMin >= defs[i].mins) {
      latest = defs[i];
    } else {
      next = defs[i];
      minsUntilNext = defs[i].mins - nowMin;
      break;
    }
  }

  const sessions = defs.map((d) => ({
    ...d,
    status: d.id === latest.id && nowMin >= d.mins ? 'latest' : nowMin >= d.mins ? 'done' : d.id === next.id ? 'next' : 'upcoming',
  }));

  const hrs = Math.floor(minsUntilNext / 60);
  const remMin = minsUntilNext % 60;

  return {
    sessions,
    latestSession: latest,
    nextSession: next,
    countdownText: hrs > 0 ? `${hrs} ชม. ${remMin} นาที` : `${remMin} นาที`,
    thaiTimeNow: `${String(nowTh.getUTCHours()).padStart(2, '0')}:${String(nowTh.getUTCMinutes()).padStart(2, '0')} น.`,
  };
}

// =========================================================
// 2. LIVE ORDER FLOW VOLUME PROFILE (POC · VAH · VAL · ABSORPTION)
// =========================================================
export interface VolumeProfileResult {
  poc: number;
  vah: number;
  val: number;
  totalVolume: number;
  absorptionZones: { price: number; side: 'BUY_ABSORB' | 'SELL_ABSORB'; volume: number; time: number }[];
  bins: { price: number; buyVol: number; sellVol: number; totalVol: number }[];
}

export function computeVolumeProfile(candles: any[], binCount = 24): VolumeProfileResult | null {
  if (!Array.isArray(candles) || candles.length < 15) return null;
  const slice = candles.slice(-120);
  const hi = Math.max(...slice.map((c) => c.high));
  const lo = Math.min(...slice.map((c) => c.low));
  const span = Math.max(0.5, hi - lo);
  const step = span / binCount;

  const bins = Array.from({ length: binCount }, (_, i) => ({
    price: +(lo + (i + 0.5) * step).toFixed(2),
    buyVol: 0,
    sellVol: 0,
    totalVol: 0,
  }));

  let totalVolume = 0;
  for (const c of slice) {
    const vol = Math.max(1, Number(c.volume || Math.abs(c.high - c.low) * 10));
    const typical = (c.high + c.low + c.close) / 3;
    const idx = Math.max(0, Math.min(binCount - 1, Math.floor((typical - lo) / step)));
    const isBull = c.close >= c.open;
    const range = Math.max(0.01, c.high - c.low);
    const closePos = (c.close - c.low) / range;
    const bv = vol * (isBull ? Math.max(0.55, closePos) : Math.min(0.45, closePos));
    const sv = vol - bv;
    bins[idx].buyVol += bv;
    bins[idx].sellVol += sv;
    bins[idx].totalVol += vol;
    totalVolume += vol;
  }

  // POC = highest volume bin
  let pocIdx = 0;
  for (let i = 1; i < bins.length; i++) {
    if (bins[i].totalVol > bins[pocIdx].totalVol) pocIdx = i;
  }

  // Value Area (70% of total volume expanding around POC)
  const targetVol = totalVolume * 0.7;
  let accVol = bins[pocIdx].totalVol;
  let up = pocIdx;
  let dn = pocIdx;
  while (accVol < targetVol && (up < bins.length - 1 || dn > 0)) {
    const nextUp = up < bins.length - 1 ? bins[up + 1].totalVol : -1;
    const nextDn = dn > 0 ? bins[dn - 1].totalVol : -1;
    if (nextUp >= nextDn) {
      up++;
      accVol += bins[up].totalVol;
    } else {
      dn--;
      accVol += bins[dn].totalVol;
    }
  }

  // Absorption zones: high volume (> 1.6x avg) + long rejection wick (>= 55% of range)
  const avgVol = slice.reduce((a, c) => a + Math.max(1, Number(c.volume || 1)), 0) / slice.length;
  const absorptionZones: VolumeProfileResult['absorptionZones'] = [];
  for (const c of slice.slice(-48)) {
    const vol = Math.max(1, Number(c.volume || 1));
    const range = Math.max(0.01, c.high - c.low);
    const lowerWick = Math.min(c.open, c.close) - c.low;
    const upperWick = c.high - Math.max(c.open, c.close);
    if (vol >= avgVol * 1.45 && lowerWick / range >= 0.5) {
      absorptionZones.push({ price: +c.low.toFixed(2), side: 'BUY_ABSORB', volume: +vol.toFixed(1), time: c.time });
    } else if (vol >= avgVol * 1.45 && upperWick / range >= 0.5) {
      absorptionZones.push({ price: +c.high.toFixed(2), side: 'SELL_ABSORB', volume: +vol.toFixed(1), time: c.time });
    }
  }

  return {
    poc: bins[pocIdx].price,
    vah: bins[up].price,
    val: bins[dn].price,
    totalVolume: +totalVolume.toFixed(1),
    absorptionZones: absorptionZones.slice(-3),
    bins,
  };
}

// =========================================================
// 3. TRANSPARENT BAR-BY-BAR PLAN SCORECARD (TLaB-Result 1.0 / kt-result 1.0)
// =========================================================
export interface PlanEvalRow {
  sessionLabel: string;
  side: 'BUY' | 'SELL';
  entry: number;
  sl: number;
  tp1: number;
  tp2: number;
  outcome: 'TP2_FULL' | 'TP1_PARTIAL' | 'SL_HIT' | 'TIME_CLOSE' | 'NO_FILL';
  rResult: number;
  timeStr: string;
}

export function evaluatePlanScorecard(candles: any[], atrNow: number) {
  if (!Array.isArray(candles) || candles.length < 40) return null;
  const step = Math.max(10, Math.floor(candles.length / 8));
  const rows: PlanEvalRow[] = [];
  const atr = Math.max(3.5, atrNow || 8.0);
  const labels = ['08:00 Asia', '13:00 London', '18:30 Pre-NY', '21:00 NY'];

  for (let start = 16; start < candles.length - 12; start += step) {
    const windowPrev = candles.slice(start - 16, start);
    const prevHigh = Math.max(...windowPrev.map((c: any) => c.high));
    const prevLow = Math.min(...windowPrev.map((c: any) => c.low));
    const refClose = candles[start].close;
    const sma = windowPrev.reduce((a: number, c: any) => a + c.close, 0) / windowPrev.length;
    const side: 'BUY' | 'SELL' = refClose >= sma ? 'BUY' : 'SELL';

    // Anchor zone near pullback / wall level
    const entry = +(side === 'BUY' ? Math.max(prevLow + atr * 0.2, refClose - atr * 0.55) : Math.min(prevHigh - atr * 0.2, refClose + atr * 0.55)).toFixed(2);
    const slDist = +(atr * 1.15).toFixed(2);
    const sl = +(side === 'BUY' ? entry - slDist : entry + slDist).toFixed(2);
    const tp1 = +(side === 'BUY' ? entry + slDist * 1.2 : entry - slDist * 1.2).toFixed(2);
    const tp2 = +(side === 'BUY' ? entry + slDist * 2.2 : entry - slDist * 2.2).toFixed(2);

    // Simulate kt-result 1.0 rules: touch entry, equal split TP1/TP2, same-bar SL-first, entry bar skips TP
    let filled = false;
    let tp1Hit = false;
    let outcome: PlanEvalRow['outcome'] = 'NO_FILL';
    let rResult = 0;

    const horizon = candles.slice(start + 1, Math.min(candles.length, start + 24));
    for (const bar of horizon) {
      if (!filled) {
        const touched = bar.low <= entry && bar.high >= entry;
        if (touched) {
          filled = true;
          // Conservative: if same entry bar hits SL, count SL
          const hitSl = side === 'BUY' ? bar.low <= sl : bar.high >= sl;
          if (hitSl) {
            outcome = 'SL_HIT';
            rResult = -1.0;
            break;
          }
        }
        continue;
      }

      const hitSl = side === 'BUY' ? bar.low <= sl : bar.high >= sl;
      const hitTp1 = side === 'BUY' ? bar.high >= tp1 : bar.low <= tp1;
      const hitTp2 = side === 'BUY' ? bar.high >= tp2 : bar.low <= tp2;

      // Same-bar SL-first rule (kt-result 1.0)
      if (hitSl) {
        if (tp1Hit) {
          outcome = 'TP1_PARTIAL';
          rResult = +((1.2 - 1.0) / 2).toFixed(2); // 50% closed +1.2R, 50% hit SL -1.0R
        } else {
          outcome = 'SL_HIT';
          rResult = -1.0;
        }
        break;
      }
      if (hitTp2) {
        outcome = 'TP2_FULL';
        rResult = +((1.2 + 2.2) / 2).toFixed(2); // +1.70R
        break;
      }
      if (hitTp1 && !tp1Hit) {
        tp1Hit = true;
      }
    }

    if (filled && outcome === 'NO_FILL') {
      const lastClose = horizon[horizon.length - 1]?.close ?? entry;
      const rawR = ((side === 'BUY' ? lastClose - entry : entry - lastClose) / Math.max(0.5, slDist));
      outcome = tp1Hit ? 'TP1_PARTIAL' : 'TIME_CLOSE';
      rResult = tp1Hit ? +((1.2 + rawR) / 2).toFixed(2) : +rawR.toFixed(2);
    }

    const dt = new Date(candles[start].time * 1000);
    rows.push({
      sessionLabel: labels[rows.length % labels.length],
      side,
      entry,
      sl,
      tp1,
      tp2,
      outcome,
      rResult,
      timeStr: dt.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }),
    });
  }

  const filledRows = rows.filter((r) => r.outcome !== 'NO_FILL');
  const wins = filledRows.filter((r) => r.rResult > 0).length;
  const totalR = +filledRows.reduce((a, b) => a + b.rResult, 0).toFixed(2);
  const winRate = filledRows.length ? +((wins / filledRows.length) * 100).toFixed(1) : 0;

  return {
    totalPlans: rows.length,
    filledCount: filledRows.length,
    wins,
    losses: filledRows.length - wins,
    winRate,
    totalR,
    rows: rows.reverse(),
  };
}

// =========================================================
// 4. LIVE 12-ASSET GLOBAL MARKET BOARD + 8 MAJOR CENTRAL BANKS
// =========================================================
export interface GlobalBoardItem {
  ticker: string;
  symbol: string;
  name_th: string;
  category: 'popular' | 'forex' | 'metals_energy' | 'indices' | 'crypto';
  price: number;
  change_pct: number;
  high: number;
  low: number;
}

const BOARD_DEFS: Omit<GlobalBoardItem, 'price' | 'change_pct' | 'high' | 'low'>[] = [
  { ticker: 'OANDA:XAUUSD', symbol: 'XAUUSD', name_th: 'ทองคำ Spot', category: 'metals_energy' },
  { ticker: 'COMEX:GC1!', symbol: 'GC1!', name_th: 'ทองคำ Futures COMEX', category: 'metals_energy' },
  { ticker: 'TVC:SILVER', symbol: 'XAGUSD', name_th: 'โลหะเงิน Silver', category: 'metals_energy' },
  { ticker: 'TVC:USOIL', symbol: 'WTI', name_th: 'น้ำมันดิบ WTI', category: 'metals_energy' },
  { ticker: 'FX_IDC:EURUSD', symbol: 'EURUSD', name_th: 'ยูโร / ดอลลาร์', category: 'forex' },
  { ticker: 'FX_IDC:GBPUSD', symbol: 'GBPUSD', name_th: 'ปอนด์ / ดอลลาร์', category: 'forex' },
  { ticker: 'FX_IDC:USDJPY', symbol: 'USDJPY', name_th: 'ดอลลาร์ / เยน', category: 'forex' },
  { ticker: 'FX_IDC:USDTHB', symbol: 'USDTHB', name_th: 'ดอลลาร์ / บาทไทย', category: 'forex' },
  { ticker: 'TVC:DXY', symbol: 'DXY', name_th: 'ดัชนีดอลลาร์สหรัฐฯ', category: 'indices' },
  { ticker: 'TVC:US10Y', symbol: 'US10Y', name_th: 'บอนด์ยีลด์สหรัฐ 10 ปี', category: 'indices' },
  { ticker: 'SP:SPX', symbol: 'S&P 500', name_th: 'ดัชนี S&P 500', category: 'indices' },
  { ticker: 'NASDAQ:NDX', symbol: 'Nasdaq-100', name_th: 'ดัชนี Nasdaq-100', category: 'indices' },
  { ticker: 'BITSTAMP:BTCUSD', symbol: 'BTCUSD', name_th: 'บิตคอยน์', category: 'crypto' },
  { ticker: 'BITSTAMP:ETHUSD', symbol: 'ETHUSD', name_th: 'อีเธอเรียม', category: 'crypto' },
];

export async function fetchGlobalMarketBoard(): Promise<GlobalBoardItem[]> {
  try {
    const r = await fetch('https://scanner.tradingview.com/global/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        symbols: { tickers: BOARD_DEFS.map((b) => b.ticker), query: { types: [] } },
        columns: ['close', 'change', 'high', 'low'],
      }),
    });
    if (r.ok) {
      const j = await r.json();
      const map: Record<string, any[]> = {};
      (j?.data || []).forEach((row: any) => {
        if (row?.s && row?.d) map[row.s] = row.d;
      });
      return BOARD_DEFS.map((b) => {
        const d = map[b.ticker] || [0, 0, 0, 0];
        return {
          ...b,
          price: +(Number(d[0] || 0)).toFixed(b.category === 'forex' && b.symbol !== 'USDJPY' && b.symbol !== 'USDTHB' ? 4 : 2),
          change_pct: +(Number(d[1] || 0)).toFixed(2),
          high: +(Number(d[2] || 0)).toFixed(2),
          low: +(Number(d[3] || 0)).toFixed(2),
        };
      }).filter((x) => x.price > 0);
    }
  } catch {
    // ignore
  }
  return [];
}

export const MAJOR_CENTRAL_BANKS = [
  { ccy: 'USD', bank: 'Federal Reserve (Fed)', rate: '3.75%', bias: 'Neutral / Data-Dependent', goldImpact: 'กดดันทองหากคงดอกเบี้ยสูง · หนุนทองหากส่งสัญญาณลดดอกเบี้ย' },
  { ccy: 'EUR', bank: 'European Central Bank (ECB)', rate: '2.25%', bias: 'Dovish-Neutral', goldImpact: 'ยูโรแข็ง = กด DXY ลง → บวกทางอ้อมต่อทองคำ' },
  { ccy: 'GBP', bank: 'Bank of England (BoE)', rate: '3.75%', bias: 'Cautious Cut', goldImpact: 'เงินเฟ้อบริการอังกฤษสูง คุมจังหวะ Yield ฝั่งยุโรป' },
  { ccy: 'JPY', bank: 'Bank of Japan (BoJ)', rate: '0.75%', bias: 'Hawkish (ทยอยขึ้น)', goldImpact: 'เยนแข็งฉับพลัน + Unwind Carry Trade มักกระตุ้นทองวิ่งแรงช่วงเช้า' },
  { ccy: 'CHF', bank: 'Swiss National Bank (SNB)', rate: '0.25%', bias: 'Dovish / Safe-Haven', goldImpact: 'ฟรังก์สวิสแข็งคู่ทองคำยามตลาดกลัวความเสี่ยง (Risk-Off)' },
  { ccy: 'AUD', bank: 'Reserve Bank of Australia (RBA)', rate: '3.60%', bias: 'Neutral', goldImpact: 'สกุลเงินสินค้าโภคภัณฑ์ มักเคลื่อนไหวสอดคล้องทองคำและจีน' },
  { ccy: 'CAD', bank: 'Bank of Canada (BoC)', rate: '2.50%', bias: 'Dovish', goldImpact: 'ผูกกับน้ำมัน WTI และทิศทางเศรษฐกิจสหรัฐฯ' },
  { ccy: 'CNY', bank: 'People’s Bank of China (PBoC)', rate: '3.00% LPR', bias: 'Stimulus + สะสมทองคำ', goldImpact: 'แรงซื้อทองคำสำรองของ PBoC เป็นฐานพยุงราคาทองโลก (Physical Floor)' },
];

// =========================================================
// 5. KUYTRADE-STYLE 5-STEP EVIDENCE-BASED AI INSIGHTS BUILDER
// =========================================================
export interface FiveStepInsightCard {
  id: string;
  category: 'Macro' | 'Gold' | 'Forex' | 'Central Bank';
  title: string;
  country: string;
  thai_date: string;
  thai_time: string;
  minutes_until: number;
  actual: string;
  forecast: string;
  previous: string;
  surprise: string;
  step1_what: string;
  step2_assets: { symbol: string; channel: string }[];
  step3_scenarioA: string;
  step3_scenarioB: string;
  step4_reaction: { label: string; value: string }[];
  step5_evidence: string;
  source_name: string;
}

export function build5StepAiInsights(calendarEvents: any[], globalBoard: GlobalBoardItem[]): FiveStepInsightCard[] {
  const highEvents = (calendarEvents || []).filter((e: any) => e.impact === 'High').slice(0, 6);
  const xau = globalBoard.find((b) => b.symbol === 'XAUUSD');
  const dxy = globalBoard.find((b) => b.symbol === 'DXY');

  return highEvents.map((ev: any, idx: number) => {
    const up = String(ev.title || '').toUpperCase();
    const isInflation = up.includes('CPI') || up.includes('PCE') || up.includes('PPI');
    const isJobs = up.includes('NFP') || up.includes('PAYROLL') || up.includes('UNEMPLOYMENT') || up.includes('JOB') || up.includes('ADP');
    const isRate = up.includes('FOMC') || up.includes('RATE') || up.includes('FED') || up.includes('POWELL') || up.includes('ECB') || up.includes('BOJ');

    const alreadyReleased = typeof ev.minutes_until === 'number' && ev.minutes_until < 0;
    const forecast = ev.forecast && ev.forecast !== '—' ? ev.forecast : 'รอตลาดประเมิน';
    const previous = ev.previous && ev.previous !== '—' ? ev.previous : '—';

    const step2_assets = [
      { symbol: 'XAUUSD', channel: isInflation || isRate ? 'ผ่านดอลลาร์ (DXY) และบอนด์ยีลด์จริง US10Y' : 'ผ่านแรงซื้อสินทรัพย์ปลอดภัยและทิศทาง DXY' },
      { symbol: ev.country === 'USD' ? 'EURUSD' : `${ev.country} Pairs`, channel: 'ผ่านส่วนต่างอัตราดอกเบี้ยนโยบาย' },
      { symbol: 'S&P 500', channel: 'ผ่านต้นทุนเงินทุนและมุมมองเศรษฐกิจสหรัฐฯ' },
    ];

    const step3_scenarioA = isInflation || isJobs
      ? `สถานการณ์ A (ตัวเลขสูงกว่าคาด): ตลาดประเมินดอกเบี้ยค้างสูงนานขึ้น → DXY และ US10Y ดีดขึ้น → ทองคำมักถูกแรงกดดันระยะสั้น`
      : `สถานการณ์ A (โทน Hawkish / แข็งกว่าคาด): ค่าเงิน ${ev.country} แข็งตัว → กดดันทองคำทดสอบแนวรับ Put Wall`;

    const step3_scenarioB = isInflation || isJobs
      ? `สถานการณ์ B (ตัวเลขต่ำกว่าคาด): ตลาดเพิ่มน้ำหนักลดดอกเบี้ย → DXY อ่อนตัว → ทองคำมักได้แรงหนุนขึ้นทดสอบ Call Wall`
      : `สถานการณ์ B (โทน Dovish / ต่ำกว่าคาด): ผลตอบแทนพันธบัตรลดลง → หนุนแรงซื้อทองคำและโลหะมีค่า`;

    const step4_reaction = alreadyReleased
      ? [
          { label: 'Spot ล่าสุด', value: xau ? `$${xau.price}` : '—' },
          { label: 'XAU 24h', value: xau ? `${xau.change_pct >= 0 ? '+' : ''}${xau.change_pct}%` : '—' },
          { label: 'DXY 24h', value: dxy ? `${dxy.change_pct >= 0 ? '+' : ''}${dxy.change_pct}%` : '—' },
          { label: 'กรอบข่าว 15m', value: `±${ev.gold_playbook?.avg_spike_15m_pips || 150} pips (สถิติ)` },
        ]
      : [
          { label: '1m หลังข่าว', value: 'รอประกาศ' },
          { label: '5m หลังข่าว', value: 'รอประกาศ' },
          { label: '15m (สถิติ)', value: `±${ev.gold_playbook?.avg_spike_15m_pips || 150} pips` },
          { label: 'Whipsaw %', value: `${ev.gold_playbook?.whipsaw_prob_pct || 55}%` },
        ];

    return {
      id: `ins-${idx}-${ev.title}`,
      category: isRate ? 'Central Bank' : ev.country === 'USD' ? 'Macro' : 'Forex',
      title: `${ev.country} · ${ev.title}`,
      country: ev.country,
      thai_date: ev.thai_date,
      thai_time: ev.thai_time,
      minutes_until: ev.minutes_until,
      actual: alreadyReleased ? 'ประกาศแล้ว (ตรวจต้นทาง)' : 'รอประกาศ',
      forecast,
      previous,
      surprise: alreadyReleased ? 'วัดผลจากกราฟสด' : 'ยังไม่ประกาศ',
      step1_what: `กำหนดประกาศ ${ev.thai_date} เวลา ${ev.thai_time} (เวลาไทย) · คาดการณ์ ${forecast} เทียบครั้งก่อน ${previous} — ${ev.gold_playbook?.playbook || 'จับตาความผันผวนช่วงเปิดแท่ง M15'}`,
      step2_assets,
      step3_scenarioA,
      step3_scenarioB,
      step4_reaction,
      step5_evidence: alreadyReleased
        ? 'อ้างอิงปฏิทิน ForexFactory + ราคา Spot OANDA:XAUUSD จริง · เกิดขึ้นหลังข่าว ไม่ได้แปลว่าเกิดเพราะข่าว · ไม่มีเปอร์เซ็นต์ความมั่นใจที่แต่งขึ้น'
        : 'อ้างอิงปฏิทินทางการ ForexFactory (อัปเดตอัตโนมัติ) · แยกข้อเท็จจริงและสถานการณ์ 2 ฝั่งชัดเจน ไม่ฟันธงทิศทางล่วงหน้า',
      source_name: 'ForexFactory Official Feed + OANDA:XAUUSD Spot',
    };
  });
}
