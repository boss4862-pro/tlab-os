import React, { useEffect, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  LineStyle,
  createChart,
  type UTCTimestamp,
} from 'lightweight-charts';
import { getBrokerOffset, setBrokerOffset } from '../cloudFallback';

interface Props {
  market: any;
  oiGex: any;
  livePrice?: number;
  liveQuote?: any;
  globalMacro?: any;
  asiaRange?: { high: number; low: number; range_usd: number } | null;
  theme: 'light' | 'dark';
  timeframe: string;
  expiryMode: string;
  onTimeframeChange: (tf: string) => void;
  onExpiryChange: (exp: string) => void;
  onRefreshTerminal?: () => void;
}

export const OiWallPage: React.FC<Props> = ({
  market,
  oiGex,
  livePrice,
  liveQuote,
  globalMacro,
  asiaRange,
  theme,
  timeframe,
  expiryMode,
  onTimeframeChange,
  onExpiryChange,
  onRefreshTerminal,
}) => {
  const chartRef = useRef<HTMLDivElement | null>(null);
  const tvContainerRef = useRef<HTMLDivElement | null>(null);
  const seriesRef = useRef<any>(null);
  const lastCandleRef = useRef<any>(null);
  const [chartEngine, setChartEngine] = useState<'tlab_spot' | 'tradingview_oanda'>('tlab_spot');
  const [barMode, setBarMode] = useState<'live' | 'eod' | 'gex' | 'vol'>('live');
  const [selectedStrike, setSelectedStrike] = useState<number | null>(null);
  const [offsetInput, setOffsetInput] = useState<string>(() => String(getBrokerOffset()));
  const [offsetSaved, setOffsetSaved] = useState(false);

  const applyBrokerOffset = (val: number) => {
    setBrokerOffset(val);
    setOffsetInput(String(val));
    setOffsetSaved(true);
    setTimeout(() => setOffsetSaved(false), 1800);
    onRefreshTerminal?.();
  };

  // Optional 1-Click Native TradingView OANDA:XAUUSD Live Spot Widget
  useEffect(() => {
    if (chartEngine !== 'tradingview_oanda') return;
    const container = tvContainerRef.current;
    if (!container) return;
    container.innerHTML = '';
    const widgetId = `tlab_tv_oanda_${Date.now()}`;
    const div = document.createElement('div');
    div.id = widgetId;
    div.style.width = '100%';
    div.style.height = '430px';
    container.appendChild(div);

    const tvInterval = timeframe === 'M5' ? '5' : timeframe === 'H1' ? '60' : timeframe === 'H4' ? '240' : '15';
    const mountWidget = () => {
      const TV = (window as any).TradingView;
      if (TV && TV.widget) {
        new TV.widget({
          autosize: true,
          symbol: 'OANDA:XAUUSD',
          interval: tvInterval,
          timezone: 'Asia/Bangkok',
          theme: theme === 'dark' ? 'dark' : 'light',
          style: '1',
          locale: 'th_TH',
          toolbar_bg: theme === 'dark' ? '#111724' : '#ffffff',
          enable_publishing: false,
          hide_side_toolbar: false,
          allow_symbol_change: true,
          container_id: widgetId,
        });
      }
    };

    if ((window as any).TradingView) {
      mountWidget();
    } else {
      const s = document.createElement('script');
      s.src = 'https://s3.tradingview.com/tv.js';
      s.async = true;
      s.onload = mountWidget;
      document.head.appendChild(s);
    }
  }, [chartEngine, timeframe, theme]);

  useEffect(() => {
    if (chartEngine !== 'tlab_spot') return;
    const el = chartRef.current;
    if (!el || !market?.candles?.length) return;
    const isDark = theme === 'dark';

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 430,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#111724' : '#ffffff' },
        textColor: isDark ? '#94a3b8' : '#64748b',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11.5,
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.05)' },
        horzLines: { color: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.05)' },
      },
      rightPriceScale: { borderColor: isDark ? '#232d42' : '#eaedf4' },
      timeScale: { borderColor: isDark ? '#232d42' : '#eaedf4', timeVisible: true },
    });

    const cs = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#ef4444',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#ef4444',
    });

    const formatted = market.candles.map((c: any) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    cs.setData(formatted);
    seriesRef.current = cs;
    lastCandleRef.current = { ...formatted[formatted.length - 1] };

    if (oiGex) {
      cs.createPriceLine({
        price: oiGex.call_wall.cfd_price,
        color: '#ef4444',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: `Call Wall (GC ${oiGex.call_wall.futures_strike})`,
      });
      cs.createPriceLine({
        price: oiGex.put_wall.cfd_price,
        color: '#3b82f6',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: `Put Wall (GC ${oiGex.put_wall.futures_strike})`,
      });
      cs.createPriceLine({
        price: oiGex.gamma_flip_cfd,
        color: '#f5b800',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Gamma Flip',
      });
      if (oiGex.max_pain?.cfd_price) {
        cs.createPriceLine({
          price: oiGex.max_pain.cfd_price,
          color: '#10b981',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `Max Pain (GC ${oiGex.max_pain.futures_strike})`,
        });
      }
      // Plot top secondary OI strikes projected onto the Spot price axis
      const secondaries = (oiGex.strikes || [])
        .filter(
          (s: any) =>
            s.futures_strike !== oiGex.call_wall.futures_strike &&
            s.futures_strike !== oiGex.put_wall.futures_strike &&
            Math.abs(s.cfd_price - oiGex.spot_price) <= 85
        )
        .sort((a: any, b: any) => (b.call_oi + b.put_oi) - (a.call_oi + a.put_oi))
        .slice(0, 2);
      secondaries.forEach((s: any) => {
        const isCallDom = s.call_oi >= s.put_oi;
        cs.createPriceLine({
          price: s.cfd_price,
          color: isCallDom ? 'rgba(239,68,68,0.45)' : 'rgba(59,130,246,0.45)',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `${isCallDom ? 'OI ต้านรอง' : 'OI รับรอง'} (GC ${s.futures_strike})`,
        });
      });
      if (oiGex.upper_1sd && oiGex.lower_1sd) {
        cs.createPriceLine({
          price: oiGex.upper_1sd,
          color: '#94a3b8',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: '+1SD',
        });
        cs.createPriceLine({
          price: oiGex.lower_1sd,
          color: '#94a3b8',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: '-1SD',
        });
      }
    }

    if (asiaRange && asiaRange.high > 0 && asiaRange.low > 0) {
      cs.createPriceLine({
        price: asiaRange.high,
        color: '#8b5cf6',
        lineWidth: 1,
        lineStyle: LineStyle.LargeDashed,
        axisLabelVisible: true,
        title: 'Asia H',
      });
      cs.createPriceLine({
        price: asiaRange.low,
        color: '#8b5cf6',
        lineWidth: 1,
        lineStyle: LineStyle.LargeDashed,
        axisLabelVisible: true,
        title: 'Asia L',
      });
    }

    chart.timeScale().fitContent();
    const ro = new ResizeObserver(() => {
      if (el) chart.applyOptions({ width: el.clientWidth });
    });
    ro.observe(el);
    return () => {
      seriesRef.current = null;
      ro.disconnect();
      chart.remove();
    };
  }, [chartEngine, market, oiGex, asiaRange, theme]);

  // Real-time tick-by-tick candle update with exact timeframe rollover & 1.5% glitch guard
  useEffect(() => {
    if (chartEngine !== 'tlab_spot' || !livePrice || !seriesRef.current || !lastCandleRef.current) return;
    const prev = lastCandleRef.current;
    // Glitch guard: never draw fake spike wicks from stale/bad tick
    if (Math.abs(livePrice - prev.close) / Math.max(1, prev.close) > 0.015) return;

    const tfSec = timeframe === 'M5' ? 300 : timeframe === 'H1' ? 3600 : timeframe === 'H4' ? 14400 : 900;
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
    lastCandleRef.current = nextBar;
    try {
      seriesRef.current.update(nextBar);
    } catch {
      // ignore if chart unmounted
    }
  }, [chartEngine, livePrice, timeframe]);

  if (!oiGex) {
    return <div className="card text-muted">กำลังโหลดข้อมูลกำแพง CME Gold Options OI &amp; GEX...</div>;
  }

  const spotNow = livePrice || oiGex.spot_price;
  const futuresGc = liveQuote?.futures_gc ?? globalMacro?.futures_gc ?? oiGex.futures_equiv;
  // Always compute exact live Futures-Spot Basis (COMEX:GC1! - XAUUSD Spot) so every strike maps accurately to Spot!
  const liveBasis =
    futuresGc && spotNow ? +(Number(futuresGc) - spotNow).toFixed(2) : Number(oiGex.basis_offset || 0);
  const basisDelta = +(liveBasis - Number(oiGex.basis_offset || 0)).toFixed(2);

  // Dynamically map every CME Futures strike to exact Spot XAU/USD equivalent: Spot = Strike - Live_Basis
  const mappedStrikes = oiGex.strikes.map((s: any) => ({
    ...s,
    spot_price_live: +(s.futures_strike - liveBasis).toFixed(2),
  }));
  const strikesDesc = [...mappedStrikes].reverse();
  const maxOi = Math.max(1, ...strikesDesc.map((s: any) => Math.max(s.call_oi, s.put_oi)));
  const maxGex = Math.max(0.5, ...strikesDesc.map((s: any) => Math.abs(s.net_gex_m)));
  const deltaStrikes = mappedStrikes;
  const maxDelta = Math.max(1, ...deltaStrikes.map((s: any) => Math.max(s.call_delta_oi, s.put_delta_oi)));

  const callWallSpot = +(oiGex.call_wall.futures_strike - liveBasis).toFixed(2);
  const putWallSpot = +(oiGex.put_wall.futures_strike - liveBasis).toFixed(2);
  const maxPainSpot = +(oiGex.max_pain.futures_strike - liveBasis).toFixed(2);
  const gammaFlipSpot = +(oiGex.gamma_flip_cfd - basisDelta).toFixed(2);

  const inspectedStrike =
    mappedStrikes.find((s: any) => s.futures_strike === selectedStrike) ||
    mappedStrikes.find((s: any) => s.futures_strike === oiGex.call_wall.futures_strike);

  // Trendline polyline points for bottom OI Delta chart
  const trendPoints = deltaStrikes
    .map((s: any, idx: number) => {
      const x = ((idx + 0.5) / deltaStrikes.length) * 1000;
      const peak = Math.max(s.call_delta_oi, s.put_delta_oi);
      const y = 165 - (peak / maxDelta) * 130;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="stack-md">
      {/* Main Chart + Right Overlaid CME OI Wall Panel */}
      <div className="card stack-sm" style={{ padding: 16 }}>
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div className="wrap">
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              กราฟ Spot ทองคำ (OANDA:XAUUSD) กับกำแพง CME OI &amp; GEX
            </h1>
            <span className="tag tag-green mono">
              <span className="dot" style={{ background: 'var(--green)' }} />
              SPOT {spotNow.toFixed(2)}
            </span>
            <span className="tag tag-muted mono">{liveQuote?.source || market?.source || 'OANDA:XAUUSD Spot'}</span>
            <span className={`tag ${oiGex.dealer_regime === 'POSITIVE_GAMMA' ? 'tag-green' : 'tag-red'}`}>
              {oiGex.dealer_regime === 'POSITIVE_GAMMA' ? 'Positive GEX (คุมกรอบ)' : 'Negative GEX (เร่งเทรนด์)'}
            </span>
          </div>

          <div className="wrap" style={{ gap: 6 }}>
            <button
              className={`pill ${chartEngine === 'tlab_spot' ? 'active' : ''}`}
              onClick={() => setChartEngine('tlab_spot')}
            >
              กราฟ Spot + เส้นกำแพง OI
            </button>
            <button
              className={`pill ${chartEngine === 'tradingview_oanda' ? 'active' : ''}`}
              onClick={() => setChartEngine('tradingview_oanda')}
            >
              TradingView OANDA สด
            </button>
            <span className="text-muted">|</span>
            {[
              { id: 'live', label: 'OI ตอนนี้' },
              { id: 'eod', label: 'OI สิ้นวัน' },
              { id: 'gex', label: 'GEX Flow' },
              { id: 'vol', label: 'Volume วันนี้' },
            ].map((m) => (
              <button
                key={m.id}
                className={`pill ${barMode === m.id ? 'active' : ''}`}
                onClick={() => setBarMode(m.id as any)}
              >
                {m.label}
              </button>
            ))}
            <span className="text-muted">|</span>
            {['M5', 'M15', 'H1'].map((tf) => (
              <button
                key={tf}
                className={`pill ${timeframe === tf ? 'active' : ''}`}
                onClick={() => onTimeframeChange(tf)}
              >
                {tf}
              </button>
            ))}
            <span className="text-muted">|</span>
            {[
              { id: 'all', label: 'All' },
              { id: 'weekly', label: 'Weekly' },
              { id: '0dte', label: '0DTE' },
            ].map((e) => (
              <button
                key={e.id}
                className={`pill ${expiryMode === e.id ? 'active' : ''}`}
                onClick={() => onExpiryChange(e.id)}
              >
                {e.label}
              </button>
            ))}
          </div>
        </div>

        {/* Dedicated Real Futures -> Spot Basis Conversion & Custom MT5 Broker Offset Bar */}
        <div
          className="card-soft row-between"
          style={{ flexWrap: 'wrap', gap: 10, padding: '8px 12px', fontSize: 12 }}
        >
          <div className="wrap mono" style={{ gap: 10 }}>
            <span className="tag tag-gold" style={{ fontWeight: 800 }}>
              LIVE BASIS CONVERTER
            </span>
            <span>
              COMEX GC1!: <strong>{futuresGc ? Number(futuresGc).toFixed(2) : '—'}</strong>
            </span>
            <span className="text-muted">−</span>
            <span>
              Spot: <strong className="text-green">{spotNow.toFixed(2)}</strong>
            </span>
            <span className="text-muted">=</span>
            <span style={{ fontWeight: 800, color: 'var(--gold)' }}>
              หัก Basis {liveBasis >= 0 ? `-${liveBasis.toFixed(2)}` : `+${Math.abs(liveBasis).toFixed(2)}`}
            </span>
            <span className="text-muted" style={{ fontSize: 11 }}>
              (Spot บนกราฟ = CME Strike {liveBasis >= 0 ? `− ${liveBasis.toFixed(2)}` : `+ ${Math.abs(liveBasis).toFixed(2)}`})
            </span>
          </div>

          <div className="wrap mono" style={{ gap: 6 }}>
            <span className="text-muted" style={{ fontSize: 11 }}>MT5 Broker Offset (±$):</span>
            <input
              type="number"
              step="0.1"
              value={offsetInput}
              onChange={(e) => setOffsetInput(e.target.value)}
              style={{
                width: 72,
                padding: '3px 7px',
                borderRadius: 8,
                border: '1px solid var(--border-strong)',
                background: 'var(--surface)',
                color: 'var(--fg)',
                fontSize: 12,
              }}
              title="ส่วนต่างราคาพอร์ต MT5 ของคุณเทียบกับ OANDA Spot (เช่น +1.20 หรือ -0.50)"
            />
            <button
              className="pill active"
              style={{ padding: '3px 10px', fontSize: 11.5 }}
              onClick={() => applyBrokerOffset(parseFloat(offsetInput) || 0)}
            >
              {offsetSaved ? 'บันทึกแล้ว ✓' : 'ปรับเทียบ'}
            </button>
            {getBrokerOffset() !== 0 && (
              <button
                className="pill"
                style={{ padding: '3px 8px', fontSize: 11 }}
                onClick={() => applyBrokerOffset(0)}
              >
                รีเซ็ต
              </button>
            )}
          </div>
        </div>

        {/* Legend Row */}
        <div className="wrap" style={{ fontSize: 12, color: 'var(--muted)', gap: 14 }}>
          <span className="wrap" style={{ gap: 5 }}><span className="dot" style={{ background: '#3b82f6' }} /> Put OI (แนวรับ)</span>
          <span className="wrap" style={{ gap: 5 }}><span className="dot" style={{ background: '#ef4444' }} /> Call OI (แนวต้าน)</span>
          <span className="wrap" style={{ gap: 5 }}><span className="dot" style={{ background: '#f5b800' }} /> Gamma Flip (<strong className="mono" style={{ color: 'var(--fg)' }}>{gammaFlipSpot.toFixed(2)}</strong>)</span>
          <span className="wrap" style={{ gap: 5 }}><span className="dot" style={{ background: '#8b5cf6' }} /> Asia Range: <strong className="mono" style={{ color: 'var(--fg)' }}>{asiaRange ? `${asiaRange.low}–${asiaRange.high}` : '—'}</strong></span>
          <span className="wrap" style={{ gap: 5 }}>Max Pain Spot: <strong className="mono" style={{ color: 'var(--fg)' }}>{maxPainSpot.toFixed(2)}</strong> <span className="mono" style={{ fontSize: 11 }}>(GC {oiGex.max_pain.futures_strike})</span></span>
        </div>

        {/* Callout Banner Boxes Top & Bottom + Live Chart + Right OI Histogram Overlay */}
        <div style={{ position: 'relative' }}>
          {/* Floating Resistance Callout */}
          <div
            style={{
              position: 'absolute',
              top: 12,
              left: 12,
              zIndex: 5,
              background: 'var(--red-soft)',
              borderLeft: '4px solid var(--red)',
              borderRadius: 10,
              padding: '6px 12px',
              fontSize: 12,
              pointerEvents: 'none',
              maxWidth: '64%',
            }}
          >
            <div className="mono" style={{ fontWeight: 800, color: 'var(--red)' }}>
              โซนต้าน Spot {(callWallSpot - 8).toFixed(1)}–{(callWallSpot + 8).toFixed(1)}{' '}
              ({(callWallSpot - spotNow) >= 0 ? '+' : ''}{(callWallSpot - spotNow).toFixed(2)} / {Math.round((callWallSpot - spotNow) * 10)} pips)
            </div>
            <div style={{ color: 'var(--fg)', fontSize: 11 }}>
              CME Strike GC {oiGex.call_wall.futures_strike} (หัก Basis −{liveBasis.toFixed(2)}) · Call {(oiGex.call_wall.contracts / 1000).toFixed(1)}K สัญญา
            </div>
          </div>

          {/* Floating Support Callout */}
          <div
            style={{
              position: 'absolute',
              bottom: 38,
              left: 12,
              zIndex: 5,
              background: 'var(--blue-soft)',
              borderLeft: '4px solid var(--blue)',
              borderRadius: 10,
              padding: '6px 12px',
              fontSize: 12,
              pointerEvents: 'none',
              maxWidth: '64%',
            }}
          >
            <div className="mono" style={{ fontWeight: 800, color: 'var(--blue)' }}>
              โซนรับ Spot {(putWallSpot - 8).toFixed(1)}–{(putWallSpot + 8).toFixed(1)}{' '}
              ({(putWallSpot - spotNow).toFixed(2)} / {Math.round((putWallSpot - spotNow) * 10)} pips)
            </div>
            <div style={{ color: 'var(--fg)', fontSize: 11 }}>
              CME Strike GC {oiGex.put_wall.futures_strike} (หัก Basis −{liveBasis.toFixed(2)}) · Put {(oiGex.put_wall.contracts / 1000).toFixed(1)}K สัญญา
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) 268px',
              border: '1px solid var(--border)',
              borderRadius: 14,
              overflow: 'hidden',
              background: 'var(--chart-bg)',
            }}
          >
            {chartEngine === 'tlab_spot' ? (
              <div ref={chartRef} style={{ width: '100%', height: 430 }} />
            ) : (
              <div ref={tvContainerRef} style={{ width: '100%', height: 430 }} />
            )}

            {/* Right-Attached Interactive CME OI / GEX Horizontal Histogram Ladder */}
            <div
              style={{
                borderLeft: '1px solid var(--border)',
                padding: '8px 10px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                background: 'var(--surface)',
              }}
            >
              <div className="row-between mono" style={{ fontSize: 10.5, color: 'var(--muted)', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>
                <span>{barMode === 'gex' ? 'Net GEX ($M)' : 'Call / Put OI'}</span>
                <span>Spot (GC Strike)</span>
              </div>
              {strikesDesc.map((s: any) => {
                const isSpot = Math.abs(s.spot_price_live - spotNow) <= 13;
                const isSelected = inspectedStrike?.futures_strike === s.futures_strike;
                const callW = (s.call_oi / maxOi) * 100;
                const putW = (s.put_oi / maxOi) * 100;
                const gexW = (Math.abs(s.net_gex_m) / maxGex) * 100;
                return (
                  <div
                    key={s.futures_strike}
                    className={`strike-row ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedStrike(s.futures_strike)}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 94px',
                      alignItems: 'center',
                      gap: 6,
                      padding: '2px 5px',
                      borderRadius: 6,
                      background: isSpot ? 'var(--gold-soft)' : 'transparent',
                    }}
                    title={`คลิกเพื่อดูระยะห่างจากราคาสด — CME GC ${s.futures_strike} → Spot ${s.spot_price_live.toFixed(2)}`}
                  >
                    {barMode === 'gex' ? (
                      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 4 }}>
                        <span className="mono" style={{ fontSize: 10, color: s.net_gex_m >= 0 ? 'var(--green)' : 'var(--red)' }}>
                          {s.net_gex_m >= 0 ? '+' : ''}{s.net_gex_m}M
                        </span>
                        <div
                          style={{
                            width: `${Math.max(6, gexW * 0.7)}%`,
                            height: 10,
                            borderRadius: 3,
                            background: s.net_gex_m >= 0 ? '#10b981' : '#ef4444',
                          }}
                        />
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-end' }}>
                        <div style={{ width: `${Math.max(4, callW)}%`, height: 6, borderRadius: 3, background: '#f43f5e' }} />
                        <div style={{ width: `${Math.max(4, putW)}%`, height: 6, borderRadius: 3, background: '#3b82f6' }} />
                      </div>
                    )}
                    <div className="mono" style={{ textAlign: 'right', lineHeight: 1.15 }}>
                      <div style={{ fontSize: 11.5, fontWeight: isSpot ? 800 : 600 }}>
                        {s.spot_price_live.toFixed(1)}
                      </div>
                      <div className="text-muted" style={{ fontSize: 9.5 }}>
                        GC {s.futures_strike}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Interactive Selected Strike Inspector Bar */}
        {inspectedStrike && (
          <div className="card-soft row-between mono" style={{ flexWrap: 'wrap', gap: 8, fontSize: 12, borderLeft: '4px solid var(--ai-accent)' }}>
            <div className="wrap" style={{ gap: 10 }}>
              <span className="tag tag-ai">Strike Inspector</span>
              <strong>CME GC {inspectedStrike.futures_strike} → Spot {inspectedStrike.spot_price_live.toFixed(2)}</strong>
              <span className={inspectedStrike.spot_price_live >= spotNow ? 'text-red' : 'text-blue'} style={{ fontWeight: 700 }}>
                ห่างราคาสด {inspectedStrike.spot_price_live >= spotNow ? '+' : ''}{(inspectedStrike.spot_price_live - spotNow).toFixed(2)} ({Math.round((inspectedStrike.spot_price_live - spotNow) * 10)} pips)
              </span>
            </div>
            <div className="wrap" style={{ gap: 12 }}>
              <span className="text-red">Call OI: <strong>{inspectedStrike.call_oi.toLocaleString()}</strong></span>
              <span className="text-blue">Put OI: <strong>{inspectedStrike.put_oi.toLocaleString()}</strong></span>
              <span className={inspectedStrike.net_gex_m >= 0 ? 'text-green' : 'text-red'}>
                Net GEX: <strong>{inspectedStrike.net_gex_m >= 0 ? '+' : ''}${inspectedStrike.net_gex_m}M</strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Panel: OI เปลี่ยนจากเมื่อวาน */}
      <div className="card stack-md">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>OI เปลี่ยนจากเมื่อวาน (แปลงเป็นราคา Spot แล้ว)</h2>
            <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
              OI วันเทรด CME · ทุก Strike $25 หัก Basis สด −{liveBasis.toFixed(2)} อัตโนมัติ พร้อมกรอบแนวรับ (Put Wall) และแนวต้าน (Call Wall)
            </p>
          </div>
          <div className="wrap mono" style={{ fontSize: 12 }}>
            <span className="tag tag-red">Call สุทธิ +{((oiGex.net_call_delta || 5400) / 1000).toFixed(1)}K</span>
            <span className="tag tag-blue">Put สุทธิ +{((oiGex.net_put_delta || 5200) / 1000).toFixed(1)}K</span>
            <span className="tag tag-muted">เด่นสุด GC {oiGex.max_activity_strike || oiGex.call_wall.futures_strike}</span>
          </div>
        </div>

        <div className="card-soft" style={{ fontSize: 13 }}>
          {oiGex.summary_th}
        </div>

        {/* Grouped Vertical Bars + Connecting Golden Trendline */}
        <div style={{ position: 'relative', overflowX: 'auto' }}>
          <div style={{ minWidth: 680, position: 'relative', paddingTop: 28, paddingBottom: 8 }}>
            <svg
              viewBox="0 0 1000 185"
              preserveAspectRatio="none"
              style={{ position: 'absolute', left: 0, top: 24, width: '100%', height: 175, pointerEvents: 'none', zIndex: 2 }}
            >
              <polyline
                fill="none"
                stroke="#f5b800"
                strokeWidth="2.5"
                points={trendPoints}
              />
            </svg>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${deltaStrikes.length}, minmax(0, 1fr))`,
                gap: 6,
                alignItems: 'end',
                height: 205,
              }}
            >
              {deltaStrikes.map((s: any) => {
                const isPutWall = s.futures_strike === oiGex.put_wall.futures_strike;
                const isCallWall = s.futures_strike === oiGex.call_wall.futures_strike;
                const isSpot = Math.abs(s.spot_price_live - spotNow) <= 13;
                const pH = Math.max(8, (s.put_delta_oi / maxDelta) * 135);
                const cH = Math.max(8, (s.call_delta_oi / maxDelta) * 135);
                return (
                  <div
                    key={s.futures_strike}
                    onClick={() => setSelectedStrike(s.futures_strike)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      height: '100%',
                      padding: '6px 4px',
                      borderRadius: 12,
                      background: isPutWall ? 'var(--blue-soft)' : isCallWall ? 'var(--red-soft)' : 'transparent',
                      position: 'relative',
                      cursor: 'pointer',
                    }}
                  >
                    {isPutWall && (
                      <span className="tag tag-blue" style={{ position: 'absolute', top: -18, fontSize: 10 }}>แนวรับ</span>
                    )}
                    {isCallWall && (
                      <span className="tag tag-red" style={{ position: 'absolute', top: -18, fontSize: 10 }}>แนวต้าน</span>
                    )}
                    {isSpot && (
                      <span
                        className="mono"
                        style={{
                          position: 'absolute',
                          top: -22,
                          background: '#141821',
                          color: '#facc15',
                          padding: '2px 8px',
                          borderRadius: 999,
                          fontSize: 10.5,
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          zIndex: 4,
                        }}
                      >
                        Spot {spotNow.toFixed(2)}
                      </span>
                    )}

                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 140 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                        <span className="mono text-blue" style={{ fontSize: 9.5 }}>+{s.put_delta_oi}</span>
                        <div style={{ width: 13, height: pH, borderRadius: '4px 4px 0 0', background: 'linear-gradient(180deg, #60a5fa, #2563eb)' }} />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                        <span className="mono text-red" style={{ fontSize: 9.5 }}>+{s.call_delta_oi}</span>
                        <div style={{ width: 13, height: cH, borderRadius: '4px 4px 0 0', background: 'linear-gradient(180deg, #fb7185, #e11d48)' }} />
                      </div>
                    </div>

                    <div className="mono" style={{ fontSize: 11, fontWeight: isSpot ? 800 : 600, marginTop: 6, textAlign: 'center', lineHeight: 1.15 }}>
                      <div>{s.spot_price_live.toFixed(0)}</div>
                      <div className="text-muted" style={{ fontSize: 9 }}>GC{s.futures_strike}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

