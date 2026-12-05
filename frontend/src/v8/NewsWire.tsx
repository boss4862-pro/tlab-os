import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { sanitizeForMembers } from '../memberSafe';
import { ictClock, useNow } from './lib/market';

// Headlines straight from public feeds that allow browser access (no server needed):
// MarketWatch (Dow Jones) RSS sends CORS headers; FXStreet is read through the rss2json service.
const DIRECT_RSS = [
  { url: 'https://feeds.content.dowjones.io/public/rss/mw_bulletins', source: 'MarketWatch' },
  { url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories', source: 'MarketWatch' },
];
const VIA_JSON = [{ url: 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent('https://www.fxstreet.com/rss/news'), source: 'FXStreet' }];
const GOLD_RE = /gold|xau|bullion|precious|fed\b|fomc|powell|warsh|treasur|yield|dollar|\busd\b|dxy|inflation|\bcpi\b|\bpce\b|payroll|jobs|rate cut|rate hike|interest rate|geopolit|tariff|safe[-\s]haven/i;

export interface Headline {
  id: string;
  title: string;
  link: string;
  source: string;
  ts: number;
  gold: boolean;
}

async function fromRss(url: string, source: string): Promise<Headline[]> {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(9000) });
  if (!res.ok) return [];
  const xml = new DOMParser().parseFromString(await res.text(), 'text/xml');
  return [...xml.querySelectorAll('item')].map((it) => {
    const title = (it.querySelector('title')?.textContent || '').trim();
    const link = (it.querySelector('link')?.textContent || '').trim();
    const ts = Date.parse(it.querySelector('pubDate')?.textContent || '');
    return { id: link || title, title, link, source, ts, gold: GOLD_RE.test(title) };
  });
}

async function fromJson(url: string, source: string): Promise<Headline[]> {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(9000) });
  if (!res.ok) return [];
  const d = await res.json();
  if (d?.status !== 'ok' || !Array.isArray(d.items)) return [];
  return d.items.map((it: any) => {
    const title = String(it.title || '').trim();
    // rss2json returns "YYYY-MM-DD HH:MM:SS" in UTC
    const ts = Date.parse(String(it.pubDate || '').replace(' ', 'T') + 'Z');
    return { id: String(it.link || title), title, link: String(it.link || ''), source, ts, gold: GOLD_RE.test(title) };
  });
}

function ago(ts: number, now: number) {
  const m = Math.max(0, Math.round((now - ts) / 60000));
  if (m < 1) return 'เมื่อสักครู่';
  if (m < 60) return `${m} นาทีที่แล้ว`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ชม.ที่แล้ว`;
  return `${Math.floor(h / 24)} วันที่แล้ว`;
}

export const NewsWire: React.FC<{ isAdmin?: boolean }> = ({ isAdmin = false }) => {
  const now = useNow(30_000);
  const [items, setItems] = useState<Headline[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [goldOnly, setGoldOnly] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const results = await Promise.allSettled([
      ...DIRECT_RSS.map((s) => fromRss(s.url, s.source)),
      ...VIA_JSON.map((s) => fromJson(s.url, s.source)),
    ]);
    const all = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    const seen = new Set<string>();
    const merged = all
      .filter((h) => h.title && h.link.startsWith('https://') && Number.isFinite(h.ts))
      .filter((h) => (seen.has(h.title) ? false : (seen.add(h.title), true)))
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 40);
    if (merged.length) {
      setItems(merged);
      setUpdatedAt(Date.now());
      setFailed(false);
    } else {
      setFailed(true);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const t = window.setInterval(load, 60_000);
    return () => window.clearInterval(t);
  }, [load]);

  const shown = useMemo(() => {
    const list = goldOnly ? items.filter((h) => h.gold) : items;
    return (list.length ? list : items).slice(0, 14);
  }, [items, goldOnly]);
  const clean = (s: string) => (isAdmin ? s : sanitizeForMembers(s));

  return (
    <section className="v8-card nw">
      <div className="v8-card-head">
        <div>
          <h3>ข่าวด่วนตลาดโลก</h3>
          <p>{updatedAt ? `อัปเดต ${ictClock(updatedAt)} · รีเฟรชอัตโนมัติทุก 60 วินาที` : 'กำลังโหลดข่าวล่าสุด'} · พาดหัวต้นฉบับภาษาอังกฤษ</p>
        </div>
        <div className="v8-row">
          <div className="v8-seg">
            <button className={goldOnly ? 'on' : ''} onClick={() => setGoldOnly(true)}>กระทบทอง</button>
            <button className={!goldOnly ? 'on' : ''} onClick={() => setGoldOnly(false)}>ทั้งหมด</button>
          </div>
          <button className="v8-btn sm ghost" onClick={load} aria-label="รีเฟรชข่าว" disabled={loading}>
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>
      {loading && !items.length && [0, 1, 2, 3, 4].map((i) => <div key={i} className="v8-skeleton" style={{ height: 18, margin: '12px 0' }} />)}
      {!loading && !items.length && <div className="v8-empty">{failed ? 'โหลดข่าวไม่สำเร็จ ระบบจะลองใหม่อัตโนมัติใน 60 วินาที' : 'ยังไม่มีข่าว'}</div>}
      <ul className="nw-list">
        {shown.map((h) => (
          <li key={h.id}>
            <span className="nw-time v8-num" title={new Date(h.ts).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}>{ago(h.ts, now)}</span>
            <a href={h.link} target="_blank" rel="noreferrer noopener">
              {clean(h.title)}
              <ExternalLink size={11} />
            </a>
            <span className="nw-src">{h.source}</span>
          </li>
        ))}
      </ul>
    </section>
  );
};
