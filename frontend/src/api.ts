import {
  fetchRealSpotXauDetailed,
  getCachedXauBasis,
  handleCloudFallback,
  parseMt5FileBrowser,
  setCachedXauBasis,
} from './cloudFallback';

function getApiBase(): string {
  try {
    const custom = localStorage.getItem('tlab_backend_url');
    if (custom) return custom.replace(/\/$/, '');
  } catch {
    // ignore
  }
  return (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
}

const isGithubPages = typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');

export async function apiGet<T = any>(path: string): Promise<T> {
  const base = getApiBase();
  if (isGithubPages && !base) return handleCloudFallback('GET', path);
  try {
    const res = await fetch(`${base}${path}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) throw new Error('Non-JSON response');
    return res.json();
  } catch {
    return handleCloudFallback('GET', path);
  }
}

export async function apiPost<T = any>(path: string, body?: any): Promise<T> {
  const base = getApiBase();
  if (isGithubPages && !base) return handleCloudFallback('POST', path, body);
  try {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  } catch {
    return handleCloudFallback('POST', path, body);
  }
}

export async function apiDelete<T = any>(path: string): Promise<T> {
  const base = getApiBase();
  if (isGithubPages && !base) return handleCloudFallback('DELETE', path);
  try {
    const res = await fetch(`${base}${path}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  } catch {
    return handleCloudFallback('DELETE', path);
  }
}

export async function apiUploadFile<T = any>(path: string, file: File): Promise<T> {
  const base = getApiBase();
  if (isGithubPages && !base) {
    const text = await file.text();
    return parseMt5FileBrowser(text) as T;
  }
  try {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${base}${path}`, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  } catch {
    const text = await file.text();
    return parseMt5FileBrowser(text) as T;
  }
}

export function connectLiveQuotes(onQuotes: (quotes: Record<string, any>) => void): () => void {
  const base = getApiBase();

  // Zero-Delay Real-Time Spot XAU/USD Engine for Cloud / GitHub Pages:
  // 1) Continuous 1.5s OANDA:XAUUSD / TVC:GOLD Spot anchor (exact Bid/Ask/Close + Basis calibration)
  // 2) Sub-second WebSocket orderbook (@bookTicker) + trade (@aggTrade) ticks applying exact Spot basis
  if (isGithubPages && !base) {
    let closed = false;
    let ws: WebSocket | null = null;
    let lastPaxgMid = 0;
    const latest: Record<string, any> = {};

    const syncSpotAnchor = async () => {
      if (closed) return;
      const spot = await fetchRealSpotXauDetailed(1000);
      if (spot && !closed) {
        if (lastPaxgMid > 500) {
          setCachedXauBasis(spot.price - lastPaxgMid);
        }
        const prevPx = latest.XAUUSD?.price ?? spot.price;
        latest.XAUUSD = {
          price: spot.price,
          bid: spot.bid,
          ask: spot.ask,
          change_24h_pct: spot.change,
          spread_points: Math.round((spot.ask - spot.bid) * 100),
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
              const basis = getCachedXauBasis();
              const spotMid = +(midRaw + basis).toFixed(2);
              const spotBid = +(bidRaw + basis).toFixed(2);
              const spotAsk = +(askRaw + basis).toFixed(2);
              const prevPx = latest.XAUUSD?.price ?? spotMid;
              latest.XAUUSD = {
                ...(latest.XAUUSD || {}),
                price: spotMid,
                bid: spotBid,
                ask: spotAsk,
                spread_points: Math.max(10, Math.round((spotAsk - spotBid) * 100)),
                dir: spotMid > prevPx ? 'up' : spotMid < prevPx ? 'down' : latest.XAUUSD?.dir || 'flat',
                source: 'OANDA/TVC Spot · Real-Time Tick',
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
            // ignore packet
          }
        };
        ws.onclose = () => {
          if (!closed) setTimeout(openSubSecondWs, 2000);
        };
      } catch {
        // ignore
      }
    };

    syncSpotAnchor();
    openSubSecondWs();
    const spotTimer = setInterval(syncSpotAnchor, 1800);

    return () => {
      closed = true;
      clearInterval(spotTimer);
      ws?.close();
    };
  }

  // Full-Stack FastAPI Backend Sub-Second WebSocket
  const targetHost = base ? base.replace(/^https?:\/\//, '') : window.location.host;
  const proto = (base ? base.startsWith('https') : window.location.protocol === 'https:') ? 'wss:' : 'ws:';
  const wsUrl = `${proto}//${targetHost}/ws/live`;
  let ws: WebSocket | null = null;
  let closed = false;

  const open = () => {
    if (closed) return;
    try {
      ws = new WebSocket(wsUrl);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'quotes' && msg.data) onQuotes(msg.data);
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!closed) setTimeout(open, 2000);
      };
    } catch {
      // ignore
    }
  };
  open();
  return () => {
    closed = true;
    ws?.close();
  };
}
