// Shared helpers for the Tools Hub: number parsing/formatting, persisted form state and
// read-only extraction of live values (price, ATR, USD/THB, Thai gold) from the app feeds.
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { goldMarketState } from '../lib/market';

/** XAUUSD contract size (oz per 1.00 lot) and point size. */
export const CONTRACT_OZ = 100;
export const POINT = 0.01;
/** Thai bar gold: 1 baht-weight = 15.244 g at 96.5% purity. */
export const BAHT_GRAMS = 15.244;
export const THAI_PURITY = 0.965;
export const TROY_OZ_GRAMS = 31.1035;
/** Pure troy ounces in 1 baht-weight of 96.5% bar gold (about 0.4729). */
export const OZ_PER_BAHT = (BAHT_GRAMS * THAI_PURITY) / TROY_OZ_GRAMS;

/** Parses user text ("1,234.5") to a number, or NaN. Empty text is NaN. */
export function num(s: string | number | null | undefined): number {
  if (s === null || s === undefined) return NaN;
  const t = String(s).replace(/[,\s]/g, '');
  if (t === '' || t === '-' || t === '.') return NaN;
  const v = Number(t);
  return Number.isFinite(v) ? v : NaN;
}

export const fin = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/** Positive finite number or null. */
export function pos(v: unknown): number | null {
  const n = typeof v === 'number' ? v : num(v as string);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Keeps only characters that can form a decimal number. */
export function cleanNum(raw: string, allowNeg = false): string {
  let t = raw.replace(/,/g, '').replace(allowNeg ? /[^\d.-]/g : /[^\d.]/g, '');
  if (allowNeg) t = t.replace(/(?!^)-/g, '');
  const i = t.indexOf('.');
  if (i >= 0) t = t.slice(0, i + 1) + t.slice(i + 1).replace(/\./g, '');
  return t;
}

export function fmt(v: number | null | undefined, d = 2): string {
  if (!fin(v)) return '—';
  return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
export function usd(v: number | null | undefined, d = 2): string {
  if (!fin(v)) return '—';
  return `${v < 0 ? '-' : ''}$${fmt(Math.abs(v), d)}`;
}
export function sUsd(v: number | null | undefined, d = 2): string {
  if (!fin(v)) return '—';
  return `${v > 0 ? '+' : v < 0 ? '-' : ''}$${fmt(Math.abs(v), d)}`;
}
export function thb(v: number | null | undefined, d = 0): string {
  if (!fin(v)) return '—';
  return `${v < 0 ? '-' : ''}฿${fmt(Math.abs(v), d)}`;
}
export function sThb(v: number | null | undefined, d = 0): string {
  if (!fin(v)) return '—';
  return `${v > 0 ? '+' : v < 0 ? '-' : ''}฿${fmt(Math.abs(v), d)}`;
}
export function pct(v: number | null | undefined, d = 1): string {
  if (!fin(v)) return '—';
  return `${fmt(v, d)}%`;
}

/** Floors to 0.01 lot without floating error. */
export const floorLot = (v: number) => (fin(v) && v > 0 ? Math.floor(v * 100 + 1e-9) / 100 : 0);

/** Form state that survives reloads (localStorage). Objects are merged over the defaults. */
export function usePersisted<T>(key: string, init: T): [T, Dispatch<SetStateAction<T>>] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return init;
      const parsed = JSON.parse(raw);
      if (typeof parsed !== typeof init || parsed === null) return init;
      if (typeof init === 'object' && !Array.isArray(init)) return { ...init, ...parsed };
      return parsed as T;
    } catch {
      return init;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* storage full or blocked: keep working in memory */
    }
  }, [key, v]);
  return [v, setV];
}

/* ---------------- Live values ---------------- */

export interface ThaiGoldPrice {
  sell: number | null; // association bar sell price (what a buyer pays) per baht-weight
  buy: number | null; // association bar buy-back price per baht-weight
  time: string;
}

export interface LiveCtx {
  price: number | null;
  dir: 'up' | 'down' | null;
  stale: boolean;
  asOf: string;
  atrH1: number | null;
  atrH1Src: string;
  atrD1: number | null;
  atrD1Src: string;
  usdthb: number | null;
  thai: ThaiGoldPrice | null;
}

export interface DayBar {
  key: string;
  high: number;
  low: number;
  close: number;
}

const nyDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
const SHIFT_MS = 7 * 3600 * 1000; // gold's trading day rolls over at 17:00 New York

/** Groups intraday candles into gold trading days (17:00 New York rollover). Candles must be ascending. */
export function dailyBars(candles: unknown): DayBar[] {
  if (!Array.isArray(candles)) return [];
  const out: DayBar[] = [];
  for (const c of candles) {
    const t = Number(c?.time);
    const h = Number(c?.high);
    const l = Number(c?.low);
    const cl = Number(c?.close);
    if (!Number.isFinite(t) || !(h > 0) || !(l > 0) || !(cl > 0) || h < l) continue;
    const ms = t > 1e12 ? t : t * 1000;
    const key = nyDate.format(new Date(ms + SHIFT_MS));
    const last = out[out.length - 1];
    if (last && last.key === key) {
      last.high = Math.max(last.high, h);
      last.low = Math.min(last.low, l);
      last.close = cl;
    } else {
      out.push({ key, high: h, low: l, close: cl });
    }
  }
  return out;
}

/** Days that have finished trading (drops today's bar while the market is still open). */
export function completeDays(days: DayBar[], now = Date.now()): DayBar[] {
  if (!days.length) return days;
  const todayKey = nyDate.format(new Date(now + SHIFT_MS));
  const last = days[days.length - 1];
  if (last.key === todayKey && goldMarketState(now) === 'open') return days.slice(0, -1);
  return days;
}

/** Average true range over up to 14 finished days; the first day only seeds the previous close. */
export function atrFromDays(days: DayBar[]): { atr: number; n: number } | null {
  if (days.length < 4) return null;
  const trs: number[] = [];
  for (let i = 1; i < days.length; i++) {
    const d = days[i];
    const pc = days[i - 1].close;
    trs.push(Math.max(d.high - d.low, Math.abs(d.high - pc), Math.abs(d.low - pc)));
  }
  const use = trs.slice(-14);
  const atr = use.reduce((a, b) => a + b, 0) / use.length;
  return Number.isFinite(atr) && atr > 0 ? { atr, n: use.length } : null;
}

export function parseThaiGold(t: any): ThaiGoldPrice | null {
  if (!t || typeof t !== 'object') return null;
  const sell = pos(String(t.bar_sell ?? ''));
  const buy = pos(String(t.bar_buy ?? ''));
  if (!sell && !buy) return null;
  return { sell, buy, time: [t.update_date, t.update_time].filter(Boolean).join(' ') };
}

/** Today's date in Thailand as YYYY-MM-DD. */
export function ictDateKey(ms = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
}
