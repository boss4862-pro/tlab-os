import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  ExternalLink,
  Filter,
  Layers,
  Radar,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { loadPublicFeed, subscribeFeedChanges } from '../lib/feeds';
import { sanitizeForMembers } from '../memberSafe';
import { agoTh } from './NewsWire';
import { useNow } from './lib/market';

export type ImpactDir = 'BULLISH_GOLD' | 'BEARISH_GOLD' | 'VOLATILE' | 'WATCH';

export interface CuratedRadarItem {
  rank: number;
  published_ict: string;
  published_at: string;
  source: string;
  source_count: number;
  confirming_sources: string[];
  category: string;
  thai_category: string;
  impact: string;
  impact_dir: ImpactDir;
  gold_score: number;
  title: string;
  why_it_matters_th: string;
  url: string;
  entities: string[];
  hash: string;
  ts: number;
}

export interface CuratedFilterStats {
  raw_fetched: number;
  passed_time_window: number;
  blocked_noise_spam: number;
  rejected_off_topic: number;
  after_event_clustering: number;
  clustered_duplicates: number;
  top_items_count: number;
  web_featured_count: number;
  min_web_gold_score: number;
}

export interface CuratedNewsRadarFeed {
  schema?: string;
  updated_at_ict?: string;
  updated_label_ict?: string;
  fetched_feeds: number;
  ok_feeds: number;
  filter_stats: CuratedFilterStats;
  featured: CuratedRadarItem[];
}

const DIR_META: Record<ImpactDir, { label: string; cls: string }> = {
  BULLISH_GOLD: { label: 'หนุนทอง', cls: 'green' },
  BEARISH_GOLD: { label: 'กดดันทอง', cls: 'red' },
  VOLATILE: { label: 'ผันผวนสูง', cls: 'orange' },
  WATCH: { label: 'จับตา', cls: '' },
};

const DIR_FILTERS: { id: 'ALL' | ImpactDir; label: string }[] = [
  { id: 'ALL', label: 'ทั้งหมด' },
  { id: 'BULLISH_GOLD', label: 'หนุนทอง' },
  { id: 'BEARISH_GOLD', label: 'กดดันทอง' },
  { id: 'VOLATILE', label: 'ผันผวนสูง' },
  { id: 'WATCH', label: 'จับตา' },
];

function parseRadarFeed(raw: any): CuratedNewsRadarFeed | null {
  if (!raw || typeof raw !== 'object') return null;
  const list = Array.isArray(raw.featured)
    ? raw.featured
    : Array.isArray(raw.webFeatured)
      ? raw.webFeatured
      : [];
  const featured: CuratedRadarItem[] = list
    .map((it: any, idx: number): CuratedRadarItem | null => {
      const title = String(it?.title || '').trim();
      const url = String(it?.url || '').trim();
      if (!title || !url.startsWith('http')) return null;
      const pubIso = String(it?.published_at || it?.publishedIso || '').trim();
      const pubIct = String(it?.published_ict || it?.publishedICT || '').trim();
      const parsedTs = pubIso
        ? Date.parse(pubIso)
        : pubIct
          ? Date.parse(pubIct.replace(' ', 'T') + ':00+07:00')
          : NaN;
      const rawDir = String(it?.impact_dir || it?.impactDir || 'WATCH').toUpperCase();
      const impactDir: ImpactDir =
        rawDir === 'BULLISH_GOLD' || rawDir === 'BEARISH_GOLD' || rawDir === 'VOLATILE'
          ? (rawDir as ImpactDir)
          : 'WATCH';
      return {
        rank: Number(it?.rank) || idx + 1,
        published_ict: pubIct,
        published_at: pubIso,
        source: String(it?.source || 'Market Wire'),
        source_count: Math.max(1, Number(it?.source_count ?? it?.sourceCount) || 1),
        confirming_sources: Array.isArray(it?.confirming_sources ?? it?.confirmingSources)
          ? (it.confirming_sources ?? it.confirmingSources).map(String).slice(0, 4)
          : [],
        category: String(it?.category || 'GOLD_WIRE'),
        thai_category: String(it?.thai_category || it?.thaiCategory || 'ตลาดทองคำโลก'),
        impact: String(it?.impact || 'MEDIUM'),
        impact_dir: impactDir,
        gold_score: Math.max(0, Math.min(100, Math.round(Number(it?.gold_score ?? it?.goldScore) || 0))),
        title,
        why_it_matters_th: String(it?.why_it_matters_th || it?.whyItMattersTh || '').trim(),
        url,
        entities: Array.isArray(it?.entities) ? it.entities.map(String).slice(0, 5) : [],
        hash: String(it?.hash || `${idx}-${title.slice(0, 12)}`),
        ts: Number.isFinite(parsedTs) ? parsedTs : Date.now(),
      };
    })
    .filter((x: CuratedRadarItem | null): x is CuratedRadarItem => Boolean(x));

  if (!featured.length) return null;

  const fs = raw.filter_stats || raw.filterStats || {};
  return {
    schema: String(raw.schema || 'tlab-news-radar-v2'),
    updated_at_ict: String(raw.updated_at_ict || raw.updatedIso || ''),
    updated_label_ict: String(raw.updated_label_ict || raw.updatedICT || ''),
    fetched_feeds: Number(raw.fetched_feeds ?? raw.fetchedFeeds) || 12,
    ok_feeds: Number(raw.ok_feeds ?? raw.okFeeds) || 0,
    filter_stats: {
      raw_fetched: Number(fs.raw_fetched ?? fs.rawFetched) || 0,
      passed_time_window: Number(fs.passed_time_window ?? fs.passedTimeWindow) || 0,
      blocked_noise_spam: Number(fs.blocked_noise_spam ?? fs.blockedNoiseSpam) || 0,
      rejected_off_topic: Number(fs.rejected_off_topic ?? fs.rejectedOffTopic) || 0,
      after_event_clustering: Number(fs.after_event_clustering ?? fs.afterEventClustering) || 0,
      clustered_duplicates: Number(fs.clustered_duplicates ?? fs.clusteredDuplicates) || 0,
      top_items_count: Number(fs.top_items_count ?? fs.topItemsCount) || featured.length,
      web_featured_count: featured.length,
      min_web_gold_score: Number(fs.min_web_gold_score ?? fs.minWebGoldScore) || 58,
    },
    featured,
  };
}

function fmtRadarTime(it: CuratedRadarItem, now: number): string {
  const rel = agoTh(it.ts, now);
  if (it.published_ict && it.published_ict.length >= 16) {
    return `${rel} · ${it.published_ict.slice(11, 16)} น.`;
  }
  return rel;
}

export const CuratedNewsRadar: React.FC<{
  termData?: any;
  isAdmin?: boolean;
  compact?: boolean;
  limit?: number;
  onOpenFull?: () => void;
}> = ({ termData, isAdmin = false, compact = false, limit, onOpenFull }) => {
  const now = useNow(30_000);
  const initial = useMemo(() => parseRadarFeed(termData?.morning_intel?.news_radar), [termData]);
  const [feed, setFeed] = useState<CuratedNewsRadarFeed | null>(initial);
  const [loading, setLoading] = useState(!initial);
  const [dirFilter, setDirFilter] = useState<'ALL' | ImpactDir>('ALL');

  useEffect(() => {
    if (initial) setFeed(initial);
  }, [initial]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const morning = await loadPublicFeed<any>('morning_intel.json');
      const parsed = parseRadarFeed(morning?.news_radar);
      if (parsed) setFeed(parsed);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    const timer = window.setInterval(reload, 120_000);
    const off = subscribeFeedChanges((c) => {
      if (c.table === 'market_feeds' && c.key === 'morning_intel') reload();
    });
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, [reload]);

  const clean = (s: string) => (isAdmin ? s : sanitizeForMembers(s));

  const visibleItems = useMemo(() => {
    if (!feed?.featured?.length) return [];
    let list = feed.featured;
    if (!compact && dirFilter !== 'ALL') {
      list = list.filter((it) => it.impact_dir === dirFilter);
    }
    const cap = limit ?? (compact ? 4 : 8);
    return list.slice(0, cap);
  }, [feed, compact, dirFilter, limit]);

  const stats = feed?.filter_stats;
  const cutTotal = stats ? stats.blocked_noise_spam + stats.rejected_off_topic : 0;

  return (
    <section className="v8-card cnr" aria-label="เรดาร์ข่าวเด่นกระทบตลาดทอง">
      <div className="v8-card-head cnr-head">
        <div>
          <div className="cnr-eyebrow">
            <Radar size={13} />
            <span>CURATED NEWS RADAR · คัดกรองเข้มข้น 4 ชั้น</span>
          </div>
          <h3>เรดาร์ข่าวเด่นกระทบตลาดทอง (Curated News Radar)</h3>
          <p>
            {feed?.updated_label_ict
              ? `อัปเดต ${feed.updated_label_ict} น. · คัดเฉพาะข่าวทองคำ เฟด ยีลด์ และมหภาคที่ผ่านเกณฑ์คุณภาพ`
              : 'คัดเฉพาะข่าวทองคำ เฟด บอนด์ยีลด์ และมหภาคสำคัญจาก 12 แหล่งข่าวสถาบัน'}
          </p>
        </div>
        <div className="v8-row">
          {compact && onOpenFull && (
            <button type="button" className="v8-btn sm primary" onClick={onOpenFull}>
              ดูข่าวเด่นทั้งหมด <ArrowRight size={13} />
            </button>
          )}
          <button
            type="button"
            className="v8-btn sm ghost"
            onClick={reload}
            aria-label="รีเฟรชเรดาร์ข่าวเด่น"
            disabled={loading}
          >
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {stats && stats.raw_fetched > 0 && (
        <div className="cnr-funnel" aria-label="สถิติการคัดกรองข่าวอัตโนมัติ">
          <span className="cnr-funnel-item">
            <Filter size={12} /> ดึงจาก {feed?.ok_feeds || feed?.fetched_feeds || 12} ฟีด:{' '}
            <b className="v8-num">{stats.raw_fetched}</b> ข่าวดิบ
          </span>
          <span className="cnr-funnel-sep" aria-hidden="true">→</span>
          <span className="cnr-funnel-item">
            ตัดสแปม/นอกเรื่อง <b className="v8-num">{cutTotal}</b>
          </span>
          <span className="cnr-funnel-sep" aria-hidden="true">→</span>
          <span className="cnr-funnel-item">
            รวมข่าวซ้ำ <b className="v8-num">{stats.clustered_duplicates}</b>
          </span>
          <span className="cnr-funnel-sep" aria-hidden="true">→</span>
          <span className="cnr-funnel-item cnr-funnel-hi">
            คัดเด่นขึ้นเว็บ <b className="v8-num">{stats.web_featured_count}</b> ข่าว
          </span>
        </div>
      )}

      {!compact && feed && feed.featured.length > 0 && (
        <div className="cnr-filter-bar">
          <div className="v8-seg" role="tablist" aria-label="กรองตามทิศทางผลต่อทองคำ">
            {DIR_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={dirFilter === f.id}
                className={dirFilter === f.id ? 'on' : ''}
                onClick={() => setDirFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading && !feed && (
        <div className="cnr-grid">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="v8-skeleton" style={{ height: 132, borderRadius: 12 }} />
          ))}
        </div>
      )}

      {!loading && !visibleItems.length && (
        <div className="v8-empty">
          {feed?.featured?.length
            ? 'ยังไม่มีข่าวในทิศทางที่เลือก ลองกดดู "ทั้งหมด"'
            : 'กำลังรอข้อมูลเรดาร์ข่าวเด่นรอบถัดไป (อัปเดตอัตโนมัติ 06:45 · 14:00 · 21:00 น.)'}
        </div>
      )}

      {visibleItems.length > 0 && (
        <div className={`cnr-grid ${compact ? 'is-compact' : ''}`}>
          {visibleItems.map((it) => {
            const dir = DIR_META[it.impact_dir] || DIR_META.WATCH;
            return (
              <article key={it.hash} className={`cnr-item cnr-dir-${it.impact_dir.toLowerCase()}`}>
                <div className="cnr-meta">
                  <span className={`v8-badge ${dir.cls}`}>{dir.label}</span>
                  <span className="v8-badge gold">{it.thai_category}</span>
                  {it.source_count >= 2 && (
                    <span
                      className="cnr-confirm-pill v8-num"
                      title={it.confirming_sources.length ? `ยืนยันโดย: ${it.confirming_sources.join(', ')}` : undefined}
                    >
                      <Layers size={11} /> ยืนยัน {it.source_count} สำนัก
                    </span>
                  )}
                  <span className="cnr-score v8-num" title="คะแนนความเกี่ยวข้องทองคำและความน่าเชื่อถือ (0-100)">
                    {it.gold_score}/100
                  </span>
                </div>

                <h4 className="cnr-title">{clean(it.title)}</h4>

                {it.why_it_matters_th && (
                  <div className="cnr-why">
                    <span className="cnr-why-lbl">
                      <Sparkles size={12} /> ทำไมต้องจับตา:
                    </span>{' '}
                    <span>{clean(it.why_it_matters_th)}</span>
                  </div>
                )}

                <footer className="cnr-foot">
                  <div className="cnr-src-row">
                    <span className="cnr-src">{clean(it.source)}</span>
                    <span className="cnr-dot" aria-hidden="true">·</span>
                    <span className="cnr-time v8-num">
                      <Clock size={11} /> {fmtRadarTime(it, now)}
                    </span>
                  </div>
                  <a
                    href={it.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="cnr-orig"
                  >
                    อ่านต้นฉบับ <ExternalLink size={12} />
                  </a>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      <p className="cnr-disclaimer">
        คัดกรองอัตโนมัติจาก 12 แหล่งข่าวสถาบันเพื่อประกอบการติดตามตลาด ไม่ใช่คำแนะนำการลงทุน
      </p>
    </section>
  );
};
