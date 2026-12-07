import React, { useEffect, useState } from 'react';
import { Calendar, Clock, ExternalLink, Film, Lock, Play, ShieldCheck, TrendingDown, TrendingUp, Zap } from 'lucide-react';
import { loadPublicFeed, subscribeFeedChanges } from '../lib/feeds';
import { sanitizeForMembers } from '../memberSafe';

export interface VideoBriefItem {
  id: string;
  post_id: string;
  slug: string;
  date_ict: string;
  published_at: string;
  kind: 'morning_brief' | 'deep_dive' | 'weekly_radar' | string;
  kind_label_th: string;
  title: string;
  summary_th: string;
  duration_sec: number;
  direction: 'up' | 'down' | 'volatile' | string;
  tags: string[];
  fb_url: string;
  embed_url: string;
  view_only: boolean;
  allow_download: boolean;
}

const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

function fmtThaiDay(dateIct: string): string {
  const m = String(dateIct || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateIct;
  const d = Number(m[3]);
  const mo = THAI_MONTHS[Number(m[2]) - 1] || m[2];
  return `${d} ${mo}`;
}

function fmtDur(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  const mm = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export const DailyVideoBriefs: React.FC<{
  termData?: any;
  isAdmin?: boolean;
  compact?: boolean;
}> = ({ termData, isAdmin = false, compact = false }) => {
  const [items, setItems] = useState<VideoBriefItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [playingId, setPlayingId] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      setLoading(true);
      try {
        const feed = await loadPublicFeed<any>('video_briefs.json', (d) => Array.isArray(d?.items) && d.items.length > 0);
        const list: any[] = feed?.items?.length
          ? feed.items
          : termData?.video_briefs?.items || termData?.market_state?.video_briefs?.items || [];
        if (!stop && list.length) {
          setItems(list.slice(0, 7));
        }
      } finally {
        if (!stop) setLoading(false);
      }
    };
    load();
    const off = subscribeFeedChanges((c) => {
      if (c.table === 'market_feeds' && (c.key === 'video_briefs' || c.key === 'market_state')) load();
    });
    return () => {
      stop = true;
      off();
    };
  }, [termData?.video_briefs]);

  const clean = (s: string) => (isAdmin ? s : sanitizeForMembers(s));

  if (loading && !items.length) {
    return (
      <section className="v8-card vb-section">
        <div className="v8-skeleton" style={{ height: 210 }} />
      </section>
    );
  }
  if (!items.length) return null;

  const active = items[selectedIdx] || items[0];
  const isPlaying = playingId === active.id;
  const dirMeta =
    active.direction === 'up'
      ? { cls: 'up', label: 'ทองปรับขึ้น', icon: <TrendingUp size={13} /> }
      : active.direction === 'down'
        ? { cls: 'down', label: 'ทองปรับลง', icon: <TrendingDown size={13} /> }
        : { cls: 'vol', label: 'ผันผวนแรง', icon: <Zap size={13} /> };

  const selectVideo = (idx: number) => {
    setSelectedIdx(idx);
    setPlayingId(null);
  };

  return (
    <section
      className={`v8-card vb-section ${compact ? 'vb-compact' : ''}`}
      aria-label="คลิปเล่าข่าวทองคำประจำวัน ย้อนหลัง 7 วัน"
    >
      <div className="v8-card-head">
        <div>
          <div className="v8-row">
            <span className="v8-eyebrow">Daily Gold Video Briefing · 7-Day Archive</span>
            <span className="v8-badge gold"><Lock size={11} /> รับชมเท่านั้น</span>
          </div>
          <h3><Film size={15} className="v8-gold" style={{ verticalAlign: -2, marginRight: 6 }} />คลิปเล่าข่าวทองคำประจำวัน (ย้อนหลัง 7 วัน)</h3>
          <p>สรุปสถานการณ์ทองโลกและทองไทยโดยบอส Trade Like a Boss · กดดูในเว็บผ่าน Facebook Player หรือเปิดดูบนเพจได้ทันที</p>
        </div>
        <a
          href="https://www.facebook.com/1456371810882461"
          target="_blank"
          rel="noreferrer noopener"
          className="v8-btn sm ghost"
          style={{ textDecoration: 'none' }}
        >
          เพจ Facebook <ExternalLink size={12} />
        </a>
      </div>

      {/* Featured Active Video */}
      <div className="vb-featured">
        <div className={`vb-stage dir-${dirMeta.cls}`} onContextMenu={(e) => e.preventDefault()}>
          {isPlaying ? (
            <iframe
              key={active.id}
              src={active.embed_url}
              title={clean(active.title)}
              className="vb-iframe"
              scrolling="no"
              frameBorder="0"
              allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
              allowFullScreen
            />
          ) : (
            <button
              type="button"
              className="vb-poster"
              onClick={() => setPlayingId(active.id)}
              aria-label={`กดรับชมคลิป ${clean(active.title)}`}
            >
              <div className="vb-poster-top">
                <span className="vb-date-chip v8-num">
                  <Calendar size={11} /> {selectedIdx === 0 ? `ล่าสุด · ${fmtThaiDay(active.date_ict)}` : fmtThaiDay(active.date_ict)}
                </span>
                <span className="vb-dur-chip v8-num">
                  <Clock size={11} /> {fmtDur(active.duration_sec)}
                </span>
              </div>
              <div className="vb-poster-center">
                <span className="vb-play-circle" aria-hidden="true">
                  <Play size={22} fill="currentColor" />
                </span>
                <span className="vb-play-hint">กดรับชมคลิป (Facebook Player)</span>
              </div>
              <div className="vb-poster-foot">
                <span className="vb-kind-tag">{active.kind_label_th}</span>
                <strong className="vb-poster-title">{clean(active.title)}</strong>
              </div>
            </button>
          )}
        </div>

        <div className="vb-info">
          <div className="v8-row" style={{ flexWrap: 'wrap', gap: 6 }}>
            <span className="v8-badge gold">{selectedIdx === 0 ? 'คลิปประจำวันล่าสุด' : fmtThaiDay(active.date_ict)}</span>
            <span className="v8-badge">{active.kind_label_th}</span>
            <span className={`v8-badge ${active.direction === 'up' ? 'green' : active.direction === 'down' ? 'red' : ''}`}>
              {dirMeta.icon} {dirMeta.label}
            </span>
            <span className="v8-muted v8-small v8-num">ความยาว {fmtDur(active.duration_sec)}</span>
          </div>

          <h4 className="vb-title">{clean(active.title)}</h4>
          {active.summary_th && <p className="vb-summary">{clean(active.summary_th)}</p>}

          {active.tags?.length > 0 && (
            <div className="vb-tags">
              {active.tags.map((t) => (
                <span key={t} className="vb-tag">#{t}</span>
              ))}
            </div>
          )}

          <div className="vb-actions">
            {!isPlaying ? (
              <button type="button" className="v8-btn sm primary" onClick={() => setPlayingId(active.id)}>
                <Play size={13} fill="currentColor" /> กดรับชมคลิปในเว็บ
              </button>
            ) : (
              <button type="button" className="v8-btn sm" onClick={() => setPlayingId(null)}>
                ปิดตัวเล่นชั่วคราว
              </button>
            )}
            <a
              href={active.fb_url}
              target="_blank"
              rel="noreferrer noopener"
              className="v8-btn sm ghost"
              style={{ textDecoration: 'none' }}
            >
              เปิดดูบนเพจ Facebook <ExternalLink size={13} />
            </a>
          </div>

          <div className="vb-viewonly-note">
            <ShieldCheck size={13} className="v8-gold" />
            <span>โหมดรับชมอย่างเดียวผ่าน Facebook (View-Only · ไม่มีไฟล์ดาวน์โหลด) · เก็บย้อนหลัง 7 วันล่าสุด</span>
          </div>
        </div>
      </div>

      {/* 7-Day History Strip */}
      <div className="vb-strip-head">
        <span>คลังคลิปเล่าข่าวย้อนหลัง 7 วัน ({items.length} ตอน)</span>
        <small className="v8-muted">แตะเพื่อสลับรับชม</small>
      </div>
      <div className="vb-strip" role="list" aria-label="รายการคลิปย้อนหลัง 7 วัน">
        {items.map((it, idx) => {
          const on = idx === selectedIdx;
          return (
            <button
              key={it.id}
              type="button"
              role="listitem"
              className={`vb-chip-card dir-${it.direction} ${on ? 'on' : ''}`}
              onClick={() => selectVideo(idx)}
            >
              <div className="vb-chip-top v8-num">
                <span>{idx === 0 ? 'ล่าสุด' : fmtThaiDay(it.date_ict)}</span>
                <span>{fmtDur(it.duration_sec)}</span>
              </div>
              <b className="vb-chip-title">{clean(it.title)}</b>
              <span className="vb-chip-kind">{it.kind_label_th}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
