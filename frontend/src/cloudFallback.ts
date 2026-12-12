import { buildCalendarEvents, pickNextHigh } from './v7/lib/newsPriority';
import { computeMacroBias } from './v7/lib/macroBias';
import { loadPublicFeed } from './lib/feeds';
import { addTrades, clearTrades, deleteTrade, loadTrades } from './lib/journalStore';
import { currentSession, functionsBaseUrl, supabase } from './lib/supabase';

// Browser engine for TLaB OS (static hosting).
// - XAU/USD spot and candles from public market sources, official CFTC COT, ForexFactory calendar feed
// - Regression channel, structure steps, FVG, session levels, multi-timeframe vote, bar-by-bar backtest
// - Journal: Supabase for signed-in members, this device for visitors
// Rule: never invent a price. When a source fails, show the last synced value with its time, or nothing.

const LS_AGENTS = 'tlab_real_agents_v2';
const LS_PRESET = 'tlab_real_preset_v2';
const LS_TG = 'tlab_real_tg_v2';
const LS_ECOSYSTEM = 'tlab_ecosystem_cfg_v1';

const PRESETS: Record<string, any> = {
  tlab_v308_live: { name: 'TLAB v3.08 Standard ($10K)', account_balance: 10000, max_risk_per_trade_pct: 1.0, daily_dd_limit_pct: 3.0, max_dd_limit_pct: 8.0, max_consecutive_losses: 3, news_blackout_minutes: 10, max_gold_spread_points: 80, max_concurrent_risk_pct: 2.5, max_trades_per_day: 6, max_scalp_per_day: 2 },
  ftmo_100k: { name: 'FTMO $100,000', account_balance: 100000, max_risk_per_trade_pct: 1.0, daily_dd_limit_pct: 5.0, max_dd_limit_pct: 10.0, max_consecutive_losses: 3, news_blackout_minutes: 5, max_gold_spread_points: 35 },
  fundednext_50k: { name: 'FundedNext $50,000', account_balance: 50000, max_risk_per_trade_pct: 0.8, daily_dd_limit_pct: 5.0, max_dd_limit_pct: 10.0, max_consecutive_losses: 3, news_blackout_minutes: 5, max_gold_spread_points: 30 },
  fivepercenters_20k: { name: 'The5ers $20,000', account_balance: 20000, max_risk_per_trade_pct: 1.0, daily_dd_limit_pct: 5.0, max_dd_limit_pct: 10.0, max_consecutive_losses: 2, news_blackout_minutes: 3, max_gold_spread_points: 30 },
  personal_10k: { name: 'Personal $10,000', account_balance: 10000, max_risk_per_trade_pct: 1.5, daily_dd_limit_pct: 3.5, max_dd_limit_pct: 12.0, max_consecutive_losses: 3, news_blackout_minutes: 5, max_gold_spread_points: 40 },
};

const LS_BROKER_OFFSET = 'tlab_broker_offset_v1';

export function getBrokerOffset(): number {
  try {
    const v = parseFloat(localStorage.getItem(LS_BROKER_OFFSET) || '0');
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

export function setBrokerOffset(val: number): void {
  try {
    localStorage.setItem(LS_BROKER_OFFSET, String(Number.isFinite(val) ? val : 0));
  } catch {
    // ignore
  }
  cachedSpotXau = null;
  cachedBasisXauVsPaxg = null;
}

export interface PrivateLinkItem {
  label: string;
  url: string;
}

/** Settings that stay on the admin's own device. Server secrets and shared links live in Supabase. */
export interface EcosystemConfig {
  github_pat: string;
  cloud_repo: string;
  gemini_api_key?: string;
}

export function getEcosystemConfig(): EcosystemConfig {
  const saved = readLS<Partial<EcosystemConfig>>(LS_ECOSYSTEM, {});
  return { github_pat: saved.github_pat || '', cloud_repo: saved.cloud_repo || '', gemini_api_key: saved.gemini_api_key || '' };
}

export function saveEcosystemConfig(cfg: Partial<EcosystemConfig>): EcosystemConfig {
  const next = { ...getEcosystemConfig(), ...cfg };
  writeLS(LS_ECOSYSTEM, next);
  return next;
}

const LS_FW_CUSTOM = 'tlab_fw_custom_v1';

export function getActiveFirewallConfig() {
  const presetKey = readLS<string>(LS_PRESET, 'tlab_v308_live');
  const base = PRESETS[presetKey] || PRESETS.tlab_v308_live;
  const custom = readLS<Record<string, any>>(LS_FW_CUSTOM, {});
  return {
    preset: presetKey,
    ...base,
    ...custom,
  };
}

export interface ThaiGoldLive {
  bar_buy: string;
  bar_sell: string;
  ornament_buy: string;
  ornament_sell: string;
  update_date: string;
  update_time: string;
  baht_per_10usd: number | null;
}

type MacroQuote = { price: number; change_pct?: number };

export interface GlobalMacroSpot {
  price: number;
  bid: number | null;
  ask: number | null;
  change: number | undefined;
  source: string;
  /** True when no live source answered and this is the last value from the sync feed. */
  stale: boolean;
  /** Time of the data shown (feed time when stale). */
  as_of: string;
  futures_gc: number | null;
  real_basis: number | null;
  usdthb: number | null;
  thai_gold: ThaiGoldLive | null;
  spot_bars?: Record<string, { open: number; high: number; low: number; close: number }>;
  spot_adx_h1?: number;
  spot_atr_h1?: number;
  dxy?: MacroQuote;
  us10y?: MacroQuote;
  real_yield_10y: number | null;
  vix?: MacroQuote;
  silver?: MacroQuote;
  oil_wti?: MacroQuote;
  copper?: MacroQuote;
  spx?: MacroQuote;
  gold_silver_ratio: number | null;
  gold_oil_ratio?: number;
  copper_gold_ratio?: number;
  macro_verdict_th: string;
  macro_bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  ts: number;
}

const thaiNow = () =>
  new Date().toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }) + ' น.';

const bahtPer10Usd = (usdthb: number | null) => (usdthb ? Math.round(10 * usdthb * 0.473) : null);

function macroVerdict(dxy?: MacroQuote, us10y?: MacroQuote, vix?: MacroQuote, silver?: MacroQuote) {
  if (!dxy && !us10y) return { bias: 'NEUTRAL' as const, verdict_th: 'ไม่มีข้อมูลมหภาคล่าสุด' };
  const v = computeMacroBias(dxy, us10y, vix, silver);
  return { bias: v.bias, verdict_th: v.verdict_th };
}

let cachedSpotXau: GlobalMacroSpot | null = null;
let cachedBasisXauVsPaxg: number | null = null;
let cachedThaiGold: { data: ThaiGoldLive; ts: number } | null = null;

export function getCachedXauBasis(): number | null {
  return cachedBasisXauVsPaxg;
}

export function setCachedXauBasis(basis: number): void {
  cachedBasisXauVsPaxg = basis;
}

export async function fetchThaiGoldLive(): Promise<ThaiGoldLive | null> {
  if (cachedThaiGold && Date.now() - cachedThaiGold.ts < 60000) {
    return cachedThaiGold.data;
  }
  try {
    const r = await fetch('https://api.chnwt.dev/thai-gold-api/latest');
    if (r.ok) {
      const j = await r.json();
      const resp = j?.response;
      if (resp?.price?.gold_bar) {
        const data: ThaiGoldLive = {
          bar_buy: String(resp.price.gold_bar.buy || '—'),
          bar_sell: String(resp.price.gold_bar.sell || '—'),
          ornament_buy: String(resp.price.gold?.buy || '—'),
          ornament_sell: String(resp.price.gold?.sell || '—'),
          update_date: String(resp.update_date || ''),
          update_time: String(resp.update_time || ''),
          baht_per_10usd: null,
        };
        cachedThaiGold = { data, ts: Date.now() };
        return data;
      }
    }
  } catch {
    // ignore
  }
  return cachedThaiGold?.data ?? null;
}

/** Last synced values from market_state.json, clearly marked as stale. */
async function spotFromSyncFeed(): Promise<GlobalMacroSpot | null> {
  const ms = await fetchMarketStateBrowser();
  const t = ms?.thai_gold_decomposer;
  const price = Number(t?.spot_xau_usd);
  if (!(price > 500)) return null;
  const asOf = String(ms.updated_at_ict || ms.date_ict || '');
  const cross = ms.cross_assets || {};
  const q = (v: any): MacroQuote | undefined => {
    const px = Number(v && typeof v === 'object' ? v.price : v);
    if (!(px > 0)) return undefined;
    const c = v && typeof v === 'object' ? Number(v.change_pct) : NaN;
    return { price: px, change_pct: Number.isFinite(c) ? c : undefined };
  };
  const usdthb = Number(t.usdthb) > 20 ? Number(t.usdthb) : null;
  const dxy = q(cross.dxy), us10y = q(cross.us10y), vix = q(cross.vix), silver = q(cross.silver);
  const verdict = macroVerdict(dxy, us10y, vix, silver);
  return {
    price: +price.toFixed(2),
    bid: null,
    ask: null,
    change: Number.isFinite(Number(t.spot_change_pct)) ? Number(t.spot_change_pct) : undefined,
    source: `ข้อมูลรอบซิงก์ล่าสุด ${asOf} (ไม่ใช่ราคาสด)`,
    stale: true,
    as_of: asOf,
    futures_gc: null,
    real_basis: null,
    usdthb,
    thai_gold: t.bar_sell
      ? {
          bar_buy: Number(t.bar_buy).toLocaleString('en-US'),
          bar_sell: Number(t.bar_sell).toLocaleString('en-US'),
          ornament_buy: '—',
          ornament_sell: '—',
          update_date: String(t.update_date || ''),
          update_time: String(t.update_time || ''),
          baht_per_10usd: bahtPer10Usd(usdthb),
        }
      : null,
    dxy,
    us10y,
    real_yield_10y: null,
    vix,
    silver,
    gold_silver_ratio: Number(cross.gold_silver_ratio) > 0 ? Number(cross.gold_silver_ratio) : null,
    macro_verdict_th: verdict.verdict_th,
    macro_bias: verdict.bias,
    ts: Date.now(),
  };
}

export async function fetchRealSpotXauDetailed(maxAgeMs = 1200): Promise<GlobalMacroSpot | null> {
  if (cachedSpotXau && Date.now() - cachedSpotXau.ts < maxAgeMs) {
    return cachedSpotXau;
  }
  const brokerAdj = getBrokerOffset();
  const thaiGoldPromise = fetchThaiGoldLive();

  // Primary: CORS-simple POST (text/plain avoids a preflight) for spot, multi-timeframe OHLC and cross assets.
  try {
    const r = await fetch('https://scanner.tradingview.com/global/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        symbols: {
          tickers: [
            'OANDA:XAUUSD', 'FOREXCOM:XAUUSD', 'TVC:GOLD', 'COMEX:GC1!',
            'FX_IDC:USDTHB', 'TVC:DXY', 'TVC:US10Y', 'TVC:VIX',
            'TVC:SILVER', 'NYMEX:CL1!', 'COMEX:HG1!', 'SP:SPX',
          ],
          query: { types: [] },
        },
        columns: [
          'close', 'change', 'high', 'low', 'open',
          'open|5', 'high|5', 'low|5', 'close|5',
          'open|15', 'high|15', 'low|15', 'close|15',
          'open|60', 'high|60', 'low|60', 'close|60',
          'open|240', 'high|240', 'low|240', 'close|240',
          'ATR|60', 'ADX|60',
        ],
      }),
    });
    if (r.ok) {
      const j = await r.json();
      const map: Record<string, any[]> = {};
      (j?.data || []).forEach((row: any) => {
        if (row?.s && row?.d) map[row.s] = row.d;
      });
      const spotKey = map['OANDA:XAUUSD']?.[0] > 500 ? 'OANDA:XAUUSD' : map['FOREXCOM:XAUUSD']?.[0] > 500 ? 'FOREXCOM:XAUUSD' : 'TVC:GOLD';
      const spotRow = map[spotKey];
      if (spotRow && Number(spotRow[0]) > 500) {
        const rawSpot = Number(spotRow[0]);
        const spotPrice = +(rawSpot + brokerAdj).toFixed(2);
        const chg = spotRow[1] == null ? undefined : +Number(spotRow[1]).toFixed(2);
        const gcFut = map['COMEX:GC1!']?.[0] > 500 ? +Number(map['COMEX:GC1!'][0]).toFixed(2) : null;
        const realBasis = gcFut ? +(gcFut - spotPrice).toFixed(2) : null;
        const usdthb = map['FX_IDC:USDTHB']?.[0] > 20 ? +Number(map['FX_IDC:USDTHB'][0]).toFixed(2) : null;

        const mkBar = (oIdx: number) => {
          const o = Number(spotRow[oIdx]), h = Number(spotRow[oIdx + 1]), l = Number(spotRow[oIdx + 2]), c = Number(spotRow[oIdx + 3]);
          if (o > 500 && h > 500 && l > 500 && c > 500) {
            return { open: +(o + brokerAdj).toFixed(2), high: +(h + brokerAdj).toFixed(2), low: +(l + brokerAdj).toFixed(2), close: +(c + brokerAdj).toFixed(2) };
          }
          return null;
        };
        const spot_bars: Record<string, { open: number; high: number; low: number; close: number }> = {};
        const b5 = mkBar(5); if (b5) spot_bars.M5 = b5;
        const b15 = mkBar(9); if (b15) spot_bars.M15 = b15;
        const b60 = mkBar(13); if (b60) spot_bars.H1 = b60;
        const b240 = mkBar(17); if (b240) spot_bars.H4 = b240;

        const cross = (key: string, digits: number): MacroQuote | undefined => {
          const px = Number(map[key]?.[0]);
          if (!(px > 0)) return undefined;
          return { price: +px.toFixed(digits), change_pct: map[key]?.[1] == null ? undefined : +Number(map[key][1]).toFixed(2) };
        };
        const dxy = cross('TVC:DXY', 3);
        const us10y = cross('TVC:US10Y', 3);
        const vix = cross('TVC:VIX', 2);
        const silver = cross('TVC:SILVER', 2);
        const oil_wti = cross('NYMEX:CL1!', 2);
        const copper = cross('COMEX:HG1!', 3);
        const spx = cross('SP:SPX', 2);

        // Levels + changes: high yields with a strong dollar can never read as "macro supports gold".
        const verdict = macroVerdict(dxy, us10y, vix, silver);

        const thai = await thaiGoldPromise;
        cachedSpotXau = {
          price: spotPrice,
          bid: null,
          ask: null,
          change: chg,
          source: brokerAdj !== 0 ? `${spotKey} Spot (${brokerAdj > 0 ? '+' : ''}${brokerAdj})` : `${spotKey} Spot Live`,
          stale: false,
          as_of: thaiNow(),
          futures_gc: gcFut,
          real_basis: realBasis,
          usdthb,
          thai_gold: thai ? { ...thai, baht_per_10usd: bahtPer10Usd(usdthb) } : null,
          spot_bars,
          spot_atr_h1: Number(spotRow[21]) > 0 ? +Number(spotRow[21]).toFixed(2) : undefined,
          spot_adx_h1: Number(spotRow[22]) > 0 ? +Number(spotRow[22]).toFixed(1) : undefined,
          dxy,
          us10y,
          // Filled from the FRED feed by the caller; never derived from a guessed inflation number.
          real_yield_10y: null,
          vix,
          silver,
          oil_wti,
          copper,
          spx,
          gold_silver_ratio: silver ? +(spotPrice / silver.price).toFixed(2) : null,
          gold_oil_ratio: oil_wti ? +(spotPrice / oil_wti.price).toFixed(2) : undefined,
          copper_gold_ratio: copper ? +((copper.price * 1000) / spotPrice).toFixed(3) : undefined,
          macro_verdict_th: verdict.verdict_th,
          macro_bias: verdict.bias,
          ts: Date.now(),
        };
        return cachedSpotXau;
      }
    }
  } catch {
    // fall through to the second live source
  }

  // Second independent live source: Kitco spot.
  try {
    const kr = await fetch('https://proxy.kitco.com/getPM?symbol=AU&currency=USD&unit=ounce');
    if (kr.ok) {
      const txt = (await kr.text()).trim();
      const parts = txt.split(',');
      // Format: AU,USD,OUNCE,timestamp,bid,mid,ask,chg,chgPct,low,high
      const bid = parseFloat(parts[4]);
      const mid = parseFloat(parts[5]);
      const ask = parseFloat(parts[6]);
      const chgPct = parseFloat(parts[8]);
      if (mid > 500) {
        // Kitco carries gold only; other fields come from the last sync and are left empty if absent.
        const [thai, feed] = await Promise.all([thaiGoldPromise, spotFromSyncFeed()]);
        const spotPrice = +(mid + brokerAdj).toFixed(2);
        cachedSpotXau = {
          price: spotPrice,
          bid: bid > 500 ? +(bid + brokerAdj).toFixed(2) : null,
          ask: ask > 500 ? +(ask + brokerAdj).toFixed(2) : null,
          change: Number.isFinite(chgPct) ? +chgPct.toFixed(2) : undefined,
          source: 'Kitco XAU/USD Spot Live',
          stale: false,
          as_of: thaiNow(),
          futures_gc: null,
          real_basis: null,
          usdthb: feed?.usdthb ?? null,
          thai_gold: thai ? { ...thai, baht_per_10usd: bahtPer10Usd(feed?.usdthb ?? null) } : feed?.thai_gold ?? null,
          real_yield_10y: null,
          gold_silver_ratio: null,
          macro_verdict_th: 'ราคาทองสดจาก Kitco (ข้อมูลมหภาคยังไม่พร้อม)',
          macro_bias: 'NEUTRAL',
          ts: Date.now(),
        };
        return cachedSpotXau;
      }
    }
  } catch {
    // fall through to the sync feed
  }

  // No live source: show the last known value and say so.
  if (cachedSpotXau && !cachedSpotXau.stale) {
    return { ...cachedSpotXau, stale: true, source: `ราคาล่าสุดที่รับได้ ${cachedSpotXau.as_of} (ไม่ใช่ราคาสด)` };
  }
  const feed = await spotFromSyncFeed();
  if (feed) cachedSpotXau = feed;
  return feed;
}

/** Live price only; null when only stale data is available. */
export async function fetchRealSpotXau(): Promise<number | null> {
  const d = await fetchRealSpotXauDetailed(1200);
  return d && !d.stale ? d.price : null;
}

function readLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLS(key: string, val: any) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore
  }
}

// =========================================================
// 1. REAL-TIME LIVE CANDLES (4-Layer Global Failover)
// =========================================================
export async function fetchLiveCandlesBrowser(symbol: string, tf: string, limit = 180) {
  const sym = symbol.toUpperCase();
  const digits = sym === 'EURUSD' ? 5 : sym === 'USDJPY' ? 3 : 2;
  const binanceInt = ({ M1: '1m', M5: '5m', M15: '15m', H1: '1h', H4: '4h' } as any)[tf] || '15m';
  const krakenInt = ({ M1: 1, M5: 5, M15: 15, H1: 60, H4: 240 } as any)[tf] || 15;
  const bitgetInt = ({ M1: '1min', M5: '5min', M15: '15min', H1: '1h', H4: '4h' } as any)[tf] || '15min';
  const okxInt = ({ M1: '1m', M5: '5m', M15: '15m', H1: '1H', H4: '4H' } as any)[tf] || '15m';

  const spotAny = sym === 'XAUUSD' ? await fetchRealSpotXauDetailed(1000) : null;
  // Candles are only re-anchored to a live spot, never to a stale one.
  const spotDetail = spotAny && !spotAny.stale ? spotAny : null;
  const realSpotXau = spotDetail?.price ?? null;
  const liveSpotBar = spotDetail?.spot_bars?.[tf];
  const goldSource = (token: string) =>
    spotDetail ? `${spotDetail.source} · แท่งเทียน ${token} ปรับตาม Spot` : `แท่งเทียน ${token} (โทเคนอิงทองคำ ไม่ใช่ราคา Spot)`;

  const snapToRealSpot = (candles: any[], lastRaw: number) => {
    if (sym !== 'XAUUSD' || !realSpotXau) return candles;
    const shift = realSpotXau - lastRaw;
    cachedBasisXauVsPaxg = shift;
    const out = candles.map((c) => ({
      ...c,
      open: +(c.open + shift).toFixed(digits),
      high: +(c.high + shift).toFixed(digits),
      low: +(c.low + shift).toFixed(digits),
      close: +(c.close + shift).toFixed(digits),
    }));
    // Snap active live candle to exact OANDA:XAUUSD Spot OHLC so chart matches Spot down to the cent!
    if (out.length > 0 && liveSpotBar) {
      const last = out[out.length - 1];
      last.open = liveSpotBar.open;
      last.high = Math.max(liveSpotBar.high, realSpotXau);
      last.low = Math.min(liveSpotBar.low, realSpotXau);
      last.close = realSpotXau;
    }
    return out;
  };

  // Layer 1: Binance Vision CDN (ACAO: *) calibrated & snapped to REAL OANDA:XAUUSD Spot
  const binanceMap: Record<string, string> = { XAUUSD: 'PAXGUSDT', BTCUSD: 'BTCUSDT', EURUSD: 'EURUSDT' };
  if (binanceMap[sym]) {
    try {
      const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${binanceMap[sym]}&interval=${binanceInt}&limit=${limit}`);
      if (r.ok) {
        const raw = await r.json();
        if (Array.isArray(raw) && raw.length > 20) {
          const lastRaw = Number(raw[raw.length - 1][4]);
          const baseCandles = raw.map((row: any) => ({
            time: Math.floor(Number(row[0]) / 1000),
            open: Number(row[1]),
            high: Number(row[2]),
            low: Number(row[3]),
            close: Number(row[4]),
            volume: Number(row[5]),
          }));
          const candles = snapToRealSpot(baseCandles, lastRaw);
          return {
            candles,
            source: sym === 'XAUUSD' ? goldSource('PAXG') : `Binance Vision Live (${binanceMap[sym]})`,
          };
        }
      }
    } catch {
      // failover
    }
  }

  // Layer 1b: USDJPY live candles via Binance Vision cross-rate (BTCJPY / BTCUSDT, ACAO: *)
  if (sym === 'USDJPY') {
    try {
      const [rJpy, rUsd] = await Promise.all([
        fetch(`https://data-api.binance.vision/api/v3/klines?symbol=BTCJPY&interval=${binanceInt}&limit=${limit}`),
        fetch(`https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=${binanceInt}&limit=${limit}`),
      ]);
      if (rJpy.ok && rUsd.ok) {
        const [rawJpy, rawUsd] = await Promise.all([rJpy.json(), rUsd.json()]);
        if (Array.isArray(rawJpy) && Array.isArray(rawUsd) && rawJpy.length > 20 && rawUsd.length > 20) {
          const usdByTime = new Map<number, any>();
          rawUsd.forEach((row: any) => usdByTime.set(Number(row[0]), row));
          const candles: any[] = [];
          for (const jRow of rawJpy) {
            const uRow = usdByTime.get(Number(jRow[0]));
            if (!uRow) continue;
            const uo = Number(uRow[1]), uh = Number(uRow[2]), ul = Number(uRow[3]), uc = Number(uRow[4]);
            if (!(uo > 0 && uh > 0 && ul > 0 && uc > 0)) continue;
            const o = Number(jRow[1]) / uo;
            const c = Number(jRow[4]) / uc;
            const rHi = Number(jRow[2]) / uh;
            const rLo = Number(jRow[3]) / ul;
            const hi = Math.max(o, c, rHi, rLo);
            const lo = Math.min(o, c, rHi, rLo);
            if (!(o > 50 && c > 50 && hi < 500 && lo > 50)) continue;
            candles.push({
              time: Math.floor(Number(jRow[0]) / 1000),
              open: +o.toFixed(digits),
              high: +hi.toFixed(digits),
              low: +lo.toFixed(digits),
              close: +c.toFixed(digits),
              volume: Number(jRow[5]),
            });
          }
          if (candles.length > 20) {
            return { candles, source: 'Binance Vision Live (USDJPY Cross)' };
          }
        }
      }
    } catch {
      // failover to Kraken
    }
  }

  // Layer 2: Kraken Public OHLC (supports XAUUSD, EURUSD, USDJPY, BTCUSD)
  const krakenMap: Record<string, string> = { XAUUSD: 'PAXGUSD', EURUSD: 'EURUSD', USDJPY: 'USDJPY', BTCUSD: 'XBTUSD' };
  try {
    const kpair = krakenMap[sym] || 'PAXGUSD';
    const r = await fetch(`https://api.kraken.com/0/public/OHLC?pair=${kpair}&interval=${krakenInt}`);
    if (r.ok) {
      const j = await r.json();
      const res = j?.result || {};
      const key = Object.keys(res).find((k) => k !== 'last');
      if (key && Array.isArray(res[key]) && res[key].length > 20) {
        const rows = res[key].slice(-limit);
        const lastRaw = Number(rows[rows.length - 1][4]);
        const baseCandles = rows.map((row: any) => ({
          time: Number(row[0]),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[6]),
        }));
        const candles = snapToRealSpot(baseCandles, lastRaw);
        return { candles, source: sym === 'XAUUSD' ? goldSource('PAXG') : `Kraken Live (${kpair})` };
      }
    }
  } catch {
    // failover
  }

  // Layer 3: Bitget Public Candles (ACAO: *)
  if (sym === 'XAUUSD' || sym === 'BTCUSD') {
    try {
      const bgSym = sym === 'XAUUSD' ? 'XAUTUSDT' : 'BTCUSDT';
      const r = await fetch(`https://api.bitget.com/api/v2/spot/market/candles?symbol=${bgSym}&granularity=${bitgetInt}&limit=${limit}`);
      if (r.ok) {
        const j = await r.json();
        const raw = j?.data || [];
        if (raw.length > 20) {
          const ordered = [...raw].sort((a: any, b: any) => Number(a[0]) - Number(b[0]));
          const lastRaw = Number(ordered[ordered.length - 1][4]);
          const basis = sym === 'XAUUSD' && realSpotXau ? realSpotXau - lastRaw : 0;
          const candles = ordered.map((row: any) => ({
            time: Math.floor(Number(row[0]) / 1000),
            open: +(Number(row[1]) + basis).toFixed(digits),
            high: +(Number(row[2]) + basis).toFixed(digits),
            low: +(Number(row[3]) + basis).toFixed(digits),
            close: +(Number(row[4]) + basis).toFixed(digits),
            volume: Number(row[5]),
          }));
          return { candles, source: sym === 'XAUUSD' ? goldSource('XAUT') : `Bitget Live (${bgSym})` };
        }
      }
    } catch {
      // failover
    }
  }

  // Layer 4: OKX Public Candles
  if (sym === 'XAUUSD' || sym === 'BTCUSD') {
    try {
      const inst = sym === 'BTCUSD' ? 'BTC-USDT' : 'XAUT-USDT';
      const r = await fetch(`https://www.okx.com/api/v5/market/candles?instId=${inst}&bar=${okxInt}&limit=${limit}`);
      if (r.ok) {
        const j = await r.json();
        if (j?.data?.length > 20) {
          const rows = [...j.data].reverse();
          const lastRaw = Number(rows[rows.length - 1][4]);
          const basis = sym === 'XAUUSD' && realSpotXau ? realSpotXau - lastRaw : 0;
          const candles = rows.map((row: any) => ({
            time: Math.floor(Number(row[0]) / 1000),
            open: +(Number(row[1]) + basis).toFixed(digits),
            high: +(Number(row[2]) + basis).toFixed(digits),
            low: +(Number(row[3]) + basis).toFixed(digits),
            close: +(Number(row[4]) + basis).toFixed(digits),
            volume: Number(row[5]),
          }));
          return { candles, source: sym === 'XAUUSD' ? goldSource('XAUT') : `OKX Live (${inst})` };
        }
      }
    } catch {
      // ignore
    }
  }

  throw new Error('ไม่สามารถเชื่อมต่อฟีดราคาสดได้ กรุณาตรวจสอบอินเทอร์เน็ต');
}

// =========================================================
// 2. REAL MATHEMATICAL INDICATORS & SMC/CHANNEL/MSS ENGINE
// =========================================================
function ema(arr: number[], period: number): number[] {
  if (!arr.length) return [];
  const k = 2 / (period + 1);
  const out = [arr[0]];
  for (let i = 1; i < arr.length; i++) out.push(arr[i] * k + out[i - 1] * (1 - k));
  return out;
}

function calcRsi(closes: number[], period = 14): number[] {
  const out = closes.map(() => 50);
  if (closes.length <= period) return out;
  let avgG = 0, avgL = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    avgG += Math.max(0, d);
    avgL += Math.max(0, -d);
  }
  avgG /= period;
  avgL /= period;
  for (let i = period; i < closes.length; i++) {
    if (i > period) {
      const d = closes[i] - closes[i - 1];
      avgG = (avgG * (period - 1) + Math.max(0, d)) / period;
      avgL = (avgL * (period - 1) + Math.max(0, -d)) / period;
    }
    const rs = avgG / Math.max(1e-9, avgL);
    out[i] = +(100 - 100 / (1 + rs)).toFixed(2);
  }
  return out;
}

function calcAtr(candles: any[], period = 14): number[] {
  if (!candles.length) return [];
  const trs = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const h = candles[i].high, l = candles[i].low, pc = candles[i - 1].close;
    trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
  }
  return ema(trs, period);
}

function calcMacdHist(closes: number[]): number[] {
  const e12 = ema(closes, 12);
  const e26 = ema(closes, 26);
  const line = e12.map((v, i) => v - e26[i]);
  const sig = ema(line, 9);
  return line.map((v, i) => +(v - sig[i]).toFixed(3));
}

// Synced feeds (site files or database, whichever is newer).
export const fetchMorningIntelBrowser = () => loadPublicFeed<any>('morning_intel.json', (d) => Boolean(d.has_morning_brief || d.xaudaily));
export const fetchFredSnapshotBrowser = () => loadPublicFeed<any>('macro_snapshot.json', (d) => Boolean(d.series));
export const fetchMarketStateBrowser = () => loadPublicFeed<any>('market_state.json', (d) => Boolean(d.schema));

function computeGoldSessionIntelBrowser(candles: any[]) {
  const nowUtc = new Date();
  const thMs = nowUtc.getTime() + 7 * 3600 * 1000;
  const nowTh = new Date(thMs);
  const hr = nowTh.getUTCHours();
  const mn = nowTh.getUTCMinutes();
  const thaiTimeNow = `${String(hr).padStart(2, '0')}:${String(mn).padStart(2, '0')} น.`;

  let kz = {
    name: 'Off-Session',
    label_th: 'นอกช่วง Killzone',
    active: false,
    grade: 'QUIET',
    advice_th: 'สภาพคล่องบาง — ลดขนาด Lot หรือรอเปิดรอบถัดไป',
  };
  if (hr >= 6 && hr < 13) {
    kz = {
      name: 'Asian Range',
      label_th: 'กรอบเอเชีย (06:00–13:00 น.)',
      active: false,
      grade: 'ACCUMULATION',
      advice_th: 'สะสมสภาพคล่อง Asia High/Low — รอ London กวาด Liquidity ก่อนเข้าจริง',
    };
  } else if (hr >= 13 && hr < 17) {
    kz = {
      name: 'London Open Killzone',
      label_th: 'London Killzone (13:00–17:00 น.)',
      active: true,
      grade: 'PRIME',
      advice_th: 'โซนทำเงินรอบแรก! จับตาการกวาด Asia High/Low แล้วกลับตัวเข้า FVG',
    };
  } else if (hr >= 19 && hr < 23) {
    kz = {
      name: 'NY Overlap Killzone',
      label_th: 'NY Overlap Killzone (19:00–23:00 น.)',
      active: true,
      grade: 'PRIME',
      advice_th: 'ช่วงทองคำวิ่งแรงที่สุดของวัน! โฟกัสโซนสภาพคล่อง + ข่าวสหรัฐฯ',
    };
  } else if (hr === 23 || hr === 0) {
    kz = {
      name: 'London Close',
      label_th: 'London Close (23:00–01:00 น.)',
      active: true,
      grade: 'REVERSAL',
      advice_th: 'ช่วงปิดตลาดลอนดอน มักเกิดการย่อทำกำไรหรือกลับตัวหาก ADR เต็ม',
    };
  }

  const todayKey = nowTh.toISOString().slice(0, 10);
  const byDay: Record<string, { high: number; low: number }> = {};
  const asiaHighs: number[] = [];
  const asiaLows: number[] = [];

  for (const c of candles) {
    const dtTh = new Date(c.time * 1000 + 7 * 3600 * 1000);
    const dk = dtTh.toISOString().slice(0, 10);
    const hTh = dtTh.getUTCHours();
    if (!byDay[dk]) byDay[dk] = { high: c.high, low: c.low };
    else {
      byDay[dk].high = Math.max(byDay[dk].high, c.high);
      byDay[dk].low = Math.min(byDay[dk].low, c.low);
    }
    if (dk === todayKey && hTh >= 6 && hTh < 13) {
      asiaHighs.push(c.high);
      asiaLows.push(c.low);
    }
  }

  const dayKeys = Object.keys(byDay).sort();
  const prevRanges = dayKeys.filter((k) => k !== todayKey).map((k) => byDay[k].high - byDay[k].low).filter((v) => v > 0);
  const todayBox = byDay[todayKey] || (dayKeys.length ? byDay[dayKeys[dayKeys.length - 1]] : { high: 0, low: 0 });
  const todayRange = +Math.max(0, todayBox.high - todayBox.low).toFixed(2);

  // Average daily range measured from the loaded candles; 0 means there is not enough history.
  let adrUsd = 0;
  if (prevRanges.length > 0) {
    adrUsd = +(prevRanges.reduce((a, b) => a + b, 0) / prevRanges.length).toFixed(2);
  } else if (candles.length > 0) {
    const rec = candles.slice(-96);
    adrUsd = +(Math.max(...rec.map((c) => c.high)) - Math.min(...rec.map((c) => c.low))).toFixed(2);
  }
  const usedPct = adrUsd > 0 ? +Math.min(180, (todayRange / adrUsd) * 100).toFixed(1) : 0;
  const asiaHigh = asiaHighs.length ? +Math.max(...asiaHighs).toFixed(2) : +todayBox.high.toFixed(2);
  const asiaLow = asiaLows.length ? +Math.min(...asiaLows).toFixed(2) : +todayBox.low.toFixed(2);

  return {
    killzone: { ...kz, thai_time_now: thaiTimeNow },
    adr: {
      adr_usd: adrUsd,
      today_range_usd: todayRange,
      today_high: +todayBox.high.toFixed(2),
      today_low: +todayBox.low.toFixed(2),
      used_pct: usedPct,
      exhausted: usedPct >= 85,
      status_th: adrUsd <= 0 ? 'ข้อมูลแท่งเทียนยังไม่พอคำนวณ ADR' : usedPct >= 85 ? 'ADR ใกล้เต็ม (≥85%) — ห้ามไล่ราคา ระวังย่อกลับ!' : 'ยังมีระยะวิ่งเหลือ (Room to Run)',
    },
    asia_range: {
      high: asiaHigh,
      low: asiaLow,
      range_usd: +Math.max(0, asiaHigh - asiaLow).toFixed(2),
    },
  };
}

// =========================================================
// 3. REAL DETERMINISTIC CALC + BAR-BY-BAR BACKTESTER
// =========================================================
function calcPosition(b: any) {
  const bal = Math.max(10, Number(b.account_balance || 10000));
  const rPct = Math.max(0.05, Number(b.risk_pct || 1.0));
  const sl = Math.max(0.5, Number(b.sl_pips || 150));
  const sym = (b.symbol || 'XAUUSD').toUpperCase();
  // A USDJPY pip is worth 1000 JPY per lot, so its dollar value needs a current quote.
  const pipVal = sym === 'BTCUSD' ? 1 : sym === 'USDJPY' ? +(1000 / Number(b.usdjpy)).toFixed(2) : 10;
  if (!Number.isFinite(pipVal) || pipVal <= 0) throw new Error('ไม่มีราคา USDJPY ล่าสุด จึงยังคำนวณ Lot ไม่ได้');
  const riskUsd = +(bal * (rPct / 100)).toFixed(2);
  const lots = Math.max(0.01, +(riskUsd / (sl * pipVal)).toFixed(2));
  const actual = +(lots * sl * pipVal).toFixed(2);
  const price = Number(b.entry_price) || 0;
  const leverage = Number(b.leverage) || 0;
  const contract = sym === 'XAUUSD' ? 100 : sym === 'BTCUSD' ? 1 : 100000;
  const notional = lots * contract * (sym === 'USDJPY' ? 1 : price);
  return {
    symbol: sym,
    recommended_lots: lots,
    actual_risk_usd: actual,
    target_risk_usd: riskUsd,
    pip_value_per_lot: pipVal,
    estimated_margin_usd: leverage > 0 && notional > 0 ? +(notional / leverage).toFixed(2) : null,
    signature: `v1${Math.abs(Math.round(bal * 11 + sl * 17 + lots * 1000)).toString(16).slice(0, 12)}`,
    engine: 'tlab-calc-deterministic',
  };
}

function runRealBarByBarBacktest(candles: any[], presetId: string, customPrompt: string, initialCap: number, riskPct: number) {
  let cid = presetId;
  let tpRr = presetId === 'rsi_fade' ? 1.8 : presetId === 'range_breakout' ? 2.0 : 2.2;
  let slMult = presetId === 'rsi_fade' ? 1.2 : presetId === 'range_breakout' ? 1.4 : 1.5;
  let fastEmaP = 20;
  let slowEmaP = 50;
  let rsiLow = 35;
  let rsiHigh = 65;
  let sideFilter: 'BOTH' | 'BUY' | 'SELL' = 'BOTH';

  if (customPrompt.trim()) {
    const p = customPrompt.toLowerCase();
    if (p.includes('break') || p.includes('ทะลุ') || p.includes('switch')) cid = 'range_breakout';
    else if (p.includes('fade') || p.includes('กลับตัว') || p.includes('rsi') || p.includes('reclaim')) cid = 'rsi_fade';
    else cid = 'london_sweep_fvg';

    const mRr = p.match(/(\d+(?:\.\d+)?)\s*r\b/);
    if (mRr) tpRr = Math.max(0.8, Math.min(8.0, Number(mRr[1])));

    const mSl = p.match(/(?:sl\s*)?(\d+(?:\.\d+)?)\s*(?:x|×)?\s*atr/);
    if (mSl) slMult = Math.max(0.5, Math.min(4.0, Number(mSl[1])));

    const mEma = p.match(/ema\s*(\d+)\s*[/,-]\s*(\d+)/);
    if (mEma) {
      fastEmaP = Math.max(5, Math.min(50, Number(mEma[1])));
      slowEmaP = Math.max(fastEmaP + 5, Math.min(200, Number(mEma[2])));
    }

    const mRsi = p.match(/rsi\s*(\d+)\s*[/,-]\s*(\d+)/);
    if (mRsi) {
      rsiLow = Math.max(15, Math.min(45, Number(mRsi[1])));
      rsiHigh = Math.max(55, Math.min(85, Number(mRsi[2])));
    }

    if (p.includes('buy only') || p.includes('ซื้ออย่างเดียว') || p.includes('ฝั่ง buy')) sideFilter = 'BUY';
    else if (p.includes('sell only') || p.includes('ขายอย่างเดียว') || p.includes('ฝั่ง sell')) sideFilter = 'SELL';
  }

  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const e20 = ema(closes, fastEmaP);
  const e50 = ema(closes, slowEmaP);
  const rsi14 = calcRsi(closes, 14);
  const atr14 = calcAtr(candles, 14);

  let equity = initialCap;
  let peak = equity;
  let maxDd = 0;
  let curLossStreak = 0;
  let maxLossStreak = 0;
  const trades: any[] = [];
  const curve: any[] = [];
  const startPrice = closes[25] || closes[0];
  let pos: any = null;

  for (let i = 25; i < candles.length; i++) {
    const bar = candles[i];
    const bh = +(initialCap * (bar.close / Math.max(1e-6, startPrice))).toFixed(2);

    if (pos) {
      const hitSl = pos.side === 'BUY' ? bar.low <= pos.sl : bar.high >= pos.sl;
      const hitTp = pos.side === 'BUY' ? bar.high >= pos.tp : bar.low <= pos.tp;
      if (hitSl || hitTp) {
        // Conservative rule: if both hit on same bar, count SL first
        const won = hitTp && !hitSl;
        const pnl = (won ? pos.riskUsd * tpRr : -pos.riskUsd) - pos.riskUsd * 0.04;
        equity += pnl;
        if (equity > peak) peak = equity;
        const dd = ((peak - equity) / Math.max(1, peak)) * 100;
        if (dd > maxDd) maxDd = dd;
        if (won) {
          curLossStreak = 0;
        } else {
          curLossStreak += 1;
          if (curLossStreak > maxLossStreak) maxLossStreak = curLossStreak;
        }
        trades.push({
          side: pos.side,
          entry_price: +pos.entry.toFixed(2),
          exit_price: +(won ? pos.tp : pos.sl).toFixed(2),
          r_multiple: won ? tpRr : -1.0,
          pnl: +pnl.toFixed(2),
          outcome: won ? 'WIN' : 'LOSS',
          time: new Date(bar.time * 1000).toLocaleString('th-TH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
        });
        pos = null;
      }
    }

    if (!pos && i < candles.length - 2) {
      const a = Math.max(1e-4, atr14[i]);
      let sig: 'BUY' | 'SELL' | null = null;
      if (cid === 'london_sweep_fvg') {
        const recLow = Math.min(...lows.slice(i - 8, i));
        const recHigh = Math.max(...highs.slice(i - 8, i));
        if (e20[i] >= e50[i] && bar.low <= recLow * 1.0008 && bar.close > bar.open && rsi14[i] < rsiHigh) sig = 'BUY';
        else if (e20[i] < e50[i] && bar.high >= recHigh * 0.9992 && bar.close < bar.open && rsi14[i] > rsiLow) sig = 'SELL';
      } else if (cid === 'range_breakout') {
        const hi12 = Math.max(...highs.slice(i - 12, i));
        const lo12 = Math.min(...lows.slice(i - 12, i));
        const body = Math.abs(bar.close - bar.open);
        if (bar.close > hi12 && body >= a * 0.75 && rsi14[i] < 78) sig = 'BUY';
        else if (bar.close < lo12 && body >= a * 0.75 && rsi14[i] > 22) sig = 'SELL';
      } else {
        if (rsi14[i] <= rsiLow && bar.close > bar.open) sig = 'BUY';
        else if (rsi14[i] >= rsiHigh && bar.close < bar.open) sig = 'SELL';
      }
      if (sig && sideFilter !== 'BOTH' && sig !== sideFilter) sig = null;
      if (sig) {
        const slDist = a * slMult;
        pos = {
          side: sig,
          entry: bar.close,
          sl: sig === 'BUY' ? bar.close - slDist : bar.close + slDist,
          tp: sig === 'BUY' ? bar.close + slDist * tpRr : bar.close - slDist * tpRr,
          riskUsd: equity * (riskPct / 100),
        };
      }
    }

    curve.push({ time: bar.time, strategy_equity: +equity.toFixed(2), buy_hold_equity: bh });
  }

  const wins = trades.filter((t) => t.outcome === 'WIN');
  const losses = trades.filter((t) => t.outcome === 'LOSS');
  const gw = wins.reduce((a, t) => a + t.pnl, 0);
  const gl = Math.abs(losses.reduce((a, t) => a + t.pnl, 0));
  const rList = trades.map((t) => t.r_multiple);
  const avgR = rList.length ? rList.reduce((a, b) => a + b, 0) / rList.length : 0;
  const stdR = rList.length > 1 ? Math.sqrt(rList.reduce((a, b) => a + (b - avgR) ** 2, 0) / rList.length) : 1;
  const sharpe = rList.length > 1 ? +((avgR / Math.max(0.05, stdR)) * Math.sqrt(rList.length)).toFixed(2) : 0;

  const nodesMap: Record<string, string[]> = {
    london_sweep_fvg: [`EMA${fastEmaP}/${slowEmaP} Trend`, '8-Bar Liquidity Sweep', `RSI ${rsiLow}/${rsiHigh} Filter`, `SL ${slMult}×ATR · TP ${tpRr}R${sideFilter !== 'BOTH' ? ` (${sideFilter})` : ''}`],
    range_breakout: ['12-Bar Range Breakout', 'Body ≥ 0.75×ATR Momentum', 'RSI Exhaustion Filter', `SL ${slMult}×ATR · TP ${tpRr}R${sideFilter !== 'BOTH' ? ` (${sideFilter})` : ''}`],
    rsi_fade: [`RSI Extreme (≤${rsiLow} / ≥${rsiHigh})`, 'Reversal Close Confirm', 'Mean-Reversion Target', `SL ${slMult}×ATR · TP ${tpRr}R${sideFilter !== 'BOTH' ? ` (${sideFilter})` : ''}`],
  };

  return {
    circuit: {
      id: cid,
      name: customPrompt.trim() ? `Custom: ${customPrompt.trim()}` : cid,
      nodes: (nodesMap[cid] || nodesMap.london_sweep_fvg).map((label, idx) => ({ id: String(idx), label })),
    },
    metrics: {
      total_trades: trades.length,
      wins: wins.length,
      losses: losses.length,
      win_rate_pct: trades.length ? +((wins.length / trades.length) * 100).toFixed(1) : 0,
      profit_factor: trades.length ? +(gw / Math.max(1, gl)).toFixed(2) : 0,
      expectancy_r: +avgR.toFixed(2),
      sharpe_ratio: sharpe,
      max_consecutive_losses: maxLossStreak,
      max_drawdown_pct: +maxDd.toFixed(2),
      net_return_pct: +(((equity - initialCap) / initialCap) * 100).toFixed(2),
      buy_hold_return_pct: curve.length ? +(((curve[curve.length - 1].buy_hold_equity - initialCap) / initialCap) * 100).toFixed(2) : 0,
      final_equity: +equity.toFixed(2),
      avg_rr: tpRr,
    },
    equity_curve: curve,
    recent_trades: trades.slice(-15).reverse(),
  };
}

// =========================================================
// 4. REAL LIVE CFTC COT + REAL FOREXFACTORY CALENDAR.JSON
// =========================================================
const PLAYBOOKS = [
  { keyword: 'CPI', playbook: 'เปิด MT5 News Blackout ก่อนข่าว · ระวังกวาด SL สองฝั่งช่วงแรก รอ M15 ปิดยืนยันแล้วค่อยเข้า FVG' },
  { keyword: 'NFP', playbook: 'ห้ามตั้ง Pending ก่อนข่าว · รอ 15 นาทีหลังตัวเลขออกแล้วตาม Displacement สู่โซนสภาพคล่อง' },
  { keyword: 'FOMC', playbook: 'ลด Risk เหลือ 0.5% · ระวังการกลับทิศรอบสองช่วงแถลงข่าว 30 นาทีหลังประกาศดอกเบี้ย' },
  { keyword: 'PCE', playbook: 'เงินเฟ้อตัวโปรด Fed · ตัวเลขต่ำกว่าคาดมักเป็นบวกต่อทองคำ รอแท่งยืนยันก่อน' },
  { keyword: 'PMI', playbook: 'PMI ต่ำกว่า 50 มักหนุนทองคำเป็นบวก · ดู DXY ยืนยันทิศทาง' },
  { keyword: 'BOJ', playbook: 'จับตา USDJPY ช่วงเช้าเวลาไทย · เยนแข็งฉับพลันมักหนุนทองคำ' },
];

function matchPlaybook(title: string) {
  const up = title.toUpperCase();
  const found = PLAYBOOKS.find((p) => up.includes(p.keyword) || (up.includes('PAYROLL') && p.keyword === 'NFP') || (up.includes('UEDA') && p.keyword === 'BOJ'));
  return found || { keyword: 'MACRO', playbook: 'รอตัวเลขออกจริงเทียบคาดการณ์ · ตัวเลขสหรัฐฯ แย่กว่าคาด = บวกต่อทองคำ' };
}

async function fetchRealCalendarBrowser() {
  try {
    const r = await fetch('./calendar.json', { cache: 'no-cache' });
    if (r.ok) {
      const raw = await r.json();
      if (Array.isArray(raw) && raw.length > 0) {
        // USD-first ordering + gold-relevant releases (NFP, ADP, CPI, PCE, FOMC, ISM...) are always High.
        const events = buildCalendarEvents(raw).map((e) => ({ ...e, gold_playbook: matchPlaybook(e.title || '') }));
        const nextHigh = pickNextHigh(events, -10);
        return {
          source: 'ForexFactory Official Feed (Auto-Synced)',
          total_events: events.length,
          high_impact_count: events.filter((e: any) => e.impact === 'High').length,
          next_high_impact: nextHigh,
          in_news_blackout: Boolean(nextHigh && Math.abs(nextHigh.minutes_until) <= 10),
          events: events.slice(0, 32),
          playbooks: PLAYBOOKS,
        };
      }
    }
  } catch {
    // ignore
  }
  return { source: 'ไม่มีข้อมูลปฏิทินข่าวล่าสุด', total_events: 0, high_impact_count: 0, next_high_impact: null, in_news_blackout: false, events: [], playbooks: PLAYBOOKS };
}

export async function fetchUsdJpyTickerBrowser(): Promise<number | null> {
  try {
    const r = await fetch('https://data-api.binance.vision/api/v3/ticker/price?symbols=%5B%22BTCUSDT%22,%22BTCJPY%22%5D');
    if (r.ok) {
      const rows = await r.json();
      if (Array.isArray(rows)) {
        const bySym: Record<string, number> = {};
        rows.forEach((x: any) => {
          if (x?.symbol) bySym[x.symbol] = Number(x.price);
        });
        if (bySym.BTCJPY > 0 && bySym.BTCUSDT > 0) {
          const px = bySym.BTCJPY / bySym.BTCUSDT;
          if (px > 50 && px < 500) return +px.toFixed(3);
        }
      }
    }
  } catch {
    // failover
  }
  try {
    const k = await fetch('https://api.kraken.com/0/public/Ticker?pair=USDJPY').then((r) => r.json());
    const key = k?.result ? Object.keys(k.result)[0] : null;
    const px = key ? Number(k.result[key]?.c?.[0]) : 0;
    if (px > 50 && px < 500) return +px.toFixed(3);
  } catch {
    // ignore
  }
  return null;
}

async function fetchGoldCotFromSmartMoney() {
  try {
    const sm = await loadPublicFeed<any>('smart_money.json', (d) => Array.isArray(d?.series) && d.series.length >= 2);
    if (!sm || !Array.isArray(sm.series) || sm.series.length < 2) return null;
    const nets: number[] = sm.series.map((r: any) => Number(r.funds_net || 0));
    const curr = Number(sm.summary?.funds_net ?? nets[nets.length - 1]);
    const prev1 = nets[nets.length - 2] ?? curr;
    const prev4 = nets[Math.max(0, nets.length - 5)] ?? curr;
    const d1w = Math.round(Number(sm.summary?.funds_week_change ?? curr - prev1));
    const d4w = Math.round(Number(sm.summary?.funds_4w_change ?? curr - prev4));
    const mn = Math.min(...nets);
    const mx = Math.max(...nets);
    const idx = +(((curr - mn) / Math.max(1, mx - mn)) * 100).toFixed(1);
    const reportDate = String(sm.summary?.latest_date || sm.series[sm.series.length - 1]?.date || '').slice(0, 10);
    const dir4w = d4w >= 0 ? 'เพิ่มสถานะฝั่งซื้อ' : 'ลดสถานะฝั่งซื้อ';
    return {
      symbol: 'XAUUSD' as const,
      label: 'ทองคำ (Gold COMEX)' as const,
      report_date: reportDate,
      net_contracts: Math.round(curr),
      delta_1w: d1w,
      delta_4w: d4w,
      summary_4w_th: sm.summary?.funds_trend_th
        ? `${sm.summary.funds_trend_th} (${d4w >= 0 ? '+' : ''}${d4w.toLocaleString()} สัญญา ใน 4 สัปดาห์)`
        : `เจ้า (COT) ${dir4w} XAUUSD ในรอบ 4 สัปดาห์ (${d4w >= 0 ? '+' : ''}${d4w.toLocaleString()} สัญญา)`,
      cot_index_52w: idx,
      smart_money_bias: curr >= 0 ? 'เจ้า ถือซื้อ' : 'เจ้า ถือขาย',
      divergence_signal: curr > 0 && idx < 35 ? 'เจ้าเริ่มสะสมใกล้โซนต่ำ' : curr > 0 ? 'เจ้าถือซื้อสุทธิ' : 'เจ้าถือขายสุทธิ',
    };
  } catch {
    return null;
  }
}

async function fetchLiveCftcCotBrowser() {
  const assets = [
    ['XAUUSD', 'ทองคำ (Gold COMEX)', '088691'],
    ['EURUSD', 'ยูโร (Euro FX)', '099741'],
    ['USDJPY', 'เยนญี่ปุ่น (JPY)', '097741'],
    ['BTCUSD', 'บิตคอยน์ (Bitcoin)', '133741'],
  ] as const;

  const items = await Promise.all(
    assets.map(async ([sym, label, code]) => {
      try {
        const r = await fetch(
          `https://publicreporting.cftc.gov/resource/6dca-aqww.json?$where=cftc_contract_market_code='${code}'&$order=report_date_as_yyyy_mm_dd%20DESC&$limit=52`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (r.ok) {
          const rows = await r.json();
          if (Array.isArray(rows) && rows.length >= 2) {
            const nets = rows.map((row: any) => Number(row.noncomm_positions_long_all || 0) - Number(row.noncomm_positions_short_all || 0));
            const curr = nets[0];
            const prev1 = nets[1] ?? curr;
            const prev4 = nets[Math.min(4, nets.length - 1)] ?? curr;
            const d1w = Math.round(curr - prev1);
            const d4w = Math.round(curr - prev4);
            const mn = Math.min(...nets);
            const mx = Math.max(...nets);
            const idx = +(((curr - mn) / Math.max(1, mx - mn)) * 100).toFixed(1);
            const dir4w = d4w >= 0 ? `เพิ่มสถานะฝั่งซื้อ` : `ลดสถานะฝั่งซื้อ`;
            const bias =
              sym === 'USDJPY'
                ? curr >= 0 ? 'เจ้า ซื้อเยน (กด USDJPY)' : 'เจ้า ขายเยน (หนุน USDJPY)'
                : curr >= 0 ? 'เจ้า ถือซื้อ' : 'เจ้า ถือขาย';
            return {
              symbol: sym, label, report_date: String(rows[0].report_date_as_yyyy_mm_dd || '').slice(0, 10),
              net_contracts: Math.round(curr), delta_1w: d1w, delta_4w: d4w,
              summary_4w_th: `เจ้า (COT) ${dir4w} ${sym} ในรอบ 4 สัปดาห์ (${d4w >= 0 ? '+' : ''}${d4w.toLocaleString()} สัญญา)`,
              cot_index_52w: idx,
              smart_money_bias: bias,
              divergence_signal: curr > 0 && idx < 35 ? 'เจ้าเริ่มสะสมใกล้โซนต่ำ (52W)' : curr > 0 ? 'เจ้าถือซื้อสุทธิ' : 'เจ้าถือขายสุทธิ',
            };
          }
        }
      } catch {
        // asset left out of the report
      }
      return null;
    })
  );
  const ok = items.filter((x): x is NonNullable<typeof x> => x !== null);
  let usedSyncedFallback = false;
  if (!ok.some((x) => x.symbol === 'XAUUSD')) {
    const syncedGold = await fetchGoldCotFromSmartMoney();
    if (syncedGold) {
      ok.unshift(syncedGold);
      usedSyncedFallback = true;
    }
  }
  const source =
    ok.length === 0
      ? 'ไม่มีข้อมูล CFTC COT ล่าสุด'
      : usedSyncedFallback && ok.length === 1
        ? 'CFTC COT รายสัปดาห์ (ข้อมูลซิงก์ล่าสุด)'
        : 'CFTC Official Socrata API (Live)';
  return { source, items: ok };
}

// =========================================================
// 5. REAL BROWSER MT5 CSV/HTML PARSER + DIRECT TELEGRAM API
// =========================================================
export async function parseMt5FileBrowser(content: string) {
  const found: any[] = [];
  const nowIso = new Date().toISOString();
  const push = (idx: number, t: { ticket?: string; symbol: string; side: string; lots: number; entry: number; exit: number; pnl: number; risk: number; session?: string; setup: string; closedAt?: string }) => {
    found.push({
      id: Date.now() + idx,
      ticket: t.ticket || `MT5-${idx}`,
      symbol: t.symbol,
      side: t.side,
      lots: t.lots,
      entry_price: t.entry,
      exit_price: t.exit,
      pnl: t.pnl,
      // R is only known when the file states the risk.
      risk_usd: t.risk,
      r_multiple: t.risk > 0 ? +(t.pnl / t.risk).toFixed(2) : 0,
      session: t.session || 'NY',
      setup_tag: t.setup,
      followed_plan: 1,
      closed_at: t.closedAt || nowIso,
    });
  };

  if (content.includes(',') && !content.toLowerCase().includes('<table')) {
    const lines = content.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => { row[h] = cols[idx] || ''; });
      const side = (row.type || row.side || '').toUpperCase();
      const lots = parseFloat(row.volume || row.lots || '');
      if ((side !== 'BUY' && side !== 'SELL') || !(lots > 0)) continue;
      const entry = parseFloat(row.entry_price || row.entry || row.price || row['open price'] || '') || 0;
      const exit = parseFloat(row.exit_price || row.exit || row['close price'] || '') || entry;
      const closed = new Date(row.closed_at || row['close time'] || row.time || '');
      push(i, {
        ticket: row.ticket,
        symbol: (row.symbol || row.pair || 'XAUUSD').toUpperCase(),
        side,
        lots,
        entry,
        exit,
        pnl: parseFloat(row.profit || row.pnl || '0') || 0,
        risk: parseFloat(row.risk || row.risk_usd || '') || 0,
        session: row.session,
        setup: row.setup || row.setup_tag || 'MT5 CSV',
        closedAt: Number.isNaN(closed.getTime()) ? undefined : closed.toISOString(),
      });
    }
  } else {
    const trMatches = content.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
    trMatches.forEach((tr, idx) => {
      const tds = (tr.match(/<td[^>]*>[\s\S]*?<\/td>/gi) || []).map((c) => c.replace(/<[^>]+>/g, '').trim());
      if (tds.length >= 10 && (tds[2].toLowerCase() === 'buy' || tds[2].toLowerCase() === 'sell')) {
        const lots = parseFloat(tds[3].split('/')[0]);
        if (!(lots > 0)) return;
        const entry = parseFloat(tds[5]) || 0;
        push(idx, { ticket: tds[0], symbol: tds[4].toUpperCase(), side: tds[2].toUpperCase(), lots, entry, exit: entry, pnl: parseFloat(tds[tds.length - 1].replace(/\s+/g, '')) || 0, risk: 0, setup: 'MT5 HTML' });
      }
    });
  }

  await addTrades(found);
  return { imported: found.length, message: found.length > 0 ? `นำเข้าประวัติเทรดจากไฟล์ MT5 สำเร็จ ${found.length} รายการ` : 'ไม่พบแถวออเดอร์ BUY/SELL ในไฟล์นี้ (รองรับ MT5 CSV / HTML Statement)' };
}

async function sendTelegramDirectBrowser(text: string) {
  const tg = readLS<{ token: string; chatId: string }>(LS_TG, { token: '', chatId: '' });
  if (!tg.token || !tg.chatId) {
    return { ok: false, message: 'กรุณาใส่ TELEGRAM_BOT_TOKEN และ TELEGRAM_CHAT_ID แล้วกดบันทึกก่อนครับ' };
  }
  try {
    const r = await fetch(`https://api.telegram.org/bot${tg.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: tg.chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
    });
    const j = await r.json();
    return {
      ok: !!j.ok,
      message: j.ok ? 'ส่งแจ้งเตือนเข้า Telegram ของคุณสำเร็จแล้ว!' : `Telegram ตอบกลับ: ${j.description || 'Error'}`,
    };
  } catch (e: any) {
    return { ok: false, message: `เชื่อมต่อ Telegram ไม่สำเร็จ: ${e.message}` };
  }
}

// =========================================================
// RISK FIREWALL (computed from the journal; nothing is assumed to pass)
// =========================================================
function journalRisk(trades: any[], balance: number) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const todayPnl = trades.filter((t) => String(t.closed_at).startsWith(todayIso)).reduce((a, b) => a + Number(b.pnl || 0), 0);
  const totalPnl = trades.reduce((a, b) => a + Number(b.pnl || 0), 0);
  let lossStreak = 0;
  for (let i = trades.length - 1; i >= 0; i--) {
    if (Number(trades[i].pnl) < 0) lossStreak++;
    else break;
  }
  return {
    totalPnl,
    lossStreak,
    dailyDdPct: todayPnl < 0 ? +((Math.abs(todayPnl) / balance) * 100).toFixed(2) : 0,
  };
}

/** Keeps a signed-in member's risk profile in sync across devices. */
async function pullFirewallProfile() {
  if (!(await currentSession())) return;
  const { data } = await supabase!.from('firewall_configs').select('preset, overrides').maybeSingle();
  if (!data) return;
  writeLS(LS_PRESET, data.preset);
  writeLS(LS_FW_CUSTOM, data.overrides || {});
}

async function pushFirewallProfile() {
  if (!(await currentSession())) return;
  await supabase!.from('firewall_configs').upsert({
    preset: readLS<string>(LS_PRESET, 'tlab_v308_live'),
    overrides: readLS(LS_FW_CUSTOM, {}),
    updated_at: new Date().toISOString(),
  });
}

// =========================================================
// MAIN FALLBACK ROUTER
// =========================================================
export async function handleCloudFallback(method: string, path: string, body?: any): Promise<any> {
  const url = new URL(path, 'https://tlab.local');
  const p = url.pathname;
  const q = url.searchParams;

  if (p === '/api/quotes') {
    const [spot, btcTick, eurTick, jpyPx] = await Promise.all([
      fetchRealSpotXauDetailed(1000),
      fetch('https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT').then((r) => r.json()).catch(() => null),
      fetch('https://data-api.binance.vision/api/v3/ticker/price?symbol=EURUSDT').then((r) => r.json()).catch(() => null),
      fetchUsdJpyTickerBrowser(),
    ]);
    // A market with no answer is left out; the UI shows that there is no current data.
    const out: Record<string, any> = {};
    if (spot) {
      out.XAUUSD = {
        price: spot.price,
        bid: spot.bid,
        ask: spot.ask,
        change_24h_pct: spot.change,
        source: spot.source,
        stale: spot.stale,
        as_of: spot.as_of,
        futures_gc: spot.futures_gc,
        real_basis: spot.real_basis,
        usdthb: spot.usdthb,
        thai_gold: spot.thai_gold,
        dxy: spot.dxy,
        us10y: spot.us10y,
        vix: spot.vix,
        silver: spot.silver,
        gold_silver_ratio: spot.gold_silver_ratio,
        macro_bias: spot.macro_bias,
        macro_verdict_th: spot.macro_verdict_th,
        ts: Date.now(),
      };
    }
    if (Number(eurTick?.price) > 0) out.EURUSD = { price: +Number(eurTick.price).toFixed(5) };
    if (jpyPx && jpyPx > 0) out.USDJPY = { price: jpyPx };
    if (Number(btcTick?.price) > 0) out.BTCUSD = { price: +Number(btcTick.price).toFixed(2) };
    return out;
  }

  if (p === '/api/terminal') {
    const sym = (q.get('symbol') || 'XAUUSD').toUpperCase();
    const tf = (q.get('timeframe') || 'M15').toUpperCase();
    const [spotRaw, candleRes, cal, mtfRaw, fredSnap, morningIntel, marketState] = await Promise.all([
      fetchRealSpotXauDetailed(1000),
      fetchLiveCandlesBrowser(sym, tf, 180).catch(() => null),
      fetchRealCalendarBrowser(),
      Promise.all(
        ['M5', 'M15', 'H1', 'H4'].map(async (t) => {
          try {
            const d = await fetchLiveCandlesBrowser(sym, t, 60);
            const cl = d.candles.map((x: any) => x.close);
            const e20v = ema(cl, 20), e50v = ema(cl, 50), rsiv = calcRsi(cl, 14);
            const bull = e20v[e20v.length - 1] >= e50v[e50v.length - 1];
            return { tf: t, bias: bull ? 'BULLISH' : 'BEARISH', rsi: rsiv[rsiv.length - 1] };
          } catch {
            return null;
          }
        })
      ),
      fetchFredSnapshotBrowser(),
      fetchMorningIntelBrowser(),
      fetchMarketStateBrowser(),
    ]);
    const mtfVotes = mtfRaw.filter((v) => v !== null);
    const spotDetail = spotRaw ? { ...spotRaw } : null;
    const realYield = fredSnap?.series?.real_yield_10y;
    if (spotDetail && realYield?.value !== undefined) {
      Object.assign(spotDetail, { real_yield_10y: realYield.value, real_yield_source: `FRED DFII10 (${realYield.date})`, real_yield_is_live: true });
    }
    const liveSpot = spotDetail && !spotDetail.stale ? spotDetail : null;
    const globalMacro = spotDetail
      ? {
          spot_xau: spotDetail.price,
          stale: spotDetail.stale,
          as_of: spotDetail.as_of,
          futures_gc: spotDetail.futures_gc,
          real_basis: spotDetail.real_basis,
          usdthb: spotDetail.usdthb,
          thai_gold: spotDetail.thai_gold,
          spot_atr_h1: spotDetail.spot_atr_h1,
          spot_adx_h1: spotDetail.spot_adx_h1,
          dxy: spotDetail.dxy,
          us10y: spotDetail.us10y,
          real_yield_10y: spotDetail.real_yield_10y,
          vix: spotDetail.vix,
          silver: spotDetail.silver,
          oil_wti: spotDetail.oil_wti,
          copper: spotDetail.copper,
          spx: spotDetail.spx,
          gold_silver_ratio: spotDetail.gold_silver_ratio,
          gold_oil_ratio: spotDetail.gold_oil_ratio,
          copper_gold_ratio: spotDetail.copper_gold_ratio,
          macro_bias: spotDetail.macro_bias,
          macro_verdict_th: spotDetail.macro_verdict_th,
        }
      : null;
    const shared = {
      global_macro: globalMacro,
      morning_intel: morningIntel,
      fred_macro: fredSnap,
      market_state: marketState,
      next_high_impact: cal.next_high_impact,
      in_news_blackout: cal.in_news_blackout,
      mtf_votes: mtfVotes,
    };

    // Without candles there is nothing to analyse: return the synced feeds and say that the chart is unavailable.
    if (!candleRes || candleRes.candles.length < 40) {
      const x = sym === 'XAUUSD' ? spotDetail : null;
      return {
        ...shared,
        degraded: true,
        market: { symbol: sym, timeframe: tf, price: x?.price ?? null, change_24h_pct: x?.change, source: x?.source || 'ไม่มีข้อมูลแท่งเทียนล่าสุด', stale: true, as_of: x?.as_of || '', candles: [], updated_at: thaiNow() },
        killzone: computeGoldSessionIntelBrowser([]).killzone,
        adr: null,
        asia_range: null,
        smc: null,
      };
    }

    const { candles, source } = candleRes;
    const n = candles.length;
    const closes = candles.map((c) => c.close);
    const highs = candles.map((c) => c.high);
    const lows = candles.map((c) => c.low);
    const last = closes[n - 1];
    const e20 = ema(closes, 20);
    const e50 = ema(closes, 50);
    const e200 = ema(closes, Math.min(200, Math.max(50, n - 1)));
    const rsi = calcRsi(closes, 14);
    const macd = calcMacdHist(closes);
    const atrArr = calcAtr(candles, 14);
    const atr = Math.max(1e-5, atrArr[n - 1]);
    const sessionIntel = computeGoldSessionIntelBrowser(candles);
    const trend = e20[n - 1] >= e50[n - 1] ? 'BULLISH' : 'BEARISH';

    // OLS linear regression channel (last 48 bars)
    const chN = Math.min(48, n);
    const chCl = closes.slice(-chN);
    const xm = (chN - 1) / 2;
    const ym = chCl.reduce((a, b) => a + b, 0) / chN;
    let num = 0, den = 0;
    for (let i = 0; i < chN; i++) {
      num += (i - xm) * (chCl[i] - ym);
      den += (i - xm) * (i - xm);
    }
    const slope = num / (den || 1);
    const intercept = ym - slope * xm;
    const std = Math.sqrt(chCl.reduce((a, v, i) => a + (v - (intercept + slope * i)) ** 2, 0) / chN) || atr;
    const midNow = intercept + slope * (chN - 1);
    const upperNow = midNow + 2 * std;
    const lowerNow = midNow - 2 * std;
    const posPct = Math.max(0, Math.min(100, +(((last - lowerNow) / Math.max(1e-6, upperNow - lowerNow)) * 100).toFixed(1)));
    const pipMult = sym === 'XAUUSD' ? 10 : sym === 'EURUSD' ? 10000 : sym === 'USDJPY' ? 100 : 1;

    // Liquidity highs/lows, session and previous range, VWAP
    const bsl = Math.max(...highs.slice(-36));
    const ssl = Math.min(...lows.slice(-36));
    const sessionHigh = Math.max(...highs.slice(-24));
    const sessionLow = Math.min(...lows.slice(-24));
    const prevHigh = Math.max(...highs.slice(-72, -24));
    const prevLow = Math.min(...lows.slice(-72, -24));

    let pvSum = 0, vSum = 0;
    candles.slice(-48).forEach((c) => {
      const tp = (c.high + c.low + c.close) / 3;
      const v = Math.max(1, c.volume || 1);
      pvSum += tp * v;
      vSum += v;
    });
    const vwap = +(pvSum / Math.max(1, vSum)).toFixed(2);

    // Fair value gaps, momentum candles and the four structure steps
    const fvgs: any[] = [];
    for (let i = 2; i < n; i++) {
      if (lows[i] > highs[i - 2] && lows[i] - highs[i - 2] >= atr * 0.25) {
        fvgs.push({ side: 'BULLISH', top: lows[i], bottom: highs[i - 2], time: candles[i - 1].time });
      } else if (highs[i] < lows[i - 2] && lows[i - 2] - highs[i] >= atr * 0.25) {
        fvgs.push({ side: 'BEARISH', top: lows[i - 2], bottom: highs[i], time: candles[i - 1].time });
      }
    }
    const momentum = candles
      .map((c, i) => ({ idx: i, body: Math.abs(c.close - c.open), dir: c.close >= c.open ? 'BULLISH' : 'BEARISH', time: c.time }))
      .filter((x) => x.body >= atr * 1.4)
      .slice(-4)
      .map((x) => ({ direction: x.dir, atr_mult: +(x.body / atr).toFixed(2), bars_ago: n - 1 - x.idx }));

    const step1Sweep = lows.slice(-16).some((l, idx) => l <= ssl + atr * 0.15 && closes[n - 16 + idx] > ssl + atr * 0.3) ||
      highs.slice(-16).some((h, idx) => h >= bsl - atr * 0.15 && closes[n - 16 + idx] < bsl - atr * 0.3);
    const step2Disp = momentum.some((m) => m.bars_ago <= 14);
    const step3Bos = last > Math.max(...highs.slice(-24, -4)) || last < Math.min(...lows.slice(-24, -4));
    const activeFvg = fvgs[fvgs.length - 1];
    const step4Fvg = Boolean(activeFvg && last >= activeFvg.bottom - atr * 0.6 && last <= activeFvg.top + atr * 0.6);
    const mssCount = [step1Sweep, step2Disp, step3Bos, step4Fvg].filter(Boolean).length;

    const entry = +(trend === 'BULLISH' ? Math.max(lowerNow, last - atr * 0.7) : Math.min(upperNow, last + atr * 0.7)).toFixed(2);
    const slDist = Math.max(sym === 'XAUUSD' ? 10 : atr * 1.5, +(atr * 1.8).toFixed(2));
    const slPrice = +(trend === 'BULLISH' ? entry - slDist : entry + slDist).toFixed(2);
    const tp1 = +(trend === 'BULLISH' ? entry + slDist * 2.2 : entry - slDist * 2.2).toFixed(2);
    const tp2 = +(trend === 'BULLISH' ? entry + slDist * 3.2 : entry - slDist * 3.2).toFixed(2);
    const slPips = +(Math.abs(entry - slPrice) * pipMult).toFixed(1);
    await pullFirewallProfile().catch(() => {});
    const activeFw = getActiveFirewallConfig();
    const portBal = Number(q.get('balance') || activeFw.account_balance || 10000);
    const portRisk = Number(q.get('risk_pct') || activeFw.max_risk_per_trade_pct || 1.0);
    const sizing = calcPosition({ account_balance: portBal, risk_pct: portRisk, sl_pips: slPips, symbol: sym, usdjpy: sym === 'USDJPY' ? last : undefined });

    // Rule-based confluence score; a factor with no data scores zero.
    const macroKnown = Boolean(spotDetail && (spotDetail.dxy || spotDetail.us10y));
    const macroPts = !macroKnown ? 0 : spotDetail!.macro_bias === trend ? 20 : spotDetail!.macro_bias === 'NEUTRAL' ? 10 : 4;
    const roomInChannel = trend === 'BULLISH' ? 100 - posPct : posPct;
    const liqPts = Math.min(30, (roomInChannel >= 50 ? 20 : roomInChannel > 18 ? 12 : 6) + (step1Sweep ? 10 : 0));
    const smcPts = Math.round(mssCount * 7.5);
    const sessPts = ({ PRIME: 20, REVERSAL: 12, ACCUMULATION: 10 } as Record<string, number>)[sessionIntel.killzone.grade] ?? 5;
    const score = Math.min(100, macroPts + liqPts + smcPts + sessPts);
    const atEdge = (posPct >= 82 && trend === 'BULLISH') || (posPct <= 18 && trend === 'BEARISH');
    const noLive = sym === 'XAUUSD' && !liveSpot;
    const gate = cal.in_news_blackout ? 'NO-TRADE' : noLive || atEdge ? 'WAIT' : score >= 75 ? 'GO' : 'WAIT';
    const gateReason =
      gate === 'NO-TRADE' ? 'อยู่ในช่วง News Blackout ข่าวแรง — หยุดเทรดชั่วคราว'
      : noLive ? 'ยังไม่ได้รับราคา Spot สด — รอข้อมูลล่าสุดก่อนใช้แผน'
      : atEdge ? `ราคาชิดขอบกรอบ (${posPct}%) — รอย่อเข้า ${entry}`
      : gate === 'WAIT' ? `Confluence ${score}/100 ยังไม่ถึงเกณฑ์ 75`
      : `Confluence ${score}/100 ผ่านเกณฑ์ — วางแผนพร้อมคุมความเสี่ยงผ่าน Firewall`;

    const refIdx = Math.max(0, n - (tf === 'M15' ? 96 : 24));
    const chg24 = +(((last - closes[refIdx]) / Math.max(1e-6, closes[refIdx])) * 100).toFixed(2);
    const marketPrice = noLive ? spotDetail?.price ?? null : last;

    return {
      ...shared,
      market: { symbol: sym, timeframe: tf, price: marketPrice, change_24h_pct: chg24, source, stale: noLive, as_of: noLive ? spotDetail?.as_of || '' : thaiNow(), candles, updated_at: thaiNow() },
      killzone: sessionIntel.killzone,
      adr: sessionIntel.adr,
      asia_range: sessionIntel.asia_range,
      smc: {
        trend,
        rsi14_now: rsi[n - 1],
        macd_hist_now: macd[n - 1],
        atr14: +atr.toFixed(2),
        vwap,
        session_high: sessionHigh,
        session_low: sessionLow,
        prev_high: prevHigh,
        prev_low: prevLow,
        series: {
          ema20: candles.map((c, i) => ({ time: c.time, value: +e20[i].toFixed(2) })),
          ema50: candles.map((c, i) => ({ time: c.time, value: +e50[i].toFixed(2) })),
          ema200: candles.map((c, i) => ({ time: c.time, value: +e200[i].toFixed(2) })),
          rsi14: candles.map((c, i) => ({ time: c.time, value: rsi[i] })),
          macd_hist: candles.map((c, i) => ({ time: c.time, value: macd[i] })),
        },
        smc: {
          bsl, ssl,
          recent_sweep_bull: step1Sweep && trend === 'BULLISH',
          recent_sweep_bear: step1Sweep && trend === 'BEARISH',
          fvgs: fvgs.slice(-3),
          golden_zone: { high: entry, low: +(entry - atr).toFixed(2), reason_th: `โซนรอย่อ คำนวณจาก ATR และกรอบราคา (ราคาอ้างอิง ${last.toFixed(2)})` },
          momentum_candles: momentum,
        },
        channel: {
          direction: slope >= 0 ? 'ขาขึ้น' : 'ขาลง',
          position_pct: posPct,
          slope_pips_per_bar: +(slope * pipMult).toFixed(1),
          lower: +lowerNow.toFixed(2),
          mid: +midNow.toFixed(2),
          upper: +upperNow.toFixed(2),
          dist_to_lower_pips: +((last - lowerNow) * pipMult).toFixed(1),
          dist_to_upper_pips: +((upperNow - last) * pipMult).toFixed(1),
          channel_points: chCl.map((v, i) => ({ close: v, upper: +(intercept + slope * i + 2 * std).toFixed(2), mid: +(intercept + slope * i).toFixed(2), lower: +(intercept + slope * i - 2 * std).toFixed(2) })),
          reading_th: posPct >= 80 ? `ราคาอยู่ ${posPct}% ของกรอบ — ชิดขอบบน ห้ามไล่ Buy รอถอยเข้า Golden Zone` : posPct <= 22 ? `ราคาอยู่ ${posPct}% ของกรอบ — ชิดขอบล่าง โซนได้เปรียบดักกลับตัว` : `ราคาอยู่ ${posPct}% ของกรอบ — อยู่ในระยะเทรดตามโครงสร้างหลัก`,
        },
        mss: {
          completed_steps: mssCount,
          status_th: mssCount === 4 ? 'เกิด MSS ครบ 4 ขั้นแล้ว!' : mssCount >= 2 ? `กำลังก่อตัว (${mssCount}/4 ขั้น)` : 'ยังไม่เกิด',
          steps: [
            { id: 1, label: 'กวาดสภาพคล่อง (Liquidity Sweep)', passed: step1Sweep },
            { id: 2, label: 'แท่ง Displacement ≥ 1.4× ATR', passed: step2Disp },
            { id: 3, label: 'ทำลายโครงสร้าง (BOS / CHoCH)', passed: step3Bos },
            { id: 4, label: 'รอราคา Retrace ฟิลเข้า FVG', passed: step4Fvg },
          ],
        },
        confluence: {
          score, gate,
          gate_reason_th: gateReason,
          breakdown: { macro: { score: macroPts, max: 20 }, liquidity: { score: liqPts, max: 30 }, smc: { score: smcPts, max: 30 }, session: { score: sessPts, max: 20 } },
        },
        boss_plan: { side: trend === 'BULLISH' ? 'BUY LIMIT' : 'SELL LIMIT', entry_price: entry, sl_price: slPrice, tp1_price: tp1, tp2_price: tp2, sl_pips: slPips, rr_tp1: 2.2, rr_tp2: 3.2, sizing },
      },
    };
  }

  if (p === '/api/news') {
    const mi = await fetch('./morning_intel.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const highlights: any[] = mi?.xaudaily?.highlights || [];
    return {
      source: 'Edge Standby (XAU Daily Macro Highlights)',
      is_live: false,
      updated_at: new Date().toLocaleTimeString('th-TH', { hour12: false }) + ' น.',
      items: highlights.map((h: any) => ({
        title: `${h.label}: ${h.value} (${h.as_of || 'ล่าสุด'})`,
        link: 'https://xaudaily.com/',
        source: 'XAU Daily',
        thai_time: h.as_of || 'ล่าสุด',
        impact: '',
        bias: 'NEUTRAL',
        bias_th: 'มหภาค',
      })),
    };
  }

  if (p === '/api/macro') {
    const [spotDetail, cot, calendar, xauH1, eurH1, jpyH1, btcH1, fredSnap, morningIntel, marketState] = await Promise.all([
      fetchRealSpotXauDetailed(1500),
      fetchLiveCftcCotBrowser(),
      fetchRealCalendarBrowser(),
      // A feed that is down leaves its asset out instead of failing the whole page.
      fetchLiveCandlesBrowser('XAUUSD', 'H1', 180).catch(() => ({ candles: [] as any[] })),
      fetchLiveCandlesBrowser('EURUSD', 'H1', 180).catch(() => ({ candles: [] as any[] })),
      fetchLiveCandlesBrowser('USDJPY', 'H1', 180).catch(() => ({ candles: [] as any[] })),
      fetchLiveCandlesBrowser('BTCUSD', 'H1', 180).catch(() => ({ candles: [] as any[] })),
      fetchFredSnapshotBrowser(),
      fetchMorningIntelBrowser(),
      fetchMarketStateBrowser(),
    ]);

    const seriesMap: Record<string, any[]> = { XAUUSD: xauH1.candles, EURUSD: eurH1.candles, USDJPY: jpyH1.candles, BTCUSD: btcH1.candles };
    const loaded = ['XAUUSD', 'EURUSD', 'USDJPY', 'BTCUSD'].filter((s) => seriesMap[s].length > 0);
    const has = (s: string) => loaded.includes(s);
    const ret = (arr: any[], back: number) => {
      if (arr.length <= back) return 0;
      const b = arr[arr.length - 1 - back].close;
      const c = arr[arr.length - 1].close;
      return +(((c - b) / Math.max(1e-6, b)) * 100).toFixed(2);
    };

    const strengthTable = loaded
      .map((s) => ({
        symbol: s,
        price: seriesMap[s][seriesMap[s].length - 1].close,
        r_1h: ret(seriesMap[s], 1),
        r_4h: ret(seriesMap[s], 4),
        r_24h: ret(seriesMap[s], 24),
        r_3d: ret(seriesMap[s], Math.min(72, seriesMap[s].length - 1)),
        r_5d: ret(seriesMap[s], Math.min(120, seriesMap[s].length - 1)),
      }))
      .sort((a, b) => b.r_24h - a.r_24h);

    // Real Base-100 weekly series (last 72 H1 bars) + timestamps
    const base100: Record<string, number[]> = {};
    const base100Times: number[] = (seriesMap.XAUUSD || []).slice(-72).map((c) => c.time);
    ['XAUUSD', 'EURUSD', 'USDJPY', 'BTCUSD'].forEach((s) => {
      const slice = seriesMap[s].slice(-72);
      const b0 = slice[0]?.close || 1;
      base100[s] = slice.map((c) => +((c.close / b0) * 100).toFixed(2));
    });

    // Real cumulative % curves for 1d (24h), 3d (72h), 10d (up to 180h)
    const buildWindowCurves = (bars: number) => {
      const out: Record<string, number[]> = {};
      ['XAUUSD', 'EURUSD', 'USDJPY', 'BTCUSD'].forEach((s) => {
        const sl = seriesMap[s].slice(-Math.min(bars, seriesMap[s].length));
        const b0 = sl[0]?.close || 1;
        out[s] = sl.map((c) => +(((c.close - b0) / Math.max(1e-6, b0)) * 100).toFixed(2));
      });
      // USD proxy curve from EURUSD & USDJPY (fallback to -EURUSD if JPY is unavailable)
      const len = out.USDJPY.length > 0 ? Math.min(out.EURUSD.length, out.USDJPY.length) : out.EURUSD.length;
      out.USD = Array.from({ length: len }, (_, i) =>
        out.USDJPY.length > 0
          ? +(-0.65 * out.EURUSD[i] + 0.35 * out.USDJPY[i]).toFixed(2)
          : +(-out.EURUSD[i]).toFixed(2)
      );
      return out;
    };
    const curvesByWindow = {
      '1d': buildWindowCurves(24),
      '3d': buildWindowCurves(72),
      '10d': buildWindowCurves(180),
    };

    // Real Pearson correlations (configurable window)
    const pearsonWin = (a: number[], b: number[], window = 48) => {
      const len = Math.min(a.length, b.length, window);
      if (len < 5) return 0;
      const xa = a.slice(-len), xb = b.slice(-len);
      const ma = xa.reduce((s, v) => s + v, 0) / len;
      const mb = xb.reduce((s, v) => s + v, 0) / len;
      let num = 0, da = 0, db = 0;
      for (let i = 0; i < len; i++) {
        num += (xa[i] - ma) * (xb[i] - mb);
        da += (xa[i] - ma) ** 2;
        db += (xb[i] - mb) ** 2;
      }
      return +(num / Math.max(1e-9, Math.sqrt(da * db))).toFixed(2);
    };
    const pearson = (a: number[], b: number[]) => pearsonWin(a, b, 48);

    // Real Thai-time hourly volatility profile for ALL 4 assets + current hour range vs average
    const curHrTh = (new Date().getUTCHours() + 7) % 24;
    const buildHourly = (candles: any[], sym: string) => {
      const b: Record<number, number[]> = {};
      for (let h = 0; h < 24; h++) b[h] = [];
      candles.forEach((c) => {
        const hr = (new Date(c.time * 1000).getUTCHours() + 7) % 24;
        b[hr].push(c.high - c.low);
      });
      const digits = sym === 'EURUSD' ? 5 : sym === 'USDJPY' ? 3 : 2;
      const list = Array.from({ length: 24 }, (_, h) => {
        const avg = b[h].length ? b[h].reduce((s, v) => s + v, 0) / b[h].length : 0;
        return { hour: h, label: `${String(h).padStart(2, '0')}:00`, avg_range: +avg.toFixed(digits), pct_of_day: 0 };
      });
      const tot = list.reduce((s, x) => s + x.avg_range, 0) || 1;
      list.forEach((x) => { x.pct_of_day = +((x.avg_range / tot) * 100).toFixed(2); });
      const top3 = [...list].sort((a, b) => b.avg_range - a.avg_range).slice(0, 3).map((x) => x.label);
      const lastBar = candles[candles.length - 1];
      const curRange = lastBar ? +(lastBar.high - lastBar.low).toFixed(digits) : 0;
      const curAvg = list[curHrTh]?.avg_range || 0;
      const ratioPct = curAvg > 0 ? +((curRange / curAvg) * 100).toFixed(0) : 0;
      return { list, top3, curRange, curAvg, ratioPct };
    };

    const hXau = buildHourly(xauH1.candles, 'XAUUSD');
    const hEur = buildHourly(eurH1.candles, 'EURUSD');
    const hJpy = buildHourly(jpyH1.candles, 'USDJPY');
    const hBtc = buildHourly(btcH1.candles, 'BTCUSD');
    const symKey = (q.get('symbol') || 'XAUUSD').toUpperCase();
    const symClock = symKey === 'EURUSD' ? hEur : symKey === 'USDJPY' ? hJpy : symKey === 'BTCUSD' ? hBtc : hXau;

    const eur24 = strengthTable.find((x) => x.symbol === 'EURUSD')?.r_24h;
    const jpy24 = strengthTable.find((x) => x.symbol === 'USDJPY')?.r_24h;
    const dxyChg: number | null = spotDetail?.dxy?.change_pct ?? (eur24 === undefined || jpy24 === undefined ? null : +(-0.65 * eur24 + 0.35 * jpy24).toFixed(2));
    const correlations: Record<string, number> = {};
    ['EURUSD', 'USDJPY', 'BTCUSD'].forEach((s) => {
      if (has('XAUUSD') && has(s)) correlations[s] = pearson(seriesMap.XAUUSD.map((c) => c.close), seriesMap[s].map((c) => c.close));
    });

    // Build full NxN correlation matrix (48h & 120h) including USD proxy + SMT Divergence alert
    const closeSeries: Record<string, number[]> = {
      XAUUSD: seriesMap.XAUUSD.map((c) => c.close),
      EURUSD: seriesMap.EURUSD.map((c) => c.close),
      USDJPY: seriesMap.USDJPY.map((c) => c.close),
      BTCUSD: seriesMap.BTCUSD.map((c) => c.close),
    };
    const eurS = closeSeries.EURUSD;
    const jpyS = closeSeries.USDJPY;
    const lnU = jpyS.length >= 5 ? Math.min(eurS.length, jpyS.length) : eurS.length;
    const e0 = lnU > 0 ? eurS[eurS.length - lnU] : 1;
    const j0 = jpyS.length >= 5 && lnU > 0 ? jpyS[jpyS.length - lnU] : 1;
    closeSeries.USD = Array.from({ length: lnU }, (_, i) => {
      const eRet = (eurS[eurS.length - lnU + i] - e0) / Math.max(1e-6, e0);
      if (jpyS.length >= 5) {
        const jRet = (jpyS[jpyS.length - lnU + i] - j0) / Math.max(1e-6, j0);
        return +(100 + (-0.65 * eRet + 0.35 * jRet) * 100).toFixed(4);
      }
      return +(100 - eRet * 100).toFixed(4);
    });
    const matSyms = ['XAUUSD', 'USD', 'EURUSD', 'USDJPY', 'BTCUSD'].filter((s) => (closeSeries[s]?.length || 0) >= 5);
    const buildCorrMat = (window: number) => {
      const m: Record<string, Record<string, number>> = {};
      for (const s1 of matSyms) {
        m[s1] = {};
        for (const s2 of matSyms) {
          m[s1][s2] = s1 === s2 ? 1.0 : pearsonWin(closeSeries[s1], closeSeries[s2], window);
        }
      }
      return m;
    };
    const w48 = matSyms.length >= 2 ? buildCorrMat(48) : null;
    const w120 = matSyms.length >= 2 ? buildCorrMat(120) : null;
    const goldUsdCorr = w48?.XAUUSD?.USD;
    if (goldUsdCorr !== undefined) correlations.USD = goldUsdCorr;
    const smtAlert =
      goldUsdCorr === undefined
        ? null
        : goldUsdCorr >= 0.35
          ? {
              status: 'DIVERGENCE_SAFE_HAVEN',
              label_th: 'ทองวิ่งตามดอลลาร์ (Safe-Haven / SMT Divergence)',
              detail_th: `ปกติทองวิ่งสวนดอลลาร์ แต่รอบ 48 ชม. ค่าสหสัมพันธ์พลิกเป็น +${goldUsdCorr.toFixed(2)} สะท้อนแรงซื้อทองหนีความเสี่ยงหรือแรงซื้อจากเอเชีย/ธนาคารกลาง`,
            }
          : goldUsdCorr <= -0.55
            ? {
                status: 'CLASSIC_INVERSE',
                label_th: 'ความสัมพันธ์ปกติ (ทองวิ่งสวนดอลลาร์ชัด)',
                detail_th: `ค่าสหสัมพันธ์ทองกับดอลลาร์ ${goldUsdCorr.toFixed(2)} (ตรงตำรา) — ใช้ DXY ยืนยันทิศทางเข้าเทรดทองได้แม่นยำ`,
              }
            : {
                status: 'DECOUPLED',
                label_th: 'ทองเริ่มแยกตัวจากดอลลาร์ (รอปัจจัยใหม่)',
                detail_th: `ค่าสหสัมพันธ์ทอง-ดอลลาร์ ${goldUsdCorr >= 0 ? '+' : ''}${goldUsdCorr.toFixed(2)} (เบาบาง) — โฟกัสโซนสภาพคล่องและข่าวแรงสหรัฐฯ เป็นหลัก`,
              };

    return {
      fred_macro: fredSnap,
      morning_intel: morningIntel,
      market_state: marketState,
      global_macro: spotDetail
        ? {
            spot_xau: spotDetail.price,
            futures_gc: spotDetail.futures_gc,
            real_basis: spotDetail.real_basis,
            dxy: spotDetail.dxy,
            us10y: spotDetail.us10y,
            vix: spotDetail.vix,
            silver: spotDetail.silver,
            gold_silver_ratio: spotDetail.gold_silver_ratio,
            macro_bias: spotDetail.macro_bias,
            macro_verdict_th: spotDetail.macro_verdict_th,
          }
        : null,
      cross_market: {
        strongest: strengthTable[0] ?? null,
        weakest: strengthTable[strengthTable.length - 1] ?? null,
        dxy_proxy_change_24h_pct: dxyChg,
        dxy_pressure_on_gold: dxyChg === null ? 'ไม่มีข้อมูล' : dxyChg > 0.1 ? 'กดดันทองคำ (DXY แข็ง)' : dxyChg < -0.1 ? 'หนุนทองคำ (DXY อ่อน)' : 'เป็นกลาง',
        correlations_vs_gold: correlations,
        correlation_matrix: w48 ? { symbols: matSyms, w48, w120, smt_alert: smtAlert } : null,
        strength_table: strengthTable,
        base100,
        base100_times: base100Times,
        curves_by_window: curvesByWindow,
      },
      cot,
      vol_clock: {
        thai_time_now: new Date().toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }) + ' น.',
        current_hour: curHrTh,
        top3_hours: symClock.top3,
        top3_by_asset: {
          XAUUSD: hXau.top3,
          EURUSD: hEur.top3,
          USDJPY: hJpy.top3,
          BTCUSD: hBtc.top3,
        },
        hourly_by_asset: {
          XAUUSD: hXau.list.map((x) => x.pct_of_day),
          EURUSD: hEur.list.map((x) => x.pct_of_day),
          USDJPY: hJpy.list.map((x) => x.pct_of_day),
          BTCUSD: hBtc.list.map((x) => x.pct_of_day),
        },
        current_hour_vs_avg: [
          { symbol: 'XAUUSD', label: 'ทอง', current: hXau.curRange, avg: hXau.curAvg, pct: hXau.ratioPct },
          { symbol: 'EURUSD', label: 'EURUSD', current: hEur.curRange, avg: hEur.curAvg, pct: hEur.ratioPct },
          { symbol: 'USDJPY', label: 'USDJPY', current: hJpy.curRange, avg: hJpy.curAvg, pct: hJpy.ratioPct },
          { symbol: 'BTCUSD', label: 'BTC', current: hBtc.curRange, avg: hBtc.curAvg, pct: hBtc.ratioPct },
        ].filter((x) => has(x.symbol)),
        hourly_profile: symClock.list,
      },
      calendar,
    };
  }

  if (p === '/api/calc/position') {
    const b = body || {};
    if (String(b.symbol || '').toUpperCase() !== 'USDJPY') return calcPosition(b);
    const jpyPx = await fetchUsdJpyTickerBrowser();
    return calcPosition({ ...b, usdjpy: jpyPx ?? undefined });
  }
  if (p === '/api/calc/kelly') {
    const wr = Number(body?.win_rate_pct || 58) / 100;
    const rr = Number(body?.reward_risk || 2.0);
    const ev = +(wr * rr - (1 - wr)).toFixed(3);
    const kelly = Math.max(0, +(wr - (1 - wr) / rr) * 100);
    return { expectancy_r: ev, half_kelly_pct: +(kelly / 2).toFixed(1), full_kelly_pct: +kelly.toFixed(1) };
  }
  if (p === '/api/calc/montecarlo') {
    const bal = Number(body?.account_balance || 10000);
    const r = Number(body?.risk_pct || 1) / 100;
    const wr = Number(body?.win_rate_pct || 58) / 100;
    const rr = Number(body?.reward_risk || 2);
    const sample_paths = [];
    const finals = [];
    let ruin = 0;
    for (let k = 0; k < 400; k++) {
      let eq = bal, peak = bal, hitRuin = false;
      const path = [eq];
      for (let t = 0; t < 50; t++) {
        eq += Math.random() < wr ? eq * r * rr : -eq * r;
        if (eq > peak) peak = eq;
        if ((peak - eq) / peak >= 0.1) hitRuin = true;
        if (k < 24) path.push(+eq.toFixed(2));
      }
      if (hitRuin) ruin++;
      finals.push(eq);
      if (k < 24) sample_paths.push(path);
    }
    finals.sort((a, b) => a - b);
    return { median_final_equity: +finals[200].toFixed(2), prob_hit_ruin_dd_pct: +((ruin / 400) * 100).toFixed(1), sample_paths };
  }

  if (p === '/api/backtest/run') {
    const { candles } = await fetchLiveCandlesBrowser(body?.symbol || 'XAUUSD', body?.timeframe || 'M15', 200);
    return runRealBarByBarBacktest(candles, body?.preset_id || 'london_sweep_fvg', body?.custom_prompt || '', Number(body?.initial_capital || 10000), Number(body?.risk_pct || 1));
  }

  if (p === '/api/agents') return { agents: readLS(LS_AGENTS, []) };
  if (p === '/api/agents/deploy' && method === 'POST') {
    const list = readLS<any[]>(LS_AGENTS, []);
    const item = { id: Date.now(), ...body, created_at: new Date().toISOString(), last_signal: 'บันทึกไว้ในเครื่องนี้ (ยังไม่มีตัวเฝ้าสัญญาณอัตโนมัติ)' };
    writeLS(LS_AGENTS, [item, ...list]);
    const tgRes = body?.telegram_enabled ? await sendTelegramDirectBrowser(`🤖 <b>TLaB Strategy Saved</b>\n${body.name} (${body.symbol} ${body.timeframe})\nWR: ${body.win_rate}% · PF: ${body.profit_factor}`) : null;
    return { ok: true, id: item.id, telegram: tgRes };
  }
  if (p.startsWith('/api/agents/') && method === 'DELETE') {
    const id = Number(p.split('/').pop());
    writeLS(LS_AGENTS, readLS<any[]>(LS_AGENTS, []).filter((a) => a.id !== id));
    return { ok: true, deleted_id: id };
  }

  if (p === '/api/firewall' || p === '/api/firewall/config') {
    if (p === '/api/firewall/config' && body) {
      if (body.preset) {
        writeLS(LS_PRESET, body.preset);
        if (body.account_balance === undefined && body.max_risk_per_trade_pct === undefined) {
          writeLS(LS_FW_CUSTOM, {});
        }
      }
      const overrides: Record<string, any> = readLS(LS_FW_CUSTOM, {});
      for (const k of ['account_balance', 'max_risk_per_trade_pct', 'daily_dd_limit_pct', 'max_consecutive_losses']) {
        if (body[k] !== undefined) overrides[k] = Number(body[k]);
      }
      writeLS(LS_FW_CUSTOM, overrides);
      await pushFirewallProfile().catch(() => {});
    } else {
      await pullFirewallProfile().catch(() => {});
    }
    const cfg = getActiveFirewallConfig();
    const trades = await loadTrades();
    const bal = Math.max(100, Number(cfg.account_balance || 10000));
    const risk = journalRisk(trades, bal);
    // Row Level Security returns MT5 data only to the admin; everyone else gets an empty result.
    const session = await currentSession();
    const [tele, signals] = session
      ? await Promise.all([
          supabase!.from('mt5_telemetry').select('*').maybeSingle(),
          supabase!.from('mt5_signals').select('*').order('id', { ascending: false }).limit(25),
        ])
      : [null, null];
    const t: any = tele?.data;
    const connected = Boolean(t?.last_heartbeat && Date.now() - new Date(t.last_heartbeat).getTime() < 5 * 60_000);
    return {
      config: cfg,
      telemetry: t
        ? { ...t, connected, balance: Number(t.balance), equity: Number(t.equity) }
        : { connected: false, balance: bal, equity: +(bal + risk.totalPnl).toFixed(2), open_positions: 0, consecutive_losses: risk.lossStreak },
      computed: {
        daily_dd_used_pct: risk.dailyDdPct,
        max_dd_used_pct: risk.totalPnl < 0 ? +((Math.abs(risk.totalPnl) / bal) * 100).toFixed(2) : 0,
        daily_dd_remaining_pct: +Math.max(0, Number(cfg.daily_dd_limit_pct || 5) - risk.dailyDdPct).toFixed(2),
      },
      presets: PRESETS,
      recent_plans: signals?.data ?? [],
    };
  }

  if (p === '/api/journal') {
    const trades = await loadTrades();
    const sym = q.get('symbol') || 'ALL';
    const days = Number(q.get('days') || 0);
    const cutoff = days > 0 ? Date.now() - days * 86400000 : 0;
    const filt = trades.filter((t) => (sym === 'ALL' || t.symbol === sym) && (!cutoff || new Date(t.closed_at).getTime() >= cutoff));
    const wins = filt.filter((t) => t.pnl > 0);
    const losses = filt.filter((t) => t.pnl <= 0);
    const net = +filt.reduce((a, b) => a + b.pnl, 0).toFixed(2);
    const gw = wins.reduce((a, b) => a + b.pnl, 0);
    const gl = Math.abs(losses.reduce((a, b) => a + b.pnl, 0));
    let cum = 0, peak = 0, mdd = 0;
    const eq = filt.map((t) => {
      cum += t.pnl; if (cum > peak) peak = cum; if (cum - peak < mdd) mdd = cum - peak;
      return { date: String(t.closed_at).slice(0, 10), equity_pnl: +cum.toFixed(2), drawdown: +(cum - peak).toFixed(2) };
    });
    const tilt = filt.filter((t) => !t.followed_plan);
    const saved = +Math.abs(tilt.filter((t) => t.pnl < 0).reduce((a, b) => a + b.pnl, 0)).toFixed(2);
    const disc = +filt.filter((t) => t.followed_plan).reduce((a, b) => a + b.pnl, 0).toFixed(2);
    const calMap: Record<string, number> = {};
    filt.forEach((t) => { const d = String(t.closed_at).slice(0, 10); calMap[d] = +(calMap[d] || 0) + t.pnl; });
    const withR = filt.filter((t) => Number(t.risk_usd) > 0);

    let streakType = 'NONE', streakCount = 0;
    for (let i = filt.length - 1; i >= 0; i--) {
      const cur = filt[i].pnl > 0 ? 'WIN' : 'LOSS';
      if (streakType === 'NONE') { streakType = cur; streakCount = 1; }
      else if (cur === streakType) streakCount++;
      else break;
    }

    return {
      kpis: {
        total_trades: filt.length, wins: wins.length, losses: losses.length, net_pnl: net,
        win_rate_pct: filt.length ? +((wins.length / filt.length) * 100).toFixed(1) : 0,
        profit_factor: filt.length ? +(gw / Math.max(1, gl)).toFixed(2) : 0,
        avg_r: withR.length ? +(withR.reduce((a, b) => a + b.r_multiple, 0) / withR.length).toFixed(2) : 0,
        expectancy_usd: filt.length ? +(net / filt.length).toFixed(2) : 0,
        avg_win_usd: wins.length ? +(gw / wins.length).toFixed(2) : 0,
        avg_loss_usd: losses.length ? +(-(gl / losses.length)).toFixed(2) : 0,
        max_drawdown_usd: +mdd.toFixed(2),
        streak_type: streakType,
        streak_count: streakCount,
      },
      forensics: {
        has_tilt_warning: tilt.length > 0,
        tilt_trades_count: tilt.length,
        actual_net_pnl: net,
        disciplined_net_pnl: disc,
        money_saved_with_firewall: saved,
        diagnosis_th: !filt.length
          ? 'ยังไม่มีบันทึกเทรด — เพิ่มออเดอร์หรือนำเข้าไฟล์ MT5 เพื่อเริ่มวิเคราะห์'
          : tilt.length > 0 ? `ตรวจพบ ${tilt.length} ไม้นอกแผน หากไม่เทรดไม้เหล่านั้นจะเลี่ยงขาดทุนได้ $${saved.toLocaleString()} (ผลสุทธิเฉพาะไม้ตามแผน $${disc.toLocaleString()})` : 'ไม่พบไม้นอกแผนในช่วงที่เลือก',
      },
      equity_curve: eq,
      daily_calendar: Object.entries(calMap).map(([date, pnl]) => ({ date, pnl: +pnl.toFixed(2) })),
      trades: [...filt].reverse(),
    };
  }

  if (p === '/api/journal/trade' && method === 'POST') {
    const id = Date.now();
    const risk = Number(body?.risk_usd) || 0;
    await addTrades([{ ...body, id, ticket: `MAN-${id.toString().slice(-6)}`, r_multiple: risk > 0 ? +(Number(body.pnl) / risk).toFixed(2) : 0, followed_plan: body?.followed_plan ? 1 : 0, closed_at: new Date().toISOString() }]);
    return { ok: true, id };
  }

  if (p.startsWith('/api/journal/trade/') && method === 'DELETE') {
    await deleteTrade(Number(p.split('/').pop()));
    return { ok: true };
  }

  if (p === '/api/journal/reset' && method === 'POST') {
    await clearTrades();
    return { ok: true, message: 'ล้างประวัติเรียบร้อย พร้อมบันทึกพอร์ตจริงแล้ว' };
  }

  if (p === '/api/integrations') {
    const tg = readLS<{ token: string; chatId: string }>(LS_TG, { token: '', chatId: '' });
    return {
      telegram: { configured: Boolean(tg.token && tg.chatId), chat_id: tg.chatId, bot_token_masked: tg.token ? `${tg.token.slice(0, 6)}...${tg.token.slice(-4)}` : '' },
      mt5_bridge: {
        endpoint_heartbeat: functionsBaseUrl ? `${functionsBaseUrl}/mt5-bridge/heartbeat` : 'ยังไม่ได้เชื่อมต่อ Supabase',
        token: '(ตั้งเป็น secret MT5_TOKEN ใน Supabase)',
        production_pipe: 'Trading Bridge v3.08 (Apps Script + VPS EA v3.08)',
        mcp_download_url: 'https://raw.githubusercontent.com/boss4862-pro/tlab-os/main/mcp_server/tlab_mcp_server.py',
      },
    };
  }

  if (p === '/api/integrations/save' && method === 'POST') {
    const prev = readLS<{ token: string; chatId: string }>(LS_TG, { token: '', chatId: '' });
    writeLS(LS_TG, {
      token: body?.telegram_bot_token ? body.telegram_bot_token.trim() : prev.token,
      chatId: body?.telegram_chat_id !== undefined ? body.telegram_chat_id.trim() : prev.chatId,
    });
    return { ok: true, message: 'บันทึก Telegram Token & Chat ID ไว้ในเครื่องนี้เรียบร้อย' };
  }

  if (p === '/api/integrations/telegram-test' && method === 'POST') {
    return sendTelegramDirectBrowser(
      body?.message || '🔥 <b>Trade Like a Boss (TLaB OS)</b> เชื่อมต่อ Telegram สำเร็จแล้ว! พร้อมรับแจ้งเตือนแผนทองคำและ MT5 Firewall'
    );
  }

  if (p === '/api/utm/track' && method === 'POST') {
    if (supabase) {
      const clip = (v: unknown, max: number) => String(v || '').slice(0, max);
      await supabase.from('utm_events').insert({
        event_type: clip(body?.event_type, 40) || 'unknown',
        page: clip(body?.page, 40) || 'today',
        utm_source: clip(body?.utm_source, 60) || 'direct',
        utm_medium: clip(body?.utm_medium, 60),
        utm_campaign: clip(body?.utm_campaign, 80),
        utm_content: clip(body?.utm_content, 80),
      });
    }
    return { ok: Boolean(supabase) };
  }

  throw new Error('ยังไม่รองรับคำสั่งนี้บนเว็บ');
}
