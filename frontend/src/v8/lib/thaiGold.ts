import { useEffect, useMemo, useState } from 'react';
import type { Persona } from '../../v7/prefs';
import { loadPublicFeed, subscribeFeedChanges } from '../../lib/feeds';

export interface ThaiBrokerQuote {
  id: string;
  name: string;
  short: string;
  buy: number;
  sell: number;
  spread: number;
  updated_at: string;
  source_type: 'broker' | 'association';
}

export interface ThaiGoldCtx {
  ready: boolean;
  liveSpot: number;
  usdThb: number;
  thbPerUsd: number;
  anchorBuy: number;
  anchorSell: number;
  anchorMid: number;
  spread: number;
  theoreticalFair: number;
  basisThb: number;
  brokers: ThaiBrokerQuote[];
  ylg9999: { buy: number; sell: number } | null;
  updatedAt: string;
  livePolled: boolean;
}

const OZ_PER_BAHT_965 = 0.4729;

function parseBaht(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) && n >= 40000 && n <= 120000 ? Math.round(n) : null;
}

function pos(v: unknown): number {
  const n = Number(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) && n > 0 ? n : 0;
}

async function fetchJsonTimeout(url: string, ms = 7000): Promise<any> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

interface LivePollState {
  hsh?: ThaiBrokerQuote | null;
  ylg?: ThaiBrokerQuote | null;
  gta?: ThaiBrokerQuote | null;
  ylg9999?: { buy: number; sell: number } | null;
  ylgSpot?: number;
  ylgFx?: number;
  polledAt?: string;
}

async function pollLiveThaiBrokers(): Promise<LivePollState> {
  const [hshRaw, ylgRaw, gtaRaw] = await Promise.all([
    fetchJsonTimeout('https://apicheckpricev3.huasengheng.com/api/values/getprice/'),
    fetchJsonTimeout('https://register.ylgbullion.co.th/api/price/gold'),
    fetchJsonTimeout('https://api.chnwt.dev/thai-gold-api/latest'),
  ]);

  const out: LivePollState = {};
  const nowIso = new Date().toISOString();

  if (Array.isArray(hshRaw)) {
    const row = hshRaw.find(
      (x: any) => String(x?.GoldType || '').toUpperCase() === 'HSH' && String(x?.GoldCode || '').includes('96.5')
    );
    const buy = parseBaht(row?.Buy);
    const sell = parseBaht(row?.Sell);
    if (buy && sell && sell >= buy) {
      out.hsh = {
        id: 'hsh',
        name: 'ฮั่วเซ่งเฮง (HSH 96.5%)',
        short: 'HSH',
        buy,
        sell,
        spread: sell - buy,
        updated_at: String(row?.TimeUpdate || row?.StrTimeUpdate || nowIso),
        source_type: 'broker',
      };
    }
  }

  if (ylgRaw && typeof ylgRaw === 'object') {
    const buy = parseBaht(ylgRaw?.bar96?.tin);
    const sell = parseBaht(ylgRaw?.bar96?.tout);
    if (buy && sell && sell >= buy) {
      out.ylg = {
        id: 'ylg',
        name: 'YLG Bullion (96.5%)',
        short: 'YLG',
        buy,
        sell,
        spread: sell - buy,
        updated_at: String(ylgRaw?.update_date || nowIso),
        source_type: 'broker',
      };
    }
    const b99Buy = parseBaht(ylgRaw?.bar99?.tin);
    const b99Sell = parseBaht(ylgRaw?.bar99?.tout);
    if (b99Buy && b99Sell && b99Sell >= b99Buy) {
      out.ylg9999 = { buy: b99Buy, sell: b99Sell };
    }
    const sp = pos(ylgRaw?.spot?.tout) || pos(ylgRaw?.spot?.tin);
    if (sp > 500) out.ylgSpot = sp;
    const fx = pos(ylgRaw?.exchange_sale) || pos(ylgRaw?.exchange_buy);
    if (fx > 20 && fx < 60) out.ylgFx = fx;
  }

  if (gtaRaw?.response?.price?.gold_bar) {
    const bar = gtaRaw.response.price.gold_bar;
    const buy = parseBaht(bar.buy);
    const sell = parseBaht(bar.sell);
    if (buy && sell && sell >= buy) {
      const upd = [gtaRaw.response.date, gtaRaw.response.update_time].filter(Boolean).join(' ') || nowIso;
      out.gta = {
        id: 'gta',
        name: 'สมาคมค้าทองคำ (GTA 96.5%)',
        short: 'สมาคมฯ',
        buy,
        sell,
        spread: sell - buy,
        updated_at: upd,
        source_type: 'association',
      };
    }
  }

  if (out.hsh || out.ylg || out.gta) out.polledAt = nowIso;
  return out;
}

export function useThaiGoldBenchmark(marketState: any, liveSpotIn?: number, usdThbIn?: number): ThaiGoldCtx {
  const [polled, setPolled] = useState<LivePollState>({});
  const [feedBrokers, setFeedBrokers] = useState<any>(null);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      const ms = await loadPublicFeed<any>('market_state.json');
      if (!stop && ms?.thai_gold_brokers) setFeedBrokers(ms.thai_gold_brokers);
    };
    load();
    const off = subscribeFeedChanges((c) => {
      if (c.table === 'market_feeds' && c.key === 'market_state') load();
    });
    return () => {
      stop = true;
      off();
    };
  }, []);

  useEffect(() => {
    let stop = false;
    const run = async () => {
      const res = await pollLiveThaiBrokers();
      if (!stop && res.polledAt) setPolled((prev) => ({ ...prev, ...res }));
    };
    run();
    const id = window.setInterval(run, 30_000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, []);

  return useMemo(() => {
    const srv = marketState?.thai_gold_brokers || marketState?.market_state?.thai_gold_brokers || feedBrokers;
    const srvBrokers: ThaiBrokerQuote[] = Array.isArray(srv?.brokers) ? srv.brokers : [];
    const byId = new Map<string, ThaiBrokerQuote>();
    for (const b of srvBrokers) {
      if (b?.id && b.buy > 0 && b.sell >= b.buy) byId.set(b.id, b);
    }
    if (polled.hsh) byId.set('hsh', polled.hsh);
    if (polled.ylg) byId.set('ylg', polled.ylg);
    if (polled.gta) byId.set('gta', polled.gta);

    // Fallback to GTA from global_macro.thai_gold if brokers map is still empty
    if (!byId.size) {
      const tg = marketState?.global_macro?.thai_gold;
      const buy = parseBaht(tg?.bar_buy);
      const sell = parseBaht(tg?.bar_sell);
      if (buy && sell && sell >= buy) {
        byId.set('gta', {
          id: 'gta',
          name: 'สมาคมค้าทองคำ (GTA 96.5%)',
          short: 'สมาคมฯ',
          buy,
          sell,
          spread: sell - buy,
          updated_at: String(tg?.updated_at || ''),
          source_type: 'association',
        });
      }
    }

    // Order cleanly: HSH -> YLG -> Aurora -> GTA, and filter outliers >5% from reference
    const order = ['hsh', 'ylg', 'aurora', 'gta'];
    const rawList = order.map((k) => byId.get(k)).filter((x): x is ThaiBrokerQuote => Boolean(x));
    const refSell = (byId.get('gta') || byId.get('hsh') || byId.get('ylg') || rawList[0])?.sell || 0;
    const brokers = rawList.filter((b) => !refSell || Math.abs(b.sell - refSell) / refSell <= 0.05);

    const bullionOnly = brokers.filter((b) => b.source_type === 'broker');
    const pool = bullionOnly.length ? bullionOnly : brokers;

    const anchorBuy = pool.length ? Math.round(pool.reduce((s, b) => s + b.buy, 0) / pool.length) : pos(srv?.broker_buy);
    const anchorSell = pool.length ? Math.round(pool.reduce((s, b) => s + b.sell, 0) / pool.length) : pos(srv?.broker_sell);
    const anchorMid = anchorBuy && anchorSell ? Math.round(((anchorBuy + anchorSell) / 2) * 10) / 10 : 0;
    const spread = anchorBuy && anchorSell ? anchorSell - anchorBuy : 0;

    const liveSpot =
      pos(liveSpotIn) ||
      pos(marketState?.market?.price) ||
      pos(marketState?.global_macro?.spot_xau) ||
      pos(polled.ylgSpot) ||
      pos(srv?.spot_ref);
    const usdThb =
      pos(usdThbIn) ||
      pos(marketState?.global_macro?.usdthb) ||
      pos(polled.ylgFx) ||
      pos(srv?.usd_thb_ref);

    const thbPerUsd = usdThb > 20 ? usdThb * OZ_PER_BAHT_965 : 0;
    const theoreticalFair = liveSpot > 500 && thbPerUsd > 0 ? Math.round(liveSpot * thbPerUsd) : pos(srv?.theoretical_fair_thb);
    const basisThb = anchorSell > 0 && theoreticalFair > 0 ? Math.round(anchorSell - theoreticalFair) : 0;
    const ylg9999 = polled.ylg9999 || srv?.ylg_9999 || null;
    const ready = anchorSell > 40000 && liveSpot > 500 && thbPerUsd > 0;

    return {
      ready,
      liveSpot,
      usdThb,
      thbPerUsd,
      anchorBuy,
      anchorSell,
      anchorMid,
      spread,
      theoreticalFair,
      basisThb,
      brokers,
      ylg9999,
      updatedAt: polled.polledAt || String(srv?.updated_at_ict || ''),
      livePolled: Boolean(polled.polledAt),
    };
  }, [marketState, liveSpotIn, usdThbIn, polled, feedBrokers]);
}

/** Calibrated conversion: preserves exact live Thai broker premium/discount at current spot. */
export function usdToThai(usdPrice: number, ctx: ThaiGoldCtx, roundStep = 10): number {
  if (!ctx.ready || !Number.isFinite(usdPrice) || usdPrice <= 0) return NaN;
  const raw = ctx.anchorSell + (usdPrice - ctx.liveSpot) * ctx.thbPerUsd;
  return Math.round(raw / roundStep) * roundStep;
}

/** Convert a USD price move (delta) into Thai baht per 1 baht gold, rounded to 5 baht. */
export function usdDeltaToThai(usdDelta: number, ctx: ThaiGoldCtx): number {
  if (!ctx.ready || !Number.isFinite(usdDelta)) return NaN;
  return Math.round((usdDelta * ctx.thbPerUsd) / 5) * 5;
}

export function fmtThb(v: number): string {
  return Number.isFinite(v) ? Math.round(v).toLocaleString('en-US') : '—';
}

export function fmtThbSigned(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const r = Math.round(v);
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toLocaleString('en-US')}`;
}

export function fmtUsdShort(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const hasDec = Math.abs(v - Math.round(v)) >= 0.05;
  return '$' + v.toLocaleString('en-US', { minimumFractionDigits: hasDec ? 2 : 0, maximumFractionDigits: hasDec ? 2 : 0 });
}

export function formatPricePair(
  usdPrice: number,
  persona: Persona,
  ctx?: ThaiGoldCtx | null,
  roundStep = 10
): { primary: string; secondary: string } {
  if (!Number.isFinite(usdPrice) || usdPrice <= 0) return { primary: '—', secondary: '' };
  const usdStr = fmtUsdShort(usdPrice);
  if (ctx?.ready) {
    const thb = usdToThai(usdPrice, ctx, roundStep);
    const thbStr = `${fmtThb(thb)} บาท`;
    return persona === 'thai' ? { primary: thbStr, secondary: usdStr } : { primary: usdStr, secondary: thbStr };
  }
  return { primary: usdStr, secondary: '' };
}

export function formatZonePair(
  lo: number,
  hi: number,
  persona: Persona,
  ctx?: ThaiGoldCtx | null,
  roundStep = 10
): { primary: string; secondary: string } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { primary: '—', secondary: '' };
  const usdStr = `${fmtUsdShort(lo)} – ${fmtUsdShort(hi)}`;
  if (ctx?.ready) {
    const tLo = usdToThai(lo, ctx, roundStep);
    const tHi = usdToThai(hi, ctx, roundStep);
    const thbStr = `${fmtThb(tLo)} – ${fmtThb(tHi)} บาท`;
    return persona === 'thai' ? { primary: thbStr, secondary: usdStr } : { primary: usdStr, secondary: thbStr };
  }
  return { primary: usdStr, secondary: '' };
}

/**
 * In 'thai' persona, annotate plausible XAU/USD gold levels inside Thai prose
 * (e.g. "$3,670", "3670", "$3,740-$3,760") with calibrated Thai baht equivalents:
 * "58,940 บาท ($3,670)". Safely skips dates, percentages, K/M/B, years, and existing baht prices.
 */
export function annotateThaiText(text: string, persona: Persona, ctx?: ThaiGoldCtx | null): string {
  if (!text || persona !== 'thai' || !ctx?.ready) return text;
  const loBound = ctx.liveSpot * 0.5;
  const hiBound = ctx.liveSpot * 1.6;
  const isPlausibleGold = (n: number, hasDollar: boolean) => {
    if (!Number.isFinite(n) || n < loBound || n > hiBound) return false;
    // Never touch plain calendar years like 2024–2035 unless explicitly prefixed with $
    if (!hasDollar && n >= 2020 && n <= 2035 && Math.abs(n - Math.round(n)) < 1e-6) return false;
    return true;
  };

  // Step 1: Ranges such as $3,740-$3,760 or 3,740–3,760 or 3740 - 3760
  const rangeRe = /(\$)?(\d{1},\d{3}(?:\.\d{1,2})?|\d{4}(?:\.\d{1,2})?)\s*[–—-]\s*(\$)?(\d{1},\d{3}(?:\.\d{1,2})?|\d{4}(?:\.\d{1,2})?)(?!\s*(?:บาท|%|K\b|M\b|B\b|฿))/gi;
  let out = text.replace(rangeRe, (match, d1, n1s, d2, n2s, offset, full) => {
    const before = full.slice(Math.max(0, offset - 8), offset);
    const after = full.slice(offset + match.length, offset + match.length + 8);
    // Skip ISO dates like 2026-12-05 or already parenthesized ($3,740–$3,760)
    if (before.endsWith('(') || /^[-/]\d/.test(after) || /\d[-/]$/.test(before)) return match;
    const n1 = Number(String(n1s).replace(/,/g, ''));
    const n2 = Number(String(n2s).replace(/,/g, ''));
    if (!isPlausibleGold(n1, Boolean(d1)) || !isPlausibleGold(n2, Boolean(d2))) return match;
    const t1 = fmtThb(usdToThai(n1, ctx, 10));
    const t2 = fmtThb(usdToThai(n2, ctx, 10));
    return `${t1}–${t2} บาท (${fmtUsdShort(n1)}–${fmtUsdShort(n2)})`;
  });

  // Step 2: Single gold levels such as $3,670 or 3670 (skip already-annotated parentheticals)
  const singleRe = /(\$)?(\d{1},\d{3}(?:\.\d{1,2})?|\d{4}(?:\.\d{1,2})?)/g;
  out = out.replace(singleRe, (match, dollar, ns, offset, full) => {
    const before = full.slice(Math.max(0, offset - 12), offset);
    const after = full.slice(offset + match.length, offset + match.length + 12);
    // Skip if inside (...) annotation, part of a date/time, percentage, K/M/B, or already baht
    if (
      before.includes('($') && !before.includes(')') ||
      before.endsWith('(') ||
      before.endsWith('–') ||
      before.endsWith('-') ||
      before.endsWith('/') ||
      before.endsWith(':') ||
      /\d$/.test(before) ||
      /^\s*(?:บาท|฿|%|K\b|M\b|B\b|จุด|oz\b)/i.test(after) ||
      /^[-/:]\d/.test(after)
    ) {
      return match;
    }
    const n = Number(String(ns).replace(/,/g, ''));
    if (!isPlausibleGold(n, Boolean(dollar))) return match;
    const thb = fmtThb(usdToThai(n, ctx, 10));
    return `${thb} บาท (${fmtUsdShort(n)})`;
  });

  return out;
}
