import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type UTCTimestamp,
} from 'lightweight-charts';
import { apiPost } from '../api';
import { getActiveFirewallConfig } from '../cloudFallback';
import {
  analyzeElliottWave,
  computeTechnicalIndicators,
  computeVolumeProfile,
  detectChartStructureOverlay,
  detectMomentumCandlesDetailed,
} from '../tlabAnalytics';
import { useAuth } from '../auth';
import { buildTlabV308Strategies, pushPlanToAppsScript } from '../tlabStrategies';

interface Props {
  termData: any;
  livePrice?: number;
  liveQuote?: any;
  theme: 'light' | 'dark';
  symbol: string;
  timeframe: string;
  initialSubtab?: string;
  onSymbolChange: (s: string) => void;
  onTimeframeChange: (tf: string) => void;
}

const SUBTABS = [
  { id: 'v308', label: 'กลยุทธ์ TLaB v3.08' },
  { id: 'overview', label: 'ภาพรวม & Checklist' },
  { id: 'reversal', label: 'โซนกลับตัว AI' },
  { id: 'chart', label: 'กราฟ & เทคนิค' },
  { id: 'structure', label: 'โครงสร้าง & เทรนด์' },
  { id: 'liquidity', label: 'สภาพคล่อง' },
  { id: 'vwap', label: 'วอลุ่ม & VWAP' },
  { id: 'levels', label: 'ระดับราคา' },
  { id: 'patterns', label: 'รูปแบบกราฟ 25 แบบ' },
];

// Clean schematic SVG generator for each of the 25 classic chart patterns (matching image_7.png!)
function PatternSvg({ nameEn, category }: { nameEn: string; category: string }) {
  const n = nameEn.toLowerCase();
  const arrowCol =
    n.includes('inverse') || n.includes('bottom') || n.includes('ascending') || n.includes('falling wedge') || n.includes('bull') || n.includes('cup')
      ? '#10b981'
      : category === 'bilateral'
        ? '#7c6cf6'
        : '#ef4444';

  let path = 'M15,72 L40,36 L65,58 L95,20 L125,58 L150,36 L172,72';
  let neck = 'M25,62 L175,62';
  let arrow = 'M164,62 L188,82';

  if (n.includes('inverse head')) {
    path = 'M15,24 L40,58 L65,38 L95,78 L125,38 L150,58 L172,24';
    neck = 'M25,38 L175,38';
    arrow = 'M165,36 L190,14';
  } else if (n.includes('double top')) {
    path = 'M18,78 L52,24 L94,62 L134,24 L165,68';
    neck = 'M42,62 L175,62';
    arrow = 'M160,62 L186,84';
  } else if (n.includes('double bottom')) {
    path = 'M18,22 L52,76 L94,38 L134,76 L165,32';
    neck = 'M42,38 L175,38';
    arrow = 'M160,38 L186,14';
  } else if (n.includes('triple top')) {
    path = 'M16,78 L42,26 L68,60 L96,26 L124,60 L150,26 L172,66';
    neck = 'M35,60 L178,60';
    arrow = 'M165,60 L190,82';
  } else if (n.includes('triple bottom')) {
    path = 'M16,22 L42,74 L68,40 L96,74 L124,40 L150,74 L172,34';
    neck = 'M35,40 L178,40';
    arrow = 'M165,40 L190,16';
  } else if (n.includes('ascending triangle')) {
    path = 'M18,78 L46,32 L72,64 L102,32 L128,50 L154,32 L174,22';
    neck = 'M36,32 L176,32';
    arrow = 'M158,32 L188,12';
  } else if (n.includes('descending triangle')) {
    path = 'M18,22 L46,68 L72,36 L102,68 L128,50 L154,68 L174,78';
    neck = 'M36,68 L176,68';
    arrow = 'M158,68 L188,88';
  } else if (n.includes('symmetrical') || n.includes('pennant')) {
    path = 'M18,74 L48,22 L76,66 L106,32 L134,56 L158,42';
    neck = 'M36,24 L174,46 M36,70 L174,46';
    arrow = arrowCol === '#ef4444' ? 'M158,48 L188,72' : 'M158,42 L188,18';
  } else if (n.includes('rising wedge') || n.includes('ascending channel')) {
    path = 'M18,78 L44,50 L62,64 L94,38 L114,52 L148,24 L166,46';
    neck = 'M24,54 L166,20 M24,78 L166,44';
    arrow = n.includes('wedge') ? 'M158,44 L186,82' : 'M154,28 L186,12';
  } else if (n.includes('falling wedge') || n.includes('descending channel')) {
    path = 'M18,22 L44,52 L62,36 L94,64 L114,48 L148,74 L166,52';
    neck = 'M24,22 L166,54 M24,48 L166,78';
    arrow = n.includes('wedge') ? 'M158,52 L186,16' : 'M154,70 L186,86';
  } else if (n.includes('flag')) {
    const bull = n.includes('bull');
    path = bull ? 'M20,82 L58,24 L82,42 L106,28 L130,48 L156,34' : 'M20,18 L58,76 L82,58 L106,72 L130,52 L156,66';
    neck = bull ? 'M54,22 L160,34 M54,44 L160,56' : 'M54,56 L160,44 M54,78 L160,66';
    arrow = bull ? 'M156,34 L188,14' : 'M156,66 L188,86';
  } else if (n.includes('cup') || n.includes('rounding bottom')) {
    path = 'M18,30 Q 82,92 142,30 L158,44 L174,30';
    neck = 'M18,30 L182,30';
    arrow = 'M172,30 L192,12';
  } else if (n.includes('rounding top')) {
    path = 'M18,70 Q 95,8 168,70';
    neck = 'M18,70 L182,70';
    arrow = 'M168,70 L190,88';
  } else if (n.includes('rectangle')) {
    path = 'M18,64 L44,34 L72,64 L102,34 L132,64 L158,34';
    neck = 'M26,34 L172,34 M26,64 L172,64';
    arrow = n.includes('bull') ? 'M158,34 L188,14' : 'M158,64 L188,86';
  }

  return (
    <svg viewBox="0 0 205 98" style={{ width: '100%', height: 92, background: 'var(--surface-2)', borderRadius: 12 }}>
      <path d={neck} fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="4 4" />
      <path d={path} fill="none" stroke="var(--fg)" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d={arrow} fill="none" stroke={arrowCol} strokeWidth="2.8" strokeLinecap="round" />
      <circle cx={arrow.split(' ')[1]?.split(',')[0] || 186} cy={arrow.split(' ')[1]?.split(',')[1] || 20} r="3.2" fill={arrowCol} />
    </svg>
  );
}

export const GoldAnalysisPage: React.FC<Props> = ({
  termData,
  livePrice,
  liveQuote,
  theme,
  symbol,
  timeframe,
  initialSubtab = 'overview',
  onSymbolChange,
  onTimeframeChange,
}) => {
  const { isAdmin } = useAuth();
  const [subtab, setSubtab] = useState(initialSubtab);
  const [patFilter, setPatFilter] = useState<'all' | 'reversal' | 'continuation' | 'bilateral' | 'live'>('all');
  const [overlays, setOverlays] = useState({
    ema: true,
    obFvg: true,
    bslSsl: true,
    bos: true,
    session: true,
    weekly: false,
    patterns: true,
  });
  const [simTilt, setSimTilt] = useState(false);
  const [queueResp, setQueueResp] = useState<any>(null);
  const [copiedTicket, setCopiedTicket] = useState(false);
  const [tgStatus, setTgStatus] = useState<string>('');

  const mainChartRef = useRef<HTMLDivElement | null>(null);
  const mainChartApiRef = useRef<any>(null);
  const mainSeriesRef = useRef<any>(null);
  const mainLastBarRef = useRef<any>(null);
  const rsiChartRef = useRef<HTMLDivElement | null>(null);
  const macdChartRef = useRef<HTMLDivElement | null>(null);

  const techIndicators = useMemo(
    () => computeTechnicalIndicators(termData?.market?.candles || []),
    [termData?.market?.candles]
  );
  const structureOverlay = useMemo(
    () => detectChartStructureOverlay(termData?.market?.candles || []),
    [termData?.market?.candles]
  );
  const elliottWave = useMemo(
    () => analyzeElliottWave(termData?.market?.candles || []),
    [termData?.market?.candles]
  );
  const momentumDetail = useMemo(
    () => detectMomentumCandlesDetailed(termData?.market?.candles || []),
    [termData?.market?.candles]
  );

  useEffect(() => {
    setSubtab(initialSubtab);
  }, [initialSubtab]);

  // Mount Real TradingView Candlestick + BOS/CHoCH/Sweep Markers + Diagonal Channel + Synced RSI & MACD (Screen 3)
  useEffect(() => {
    if (subtab !== 'chart' || !termData?.market?.candles?.length) return;
    const el = mainChartRef.current;
    const elRsi = rsiChartRef.current;
    const elMacd = macdChartRef.current;
    if (!el || !elRsi || !elMacd) return;

    const isDark = theme === 'dark';
    const bg = isDark ? '#111724' : '#ffffff';
    const text = isDark ? '#94a3b8' : '#64748b';
    const grid = isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.05)';
    const border = isDark ? '#232d42' : '#eaedf4';

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 380,
      layout: { background: { type: ColorType.Solid, color: bg }, textColor: text, fontFamily: "'JetBrains Mono', monospace", fontSize: 11 },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderColor: border },
      timeScale: { borderColor: border, timeVisible: true },
    });
    mainChartApiRef.current = chart;

    const cs = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#ef4444',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#ef4444',
    });
    const formatted = termData.market.candles.map((c: any) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    cs.setData(formatted);
    mainSeriesRef.current = cs;
    mainLastBarRef.current = { ...formatted[formatted.length - 1] };

    if (overlays.ema && termData.smc?.series) {
      const e20 = chart.addSeries(LineSeries, { color: '#d97706', lineWidth: 1, title: 'EMA20' });
      e20.setData(termData.smc.series.ema20.map((d: any) => ({ time: d.time as UTCTimestamp, value: d.value })));
      const e50 = chart.addSeries(LineSeries, { color: '#4f46e5', lineWidth: 1, title: 'EMA50' });
      e50.setData(termData.smc.series.ema50.map((d: any) => ({ time: d.time as UTCTimestamp, value: d.value })));
      if (termData.smc.series.ema200) {
        const e200 = chart.addSeries(LineSeries, { color: '#0ea5e9', lineWidth: 1, title: 'EMA200' });
        e200.setData(termData.smc.series.ema200.map((d: any) => ({ time: d.time as UTCTimestamp, value: d.value })));
      }
    }

    // BOS / CHoCH + BSL/SSL Liquidity Sweep markers directly on candlesticks
    const allMarkers: any[] = [];
    if (overlays.bos) allMarkers.push(...structureOverlay.bosMarkers);
    if (overlays.bslSsl) allMarkers.push(...structureOverlay.sweepMarkers);
    if (allMarkers.length > 0) {
      allMarkers.sort((a, b) => a.time - b.time);
      try {
        createSeriesMarkers(
          cs,
          allMarkers.map((m) => ({ ...m, time: m.time as UTCTimestamp }))
        );
      } catch {
        // ignore marker plugin edge cases
      }
    }

    if (overlays.bslSsl && termData.smc?.smc) {
      cs.createPriceLine({ price: termData.smc.smc.bsl, color: '#3b82f6', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'BSL' });
      cs.createPriceLine({ price: termData.smc.smc.ssl, color: '#ef4444', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'SSL' });
    }
    if (overlays.obFvg && termData.smc?.smc?.golden_zone) {
      cs.createPriceLine({ price: termData.smc.smc.golden_zone.high, color: '#10b981', lineWidth: 2, lineStyle: LineStyle.Solid, axisLabelVisible: true, title: 'FVG/OB บน' });
      cs.createPriceLine({ price: termData.smc.smc.golden_zone.low, color: '#10b981', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'FVG/OB ล่าง' });
      (termData.smc.smc.fvgs || []).slice(0, 2).forEach((f: any) => {
        cs.createPriceLine({
          price: (f.top + f.bottom) / 2,
          color: f.side === 'BULLISH' ? '#10b981' : '#f43f5e',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: f.side === 'BULLISH' ? 'FVG ซื้อ' : 'FVG ขาย',
        });
      });
    }
    if (overlays.session && termData.smc?.session_high && termData.smc?.session_low) {
      cs.createPriceLine({ price: termData.smc.session_high, color: '#f59e0b', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'กรอบเซสชัน H' });
      cs.createPriceLine({ price: termData.smc.session_low, color: '#f59e0b', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'กรอบเซสชัน L' });
    }
    if (overlays.weekly) {
      if (structureOverlay.weeklyOpen) {
        cs.createPriceLine({ price: structureOverlay.weeklyOpen, color: '#64748b', lineWidth: 1, lineStyle: LineStyle.LargeDashed, axisLabelVisible: true, title: 'เปิดสัปดาห์' });
      }
      const pHigh = termData.smc?.prev_high ?? structureOverlay.prevWeekHigh;
      const pLow = termData.smc?.prev_low ?? structureOverlay.prevWeekLow;
      if (pHigh) cs.createPriceLine({ price: pHigh, color: '#475569', lineWidth: 1, lineStyle: LineStyle.LargeDashed, axisLabelVisible: true, title: 'High สัปดาห์ก่อน' });
      if (pLow) cs.createPriceLine({ price: pLow, color: '#475569', lineWidth: 1, lineStyle: LineStyle.LargeDashed, axisLabelVisible: true, title: 'Low สัปดาห์ก่อน' });
    }
    if (overlays.patterns && structureOverlay.diagonalUpper.length >= 2) {
      const diagUp = chart.addSeries(LineSeries, { color: '#ef4444', lineWidth: 2, lineStyle: LineStyle.Solid, priceLineVisible: false, lastValueVisible: false });
      diagUp.setData(structureOverlay.diagonalUpper.map((d) => ({ time: d.time as UTCTimestamp, value: d.value })));
      const diagDn = chart.addSeries(LineSeries, { color: '#ef4444', lineWidth: 2, lineStyle: LineStyle.Solid, priceLineVisible: false, lastValueVisible: false });
      diagDn.setData(structureOverlay.diagonalLower.map((d) => ({ time: d.time as UTCTimestamp, value: d.value })));
    }
    chart.timeScale().fitContent();

    // RSI(14) Sub-pane (100% real candle calculation)
    const rsiChart = createChart(elRsi, {
      width: elRsi.clientWidth,
      height: 88,
      layout: { background: { type: ColorType.Solid, color: bg }, textColor: text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderColor: border },
      timeScale: { visible: false },
    });
    const rsiLine = rsiChart.addSeries(LineSeries, { color: '#6366f1', lineWidth: 1.5 as any, title: 'RSI 14' });
    const rsiData = termData.smc?.series?.rsi14?.length ? termData.smc.series.rsi14 : techIndicators.rsi14;
    rsiLine.setData(rsiData.map((d: any) => ({ time: d.time as UTCTimestamp, value: d.value })));
    rsiLine.createPriceLine({ price: 70, color: '#ef4444', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false });
    rsiLine.createPriceLine({ price: 30, color: '#10b981', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false });
    rsiChart.timeScale().fitContent();

    // MACD Histogram Sub-pane (100% real candle calculation)
    const macdChart = createChart(elMacd, {
      width: elMacd.clientWidth,
      height: 88,
      layout: { background: { type: ColorType.Solid, color: bg }, textColor: text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderColor: border },
      timeScale: { borderColor: border, timeVisible: true },
    });
    const macdHist = macdChart.addSeries(HistogramSeries, { title: 'MACD' });
    const histData = termData.smc?.series?.macd_hist?.length ? termData.smc.series.macd_hist : techIndicators.macdHist;
    macdHist.setData(
      histData.map((d: any) => ({
        time: d.time as UTCTimestamp,
        value: d.value,
        color: d.value >= 0 ? '#10b981' : '#f43f5e',
      }))
    );
    macdChart.timeScale().fitContent();

    // Sync timeScale zoom/pan across Main, RSI, and MACD charts
    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (range) {
        try {
          rsiChart.timeScale().setVisibleLogicalRange(range);
          macdChart.timeScale().setVisibleLogicalRange(range);
        } catch {
          // ignore sync race
        }
      }
    });

    const ro = new ResizeObserver(() => {
      chart.applyOptions({ width: el.clientWidth });
      rsiChart.applyOptions({ width: elRsi.clientWidth });
      macdChart.applyOptions({ width: elMacd.clientWidth });
    });
    ro.observe(el);

    return () => {
      mainChartApiRef.current = null;
      mainSeriesRef.current = null;
      ro.disconnect();
      chart.remove();
      rsiChart.remove();
      macdChart.remove();
    };
  }, [subtab, termData, theme, overlays, structureOverlay, techIndicators]);

  // Real-time tick update on technical chart with exact timeframe rollover & 1.5% glitch guard
  useEffect(() => {
    if (!livePrice || !mainSeriesRef.current || !mainLastBarRef.current) return;
    const prev = mainLastBarRef.current;
    if (Math.abs(livePrice - prev.close) / Math.max(1, prev.close) > 0.015) return;

    const tfSec = timeframe === 'M1' ? 60 : timeframe === 'M5' ? 300 : timeframe === 'H1' ? 3600 : timeframe === 'H4' ? 14400 : 900;
    const bucket = (Math.floor(Date.now() / 1000 / tfSec) * tfSec) as UTCTimestamp;

    let nextBar: any;
    if (bucket > prev.time) {
      nextBar = {
        time: bucket,
        open: prev.close,
        high: Math.max(prev.close, livePrice),
        low: Math.min(prev.close, livePrice),
        close: livePrice,
      };
    } else {
      nextBar = {
        ...prev,
        close: livePrice,
        high: Math.max(prev.high, livePrice),
        low: Math.min(prev.low, livePrice),
      };
    }
    mainLastBarRef.current = nextBar;
    try {
      mainSeriesRef.current.update(nextBar);
    } catch {
      // ignore
    }
  }, [livePrice, timeframe]);

  if (!termData) {
    return <div className="card text-muted">กำลังวิเคราะห์โครงสร้างตลาดสด...</div>;
  }

  const { market, smc, oi_gex: oiGex, war_room: warRoom, global_macro: gm, killzone, adr, asia_range: asiaRange } = termData;
  const plan = smc.boss_plan;
  const spotNow = livePrice || market.price;
  const macroBias = liveQuote?.macro_bias ?? gm?.macro_bias ?? 'NEUTRAL';
  const liveBasis =
    liveQuote?.futures_gc && spotNow
      ? +(liveQuote.futures_gc - spotNow).toFixed(2)
      : (gm?.real_basis ?? oiGex?.basis_offset ?? 0);

  const isBuyPlan = plan.side.includes('BUY');
  const macroAligned =
    (isBuyPlan && macroBias !== 'BEARISH') || (!isBuyPlan && macroBias !== 'BULLISH');
  const wallClearance = oiGex
    ? isBuyPlan
      ? (oiGex.call_wall.cfd_price - spotNow) >= 8
      : (spotNow - oiGex.put_wall.cfd_price) >= 8
    : true;
  const adrOk = adr ? !adr.exhausted : true;
  const killzoneActive = Boolean(killzone?.active);
  const newsClear = !termData.in_news_blackout;
  const rrOk = Number(plan.rr_tp1 || 2.0) >= 1.8 && Number(plan.sizing?.recommended_lots || 0) > 0;

  const bossChecklist = [
    {
      label: '1. Macro Alignment (DXY / US10Y / Silver)',
      passed: macroAligned,
      detail: macroBias === 'BULLISH' ? 'Macro หนุนขึ้น' : macroBias === 'BEARISH' ? 'Macro กดลง' : 'เป็นกลาง (ผ่าน)',
    },
    {
      label: '2. CME OI Wall Clearance (หัก Basis แล้ว ≥ $8)',
      passed: wallClearance,
      detail: oiGex
        ? isBuyPlan
          ? `ห่าง Call Wall +$${(oiGex.call_wall.cfd_price - spotNow).toFixed(1)}`
          : `ห่าง Put Wall -$${(spotNow - oiGex.put_wall.cfd_price).toFixed(1)}`
        : 'N/A',
    },
    {
      label: '3. Daily ADR Room (< 85% ไม่ไล่ราคา)',
      passed: adrOk,
      detail: adr ? `ใช้ไปแล้ว ${adr.used_pct}% ($${adr.today_range_usd}/$${adr.adr_usd})` : 'OK',
    },
    {
      label: '4. Gold Killzone (London / NY Overlap)',
      passed: killzoneActive,
      detail: killzone ? `${killzone.name} (${killzone.thai_time_now})` : 'เช็กเวลาไทย',
    },
    {
      label: '5. News Blackout Shield (±10 นาที)',
      passed: newsClear,
      detail: newsClear
        ? termData.next_high_impact
          ? `ข่าวถัดไป ${termData.next_high_impact.country} ${termData.next_high_impact.thai_time}`
          : 'ไม่มีข่าวแรงใกล้เคียง'
        : 'อยู่ในหน้าต่างข่าวแรง!',
    },
    {
      label: '6. Exact Risk & R:R (tlab-calc Deterministic)',
      passed: rrOk,
      detail: `${plan.sizing.recommended_lots} Lots · Risk $${plan.sizing.actual_risk_usd} · TP1 ${plan.rr_tp1}R`,
    },
  ];
  const checklistPassedCount = bossChecklist.filter((c) => c.passed).length;

  const copyMt5Ticket = async () => {
    const ticketText = [
      `=== TRADE LIKE A BOSS · MT5 ORDER TICKET ===`,
      `Symbol: ${symbol} (${timeframe}) | Spot: ${Number(spotNow).toFixed(2)}`,
      `Order: ${plan.side} @ ${plan.entry_price}`,
      `Stop Loss: ${plan.sl_price} (${plan.sl_pips} pips)`,
      `TP1 (Partial/BE): ${plan.tp1_price} (${plan.rr_tp1}R)`,
      `TP2 (OI Wall): ${plan.tp2_price} (${plan.rr_tp2}R)`,
      `Volume: ${plan.sizing.recommended_lots} Lots (Risk $${plan.sizing.actual_risk_usd})`,
      oiGex ? `CME Basis: -${Number(liveBasis).toFixed(2)} | Call Wall ${oiGex.call_wall.cfd_price} | Put Wall ${oiGex.put_wall.cfd_price}` : '',
      `Boss Checklist: ${checklistPassedCount}/6 | Gate: ${smc.confluence.gate} (${smc.confluence.score}/100)`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(ticketText);
      setCopiedTicket(true);
      setTimeout(() => setCopiedTicket(false), 2000);
    } catch {
      // fallback textarea copy
      const ta = document.createElement('textarea');
      ta.value = ticketText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedTicket(true);
      setTimeout(() => setCopiedTicket(false), 2000);
    }
  };

  const sendBossPlanTelegram = async () => {
    setTgStatus('กำลังส่งเข้า Telegram...');
    const msg =
      `🏆 <b>Trade Like a Boss — ${symbol} (${timeframe})</b>\n` +
      `Spot: <b>${Number(spotNow).toFixed(2)}</b> | Basis: <code>-${Number(liveBasis).toFixed(2)}</code>\n` +
      `📌 <b>${plan.side} @ ${plan.entry_price}</b>\n` +
      `🛑 SL: ${plan.sl_price} (${plan.sl_pips} pips)\n` +
      `🎯 TP1: ${plan.tp1_price} (${plan.rr_tp1}R) | TP2: ${plan.tp2_price} (${plan.rr_tp2}R)\n` +
      `⚖️ Lot: <b>${plan.sizing.recommended_lots} Lots</b> (Risk $${plan.sizing.actual_risk_usd})\n` +
      (oiGex ? `🧱 Call Wall: ${oiGex.call_wall.cfd_price} (GC ${oiGex.call_wall.futures_strike}) | Put Wall: ${oiGex.put_wall.cfd_price} (GC ${oiGex.put_wall.futures_strike})\n` : '') +
      `✅ Boss Checklist: <b>${checklistPassedCount}/6</b> | Confluence: <b>${smc.confluence.score}/100 (${smc.confluence.gate})</b>`;
    const res = await apiPost('/api/integrations/telegram-test', { message: msg });
    setTgStatus(res?.message || (res?.ok ? 'ส่งเข้า Telegram สำเร็จ!' : 'กรุณาตั้งค่า Telegram Token ในแท็บ ตัวเชื่อม ก่อนครับ'));
    setTimeout(() => setTgStatus(''), 4500);
  };

  const sendMt5Plan = async () => {
    const res = await apiPost('/api/mt5/queue-plan', {
      symbol,
      order_type: plan.side,
      entry_price: plan.entry_price,
      sl_price: plan.sl_price,
      tp1_price: plan.tp1_price,
      tp2_price: plan.tp2_price,
      lots: plan.sizing.recommended_lots,
      risk_usd: plan.sizing.actual_risk_usd,
      confluence_score: smc.confluence.score,
      simulate_tilt: simTilt,
      notify_telegram: true,
    });
    setQueueResp(res);
  };

  const v308Suite = buildTlabV308Strategies(termData, livePrice, liveQuote);

  const copyPipeLine = async (line: string, label: string) => {
    try {
      await navigator.clipboard.writeText(line);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = line;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setTgStatus(`คัดลอกคำสั่ง ${label} สำหรับ MT5 EA v3.08 / Google Sheet เรียบร้อย ✓`);
    setTimeout(() => setTgStatus(''), 3000);
  };

  const pushPlaybookToSheet = async (pb: any) => {
    setTgStatus(`กำลังส่งแผน ${pb.code} เข้า Apps Script (Status=Pending)...`);
    const res = await pushPlanToAppsScript(pb.v308_pipe_line, {
      playbook: pb.code,
      regime: v308Suite?.regime,
      spot_price: spotNow,
    });
    setTgStatus(res.message);
    setTimeout(() => setTgStatus(''), 4500);
  };

  const allPatterns = smc.patterns?.items || [];
  const filteredPatterns = allPatterns.filter((p: any) => {
    if (patFilter === 'live') return p.detected_now;
    if (patFilter === 'reversal') return p.category === 'reversal';
    if (patFilter === 'continuation') return p.category === 'continuation';
    if (patFilter === 'bilateral') return p.category === 'bilateral';
    return true;
  });

  const revCount = allPatterns.filter((p: any) => p.category === 'reversal').length;
  const contCount = allPatterns.filter((p: any) => p.category === 'continuation').length;
  const biCount = allPatterns.filter((p: any) => p.category === 'bilateral').length;

  return (
    <div className="stack-md">
      {/* Sub-Tabs Bar */}
      <div className="subtab-bar">
        {SUBTABS.map((t) => (
          <button
            key={t.id}
            className={`subtab-btn ${subtab === t.id ? 'active' : ''}`}
            onClick={() => setSubtab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ========================================================= */}
      {/* SUBTAB 0: กลยุทธ์ TLaB v3.08 (4 Regimes + 5 Playbooks + CME Options) */}
      {/* ========================================================= */}
      {subtab === 'v308' && v308Suite && (
        <div className="stack-md">
          {/* Live 4-Regime + Weighted Directional Bias + Anti-Chase Banner */}
          <div className="card-tint stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div className="wrap" style={{ marginBottom: 4 }}>
                  <span
                    className={`tag mono ${
                      v308Suite.regime === 'REGIME_TREND'
                        ? 'tag-green'
                        : v308Suite.regime === 'REGIME_SHOCK'
                          ? 'tag-red'
                          : 'tag-gold'
                    }`}
                  >
                    {v308Suite.regime}
                  </span>
                  <span className="tag tag-muted mono">SPOT {Number(spotNow).toFixed(2)}</span>
                  <span className="tag tag-muted mono">H1 ATR ${v308Suite.h1_atr}</span>
                  <span className="tag tag-muted mono">ADX {v308Suite.adx_h1}</span>
                  <span className={`tag mono ${v308Suite.anti_chase_blocked ? 'tag-red' : 'tag-green'}`}>
                    Anti-Chase (2.6×ATR): {v308Suite.anti_chase_blocked ? 'BLOCKED!' : 'CLEAR'}
                  </span>
                </div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>{v308Suite.regime_label_th}</div>
                <div className="text-muted" style={{ fontSize: 12.5 }}>{v308Suite.regime_advice_th}</div>
              </div>

              {/* Weighted Directional Bias (GEMINI.md 200-Channel Model) */}
              <div className="card-soft mono" style={{ minWidth: 270 }}>
                <div className="row-between" style={{ fontSize: 11.5, marginBottom: 4 }}>
                  <span className="text-green" style={{ fontWeight: 800 }}>BULL {v308Suite.bull_weight_pct}%</span>
                  <span className="text-muted">Invalidation {v308Suite.invalidation_price}</span>
                  <span className="text-red" style={{ fontWeight: 800 }}>BEAR {v308Suite.bear_weight_pct}%</span>
                </div>
                <div style={{ display: 'flex', height: 8, borderRadius: 999, overflow: 'hidden', background: 'var(--border)' }}>
                  <div style={{ width: `${v308Suite.bull_weight_pct}%`, background: 'var(--green)' }} />
                  <div style={{ width: `${v308Suite.bear_weight_pct}%`, background: 'var(--red)' }} />
                </div>
              </div>
            </div>
          </div>

          {tgStatus && (
            <div className="card-soft" style={{ fontSize: 12.5, borderColor: 'var(--gold)', fontWeight: 600 }}>
              {tgStatus}
            </div>
          )}

          {/* 5 TLaB v3.08 Playbooks + Institutional CME Options/GEX Strategies Grid */}
          <div className="grid-2">
            {v308Suite.playbooks.map((pb) => {
              const fwCfg = getActiveFirewallConfig();
              const acctBal = Number(fwCfg.account_balance || 10000);
              const baseRiskPct = Number(fwCfg.max_risk_per_trade_pct || 1.0);
              const riskUsd = acctBal * ((baseRiskPct * pb.risk_mult) / 100);
              const midEntry = (pb.zone_low + pb.zone_high) / 2;
              const slDistUsd = Math.max(1.5, Math.abs(midEntry - pb.sl));
              const exactLots = Math.max(0.01, +(riskUsd / (slDistUsd * 100)).toFixed(2));
              return (
              <div
                key={pb.id}
                className="card stack-sm"
                style={{
                  borderColor: pb.active_now ? 'var(--gold)' : 'var(--border)',
                  boxShadow: pb.active_now ? '0 6px 24px rgba(245, 184, 0, 0.12)' : undefined,
                }}
              >
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <div className="wrap" style={{ gap: 6 }}>
                    <span className={`tag mono ${pb.active_now ? 'tag-gold' : 'tag-muted'}`}>
                      {pb.active_now ? '● ACTIVE NOW' : 'STANDBY'}
                    </span>
                    <span className="tag tag-ai mono">{pb.code}</span>
                    <span className={`tag mono ${pb.side === 'Buy' ? 'tag-green' : 'tag-red'}`}>
                      {pb.side.toUpperCase()} · {pb.confirm_mode}
                    </span>
                  </div>
                  <span className="mono text-gold" style={{ fontSize: 11.5, fontWeight: 700 }}>
                    {exactLots} Lots (Risk ${riskUsd.toFixed(0)} · {pb.risk_mult}×)
                  </span>
                </div>

                <div style={{ fontWeight: 800, fontSize: 15 }}>{pb.name_th}</div>
                <div className="text-muted" style={{ fontSize: 12 }}>{pb.rationale_th}</div>

                <div className="grid-4 mono" style={{ fontSize: 11.5 }}>
                  <div className="card-soft" style={{ padding: '7px 8px' }}>
                    <div className="text-muted" style={{ fontSize: 10 }}>Spot Zone</div>
                    <strong>{pb.zone_low}–{pb.zone_high}</strong>
                  </div>
                  <div className="card-soft" style={{ padding: '7px 8px' }}>
                    <div className="text-muted" style={{ fontSize: 10 }}>Stop Loss</div>
                    <strong className="text-red">{pb.sl}</strong>
                  </div>
                  <div className="card-soft" style={{ padding: '7px 8px' }}>
                    <div className="text-muted" style={{ fontSize: 10 }}>TP1 ({pb.rr_tp1}R)</div>
                    <strong className="text-green">{pb.tp1}</strong>
                  </div>
                  <div className="card-soft" style={{ padding: '7px 8px' }}>
                    <div className="text-muted" style={{ fontSize: 10 }}>TP2 / TP3</div>
                    <strong className="text-green">{pb.tp2} / {pb.tp3}</strong>
                  </div>
                </div>

                {isAdmin && (
                  <div className="wrap" style={{ gap: 6, marginTop: 2 }}>
                    <button
                      className="pill active"
                      style={{ fontSize: 11.5 }}
                      onClick={() => copyPipeLine(pb.v308_pipe_line, pb.code)}
                    >
                      คัดลอกแถว v3.08 ({pb.code === 'PB_SWITCH' ? 'SWITCH|' : 'PLAN|'})
                    </button>
                    <button
                      className="pill"
                      style={{ fontSize: 11.5 }}
                      onClick={() => pushPlaybookToSheet(pb)}
                    >
                      ส่งเข้า Trading Bridge v3.08
                    </button>
                  </div>
                )}
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUBTAB 1 & 2: ภาพรวม / โซนกลับตัว AI                      */}
      {/* ========================================================= */}
      {(subtab === 'overview' || subtab === 'reversal') && (
        <div className="stack-md">
          {/* Boss Confluence Score Gate Card */}
          <div className="card-tint">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div
                  className="card mono"
                  style={{ width: 76, height: 76, padding: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                >
                  <span style={{ fontSize: 26, fontWeight: 800, color: 'var(--green)', lineHeight: 1 }}>{smc.confluence.score}</span>
                  <span className="text-muted" style={{ fontSize: 11 }}>/100</span>
                </div>
                <div>
                  <div className="wrap" style={{ marginBottom: 4 }}>
                    <span className={`tag ${smc.confluence.gate === 'GO' ? 'tag-green' : smc.confluence.gate === 'WAIT' ? 'tag-gold' : 'tag-red'}`}>
                      BOSS GATE: {smc.confluence.gate}
                    </span>
                    <span className="tag tag-muted mono">{symbol} · {Number(spotNow).toFixed(2)} ({timeframe})</span>
                    <span className={`tag ${checklistPassedCount >= 5 ? 'tag-green' : checklistPassedCount >= 4 ? 'tag-gold' : 'tag-red'} mono`}>
                      Boss Checklist {checklistPassedCount}/6
                    </span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{smc.confluence.gate_reason_th}</div>
                </div>
              </div>

              <div className="grid-4 mono" style={{ minWidth: 320 }}>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>Macro</div>
                  <div className="text-green" style={{ fontWeight: 800 }}>{smc.confluence.breakdown.macro.score}/20</div>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>CME OI/GEX</div>
                  <div className="text-gold" style={{ fontWeight: 800 }}>{smc.confluence.breakdown.oi_gex.score}/30</div>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>SMC</div>
                  <div className="text-blue" style={{ fontWeight: 800 }}>{smc.confluence.breakdown.smc.score}/30</div>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>Session</div>
                  <div style={{ fontWeight: 800 }}>{smc.confluence.breakdown.session.score}/20</div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid-2">
            {/* AI Reversal Golden Zone + Boss Plan + MT5 EA Queue */}
            <div className="card stack-md">
              <div className="row-between">
                <div>
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>โซนกลับตัว AI (Golden Zone + Boss Plan)</h2>
                  <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                    ซ้อน SMC FVG/OB เข้ากับกำแพง CME Put/Call Wall (หัก Basis จริง) + คำนวณ Lot แบบ Deterministic
                  </p>
                </div>
                <span className="tag tag-green mono">tlab-calc ✓</span>
              </div>

              {smc.smc?.golden_zone && (
                <div className="card-soft" style={{ borderLeft: '4px solid var(--green)' }}>
                  <div style={{ fontWeight: 800, color: 'var(--green)', fontSize: 13 }}>
                    Institutional Golden Zone: {smc.smc.golden_zone.low} – {smc.smc.golden_zone.high}
                  </div>
                  <div className="text-muted" style={{ fontSize: 12, marginTop: 2 }}>
                    {smc.smc.golden_zone.reason_th || 'โซน FVG ซ้อนทับกำแพง Put OI ของสถาบัน'}
                  </div>
                </div>
              )}

              <div className="grid-2 mono" style={{ fontSize: 13 }}>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11.5 }}>แผนหลัก / จุดเข้า</div>
                  <div style={{ fontWeight: 800, marginTop: 2 }} className={plan.side.includes('BUY') ? 'text-green' : 'text-red'}>
                    {plan.side} @ {plan.entry_price}
                  </div>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11.5 }}>Stop Loss ({plan.sl_pips} pips)</div>
                  <div style={{ fontWeight: 800, marginTop: 2 }} className="text-red">{plan.sl_price}</div>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11.5 }}>TP1 (Partial + Auto BE)</div>
                  <div style={{ fontWeight: 800, marginTop: 2 }} className="text-green">{plan.tp1_price} ({plan.rr_tp1}R)</div>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11.5 }}>TP2 (CME Wall Target)</div>
                  <div style={{ fontWeight: 800, marginTop: 2 }} className="text-green">{plan.tp2_price} ({plan.rr_tp2}R)</div>
                </div>
              </div>

              <div className="row-between card-soft mono" style={{ fontSize: 13 }}>
                <span>Exact Lot (${Number(getActiveFirewallConfig().account_balance || 10000).toLocaleString()} · Risk {getActiveFirewallConfig().max_risk_per_trade_pct || 1}%)</span>
                <strong style={{ fontSize: 16 }}>{plan.sizing.recommended_lots} Lots (${plan.sizing.actual_risk_usd})</strong>
              </div>

              {/* 1-Click Boss Action Buttons */}
              <div className="wrap" style={{ gap: 8 }}>
                <button className="pill active" onClick={copyMt5Ticket}>
                  {copiedTicket ? 'คัดลอก MT5 Ticket แล้ว ✓' : 'คัดลอก MT5 Ticket'}
                </button>
                <button className="pill" onClick={sendBossPlanTelegram}>
                  ส่งแผนเข้า Telegram
                </button>
                <button className="btn btn-gold" style={{ marginLeft: 'auto' }} onClick={sendMt5Plan}>
                  ตรวจ Firewall &amp; ส่งเข้า MT5 EA
                </button>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12 }} className="text-muted">
                <input type="checkbox" checked={simTilt} onChange={(e) => setSimTilt(e.target.checked)} />
                จำลองสถานะ Tilt / ใกล้ข่าวแรง (ทดสอบ Firewall บล็อก)
              </label>

              {tgStatus && (
                <div className="card-soft" style={{ fontSize: 12, borderColor: 'var(--gold)', fontWeight: 600 }}>
                  {tgStatus}
                </div>
              )}

              {queueResp && (
                <div
                  className="card-soft"
                  style={{
                    fontSize: 12.5,
                    borderColor: queueResp.firewall.approved ? 'var(--green)' : 'var(--red)',
                    color: queueResp.firewall.approved ? 'var(--green)' : 'var(--red)',
                    fontWeight: 600,
                  }}
                >
                  Plan #{queueResp.id} · {queueResp.status} — {queueResp.firewall.reason}
                </div>
              )}
            </div>

            {/* Trade Like a Boss 6-Point Pre-Trade Checklist + Killzone/ADR Intelligence */}
            <div className="card stack-sm">
              <div className="row-between">
                <div>
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Boss 6-Point Pre-Trade Checklist</h2>
                  <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                    ตรวจเช็ก 6 ด่านทองคำแบบเรียลไทม์ก่อนกดออเดอร์จริง
                  </p>
                </div>
                <span className={`tag ${checklistPassedCount >= 5 ? 'tag-green' : checklistPassedCount >= 4 ? 'tag-gold' : 'tag-red'} mono`}>
                  ผ่าน {checklistPassedCount}/6 ด่าน
                </span>
              </div>

              <div className="stack-sm" style={{ gap: 6 }}>
                {bossChecklist.map((item, idx) => (
                  <div
                    key={idx}
                    className="card-soft row-between"
                    style={{
                      padding: '8px 12px',
                      fontSize: 12,
                      borderLeft: `3px solid ${item.passed ? 'var(--green)' : 'var(--red)'}`,
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>
                      {item.passed ? '✅' : '⚠️'} {item.label}
                    </span>
                    <span className={`mono ${item.passed ? 'text-green' : 'text-red'}`} style={{ fontWeight: 700, fontSize: 11.5 }}>
                      {item.detail}
                    </span>
                  </div>
                ))}
              </div>

              {/* Daily ADR & Asia Range Killzone Telemetry */}
              {(adr || asiaRange || killzone) && (
                <div className="card-soft stack-sm" style={{ gap: 6, marginTop: 4 }}>
                  <div className="row-between" style={{ fontSize: 12 }}>
                    <strong>Gold Killzone &amp; Daily ADR Monitor</strong>
                    {killzone && <span className="tag tag-gold mono">{killzone.label_th}</span>}
                  </div>
                  {adr && (
                    <div>
                      <div className="row-between mono" style={{ fontSize: 11.5, marginBottom: 4 }}>
                        <span>ระยะวิ่งวันนี้ ${adr.today_range_usd} / ADR เฉลี่ย ${adr.adr_usd}</span>
                        <strong className={adr.exhausted ? 'text-red' : 'text-green'}>{adr.used_pct}%</strong>
                      </div>
                      <div className="track">
                        <div
                          className="fill"
                          style={{
                            width: `${Math.min(100, adr.used_pct)}%`,
                            background: adr.exhausted ? 'var(--red)' : adr.used_pct >= 65 ? 'var(--gold)' : 'var(--green)',
                          }}
                        />
                      </div>
                    </div>
                  )}
                  <div className="row-between mono text-muted" style={{ fontSize: 11 }}>
                    <span>Asia Range: <strong style={{ color: 'var(--fg)' }}>{asiaRange ? `${asiaRange.low} – ${asiaRange.high} ($${asiaRange.range_usd})` : '—'}</strong></span>
                    <span>Today H/L: <strong style={{ color: 'var(--fg)' }}>{adr ? `${adr.today_low} – ${adr.today_high}` : '—'}</strong></span>
                  </div>
                  {killzone && <div className="text-muted" style={{ fontSize: 11.5 }}>{killzone.advice_th}</div>}
                </div>
              )}
            </div>
          </div>

          {/* Boss AI Council Row */}
          <div className="card stack-sm">
            <div className="row-between">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ห้องวางแผนทีม AI (Boss Council · Zero-Hallucination)</h2>
                <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                  ทุกตัวเลขดึงจากข้อมูลจริง (TV Macro + Real Basis OI/GEX + CFTC COT + Live Candles + tlab-calc)
                </p>
              </div>
              <span className="tag tag-ai">Live Telemetry</span>
            </div>
            <div className="grid-2">
              {warRoom.agents.map((a: any, idx: number) => (
                <div key={idx} className="card-soft" style={{ fontSize: 12.5 }}>
                  <div className="row-between" style={{ marginBottom: 3 }}>
                    <strong>{a.role}</strong>
                    <span className="tag tag-muted mono" style={{ fontSize: 10.5 }}>{a.tool_source}</span>
                  </div>
                  <div className="text-muted">{a.summary}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUBTAB 3: กราฟ & เทคนิค (Exact image_3.png!)               */}
      {/* ========================================================= */}
      {subtab === 'chart' && (
        <div className="stack-md">
          <div className="section-heading" style={{ marginBottom: 0 }}>
            <h1>กราฟ &amp; เทคนิค</h1>
            <div className="section-accent-bar" />
            <p>กราฟเต็มจอ ซูม/เลื่อนได้ อินดิเคเตอร์ รูปแบบกราฟ Price Action และโซนเจ้าตลาด</p>
          </div>

          <div className="card stack-sm">
            {/* Asset + TF Header Row (Exact image_3.png!) */}
            <div className="row-between" style={{ flexWrap: 'wrap' }}>
              <div className="wrap">
                <strong style={{ fontSize: 17 }}>
                  {symbol} · {symbol === 'XAUUSD' ? 'ทองคำ' : symbol}
                </strong>
                <span className="mono" style={{ fontSize: 18, fontWeight: 800 }}>
                  {(livePrice || market.price).toFixed(symbol === 'EURUSD' ? 5 : 2)}
                </span>
                <span className={`tag ${market.change_24h_pct >= 0 ? 'tag-green' : 'tag-red'} mono`}>
                  {market.change_24h_pct >= 0 ? '+' : ''}{market.change_24h_pct}% 24 ชม.
                </span>
              </div>

              <div className="wrap" style={{ gap: 6 }}>
                {[
                  { id: 'XAUUSD', label: 'ทอง' },
                  { id: 'EURUSD', label: 'EURUSD' },
                  { id: 'USDJPY', label: 'USDJPY' },
                  { id: 'BTCUSD', label: 'BTC' },
                ].map((a) => (
                  <button
                    key={a.id}
                    className={`pill ${symbol === a.id ? 'active' : ''}`}
                    onClick={() => onSymbolChange(a.id)}
                  >
                    {a.label}
                  </button>
                ))}
                <span className="text-muted">|</span>
                {['M1', 'M5', 'M15', 'H1', 'H4'].map((tf) => (
                  <button
                    key={tf}
                    className={`pill ${timeframe === tf ? 'active' : ''}`}
                    onClick={() => onTimeframeChange(tf)}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            </div>

            {/* 7 Colored-Dot Overlay Toggle Pills (Exact image_3.png!) */}
            <div className="wrap" style={{ gap: 6 }}>
              {[
                { key: 'ema', label: 'EMA 20/50/200', col: '#d97706' },
                { key: 'obFvg', label: 'OB · FVG', col: '#10b981' },
                { key: 'bslSsl', label: 'BSL/SSL · กวาด ⚡', col: '#3b82f6' },
                { key: 'bos', label: 'BOS / CHoCH', col: '#7c6cf6' },
                { key: 'session', label: 'กรอบเซสชันวันนี้', col: '#f59e0b' },
                { key: 'weekly', label: 'เปิดสัปดาห์/เดือน · H/L ก่อนหน้า', col: '#1e293b' },
                { key: 'patterns', label: 'รูปแบบกราฟ', col: '#ef4444' },
              ].map((o) => {
                const active = (overlays as any)[o.key];
                return (
                  <button
                    key={o.key}
                    className="pill"
                    style={active ? { borderColor: o.col, background: 'var(--surface-2)', color: 'var(--fg)' } : undefined}
                    onClick={() => setOverlays({ ...overlays, [o.key]: !active })}
                  >
                    <span className="dot" style={{ background: o.col }} />
                    {o.label}
                  </button>
                );
              })}
            </div>

            {/* Main Candlestick Chart + Floating Zoom Controls + RSI(14) + MACD Sub-panes */}
            <div style={{ border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden', position: 'relative' }}>
              {overlays.patterns && structureOverlay.patternLabelTh && (
                <div
                  className="mono"
                  style={{
                    position: 'absolute',
                    top: 10,
                    left: 12,
                    zIndex: 6,
                    background: 'var(--red-soft)',
                    border: '1px solid rgba(239,68,68,0.35)',
                    color: 'var(--red)',
                    borderRadius: 999,
                    padding: '3px 10px',
                    fontSize: 11,
                    fontWeight: 700,
                    pointerEvents: 'none',
                  }}
                >
                  {structureOverlay.patternLabelTh}
                </div>
              )}
              <div
                style={{
                  position: 'absolute',
                  top: 10,
                  right: 72,
                  zIndex: 6,
                  display: 'flex',
                  gap: 4,
                }}
              >
                <button
                  className="pill"
                  style={{ padding: '2px 8px', fontSize: 12, background: 'var(--surface)' }}
                  onClick={() => {
                    const ts = mainChartApiRef.current?.timeScale();
                    const r = ts?.getVisibleLogicalRange();
                    if (ts && r) ts.setVisibleLogicalRange({ from: r.from - 18, to: r.to + 4 });
                  }}
                  title="ซูมออก"
                >
                  −
                </button>
                <button
                  className="pill"
                  style={{ padding: '2px 8px', fontSize: 12, background: 'var(--surface)' }}
                  onClick={() => {
                    const ts = mainChartApiRef.current?.timeScale();
                    const r = ts?.getVisibleLogicalRange();
                    if (ts && r && r.to - r.from > 24) ts.setVisibleLogicalRange({ from: r.from + 18, to: r.to });
                  }}
                  title="ซูมเข้า"
                >
                  +
                </button>
                <button
                  className="pill"
                  style={{ padding: '2px 9px', fontSize: 11, background: 'var(--surface)' }}
                  onClick={() => mainChartApiRef.current?.timeScale().fitContent()}
                  title="กลับไปราคาล่าสุด"
                >
                  ล่าสุด
                </button>
              </div>
              <div ref={mainChartRef} style={{ width: '100%', height: 380 }} />
              <div style={{ borderTop: '1px solid var(--border)', padding: '2px 8px', fontSize: 10.5, color: 'var(--muted)' }} className="mono row-between">
                <span>RSI (14) · ล่าสุด <strong style={{ color: 'var(--fg)' }}>{techIndicators.rsiNow.toFixed(1)}</strong></span>
                <span>ADX(14): {techIndicators.adxNow} · Stoch %K: {techIndicators.stochKNow}</span>
              </div>
              <div ref={rsiChartRef} style={{ width: '100%', height: 88 }} />
              <div style={{ borderTop: '1px solid var(--border)', padding: '2px 8px', fontSize: 10.5, color: 'var(--muted)' }} className="mono row-between">
                <span>MACD Histogram (12,26,9) · ล่าสุด <strong className={techIndicators.macdNow >= 0 ? 'text-green' : 'text-red'}>{techIndicators.macdNow >= 0 ? `+${techIndicators.macdNow}` : techIndicators.macdNow}</strong></span>
                <span>โหวตแท่งปัจจุบัน: {techIndicators.vote.bull}/{techIndicators.vote.total} ขาขึ้น</span>
              </div>
              <div ref={macdChartRef} style={{ width: '100%', height: 88 }} />
            </div>
            <div className="text-muted" style={{ fontSize: 11.5 }}>
              ลากเพื่อเลื่อนดูย้อนหลัง · หมุนลูกกลิ้งเพื่อซูม · แผงล่าง: RSI 14 และ MACD Histogram ซิงก์เวลาอัตโนมัติ · ฟีดสด: {market.source}
            </div>
          </div>

          {/* Multi-Timeframe Vote Cards (EMA · RSI · MACD · ADX · Stochastic) */}
          <div className="card stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
              <strong style={{ fontSize: 15 }}>ภาพรวมทุกไทม์เฟรม</strong>
              <span className="text-muted" style={{ fontSize: 12 }}>โหวตจาก EMA · RSI · MACD · ADX · Stochastic · กดเพื่อสลับไทม์เฟรม</span>
            </div>
            <div className="grid-4">
              {['M5', 'M15', 'H1', 'H4'].map((tf) => {
                const vote = (termData.mtf_votes || []).find((v: any) => v.tf === tf);
                const isActiveTf = timeframe === tf;
                const isBull = isActiveTf
                  ? techIndicators.vote.bias === 'BULLISH'
                  : vote
                    ? vote.bias === 'BULLISH'
                    : smc.trend === 'BULLISH';
                const rsiVal = isActiveTf ? techIndicators.rsiNow : (vote ? Number(vote.rsi) : (smc.rsi14_now ?? 50));
                const bullScore = isActiveTf ? techIndicators.vote.bull : (isBull ? (rsiVal >= 55 ? 4 : 3) : (rsiVal <= 45 ? 1 : 2));
                return (
                  <button
                    key={tf}
                    onClick={() => onTimeframeChange(tf)}
                    className="card-soft stack-sm"
                    style={{
                      textAlign: 'left',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      color: 'var(--fg)',
                      gap: 6,
                      borderColor: isActiveTf ? 'var(--gold)' : 'var(--border)',
                      borderWidth: isActiveTf ? 2 : 1,
                    }}
                  >
                    <div className="row-between">
                      <strong className="mono" style={{ fontSize: 14 }}>{tf}</strong>
                      <span className={`tag ${isBull ? 'tag-green' : 'tag-red'}`}>
                        {isBull ? 'ขาขึ้น' : 'ขาลง'} ({bullScore}/5)
                      </span>
                    </div>
                    <div className="text-muted mono" style={{ fontSize: 11 }}>
                      EMA20/50 {isBull ? 'ตัดขึ้น' : 'ตัดลง'} · RSI {Number(rsiVal).toFixed(0)}
                      {isActiveTf ? ` · ADX ${techIndicators.adxNow} · Stoch ${techIndicators.stochKNow}` : ''}
                    </div>
                    <div style={{ display: 'flex', height: 5, borderRadius: 999, overflow: 'hidden', background: 'var(--border)' }}>
                      <div style={{ width: `${(bullScore / 5) * 100}%`, background: '#10b981' }} />
                      <div style={{ width: `${((5 - bullScore) / 5) * 100}%`, background: '#ef4444' }} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUBTAB 4: โครงสร้าง & เทรนด์ (Screen 5 — 2×2 Visual Cards + Elliott Wave) */}
      {/* ========================================================= */}
      {subtab === 'structure' && (
        <div className="stack-md">
          <div className="grid-2">
            {/* Card 1: Real OLS Linear Regression Channel with OHLC Candlesticks */}
            <div className="card stack-md">
              <div className="row-between">
                <div>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>กรอบแนวโน้ม (Channel)</h2>
                  <div className="text-muted mono" style={{ fontSize: 12 }}>
                    {symbol} · {timeframe} · {smc.channel.direction} {smc.channel.slope_pips_per_bar >= 0 ? '+' : ''}{smc.channel.slope_pips_per_bar} pips/แท่ง
                  </div>
                </div>
                <span className={`tag ${smc.channel.direction === 'ขาขึ้น' ? 'tag-green' : 'tag-red'}`}>{smc.channel.direction}</span>
              </div>

              <div>
                <div className="text-muted" style={{ fontSize: 11.5 }}>ราคาอยู่ตรงไหนของกรอบ</div>
                <div className="mono" style={{ fontSize: 30, fontWeight: 800, color: smc.channel.position_pct >= 80 ? 'var(--red)' : 'var(--green)' }}>
                  {smc.channel.position_pct}%
                </div>
                <div className="text-muted" style={{ fontSize: 11.5 }}>กรอบ{smc.channel.direction} · 0% = ขอบล่าง · 100% = ขอบบน</div>
              </div>

              {/* Real OHLC Candlesticks inside Shaded Linear Regression Channel */}
              {(() => {
                const pts = smc.channel.channel_points || [];
                const candles = (market.candles || []).slice(-Math.max(pts.length, 48));
                if (pts.length < 2 || candles.length < 2) return null;
                const offsetIdx = Math.max(0, candles.length - pts.length);
                const allVals = [
                  ...pts.flatMap((p: any) => [p.upper, p.lower]),
                  ...candles.flatMap((c: any) => [c.high, c.low]),
                ];
                const mn = Math.min(...allVals);
                const mx = Math.max(...allVals);
                const W = 440;
                const H = 175;
                const sx = (i: number) => 12 + (i / Math.max(1, candles.length - 1)) * (W - 70);
                const sy = (v: number) => H - 14 - ((v - mn) / Math.max(0.01, mx - mn)) * (H - 28);
                const upPoly = pts.map((p: any, i: number) => `${sx(offsetIdx + i).toFixed(1)},${sy(p.upper).toFixed(1)}`);
                const loPoly = [...pts].reverse().map((p: any, i: number) => `${sx(offsetIdx + pts.length - 1 - i).toFixed(1)},${sy(p.lower).toFixed(1)}`);
                const midLine = pts.map((p: any, i: number) => `${sx(offsetIdx + i).toFixed(1)},${sy(p.mid).toFixed(1)}`).join(' ');
                const curY = sy(spotNow);
                return (
                  <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 175, background: 'var(--surface-2)', borderRadius: 12 }}>
                    <polygon points={[...upPoly, ...loPoly].join(' ')} fill="rgba(99, 102, 241, 0.13)" />
                    <polyline fill="none" stroke="#ef4444" strokeWidth="1.6" points={upPoly.join(' ')} />
                    <polyline fill="none" stroke="#6366f1" strokeDasharray="4 4" strokeWidth="1.3" points={midLine} />
                    <polyline fill="none" stroke="#10b981" strokeWidth="1.6" points={[...loPoly].reverse().join(' ')} />
                    {candles.map((c: any, idx: number) => {
                      const x = sx(idx);
                      const bull = c.close >= c.open;
                      const col = bull ? '#10b981' : '#ef4444';
                      const top = sy(Math.max(c.open, c.close));
                      const bot = sy(Math.min(c.open, c.close));
                      return (
                        <g key={idx}>
                          <line x1={x} y1={sy(c.high)} x2={x} y2={sy(c.low)} stroke={col} strokeWidth="1" />
                          <rect x={x - 1.8} y={top} width={3.6} height={Math.max(1.5, bot - top)} fill={col} rx={0.6} />
                        </g>
                      );
                    })}
                    <line x1={12} y1={curY} x2={W - 56} y2={curY} stroke="#f5b800" strokeDasharray="3 3" strokeWidth="1.1" />
                    <rect x={W - 55} y={curY - 8} width={52} height={16} rx={4} fill="#f5b800" />
                    <text x={W - 29} y={curY + 3.5} textAnchor="middle" fill="#111827" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                      {Number(spotNow).toFixed(1)}
                    </text>
                  </svg>
                );
              })()}

              {/* Gradient Slider Indicator */}
              <div style={{ position: 'relative', height: 8, borderRadius: 999, background: 'linear-gradient(90deg, #10b981, #94a3b8, #ef4444)' }}>
                <div
                  style={{
                    position: 'absolute',
                    left: `calc(${Math.max(2, Math.min(98, smc.channel.position_pct))}% - 7px)`,
                    top: -3,
                    width: 14,
                    height: 14,
                    borderRadius: 999,
                    background: '#f5b800',
                    border: '2px solid #ffffff',
                    boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                  }}
                />
              </div>

              <div className="grid-3 mono" style={{ fontSize: 12 }}>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>ขอบล่าง</div>
                  <div className="text-green" style={{ fontWeight: 800, fontSize: 14 }}>{smc.channel.lower}</div>
                  <div className="text-muted" style={{ fontSize: 11 }}>ห่าง {smc.channel.dist_to_lower_pips}p</div>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>กลางกรอบ</div>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>{smc.channel.mid}</div>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>ขอบบน</div>
                  <div className="text-red" style={{ fontWeight: 800, fontSize: 14 }}>{smc.channel.upper}</div>
                  <div className="text-muted" style={{ fontSize: 11 }}>ห่าง {smc.channel.dist_to_upper_pips}p</div>
                </div>
              </div>

              <div style={{ fontSize: 12.5 }}>
                <strong style={{ color: '#d97706' }}>อ่าน: </strong>
                <span className="text-muted">{smc.channel.reading_th}</span>
              </div>
            </div>

            {/* Card 2: MSS · เปลี่ยนโครงสร้าง 4 ขั้น + Live Candlestick SVG */}
            <div className="card stack-md">
              <div className="row-between">
                <div>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>MSS · เปลี่ยนโครงสร้าง</h2>
                  <div className="text-muted mono" style={{ fontSize: 12 }}>{symbol} · {timeframe} · กวาด → แท่งแรง → ทำลายโครงสร้าง</div>
                </div>
                <span className={`tag ${smc.mss.completed_steps === 4 ? 'tag-green' : 'tag-muted'}`}>
                  {smc.mss.completed_steps}/4 ขั้น
                </span>
              </div>

              <div>
                <div className="text-muted" style={{ fontSize: 11.5 }}>MSS ล่าสุด</div>
                <div style={{ fontSize: 24, fontWeight: 800 }}>{smc.mss.status_th}</div>
                <div className="text-muted" style={{ fontSize: 11.5 }}>ระบบเฝ้าดูให้ทุกแท่งแบบ No-Repaint</div>
              </div>

              {/* Real Candlestick SVG for MSS */}
              {(() => {
                const slice = (market.candles || []).slice(-64);
                if (slice.length < 5) return null;
                const mn = Math.min(...slice.map((c: any) => c.low));
                const mx = Math.max(...slice.map((c: any) => c.high));
                const W = 440;
                const H = 155;
                const sx = (i: number) => 12 + (i / Math.max(1, slice.length - 1)) * (W - 70);
                const sy = (v: number) => H - 12 - ((v - mn) / Math.max(0.01, mx - mn)) * (H - 24);
                const curY = sy(spotNow);
                return (
                  <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 155, background: 'var(--surface-2)', borderRadius: 12 }}>
                    {slice.map((c: any, idx: number) => {
                      const x = sx(idx);
                      const bull = c.close >= c.open;
                      const col = bull ? '#10b981' : '#ef4444';
                      const top = sy(Math.max(c.open, c.close));
                      const bot = sy(Math.min(c.open, c.close));
                      return (
                        <g key={idx}>
                          <line x1={x} y1={sy(c.high)} x2={x} y2={sy(c.low)} stroke={col} strokeWidth="1" />
                          <rect x={x - 1.8} y={top} width={3.6} height={Math.max(1.5, bot - top)} fill={col} rx={0.6} />
                        </g>
                      );
                    })}
                    <line x1={12} y1={curY} x2={W - 56} y2={curY} stroke="#f5b800" strokeDasharray="3 3" strokeWidth="1.1" />
                    <rect x={W - 55} y={curY - 8} width={52} height={16} rx={4} fill="#f5b800" />
                    <text x={W - 29} y={curY + 3.5} textAnchor="middle" fill="#111827" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                      {Number(spotNow).toFixed(1)}
                    </text>
                  </svg>
                );
              })()}

              <div className="grid-2" style={{ gap: 10 }}>
                {smc.mss.steps.map((st: any) => (
                  <div
                    key={st.id}
                    className="card-soft"
                    style={{
                      borderColor: st.passed ? 'var(--green)' : 'var(--border)',
                      background: st.passed ? 'var(--green-soft)' : 'var(--surface-2)',
                    }}
                  >
                    <div className="row-between" style={{ fontSize: 12 }}>
                      <span className="wrap" style={{ gap: 6 }}>
                        <span
                          className="mono"
                          style={{
                            width: 20,
                            height: 20,
                            borderRadius: 999,
                            background: st.passed ? 'var(--green)' : 'var(--surface)',
                            color: st.passed ? '#fff' : 'var(--muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 11,
                            fontWeight: 700,
                          }}
                        >
                          {st.id}
                        </span>
                        <strong>{st.label}</strong>
                      </span>
                      <span style={{ fontWeight: 800, color: st.passed ? 'var(--green)' : 'var(--muted)' }}>
                        {st.passed ? '✓' : '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ fontSize: 12.5 }}>
                <strong style={{ color: '#d97706' }}>อ่าน: </strong>
                <span className="text-muted">
                  {smc.mss.completed_steps === 4
                    ? 'เกิด MSS ครบ 4 ขั้นแล้ว — โครงสร้างเปลี่ยนชัดเจน วางแผนเข้าที่ FVG พร้อม SL ใต้จุดกวาดสภาพคล่อง'
                    : `ผ่านแล้ว ${smc.mss.completed_steps}/4 ขั้น — ระบบจะไม่สร้างสัญญาณหลอกจนกว่าแท่งเทียนจะยืนยันครบทุกขั้น`}
                </span>
              </div>
            </div>

            {/* Card 3: แท่งโมเมนตัม ATR + Candlestick Chart with 2.0x / 2.5x Badges */}
            <div className="card stack-sm">
              <div className="row-between">
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>⚡ แท่งโมเมนตัม (Displacement)</h3>
                  <div className="text-muted mono" style={{ fontSize: 12 }}>{symbol} · {timeframe} · ตัวแท่ง ≥ 1.5× ATR · ATR ปัจจุบัน ${momentumDetail.atrNow}</div>
                </div>
                <span className="tag tag-gold">{momentumDetail.markers.length} แท่งในช่วงนี้</span>
              </div>

              {momentumDetail.markers.length > 0 ? (
                <div>
                  {(() => {
                    const latest = momentumDetail.markers[momentumDetail.markers.length - 1];
                    return (
                      <>
                        <div className={latest.direction === 'BULLISH' ? 'text-green' : 'text-red'} style={{ fontSize: 20, fontWeight: 800 }}>
                          ⚡ {latest.direction === 'BULLISH' ? 'แรงซื้อ' : 'แรงขาย'} {latest.atrMult}× ATR
                        </div>
                        <div className="text-muted mono" style={{ fontSize: 11.5 }}>
                          แท่งล่าสุด · {latest.barsAgo} แท่งก่อน @ {latest.price}
                        </div>
                      </>
                    );
                  })()}
                </div>
              ) : (
                <div className="text-muted" style={{ fontSize: 13 }}>ยังไม่พบแท่งโมเมนตัม ≥ 1.5× ATR ในช่วง 70 แท่งล่าสุด</div>
              )}

              {(() => {
                const slice = momentumDetail.slice;
                if (slice.length < 5) return null;
                const mn = Math.min(...slice.map((c: any) => c.low));
                const mx = Math.max(...slice.map((c: any) => c.high));
                const W = 440;
                const H = 165;
                const sx = (i: number) => 12 + (i / Math.max(1, slice.length - 1)) * (W - 65);
                const sy = (v: number) => H - 16 - ((v - mn) / Math.max(0.01, mx - mn)) * (H - 36);
                const markerByIdx = new Map(momentumDetail.markers.map((m) => [m.index, m]));
                return (
                  <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 165, background: 'var(--surface-2)', borderRadius: 12 }}>
                    {slice.map((c: any, idx: number) => {
                      const x = sx(idx);
                      const bull = c.close >= c.open;
                      const m = markerByIdx.get(idx);
                      const col = m ? (bull ? '#10b981' : '#ef4444') : (bull ? 'rgba(16,185,129,0.55)' : 'rgba(239,68,68,0.55)');
                      const top = sy(Math.max(c.open, c.close));
                      const bot = sy(Math.min(c.open, c.close));
                      return (
                        <g key={idx}>
                          <line x1={x} y1={sy(c.high)} x2={x} y2={sy(c.low)} stroke={col} strokeWidth={m ? '1.6' : '1'} />
                          <rect x={x - (m ? 2.4 : 1.6)} y={top} width={m ? 4.8 : 3.2} height={Math.max(1.5, bot - top)} fill={col} rx={0.6} />
                          {m && (
                            <text
                              x={x}
                              y={Math.max(12, sy(c.high) - 5)}
                              textAnchor="middle"
                              fill={bull ? '#10b981' : '#ef4444'}
                              fontSize="9"
                              fontWeight="800"
                              fontFamily="JetBrains Mono, monospace"
                            >
                              ⚡{m.atrMult}×
                            </text>
                          )}
                        </g>
                      );
                    })}
                    <text x={W - 6} y={18} textAnchor="end" fill="#94a3b8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                      {mx.toFixed(1)}
                    </text>
                    <text x={W - 6} y={H - 8} textAnchor="end" fill="#94a3b8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                      {mn.toFixed(1)}
                    </text>
                  </svg>
                );
              })()}
            </div>

            {/* Card 4: Automated Elliott Wave Counter (ZigZag 0-1-2-3-4-5 -> ABC + 38.2-61.8% Fib Zone) */}
            <div className="card stack-sm">
              <div className="row-between">
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Elliott Wave (นับคลื่นอัตโนมัติ)</h3>
                  <div className="text-muted mono" style={{ fontSize: 12 }}>{symbol} · {timeframe} · ZigZag Swing Pivot + Fibonacci Zone</div>
                </div>
                <span className="tag tag-ai">{elliottWave?.phaseTag || 'กำลังนับ'}</span>
              </div>

              {elliottWave && (
                <>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#818cf8' }}>{elliottWave.headlineTh}</div>

                  {(() => {
                    const closes = elliottWave.closes;
                    const pivs = elliottWave.pivots;
                    const vals = [...closes, elliottWave.fib382, elliottWave.fib618, ...pivs.map((p) => p.price)];
                    const mn = Math.min(...vals);
                    const mx = Math.max(...vals);
                    const W = 440;
                    const H = 185;
                    const sx = (i: number) => 16 + (i / Math.max(1, closes.length - 1)) * (W - 72);
                    const sy = (v: number) => H - 16 - ((v - mn) / Math.max(0.01, mx - mn)) * (H - 36);
                    const priceLine = closes.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
                    const waveLine = pivs.map((p) => `${sx(p.index).toFixed(1)},${sy(p.price).toFixed(1)}`).join(' ');
                    const fibTopY = sy(elliottWave.fib618);
                    const fibBotY = sy(elliottWave.fib382);
                    return (
                      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 185, background: 'var(--surface-2)', borderRadius: 12 }}>
                        {/* Shaded 38.2-61.8% Fibonacci Retracement Zone */}
                        <rect
                          x={16}
                          y={Math.min(fibTopY, fibBotY)}
                          width={W - 72}
                          height={Math.max(14, Math.abs(fibBotY - fibTopY))}
                          fill="rgba(245, 184, 0, 0.16)"
                          stroke="rgba(245, 184, 0, 0.45)"
                          strokeDasharray="4 3"
                          rx={4}
                        />
                        <text
                          x={22}
                          y={Math.min(fibTopY, fibBotY) + 12}
                          fill="#f5b800"
                          fontSize="9.5"
                          fontWeight="700"
                        >
                          โซนปรับฐาน (ย่อ 38.2–61.8%: {elliottWave.fib382}–{elliottWave.fib618})
                        </text>

                        {/* Underlying actual close curve */}
                        <polyline fill="none" stroke="rgba(148,163,184,0.5)" strokeWidth="1.2" points={priceLine} />

                        {/* Elliott Wave Purple ZigZag Path */}
                        <polyline fill="none" stroke="#6366f1" strokeWidth="2.4" strokeLinejoin="round" points={waveLine} />

                        {/* Numbered Wave Nodes (0, 1, 2, 3, 4, 5, A) */}
                        {pivs.map((p, i) => {
                          const cx = sx(p.index);
                          const cy = sy(p.price);
                          return (
                            <g key={i}>
                              <circle cx={cx} cy={cy} r={9} fill="#6366f1" stroke="#ffffff" strokeWidth="1.5" />
                              <text
                                x={cx}
                                y={cy + 3.2}
                                textAnchor="middle"
                                fill="#ffffff"
                                fontSize="9.5"
                                fontWeight="800"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                {p.label}
                              </text>
                            </g>
                          );
                        })}

                        <text x={W - 6} y={18} textAnchor="end" fill="#94a3b8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                          {mx.toFixed(1)}
                        </text>
                        <text x={W - 6} y={H - 8} textAnchor="end" fill="#94a3b8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                          {mn.toFixed(1)}
                        </text>
                      </svg>
                    );
                  })()}

                  <div style={{ fontSize: 12 }}>
                    <strong style={{ color: '#d97706' }}>อ่าน: </strong>
                    <span className="text-muted">{elliottWave.readingTh}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Real Active FVG Zones, Session VWAP & Key Levels Summary Row */}
          <div className="card stack-sm">
            <div className="row-between">
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>โซน FVG สด &amp; ระดับ VWAP / Session</h3>
                <div className="text-muted mono" style={{ fontSize: 11.5 }}>{symbol} · {timeframe} · คำนวณจริงจากแท่งเทียนล่าสุด</div>
              </div>
              <span className="tag tag-ai mono">VWAP {smc.vwap ?? smc.channel.mid}</span>
            </div>

            <div className="grid-4 mono" style={{ fontSize: 12 }}>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 10.5 }}>Session High / Low</div>
                <strong>{smc.session_high ?? smc.smc.bsl} / {smc.session_low ?? smc.smc.ssl}</strong>
              </div>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 10.5 }}>Prev Day H / L</div>
                <strong>{smc.prev_high ?? smc.channel.upper} / {smc.prev_low ?? smc.channel.lower}</strong>
              </div>
              {(smc.smc.fvgs || []).slice(0, 2).map((f: any, i: number) => (
                <div key={i} className="card-soft">
                  <div className={f.side === 'BULLISH' ? 'text-green' : 'text-red'} style={{ fontSize: 10.5, fontWeight: 700 }}>
                    {f.side === 'BULLISH' ? 'Bullish FVG (แนวรับ)' : 'Bearish FVG (แนวต้าน)'}
                  </div>
                  <strong>{f.bottom} – {f.top}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUBTAB 5: สภาพคล่อง (Liquidity Sweeps · Asia Range · Absorption) */}
      {/* ========================================================= */}
      {subtab === 'liquidity' && (() => {
        const vp = computeVolumeProfile(market.candles || []);
        return (
          <div className="grid-2">
            <div className="card stack-sm">
              <div className="row-between">
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>แผนที่สภาพคล่อง (BSL / SSL &amp; Asia Sweep)</h3>
                <span className="tag tag-ai mono">Spot {Number(spotNow).toFixed(2)}</span>
              </div>
              <div className="card-soft row-between mono">
                <span className="text-blue">BSL (จุดกวาด Stop ฝั่งบน)</span>
                <strong>{smc.smc.bsl} ({(smc.smc.bsl - spotNow) >= 0 ? '+' : ''}{(smc.smc.bsl - spotNow).toFixed(2)})</strong>
              </div>
              <div className="card-soft row-between mono">
                <span className="text-red">SSL (จุดกวาด Stop ฝั่งล่าง)</span>
                <strong>{smc.smc.ssl} ({(smc.smc.ssl - spotNow).toFixed(2)})</strong>
              </div>
              {asiaRange && (
                <div className="card-soft row-between mono">
                  <span style={{ color: '#8b5cf6', fontWeight: 700 }}>Asia Range (06:00–13:00)</span>
                  <strong>{asiaRange.low} – {asiaRange.high} (${asiaRange.range_usd})</strong>
                </div>
              )}
              <div className="card-soft" style={{ fontSize: 12.5, borderLeft: '3px solid var(--gold)' }}>
                สถานะ Sweep ล่าสุด:{' '}
                <strong>
                  {smc.smc.recent_sweep_bull
                    ? '⚡ กวาด SSL ฝั่งล่างแล้ว (Bullish Liquidity Sweep — จับตากลับตัวขึ้น)'
                    : smc.smc.recent_sweep_bear
                      ? '⚡ กวาด BSL ฝั่งบนแล้ว (Bearish Liquidity Sweep — จับตากลับตัวลง)'
                      : 'กำลังสะสมสภาพคล่องในกรอบ — รอเจ้ามือกวาด SL นอกขอบก่อนเข้าจริง'}
                </strong>
              </div>
            </div>

            <div className="card stack-sm">
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>โซน FVG สด &amp; Institutional Absorption</h3>
              {(smc.smc.fvgs || []).map((f: any, i: number) => (
                <div key={`fvg-${i}`} className="card-soft row-between mono" style={{ fontSize: 12 }}>
                  <span className={f.side === 'BULLISH' ? 'text-green' : 'text-red'} style={{ fontWeight: 700 }}>
                    {f.side === 'BULLISH' ? '▲ Bullish FVG (แนวรับ)' : '▼ Bearish FVG (แนวต้าน)'}
                  </span>
                  <strong>{f.bottom} – {f.top}</strong>
                </div>
              ))}
              {vp && vp.absorptionZones.length > 0 ? (
                vp.absorptionZones.map((az, idx) => (
                  <div key={`az-${idx}`} className="card-soft row-between mono" style={{ fontSize: 12, borderLeft: `3px solid ${az.side === 'BUY_ABSORB' ? 'var(--green)' : 'var(--red)'}` }}>
                    <span className={az.side === 'BUY_ABSORB' ? 'text-green' : 'text-red'}>
                      {az.side === 'BUY_ABSORB' ? 'Buy Absorption (ไส้ล่างดูดซับ)' : 'Sell Absorption (ไส้บนดูดซับ)'}
                    </span>
                    <strong>Spot {az.price.toFixed(2)}</strong>
                  </div>
                ))
              ) : (
                <div className="card-soft text-muted" style={{ fontSize: 12 }}>ยังไม่พบแท่ง Absorption ผิดปกติใน 48 แท่งล่าสุด</div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ========================================================= */}
      {/* SUBTAB 6: วอลุ่ม & VWAP (Real Session VWAP + Order Flow Profile) */}
      {/* ========================================================= */}
      {subtab === 'vwap' && (() => {
        const vp = computeVolumeProfile(market.candles || []);
        const vwapMid = Number(smc.vwap ?? smc.channel.mid);
        const sigma = Math.max(2, Math.abs(smc.channel.upper - smc.channel.mid) / 2);
        return (
          <div className="grid-2">
            <div className="card stack-sm">
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Session VWAP &amp; Deviation Bands</h3>
              <div className="card-soft row-between mono">
                <span className="text-red">VWAP +2σ (Overextended บน)</span>
                <strong className="text-red">{(vwapMid + sigma * 2).toFixed(2)}</strong>
              </div>
              <div className="card-soft row-between mono">
                <span className="text-red">VWAP +1σ (ขอบบน)</span>
                <strong>{(vwapMid + sigma).toFixed(2)}</strong>
              </div>
              <div className="card-soft row-between mono" style={{ borderLeft: '3px solid var(--gold)' }}>
                <span className="text-gold" style={{ fontWeight: 700 }}>Session VWAP (ต้นทุนเฉลี่ยสถาบัน)</span>
                <strong className="text-gold">{vwapMid.toFixed(2)}</strong>
              </div>
              <div className="card-soft row-between mono">
                <span className="text-green">VWAP -1σ (ขอบล่าง)</span>
                <strong>{(vwapMid - sigma).toFixed(2)}</strong>
              </div>
              <div className="card-soft row-between mono">
                <span className="text-green">VWAP -2σ (Overextended ล่าง)</span>
                <strong className="text-green">{(vwapMid - sigma * 2).toFixed(2)}</strong>
              </div>
              <div className="card-soft" style={{ fontSize: 12 }}>
                สถานะราคาสด ({Number(spotNow).toFixed(2)}):{' '}
                <strong className={spotNow >= vwapMid ? 'text-green' : 'text-red'}>
                  {spotNow >= vwapMid ? 'ยืนเหนือ VWAP — ฝั่งซื้อคุมต้นทุนเฉลี่ย' : 'อยู่ใต้ VWAP — ฝั่งขายคุมต้นทุนเฉลี่ย'}
                </strong>
              </div>
            </div>

            <div className="card stack-sm">
              <div className="row-between">
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Order Flow Volume Profile (120 แท่งสด)</h3>
                {vp && <span className="tag tag-gold mono">POC {vp.poc}</span>}
              </div>
              {vp && (
                <>
                  <div className="grid-3 mono" style={{ fontSize: 12 }}>
                    <div className="card-soft"><div className="text-muted" style={{ fontSize: 10 }}>VAH</div><strong style={{ color: '#fb923c' }}>{vp.vah}</strong></div>
                    <div className="card-soft" style={{ borderColor: '#f97316' }}><div className="text-muted" style={{ fontSize: 10 }}>POC</div><strong style={{ color: '#f97316' }}>{vp.poc}</strong></div>
                    <div className="card-soft"><div className="text-muted" style={{ fontSize: 10 }}>VAL</div><strong style={{ color: '#fb923c' }}>{vp.val}</strong></div>
                  </div>
                  <div className="stack-sm" style={{ gap: 3 }}>
                    {[...vp.bins].reverse().filter((_, i) => i % 2 === 0).slice(0, 12).map((b) => {
                      const maxV = Math.max(1, ...vp.bins.map((x) => x.totalVol));
                      const isPoc = b.price === vp.poc;
                      return (
                        <div key={b.price} className="mono" style={{ display: 'grid', gridTemplateColumns: '64px 1fr 44px', gap: 6, alignItems: 'center', fontSize: 11 }}>
                          <strong style={{ color: isPoc ? '#f97316' : 'var(--fg)' }}>{b.price.toFixed(1)}{isPoc ? '★' : ''}</strong>
                          <div style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: 'var(--border)' }}>
                            <div style={{ width: `${(b.buyVol / maxV) * 100}%`, background: '#10b981' }} />
                            <div style={{ width: `${(b.sellVol / maxV) * 100}%`, background: '#ef4444' }} />
                          </div>
                          <span className="text-muted" style={{ textAlign: 'right', fontSize: 10 }}>{Math.round(b.totalVol)}</span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* ========================================================= */}
      {/* SUBTAB 7: ระดับราคา (Complete Institutional Price Ladder Sorted High -> Low) */}
      {/* ========================================================= */}
      {subtab === 'levels' && (() => {
        const vp = computeVolumeProfile(market.candles || []);
        const rawLevels: { label: string; price: number; type: 'res' | 'sup' | 'pivot' | 'spot'; note: string }[] = [
          { label: 'SPOT NOW (ราคาสดปัจจุบัน)', price: Number(spotNow), type: 'spot', note: market.source },
          { label: 'Session VWAP', price: Number(smc.vwap ?? smc.channel.mid), type: 'pivot', note: 'ต้นทุนเฉลี่ยสถาบัน' },
          { label: 'Session High', price: Number(smc.session_high ?? smc.smc.bsl), type: 'res', note: 'จุดสูงสุดเซสชัน' },
          { label: 'Session Low', price: Number(smc.session_low ?? smc.smc.ssl), type: 'sup', note: 'จุดต่ำสุดเซสชัน' },
          { label: 'BSL (Buy-Side Liquidity)', price: Number(smc.smc.bsl), type: 'res', note: 'จุดกวาด Stop ฝั่งบน' },
          { label: 'SSL (Sell-Side Liquidity)', price: Number(smc.smc.ssl), type: 'sup', note: 'จุดกวาด Stop ฝั่งล่าง' },
        ];
        if (asiaRange?.high) rawLevels.push({ label: 'Asia High', price: asiaRange.high, type: 'res', note: 'ขอบบนรอบเอเชีย' });
        if (asiaRange?.low) rawLevels.push({ label: 'Asia Low', price: asiaRange.low, type: 'sup', note: 'ขอบล่างรอบเอเชีย' });
        if (vp) {
          rawLevels.push({ label: 'Order Flow VAH (70%)', price: vp.vah, type: 'res', note: 'กรอบบน Value Area' });
          rawLevels.push({ label: 'Order Flow POC', price: vp.poc, type: 'pivot', note: 'วอลุ่มหนาที่สุด' });
          rawLevels.push({ label: 'Order Flow VAL (70%)', price: vp.val, type: 'sup', note: 'กรอบล่าง Value Area' });
        }
        if (oiGex) {
          const cw = +(oiGex.call_wall.futures_strike - liveBasis).toFixed(2);
          const pw = +(oiGex.put_wall.futures_strike - liveBasis).toFixed(2);
          const mp = +(oiGex.max_pain.futures_strike - liveBasis).toFixed(2);
          rawLevels.push({ label: '+1SD Upper Move', price: oiGex.upper_1sd, type: 'res', note: 'กรอบ 68% ด้านบน' });
          rawLevels.push({ label: `CME Call Wall (GC ${oiGex.call_wall.futures_strike})`, price: cw, type: 'res', note: `หัก Basis −${Number(liveBasis).toFixed(2)}` });
          rawLevels.push({ label: 'CME Gamma Flip', price: oiGex.gamma_flip_cfd, type: 'pivot', note: oiGex.dealer_regime });
          rawLevels.push({ label: `CME Max Pain (GC ${oiGex.max_pain.futures_strike})`, price: mp, type: 'pivot', note: 'จุดแม่เหล็กหมดอายุ' });
          rawLevels.push({ label: `CME Put Wall (GC ${oiGex.put_wall.futures_strike})`, price: pw, type: 'sup', note: `หัก Basis −${Number(liveBasis).toFixed(2)}` });
          rawLevels.push({ label: '-1SD Lower Move', price: oiGex.lower_1sd, type: 'sup', note: 'กรอบ 68% ด้านล่าง' });
        }
        const sorted = rawLevels.filter((x) => Number.isFinite(x.price) && x.price > 0).sort((a, b) => b.price - a.price);

        return (
          <div className="card stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>บันไดระดับราคาสถาบันครบชุด (เรียงจากสูง → ต่ำ · หัก Basis สดแล้ว)</h3>
                <div className="text-muted" style={{ fontSize: 12 }}>รวม CME OI/GEX + Order Flow POC/VA + VWAP + Asia Range + BSL/SSL เทียบระยะห่างเป็น $ และ pips จาก Spot ปัจจุบัน</div>
              </div>
              <span className="tag tag-gold mono">LIVE LADDER ({sorted.length} ระดับ)</span>
            </div>
            <div className="stack-sm mono" style={{ gap: 5 }}>
              {sorted.map((lvl, idx) => {
                const diff = +(lvl.price - spotNow).toFixed(2);
                const pips = Math.round(diff * (symbol === 'XAUUSD' ? 10 : symbol === 'EURUSD' ? 10000 : 1));
                const isSpot = lvl.type === 'spot';
                return (
                  <div
                    key={`${lvl.label}-${idx}`}
                    className="card-soft row-between"
                    style={{
                      padding: '8px 12px',
                      fontSize: 12.5,
                      borderLeft: `4px solid ${isSpot ? 'var(--gold)' : lvl.type === 'res' ? 'var(--red)' : lvl.type === 'sup' ? 'var(--blue)' : '#f97316'}`,
                      background: isSpot ? 'var(--gold-soft)' : undefined,
                      fontWeight: isSpot ? 800 : 500,
                    }}
                  >
                    <div>
                      <strong>{lvl.label}</strong>
                      <span className="text-muted" style={{ fontSize: 11, marginLeft: 8 }}>{lvl.note}</span>
                    </div>
                    <div className="wrap" style={{ gap: 12 }}>
                      <strong style={{ fontSize: 14 }}>{lvl.price.toFixed(symbol === 'EURUSD' ? 5 : 2)}</strong>
                      <span className={isSpot ? 'text-gold' : diff >= 0 ? 'text-red' : 'text-blue'} style={{ minWidth: 110, textAlign: 'right', fontSize: 11.5 }}>
                        {isSpot ? '● ปัจจุบัน' : `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} (${pips >= 0 ? '+' : ''}${pips}p)`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* ========================================================= */}
      {/* SUBTAB 8: รูปแบบกราฟ 25 แบบ (Exact image_7.png!)           */}
      {/* ========================================================= */}
      {subtab === 'patterns' && (
        <div className="stack-md">
          <div className="section-heading" style={{ marginBottom: 0 }}>
            <h1>รูปแบบกราฟ 25 แบบ</h1>
            <div className="section-accent-bar" />
            <p>รูปทรงราคาคลาสสิก 25 แบบ พร้อมภาพร่าง วิธีเทรด ผลทดสอบย้อนหลัง + ตัวกรอง TLaB EV และแบบที่เจอสดในทองตอนนี้</p>
          </div>

          {/* Exact image_7.png Lavender-Tint Summary Card */}
          <div className="card-tint row-between" style={{ flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>คู่มือรูปแบบกราฟ 25 แบบ + ตัวกรอง EV</h2>
              <p className="text-muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
                เปรียบเทียบ Win Rate ดิบ 1R (44–57% ใกล้เคียงสุ่ม 47%) กับ <strong>TLaB Filtered EV</strong> เมื่อเกิดร่วมกับ CME OI/SMC
              </p>
            </div>
            <div className="wrap mono">
              <div className="card" style={{ padding: '10px 16px', textAlign: 'center' }}>
                <div style={{ fontSize: 20, fontWeight: 800 }}>{revCount}</div>
                <div className="text-muted" style={{ fontSize: 11 }}>กลับตัว</div>
              </div>
              <div className="card" style={{ padding: '10px 16px', textAlign: 'center' }}>
                <div style={{ fontSize: 20, fontWeight: 800 }}>{contCount}</div>
                <div className="text-muted" style={{ fontSize: 11 }}>ไปต่อ</div>
              </div>
              <div className="card" style={{ padding: '10px 16px', textAlign: 'center' }}>
                <div style={{ fontSize: 20, fontWeight: 800 }}>{biCount}</div>
                <div className="text-muted" style={{ fontSize: 11 }}>สองทาง</div>
              </div>
              <div className="card" style={{ padding: '10px 16px', textAlign: 'center', background: 'var(--green-soft)', borderColor: 'var(--green)' }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--green)' }}>{smc.patterns.detected_now_count}</div>
                <div style={{ fontSize: 11, color: 'var(--green)', fontWeight: 700 }}>เจอในทองตอนนี้</div>
              </div>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <div className="wrap">
              {[
                { id: 'all', label: 'ทั้งหมด' },
                { id: 'reversal', label: 'กลับตัว' },
                { id: 'continuation', label: 'ไปต่อ' },
                { id: 'bilateral', label: 'สองทาง' },
                { id: 'live', label: `เจอตอนนี้ (${smc.patterns.detected_now_count})` },
              ].map((f) => (
                <button
                  key={f.id}
                  className={`pill ${patFilter === f.id ? 'active' : ''}`}
                  onClick={() => setPatFilter(f.id as any)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="text-muted" style={{ fontSize: 11.5 }}>
              แถบทดสอบ: Raw 1R (เส้นสุ่ม 47%) → TLaB Filtered Win Rate &amp; Expectancy (R)
            </span>
          </div>

          {/* 5-Column Pattern Cards with Schematic SVGs (Exact image_7.png!) */}
          <div className="grid-5">
            {filteredPatterns.map((p: any) => (
              <div
                key={p.id}
                className="card stack-sm"
                style={{
                  padding: 12,
                  position: 'relative',
                  borderColor: p.detected_now ? 'var(--green)' : 'var(--border)',
                  borderWidth: p.detected_now ? 2 : 1,
                }}
              >
                {p.detected_now && (
                  <span
                    className="tag"
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      background: '#10b981',
                      color: '#ffffff',
                      fontSize: 10.5,
                    }}
                  >
                    ● เจอตอนนี้ · {p.detected_tf}
                  </span>
                )}

                <PatternSvg nameEn={p.name_en} category={p.category} />

                <div>
                  <div style={{ fontWeight: 800, fontSize: 13.5 }}>{p.id} {p.name_th}</div>
                  <div className="text-muted" style={{ fontSize: 11 }}>{p.name_en}</div>
                </div>

                <div>
                  <span className={`tag ${p.category === 'reversal' ? 'tag-red' : p.category === 'continuation' ? 'tag-green' : 'tag-ai'}`}>
                    {p.category === 'reversal' ? 'กลับตัว' : p.category === 'continuation' ? 'ไปต่อ' : 'สองทาง'}
                  </span>
                </div>

                <div className="text-muted" style={{ fontSize: 11.5, minHeight: 34 }}>
                  ตัวกรอง TLaB: <strong style={{ color: 'var(--fg)' }}>{p.filter_rule}</strong>
                </div>

                <div className="stack-sm" style={{ gap: 4, marginTop: 'auto' }}>
                  <div className="row-between mono" style={{ fontSize: 11 }}>
                    <span className="text-muted">ดิบ {p.raw_1r_winrate}%</span>
                    <strong className="text-green">TLaB {p.tlab_filtered_winrate}% (+{p.expected_value_r}R)</strong>
                  </div>
                  <div className="track">
                    <div className="fill" style={{ width: `${p.tlab_filtered_winrate}%`, background: '#10b981' }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
