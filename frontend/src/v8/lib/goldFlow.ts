import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadPublicFeed, subscribeFeedChanges } from '../../lib/feeds';
import { usdDeltaToThai, type ThaiGoldCtx } from './thaiGold';

export interface FlowVenue {
  id: 'binance' | 'gate' | 'bybit' | string;
  name: string;
  symbol: string;
  last: number;
  mark: number;
  index: number;
  change_24h_pct: number;
  high_24h: number;
  low_24h: number;
  volume_24h_usd: number;
  funding_rate: number;
  pos_usd: number;
  pos_oz: number;
}

export interface GoldOrderFlowData {
  updated_at_ict: string;
  venues: FlowVenue[];
  consensus: {
    price: number;
    change_24h_pct: number;
    high_24h: number;
    low_24h: number;
    total_volume_24h_usd: number;
    total_pos_usd: number;
    total_pos_oz: number;
    pos_change_pct: number;
    funding_rate_8h: number;
    funding_annualized_pct: number;
    gap_vs_spot_usd: number | null;
  };
  pos_series: { ts: number; usd: number }[];
  positioning: {
    whale_long_pct: number;
    whale_short_pct: number;
    whale_ratio: number;
    retail_long_pct: number;
    retail_short_pct: number;
    retail_ratio: number;
    divergence_th: string;
  };
  taker_flow: {
    latest_ratio: number;
    buy_pct: number;
    sell_pct: number;
    net_delta_label_th: string;
    series: { ts: number; buy_vol: number; sell_vol: number; ratio: number }[];
  };
  cvd_profile?: {
    cvd_1h_usd: number;
    cvd_4h_usd: number;
    cvd_6h_usd: number;
    poc: number;
    vah: number;
    val: number;
    series: { ts: number; delta_usd: number; cum_usd: number }[];
  };
  liquidations_24h: {
    long_usd: number;
    short_usd: number;
    total_usd: number;
    dominant_side: 'long' | 'short' | 'balanced' | string;
  };
  flow_regime: {
    code: 'new_longs' | 'short_covering' | 'new_shorts' | 'long_liquidation' | 'balanced' | string;
    label_th: string;
    detail_th: string;
  };
  crowding: {
    level: 'normal' | 'crowded_long' | 'crowded_short' | string;
    label_th: string;
  };
  verdict_th: string;
}

export interface GoldFlowState {
  data: GoldOrderFlowData | null;
  livePolled: boolean;
  polling: boolean;
  lastPolledAt: number | null;
  gapUsd: number | null;
  gapThb: number | null;
  gapLabel: string;
  gapTone: 'up' | 'down' | 'neutral';
  reload: () => void;
}

const f = (v: unknown, def = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
};

async function fetchJson(url: string, ms = 7000): Promise<any> {
  const ctrl = new AbortController();
  const id = window.setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(id);
  }
}

function diagnoseRegime(priceChg: number, posChg: number) {
  const pUp = priceChg >= 0.25;
  const pDn = priceChg <= -0.25;
  const oUp = posChg >= 0.5;
  const oDn = posChg <= -0.5;
  if (pUp && oUp) {
    return { code: 'new_longs', label_th: 'แรงซื้อใหม่หนุนขึ้น (New Longs)', detail_th: 'ราคาขึ้นพร้อมสัญญาคงค้างเพิ่ม สะท้อนเม็ดเงินใหม่ไหลเข้าเปิดฝั่งซื้อต่อเนื่อง' };
  }
  if (pUp && oDn) {
    return { code: 'short_covering', label_th: 'ฝั่งขายปิดหนี (Short Covering)', detail_th: 'ราคาดีดขึ้นแต่สัญญาคงค้างลดลง เกิดจากการปิดสถานะขายเดิมมากกว่าการไล่ซื้อใหม่ ต้องระวังแรงแผ่วที่แนวต้าน' };
  }
  if (pDn && oUp) {
    return { code: 'new_shorts', label_th: 'แรงขายใหม่กดลง (New Shorts)', detail_th: 'ราคาปรับลงพร้อมสัญญาคงค้างเพิ่ม สะท้อนแรงเปิดฝั่งขายใหม่เข้ากดดันตลาด' };
  }
  if (pDn && oDn) {
    return { code: 'long_liquidation', label_th: 'ฝั่งซื้อยอมตัดขาดทุน (Long Unwind)', detail_th: 'ราคาลงพร้อมสัญญาคงค้างหดตัว เกิดจากการปิดหนีหรือบังคับปิดฝั่งซื้อ เมื่อล้างเสร็จมักเริ่มตั้งฐานใหม่ได้' };
  }
  return { code: 'balanced', label_th: 'สะสมกำลังสมดุล (Balanced)', detail_th: 'ราคาและปริมาณสัญญาคงค้างเคลื่อนไหวในกรอบแคบ ยังไม่เห็นการเร่งเปิดสถานะฝ่ายเดียวชัดเจน' };
}

function diagnoseCrowding(funding8h: number, whaleLong: number, retailLong: number) {
  if (funding8h >= 0.00025 || (funding8h >= 0.0001 && retailLong >= 68)) {
    return { level: 'crowded_long', label_th: 'ฝั่งซื้อเริ่มแออัด (ระวังย่อล้างฝั่งซื้อ)' };
  }
  if (funding8h <= -0.0002 || (funding8h <= -0.00008 && retailLong <= 36)) {
    return { level: 'crowded_short', label_th: 'ฝั่งขายเริ่มแออัด (ระวังดีดบีบฝั่งขาย)' };
  }
  if (whaleLong >= 65 && retailLong <= 45) {
    return { level: 'normal', label_th: 'รายใหญ่เอียงซื้อสวนรายย่อย (ยังไม่แออัด)' };
  }
  return { level: 'normal', label_th: 'ค่า Funding สมดุล (ตลาดไม่เอียงสุดขีด)' };
}

function computeCvdAndProfile(klines: any[]): GoldOrderFlowData['cvd_profile'] | undefined {
  if (!Array.isArray(klines) || klines.length < 4) return undefined;
  let cum = 0;
  const series: { ts: number; delta_usd: number; cum_usd: number }[] = [];
  const bins = new Map<number, number>();
  let totalBinVol = 0;

  for (const k of klines) {
    if (!Array.isArray(k) || k.length < 11) continue;
    const ts = Math.round(f(k[0]));
    const hi = f(k[2]);
    const lo = f(k[3]);
    const cl = f(k[4]);
    const qVol = f(k[7]);
    const buyQVol = f(k[10]);
    const delta = 2 * buyQVol - qVol;
    cum += delta;
    series.push({ ts, delta_usd: Math.round(delta), cum_usd: Math.round(cum) });

    if (hi > 0 && lo > 0 && qVol > 0) {
      const tp = (hi + lo + cl) / 3;
      const bucket = Math.round(tp);
      bins.set(bucket, (bins.get(bucket) || 0) + qVol);
      totalBinVol += qVol;
    }
  }
  if (series.length < 4 || bins.size === 0) return undefined;

  const sumLast = (n: number) => Math.round(series.slice(-n).reduce((s, r) => s + r.delta_usd, 0));
  const sortedPrices = Array.from(bins.keys()).sort((a, b) => a - b);
  let pocIdx = 0;
  let pocVol = -1;
  for (let i = 0; i < sortedPrices.length; i++) {
    const v = bins.get(sortedPrices[i]) || 0;
    if (v > pocVol) {
      pocVol = v;
      pocIdx = i;
    }
  }
  const poc = sortedPrices[pocIdx];
  let acc = pocVol;
  let loIdx = pocIdx;
  let hiIdx = pocIdx;
  const target = totalBinVol * 0.7;
  while (acc < target && (loIdx > 0 || hiIdx < sortedPrices.length - 1)) {
    const upVol = hiIdx < sortedPrices.length - 1 ? bins.get(sortedPrices[hiIdx + 1]) || 0 : -1;
    const dnVol = loIdx > 0 ? bins.get(sortedPrices[loIdx - 1]) || 0 : -1;
    if (upVol >= dnVol && hiIdx < sortedPrices.length - 1) {
      hiIdx++;
      acc += upVol;
    } else if (loIdx > 0) {
      loIdx--;
      acc += dnVol;
    } else {
      break;
    }
  }

  return {
    cvd_1h_usd: sumLast(4),
    cvd_4h_usd: sumLast(16),
    cvd_6h_usd: Math.round(cum),
    poc,
    vah: sortedPrices[hiIdx],
    val: sortedPrices[loIdx],
    series,
  };
}

async function pollExchangesLive(): Promise<GoldOrderFlowData | null> {
  const [b24, bprem, bpos, bposh, bgls, btls, btak, bkl, gtk, gst, btk, bls] = await Promise.all([
    fetchJson('https://fapi.binance.com/fapi/v1/ticker/24hr?symbol=XAUUSDT'),
    fetchJson('https://fapi.binance.com/fapi/v1/premiumIndex?symbol=XAUUSDT'),
    fetchJson('https://fapi.binance.com/fapi/v1/openInterest?symbol=XAUUSDT'),
    fetchJson('https://fapi.binance.com/futures/data/openInterestHist?symbol=XAUUSDT&period=1h&limit=12'),
    fetchJson('https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=XAUUSDT&period=1h&limit=6'),
    fetchJson('https://fapi.binance.com/futures/data/topLongShortPositionRatio?symbol=XAUUSDT&period=1h&limit=6'),
    fetchJson('https://fapi.binance.com/futures/data/takerlongshortRatio?symbol=XAUUSDT&period=1h&limit=12'),
    fetchJson('https://fapi.binance.com/fapi/v1/klines?symbol=XAUUSDT&interval=15m&limit=24'),
    fetchJson('https://api.gateio.ws/api/v4/futures/usdt/tickers?contract=XAU_USDT'),
    fetchJson('https://api.gateio.ws/api/v4/futures/usdt/contract_stats?contract=XAU_USDT&interval=1h&limit=24'),
    fetchJson('https://api.bybit.com/v5/market/tickers?category=linear&symbol=XAUUSDT'),
    fetchJson('https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=XAUUSDT&period=1h&limit=6'),
  ]);
  const cvdProfile = computeCvdAndProfile(bkl);

  const venues: FlowVenue[] = [];
  const posHist = Array.isArray(bposh) ? bposh : [];
  const gateStats = Array.isArray(gst) ? gst : [];

  if (b24 && f(b24.lastPrice) > 500) {
    const last = f(b24.lastPrice);
    const mark = f(bprem?.markPrice, last);
    const index = f(bprem?.indexPrice, last);
    const oz = f(bpos?.openInterest);
    const usd = oz > 0 ? oz * last : posHist.length ? f(posHist[posHist.length - 1]?.sumOpenInterestValue) : 0;
    venues.push({
      id: 'binance',
      name: 'Binance Futures',
      symbol: 'XAUUSDT',
      last: Math.round(last * 100) / 100,
      mark: Math.round(mark * 100) / 100,
      index: Math.round(index * 100) / 100,
      change_24h_pct: Math.round(f(b24.priceChangePercent) * 100) / 100,
      high_24h: Math.round(f(b24.highPrice) * 100) / 100,
      low_24h: Math.round(f(b24.lowPrice) * 100) / 100,
      volume_24h_usd: Math.round(f(b24.quoteVolume)),
      funding_rate: f(bprem?.lastFundingRate),
      pos_usd: Math.round(usd),
      pos_oz: Math.round((oz > 0 ? oz : last ? usd / last : 0) * 100) / 100,
    });
  }

  if (Array.isArray(gtk) && gtk[0] && f(gtk[0].last) > 500) {
    const g = gtk[0];
    const last = f(g.last);
    const mult = f(g.quanto_multiplier, 0.0001);
    const usd = gateStats.length ? f(gateStats[gateStats.length - 1]?.open_interest_usd) : f(g.total_size) * mult * last;
    venues.push({
      id: 'gate',
      name: 'Gate.io Futures',
      symbol: 'XAU_USDT',
      last: Math.round(last * 100) / 100,
      mark: Math.round(f(g.mark_price, last) * 100) / 100,
      index: Math.round(f(g.index_price, last) * 100) / 100,
      change_24h_pct: Math.round(f(g.change_percentage) * 100) / 100,
      high_24h: Math.round(f(g.high_24h) * 100) / 100,
      low_24h: Math.round(f(g.low_24h) * 100) / 100,
      volume_24h_usd: Math.round(f(g.volume_24h_quote)),
      funding_rate: f(g.funding_rate),
      pos_usd: Math.round(usd),
      pos_oz: Math.round((last ? usd / last : 0) * 100) / 100,
    });
  }

  const bybItem = btk?.result?.list?.[0];
  if (bybItem && f(bybItem.lastPrice) > 500) {
    const last = f(bybItem.lastPrice);
    const usd = f(bybItem.openInterestValue);
    const oz = f(bybItem.openInterest);
    venues.push({
      id: 'bybit',
      name: 'Bybit Linear',
      symbol: 'XAUUSDT',
      last: Math.round(last * 100) / 100,
      mark: Math.round(f(bybItem.markPrice, last) * 100) / 100,
      index: Math.round(f(bybItem.indexPrice, last) * 100) / 100,
      change_24h_pct: Math.round(f(bybItem.price24hPcnt) * 10000) / 100,
      high_24h: Math.round(f(bybItem.highPrice24h) * 100) / 100,
      low_24h: Math.round(f(bybItem.lowPrice24h) * 100) / 100,
      volume_24h_usd: Math.round(f(bybItem.turnover24h)),
      funding_rate: f(bybItem.fundingRate),
      pos_usd: Math.round(usd),
      pos_oz: Math.round((oz > 0 ? oz : last ? usd / last : 0) * 100) / 100,
    });
  }

  if (!venues.length) return null;

  const totalVol = venues.reduce((s, v) => s + v.volume_24h_usd, 0);
  const wAvg = (pick: (v: FlowVenue) => number) =>
    totalVol > 0 ? venues.reduce((s, v) => s + pick(v) * v.volume_24h_usd, 0) / totalVol : venues.reduce((s, v) => s + pick(v), 0) / venues.length;

  const consPrice = Math.round(wAvg((v) => v.last) * 100) / 100;
  const consChg = Math.round(wAvg((v) => v.change_24h_pct) * 100) / 100;
  const consFund = wAvg((v) => v.funding_rate);
  const totalPosUsd = venues.reduce((s, v) => s + v.pos_usd, 0);
  const totalPosOz = venues.reduce((s, v) => s + v.pos_oz, 0);
  const highs = venues.map((v) => v.high_24h).filter((x) => x > 0);
  const lows = venues.map((v) => v.low_24h).filter((x) => x > 0);

  const posSeries = posHist.length >= 2
    ? posHist.slice(-12).map((r: any) => ({ ts: Math.round(f(r.timestamp)), usd: Math.round(f(r.sumOpenInterestValue)) }))
    : gateStats.slice(-12).map((r: any) => ({ ts: Math.round(f(r.time) * 1000), usd: Math.round(f(r.open_interest_usd)) }));

  const posChgPct =
    posSeries.length >= 2 && posSeries[0].usd > 0
      ? Math.round(((posSeries[posSeries.length - 1].usd - posSeries[0].usd) / posSeries[0].usd) * 10000) / 100
      : 0;

  const whaleSamples: number[] = [];
  if (Array.isArray(btls) && btls.length) {
    const wl = f(btls[btls.length - 1]?.longAccount) * 100;
    if (wl > 0 && wl < 100) whaleSamples.push(wl);
  }
  if (gateStats.length) {
    const gl = f(gateStats[gateStats.length - 1]?.top_lsr_size);
    if (gl > 0) whaleSamples.push((gl / (1 + gl)) * 100);
  }
  const whaleLong = whaleSamples.length ? Math.round((whaleSamples.reduce((a, b) => a + b, 0) / whaleSamples.length) * 10) / 10 : 50;
  const whaleShort = Math.round((100 - whaleLong) * 10) / 10;

  const retailSamples: number[] = [];
  if (Array.isArray(bgls) && bgls.length) {
    const rl = f(bgls[bgls.length - 1]?.longAccount) * 100;
    if (rl > 0 && rl < 100) retailSamples.push(rl);
  }
  const bybLs = bls?.result?.list?.[0];
  if (bybLs) {
    const bl = f(bybLs.buyRatio) * 100;
    if (bl > 0 && bl < 100) retailSamples.push(bl);
  }
  if (gateStats.length) {
    const ga = f(gateStats[gateStats.length - 1]?.lsr_account);
    if (ga > 0) retailSamples.push((ga / (1 + ga)) * 100);
  }
  const retailLong = retailSamples.length ? Math.round((retailSamples.reduce((a, b) => a + b, 0) / retailSamples.length) * 10) / 10 : 50;
  const retailShort = Math.round((100 - retailLong) * 10) / 10;

  const divGap = whaleLong - retailLong;
  const divTh =
    divGap >= 8
      ? `รายใหญ่ถือฝั่งซื้อนำรายย่อย +${divGap.toFixed(1)}% (ฝั่งสถาบันมั่นใจขาขึ้นมากกว่ารายย่อย)`
      : divGap <= -8
      ? `รายย่อยถือฝั่งซื้อนำรายใหญ่ +${Math.abs(divGap).toFixed(1)}% (ระวังกับดักไล่ซื้อของรายย่อย)`
      : 'สัดส่วนรายใหญ่และรายย่อยเคลื่อนไหวไปในทิศทางใกล้เคียงกัน';

  const takerSeries = Array.isArray(btak) && btak.length
    ? btak.slice(-12).map((r: any) => ({
        ts: Math.round(f(r.timestamp)),
        buy_vol: Math.round(f(r.buyVol) * 100) / 100,
        sell_vol: Math.round(f(r.sellVol) * 100) / 100,
        ratio: Math.round(f(r.buySellRatio, 1) * 1000) / 1000,
      }))
    : gateStats.slice(-12).map((r: any) => ({
        ts: Math.round(f(r.time) * 1000),
        buy_vol: Math.round(f(r.long_taker_size)),
        sell_vol: Math.round(f(r.short_taker_size)),
        ratio: Math.round(f(r.lsr_taker, 1) * 1000) / 1000,
      }));

  const latestRatio = takerSeries.length ? takerSeries[takerSeries.length - 1].ratio : 1;
  const buyPct = latestRatio > 0 ? Math.round((latestRatio / (1 + latestRatio)) * 1000) / 10 : 50;
  const sellPct = Math.round((100 - buyPct) * 10) / 10;
  const netDeltaTh = buyPct >= 53 ? 'แรงเคาะซื้อนำ (Aggressive Buyers)' : sellPct >= 53 ? 'แรงเคาะขายนำ (Aggressive Sellers)' : 'แรงเคาะซื้อ–ขายสมดุล';

  const liqLong = Math.round(gateStats.reduce((s: number, r: any) => s + f(r.long_liq_usd), 0));
  const liqShort = Math.round(gateStats.reduce((s: number, r: any) => s + f(r.short_liq_usd), 0));
  const liqTotal = liqLong + liqShort;
  const domLiq = liqShort > liqLong * 1.25 && liqShort > 0 ? 'short' : liqLong > liqShort * 1.25 && liqLong > 0 ? 'long' : 'balanced';

  const regime = diagnoseRegime(consChg, posChgPct);
  const crowding = diagnoseCrowding(consFund, whaleLong, retailLong);
  const liqBit =
    domLiq === 'short'
      ? `ฝั่งขายถูกบังคับปิดเด่นกว่า ($${Math.round(liqShort / 1000)}K เทียบฝั่งซื้อ $${Math.round(liqLong / 1000)}K)`
      : domLiq === 'long'
      ? `ฝั่งซื้อถูกบังคับปิดเด่นกว่า ($${Math.round(liqLong / 1000)}K เทียบฝั่งขาย $${Math.round(liqShort / 1000)}K)`
      : `ยอดบังคับปิด 24 ชม. อยู่ที่ $${Math.round(liqTotal / 1000)}K (ยังสมดุลสองฝั่ง)`;

  const verdict = `ทองคำ 24/7 เคลื่อนไหวในโหมด${regime.label_th} (สัญญาคงค้างรวม $${(totalPosUsd / 1e6).toFixed(1)}M, เปลี่ยน ${posChgPct >= 0 ? '+' : ''}${posChgPct.toFixed(2)}%) โดย${netDeltaTh} (${Math.round(buyPct)}%/${Math.round(sellPct)}%) และ${liqBit} — ${crowding.label_th}`;

  return {
    updated_at_ict: new Date().toISOString(),
    venues,
    consensus: {
      price: consPrice,
      change_24h_pct: consChg,
      high_24h: highs.length ? Math.max(...highs) : consPrice,
      low_24h: lows.length ? Math.min(...lows) : consPrice,
      total_volume_24h_usd: totalVol,
      total_pos_usd: totalPosUsd,
      total_pos_oz: totalPosOz,
      pos_change_pct: posChgPct,
      funding_rate_8h: Math.round(consFund * 1e6) / 1e6,
      funding_annualized_pct: Math.round(consFund * 3 * 365 * 10000) / 100,
      gap_vs_spot_usd: null,
    },
    pos_series: posSeries,
    positioning: {
      whale_long_pct: whaleLong,
      whale_short_pct: whaleShort,
      whale_ratio: Math.round((whaleLong / Math.max(0.1, whaleShort)) * 100) / 100,
      retail_long_pct: retailLong,
      retail_short_pct: retailShort,
      retail_ratio: Math.round((retailLong / Math.max(0.1, retailShort)) * 100) / 100,
      divergence_th: divTh,
    },
    taker_flow: {
      latest_ratio: latestRatio,
      buy_pct: buyPct,
      sell_pct: sellPct,
      net_delta_label_th: netDeltaTh,
      series: takerSeries,
    },
    cvd_profile: cvdProfile,
    liquidations_24h: {
      long_usd: liqLong,
      short_usd: liqShort,
      total_usd: liqTotal,
      dominant_side: domLiq,
    },
    flow_regime: regime,
    crowding,
    verdict_th: verdict,
  };
}

export function useGoldOrderFlow(termData: any, lastSpotClose?: number, thaiGoldCtx?: ThaiGoldCtx): GoldFlowState {
  const [feedSnap, setFeedSnap] = useState<GoldOrderFlowData | null>(null);
  const [liveSnap, setLiveSnap] = useState<GoldOrderFlowData | null>(null);
  const [polling, setPolling] = useState(false);
  const [lastPolledAt, setLastPolledAt] = useState<number | null>(null);

  useEffect(() => {
    let stop = false;
    const loadFeed = async () => {
      const [ms, liq] = await Promise.all([
        loadPublicFeed<any>('market_state.json'),
        loadPublicFeed<any>('liquidity_map.json'),
      ]);
      if (stop) return;
      const snap = ms?.gold_orderflow || liq?.gold_orderflow || null;
      if (snap?.venues?.length) setFeedSnap(snap);
    };
    loadFeed();
    const off = subscribeFeedChanges((c) => {
      if (c.table === 'market_feeds' && (c.key === 'market_state' || c.key === 'liquidity_map')) loadFeed();
    });
    return () => {
      stop = true;
      off();
    };
  }, []);

  const pollNow = useCallback(async () => {
    setPolling(true);
    try {
      const res = await pollExchangesLive();
      if (res && res.venues.length) {
        setLiveSnap(res);
        setLastPolledAt(Date.now());
      }
    } finally {
      setPolling(false);
    }
  }, []);

  useEffect(() => {
    pollNow();
    const id = window.setInterval(pollNow, 15_000);
    return () => window.clearInterval(id);
  }, [pollNow]);

  const inlineSnap: GoldOrderFlowData | null =
    termData?.gold_orderflow || termData?.market_state?.gold_orderflow || null;

  const data = liveSnap || inlineSnap || feedSnap;

  return useMemo(() => {
    const spotRef = f(lastSpotClose) || f(termData?.market?.price) || f(termData?.global_macro?.spot_xau);
    const gapUsd = data && spotRef > 500 ? Math.round((data.consensus.price - spotRef) * 100) / 100 : data?.consensus?.gap_vs_spot_usd ?? null;
    const gapThb = gapUsd !== null && thaiGoldCtx?.ready ? usdDeltaToThai(gapUsd, thaiGoldCtx) : null;
    let gapLabel = 'ใกล้เคียงราคาปิด';
    let gapTone: 'up' | 'down' | 'neutral' = 'neutral';
    if (gapUsd !== null) {
      if (gapUsd >= 5) {
        gapLabel = 'เสี่ยง Gap ขึ้น';
        gapTone = 'up';
      } else if (gapUsd <= -5) {
        gapLabel = 'เสี่ยง Gap ลง';
        gapTone = 'down';
      }
    }
    return {
      data,
      livePolled: Boolean(liveSnap),
      polling,
      lastPolledAt,
      gapUsd,
      gapThb,
      gapLabel,
      gapTone,
      reload: pollNow,
    };
  }, [data, liveSnap, polling, lastPolledAt, lastSpotClose, termData, thaiGoldCtx, pollNow]);
}
