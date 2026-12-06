import {
  fetchRealSpotXauDetailed,
  fetchUsdJpyTickerBrowser,
  getCachedXauBasis,
  handleCloudFallback,
  parseMt5FileBrowser,
  setCachedXauBasis,
  type GlobalMacroSpot,
} from './cloudFallback';

// The site is static (Cloudflare Pages / GitHub Pages). "/api/..." routes are served by the browser engine;
// accounts and private data go to Supabase, and privileged actions go to Supabase Edge Functions.

export type ConnectionMode = 'live' | 'edge' | 'connecting';
let currentConnMode: ConnectionMode = 'connecting';
const connListeners = new Set<(m: ConnectionMode) => void>();

export function subscribeConnectionMode(fn: (m: ConnectionMode) => void): () => void {
  connListeners.add(fn);
  fn(currentConnMode);
  return () => {
    connListeners.delete(fn);
  };
}

function setConnMode(m: ConnectionMode) {
  if (currentConnMode === m) return;
  currentConnMode = m;
  connListeners.forEach((fn) => fn(m));
}

// Lightweight in-memory GET cache + in-flight deduplication for heavy multi-source routes like /api/macro
const GET_CACHE = new Map<string, { ts: number; data: any }>();
const IN_FLIGHT = new Map<string, Promise<any>>();
const MACRO_CACHE_MS = 45_000;

export async function apiGet<T = any>(path: string, bypassCache = false): Promise<T> {
  const isCacheable = path.startsWith('/api/macro');
  if (isCacheable && !bypassCache) {
    const hit = GET_CACHE.get(path);
    if (hit && Date.now() - hit.ts < MACRO_CACHE_MS) {
      return hit.data as T;
    }
    const pending = IN_FLIGHT.get(path);
    if (pending) return (await pending) as T;
  }
  const promise = handleCloudFallback('GET', path)
    .then((data) => {
      if (isCacheable) GET_CACHE.set(path, { ts: Date.now(), data });
      return data;
    })
    .finally(() => {
      if (isCacheable) IN_FLIGHT.delete(path);
    });
  if (isCacheable) IN_FLIGHT.set(path, promise);
  return (await promise) as T;
}

export async function apiPost<T = any>(path: string, body?: any): Promise<T> {
  return handleCloudFallback('POST', path, body);
}

export async function apiDelete<T = any>(path: string): Promise<T> {
  return handleCloudFallback('DELETE', path);
}

export async function apiUploadFile<T = any>(_path: string, file: File): Promise<T> {
  return (await parseMt5FileBrowser(await file.text())) as T;
}

const spotToQuote = (spot: GlobalMacroSpot) => ({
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
  spot_atr_h1: spot.spot_atr_h1,
  spot_adx_h1: spot.spot_adx_h1,
  dxy: spot.dxy,
  us10y: spot.us10y,
  real_yield_10y: spot.real_yield_10y,
  vix: spot.vix,
  silver: spot.silver,
  oil_wti: spot.oil_wti,
  copper: spot.copper,
  spx: spot.spx,
  gold_silver_ratio: spot.gold_silver_ratio,
  gold_oil_ratio: spot.gold_oil_ratio,
  copper_gold_ratio: spot.copper_gold_ratio,
  macro_verdict_th: spot.macro_verdict_th,
  macro_bias: spot.macro_bias,
  ts: Date.now(),
});

export function connectLiveQuotes(onQuotes: (quotes: Record<string, any>) => void): () => void {
  let closed = false;
  let ws: WebSocket | null = null;
  let lastPaxgMid = 0;
  let spotAnchorPrice = 0;
  const latest: Record<string, any> = {};

  const dirOf = (next: number) => {
    const prev = latest.XAUUSD?.price ?? next;
    return next > prev ? 'up' : next < prev ? 'down' : latest.XAUUSD?.dir || 'flat';
  };

  const syncSpotAnchor = async () => {
    if (closed) return;
    const [spot, jpyPx] = await Promise.all([
      fetchRealSpotXauDetailed(1000).catch(() => null),
      fetchUsdJpyTickerBrowser().catch(() => null),
    ]);
    if (closed) return;
    if (jpyPx && jpyPx > 0) latest.USDJPY = { price: jpyPx, ts: Date.now() };
    if (spot) {
      // Only a live spot may anchor the sub-second feed; a stale value is shown as it is.
      spotAnchorPrice = spot.stale ? 0 : spot.price;
      if (spotAnchorPrice && lastPaxgMid > 500) setCachedXauBasis(spotAnchorPrice - lastPaxgMid);
      latest.XAUUSD = { ...spotToQuote(spot), dir: dirOf(spot.price) };
    } else {
      spotAnchorPrice = 0;
      delete latest.XAUUSD;
    }
    setConnMode(spot && !spot.stale ? 'live' : 'edge');
    onQuotes({ ...latest });
  };

  const openSubSecondWs = () => {
    if (closed) return;
    try {
      ws = new WebSocket(
        'wss://data-stream.binance.vision/stream?streams=paxgusdt@bookTicker/paxgusdt@aggTrade/btcusdt@bookTicker/eurusdt@bookTicker'
      );
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          const stream: string = msg?.stream || '';
          const d = msg?.data;
          if (!d) return;

          if (stream.startsWith('paxgusdt@')) {
            const bidRaw = Number(d.b || d.p);
            const askRaw = Number(d.a || d.p);
            if (!bidRaw || !askRaw) return;
            const midRaw = (bidRaw + askRaw) / 2;
            lastPaxgMid = midRaw;

            if (spotAnchorPrice <= 500 || !latest.XAUUSD) return;
            let basis = getCachedXauBasis();
            if (basis === null) {
              basis = spotAnchorPrice - midRaw;
              setCachedXauBasis(basis);
            }
            const spotMid = +(midRaw + basis).toFixed(2);
            if (Math.abs(spotMid - spotAnchorPrice) > 8.0) {
              setCachedXauBasis(spotAnchorPrice - midRaw);
              return;
            }
            const futGc = latest.XAUUSD.futures_gc;
            latest.XAUUSD = {
              ...latest.XAUUSD,
              price: spotMid,
              real_basis: futGc ? +(futGc - spotMid).toFixed(2) : latest.XAUUSD.real_basis,
              dir: dirOf(spotMid),
              ts: Date.now(),
            };
            onQuotes({ ...latest });
          } else if (stream.startsWith('btcusdt@')) {
            const mid = +((Number(d.b) + Number(d.a)) / 2).toFixed(2);
            latest.BTCUSD = { price: mid, bid: Number(d.b), ask: Number(d.a), ts: Date.now() };
            onQuotes({ ...latest });
          } else if (stream.startsWith('eurusdt@')) {
            const mid = +((Number(d.b) + Number(d.a)) / 2).toFixed(5);
            latest.EURUSD = { price: mid, bid: Number(d.b), ask: Number(d.a), ts: Date.now() };
            onQuotes({ ...latest });
          }
        } catch {
          // ignore a malformed message
        }
      };
      ws.onclose = () => {
        if (!closed) setTimeout(openSubSecondWs, 2000);
      };
    } catch {
      // the polling feed keeps working
    }
  };

  syncSpotAnchor().finally(() => {
    if (!closed) openSubSecondWs();
  });
  const spotTimer = setInterval(syncSpotAnchor, 1500);

  return () => {
    closed = true;
    clearInterval(spotTimer);
    ws?.close();
  };
}
