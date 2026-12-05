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
import { Bell, Maximize2, Minimize2, Trash2 } from 'lucide-react';
import { useAuth } from '../auth';
import { apiPost } from '../api';
import {
  analyzeElliottWave,
  computeTechnicalIndicators,
  computeVolumeProfile,
  detectChartStructureOverlay,
  detectMomentumCandlesDetailed,
  getPriceAlerts,
  playAlertChime,
  savePriceAlerts,
  type SpotPriceAlert,
} from '../tlabAnalytics';
import { TermHint } from './TermHint';
import { TvSuperchartWidget } from './TradingViewWidgets';

interface Props {
  termData: any;
  livePrice?: number;
  liveQuote?: any;
  theme: 'light' | 'dark';
  symbol: string;
  timeframe: string;
  onSymbolChange: (s: string) => void;
  onTimeframeChange: (tf: string) => void;
}

const getIsMobile = () => (typeof window !== 'undefined' ? window.innerWidth < 768 : false);

export const ChartZonesPage: React.FC<Props> = ({
  termData,
  livePrice,
  liveQuote,
  theme,
  symbol,
  timeframe,
  onSymbolChange,
  onTimeframeChange,
}) => {
  const { isAdmin } = useAuth();
  const [isMobile, setIsMobile] = useState<boolean>(() => getIsMobile());
  const [view, setView] = useState<'live' | 'structure'>('live');
  const [expanded, setExpanded] = useState(false);
  const [pivotMode, setPivotMode] = useState<'classic' | 'fibonacci' | 'camarilla'>('classic');
  const [chartEngine, setChartEngine] = useState<'tlab' | 'tradingview'>('tlab');
  const [overlays, setOverlays] = useState(() => {
    const mob = getIsMobile();
    return {
      ema: true,
      obFvg: true,
      bslSsl: true,
      bos: !mob,
      orderFlow: true,
      atrEnvelope: !mob,
      session: !mob,
      weekly: false,
      channel: true,
    };
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsMobile(getIsMobile());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const mainChartHeight = isMobile ? (expanded ? 480 : 360) : (expanded ? 560 : 410);

  // Price alerts state
  const [showAlerts, setShowAlerts] = useState(false);
  const [alerts, setAlerts] = useState<SpotPriceAlert[]>(() => getPriceAlerts());
  const [alertPrice, setAlertPrice] = useState('');
  const [alertDir, setAlertDir] = useState<'above' | 'below'>('above');
  const [alertLabel, setAlertLabel] = useState('');
  const [triggeredBanner, setTriggeredBanner] = useState('');

  const mainChartRef = useRef<HTMLDivElement | null>(null);
  const mainChartApiRef = useRef<any>(null);
  const mainSeriesRef = useRef<any>(null);
  const mainLastBarRef = useRef<any>(null);
  const rsiChartRef = useRef<HTMLDivElement | null>(null);
  const macdChartRef = useRef<HTMLDivElement | null>(null);

  const candles = termData?.market?.candles || [];
  const volProfile = useMemo(() => computeVolumeProfile(candles), [candles]);
  const techIndicators = useMemo(() => computeTechnicalIndicators(candles), [candles]);
  const structureOverlay = useMemo(() => detectChartStructureOverlay(candles), [candles]);
  const elliottWave = useMemo(() => analyzeElliottWave(candles), [candles]);
  const momentumDetail = useMemo(() => detectMomentumCandlesDetailed(candles), [candles]);

  // Monitor live Spot ticks against active user alerts
  useEffect(() => {
    if (!livePrice || alerts.length === 0) return;
    let changed = false;
    const updated = alerts.map((a) => {
      if (a.triggered) return a;
      const hit = (a.direction === 'above' && livePrice >= a.price) || (a.direction === 'below' && livePrice <= a.price);
      if (hit) {
        changed = true;
        playAlertChime();
        setTriggeredBanner(`แจ้งเตือนราคา Spot แตะระดับ! ${symbol} ${livePrice.toFixed(2)} (${a.label})`);
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification(`TLaB Price Alert · ${symbol}`, { body: `${livePrice.toFixed(2)} — ${a.label}` });
          } catch {
            // ignore
          }
        }
        if (isAdmin) {
          apiPost('/api/integrations/telegram-test', {
            message: `TLaB Price Alert\n${symbol} Spot: <b>${livePrice.toFixed(2)}</b>\n${a.label}`,
          }).catch(() => {});
        }
        return { ...a, triggered: true, triggeredAt: new Date().toLocaleTimeString('th-TH', { hour12: false }) };
      }
      return a;
    });
    if (changed) {
      setAlerts(updated);
      savePriceAlerts(updated);
    }
  }, [livePrice, symbol]);

  // Mount Interactive Candlestick + Order Flow POC/VA + ATR Envelope + BOS/Sweep + Synced RSI & MACD
  useEffect(() => {
    if (view !== 'live' || chartEngine !== 'tlab' || !candles.length) return;
    const el = mainChartRef.current;
    const elRsi = rsiChartRef.current;
    const elMacd = macdChartRef.current;
    if (!el || !elRsi || !elMacd) return;

    const isDark = theme === 'dark';
    const bg = isDark ? '#0d1016' : '#ffffff';
    const text = isDark ? '#94a3b8' : '#64748b';
    const grid = isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.05)';
    const border = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(24,22,18,0.10)';
    const showMinorAxis = !isMobile;

    const chart = createChart(el, {
      width: Math.max(260, el.clientWidth),
      height: mainChartHeight,
      layout: { background: { type: ColorType.Solid, color: bg }, textColor: text, fontFamily: "'JetBrains Mono', monospace", fontSize: isMobile ? 10 : 11 },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderColor: border, minimumWidth: isMobile ? 54 : 68 },
      timeScale: { borderColor: border, timeVisible: true },
    });
    mainChartApiRef.current = chart;

    const cs = chart.addSeries(CandlestickSeries, {
      upColor: '#059669',
      downColor: '#e11d48',
      borderVisible: false,
      wickUpColor: '#059669',
      wickDownColor: '#e11d48',
    });
    const formatted = candles.map((c: any) => ({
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
      const e20 = chart.addSeries(LineSeries, { color: '#d99b00', lineWidth: 1, title: 'EMA20', lastValueVisible: showMinorAxis, priceLineVisible: false });
      e20.setData(termData.smc.series.ema20.map((d: any) => ({ time: d.time as UTCTimestamp, value: d.value })));
      const e50 = chart.addSeries(LineSeries, { color: '#6366f1', lineWidth: 1, title: 'EMA50', lastValueVisible: showMinorAxis, priceLineVisible: false });
      e50.setData(termData.smc.series.ema50.map((d: any) => ({ time: d.time as UTCTimestamp, value: d.value })));
      if (termData.smc.series.ema200) {
        const e200 = chart.addSeries(LineSeries, { color: '#0ea5e9', lineWidth: 1, title: 'EMA200', lastValueVisible: showMinorAxis, priceLineVisible: false });
        e200.setData(termData.smc.series.ema200.map((d: any) => ({ time: d.time as UTCTimestamp, value: d.value })));
      }
    }

    const allMarkers: any[] = [];
    if (overlays.bos) allMarkers.push(...structureOverlay.bosMarkers);
    if (overlays.bslSsl) allMarkers.push(...structureOverlay.sweepMarkers);
    if (allMarkers.length > 0) {
      allMarkers.sort((a, b) => a.time - b.time);
      try {
        createSeriesMarkers(cs, allMarkers.map((m) => ({ ...m, time: m.time as UTCTimestamp })));
      } catch {
        // ignore
      }
    }

    if (overlays.orderFlow && volProfile) {
      cs.createPriceLine({ price: volProfile.poc, color: '#e5a400', lineWidth: 2, lineStyle: LineStyle.Solid, axisLabelVisible: true, title: isMobile ? 'POC' : 'Order Flow POC' });
      cs.createPriceLine({ price: volProfile.vah, color: '#f97316', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: showMinorAxis, title: isMobile ? 'VAH' : 'VAH (70%)' });
      cs.createPriceLine({ price: volProfile.val, color: '#f97316', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: showMinorAxis, title: isMobile ? 'VAL' : 'VAL (70%)' });
    }

    if (overlays.atrEnvelope && termData.smc?.vwap && Number(termData.adr?.adr_usd) > 0) {
      const meanDay = Number(termData.smc.vwap);
      const sd = Number(termData.adr.adr_usd) * 0.45;
      cs.createPriceLine({ price: +(meanDay + sd).toFixed(2), color: '#94a3b8', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: showMinorAxis, title: '+1SD กรอบวัน' });
      cs.createPriceLine({ price: meanDay, color: '#64748b', lineWidth: 1, lineStyle: LineStyle.LargeDashed, axisLabelVisible: showMinorAxis, title: 'VWAP ค่าเฉลี่ยวัน' });
      cs.createPriceLine({ price: +(meanDay - sd).toFixed(2), color: '#94a3b8', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: showMinorAxis, title: '-1SD กรอบวัน' });
    }

    if (overlays.bslSsl && termData.smc?.smc) {
      cs.createPriceLine({ price: termData.smc.smc.bsl, color: '#e11d48', lineWidth: 2, lineStyle: LineStyle.Solid, axisLabelVisible: true, title: isMobile ? 'BSL' : 'โซนต้าน BSL' });
      cs.createPriceLine({ price: termData.smc.smc.ssl, color: '#059669', lineWidth: 2, lineStyle: LineStyle.Solid, axisLabelVisible: true, title: isMobile ? 'SSL' : 'โซนรับ SSL' });
    }

    if (overlays.obFvg && termData.smc?.smc?.fvgs) {
      (termData.smc.smc.fvgs || []).slice(0, 2).forEach((f: any) => {
        cs.createPriceLine({
          price: +((f.top + f.bottom) / 2).toFixed(2),
          color: f.side === 'BULLISH' ? '#059669' : '#e11d48',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: showMinorAxis,
          title: f.side === 'BULLISH' ? 'FVG แนวรับ' : 'FVG แนวต้าน',
        });
      });
    }

    if (overlays.session && termData.asia_range?.high && termData.asia_range?.low) {
      cs.createPriceLine({ price: termData.asia_range.high, color: '#8b5cf6', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: showMinorAxis, title: 'Asia H' });
      cs.createPriceLine({ price: termData.asia_range.low, color: '#8b5cf6', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: showMinorAxis, title: 'Asia L' });
    }

    if (overlays.weekly && structureOverlay.weeklyOpen) {
      cs.createPriceLine({ price: structureOverlay.weeklyOpen, color: '#64748b', lineWidth: 1, lineStyle: LineStyle.LargeDashed, axisLabelVisible: showMinorAxis, title: 'เปิดสัปดาห์' });
      if (structureOverlay.prevWeekHigh) cs.createPriceLine({ price: structureOverlay.prevWeekHigh, color: '#475569', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: showMinorAxis, title: 'High ก่อนหน้า' });
      if (structureOverlay.prevWeekLow) cs.createPriceLine({ price: structureOverlay.prevWeekLow, color: '#475569', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: showMinorAxis, title: 'Low ก่อนหน้า' });
    }

    if (overlays.channel && structureOverlay.diagonalUpper.length >= 2) {
      const diagUp = chart.addSeries(LineSeries, { color: '#e11d48', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      diagUp.setData(structureOverlay.diagonalUpper.map((d) => ({ time: d.time as UTCTimestamp, value: d.value })));
      const diagDn = chart.addSeries(LineSeries, { color: '#059669', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      diagDn.setData(structureOverlay.diagonalLower.map((d) => ({ time: d.time as UTCTimestamp, value: d.value })));
    }

    alerts.filter((a) => !a.triggered).forEach((a) => {
      cs.createPriceLine({ price: a.price, color: '#ec4899', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: `🔔 ${a.label}` });
    });

    chart.timeScale().fitContent();

    const rsiChart = createChart(elRsi, {
      width: elRsi.clientWidth,
      height: 82,
      layout: { background: { type: ColorType.Solid, color: bg }, textColor: text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderColor: border },
      timeScale: { visible: false },
    });
    const rsiLine = rsiChart.addSeries(LineSeries, { color: '#6366f1', lineWidth: 1.5 as any, title: 'RSI 14' });
    const rsiData = termData.smc?.series?.rsi14?.length ? termData.smc.series.rsi14 : techIndicators.rsi14;
    rsiLine.setData(rsiData.map((d: any) => ({ time: d.time as UTCTimestamp, value: d.value })));
    rsiLine.createPriceLine({ price: 70, color: '#e11d48', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false });
    rsiLine.createPriceLine({ price: 30, color: '#059669', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false });
    rsiChart.timeScale().fitContent();

    const macdChart = createChart(elMacd, {
      width: elMacd.clientWidth,
      height: 82,
      layout: { background: { type: ColorType.Solid, color: bg }, textColor: text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderColor: border },
      timeScale: { borderColor: border, timeVisible: true },
    });
    const macdHist = macdChart.addSeries(HistogramSeries, { title: 'MACD' });
    const histData = termData.smc?.series?.macd_hist?.length ? termData.smc.series.macd_hist : techIndicators.macdHist;
    macdHist.setData(histData.map((d: any) => ({ time: d.time as UTCTimestamp, value: d.value, color: d.value >= 0 ? '#059669' : '#e11d48' })));
    macdChart.timeScale().fitContent();

    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (range) {
        try {
          rsiChart.timeScale().setVisibleLogicalRange(range);
          macdChart.timeScale().setVisibleLogicalRange(range);
        } catch {
          // ignore
        }
      }
    });

    const syncWidths = () => {
      if (el.clientWidth > 0) chart.applyOptions({ width: el.clientWidth });
      if (elRsi.clientWidth > 0) rsiChart.applyOptions({ width: elRsi.clientWidth });
      if (elMacd.clientWidth > 0) macdChart.applyOptions({ width: elMacd.clientWidth });
    };
    const ro = new ResizeObserver(syncWidths);
    ro.observe(el);
    ro.observe(elRsi);
    ro.observe(elMacd);
    window.addEventListener('resize', syncWidths);
    const rafId = window.requestAnimationFrame(syncWidths);

    return () => {
      mainChartApiRef.current = null;
      mainSeriesRef.current = null;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncWidths);
      ro.disconnect();
      chart.remove();
      rsiChart.remove();
      macdChart.remove();
    };
  }, [view, chartEngine, termData, theme, overlays, volProfile, structureOverlay, techIndicators, alerts, expanded, isMobile, mainChartHeight]);

  // Live tick update
  useEffect(() => {
    if (view !== 'live' || chartEngine !== 'tlab' || !livePrice || !mainSeriesRef.current || !mainLastBarRef.current) return;
    const prev = mainLastBarRef.current;
    if (Math.abs(livePrice - prev.close) / Math.max(1, prev.close) > 0.015) return;
    const tfSec = timeframe === 'M5' ? 300 : timeframe === 'H1' ? 3600 : timeframe === 'H4' ? 14400 : 900;
    const bucket = (Math.floor(Date.now() / 1000 / tfSec) * tfSec) as UTCTimestamp;
    const nextBar =
      bucket > prev.time
        ? { time: bucket, open: prev.close, high: Math.max(prev.close, livePrice), low: Math.min(prev.close, livePrice), close: livePrice }
        : { ...prev, close: livePrice, high: Math.max(prev.high, livePrice), low: Math.min(prev.low, livePrice) };
    mainLastBarRef.current = nextBar;
    try {
      mainSeriesRef.current.update(nextBar);
    } catch {
      // ignore
    }
  }, [view, chartEngine, livePrice, timeframe]);

  if (!termData) {
    return <div className="card text-muted">กำลังโหลดกราฟสดและโซนสภาพคล่อง...</div>;
  }

  // No candles: nothing to analyse. Say so and offer TradingView's own live chart.
  if (!termData.smc) {
    return (
      <div className="stack-md">
        <div className="wrap" style={{ gap: 6 }}>
          {['XAUUSD', 'EURUSD', 'USDJPY', 'BTCUSD'].map((s) => (
            <button key={s} className={`pill ${symbol === s ? 'active' : ''}`} onClick={() => onSymbolChange(s)}>
              {s === 'XAUUSD' ? 'ทอง (XAU)' : s === 'BTCUSD' ? 'BTC' : s}
            </button>
          ))}
          <span className="text-muted">|</span>
          {['M5', 'M15', 'H1', 'H4'].map((tf) => (
            <button key={tf} className={`pill ${timeframe === tf ? 'active' : ''}`} onClick={() => onTimeframeChange(tf)}>
              {tf}
            </button>
          ))}
        </div>
        <div className="card stack-sm">
          <strong>ไม่มีข้อมูลแท่งเทียนล่าสุดสำหรับ {symbol}</strong>
          <div className="text-muted" style={{ fontSize: 12.5 }}>
            จึงยังไม่คำนวณโซนและโครงสร้าง ระบบจะลองใหม่อัตโนมัติ ระหว่างนี้ดูกราฟของ TradingView ด้านล่างได้
          </div>
        </div>
        <TvSuperchartWidget
          symbol={symbol === 'XAUUSD' ? 'OANDA:XAUUSD' : symbol === 'BTCUSD' ? 'BINANCE:BTCUSDT' : `FX:${symbol}`}
          interval={timeframe === 'M5' ? '5' : timeframe === 'H1' ? '60' : timeframe === 'H4' ? '240' : '15'}
          theme={theme}
          height={480}
        />
      </div>
    );
  }

  const { market, smc, asia_range: asiaRange } = termData;
  const spotNow = Number(livePrice || market.price || 0);

  const addAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const px = parseFloat(alertPrice);
    if (!Number.isFinite(px) || px <= 0) return;
    const next: SpotPriceAlert[] = [
      {
        id: String(Date.now()),
        price: +px.toFixed(2),
        direction: alertDir,
        label: alertLabel.trim() || `${alertDir === 'above' ? 'ทะลุขึ้น' : 'หลุดลง'} ${px.toFixed(2)}`,
        triggered: false,
        createdAt: new Date().toLocaleTimeString('th-TH', { hour12: false }),
      },
      ...alerts,
    ];
    setAlerts(next);
    savePriceAlerts(next);
    setAlertPrice('');
    setAlertLabel('');
  };

  const removeAlert = (id: string) => {
    const next = alerts.filter((a) => a.id !== id);
    setAlerts(next);
    savePriceAlerts(next);
  };

  return (
    <div className="stack-md">
      {triggeredBanner && (
        <div className="card-soft row-between" style={{ borderColor: 'var(--gold)', background: 'var(--gold-soft)', fontWeight: 700, fontSize: 13 }}>
          <span>{triggeredBanner}</span>
          <button className="pill" onClick={() => setTriggeredBanner('')}>รับทราบ</button>
        </div>
      )}

      {/* Clean Header + 2-View Switch (ZERO 9-tab clutter!) */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="subtab-bar" style={{ marginBottom: 0 }}>
          <button className={`subtab-btn ${view === 'live' ? 'active' : ''}`} onClick={() => setView('live')}>
            กราฟสด &amp; โซนสภาพคล่อง
          </button>
          <button className={`subtab-btn ${view === 'structure' ? 'active' : ''}`} onClick={() => setView('structure')}>
            โครงสร้าง Channel · MSS · Elliott Wave
          </button>
        </div>

        <div className="wrap" style={{ gap: 6 }}>
          {['XAUUSD', 'EURUSD', 'USDJPY', 'BTCUSD'].map((s) => (
            <button key={s} className={`pill ${symbol === s ? 'active' : ''}`} onClick={() => onSymbolChange(s)}>
              {s === 'XAUUSD' ? 'ทอง (XAU)' : s === 'BTCUSD' ? 'BTC' : s}
            </button>
          ))}
          <span className="text-muted">|</span>
          {['M5', 'M15', 'H1', 'H4'].map((tf) => (
            <button key={tf} className={`pill ${timeframe === tf ? 'active' : ''}`} onClick={() => onTimeframeChange(tf)}>
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* ========================================================= */}
      {/* VIEW 1: LIVE CHART + ORDER FLOW LADDER + RSI/MACD + MTF   */}
      {/* ========================================================= */}
      {view === 'live' && (
        <div className="stack-md">
          <div className="card stack-sm tlab-chart-card">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div className="wrap" style={{ gap: 8 }}>
                <strong style={{ fontSize: 17 }}>{symbol} · {symbol === 'XAUUSD' ? 'ทองคำโลก' : symbol}</strong>
                <span className="mono" style={{ fontSize: 19, fontWeight: 900 }}>
                  {spotNow ? spotNow.toFixed(symbol === 'EURUSD' ? 5 : 2) : 'ไม่มีข้อมูลล่าสุด'}
                </span>
                {market.stale ? (
                  <span className="tag tag-gold mono" style={{ fontSize: 10.5 }}>ข้อมูล ณ {market.as_of || 'รอบก่อน'} ไม่ใช่ราคาสด</span>
                ) : (
                  <span className={`tag mono ${market.change_24h_pct >= 0 ? 'tag-green' : 'tag-red'}`}>
                    {market.change_24h_pct >= 0 ? '+' : ''}{market.change_24h_pct}% 24 ชม.
                  </span>
                )}
                {(liveQuote?.bid ?? market.bid) && (liveQuote?.ask ?? market.ask) ? (
                  <span className="tag tag-muted mono" style={{ fontSize: 10.5 }}>
                    Bid {Number(liveQuote?.bid ?? market.bid).toFixed(symbol === 'EURUSD' ? 5 : 2)} / Ask {Number(liveQuote?.ask ?? market.ask).toFixed(symbol === 'EURUSD' ? 5 : 2)}
                    {(liveQuote?.spread_points ?? market.spread_points) != null && ` · Spread ${Number(liveQuote?.spread_points ?? market.spread_points).toFixed(0)} pts`}
                  </span>
                ) : null}
              </div>

              <div className="wrap" style={{ gap: 6 }}>
                <button className={`pill ${chartEngine === 'tlab' ? 'active' : ''}`} onClick={() => setChartEngine('tlab')}>
                  กราฟ TLaB + โซนสด
                </button>
                <button className={`pill ${chartEngine === 'tradingview' ? 'active' : ''}`} onClick={() => setChartEngine('tradingview')}>
                  TradingView สด
                </button>
                {chartEngine === 'tlab' && (
                  <button className="pill" onClick={() => setExpanded(!expanded)} title="ขยาย/ย่อความสูงกราฟ">
                    {expanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />} {expanded ? 'ย่อกราฟ' : 'ขยายกราฟ'}
                  </button>
                )}
                <button
                  className={`pill ${showAlerts ? 'active' : ''}`}
                  onClick={() => {
                    setShowAlerts(!showAlerts);
                    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
                      Notification.requestPermission().catch(() => {});
                    }
                  }}
                >
                  <Bell size={12} /> ตั้งแจ้งเตือน ({alerts.filter((a) => !a.triggered).length})
                </button>
              </div>
            </div>

            {showAlerts && (
              <div className="card-soft stack-sm" style={{ borderLeft: '4px solid #ec4899' }}>
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <strong style={{ fontSize: 13 }}>ตั้งแจ้งเตือนราคา Spot (เสียงเตือนบนเว็บ)</strong>
                  <div className="wrap" style={{ gap: 5 }}>
                    <button className="pill" style={{ fontSize: 11 }} onClick={() => { setAlertPrice(String(smc.smc.bsl)); setAlertDir('above'); setAlertLabel(`แตะโซนต้าน BSL ${smc.smc.bsl}`); }}>
                      + โซนต้าน ({smc.smc.bsl})
                    </button>
                    {volProfile && (
                      <button className="pill" style={{ fontSize: 11 }} onClick={() => { setAlertPrice(String(volProfile.poc)); setAlertDir(volProfile.poc >= spotNow ? 'above' : 'below'); setAlertLabel(`แตะ POC ${volProfile.poc}`); }}>
                        + POC ({volProfile.poc})
                      </button>
                    )}
                    <button className="pill" style={{ fontSize: 11 }} onClick={() => { setAlertPrice(String(smc.smc.ssl)); setAlertDir('below'); setAlertLabel(`แตะโซนรับ SSL ${smc.smc.ssl}`); }}>
                      + โซนรับ ({smc.smc.ssl})
                    </button>
                  </div>
                </div>
                <form onSubmit={addAlert} className="wrap" style={{ gap: 8 }}>
                  <select className="select" style={{ width: 145 }} value={alertDir} onChange={(e) => setAlertDir(e.target.value as any)}>
                    <option value="above">ราคาขึ้นแตะ ≥</option>
                    <option value="below">ราคาลงแตะ ≤</option>
                  </select>
                  <input className="input mono" style={{ width: 125 }} type="number" step="0.1" placeholder={spotNow.toFixed(2)} value={alertPrice} onChange={(e) => setAlertPrice(e.target.value)} required />
                  <input className="input" style={{ flex: 1, minWidth: 160 }} placeholder="บันทึกช่วยจำ (เช่น รอแท่ง H1 ปิด)" value={alertLabel} onChange={(e) => setAlertLabel(e.target.value)} />
                  <button type="submit" className="btn btn-gold btn-sm">เพิ่มแจ้งเตือน</button>
                </form>
                {alerts.length > 0 && (
                  <div className="wrap" style={{ gap: 6 }}>
                    {alerts.map((a) => (
                      <span key={a.id} className={`tag mono ${a.triggered ? 'tag-green' : 'tag-ai'}`} style={{ gap: 6 }}>
                        {a.triggered ? '✓ แตะแล้ว' : a.direction === 'above' ? '▲' : '▼'} {a.price.toFixed(2)} · {a.label}
                        <button onClick={() => removeAlert(a.id)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, display: 'inline-flex' }}>
                          <Trash2 size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Colored Overlay Toggle Pills */}
            {chartEngine === 'tlab' && (
              <div className="tlab-overlay-chips" role="toolbar" aria-label="ตัวกรองเลเยอร์กราฟ">
                {[
                  { key: 'orderFlow', label: 'Order Flow POC/VA', col: '#e5a400' },
                  { key: 'bslSsl', label: 'BSL/SSL · กวาด ⚡', col: '#2563eb' },
                  { key: 'bos', label: 'BOS / CHoCH', col: '#6366f1' },
                  { key: 'ema', label: 'EMA 20/50/200', col: '#d97706' },
                  { key: 'obFvg', label: 'OB · FVG', col: '#059669' },
                  { key: 'atrEnvelope', label: 'กรอบ ±1SD / VWAP', col: '#64748b' },
                  { key: 'session', label: 'กรอบเอเชีย', col: '#8b5cf6' },
                  { key: 'weekly', label: 'เปิดสัปดาห์ / H-L ก่อน', col: '#334155' },
                  { key: 'channel', label: 'ช่องแนวโน้ม', col: '#e11d48' },
                ].map((o) => {
                  const active = (overlays as any)[o.key];
                  return (
                    <button
                      key={o.key}
                      className={`pill ${active ? 'is-on' : ''}`}
                      style={active ? { borderColor: o.col, background: 'var(--surface-2)', color: 'var(--fg)' } : undefined}
                      onClick={() => setOverlays({ ...overlays, [o.key]: !active })}
                    >
                      <span className="dot" style={{ background: o.col }} />
                      {o.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Main Chart + Responsive Order Flow Volume Profile Ladder (side-by-side >= 1024px, stacked below < 1024px) */}
            <div className={`tlab-chart-grid ${chartEngine === 'tlab' && volProfile ? 'tlab-chart-grid--split' : ''}`}>
              {chartEngine === 'tlab' ? (
                <div className="tlab-chart-canvas-wrap">
                  <div className="tlab-chart-topbar">
                    <div className="tlab-chart-topbar-left">
                      {overlays.channel && structureOverlay.patternLabelTh ? (
                        <span className="mono tlab-pattern-badge" title={structureOverlay.patternLabelTh}>
                          {structureOverlay.patternLabelTh}
                        </span>
                      ) : (
                        <span className="mono text-muted" style={{ fontSize: 11 }}>
                          {symbol} · {timeframe}
                        </span>
                      )}
                    </div>
                    <div className="tlab-zoom-btns">
                      <button
                        className="pill"
                        style={{ padding: '2px 8px', fontSize: 12 }}
                        onClick={() => {
                          const ts = mainChartApiRef.current?.timeScale();
                          const r = ts?.getVisibleLogicalRange();
                          if (ts && r) ts.setVisibleLogicalRange({ from: r.from - 18, to: r.to + 4 });
                        }}
                        aria-label="ซูมออก"
                      >
                        −
                      </button>
                      <button
                        className="pill"
                        style={{ padding: '2px 8px', fontSize: 12 }}
                        onClick={() => {
                          const ts = mainChartApiRef.current?.timeScale();
                          const r = ts?.getVisibleLogicalRange();
                          if (ts && r && r.to - r.from > 24) ts.setVisibleLogicalRange({ from: r.from + 18, to: r.to });
                        }}
                        aria-label="ซูมเข้า"
                      >
                        +
                      </button>
                      <button className="pill" style={{ padding: '2px 9px', fontSize: 11 }} onClick={() => mainChartApiRef.current?.timeScale().fitContent()}>
                        ล่าสุด
                      </button>
                    </div>
                  </div>
                  <div ref={mainChartRef} className="tlab-main-chart" style={{ width: '100%', height: mainChartHeight }} />
                </div>
              ) : (
                <TvSuperchartWidget
                  symbol={symbol === 'XAUUSD' ? 'OANDA:XAUUSD' : symbol === 'BTCUSD' ? 'BINANCE:BTCUSDT' : `FX:${symbol}`}
                  interval={timeframe === 'M5' ? '5' : timeframe === 'H1' ? '60' : timeframe === 'H4' ? '240' : '15'}
                  theme={theme}
                  height={isMobile ? 400 : 480}
                />
              )}

              {/* Order Flow Volume Profile Ladder (Right sidebar >= 1024px, stacked cleanly below chart < 1024px) */}
              {chartEngine === 'tlab' && volProfile && (
                <div className="tlab-of-ladder">
                  <div className="row-between mono" style={{ fontSize: 10.5, color: 'var(--muted)', paddingBottom: 6, borderBottom: '1px solid var(--border)' }}>
                    <TermHint label="Order Flow (Buy/Sell)" term="POC" size={11} />
                    <span>Spot</span>
                  </div>
                  {(() => {
                    const bins = [...volProfile.bins].reverse().filter((_, i) => i % 2 === 0 || volProfile.bins[volProfile.bins.length - 1 - i]?.price === volProfile.poc).slice(0, 14);
                    const maxV = Math.max(1, ...bins.map((b) => b.totalVol));
                    return bins.map((b) => {
                      const isPoc = b.price === volProfile.poc;
                      const inVa = b.price >= volProfile.val && b.price <= volProfile.vah;
                      const isSpot = Math.abs(b.price - spotNow) <= 4;
                      return (
                        <div
                          key={b.price}
                          className="mono"
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 64px',
                            alignItems: 'center',
                            gap: 6,
                            padding: '2px 4px',
                            borderRadius: 6,
                            background: isPoc ? 'var(--gold-soft)' : isSpot ? 'var(--blue-soft)' : inVa ? 'var(--surface-2)' : 'transparent',
                          }}
                        >
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 1.5, alignItems: 'flex-end' }}>
                            <div style={{ width: `${Math.max(4, (b.buyVol / maxV) * 100)}%`, height: 5, borderRadius: 3, background: '#059669' }} />
                            <div style={{ width: `${Math.max(4, (b.sellVol / maxV) * 100)}%`, height: 5, borderRadius: 3, background: '#e11d48' }} />
                          </div>
                          <div style={{ textAlign: 'right', fontSize: 11, fontWeight: isPoc || isSpot ? 800 : 500, color: isPoc ? 'var(--gold)' : 'var(--fg)' }}>
                            {b.price.toFixed(1)}{isPoc ? ' ★' : ''}
                          </div>
                        </div>
                      );
                    });
                  })()}
                  <div className="text-muted mono" style={{ fontSize: 10, borderTop: '1px solid var(--border)', paddingTop: 5 }}>
                    ★ POC {volProfile.poc} · VA {volProfile.val}–{volProfile.vah}
                  </div>
                </div>
              )}
            </div>

            {/* Synced RSI(14) & MACD Histogram Sub-panes */}
            {chartEngine === 'tlab' && (
              <div className="tlab-subpanes">
                <div className="mono tlab-subpane-head">
                  <span>RSI (14) · ล่าสุด <strong style={{ color: 'var(--fg)' }}>{techIndicators.rsiNow.toFixed(1)}</strong></span>
                  <span>ADX(14): {techIndicators.adxNow} · Stoch %K: {techIndicators.stochKNow}</span>
                </div>
                <div ref={rsiChartRef} style={{ width: '100%', height: 82 }} />
                <div className="mono tlab-subpane-head tlab-subpane-head--sep">
                  <span>MACD Histogram · ล่าสุด <strong className={techIndicators.macdNow >= 0 ? 'text-green' : 'text-red'}>{techIndicators.macdNow >= 0 ? `+${techIndicators.macdNow}` : techIndicators.macdNow}</strong></span>
                  <span>โหวตแท่งปัจจุบัน: {techIndicators.vote.bull}/{techIndicators.vote.total} ขาขึ้น</span>
                </div>
                <div ref={macdChartRef} style={{ width: '100%', height: 82 }} />
              </div>
            )}
          </div>

          {/* Clickable M5 / M15 / H1 / H4 Multi-TF 5-Indicator Vote Cards */}
          <div className="card stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
              <strong style={{ fontSize: 15 }}>ภาพรวมทุกไทม์เฟรม (กดเพื่อสลับกราฟทันที)</strong>
              <span className="text-muted" style={{ fontSize: 12 }}>โหวตจาก EMA · RSI · MACD · ADX · Stochastic</span>
            </div>
            <div className="grid-4">
              {['M5', 'M15', 'H1', 'H4'].map((tf) => {
                const vote = (termData.mtf_votes || []).find((v: any) => v.tf === tf);
                const isActiveTf = timeframe === tf;
                if (!isActiveTf && !vote) {
                  return (
                    <button
                      key={tf}
                      onClick={() => onTimeframeChange(tf)}
                      className="card-soft stack-sm"
                      style={{ textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--fg)', gap: 6 }}
                    >
                      <strong className="mono" style={{ fontSize: 14 }}>{tf}</strong>
                      <div className="text-muted" style={{ fontSize: 11 }}>ไม่มีข้อมูล กดเพื่อคำนวณจากกราฟไทม์เฟรมนี้</div>
                    </button>
                  );
                }
                const isBull = isActiveTf ? techIndicators.vote.bias === 'BULLISH' : vote.bias === 'BULLISH';
                const rsiVal = isActiveTf ? techIndicators.rsiNow : Number(vote.rsi);
                const bullScore: number | null = isActiveTf
                  ? techIndicators.vote.bull
                  : typeof vote.bull_score === 'number'
                    ? vote.bull_score
                    : null;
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
                      <span className={`tag ${isBull ? 'tag-green' : 'tag-red'}`}>{isBull ? 'ขาขึ้น' : 'ขาลง'}{bullScore === null ? '' : ` (${bullScore}/5)`}</span>
                    </div>
                    <div className="text-muted mono" style={{ fontSize: 11 }}>
                      RSI {Number.isFinite(rsiVal) ? rsiVal.toFixed(0) : '—'}
                    </div>
                    {bullScore !== null && (
                      <div style={{ display: 'flex', height: 5, borderRadius: 999, overflow: 'hidden', background: 'var(--border)' }}>
                        <div style={{ width: `${(bullScore / 5) * 100}%`, background: '#059669' }} />
                        <div style={{ width: `${((5 - bullScore) / 5) * 100}%`, background: '#e11d48' }} />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Institutional Pivot Points & Key Levels Cheat Sheet (Classic / Fibonacci / Camarilla) */}
          {(() => {
            let piv = termData?.pivots;
            if (!piv?.classic && candles.length >= 10) {
              const ref = candles.slice(0, Math.max(10, candles.length - 12));
              const h = Math.max(...ref.map((c: any) => c.high));
              const l = Math.min(...ref.map((c: any) => c.low));
              const cl = ref[ref.length - 1].close;
              const rng = Math.max(0.01, h - l);
              const p = (h + l + cl) / 3;
              const rd = (v: number) => +v.toFixed(symbol === 'EURUSD' ? 5 : 2);
              piv = {
                ref_date: 'Prior Session',
                prev_high: rd(h),
                prev_low: rd(l),
                prev_close: rd(cl),
                classic: { r3: rd(h + 2 * (p - l)), r2: rd(p + rng), r1: rd(2 * p - l), p: rd(p), s1: rd(2 * p - h), s2: rd(p - rng), s3: rd(l - 2 * (h - p)) },
                fibonacci: { r3: rd(p + rng), r2: rd(p + 0.618 * rng), r1: rd(p + 0.382 * rng), p: rd(p), s1: rd(p - 0.382 * rng), s2: rd(p - 0.618 * rng), s3: rd(p - rng) },
                camarilla: { r3: rd(cl + (rng * 1.1) / 4), r2: rd(cl + (rng * 1.1) / 6), r1: rd(cl + (rng * 1.1) / 12), p: rd(p), s1: rd(cl - (rng * 1.1) / 12), s2: rd(cl - (rng * 1.1) / 6), s3: rd(cl - (rng * 1.1) / 4) },
              };
            }
            if (!piv?.classic) return null;
            const lv = piv[pivotMode] || piv.classic;
            const rows = [
              { k: 'R3', label: 'ต้านสุดโต่ง R3', px: lv.r3, tone: 'red' },
              { k: 'R2', label: 'แนวต้านหลัก R2', px: lv.r2, tone: 'red' },
              { k: 'R1', label: 'แนวต้านแรก R1', px: lv.r1, tone: 'red' },
              { k: 'P', label: 'จุดหมุนกลาง Pivot', px: lv.p, tone: 'gold' },
              { k: 'S1', label: 'แนวรับแรก S1', px: lv.s1, tone: 'green' },
              { k: 'S2', label: 'แนวรับหลัก S2', px: lv.s2, tone: 'green' },
              { k: 'S3', label: 'รับสุดโต่ง S3', px: lv.s3, tone: 'green' },
            ];
            return (
              <div className="card stack-sm">
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <strong style={{ fontSize: 15 }}>ตารางระดับ Pivot Points &amp; แนวรับ-ต้านสถาบัน ({symbol})</strong>
                    <div className="text-muted mono" style={{ fontSize: 11.5 }}>
                      อ้างอิงแท่งวันก่อน ({piv.ref_date}): High {piv.prev_high} · Low {piv.prev_low} · Close {piv.prev_close} · กดระดับใดก็ได้เพื่อตั้งแจ้งเตือนทันที
                    </div>
                  </div>
                  <div className="wrap" style={{ gap: 5 }}>
                    {([
                      { id: 'classic', l: 'Classic' },
                      { id: 'fibonacci', l: 'Fibonacci' },
                      { id: 'camarilla', l: 'Camarilla' },
                    ] as const).map((m) => (
                      <button key={m.id} className={`pill ${pivotMode === m.id ? 'active' : ''}`} onClick={() => setPivotMode(m.id)}>
                        {m.l}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 8 }} className="mono">
                  {rows.map((r) => {
                    const dist = r.px - spotNow;
                    return (
                      <button
                        key={r.k}
                        className="card-soft stack-sm"
                        style={{
                          gap: 3,
                          textAlign: 'left',
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          color: 'var(--fg)',
                          borderLeft: `3px solid ${r.tone === 'red' ? 'var(--red)' : r.tone === 'green' ? 'var(--green)' : 'var(--gold)'}`,
                        }}
                        onClick={() => {
                          setShowAlerts(true);
                          setAlertPrice(String(r.px));
                          setAlertDir(r.px >= spotNow ? 'above' : 'below');
                          setAlertLabel(`${pivotMode.toUpperCase()} ${r.k} (${r.px})`);
                        }}
                        title="คลิกเพื่อตั้งแจ้งเตือนที่ระดับนี้"
                      >
                        <div className="row-between" style={{ fontSize: 10.5 }}>
                          <span className={r.tone === 'red' ? 'text-red' : r.tone === 'green' ? 'text-green' : 'text-gold'} style={{ fontWeight: 800 }}>
                            {r.k}
                          </span>
                          <span className="text-muted">{dist >= 0 ? `+${dist.toFixed(1)}` : dist.toFixed(1)}</span>
                        </div>
                        <div style={{ fontSize: 15, fontWeight: 800 }}>{r.px}</div>
                        <div className="text-muted" style={{ fontSize: 9.5 }}>{r.label}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ========================================================= */}
      {/* VIEW 2: STRUCTURE & ELLIOTT WAVE (4 VISUAL CANDLESTICK CARDS) */}
      {/* ========================================================= */}
      {view === 'structure' && (
        <div className="stack-md">
          <div className="grid-2">
            {/* Card 1: Linear Regression Channel */}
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
                <div className="text-muted" style={{ fontSize: 11.5 }}>ราคาอยู่ตรงไหนของกรอบ (0% ขอบล่าง · 100% ขอบบน)</div>
                <div className="mono" style={{ fontSize: 30, fontWeight: 900, color: smc.channel.position_pct >= 80 ? 'var(--red)' : 'var(--green)' }}>
                  {smc.channel.position_pct}%
                </div>
              </div>

              {(() => {
                const pts = smc.channel.channel_points || [];
                const sl = candles.slice(-Math.max(pts.length, 48));
                if (pts.length < 2 || sl.length < 2) return null;
                const off = Math.max(0, sl.length - pts.length);
                const allV = [...pts.flatMap((p: any) => [p.upper, p.lower]), ...sl.flatMap((c: any) => [c.high, c.low])];
                const mn = Math.min(...allV);
                const mx = Math.max(...allV);
                const W = 440, H = 170;
                const sx = (i: number) => 12 + (i / Math.max(1, sl.length - 1)) * (W - 70);
                const sy = (v: number) => H - 14 - ((v - mn) / Math.max(0.01, mx - mn)) * (H - 28);
                const upPoly = pts.map((p: any, i: number) => `${sx(off + i).toFixed(1)},${sy(p.upper).toFixed(1)}`);
                const loPoly = [...pts].reverse().map((p: any, i: number) => `${sx(off + pts.length - 1 - i).toFixed(1)},${sy(p.lower).toFixed(1)}`);
                const midLine = pts.map((p: any, i: number) => `${sx(off + i).toFixed(1)},${sy(p.mid).toFixed(1)}`).join(' ');
                const curY = sy(spotNow);
                return (
                  <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 170, background: 'var(--surface-2)', borderRadius: 12 }}>
                    <polygon points={[...upPoly, ...loPoly].join(' ')} fill="rgba(99, 102, 241, 0.12)" />
                    <polyline fill="none" stroke="#e11d48" strokeWidth="1.6" points={upPoly.join(' ')} />
                    <polyline fill="none" stroke="#6366f1" strokeDasharray="4 4" strokeWidth="1.3" points={midLine} />
                    <polyline fill="none" stroke="#059669" strokeWidth="1.6" points={[...loPoly].reverse().join(' ')} />
                    {sl.map((c: any, idx: number) => {
                      const x = sx(idx), col = c.close >= c.open ? '#059669' : '#e11d48';
                      const top = sy(Math.max(c.open, c.close)), bot = sy(Math.min(c.open, c.close));
                      return (
                        <g key={idx}>
                          <line x1={x} y1={sy(c.high)} x2={x} y2={sy(c.low)} stroke={col} strokeWidth="1" />
                          <rect x={x - 1.8} y={top} width={3.6} height={Math.max(1.5, bot - top)} fill={col} rx={0.6} />
                        </g>
                      );
                    })}
                    <line x1={12} y1={curY} x2={W - 56} y2={curY} stroke="#e5a400" strokeDasharray="3 3" strokeWidth="1.1" />
                    <rect x={W - 55} y={curY - 8} width={52} height={16} rx={4} fill="#e5a400" />
                    <text x={W - 29} y={curY + 3.5} textAnchor="middle" fill="#0f172a" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                      {spotNow.toFixed(1)}
                    </text>
                  </svg>
                );
              })()}

              <div className="grid-3 mono" style={{ fontSize: 12 }}>
                <div className="card-soft"><div className="text-muted" style={{ fontSize: 10.5 }}>ขอบล่าง</div><strong className="text-green">{smc.channel.lower}</strong></div>
                <div className="card-soft"><div className="text-muted" style={{ fontSize: 10.5 }}>กลางกรอบ</div><strong>{smc.channel.mid}</strong></div>
                <div className="card-soft"><div className="text-muted" style={{ fontSize: 10.5 }}>ขอบบน</div><strong className="text-red">{smc.channel.upper}</strong></div>
              </div>
              <div style={{ fontSize: 12.5 }}><strong className="text-gold">อ่าน: </strong><span className="text-muted">{smc.channel.reading_th}</span></div>
            </div>

            {/* Card 2: MSS 4 Steps */}
            <div className="card stack-md">
              <div className="row-between">
                <div>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                    <TermHint label="MSS · เปลี่ยนโครงสร้าง" term="BOS_CHOCH" />
                  </h2>
                  <div className="text-muted mono" style={{ fontSize: 12 }}>กวาดสภาพคล่อง → แท่งแรง → ทำลายโครงสร้าง → ย่อเข้า FVG</div>
                </div>
                <span className={`tag ${smc.mss.completed_steps === 4 ? 'tag-green' : 'tag-muted'}`}>{smc.mss.completed_steps}/4 ขั้น</span>
              </div>

              <div style={{ fontSize: 22, fontWeight: 800 }}>{smc.mss.status_th}</div>

              {(() => {
                const sl = candles.slice(-60);
                if (sl.length < 5) return null;
                const mn = Math.min(...sl.map((c: any) => c.low)), mx = Math.max(...sl.map((c: any) => c.high));
                const W = 440, H = 148;
                const sx = (i: number) => 12 + (i / Math.max(1, sl.length - 1)) * (W - 70);
                const sy = (v: number) => H - 12 - ((v - mn) / Math.max(0.01, mx - mn)) * (H - 24);
                return (
                  <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 148, background: 'var(--surface-2)', borderRadius: 12 }}>
                    {sl.map((c: any, idx: number) => {
                      const x = sx(idx), col = c.close >= c.open ? '#059669' : '#e11d48';
                      const top = sy(Math.max(c.open, c.close)), bot = sy(Math.min(c.open, c.close));
                      return (
                        <g key={idx}>
                          <line x1={x} y1={sy(c.high)} x2={x} y2={sy(c.low)} stroke={col} strokeWidth="1" />
                          <rect x={x - 1.8} y={top} width={3.6} height={Math.max(1.5, bot - top)} fill={col} rx={0.6} />
                        </g>
                      );
                    })}
                  </svg>
                );
              })()}

              <div className="grid-2" style={{ gap: 8 }}>
                {smc.mss.steps.map((st: any) => (
                  <div key={st.id} className="card-soft row-between" style={{ fontSize: 12, borderColor: st.passed ? 'var(--green)' : 'var(--border)', background: st.passed ? 'var(--green-soft)' : 'var(--surface-2)' }}>
                    <span><strong>{st.id}.</strong> {st.label}</span>
                    <strong className={st.passed ? 'text-green' : 'text-muted'}>{st.passed ? '✓' : '—'}</strong>
                  </div>
                ))}
              </div>
            </div>

            {/* Card 3: Momentum Displacement Candles */}
            <div className="card stack-sm">
              <div className="row-between">
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>⚡ แท่งโมเมนตัม (Displacement)</h3>
                  <div className="text-muted mono" style={{ fontSize: 12 }}>ตัวแท่ง ≥ 1.5× ATR · ATR ตอนนี้ ${momentumDetail.atrNow}</div>
                </div>
                <span className="tag tag-gold">{momentumDetail.markers.length} แท่ง</span>
              </div>
              {momentumDetail.markers.length > 0 && (() => {
                const latest = momentumDetail.markers[momentumDetail.markers.length - 1];
                return (
                  <div className={latest.direction === 'BULLISH' ? 'text-green' : 'text-red'} style={{ fontSize: 19, fontWeight: 800 }}>
                    ⚡ {latest.direction === 'BULLISH' ? 'แรงซื้อ' : 'แรงขาย'} {latest.atrMult}× ATR <span className="text-muted mono" style={{ fontSize: 11.5 }}>({latest.barsAgo} แท่งก่อน)</span>
                  </div>
                );
              })()}
              {(() => {
                const sl = momentumDetail.slice;
                if (sl.length < 5) return null;
                const mn = Math.min(...sl.map((c: any) => c.low)), mx = Math.max(...sl.map((c: any) => c.high));
                const W = 440, H = 160;
                const sx = (i: number) => 12 + (i / Math.max(1, sl.length - 1)) * (W - 60);
                const sy = (v: number) => H - 16 - ((v - mn) / Math.max(0.01, mx - mn)) * (H - 36);
                const mMap = new Map(momentumDetail.markers.map((m) => [m.index, m]));
                return (
                  <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 160, background: 'var(--surface-2)', borderRadius: 12 }}>
                    {sl.map((c: any, idx: number) => {
                      const x = sx(idx), bull = c.close >= c.open, m = mMap.get(idx);
                      const col = m ? (bull ? '#059669' : '#e11d48') : (bull ? 'rgba(5,150,105,0.45)' : 'rgba(225,29,72,0.45)');
                      const top = sy(Math.max(c.open, c.close)), bot = sy(Math.min(c.open, c.close));
                      return (
                        <g key={idx}>
                          <line x1={x} y1={sy(c.high)} x2={x} y2={sy(c.low)} stroke={col} strokeWidth={m ? '1.6' : '1'} />
                          <rect x={x - (m ? 2.4 : 1.6)} y={top} width={m ? 4.8 : 3.2} height={Math.max(1.5, bot - top)} fill={col} rx={0.6} />
                          {m && <text x={x} y={Math.max(12, sy(c.high) - 5)} textAnchor="middle" fill={bull ? '#059669' : '#e11d48'} fontSize="9" fontWeight="800" fontFamily="JetBrains Mono, monospace">⚡{m.atrMult}×</text>}
                        </g>
                      );
                    })}
                  </svg>
                );
              })()}
            </div>

            {/* Card 4: Automated Elliott Wave Counter */}
            <div className="card stack-sm">
              <div className="row-between">
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                    <TermHint label="Elliott Wave (นับคลื่นอัตโนมัติ)" term="ELLIOTT" />
                  </h3>
                  <div className="text-muted mono" style={{ fontSize: 12 }}>ZigZag Swing Pivot + โซนย่อ 38.2–61.8%</div>
                </div>
                <span className="tag tag-ai">{elliottWave?.phaseTag || 'กำลังนับ'}</span>
              </div>
              {elliottWave && (
                <>
                  <div style={{ fontSize: 19, fontWeight: 800, color: 'var(--ai-accent)' }}>{elliottWave.headlineTh}</div>
                  {(() => {
                    const cl = elliottWave.closes, pivs = elliottWave.pivots;
                    const vals = [...cl, elliottWave.fib382, elliottWave.fib618, ...pivs.map((p) => p.price)];
                    const mn = Math.min(...vals), mx = Math.max(...vals);
                    const W = 440, H = 175;
                    const sx = (i: number) => 16 + (i / Math.max(1, cl.length - 1)) * (W - 68);
                    const sy = (v: number) => H - 16 - ((v - mn) / Math.max(0.01, mx - mn)) * (H - 36);
                    const fibTop = sy(elliottWave.fib618), fibBot = sy(elliottWave.fib382);
                    return (
                      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 175, background: 'var(--surface-2)', borderRadius: 12 }}>
                        <rect x={16} y={Math.min(fibTop, fibBot)} width={W - 68} height={Math.max(14, Math.abs(fibBot - fibTop))} fill="rgba(229,164,0,0.16)" stroke="rgba(229,164,0,0.45)" strokeDasharray="4 3" rx={4} />
                        <text x={22} y={Math.min(fibTop, fibBot) + 12} fill="#b45309" fontSize="9.5" fontWeight="700">
                          โซนปรับฐาน 38.2–61.8%: {elliottWave.fib382}–{elliottWave.fib618}
                        </text>
                        <polyline fill="none" stroke="rgba(100,116,139,0.45)" strokeWidth="1.2" points={cl.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ')} />
                        <polyline fill="none" stroke="#6366f1" strokeWidth="2.3" points={pivs.map((p) => `${sx(p.index).toFixed(1)},${sy(p.price).toFixed(1)}`).join(' ')} />
                        {pivs.map((p, i) => (
                          <g key={i}>
                            <circle cx={sx(p.index)} cy={sy(p.price)} r={8.5} fill="#6366f1" stroke="#ffffff" strokeWidth="1.5" />
                            <text x={sx(p.index)} y={sy(p.price) + 3} textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="800" fontFamily="JetBrains Mono, monospace">{p.label}</text>
                          </g>
                        ))}
                      </svg>
                    );
                  })()}
                  <div style={{ fontSize: 12 }}><strong className="text-gold">อ่าน: </strong><span className="text-muted">{elliottWave.readingTh}</span></div>
                </>
              )}
            </div>
          </div>

          {/* Clean Institutional Price Ladder (BSL / VAH / Asia / POC / VWAP / VAL / SSL — zero raw option data) */}
          <div className="card stack-sm">
            <strong style={{ fontSize: 15 }}>บันไดระดับราคาสำคัญ (เรียงสูง → ต่ำ · ข้อมูล Order Flow &amp; โครงสร้างสด)</strong>
            <div className="grid-4 mono" style={{ fontSize: 12 }}>
              <div className="card-soft"><div className="text-red" style={{ fontSize: 10.5, fontWeight: 700 }}>BSL (ต้านกวาด Stop บน)</div><strong>${smc.smc.bsl}</strong></div>
              <div className="card-soft"><div className="text-gold" style={{ fontSize: 10.5, fontWeight: 700 }}>Order Flow VAH / POC / VAL</div><strong>{volProfile ? `${volProfile.vah} / ${volProfile.poc} / ${volProfile.val}` : '—'}</strong></div>
              <div className="card-soft"><div style={{ fontSize: 10.5, fontWeight: 700, color: '#8b5cf6' }}>Asia High / Low</div><strong>{asiaRange ? `${asiaRange.high} / ${asiaRange.low}` : '—'}</strong></div>
              <div className="card-soft"><div className="text-green" style={{ fontSize: 10.5, fontWeight: 700 }}>SSL (รับกวาด Stop ล่าง)</div><strong>${smc.smc.ssl}</strong></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
