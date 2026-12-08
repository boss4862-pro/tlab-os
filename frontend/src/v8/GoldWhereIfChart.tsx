import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Eye, Flame, Layers, Maximize2, Minimize2, RefreshCw, Sparkles } from 'lucide-react';
import { useFeed, type LiquidityPayload, type LiquidityZone } from '../v7/data';
import type { GoldFlowState } from './lib/goldFlow';

interface Props {
  livePrice?: number;
  goldFlow?: GoldFlowState;
}

type Timeframe = '5m' | '15m' | '1h';

interface CandleBar {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  quoteVol: number;
  buyQuoteVol: number;
  deltaUsd: number;
  cumCvd: number;
  buyPct: number;
  posUsd: number | null;
}

interface OverlayLine {
  id: string;
  label: string;
  shortLabel: string;
  price: number;
  low?: number;
  high?: number;
  color: string;
  bg?: string;
  dashed?: boolean;
  kind: 'wall_up' | 'wall_dn' | 'pivot' | 'stop_hunt' | 'poc' | 'va';
}

const num = (v: unknown, def = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
};

async function fetchJson(url: string, ms = 8000): Promise<any> {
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

function fmtCompactUsd(v: number | null | undefined, signed = false): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const sign = signed ? (v > 0 ? '+' : v < 0 ? '−' : '') : v < 0 ? '−' : '';
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${Math.round(abs / 1e3)}K`;
  return `${sign}$${Math.round(abs)}`;
}

function fmtCompactBubble(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e6) return `${v > 0 ? '+' : '−'}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${v > 0 ? '+' : '−'}$${Math.round(abs / 1e3)}K`;
  return `${v > 0 ? '+' : '−'}$${Math.round(abs)}`;
}

function fmtThaiTime(ts: number, tf: Timeframe): string {
  try {
    const d = new Date(ts);
    const fmt = new Intl.DateTimeFormat('th-TH', {
      timeZone: 'Asia/Bangkok',
      day: tf === '1h' ? '2-digit' : undefined,
      month: tf === '1h' ? 'short' : undefined,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return fmt.format(d);
  } catch {
    return '';
  }
}

function computeProfile(bars: CandleBar[]): { poc: number; vah: number; val: number } | null {
  if (bars.length < 4) return null;
  const bins = new Map<number, number>();
  let total = 0;
  for (const b of bars) {
    if (b.high <= 0 || b.low <= 0 || b.quoteVol <= 0) continue;
    const tp = (b.high + b.low + b.close) / 3;
    const key = Math.round(tp);
    bins.set(key, (bins.get(key) || 0) + b.quoteVol);
    total += b.quoteVol;
  }
  if (!bins.size || total <= 0) return null;
  const keys = Array.from(bins.keys()).sort((a, b) => a - b);
  let pocIdx = 0;
  let pocVol = -1;
  for (let i = 0; i < keys.length; i++) {
    const v = bins.get(keys[i]) || 0;
    if (v > pocVol) {
      pocVol = v;
      pocIdx = i;
    }
  }
  let acc = pocVol;
  let loIdx = pocIdx;
  let hiIdx = pocIdx;
  const target = total * 0.7;
  while (acc < target && (loIdx > 0 || hiIdx < keys.length - 1)) {
    const up = hiIdx < keys.length - 1 ? bins.get(keys[hiIdx + 1]) || 0 : -1;
    const dn = loIdx > 0 ? bins.get(keys[loIdx - 1]) || 0 : -1;
    if (up >= dn && hiIdx < keys.length - 1) {
      hiIdx++;
      acc += up;
    } else if (loIdx > 0) {
      loIdx--;
      acc += dn;
    } else {
      break;
    }
  }
  return { poc: keys[pocIdx], vah: keys[hiIdx], val: keys[loIdx] };
}

export const GoldWhereIfChart: React.FC<Props> = ({ livePrice, goldFlow }) => {
  const { data: liq } = useFeed<LiquidityPayload>('liquidity_map.json', 60_000);
  const [tf, setTf] = useState<Timeframe>('15m');
  const [bars, setBars] = useState<CandleBar[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showBubbles, setShowBubbles] = useState(true);
  const [showWalls, setShowWalls] = useState(true);
  const [showProfile, setShowProfile] = useState(true);
  const [fitAllWalls, setFitAllWalls] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);

  const loadChart = useCallback(async (targetTf: Timeframe, silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      const limit = 64;
      const [kData, oiData] = await Promise.all([
        fetchJson(`https://fapi.binance.com/fapi/v1/klines?symbol=XAUUSDT&interval=${targetTf}&limit=${limit}`),
        fetchJson(`https://fapi.binance.com/futures/data/openInterestHist?symbol=XAUUSDT&period=${targetTf}&limit=${limit}`),
      ]);

      if (!Array.isArray(kData) || kData.length < 4) {
        setErrorMsg('เชื่อมต่อฟีดแท่งเทียนสดไม่ได้ชั่วคราว กำลังลองใหม่อัตโนมัติ...');
        return;
      }

      const oiMap = new Map<number, number>();
      if (Array.isArray(oiData)) {
        for (const r of oiData) {
          const t = Math.round(num(r.timestamp));
          const val = num(r.sumOpenInterestValue);
          if (t > 0 && val > 0) oiMap.set(t, val);
        }
      }

      const stepMs = targetTf === '5m' ? 300_000 : targetTf === '15m' ? 900_000 : 3_600_000;
      const oiPoints = Array.from(oiMap.entries()).sort((a, b) => a[0] - b[0]);

      const findNearestOi = (ts: number): number | null => {
        if (oiMap.has(ts)) return oiMap.get(ts)!;
        let best: number | null = null;
        let bestDiff = stepMs * 1.1;
        for (const [ot, ov] of oiPoints) {
          const diff = Math.abs(ot - ts);
          if (diff <= bestDiff) {
            bestDiff = diff;
            best = ov;
          }
        }
        return best;
      };

      let cum = 0;
      const parsed: CandleBar[] = [];
      let lastKnownOi: number | null = null;

      for (const k of kData) {
        if (!Array.isArray(k) || k.length < 11) continue;
        const ts = Math.round(num(k[0]));
        const open = num(k[1]);
        const high = num(k[2]);
        const low = num(k[3]);
        const close = num(k[4]);
        const quoteVol = num(k[7]);
        const buyQuoteVol = num(k[10]);
        if (open <= 0 || close <= 0) continue;
        const deltaUsd = 2 * buyQuoteVol - quoteVol;
        cum += deltaUsd;
        const buyPct = quoteVol > 0 ? (buyQuoteVol / quoteVol) * 100 : 50;
        const matchedOi = findNearestOi(ts);
        if (matchedOi !== null) lastKnownOi = matchedOi;
        parsed.push({
          ts,
          open,
          high,
          low,
          close,
          quoteVol,
          buyQuoteVol,
          deltaUsd,
          cumCvd: cum,
          buyPct,
          posUsd: matchedOi ?? lastKnownOi,
        });
      }

      if (parsed.length >= 4) {
        setBars(parsed);
        setLastSync(Date.now());
        setErrorMsg(null);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    setHoverIdx(null);
    loadChart(tf, false);
    const id = window.setInterval(() => loadChart(tf, true), 15_000);
    return () => window.clearInterval(id);
  }, [tf, loadChart]);

  const profile = useMemo(() => computeProfile(bars), [bars]);

  const latestBar = bars.length ? bars[bars.length - 1] : null;
  const spotNow = latestBar?.close || Number(livePrice) || goldFlow?.data?.consensus?.price || liq?.spot || 0;

  // Build structural overlay lines from liquidity_map.json + visible Volume Profile
  const overlays = useMemo<OverlayLine[]>(() => {
    const out: OverlayLine[] = [];
    const zones: LiquidityZone[] = liq?.zones || [];

    if (showWalls && zones.length) {
      const reversals = zones.filter((z) => z.kind === 'reversal');
      const upper = reversals.filter((z) => z.mid >= spotNow).sort((a, b) => a.mid - b.mid)[0];
      const lower = reversals.filter((z) => z.mid <= spotNow).sort((a, b) => b.mid - a.mid)[0];
      const pivot = zones.find((z) => z.kind === 'pivot');
      const stopHunts = zones.filter((z) => z.kind === 'stop_hunt');

      if (upper) {
        out.push({
          id: upper.id,
          label: `ต้านกำแพงบน ${Math.round(upper.mid)}`,
          shortLabel: `ต้านบน ${Math.round(upper.mid)}`,
          price: upper.mid,
          low: upper.low,
          high: upper.high,
          color: '#fb7185',
          bg: 'rgba(244,63,94,0.12)',
          dashed: true,
          kind: 'wall_up',
        });
      }
      if (lower) {
        out.push({
          id: lower.id,
          label: `รับกำแพงล่าง ${Math.round(lower.mid)}`,
          shortLabel: `รับล่าง ${Math.round(lower.mid)}`,
          price: lower.mid,
          low: lower.low,
          high: lower.high,
          color: '#34d399',
          bg: 'rgba(16,185,129,0.12)',
          dashed: true,
          kind: 'wall_dn',
        });
      }
      if (pivot) {
        out.push({
          id: pivot.id,
          label: `จุดเปลี่ยนเกม ${Math.round(pivot.mid)}`,
          shortLabel: `เปลี่ยนเกม ${Math.round(pivot.mid)}`,
          price: pivot.mid,
          low: pivot.low,
          high: pivot.high,
          color: '#38bdf8',
          bg: 'rgba(56,189,248,0.10)',
          dashed: true,
          kind: 'pivot',
        });
      }
      for (const sh of stopHunts) {
        if (Math.abs(sh.mid - spotNow) <= 65) {
          out.push({
            id: sh.id,
            label: `ดัก SL ${Math.round(sh.mid)}`,
            shortLabel: `ดัก SL ${Math.round(sh.mid)}`,
            price: sh.mid,
            low: sh.low,
            high: sh.high,
            color: '#f59e0b',
            bg: 'rgba(245,158,11,0.07)',
            dashed: true,
            kind: 'stop_hunt',
          });
        }
      }
    }

    if (showProfile && profile) {
      out.push({
        id: 'poc',
        label: `POC ${profile.poc}`,
        shortLabel: `POC ${profile.poc}`,
        price: profile.poc,
        low: profile.val,
        high: profile.vah,
        color: '#f4c152',
        bg: 'rgba(244,193,82,0.06)',
        dashed: false,
        kind: 'poc',
      });
    }

    return out;
  }, [liq, spotNow, showWalls, showProfile, profile]);

  // Bubble stats
  const bubbleStats = useMemo(() => {
    if (!bars.length) return { median: 0, maxAbs: 1, topSet: new Set<number>() };
    const absList = bars.map((b) => Math.abs(b.deltaUsd)).sort((a, b) => a - b);
    const median = absList[Math.floor(absList.length / 2)] || 1;
    const maxAbs = absList[absList.length - 1] || 1;
    const ranked = bars
      .map((b, idx) => ({ idx, abs: Math.abs(b.deltaUsd) }))
      .sort((a, b) => b.abs - a.abs)
      .slice(0, 6);
    const topSet = new Set(ranked.map((r) => r.idx));
    return { median, maxAbs, topSet };
  }, [bars]);

  // SVG Geometry (1000 x 590 coordinate space — crisp on desktop and scales smoothly on mobile)
  const W = 1000;
  const PAD_L = 16;
  const PAD_R = 96;
  const PLOT_W = W - PAD_L - PAD_R;

  const P1_TOP = 16;
  const P1_H = 310;
  const P1_BOT = P1_TOP + P1_H;

  const P2_TOP = P1_BOT + 32;
  const P2_H = 104;
  const P2_BOT = P2_TOP + P2_H;

  const P3_TOP = P2_BOT + 32;
  const P3_H = 84;
  const P3_BOT = P3_TOP + P3_H;

  const TOTAL_H = P3_BOT + 26;

  // Compute Y scale for Main Price Pane
  const { pMin, pMax, visibleOverlays, offscreenAbove, offscreenBelow } = useMemo(() => {
    if (!bars.length) {
      return { pMin: 0, pMax: 1, visibleOverlays: [] as OverlayLine[], offscreenAbove: [] as OverlayLine[], offscreenBelow: [] as OverlayLine[] };
    }
    let lo = Math.min(...bars.map((b) => b.low));
    let hi = Math.max(...bars.map((b) => b.high));
    const candleSpan = Math.max(4, hi - lo);

    if (fitAllWalls) {
      for (const ov of overlays) {
        if (ov.kind === 'wall_up' || ov.kind === 'wall_dn' || ov.kind === 'pivot') {
          lo = Math.min(lo, ov.low ?? ov.price);
          hi = Math.max(hi, ov.high ?? ov.price);
        }
      }
    } else {
      // Include close overlays (within 40% of candle span) so nearby walls appear seamlessly
      const margin = Math.max(12, candleSpan * 0.42);
      for (const ov of overlays) {
        if (ov.price >= lo - margin && ov.price <= hi + margin) {
          lo = Math.min(lo, ov.price);
          hi = Math.max(hi, ov.price);
        }
      }
    }

    const pad = Math.max(2.5, (hi - lo) * 0.08);
    const minVal = lo - pad;
    const maxVal = hi + pad;

    const vis: OverlayLine[] = [];
    const above: OverlayLine[] = [];
    const below: OverlayLine[] = [];
    for (const ov of overlays) {
      if (ov.price > maxVal) above.push(ov);
      else if (ov.price < minVal) below.push(ov);
      else vis.push(ov);
    }
    return { pMin: minVal, pMax: maxVal, visibleOverlays: vis, offscreenAbove: above, offscreenBelow: below };
  }, [bars, overlays, fitAllWalls]);

  // Compute Y scale for CVD Pane
  const cvdBounds = useMemo(() => {
    if (!bars.length) return { cMin: -1, cMax: 1, maxBarDelta: 1 };
    const vals = bars.map((b) => b.cumCvd);
    let cMin = Math.min(0, ...vals);
    let cMax = Math.max(0, ...vals);
    const pad = Math.max(100_000, (cMax - cMin) * 0.14);
    cMin -= pad;
    cMax += pad;
    const maxBarDelta = Math.max(1, ...bars.map((b) => Math.abs(b.deltaUsd)));
    return { cMin, cMax, maxBarDelta };
  }, [bars]);

  // Compute Y scale for Open Interest Pane
  const oiBounds = useMemo(() => {
    const vals = bars.map((b) => b.posUsd).filter((v): v is number => v !== null && v > 0);
    if (vals.length < 2) return null;
    let min = Math.min(...vals);
    let max = Math.max(...vals);
    const span = Math.max(min * 0.002, max - min);
    min -= span * 0.18;
    max += span * 0.18;
    const first = vals[0];
    const last = vals[vals.length - 1];
    const chgPct = first > 0 ? ((last - first) / first) * 100 : 0;
    return { min, max, first, last, chgPct };
  }, [bars]);

  const xOf = (idx: number) => {
    if (bars.length <= 1) return PAD_L + PLOT_W / 2;
    const step = PLOT_W / bars.length;
    return PAD_L + step * idx + step / 2;
  };
  const yPrice = (p: number) => P1_TOP + ((pMax - p) / Math.max(0.01, pMax - pMin)) * P1_H;
  const yCvd = (v: number) => P2_TOP + ((cvdBounds.cMax - v) / Math.max(1, cvdBounds.cMax - cvdBounds.cMin)) * P2_H;
  const yOi = (v: number) => {
    if (!oiBounds) return P3_TOP + P3_H / 2;
    return P3_TOP + ((oiBounds.max - v) / Math.max(1, oiBounds.max - oiBounds.min)) * P3_H;
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current || !bars.length) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    if (relX < PAD_L || relX > W - PAD_R) {
      setHoverIdx(null);
      return;
    }
    const raw = Math.floor(((relX - PAD_L) / PLOT_W) * bars.length);
    const idx = Math.max(0, Math.min(bars.length - 1, raw));
    setHoverIdx(idx);
  };

  const activeBar = hoverIdx !== null && bars[hoverIdx] ? bars[hoverIdx] : latestBar;
  const activeIdx = hoverIdx !== null ? hoverIdx : bars.length - 1;

  // Price grid ticks (5 evenly spaced)
  const priceTicks = useMemo(() => {
    if (pMax <= pMin) return [];
    const out: number[] = [];
    for (let i = 0; i <= 4; i++) {
      out.push(pMin + ((pMax - pMin) * i) / 4);
    }
    return out;
  }, [pMin, pMax]);

  // X time ticks (6 ticks)
  const timeTicks = useMemo(() => {
    if (bars.length < 6) return [];
    const out: number[] = [];
    const step = Math.floor((bars.length - 1) / 5);
    for (let i = 0; i < bars.length; i += Math.max(1, step)) out.push(i);
    if (out[out.length - 1] !== bars.length - 1) out.push(bars.length - 1);
    return out;
  }, [bars.length]);

  // SVG polylines
  const cvdLinePoints = useMemo(() => {
    if (!bars.length) return '';
    return bars.map((b, i) => `${xOf(i).toFixed(1)},${yCvd(b.cumCvd).toFixed(1)}`).join(' ');
  }, [bars, cvdBounds]);

  const oiLinePoints = useMemo(() => {
    if (!bars.length || !oiBounds) return '';
    return bars
      .map((b, i) => (b.posUsd !== null ? `${xOf(i).toFixed(1)},${yOi(b.posUsd).toFixed(1)}` : null))
      .filter(Boolean)
      .join(' ');
  }, [bars, oiBounds]);

  const oiAreaPoints = useMemo(() => {
    if (!oiLinePoints || !bars.length) return '';
    const firstValid = bars.findIndex((b) => b.posUsd !== null);
    let lastValid = -1;
    for (let i = bars.length - 1; i >= 0; i--) {
      if (bars[i].posUsd !== null) {
        lastValid = i;
        break;
      }
    }
    if (firstValid < 0 || lastValid < 0) return '';
    return `${xOf(firstValid).toFixed(1)},${P3_BOT} ${oiLinePoints} ${xOf(lastValid).toFixed(1)},${P3_BOT}`;
  }, [oiLinePoints, bars]);

  const candleW = Math.max(3.2, Math.min(11, (PLOT_W / Math.max(1, bars.length)) * 0.62));
  const liq24 = goldFlow?.data?.liquidations_24h;
  const totalLiq = liq24 ? Math.max(1, liq24.long_usd + liq24.short_usd) : 1;
  const longLiqPct = liq24 ? Math.round((liq24.long_usd / totalLiq) * 100) : 50;
  const shortLiqPct = 100 - longLiqPct;

  const cvdPositive = (latestBar?.cumCvd ?? 0) >= 0;
  const oiUp = (oiBounds?.chgPct ?? 0) >= 0;

  return (
    <section
      className="v8-card stack v9-dark-panel"
      style={{
        gap: 12,
        padding: 16,
        border: '1px solid rgba(56,189,248,0.34)',
        background: 'linear-gradient(180deg, rgba(8,13,26,0.98) 0%, rgba(11,17,32,0.98) 100%)',
      }}
      aria-label="กราฟแท่งเทียนสด ฟองวอลุ่ม เส้นกำแพงสภาพคล่อง CVD และสัญญาคงค้าง"
    >
      {/* Top Header & Controls */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="stack-sm" style={{ gap: 4 }}>
          <div className="v8-row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="of-live-pill"><i />LIVE 24/7</span>
            <span className="mono" style={{ fontSize: 13, fontWeight: 800, color: '#f8fafc' }}>
              XAU/USD (XAUUSDT)
            </span>
            {spotNow > 0 && (
              <span className="mono" style={{ fontSize: 15, fontWeight: 800, color: 'var(--gold)' }}>
                ${spotNow.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            )}
            {lastSync && (
              <span className="v8-muted" style={{ fontSize: 11 }}>
                อัปเดต {fmtThaiTime(lastSync, '15m')} น.
              </span>
            )}
          </div>
          <h3 style={{ margin: 0, fontSize: 17 }}>
            กราฟสดครบชุด: แท่งเทียน + ฟองวอลุ่ม + เส้นกำแพง + CVD + สัญญาคงค้าง
          </h3>
        </div>

        {/* Timeframe & Layer Toggles */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <div
            style={{
              display: 'inline-flex',
              padding: 3,
              borderRadius: 9,
              background: 'rgba(15,23,42,0.9)',
              border: '1px solid rgba(148,163,184,0.22)',
              gap: 2,
            }}
          >
            {(['5m', '15m', '1h'] as Timeframe[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setTf(item)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 700,
                  background: tf === item ? 'rgba(244,193,82,0.22)' : 'transparent',
                  color: tf === item ? '#f4c152' : '#94a3b8',
                }}
              >
                {item}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`v8-btn sm ${showBubbles ? 'primary' : 'ghost'}`}
            onClick={() => setShowBubbles((v) => !v)}
            title="เปิด/ปิดฟองวอลุ่มแรงเคาะซื้อ-ขายบนแท่งเทียน"
          >
            <Flame size={12} /> ฟองวอลุ่ม
          </button>
          <button
            type="button"
            className={`v8-btn sm ${showWalls ? 'primary' : 'ghost'}`}
            onClick={() => setShowWalls((v) => !v)}
            title="เปิด/ปิดเส้นกำแพงสภาพคล่องและจุดเปลี่ยนเกม"
          >
            <Layers size={12} /> เส้นกำแพง
          </button>
          <button
            type="button"
            className={`v8-btn sm ${showProfile ? 'primary' : 'ghost'}`}
            onClick={() => setShowProfile((v) => !v)}
            title="เปิด/ปิดเส้น POC และกรอบ Value Area"
          >
            <Eye size={12} /> POC/VA
          </button>
          <button
            type="button"
            className={`v8-btn sm ${fitAllWalls ? 'primary' : 'ghost'}`}
            onClick={() => setFitAllWalls((v) => !v)}
            title="สลับระหว่างซูมแท่งเทียนกับขยายให้เห็นเส้นกำแพงทั้งหมด"
          >
            {fitAllWalls ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            {fitAllWalls ? 'ซูมแท่งเทียน' : 'เห็นทุกกำแพง'}
          </button>
          <button
            type="button"
            className="v8-btn sm ghost"
            onClick={() => loadChart(tf, true)}
            disabled={refreshing}
            title="ดึงข้อมูลแท่งเทียนสดใหม่ทันที"
          >
            <RefreshCw size={12} className={refreshing ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {/* Live Crosshair / Active Bar Inspector Strip */}
      {activeBar && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '6px 14px',
            alignItems: 'center',
            padding: '8px 12px',
            borderRadius: 10,
            background: 'rgba(15,23,42,0.86)',
            border: '1px solid rgba(148,163,184,0.18)',
            fontSize: 12,
          }}
          className="mono"
        >
          <span style={{ color: '#94a3b8' }}>
            {hoverIdx !== null ? 'แท่งที่ชี้' : 'แท่งล่าสุด'} <b style={{ color: '#e2e8f0' }}>{fmtThaiTime(activeBar.ts, tf)}</b>
          </span>
          <span>
            O <b>{activeBar.open.toFixed(1)}</b> · H <b style={{ color: '#34d399' }}>{activeBar.high.toFixed(1)}</b> · L <b style={{ color: '#fb7185' }}>{activeBar.low.toFixed(1)}</b> · C <b>{activeBar.close.toFixed(1)}</b>
          </span>
          <span>
            Delta แท่ง:{' '}
            <b style={{ color: activeBar.deltaUsd >= 0 ? '#34d399' : '#fb7185' }}>
              {fmtCompactUsd(activeBar.deltaUsd, true)}
            </b>{' '}
            <span className="v8-muted">(ซื้อ {activeBar.buyPct.toFixed(0)}%)</span>
          </span>
          <span>
            CVD สะสม:{' '}
            <b style={{ color: activeBar.cumCvd >= 0 ? '#38bdf8' : '#fb7185' }}>
              {fmtCompactUsd(activeBar.cumCvd, true)}
            </b>
          </span>
          {activeBar.posUsd !== null && (
            <span>
              สัญญาคงค้าง: <b style={{ color: '#f4c152' }}>{fmtCompactUsd(activeBar.posUsd)}</b>
            </span>
          )}
        </div>
      )}

      {/* Off-screen Nearest Wall Indicators (when zoomed into candles) */}
      {(offscreenAbove.length > 0 || offscreenBelow.length > 0) && !fitAllWalls && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11.5 }} className="mono">
          {offscreenAbove.map((ov) => (
            <button
              key={ov.id}
              type="button"
              onClick={() => setFitAllWalls(true)}
              style={{
                padding: '3px 8px',
                borderRadius: 99,
                border: `1px solid ${ov.color}66`,
                background: `${ov.color}18`,
                color: ov.color,
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              ▲ {ov.label} (+${Math.abs(ov.price - spotNow).toFixed(0)}) · กดขยายดูบนกราฟ
            </button>
          ))}
          {offscreenBelow.map((ov) => (
            <button
              key={ov.id}
              type="button"
              onClick={() => setFitAllWalls(true)}
              style={{
                padding: '3px 8px',
                borderRadius: 99,
                border: `1px solid ${ov.color}66`,
                background: `${ov.color}18`,
                color: ov.color,
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              ▼ {ov.label} (−${Math.abs(ov.price - spotNow).toFixed(0)}) · กดขยายดูบนกราฟ
            </button>
          ))}
        </div>
      )}

      {/* Main Synchronized 3-Pane SVG Chart */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          borderRadius: 12,
          overflow: 'hidden',
          border: '1px solid rgba(148,163,184,0.18)',
          background: '#060a14',
        }}
      >
        {loading && !bars.length ? (
          <div style={{ padding: '72px 20px', textAlign: 'center' }} className="v8-muted">
            กำลังโหลดกราฟแท่งเทียนสด + ฟองวอลุ่ม + CVD + สัญญาคงค้าง ({tf})...
          </div>
        ) : errorMsg && !bars.length ? (
          <div style={{ padding: '48px 20px', textAlign: 'center', color: '#fb7185' }}>{errorMsg}</div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${TOTAL_H}`}
            style={{ width: '100%', height: 'auto', display: 'block', touchAction: 'pan-y', userSelect: 'none' }}
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerMove}
            onPointerLeave={() => setHoverIdx(null)}
            role="img"
            aria-label="กราฟแท่งเทียนทองคำสดพร้อมฟองวอลุ่ม เส้นกำแพงสภาพคล่อง กราฟ CVD และกราฟสัญญาคงค้าง"
          >
            <defs>
              <linearGradient id="oiAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f4c152" stopOpacity="0.30" />
                <stop offset="100%" stopColor="#f4c152" stopOpacity="0.02" />
              </linearGradient>
              <radialGradient id="bubBuy" cx="35%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#6ee7b7" stopOpacity="0.58" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.16" />
              </radialGradient>
              <radialGradient id="bubSell" cx="35%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#fda4af" stopOpacity="0.58" />
                <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.16" />
              </radialGradient>
            </defs>

            {/* Pane Backgrounds */}
            <rect x={PAD_L} y={P1_TOP} width={PLOT_W} height={P1_H} fill="#080e1c" rx="6" />
            <rect x={PAD_L} y={P2_TOP} width={PLOT_W} height={P2_H} fill="#080e1c" rx="6" />
            <rect x={PAD_L} y={P3_TOP} width={PLOT_W} height={P3_H} fill="#080e1c" rx="6" />

            {/* Pane 1 Price Gridlines & Right Axis Labels (auto-hide tick labels that collide with wall/live pills) */}
            {priceTicks.map((tick, idx) => {
              const y = yPrice(tick);
              const liveY = latestBar ? Math.max(P1_TOP + 8, Math.min(P1_BOT - 8, yPrice(latestBar.close))) : -999;
              const collides =
                Math.abs(y - liveY) < 15 ||
                visibleOverlays.some((ov) => Math.abs(y - yPrice(ov.price)) < 15);
              return (
                <g key={idx}>
                  <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="rgba(148,163,184,0.10)" strokeWidth="1" />
                  {!collides && (
                    <text x={W - PAD_R + 8} y={y + 4} fill="#94a3b8" fontSize="11" fontFamily="monospace">
                      {tick.toFixed(1)}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Pane 1 Value Area Shading (VAH - VAL) */}
            {showProfile && profile && (
              (() => {
                const yHi = Math.max(P1_TOP, Math.min(P1_BOT, yPrice(profile.vah)));
                const yLo = Math.max(P1_TOP, Math.min(P1_BOT, yPrice(profile.val)));
                const h = Math.max(2, yLo - yHi);
                return (
                  <rect
                    x={PAD_L}
                    y={yHi}
                    width={PLOT_W}
                    height={h}
                    fill="rgba(244,193,82,0.06)"
                  />
                );
              })()
            )}

            {/* Pane 1 Structural Liquidity Walls & POC (lines & zone bands under candles) */}
            {visibleOverlays.map((ov) => {
              const y = yPrice(ov.price);
              const bandTop = ov.high !== undefined ? Math.max(P1_TOP, Math.min(P1_BOT, yPrice(ov.high))) : y - 3;
              const bandBot = ov.low !== undefined ? Math.max(P1_TOP, Math.min(P1_BOT, yPrice(ov.low))) : y + 3;
              const bandH = Math.max(4, bandBot - bandTop);
              const liveY = latestBar ? Math.max(P1_TOP + 8, Math.min(P1_BOT - 8, yPrice(latestBar.close))) : -999;
              const hideRightPill = Math.abs(y - liveY) < 16;
              return (
                <g key={ov.id}>
                  {ov.bg && ov.kind !== 'poc' && (
                    <rect x={PAD_L} y={bandTop} width={PLOT_W} height={bandH} fill={ov.bg} />
                  )}
                  <line
                    x1={PAD_L}
                    y1={y}
                    x2={W - PAD_R}
                    y2={y}
                    stroke={ov.color}
                    strokeWidth={ov.kind === 'poc' ? 1.5 : 1.7}
                    strokeDasharray={ov.dashed ? '6 4' : '3 3'}
                    opacity="0.92"
                  />
                  {!hideRightPill && (
                    <>
                      <rect x={W - PAD_R + 2} y={y - 9} width={78} height={18} rx="4" fill="#0b1222" stroke={ov.color} strokeWidth="0.9" />
                      <text x={W - PAD_R + 8} y={y + 4} fill={ov.color} fontSize="10.5" fontWeight="700" fontFamily="monospace">
                        {ov.price.toFixed(0)}
                      </text>
                    </>
                  )}
                </g>
              );
            })}

            {/* Pane 1 Candlesticks */}
            {bars.map((b, i) => {
              const cx = xOf(i);
              const up = b.close >= b.open;
              const col = up ? '#22c55e' : '#f43f5e';
              const yHi = yPrice(b.high);
              const yLo = yPrice(b.low);
              const yTop = yPrice(Math.max(b.open, b.close));
              const yBot = yPrice(Math.min(b.open, b.close));
              const bodyH = Math.max(1.5, yBot - yTop);
              const isActive = i === activeIdx;
              return (
                <g key={b.ts} opacity={hoverIdx !== null && !isActive ? 0.68 : 1}>
                  <line x1={cx} y1={yHi} x2={cx} y2={yLo} stroke={col} strokeWidth={isActive ? 1.8 : 1.25} />
                  <rect
                    x={cx - candleW / 2}
                    y={yTop}
                    width={candleW}
                    height={bodyH}
                    fill={up ? '#16a34a' : '#e11d48'}
                    stroke={isActive ? '#f8fafc' : col}
                    strokeWidth={isActive ? 1.1 : 0.6}
                    rx="1"
                  />
                </g>
              );
            })}

            {/* Pane 1 Volume Bubbles Overlay */}
            {showBubbles &&
              bars.map((b, i) => {
                const abs = Math.abs(b.deltaUsd);
                if (abs < bubbleStats.median * 1.1) return null;
                const cx = xOf(i);
                const cy = yPrice((b.high + b.low + b.close) / 3);
                const ratio = Math.min(1, abs / bubbleStats.maxAbs);
                const r = 5.5 + Math.sqrt(ratio) * 16.5;
                const buy = b.deltaUsd >= 0;
                const showLabel = bubbleStats.topSet.has(i) && r >= 12;
                return (
                  <g key={`bub-${b.ts}`} style={{ pointerEvents: 'none' }}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={r}
                      fill={buy ? 'url(#bubBuy)' : 'url(#bubSell)'}
                      stroke={buy ? '#34d399' : '#fb7185'}
                      strokeWidth="1.2"
                      opacity="0.92"
                    />
                    {showLabel && (
                      <text
                        x={cx}
                        y={cy + 3.5}
                        textAnchor="middle"
                        fill="#f8fafc"
                        fontSize="9.5"
                        fontWeight="800"
                        fontFamily="monospace"
                        style={{ textShadow: '0 1px 3px rgba(0,0,0,0.9)' }}
                      >
                        {fmtCompactBubble(b.deltaUsd)}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Pane 1 Wall Label Chips (rendered above candles/bubbles, auto-placed away from left-edge candles) */}
            {visibleOverlays.map((ov) => {
              const y = yPrice(ov.price);
              const tagW = Math.max(84, ov.shortLabel.length * 6.8 + 16);
              const leftBusy = bars.slice(0, 7).some((b) => Math.abs(yPrice(b.close) - y) < 24 || Math.abs(yPrice(b.high) - y) < 18);
              const tagX = leftBusy ? W - PAD_R - tagW - 8 : PAD_L + 6;
              return (
                <g key={`lbl-${ov.id}`} style={{ pointerEvents: 'none' }}>
                  <rect
                    x={tagX}
                    y={y - 10}
                    width={tagW}
                    height={18}
                    rx="4"
                    fill="rgba(6,10,20,0.92)"
                    stroke={ov.color}
                    strokeWidth="1"
                  />
                  <text x={tagX + 8} y={y + 2.5} fill={ov.color} fontSize="10.5" fontWeight="700">
                    {ov.shortLabel}
                  </text>
                </g>
              );
            })}

            {/* Pane 1 Live Spot Price Line + Pill */}
            {latestBar && (
              (() => {
                const y = Math.max(P1_TOP + 8, Math.min(P1_BOT - 8, yPrice(latestBar.close)));
                return (
                  <g>
                    <line
                      x1={PAD_L}
                      y1={y}
                      x2={W - PAD_R}
                      y2={y}
                      stroke="#f4c152"
                      strokeWidth="1.1"
                      strokeDasharray="2 3"
                      opacity="0.85"
                    />
                    <rect x={W - PAD_R + 2} y={y - 10} width={88} height={20} rx="4" fill="#f4c152" />
                    <text x={W - PAD_R + 8} y={y + 4} fill="#090d18" fontSize="11" fontWeight="800" fontFamily="monospace">
                      {latestBar.close.toFixed(2)}
                    </text>
                  </g>
                );
              })()
            )}

            {/* Pane 2 Header — CVD */}
            <text x={PAD_L + 4} y={P2_TOP - 10} fill="#cbd5e1" fontSize="11.5" fontWeight="700">
              2. CVD สด (แรงเคาะซื้อลบขายสะสม · อ่านแรงเงินแทน Net Drift)
            </text>
            <text
              x={W - PAD_R}
              y={P2_TOP - 10}
              textAnchor="end"
              fill={cvdPositive ? '#38bdf8' : '#fb7185'}
              fontSize="11.5"
              fontWeight="800"
              fontFamily="monospace"
            >
              CVD รวม {bars.length} แท่ง: {fmtCompactUsd(latestBar?.cumCvd, true)}
            </text>

            {/* Pane 2 Zero Line + Per-Bar Delta Histogram + Cumulative CVD Curve */}
            {(() => {
              const y0 = yCvd(0);
              const midY = P2_TOP + P2_H / 2;
              const halfH = P2_H * 0.42;
              return (
                <g>
                  <line x1={PAD_L} y1={y0} x2={W - PAD_R} y2={y0} stroke="rgba(148,163,184,0.28)" strokeDasharray="4 3" />
                  <text x={W - PAD_R + 8} y={y0 + 3.5} fill="#64748b" fontSize="10" fontFamily="monospace">
                    $0
                  </text>
                  {bars.map((b, i) => {
                    const cx = xOf(i);
                    const h = (Math.abs(b.deltaUsd) / cvdBounds.maxBarDelta) * halfH;
                    const up = b.deltaUsd >= 0;
                    return (
                      <rect
                        key={`d-${b.ts}`}
                        x={cx - candleW / 2}
                        y={up ? midY - h : midY}
                        width={candleW}
                        height={Math.max(1, h)}
                        fill={up ? 'rgba(34,197,94,0.45)' : 'rgba(244,63,94,0.45)'}
                        rx="1"
                      />
                    );
                  })}
                  <polyline
                    points={cvdLinePoints}
                    fill="none"
                    stroke={cvdPositive ? '#38bdf8' : '#fb7185'}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                  />
                  {latestBar && (
                    <>
                      <circle cx={xOf(bars.length - 1)} cy={yCvd(latestBar.cumCvd)} r="3.5" fill={cvdPositive ? '#38bdf8' : '#fb7185'} />
                      <text
                        x={W - PAD_R + 8}
                        y={Math.max(P2_TOP + 12, Math.min(P2_BOT - 4, yCvd(latestBar.cumCvd) + 4))}
                        fill={cvdPositive ? '#38bdf8' : '#fb7185'}
                        fontSize="10.5"
                        fontWeight="800"
                        fontFamily="monospace"
                      >
                        {fmtCompactUsd(latestBar.cumCvd, true)}
                      </text>
                    </>
                  )}
                </g>
              );
            })()}

            {/* Pane 3 Header — Open Interest */}
            <text x={PAD_L + 4} y={P3_TOP - 10} fill="#cbd5e1" fontSize="11.5" fontWeight="700">
              3. สัญญาคงค้างสด (เม็ดเงินใหม่ไหลเข้าหรือปิดหนีตอนชนกำแพง)
            </text>
            {oiBounds && (
              <text
                x={W - PAD_R}
                y={P3_TOP - 10}
                textAnchor="end"
                fill={oiUp ? '#34d399' : '#fb7185'}
                fontSize="11.5"
                fontWeight="800"
                fontFamily="monospace"
              >
                {fmtCompactUsd(oiBounds.last)} ({oiUp ? '+' : ''}{oiBounds.chgPct.toFixed(2)}%)
              </text>
            )}

            {/* Pane 3 Area + Line */}
            {oiBounds ? (
              <g>
                <polygon points={oiAreaPoints} fill="url(#oiAreaGrad)" />
                <polyline points={oiLinePoints} fill="none" stroke="#f4c152" strokeWidth="2" strokeLinejoin="round" />
                <text x={W - PAD_R + 8} y={P3_TOP + 14} fill="#94a3b8" fontSize="10" fontFamily="monospace">
                  {fmtCompactUsd(oiBounds.max)}
                </text>
                <text x={W - PAD_R + 8} y={P3_BOT - 4} fill="#94a3b8" fontSize="10" fontFamily="monospace">
                  {fmtCompactUsd(oiBounds.min)}
                </text>
              </g>
            ) : (
              <text x={PAD_L + PLOT_W / 2} y={P3_TOP + P3_H / 2 + 4} textAnchor="middle" fill="#64748b" fontSize="12">
                กำลังซิงก์ข้อมูลสัญญาคงค้างรายแท่ง...
              </text>
            )}

            {/* X-Axis Time Labels */}
            {timeTicks.map((idx) => (
              <text
                key={`t-${idx}`}
                x={xOf(idx)}
                y={TOTAL_H - 8}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="10.5"
                fontFamily="monospace"
              >
                {fmtThaiTime(bars[idx].ts, tf)}
              </text>
            ))}

            {/* Synchronized Vertical Crosshair */}
            {hoverIdx !== null && bars[hoverIdx] && (
              <line
                x1={xOf(hoverIdx)}
                y1={P1_TOP}
                x2={xOf(hoverIdx)}
                y2={P3_BOT}
                stroke="rgba(248,250,252,0.45)"
                strokeWidth="1"
                strokeDasharray="3 3"
                style={{ pointerEvents: 'none' }}
              />
            )}
          </svg>
        )}
      </div>

      {/* Pane 4 Compact Strip — 24h Liquidations + Instant Visual Reading Key */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
        {/* Liquidations 24h */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            background: 'rgba(15,23,42,0.72)',
            border: '1px solid rgba(148,163,184,0.18)',
          }}
          className="stack-sm"
        >
          <div className="v8-row between" style={{ fontSize: 12 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
              <Activity size={13} style={{ color: '#fb7185' }} /> ยอดบังคับปิด 24 ชม. (Liquidations)
            </span>
            <span className="mono" style={{ fontSize: 11.5, color: '#cbd5e1' }}>
              รวม {fmtCompactUsd(liq24?.total_usd ?? 0)}
            </span>
          </div>
          <div
            style={{
              height: 8,
              borderRadius: 99,
              overflow: 'hidden',
              display: 'flex',
              background: 'rgba(148,163,184,0.15)',
            }}
          >
            <div style={{ width: `${longLiqPct}%`, background: '#f43f5e' }} />
            <div style={{ width: `${shortLiqPct}%`, background: '#22c55e' }} />
          </div>
          <div className="v8-row between mono" style={{ fontSize: 11 }}>
            <span style={{ color: '#fb7185' }}>
              ฝั่งซื้อโดนล้าง {fmtCompactUsd(liq24?.long_usd ?? 0)} ({longLiqPct}%)
            </span>
            <span style={{ color: '#34d399' }}>
              ฝั่งขายโดนล้าง {fmtCompactUsd(liq24?.short_usd ?? 0)} ({shortLiqPct}%)
            </span>
          </div>
        </div>

        {/* 5-Second Chart Legend */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            background: 'rgba(15,23,42,0.72)',
            border: '1px solid rgba(244,193,82,0.22)',
            fontSize: 11.8,
            lineHeight: 1.55,
          }}
          className="stack-sm"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#f4c152' }}>
            <Sparkles size={13} /> วิธีอ่านกราฟนี้ใน 5 วิ (ครบ WHERE + IF)
          </div>
          <div className="v8-muted">
            <b style={{ color: '#34d399' }}>● ฟองเขียวใหญ่</b> = แรงเคาะซื้อจริงเข้าชนโซน ·{' '}
            <b style={{ color: '#fb7185' }}>● ฟองแดงใหญ่</b> = แรงเคาะขายกดทับ ·{' '}
            <b style={{ color: '#38bdf8' }}>เส้น CVD พุ่ง + สัญญาคงค้างเพิ่ม</b> ที่แนวรับ = มีลุ้นรับอยู่ (Grade A) ·{' '}
            <b style={{ color: '#fb7185' }}>CVD ดิ่ง + ฟองแดง</b> = ห้ามรับมีด
          </div>
        </div>
      </div>
    </section>
  );
};
