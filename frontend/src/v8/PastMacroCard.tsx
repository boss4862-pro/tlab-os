import React, { useEffect, useState } from 'react';
import { ArrowRight, CalendarClock, TrendingDown, TrendingUp } from 'lucide-react';
import { loadPublicFeed, subscribeFeedChanges } from '../lib/feeds';

export interface PastMacroItem {
  title: string;
  date: string;
  thai_date?: string;
  thai_time?: string;
  actual: string;
  forecast: string;
  previous?: string;
  gold_bias: 'bullish' | 'bearish' | 'neutral' | string;
  gold_note_th?: string;
}

export interface PastMacroAnalysis {
  updated_at_ict?: string;
  released_count: number;
  bullish_count: number;
  bearish_count: number;
  neutral_count: number;
  net_gold_bias: 'bullish' | 'bearish' | 'mixed' | string;
  summary_th: string;
  next_major_event?: {
    title: string;
    date: string;
    thai_date?: string;
    thai_time?: string;
    forecast?: string;
    previous?: string;
    country?: string;
  } | null;
  items: PastMacroItem[];
}

export function usePastMacro(termData?: any): PastMacroAnalysis | null {
  const inline: PastMacroAnalysis | null =
    termData?.past_macro_analysis ||
    termData?.global_macro?.past_macro_analysis ||
    null;
  const [fetched, setFetched] = useState<PastMacroAnalysis | null>(inline);

  useEffect(() => {
    if (inline && inline.items?.length) {
      setFetched(inline);
    }
  }, [inline]);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      const [ms, mc] = await Promise.all([
        loadPublicFeed<any>('market_state.json'),
        loadPublicFeed<any>('macro_snapshot.json'),
      ]);
      if (stop) return;
      const candidate = ms?.past_macro_analysis || mc?.past_macro_analysis || null;
      if (candidate && Array.isArray(candidate.items)) setFetched(candidate);
    };
    load();
    const off = subscribeFeedChanges((c) => {
      if (c.table === 'market_feeds' && (c.key === 'market_state' || c.key === 'macro_snapshot' || c.key === 'calendar')) {
        load();
      }
    });
    return () => {
      stop = true;
      off();
    };
  }, []);

  return fetched;
}

const BIAS_META: Record<string, { label: string; cls: string }> = {
  bullish: { label: 'เอียงหนุนทองคำ', cls: 'green' },
  bearish: { label: 'เอียงกดดันทองคำ', cls: 'red' },
  mixed: { label: 'คละกันสองฝั่ง', cls: 'gold' },
};

interface Props {
  termData?: any;
  compact?: boolean;
  limit?: number;
  onOpenCalendar?: () => void;
}

export const PastMacroCard: React.FC<Props> = ({ termData, compact = false, limit = 5, onOpenCalendar }) => {
  const data = usePastMacro(termData);
  if (!data || !data.items?.length) return null;

  const meta = BIAS_META[data.net_gold_bias] || BIAS_META.mixed;
  const shown = data.items.slice(0, compact ? 4 : limit);

  return (
    <section className={`v8-card pmc ${compact ? 'compact' : ''}`} aria-label="สรุปตัวเลขข่าวที่ผ่านมาประกอบการวิเคราะห์">
      <div className="v8-card-head pmc-head">
        <div>
          <span className="v8-eyebrow">Macro Actuals · รอบ 7 วันล่าสุด</span>
          <h3>สรุปตัวเลขข่าวที่ผ่านมาประกอบการวิเคราะห์</h3>
        </div>
        <div className="v8-row">
          <span className={`v8-badge ${meta.cls}`}>
            {data.net_gold_bias === 'bullish' && <TrendingUp size={12} />}
            {data.net_gold_bias === 'bearish' && <TrendingDown size={12} />}
            {meta.label} ({data.bullish_count} หนุน · {data.bearish_count} กดดัน)
          </span>
          {onOpenCalendar && (
            <button type="button" className="v8-btn sm ghost" onClick={onOpenCalendar}>
              ปฏิทินฉบับเต็ม <ArrowRight size={13} />
            </button>
          )}
        </div>
      </div>

      <p className="pmc-summary">{data.summary_th}</p>

      <div className="pmc-list">
        {shown.map((it, idx) => {
          const isBull = it.gold_bias === 'bullish';
          const isBear = it.gold_bias === 'bearish';
          return (
            <div key={`${it.title}-${it.date}-${idx}`} className="pmc-row">
              <div className="pmc-title">
                <span className="pmc-date v8-num">{it.thai_date || ''}</span>
                <b>{it.title}</b>
              </div>
              <div className="pmc-vals v8-num">
                <span className="pmc-lbl">จริง</span>
                <b className={isBull ? 'up' : isBear ? 'down' : ''}>{it.actual}</b>
                <span className="pmc-lbl">คาด</span>
                <em>{it.forecast || '—'}</em>
              </div>
              <span className={`v8-badge ${isBull ? 'green' : isBear ? 'red' : ''}`}>
                {isBull ? 'หนุนทอง' : isBear ? 'กดดันทอง' : 'ตามคาด'}
              </span>
            </div>
          );
        })}
      </div>

      {data.next_major_event && (
        <div className="pmc-next">
          <CalendarClock size={14} className="v8-gold" />
          <span>
            ข่าวใหญ่สหรัฐฯ ถัดไป: <b>{data.next_major_event.title}</b> · {data.next_major_event.thai_date}{' '}
            {data.next_major_event.thai_time} น.
            {data.next_major_event.forecast ? ` (คาด ${data.next_major_event.forecast})` : ''}
          </span>
        </div>
      )}
    </section>
  );
};
