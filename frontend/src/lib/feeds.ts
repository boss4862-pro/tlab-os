// Public market feeds. Two sources carry the same member-safe JSON:
//  1. files shipped with the site (committed by the daily sync), and
//  2. the Supabase table market_feeds (pushed every 3 hours and after each analysis round).
// The newer copy wins. Supabase Realtime pushes changes on market_feeds and trade_plans, so open pages
// refresh as soon as a new plan or feed lands; a timer refresh remains as a fallback.
import { supabase } from './supabase';

const TTL_MS = 30_000;
const cache = new Map<string, { ts: number; data: any }>();

const stamp = (d: any) =>
  Array.isArray(d)
    ? String(d.length ? d[d.length - 1]?.date ?? '' : '')
    : String(d?.updated_at_ict || d?.generated_at_ict || d?.updated_at || d?.as_of || d?.date_ict || '');

async function fromSite(file: string): Promise<any> {
  const res = await fetch(`${import.meta.env.BASE_URL}${file}`, { cache: 'no-cache', signal: AbortSignal.timeout(7000) });
  if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return null;
  return res.json();
}

async function fromDatabase(key: string): Promise<any> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('market_feeds').select('payload').eq('key', key).abortSignal(AbortSignal.timeout(5000)).maybeSingle();
  return error ? null : data?.payload ?? null;
}

export async function loadPublicFeed<T = any>(file: string, valid: (d: any) => boolean = Boolean): Promise<T | null> {
  const hit = cache.get(file);
  if (hit && Date.now() - hit.ts < TTL_MS) return hit.data as T;
  const key = file.split('/').pop()!.replace(/\.json$/, '');
  const [site, db] = await Promise.all([fromSite(file).catch(() => null), fromDatabase(key).catch(() => null)]);
  const options = [site, db].filter((d) => d && valid(d) && d.member_safe !== false);
  if (!options.length) return (hit?.data as T) ?? null;
  // On a tie the database copy (listed second, refreshed every 3 hours) wins.
  const newest = options.reduce((a, b) => (stamp(b) >= stamp(a) ? b : a));
  cache.set(file, { ts: Date.now(), data: newest });
  return newest as T;
}

/** Drop cached copies so the next load reads fresh data. No key = everything. */
export function invalidateFeeds(key?: string) {
  if (!key) {
    cache.clear();
    return;
  }
  for (const file of [...cache.keys()]) {
    if (file.replace(/^.*\//, '').replace(/\.json$/, '') === key) cache.delete(file);
  }
}

// ---------------------------------------------------------------------------
// Realtime: one shared channel, many listeners
// ---------------------------------------------------------------------------
export type FeedChange = { table: 'market_feeds' | 'trade_plans'; key: string };
type Listener = (c: FeedChange) => void;
const listeners = new Set<Listener>();
let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
let realtimeState: 'off' | 'connecting' | 'live' = 'off';
const stateListeners = new Set<(s: typeof realtimeState) => void>();

function setRealtimeState(s: typeof realtimeState) {
  realtimeState = s;
  stateListeners.forEach((fn) => fn(s));
}

function ensureChannel() {
  if (channel || !supabase) return;
  setRealtimeState('connecting');
  const emit = (table: FeedChange['table'], row: any) => {
    const key = table === 'market_feeds' ? String(row?.key || '') : `${row?.plan_date || ''}:${row?.round || ''}`;
    if (table === 'market_feeds') invalidateFeeds(key);
    else invalidateFeeds();
    listeners.forEach((fn) => {
      try {
        fn({ table, key });
      } catch {
        // a listener error must not stop the others
      }
    });
  };
  channel = supabase
    .channel('tlab-public-feeds')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'market_feeds' }, (p: any) => emit('market_feeds', p.new || p.old))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trade_plans' }, (p: any) => emit('trade_plans', p.new || p.old))
    .subscribe((status: string) => {
      if (status === 'SUBSCRIBED') setRealtimeState('live');
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setRealtimeState('off');
    });
}

/** Called on every change to market_feeds / trade_plans. Returns an unsubscribe function. */
export function subscribeFeedChanges(fn: Listener): () => void {
  listeners.add(fn);
  ensureChannel();
  return () => {
    listeners.delete(fn);
    if (!listeners.size && channel && supabase) {
      supabase.removeChannel(channel);
      channel = null;
      setRealtimeState('off');
    }
  };
}

export function subscribeRealtimeState(fn: (s: 'off' | 'connecting' | 'live') => void): () => void {
  stateListeners.add(fn);
  fn(realtimeState);
  return () => {
    stateListeners.delete(fn);
  };
}
