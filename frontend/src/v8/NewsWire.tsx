import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Globe, RefreshCw, Search } from 'lucide-react';
import { loadPublicFeed, subscribeFeedChanges } from '../lib/feeds';
import { sanitizeForMembers } from '../memberSafe';
import { ictClock, useNow } from './lib/market';

export interface WireItem {
  id: string;
  title_th: string;
  title_en?: string;
  summary_th?: string;
  category: string;
  kind: 'news' | 'insight' | string;
  gold_impact: 'bullish' | 'bearish' | 'watch' | string;
  source: string;
  url: string;
  published_at: string;
  ts: number;
}

const CATEGORIES = ['ทั้งหมด', 'ทองคำ', 'เศรษฐกิจ', 'สกุลเงิน', 'สินค้าโภคภัณฑ์', 'เจาะลึก'] as const;

export function useNewsWire() {
  const [items, setItems] = useState<WireItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [wire, macro] = await Promise.all([
        loadPublicFeed<any>('news_wire.json', (d) => Array.isArray(d?.items) && d.items.length > 0),
        loadPublicFeed<any>('macro_snapshot.json'),
      ]);
      const rawItems = wire?.items?.length ? wire.items : macro?.news_wire?.items || [];
      if (rawItems.length) {
        const parsed: WireItem[] = rawItems
          .map((it: any) => {
            const ts = Date.parse(String(it.published_at || ''));
            return {
              id: String(it.id || it.url || it.title_th),
              title_th: String(it.title_th || it.title_en || '').trim(),
              title_en: String(it.title_en || '').trim(),
              summary_th: String(it.summary_th || '').trim(),
              category: String(it.category || 'เศรษฐกิจ'),
              kind: String(it.kind || 'news'),
              gold_impact: String(it.gold_impact || 'watch'),
              source: String(it.source || 'Market News'),
              url: String(it.url || ''),
              published_at: String(it.published_at || ''),
              ts: Number.isFinite(ts) ? ts : Date.now(),
            };
          })
          .filter((x: WireItem) => x.title_th && x.url.startsWith('http'))
          .sort((a: WireItem, b: WireItem) => b.ts - a.ts);
        setItems(parsed);
        setUpdatedAt(Date.now());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = window.setInterval(load, 60_000);
    const off = subscribeFeedChanges((c) => {
      if (c.table === 'market_feeds' && (c.key === 'news_wire' || c.key === 'macro_snapshot')) load();
    });
    return () => {
      window.clearInterval(t);
      off();
    };
  }, [load]);

  return { items, loading, updatedAt, reload: load };
}

export function agoTh(ts: number, now: number) {
  const m = Math.max(0, Math.round((now - ts) / 60000));
  if (m < 1) return 'เมื่อสักครู่';
  if (m < 60) return `${m} นาทีที่แล้ว`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ชม.ที่แล้ว`;
  return `${Math.floor(h / 24)} วันที่แล้ว`;
}

const IMPACT_BADGE: Record<string, { label: string; cls: string }> = {
  bullish: { label: 'หนุนทอง', cls: 'green' },
  bearish: { label: 'กดดันทอง', cls: 'red' },
  watch: { label: 'จับตา', cls: '' },
};

export const NewsWire: React.FC<{
  isAdmin?: boolean;
  mode?: 'compact' | 'full' | 'insights';
  limit?: number;
}> = ({ isAdmin = false, mode = 'compact', limit }) => {
  const now = useNow(30_000);
  const { items, loading, updatedAt, reload } = useNewsWire();
  const [cat, setCat] = useState<string>('ทั้งหมด');
  const [q, setQ] = useState('');
  const [showEn, setShowEn] = useState(false);

  const clean = (s: string) => (isAdmin ? s : sanitizeForMembers(s));

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = items;
    if (mode === 'insights') {
      list = list.filter((it) => it.kind === 'insight' || it.category === 'เจาะลึก');
    } else if (mode === 'full' && cat !== 'ทั้งหมด') {
      list = list.filter((it) => it.category === cat);
    } else if (mode === 'compact') {
      const goldFirst = list.filter((it) => it.category === 'ทองคำ' || it.category === 'เศรษฐกิจ');
      list = goldFirst.length ? goldFirst : list;
    }
    if (needle) {
      list = list.filter((it) => `${it.title_th} ${it.title_en || ''} ${it.summary_th || ''} ${it.source}`.toLowerCase().includes(needle));
    }
    const cap = limit ?? (mode === 'compact' ? 8 : 40);
    return list.slice(0, cap);
  }, [items, mode, cat, q, limit]);

  return (
    <section className="v8-card nw">
      <div className="v8-card-head">
        <div>
          <h3>{mode === 'insights' ? 'บทวิเคราะห์มหภาค & ตลาดโลกรายสัปดาห์ (แปลไทย)' : 'ข่าวตลาดโลกแปลไทย (FXStreet · Investing · ข่าวทองไทย)'}</h3>
          <p>{updatedAt ? `อัปเดต ${ictClock(updatedAt)} · รีเฟรชอัตโนมัติทุก 60 วินาที` : 'กำลังโหลดข่าวตลาดล่าสุด'}</p>
        </div>
        <div className="v8-row">
          {mode !== 'compact' && (
            <button type="button" className={`v8-btn sm ${showEn ? 'primary' : 'ghost'}`} onClick={() => setShowEn((v) => !v)}>
              <Globe size={13} /> {showEn ? 'ซ่อนต้นฉบับ EN' : 'ดูหัวข้อต้นฉบับ EN'}
            </button>
          )}
          <button type="button" className="v8-btn sm ghost" onClick={reload} aria-label="รีเฟรชข่าว" disabled={loading}>
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {mode === 'full' && (
        <div className="nw-filters v8-row between">
          <div className="v8-seg" role="tablist" aria-label="หมวดข่าว">
            {CATEGORIES.map((c) => (
              <button key={c} type="button" className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>
                {c}
              </button>
            ))}
          </div>
          <label className="ec-search">
            <Search size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาข่าว เช่น ทองคำ, เฟด, ดอลลาร์" aria-label="ค้นหาข่าวตลาด" />
          </label>
        </div>
      )}

      {loading && !items.length && [0, 1, 2, 3, 4].map((i) => <div key={i} className="v8-skeleton" style={{ height: 20, margin: '12px 0' }} />)}
      {!loading && !shown.length && <div className="v8-empty">ไม่พบข่าวตามเงื่อนไขที่เลือก</div>}

      {mode === 'compact' ? (
        <ul className="nw-list">
          {shown.map((h) => {
            const imp = IMPACT_BADGE[h.gold_impact] || IMPACT_BADGE.watch;
            return (
              <li key={h.id}>
                <span className="nw-time v8-num">{agoTh(h.ts, now)}</span>
                <a href={h.url} target="_blank" rel="noreferrer noopener">
                  {clean(h.title_th)}
                  <ExternalLink size={11} />
                </a>
                <span className="nw-tags">
                  {h.gold_impact !== 'watch' && <span className={`v8-badge ${imp.cls}`}>{imp.label}</span>}
                  <span className="nw-src">{h.source}</span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="nw-cards">
          {shown.map((h) => {
            const imp = IMPACT_BADGE[h.gold_impact] || IMPACT_BADGE.watch;
            return (
              <article key={h.id} className="nw-card">
                <div className="nw-card-meta">
                  <span className="v8-badge gold">{h.category}</span>
                  <span className={`v8-badge ${imp.cls}`}>{imp.label}</span>
                  <span className="nw-src">{h.source}</span>
                  <span className="nw-time v8-num">{agoTh(h.ts, now)}</span>
                </div>
                <a className="nw-card-title" href={h.url} target="_blank" rel="noreferrer noopener">
                  {clean(h.title_th)} <ExternalLink size={13} />
                </a>
                {showEn && h.title_en && <p className="nw-card-en">{clean(h.title_en)}</p>}
                {h.summary_th && <p className="nw-card-sum">{clean(h.summary_th)}</p>}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
