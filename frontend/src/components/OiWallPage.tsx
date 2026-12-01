import React, { useEffect, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  LineStyle,
  createChart,
  type UTCTimestamp,
} from 'lightweight-charts';

interface Props {
  market: any;
  oiGex: any;
  livePrice?: number;
  theme: 'light' | 'dark';
  timeframe: string;
  expiryMode: string;
  onTimeframeChange: (tf: string) => void;
  onExpiryChange: (exp: string) => void;
}

export const OiWallPage: React.FC<Props> = ({
  market,
  oiGex,
  livePrice,
  theme,
  timeframe,
  expiryMode,
  onTimeframeChange,
  onExpiryChange,
}) => {
  const chartRef = useRef<HTMLDivElement | null>(null);
  const seriesRef = useRef<any>(null);
  const lastCandleRef = useRef<any>(null);
  const [barMode, setBarMode] = useState<'live' | 'eod' | 'gex' | 'vol'>('live');

  useEffect(() => {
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
        title: `โซนต้าน Call ${(oiGex.call_wall.contracts / 1000).toFixed(1)}K`,
      });
      cs.createPriceLine({
        price: oiGex.put_wall.cfd_price,
        color: '#3b82f6',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: `โซนรับ Put ${(oiGex.put_wall.contracts / 1000).toFixed(1)}K`,
      });
      cs.createPriceLine({
        price: oiGex.gamma_flip_cfd,
        color: '#f5b800',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Gamma Flip',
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
  }, [market, oiGex, theme]);

  // Real-time tick-by-tick candle update without recreating the chart
  useEffect(() => {
    if (!livePrice || !seriesRef.current || !lastCandleRef.current) return;
    const bar = { ...lastCandleRef.current };
    bar.close = livePrice;
    bar.high = Math.max(bar.high, livePrice);
    bar.low = Math.min(bar.low, livePrice);
    lastCandleRef.current = bar;
    try {
      seriesRef.current.update(bar);
    } catch {
      // ignore if chart unmounted
    }
  }, [livePrice]);

  if (!oiGex) {
    return <div className="card text-muted">กำลังโหลดข้อมูลกำแพง CME Gold Options OI &amp; GEX...</div>;
  }

  const strikesDesc = [...oiGex.strikes].reverse();
  const maxOi = Math.max(1, ...strikesDesc.map((s: any) => Math.max(s.call_oi, s.put_oi)));
  const maxGex = Math.max(0.5, ...strikesDesc.map((s: any) => Math.abs(s.net_gex_m)));
  const deltaStrikes = oiGex.strikes;
  const maxDelta = Math.max(1, ...deltaStrikes.map((s: any) => Math.max(s.call_delta_oi, s.put_delta_oi)));

  // Trendline polyline points for bottom OI Delta chart (exact image_10.png yellow line!)
  const trendPoints = deltaStrikes
    .map((s: any, idx: number) => {
      const x = ((idx + 0.5) / deltaStrikes.length) * 1000;
      const peak = Math.max(s.call_delta_oi, s.put_delta_oi);
      const y = 165 - (peak / maxDelta) * 130;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const spotNow = livePrice || oiGex.spot_price;

  return (
    <div className="stack-md">
      {/* Main Chart + Right Overlaid CME OI Wall Panel (Exact image_10.png!) */}
      <div className="card stack-sm" style={{ padding: 16 }}>
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div className="wrap">
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              กราฟ CFD กับกำแพง OI &amp; GEX
            </h1>
            <span className="tag tag-green mono">
              <span className="dot" style={{ background: 'var(--green)' }} />
              XAUUSD {spotNow.toFixed(2)}
            </span>
            <span className="tag tag-muted mono">{expiryMode.toUpperCase()} · {timeframe}</span>
            <span className={`tag ${oiGex.dealer_regime === 'POSITIVE_GAMMA' ? 'tag-green' : 'tag-red'}`}>
              {oiGex.dealer_regime === 'POSITIVE_GAMMA' ? 'Positive GEX (คุมกรอบ)' : 'Negative GEX (เร่งเทรนด์)'}
            </span>
          </div>

          <div className="wrap" style={{ gap: 6 }}>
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

        {/* Legend Row (Exact image_10.png legend!) */}
        <div className="wrap" style={{ fontSize: 12, color: 'var(--muted)', gap: 14 }}>
          <span className="wrap" style={{ gap: 5 }}><span className="dot" style={{ background: '#3b82f6' }} /> Put OI (แนวรับ)</span>
          <span className="wrap" style={{ gap: 5 }}><span className="dot" style={{ background: '#ef4444' }} /> Call OI (แนวต้าน)</span>
          <span className="wrap" style={{ gap: 5 }}><span className="dot" style={{ background: '#f5b800' }} /> Gamma Flip ({oiGex.gamma_flip_cfd})</span>
          <span className="wrap" style={{ gap: 5 }}>Max Pain: <strong className="mono" style={{ color: 'var(--fg)' }}>{oiGex.max_pain.cfd_price}</strong></span>
          <span className="wrap" style={{ gap: 5 }}>GC–CFD Basis: <strong className="mono" style={{ color: 'var(--fg)' }}>+{oiGex.basis_offset}</strong></span>
        </div>

        {/* Callout Banner Boxes Top & Bottom + Live Chart + Right OI Histogram Overlay */}
        <div style={{ position: 'relative' }}>
          {/* Floating Resistance Callout (Exact image_10.png top-left red banner!) */}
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
              maxWidth: '62%',
            }}
          >
            <div className="mono" style={{ fontWeight: 800, color: 'var(--red)' }}>
              โซนต้าน {oiGex.call_wall.zone_low ?? (oiGex.call_wall.cfd_price - 8).toFixed(0)}–{oiGex.call_wall.zone_high ?? (oiGex.call_wall.cfd_price + 8).toFixed(0)}{' '}
              ({(oiGex.call_wall.cfd_price - spotNow) >= 0 ? '+' : ''}{(oiGex.call_wall.cfd_price - spotNow).toFixed(2)})
            </div>
            <div style={{ color: 'var(--fg)', fontSize: 11 }}>
              Strike {oiGex.call_wall.futures_strike} · Call หนา {(oiGex.call_wall.contracts / 1000).toFixed(1)}K สัญญา · ราคามักถูกกดลง
            </div>
          </div>

          {/* Floating Support Callout (Exact image_10.png bottom-left blue banner!) */}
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
              maxWidth: '62%',
            }}
          >
            <div className="mono" style={{ fontWeight: 800, color: 'var(--blue)' }}>
              โซนรับ {oiGex.put_wall.zone_low ?? (oiGex.put_wall.cfd_price - 8).toFixed(0)}–{oiGex.put_wall.zone_high ?? (oiGex.put_wall.cfd_price + 8).toFixed(0)}{' '}
              ({(oiGex.put_wall.cfd_price - spotNow).toFixed(2)})
            </div>
            <div style={{ color: 'var(--fg)', fontSize: 11 }}>
              Strike {oiGex.put_wall.futures_strike} · Put หนา {(oiGex.put_wall.contracts / 1000).toFixed(1)}K สัญญา · ราคามักถูกพยุง
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) 235px',
              border: '1px solid var(--border)',
              borderRadius: 14,
              overflow: 'hidden',
              background: 'var(--chart-bg)',
            }}
          >
            <div ref={chartRef} style={{ width: '100%', height: 430 }} />

            {/* Right-Attached CME OI / GEX Horizontal Histogram Ladder */}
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
                <span>Strike</span>
              </div>
              {strikesDesc.map((s: any) => {
                const isSpot = Math.abs(s.cfd_price - oiGex.spot_price) <= 13;
                const callW = (s.call_oi / maxOi) * 100;
                const putW = (s.put_oi / maxOi) * 100;
                const gexW = (Math.abs(s.net_gex_m) / maxGex) * 100;
                return (
                  <div
                    key={s.futures_strike}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 54px',
                      alignItems: 'center',
                      gap: 6,
                      padding: '2px 4px',
                      borderRadius: 6,
                      background: isSpot ? 'var(--gold-soft)' : 'transparent',
                    }}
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
                        <div style={{ width: `${Math.max(4, callW)}%`, height: 6, borderRadius: 3, background: '#f43f5e' }} title={`Call OI: ${s.call_oi}`} />
                        <div style={{ width: `${Math.max(4, putW)}%`, height: 6, borderRadius: 3, background: '#3b82f6' }} title={`Put OI: ${s.put_oi}`} />
                      </div>
                    )}
                    <div className="mono" style={{ fontSize: 11, textAlign: 'right', fontWeight: isSpot ? 800 : 500 }}>
                      {s.cfd_price.toFixed(0)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Panel: OI เปลี่ยนจากเมื่อวาน (Exact image_10.png bottom panel!) */}
      <div className="card stack-md">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>OI เปลี่ยนจากเมื่อวาน</h2>
            <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
              OI วันเทรด CME · ทุก Strike $25 · พร้อมกรอบแนวรับ (Put Wall) และแนวต้าน (Call Wall)
            </p>
          </div>
          <div className="wrap mono" style={{ fontSize: 12 }}>
            <span className="tag tag-red">Call สุทธิ +{((oiGex.net_call_delta || 5400) / 1000).toFixed(1)}K</span>
            <span className="tag tag-blue">Put สุทธิ +{((oiGex.net_put_delta || 5200) / 1000).toFixed(1)}K</span>
            <span className="tag tag-muted">เด่นสุด Strike {oiGex.max_activity_strike || oiGex.call_wall.futures_strike}</span>
          </div>
        </div>

        <div className="card-soft" style={{ fontSize: 13 }}>
          {oiGex.summary_th}
        </div>

        {/* Grouped Vertical Bars + Connecting Golden Trendline (Exact image_10.png chart!) */}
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
                height: 195,
              }}
            >
              {deltaStrikes.map((s: any) => {
                const isPutWall = s.futures_strike === oiGex.put_wall.futures_strike;
                const isCallWall = s.futures_strike === oiGex.call_wall.futures_strike;
                const isSpot = Math.abs(s.cfd_price - oiGex.spot_price) <= 13;
                const pH = Math.max(8, (s.put_delta_oi / maxDelta) * 135);
                const cH = Math.max(8, (s.call_delta_oi / maxDelta) * 135);
                return (
                  <div
                    key={s.futures_strike}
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
                        ราคา {spotNow.toFixed(2)}
                      </span>
                    )}

                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 145 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                        <span className="mono text-blue" style={{ fontSize: 9.5 }}>+{s.put_delta_oi}</span>
                        <div style={{ width: 13, height: pH, borderRadius: '4px 4px 0 0', background: 'linear-gradient(180deg, #60a5fa, #2563eb)' }} />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                        <span className="mono text-red" style={{ fontSize: 9.5 }}>+{s.call_delta_oi}</span>
                        <div style={{ width: 13, height: cH, borderRadius: '4px 4px 0 0', background: 'linear-gradient(180deg, #fb7185, #e11d48)' }} />
                      </div>
                    </div>

                    <div className="mono" style={{ fontSize: 11, fontWeight: isSpot ? 800 : 600, marginTop: 6 }}>
                      {s.cfd_price.toFixed(0)}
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
