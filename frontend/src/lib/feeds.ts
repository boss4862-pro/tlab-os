// Public market feeds. Two sources carry the same member-safe JSON:
//  1. files shipped with the site (committed by the sync routines), and
//  2. the Supabase table market_feeds (pushed by the sync script when its secret is set).
// The newer copy wins, so the site keeps working while either one is missing.
import { supabase } from './supabase';

const TTL_MS = 60_000;
const cache = new Map<string, { ts: number; data: any }>();

const stamp = (d: any) => String(d?.updated_at_ict || d?.generated_at_ict || d?.updated_at || d?.as_of || d?.date_ict || '');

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
  const newest = options.reduce((a, b) => (stamp(b) > stamp(a) ? b : a));
  cache.set(file, { ts: Date.now(), data: newest });
  return newest as T;
}
