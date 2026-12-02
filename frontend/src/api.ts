import {
  fetchRealSpotXauDetailed,
  getBrokerOffset,
  getCachedXauBasis,
  handleCloudFallback,
  parseMt5FileBrowser,
  setCachedXauBasis,
} from './cloudFallback';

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

async function fetchWithTimeout(input: string, init: RequestInit = {}, timeoutMs = 6000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

let authTokenGetter: () => string | null = () => null;

export function setAuthTokenProvider(fn: () => string | null) {
  authTokenGetter = fn;
}

export function getConfiguredBackendUrl(): string {
  try {
    const custom = localStorage.getItem('tlab_backend_url');
    if (custom) return custom.trim().replace(/\/$/, '');
  } catch {
    // ignore
  }
  return (import.meta.env.VITE_API_BASE || '').trim().replace(/\/$/, '');
}

export function setConfiguredBackendUrl(url: string): void {
  try {
    const clean = url.trim().replace(/\/$/, '');
    if (clean) localStorage.setItem('tlab_backend_url', clean);
    else localStorage.removeItem('tlab_backend_url');
  } catch {
    // ignore
  }
}

function buildAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  const tok = authTokenGetter();
  if (tok && !tok.startsWith('local:')) {
    headers.Authorization = `Bearer ${tok}`;
  }
  return headers;
}

const isGithubPages = typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');

// Lightweight in-memory GET cache for heavy multi-source routes like /api/macro
const GET_CACHE = new Map<string, { ts: number; data: any }>();
const MACRO_CACHE_MS = 45_000;

export async function apiGet<T = any>(path: string, bypassCache = false): Promise<T> {
  const isCacheable = path.startsWith('/api/macro');
  if (isCacheable && !bypassCache) {
    const hit = GET_CACHE.get(path);
    if (hit && Date.now() - hit.ts < MACRO_CACHE_MS) {
      return hit.data as T;
    }
  }
  const base = getConfiguredBackendUrl();
  if (isGithubPages && !base) {
    const data = await handleCloudFallback('GET', path);
    if (isCacheable) GET_CACHE.set(path, { ts: Date.now(), data });
    return data;
  }
  try {
    const timeoutMs = path.startsWith('/api/admin') ? 15000 : 6500;
    const res = await fetchWithTimeout(`${base}${path}`, { headers: buildAuthHeaders() }, timeoutMs);
    if (res.status === 401 || res.status === 403) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new Error(err.detail || `HTTP ${res.status}`);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) throw new Error('Non-JSON response');
    const data = await res.json();
    setConnMode('live');
    if (isCacheable) GET_CACHE.set(path, { ts: Date.now(), data });
    return data;
  } catch (e: any) {
    if (path.startsWith('/api/admin')) throw e;
    setConnMode('edge');
    const data = await handleCloudFallback('GET', path);
    if (isCacheable) GET_CACHE.set(path, { ts: Date.now(), data });
    return data;
  }
}

export async function apiPost<T = any>(path: string, body?: any): Promise<T> {
  const base = getConfiguredBackendUrl();
  if (isGithubPages && !base) return handleCloudFallback('POST', path, body);
  try {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 || res.status === 403) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new Error(err.detail || `HTTP ${res.status}`);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  } catch (e: any) {
    if (path.startsWith('/api/admin')) throw e;
    return handleCloudFallback('POST', path, body);
  }
}

export async function apiPatch<T = any>(path: string, body?: any): Promise<T> {
  const base = getConfiguredBackendUrl();
  const res = await fetch(`${base}${path}`, {
    method: 'PATCH',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function apiDelete<T = any>(path: string): Promise<T> {
  const base = getConfiguredBackendUrl();
  if (isGithubPages && !base) return handleCloudFallback('DELETE', path);
  try {
    const res = await fetch(`${base}${path}`, { method: 'DELETE', headers: buildAuthHeaders() });
    if (res.status === 401 || res.status === 403) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new Error(err.detail || `HTTP ${res.status}`);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  } catch (e: any) {
    if (path.startsWith('/api/admin')) throw e;
    return handleCloudFallback('DELETE', path);
  }
}

export async function apiUploadFile<T = any>(path: string, file: File): Promise<T> {
  const base = getConfiguredBackendUrl();
  if (isGithubPages && !base) {
    const text = await file.text();
    return parseMt5FileBrowser(text) as T;
  }
  try {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${base}${path}`, { method: 'POST', headers: buildAuthHeaders(), body: form });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  } catch {
    const text = await file.text();
    return parseMt5FileBrowser(text) as T;
  }
}

export function connectLiveQuotes(onQuotes: (quotes: Record<string, any>) => void): () => void {
  const base = getConfiguredBackendUrl();

  if (isGithubPages && !base) {
    let closed = false;
    let ws: WebSocket | null = null;
    let lastPaxgMid = 0;
    let spotAnchorPrice = 0;
    const latest: Record<string, any> = {};

    const syncSpotAnchor = async () => {
      if (closed) return;
      const [spot, jpyRes] = await Promise.all([
        fetchRealSpotXauDetailed(1000),
        fetch('https://api.kraken.com/0/public/Ticker?pair=USDJPY').then((r) => r.json()).catch(() => null),
      ]);
      if (jpyRes?.result && !closed) {
        const k = Object.keys(jpyRes.result)[0];
        const px = k ? Number(jpyRes.result[k]?.c?.[0]) : 0;
        if (px > 50) {
          latest.USDJPY = { price: +px.toFixed(3), ts: Date.now() };
        }
      }
      if (spot && !closed) {
        spotAnchorPrice = spot.price;
        if (lastPaxgMid > 500) {
          setCachedXauBasis(spotAnchorPrice - lastPaxgMid);
        }
        const prevPx = latest.XAUUSD?.price ?? spot.price;
        latest.XAUUSD = {
          price: spot.price,
          bid: spot.bid,
          ask: spot.ask,
          change_24h_pct: spot.change,
          futures_gc: spot.futures_gc,
          real_basis: spot.real_basis,
          usdthb: spot.usdthb == null ? spot.usdthb : Math.round(Number(spot.usdthb) * 100) / 100,
          thai_gold: spot.thai_gold,
          spot_atr_h1: spot.spot_atr_h1,
          spot_adx_h1: spot.spot_adx_h1,
          dxy: spot.dxy,
          us10y: spot.us10y,
          real_yield_10y: spot.real_yield_10y,
          real_yield_source: (spot as any).real_yield_source,
          real_yield_is_live: (spot as any).real_yield_is_live,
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
          dir: spot.price > prevPx ? 'up' : spot.price < prevPx ? 'down' : latest.XAUUSD?.dir || 'flat',
          source: spot.source,
          ts: Date.now(),
        };
        onQuotes({ ...latest });
      }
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

              if (spotAnchorPrice <= 500) return;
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
              const prevPx = latest.XAUUSD?.price ?? spotMid;
              const nextBasis = latest.XAUUSD?.futures_gc ? +(latest.XAUUSD.futures_gc - spotMid).toFixed(2) : latest.XAUUSD?.real_basis;
              latest.XAUUSD = {
                ...(latest.XAUUSD || {}),
                price: spotMid,
                bid: +(spotMid - 0.12).toFixed(2),
                ask: +(spotMid + 0.12).toFixed(2),
                real_basis: nextBasis,
                dir: spotMid > prevPx ? 'up' : spotMid < prevPx ? 'down' : latest.XAUUSD?.dir || 'flat',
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
            // ignore
          }
        };
        ws.onclose = () => {
          if (!closed) setTimeout(openSubSecondWs, 2000);
        };
      } catch {
        // ignore
      }
    };

    syncSpotAnchor().then(() => {
      if (!closed) openSubSecondWs();
    });
    const spotTimer = setInterval(syncSpotAnchor, 1500);

    return () => {
      closed = true;
      clearInterval(spotTimer);
      ws?.close();
    };
  }

  const targetHost = base ? base.replace(/^https?:\/\//, '') : window.location.host;
  const proto = (base ? base.startsWith('https') : window.location.protocol === 'https:') ? 'wss:' : 'ws:';
  const wsUrl = `${proto}//${targetHost}/ws/live`;
  let ws: WebSocket | null = null;
  let closed = false;
  let prevXauPx = 0;
  let wsActive = false;

  // Instant Edge quote bootstrap so price ticks within <1s even while Render wakes up!
  const pullEdgeTick = async () => {
    if (closed || wsActive) return;
    try {
      const spot = await fetchRealSpotXauDetailed(1500);
      if (spot && !closed && !wsActive) {
        const px = +(Number(spot.price) + getBrokerOffset()).toFixed(2);
        const dir = prevXauPx ? (px > prevXauPx ? 'up' : px < prevXauPx ? 'down' : 'flat') : 'flat';
        prevXauPx = px;
        onQuotes({
          XAUUSD: {
            price: px,
            bid: +(px - 0.12).toFixed(2),
            ask: +(px + 0.12).toFixed(2),
            change_24h_pct: spot.change,
            futures_gc: spot.futures_gc,
            real_basis: spot.real_basis,
            usdthb: spot.usdthb == null ? spot.usdthb : Math.round(Number(spot.usdthb) * 100) / 100,
            thai_gold: spot.thai_gold,
            dxy: spot.dxy,
            us10y: spot.us10y,
            vix: spot.vix,
            silver: spot.silver,
            macro_bias: spot.macro_bias,
            dir,
            source: spot.source,
            ts: Date.now(),
          },
        });
      }
    } catch {
      // ignore
    }
  };
  pullEdgeTick();
  const edgePoll = setInterval(pullEdgeTick, 4000);

  const open = () => {
    if (closed) return;
    try {
      ws = new WebSocket(wsUrl);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'quotes' && msg.data) {
            wsActive = true;
            setConnMode('live');
            const d = { ...msg.data };
            if (d.XAUUSD?.price) {
              const adj = getBrokerOffset();
              const px = +(Number(d.XAUUSD.price) + adj).toFixed(2);
              const dir = prevXauPx ? (px > prevXauPx ? 'up' : px < prevXauPx ? 'down' : 'flat') : 'flat';
              prevXauPx = px;
              const futGc = d.XAUUSD.futures_gc;
              d.XAUUSD = {
                ...d.XAUUSD,
                price: px,
                bid: +(px - 0.12).toFixed(2),
                ask: +(px + 0.12).toFixed(2),
                real_basis: futGc ? +(futGc - px).toFixed(2) : d.XAUUSD.real_basis,
                dir,
                ts: Date.now(),
              };
            }
            onQuotes(d);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        wsActive = false;
        if (!closed) setTimeout(open, 4000);
      };
    } catch {
      // ignore
    }
  };
  open();
  return () => {
    closed = true;
    clearInterval(edgePoll);
    ws?.close();
  };
}
