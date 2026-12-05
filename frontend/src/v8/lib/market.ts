// Live clock, market open/closed state and FX/gold sessions. Pure functions + one React hook.
// Gold (XAU/USD) trades Sun 18:00 to Fri 17:00 New York time with a daily 17:00–18:00 break.
// New York time is read with Intl, so US daylight-saving changes are handled automatically.
import { useEffect, useState } from 'react';

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

type Parts = { weekday: number; hour: number; minute: number; second: number };
const WEEKDAY: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const fmtCache = new Map<string, Intl.DateTimeFormat>();

export function zoneParts(ms: number, timeZone: string): Parts {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    fmtCache.set(timeZone, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { weekday: WEEKDAY[p.weekday] ?? 0, hour: Number(p.hour) % 24, minute: Number(p.minute), second: Number(p.second) };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** HH:MM:SS in Thailand time. */
export function ictClock(ms: number): string {
  const p = zoneParts(ms, 'Asia/Bangkok');
  return `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
}

/** Thai date such as "ส. 5 ธ.ค." */
export function ictDateShort(ms: number): string {
  return new Date(ms).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short' });
}

/** "HH:MM:SS" countdown, or "D วัน HH:MM:SS" when a day or more away. */
export function countdown(msLeft: number): string {
  const s = Math.max(0, Math.floor(msLeft / 1000));
  const d = Math.floor(s / 86400);
  const hms = `${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return d > 0 ? `${d} วัน ${hms}` : hms;
}

export type MarketState = 'open' | 'daily-break' | 'weekend';

/** Gold market state now (New York schedule). */
export function goldMarketState(ms: number): MarketState {
  const ny = zoneParts(ms, 'America/New_York');
  const mins = ny.hour * 60 + ny.minute;
  if (ny.weekday === 6) return 'weekend';
  if (ny.weekday === 5 && mins >= 17 * 60) return 'weekend';
  if (ny.weekday === 0 && mins < 18 * 60) return 'weekend';
  if (mins >= 17 * 60 && mins < 18 * 60) return 'daily-break';
  return 'open';
}

/** Milliseconds until gold reopens (0 when open). Steps by minute; at most ~3 days. */
export function msUntilGoldOpen(ms: number): number {
  if (goldMarketState(ms) === 'open') return 0;
  const start = Math.ceil(ms / 60000) * 60000;
  for (let t = start; t < ms + 4 * 86400000; t += 60000) {
    if (goldMarketState(t) === 'open') return t - ms;
  }
  return 0;
}

export interface SessionDef {
  id: 'sydney' | 'tokyo' | 'london' | 'newyork';
  name: string;
  nameTh: string;
  timeZone: string;
  open: number; // local hour
  close: number; // local hour
  color: string;
}

export const SESSIONS: SessionDef[] = [
  { id: 'sydney', name: 'Sydney', nameTh: 'ซิดนีย์', timeZone: 'Australia/Sydney', open: 7, close: 16, color: '#7aa2ff' },
  { id: 'tokyo', name: 'Tokyo', nameTh: 'โตเกียว', timeZone: 'Asia/Tokyo', open: 9, close: 18, color: '#a78bfa' },
  { id: 'london', name: 'London', nameTh: 'ลอนดอน', timeZone: 'Europe/London', open: 8, close: 17, color: '#3ccf8e' },
  { id: 'newyork', name: 'New York', nameTh: 'นิวยอร์ก', timeZone: 'America/New_York', open: 8, close: 17, color: '#e5b84b' },
];

/** Is a session open at ms (local weekday Mon–Fri, local hours open..close). */
export function sessionOpen(s: SessionDef, ms: number): boolean {
  const p = zoneParts(ms, s.timeZone);
  if (p.weekday === 0 || p.weekday === 6) return false;
  const m = p.hour * 60 + p.minute;
  return m >= s.open * 60 && m < s.close * 60;
}

/** Next open/close change for a session, searched minute by minute (max 4 days). */
export function nextSessionChange(s: SessionDef, ms: number): { opening: boolean; at: number } {
  const now = sessionOpen(s, ms);
  const start = Math.ceil(ms / 60000) * 60000;
  for (let t = start; t < ms + 4 * 86400000; t += 60000) {
    if (sessionOpen(s, t) !== now) return { opening: !now, at: t };
  }
  return { opening: !now, at: ms };
}

/** ICT hour (fractional) when a session opens and closes today, for a 24h ICT timeline. */
export function sessionIctRange(s: SessionDef, ms: number): { from: number; to: number } {
  const local = zoneParts(ms, s.timeZone);
  const ict = zoneParts(ms, 'Asia/Bangkok');
  let offset = (ict.hour * 60 + ict.minute - (local.hour * 60 + local.minute)) / 60;
  if (offset > 12) offset -= 24;
  if (offset < -12) offset += 24;
  const norm = (h: number) => ((h % 24) + 24) % 24;
  return { from: norm(s.open + offset), to: norm(s.close + offset) };
}

export interface SessionNow {
  label: string;
  hot: boolean;
  open: SessionDef[];
}

/** Short label for the ticker: Overlap > London > New York > Tokyo > Sydney. */
export function currentSession(ms: number): SessionNow {
  if (goldMarketState(ms) === 'weekend') return { label: 'ตลาดปิดสุดสัปดาห์', hot: false, open: [] };
  const open = SESSIONS.filter((s) => sessionOpen(s, ms));
  const has = (id: SessionDef['id']) => open.some((s) => s.id === id);
  if (has('london') && has('newyork')) return { label: 'London–NY Overlap', hot: true, open };
  if (has('london')) return { label: 'London', hot: true, open };
  if (has('newyork')) return { label: 'New York', hot: true, open };
  if (has('tokyo')) return { label: 'Asia · Tokyo', hot: false, open };
  if (has('sydney')) return { label: 'Asia · Sydney', hot: false, open };
  return { label: 'ช่วงรอยต่อตลาด', hot: false, open };
}

/** "HH:MM" Thai time for an epoch ms. */
export function ictHm(ms: number): string {
  const p = zoneParts(ms, 'Asia/Bangkok');
  return `${pad(p.hour)}:${pad(p.minute)}`;
}
