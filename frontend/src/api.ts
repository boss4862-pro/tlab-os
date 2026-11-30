import { handleCloudFallback } from './cloudFallback';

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
    return { imported: 0, message: 'โหมด GitHub Pages: กรุณา Deploy Backend ขึ้น Render/Railway เพื่ออัปโหลดไฟล์ MT5 เข้าระบบ SQLite' } as T;
  }
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${base}${path}`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

export function connectLiveQuotes(onQuotes: (quotes: Record<string, any>) => void): () => void {
  const base = getApiBase();
  if (isGithubPages && !base) {
    const timer = setInterval(() => {
      handleCloudFallback('GET', '/api/quotes').then(onQuotes).catch(() => {});
    }, 10000);
    return () => clearInterval(timer);
  }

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
        if (!closed) setTimeout(open, 5000);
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
