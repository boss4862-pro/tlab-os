import { useEffect, useState } from 'react';
import { getConfiguredBackendUrl } from '../api';

export type FeedSource = 'live' | 'static' | 'none';

const onGithubPages = typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');

async function fetchJson(url: string, timeoutMs: number): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('json')) throw new Error('not json');
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Live API first (when a backend exists), otherwise the member-safe static JSON synced by CI. */
export async function loadFeed<T>(apiPath: string, staticFile: string): Promise<{ data: T; source: FeedSource } | null> {
  const base = getConfiguredBackendUrl();
  if (base || !onGithubPages) {
    try {
      const data = await fetchJson(`${base}${apiPath}`, 7000);
      if (data && data.member_safe !== false) return { data: data as T, source: 'live' };
    } catch {
      // fall through to static
    }
  }
  try {
    const data = await fetchJson(`${import.meta.env.BASE_URL}${staticFile}`, 7000);
    return { data: data as T, source: 'static' };
  } catch {
    return null;
  }
}

export function useFeed<T>(apiPath: string, staticFile: string, refreshMs = 60_000) {
  const [data, setData] = useState<T | null>(null);
  const [source, setSource] = useState<FeedSource>('none');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let stop = false;
    const run = async () => {
      const r = await loadFeed<T>(apiPath, staticFile);
      if (stop) return;
      if (r) {
        setData(r.data);
        setSource(r.source);
      }
      setLoading(false);
    };
    run();
    const t = setInterval(run, refreshMs);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [apiPath, staticFile, refreshMs]);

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
