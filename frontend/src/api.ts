import { fetchRealSpotXau, getCachedXauBasis, handleCloudFallback } from './cloudFallback';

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
  if (isGithubPages && !base) {
    return handleCloudFallback('GET', path);
  }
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
  if (isGithubPages && !base) {
    return handleCloudFallback('POST', path, body);
  }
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

export async function apiUploadFile<T = any>(path: string, file: File): Promise<T> {
  const base = getApiBase();
  if (isGithubPages && !base) {
    return { imported: 0, message: 'โหมด GitHub Pages: กรุณาเชื่อม Backend URL (Render/Railway) เพื่ออัปโหลดไฟล์ MT5 เข้าระบบ SQLite' } as T;
  }
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${base}${path}`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

export function connectLiveQuotes(onQuotes: (quotes: Record<string, any>) => void): () => void {
  const base = getApiBase();

  // On GitHub Pages without a custom backend: connect DIRECTLY to Binance Vision Real-Time WebSocket + gold-api.com XAU Spot calibration!
  if (isGithubPages && !base) {
    let closed = false;
    let ws: WebSocket | null = null;
    const latest: Record<string, any> = {};

    const openBinanceWs = () => {
      if (closed) return;
      try {
        ws = new WebSocket('wss://data-stream.binance.vision/stream?streams=paxgusdt@miniTicker/btcusdt@miniTicker/eurusdt@miniTicker');
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            const d = msg?.data;
            if (!d?.s || !d?.c) return;
            const px = Number(d.c);
            const open24 = Number(d.o || px);
            const chg = +(((px - open24) / Math.max(1e-6, open24)) * 100).toFixed(2);
            if (d.s === 'PAXGUSDT') {
              const spotPrice = +(px + getCachedXauBasis()).toFixed(2);
              latest.XAUUSD = { price: spotPrice, change_24h_pct: chg, spread_points: 18, source: 'Real-Time XAU/USD Stream' };
            } else if (d.s === 'BTCUSDT') {
              latest.BTCUSD = { price: +px.toFixed(2), change_24h_pct: chg, spread_points: 10 };
            } else if (d.s === 'EURUSDT') {
              latest.EURUSD = { price: +px.toFixed(5), change_24h_pct: chg, spread_points: 10 };
            }
            onQuotes({ ...latest });
          } catch {
            // ignore
          }
        };
        ws.onclose = () => {
          if (!closed) setTimeout(openBinanceWs, 3500);
        };
      } catch {
        // ignore
      }
    };

    // Refresh true XAU/USD spot calibration every 15s
    const spotTimer = setInterval(() => {
      fetchRealSpotXau().then((spot) => {
        if (spot) {
          latest.XAUUSD = { ...(latest.XAUUSD || {}), price: +spot.toFixed(2), source: 'Real-Time XAU/USD Spot' };
          onQuotes({ ...latest });
        }
      });
    }, 15000);

    openBinanceWs();
    return () => {
      closed = true;
      clearInterval(spotTimer);
      ws?.close();
    };
  }

  // Full-Stack Backend WebSocket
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
        if (!closed) setTimeout(open, 4000);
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
