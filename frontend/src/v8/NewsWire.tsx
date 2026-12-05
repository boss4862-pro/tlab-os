import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clock,
  ExternalLink,
  Globe,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { loadPublicFeed, subscribeFeedChanges } from '../lib/feeds';
import { sanitizeForMembers } from '../memberSafe';
import type { Persona } from '../v7/prefs';
import { ictClock, useNow } from './lib/market';
import { annotateThaiText, type ThaiGoldCtx } from './lib/thaiGold';

export interface WireItem {
  id: string;
  title_th: string;
  title_en?: string;
  summary_th?: string;
  key_points_th?: string[];
  body_th?: string[];
  gold_takeaway_th?: string;
  read_minutes?: number;
  summary_version?: number;
  category: string;
  kind: 'news' | 'insight' | string;
  gold_impact: 'bullish' | 'bearish' | 'watch' | string;
  source: string;
  url: string;
  published_at: string;
  ts: number;
}

const CATEGORIES = ['ทั้งหมด', 'ทองคำ', 'เศรษฐกิจ', 'สกุลเงิน', 'สินค้าโภคภัณฑ์', 'เจาะลึก'] as const;

const IMPACT_BADGE: Record<string, { label: string; fullLabel: string; cls: string }> = {
  bullish: { label: 'หนุนทอง', fullLabel: 'หนุนทองคำ', cls: 'green' },
  bearish: { label: 'กดดันทอง', fullLabel: 'กดดันทองคำ', cls: 'red' },
  watch: { label: 'จับตา', fullLabel: 'จับตา', cls: '' },
};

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
            const kp = Array.isArray(it.key_points_th)
              ? it.key_points_th.map((x: any) => String(x || '').trim()).filter(Boolean)
              : [];
            const bd = Array.isArray(it.body_th)
              ? it.body_th.map((x: any) => String(x || '').trim()).filter(Boolean)
              : [];
            const rm = Number(it.read_minutes);
            return {
              id: String(it.id || it.url || it.title_th),
              title_th: String(it.title_th || it.title_en || '').trim(),
              title_en: String(it.title_en || '').trim(),
              summary_th: String(it.summary_th || '').trim(),
              key_points_th: kp,
              body_th: bd,
              gold_takeaway_th: String(it.gold_takeaway_th || '').trim(),
              read_minutes: Number.isFinite(rm) && rm >= 1 ? Math.round(rm) : 1,
              summary_version: Number(it.summary_version) || 1,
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

function fmtThaiDateTime(ts: number): string {
  const d = new Date(ts + 7 * 3600 * 1000);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${dd}/${mm} · ${hh}:${mi} น.`;
}

export const NewsReaderModal: React.FC<{
  items: WireItem[];
  index: number;
  onSelectIndex: (idx: number) => void;
  onClose: () => void;
  isAdmin?: boolean;
  persona?: Persona;
  thaiGoldCtx?: ThaiGoldCtx;
}> = ({ items, index, onSelectIndex, onClose, isAdmin = false, persona = 'thai', thaiGoldCtx }) => {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const item = items[index] || null;
  const hasPrev = index > 0;
  const hasNext = index < items.length - 1;

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && hasPrev) {
        e.preventDefault();
        onSelectIndex(index - 1);
      } else if (e.key === 'ArrowRight' && hasNext) {
        e.preventDefault();
        onSelectIndex(index + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, hasPrev, hasNext, onClose, onSelectIndex]);

  if (!item) return null;

  const fmt = (s: string) => {
    const safe = isAdmin ? s : sanitizeForMembers(s);
    return annotateThaiText(safe, persona, thaiGoldCtx);
  };

  const imp = IMPACT_BADGE[item.gold_impact] || IMPACT_BADGE.watch;
  const keyPoints = item.key_points_th?.length
    ? item.key_points_th
    : item.summary_th
      ? [item.summary_th]
      : [];
  const paragraphs = item.body_th?.length
    ? item.body_th
    : item.summary_th
      ? [item.summary_th]
      : [];
  const takeaway =
    item.gold_takeaway_th ||
    'ติดตามปฏิกิริยาของดอลลาร์ (DXY) และบอนด์ยีลด์สหรัฐฯ ควบคู่ราคาทองคำ XAU/USD และค่าเงินบาทก่อนวางแผนเข้าเทรด';

  const modalNode = (
    <div
      className="nr-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nr-modal-title"
      onClick={onClose}
    >
      <div className="nr-sheet" onClick={(e) => e.stopPropagation()}>
        {/* Sticky Header */}
        <header className="nr-head">
          <div className="nr-head-meta">
            <span className="v8-badge gold">{item.category}</span>
            <span className={`v8-badge ${imp.cls}`}>{imp.fullLabel}</span>
            <span className="nr-meta-txt">{item.source}</span>
            <span className="nr-meta-sep" aria-hidden="true">·</span>
            <span className="nr-meta-txt v8-num">{fmtThaiDateTime(item.ts)}</span>
            <span className="nr-read-pill v8-num">
              <Clock size={11} /> อ่าน ~{item.read_minutes || 1} นาที
            </span>
          </div>
          <button
            type="button"
            className="v8-btn sm ghost nr-close"
            onClick={onClose}
            aria-label="ปิดหน้าต่างอ่านข่าว"
          >
            <X size={15} /> ปิด
          </button>
        </header>

        {/* Scrollable Editorial Body */}
        <div className="nr-body" ref={bodyRef}>
          <div className="nr-title-block">
            <h2 id="nr-modal-title">{fmt(item.title_th)}</h2>
            {item.title_en && (
              <p className="nr-title-en">{isAdmin ? item.title_en : sanitizeForMembers(item.title_en)}</p>
            )}
          </div>

          {keyPoints.length > 0 && (
            <section className="nr-keypoints" aria-label="สรุปประเด็นสำคัญ">
              <div className="nr-sec-label">
                <BookOpen size={13} /> สรุปประเด็นสำคัญ
              </div>
              <ul>
                {keyPoints.map((kp, i) => (
                  <li key={i}>{fmt(kp)}</li>
                ))}
              </ul>
            </section>
          )}

          {paragraphs.length > 0 && (
            <section className="nr-prose" aria-label="เนื้อหาสรุปภาษาไทย">
              <div className="nr-sec-label">เนื้อหาสรุปภาษาไทย</div>
              {paragraphs.map((p, i) => (
                <p key={i}>{fmt(p)}</p>
              ))}
            </section>
          )}

          <section className="nr-takeaway" aria-label="มุมมองต่อทองคำและสิ่งที่ควรจับตา">
            <div className="nr-sec-label">
              <Sparkles size={13} /> มุมมองต่อทองคำ &amp; สิ่งที่ควรจับตา
            </div>
            <p>{fmt(takeaway)}</p>
          </section>

          <div className="nr-attribution">
            <div className="nr-attr-row">
              <span>
                สรุปและเรียบเรียงเป็นภาษาไทยเพื่อติดตามตลาด · แหล่งข่าวอ้างอิง: <b>{item.source}</b>
              </span>
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer noopener"
                className="nr-orig-link"
              >
                เปิดต้นฉบับ <ExternalLink size={12} />
              </a>
            </div>
            <p className="nr-disclaimer">
              บทสรุปนี้จัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน
            </p>
          </div>
        </div>

        {/* Sticky Footer Navigation */}
        <footer className="nr-foot">
          <button
            type="button"
            className="v8-btn sm ghost"
            disabled={!hasPrev}
            onClick={() => hasPrev && onSelectIndex(index - 1)}
          >
            <ArrowLeft size={13} /> ข่าวก่อนหน้า
          </button>
          <span className="nr-counter v8-num">
            {index + 1} / {items.length}
          </span>
          <button
            type="button"
            className="v8-btn sm ghost"
            disabled={!hasNext}
            onClick={() => hasNext && onSelectIndex(index + 1)}
          >
            ข่าวถัดไป <ArrowRight size={13} />
          </button>
        </footer>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};

export const NewsWire: React.FC<{
  isAdmin?: boolean;
  mode?: 'compact' | 'full' | 'insights';
  limit?: number;
  persona?: Persona;
  thaiGoldCtx?: ThaiGoldCtx;
}> = ({ isAdmin = false, mode = 'compact', limit, persona = 'thai', thaiGoldCtx }) => {
  const now = useNow(30_000);
  const { items, loading, updatedAt, reload } = useNewsWire();
  const [cat, setCat] = useState<string>('ทั้งหมด');
  const [q, setQ] = useState('');
  const [showEn, setShowEn] = useState(false);
  const [readerIdx, setReaderIdx] = useState<number | null>(null);

  const clean = (s: string) => {
    const safe = isAdmin ? s : sanitizeForMembers(s);
    return annotateThaiText(safe, persona, thaiGoldCtx);
  };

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
      list = list.filter((it) =>
        `${it.title_th} ${it.title_en || ''} ${it.summary_th || ''} ${it.source}`.toLowerCase().includes(needle)
      );
    }
    const cap = limit ?? (mode === 'compact' ? 8 : 40);
    return list.slice(0, cap);
  }, [items, mode, cat, q, limit]);

  return (
    <section className="v8-card nw">
      <div className="v8-card-head">
        <div>
          <h3>
            {mode === 'insights'
              ? 'บทวิเคราะห์มหภาค & ตลาดโลก (สรุปภาษาไทยในเว็บ)'
              : 'ข่าวตลาดโลก & ทองไทยสรุปภาษาไทย (FXStreet · ForexLive · CNBC · ประชาชาติฯ · InfoQuest)'}
          </h3>
          <p>
            {updatedAt
              ? `อัปเดต ${ictClock(updatedAt)} · กดที่ข่าวเพื่ออ่านสรุปภาษาไทยในเว็บทันที`
              : 'กำลังโหลดข่าวตลาดล่าสุด'}
          </p>
        </div>
        <div className="v8-row">
          {mode !== 'compact' && (
            <button
              type="button"
              className={`v8-btn sm ${showEn ? 'primary' : 'ghost'}`}
              onClick={() => setShowEn((v) => !v)}
            >
              <Globe size={13} /> {showEn ? 'ซ่อนหัวข้อ EN' : 'ดูหัวข้อต้นฉบับ EN'}
            </button>
          )}
          <button
            type="button"
            className="v8-btn sm ghost"
            onClick={reload}
            aria-label="รีเฟรชข่าว"
            disabled={loading}
          >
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
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ค้นหาข่าว เช่น ทองคำ, เฟด, ดอลลาร์"
              aria-label="ค้นหาข่าวตลาด"
            />
          </label>
        </div>
      )}

      {loading && !items.length &&
        [0, 1, 2, 3, 4].map((i) => <div key={i} className="v8-skeleton" style={{ height: 20, margin: '12px 0' }} />)}
      {!loading && !shown.length && <div className="v8-empty">ไม่พบข่าวตามเงื่อนไขที่เลือก</div>}

      {mode === 'compact' ? (
        <ul className="nw-list">
          {shown.map((h, idx) => {
            const imp = IMPACT_BADGE[h.gold_impact] || IMPACT_BADGE.watch;
            return (
              <li key={h.id}>
                <span className="nw-time v8-num">{agoTh(h.ts, now)}</span>
                <button
                  type="button"
                  className="nw-link-btn"
                  onClick={() => setReaderIdx(idx)}
                >
                  <span>{clean(h.title_th)}</span>
                  <BookOpen size={12} className="nw-link-ic" />
                </button>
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
          {shown.map((h, idx) => {
            const imp = IMPACT_BADGE[h.gold_impact] || IMPACT_BADGE.watch;
            return (
              <article
                key={h.id}
                className="nw-card nw-card--interactive"
                role="button"
                tabIndex={0}
                onClick={() => setReaderIdx(idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setReaderIdx(idx);
                  }
                }}
              >
                <div className="nw-card-meta">
                  <span className="v8-badge gold">{h.category}</span>
                  <span className={`v8-badge ${imp.cls}`}>{imp.label}</span>
                  <span className="nw-src">{h.source}</span>
                  <span className="nw-read-time v8-num">
                    <Clock size={11} /> ~{h.read_minutes || 1} น.
                  </span>
                  <span className="nw-time v8-num">{agoTh(h.ts, now)}</span>
                </div>
                <h4 className="nw-card-title">{clean(h.title_th)}</h4>
                {showEn && h.title_en && (
                  <p className="nw-card-en">{isAdmin ? h.title_en : sanitizeForMembers(h.title_en)}</p>
                )}
                {h.summary_th && <p className="nw-card-sum">{clean(h.summary_th)}</p>}
                <div className="nw-card-foot">
                  <span className="nw-card-cta">
                    อ่านสรุปภาษาไทย <ArrowRight size={13} />
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {readerIdx !== null && shown[readerIdx] && (
        <NewsReaderModal
          items={shown}
          index={readerIdx}
          onSelectIndex={setReaderIdx}
          onClose={() => setReaderIdx(null)}
          isAdmin={isAdmin}
          persona={persona}
          thaiGoldCtx={thaiGoldCtx}
        />
      )}
    </section>
  );
};
