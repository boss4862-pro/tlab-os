import { useEffect, useState } from 'react';
import { loadPublicFeed, subscribeFeedChanges } from '../lib/feeds';

export type FeedSource = 'static' | 'none';

/** Latest member-safe feed from the sync (site file or database, whichever is newer). */
export async function loadFeed<T>(file: string): Promise<{ data: T; source: FeedSource } | null> {
  const data = await loadPublicFeed<T>(file);
  return data ? { data, source: 'static' } : null;
}

export function useFeed<T>(file: string, refreshMs = 60_000) {
  const [data, setData] = useState<T | null>(null);
  const [source, setSource] = useState<FeedSource>('none');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let stop = false;
    const run = async () => {
      const r = await loadFeed<T>(file);
      if (stop) return;
      if (r) {
        setData(r.data);
        setSource(r.source);
      }
      setLoading(false);
    };
    run();
    const t = setInterval(run, refreshMs);
    const key = file.replace(/^.*\//, '').replace(/\.json$/, '');
    const off = subscribeFeedChanges((c) => {
      if ((c.table === 'market_feeds' && c.key === key) || (c.table === 'trade_plans' && (key === 'morning_intel' || key === 'market_state'))) run();
    });
    return () => {
      stop = true;
      clearInterval(t);
      off();
    };
  }, [file, refreshMs]);

  return { data, source, loading };
}

export interface LiquidityZone {
  id: string;
  kind: 'reversal' | 'stop_hunt' | 'magnet' | 'pivot';
  kind_th: string;
  low: number;
  high: number;
  mid: number;
  side: 'above' | 'below' | 'at';
  distance: number;
  strength: number;
  headline_th: string;
  explain_th: string;
}

export interface LiquidityPayload {
  spot: number;
  step: number;
  as_of: string;
  badge: string;
  badge_note_th: string;
  zones: LiquidityZone[];
  profile: { price: number; intensity: number; side: 'above' | 'below' | 'at' }[];
  magnet: { price: number; distance: number } | null;
  pivot_note_th: string | null;
  reading_th: string;
}

export interface SmartMoneyPayload {
  source: string;
  series: { date: string; funds_net: number; commercial_net: number }[];
  summary?: {
    latest_date: string;
    funds_net: number;
    commercial_net: number;
    funds_week_change: number;
    commercial_week_change: number;
    funds_4w_change: number;
    commercial_4w_change: number;
    funds_trend_th: string;
    commercial_trend_th: string;
  };
}
