import React, { useEffect, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  LineSeries,
  LineStyle,
  createChart,
  type UTCTimestamp,
} from 'lightweight-charts';

interface Props {
  market: any;
  smc: any;
  oiGex: any;
  theme: 'dark' | 'light';
  symbol: string;
  timeframe: string;
  expiryMode: string;
  onTimeframeChange: (tf: string) => void;
  onExpiryChange: (exp: string) => void;
}

export const TradingChart: React.FC<Props> = ({
  market,
  smc,
  oiGex,
  theme,
  symbol,
  timeframe,
  expiryMode,
  onTimeframeChange,
  onExpiryChange,
}) => {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const [showEma, setShowEma] = useState(true);
  const [showOi, setShowOi] = useState(true);
  const [showGex, setShowGex] = useState(true);
  const [showSmc, setShowSmc] = useState(true);
  const [oiDisplay, setOiDisplay] = useState<'oi' | 'gex' | 'delta'>('oi');

  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el || !market?.candles?.length) return;

    const isDark = theme === 'dark';
    const chart = createChart(el, {
      width: el.clientWidth,
      height: 390,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0f141e' : '#ffffff' },
        textColor: isDark ? '#9aa7bd' : '#475569',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 12,
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.06)' },
        horzLines: { color: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.06)' },
      },
      rightPriceScale: {
        borderColor: isDark ? '#232d40' : '#dde3ee',
      },
      timeScale: {
        borderColor: isDark ? '#232d40' : '#dde3ee',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#16c784',
      downColor: '#ea3943',
      borderVisible: false,
      wickUpColor: '#16c784',
      wickDownColor: '#ea3943',
    });

    const formattedCandles = market.candles.map((c: any) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    candleSeries.setData(formattedCandles);

    if (showEma && smc?.series) {
      const ema20 = chart.addSeries(LineSeries, { color: '#e0ab1f', lineWidth: 1, title: 'EMA20' });
      ema20.setData(smc.series.ema20.map((d: any) => ({ time: d.time as UTCTimestamp, value: d.value })));
      const ema50 = chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 1, title: 'EMA50' });
      ema50.setData(smc.series.ema50.map((d: any) => ({ time: d.time as UTCTimestamp, value: d.value })));
    }

    // Price Lines: SMC BSL/SSL & Golden Zone
    if (showSmc && smc?.smc) {
      candleSeries.createPriceLine({
        price: smc.smc.bsl,
        color: '#3b82f6',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'BSL',
      });
      candleSeries.createPriceLine({
        price: smc.smc.ssl,
        color: '#ef4444',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'SSL',
      });
      if (smc.smc.golden_zone) {
        candleSeries.createPriceLine({
          price: smc.smc.golden_zone.high,
          color: '#16c784',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: 'Golden Zone',
        });
      }
    }

    // Price Lines: CME OI Call/Put Walls & GEX Gamma Flip
    if (showOi && oiGex) {
      candleSeries.createPriceLine({
        price: oiGex.call_wall.cfd_price,
        color: '#ea3943',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: `Call Wall (${(oiGex.call_wall.contracts / 1000).toFixed(1)}K)`,
      });
      candleSeries.createPriceLine({
        price: oiGex.put_wall.cfd_price,
        color: '#3b82f6',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: `Put Wall (${(oiGex.put_wall.contracts / 1000).toFixed(1)}K)`,
      });
    }

    if (showGex && oiGex) {
      candleSeries.createPriceLine({
        price: oiGex.gamma_flip_cfd,
        color: '#f59e0b',
        lineWidth: 2,
        lineStyle: LineStyle.LargeDashed,
        axisLabelVisible: true,
        title: 'Gamma Flip',
      });
      candleSeries.createPriceLine({
        price: oiGex.max_pain.cfd_price,
        color: '#94a3b8',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: 'Max Pain',
      });
    }

    chart.timeScale().fitContent();

    const ro = new ResizeObserver(() => {
      if (el) chart.applyOptions({ width: el.clientWidth });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [market, smc, oiGex, theme, showEma, showOi, showGex, showSmc]);

  const strikes = oiGex?.strikes ? [...oiGex.strikes].reverse() : [];
  const maxOi = Math.max(1, ...strikes.map((s: any) => Math.max(s.call_oi, s.put_oi)));
  const maxGex = Math.max(0.5, ...strikes.map((s: any) => Math.abs(s.net_gex_m)));
  const maxDelta = Math.max(1, ...strikes.map((s: any) => Math.max(s.call_delta_oi, s.put_delta_oi)));

  return (
    <div className="stack-md">
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <span>{symbol} · {timeframe}</span>
              <span className="mono text-gold">{market?.price?.toFixed(symbol === 'EURUSD' ? 5 : 2)}</span>
              <span className={`badge ${market?.change_24h_pct >= 0 ? 'badge-green' : 'badge-red'} mono`}>
                {market?.change_24h_pct >= 0 ? '+' : ''}{market?.change_24h_pct}%
              </span>
            </h2>
            <p className="card-desc">
              Feed: {market?.source} · Spread {market?.spread_points} pts · อัปเดต {market?.updated_at}
            </p>
          </div>
          <div className="wrap-gap">
            {['M5', 'M15', 'H1', 'H4'].map((tf) => (
              <button
                key={tf}
                className={`btn btn-sm ${timeframe === tf ? 'btn-primary' : ''}`}
                onClick={() => onTimeframeChange(tf)}
              >
                {tf}
              </button>
            ))}
            {symbol === 'XAUUSD' && (
              <>
                <span className="text-muted" style={{ margin: '0 2px' }}>|</span>
                {[
                  { id: 'all', label: 'All OI' },
                  { id: 'weekly', label: 'Weekly' },
                  { id: '0dte', label: '0DTE' },
                ].map((e) => (
                  <button
                    key={e.id}
                    className={`btn btn-sm ${expiryMode === e.id ? 'btn-primary' : ''}`}
                    onClick={() => onExpiryChange(e.id)}
                  >
                    {e.label}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>

        {/* Overlay Toggles */}
        <div className="wrap-gap" style={{ marginBottom: 10 }}>
          <button className={`pill-toggle ${showEma ? 'active' : ''}`} onClick={() => setShowEma(!showEma)}>EMA 20/50</button>
          <button className={`pill-toggle ${showSmc ? 'active' : ''}`} onClick={() => setShowSmc(!showSmc)}>SMC Golden Zone · BSL/SSL</button>
          {symbol === 'XAUUSD' && (
            <>
              <button className={`pill-toggle ${showOi ? 'active' : ''}`} onClick={() => setShowOi(!showOi)}>CME Call/Put Walls</button>
              <button className={`pill-toggle ${showGex ? 'active' : ''}`} onClick={() => setShowGex(!showGex)}>Gamma Flip &amp; Max Pain</button>
            </>
          )}
        </div>

        {/* Real TradingView Lightweight Chart */}
        <div
          ref={chartContainerRef}
          style={{
            width: '100%',
            height: 390,
            borderRadius: 10,
            overflow: 'hidden',
            border: '1px solid var(--border)',
          }}
        />

        {/* Key Levels Summary Strip */}
        {oiGex && (
          <div className="grid-4" style={{ marginTop: 12 }}>
            <div className="card-subtle">
              <div className="text-muted" style={{ fontSize: 12 }}>Call Wall (โซนต้าน)</div>
              <div className="mono text-red" style={{ fontWeight: 700, fontSize: 15 }}>{oiGex.call_wall.cfd_price.toFixed(2)}</div>
              <div className="text-muted" style={{ fontSize: 12 }}>Strike {oiGex.call_wall.futures_strike} · {(oiGex.call_wall.contracts / 1000).toFixed(1)}K สัญญา</div>
            </div>
            <div className="card-subtle">
              <div className="text-muted" style={{ fontSize: 12 }}>Put Wall (โซนรับ)</div>
              <div className="mono text-blue" style={{ fontWeight: 700, fontSize: 15 }}>{oiGex.put_wall.cfd_price.toFixed(2)}</div>
              <div className="text-muted" style={{ fontSize: 12 }}>Strike {oiGex.put_wall.futures_strike} · {(oiGex.put_wall.contracts / 1000).toFixed(1)}K สัญญา</div>
            </div>
            <div className="card-subtle">
              <div className="text-muted" style={{ fontSize: 12 }}>Gamma Flip · Max Pain</div>
              <div className="mono text-gold" style={{ fontWeight: 700, fontSize: 15 }}>{oiGex.gamma_flip_cfd.toFixed(2)}</div>
              <div className="text-muted" style={{ fontSize: 12 }}>Max Pain {oiGex.max_pain.cfd_price.toFixed(0)} · ±1SD ±{oiGex.one_sd_move}</div>
            </div>
            <div className="card-subtle">
              <div className="text-muted" style={{ fontSize: 12 }}>Dealer Gamma Regime</div>
              <div className={`mono ${oiGex.dealer_regime === 'POSITIVE_GAMMA' ? 'text-green' : 'text-red'}`} style={{ fontWeight: 700, fontSize: 14 }}>
                {oiGex.dealer_regime === 'POSITIVE_GAMMA' ? '+GEX Pinning' : '-GEX Breakout'}
              </div>
              <div className="text-muted" style={{ fontSize: 12 }}>GC–CFD Basis +{oiGex.basis_offset} · IV {oiGex.implied_vol_pct}%</div>
            </div>
          </div>
        )}
      </div>

      {/* CME OI / GEX Depth & Daily OI Delta Ladder */}
      {oiGex && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">CME Options Strike Ladder &amp; Daily OI Delta</h3>
              <p className="card-desc">{oiGex.summary_th}</p>
            </div>
            <div className="wrap-gap">
              <button className={`btn btn-sm ${oiDisplay === 'oi' ? 'btn-primary' : ''}`} onClick={() => setOiDisplay('oi')}>Call / Put OI</button>
              <button className={`btn btn-sm ${oiDisplay === 'gex' ? 'btn-primary' : ''}`} onClick={() => setOiDisplay('gex')}>Net GEX ($M)</button>
              <button className={`btn btn-sm ${oiDisplay === 'delta' ? 'btn-primary' : ''}`} onClick={() => setOiDisplay('delta')}>OI เปลี่ยนจากเมื่อวาน</button>
            </div>
          </div>

          <div className="stack-sm">
            {strikes.map((s: any) => {
              const nearSpot = Math.abs(s.cfd_price - oiGex.spot_price) <= 13;
              return (
                <div
                  key={s.futures_strike}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '125px 1fr 1fr',
                    alignItems: 'center',
                    gap: 10,
                    padding: '5px 8px',
                    borderRadius: 8,
                    background: nearSpot ? 'var(--gold-soft)' : 'var(--surface-2)',
                    border: nearSpot ? '1px solid var(--gold)' : '1px solid var(--border)',
                    fontSize: 12,
                  }}
                >
                  <div className="mono" style={{ fontWeight: nearSpot ? 700 : 500 }}>
                    {s.cfd_price.toFixed(0)} <span className="text-muted">(GC {s.futures_strike})</span>
                  </div>

                  {oiDisplay === 'gex' ? (
                    <div style={{ gridColumn: 'span 2', display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div className="bar-track" style={{ flex: 1 }}>
                        <div
                          className="bar-fill"
                          style={{
                            width: `${(Math.abs(s.net_gex_m) / maxGex) * 100}%`,
                            background: s.net_gex_m >= 0 ? 'var(--green)' : 'var(--red)',
                          }}
                        />
                      </div>
                      <span className={`mono ${s.net_gex_m >= 0 ? 'text-green' : 'text-red'}`} style={{ width: 85, textAlign: 'right', fontWeight: 600 }}>
                        {s.net_gex_m >= 0 ? '+' : ''}${s.net_gex_m}M GEX
                      </span>
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="mono text-blue" style={{ width: 58 }}>
                          P {oiDisplay === 'oi' ? `${(s.put_oi / 1000).toFixed(1)}K` : `+${s.put_delta_oi}`}
                        </span>
                        <div className="bar-track" style={{ flex: 1 }}>
                          <div
                            className="bar-fill"
                            style={{
                              width: `${((oiDisplay === 'oi' ? s.put_oi : s.put_delta_oi) / (oiDisplay === 'oi' ? maxOi : maxDelta)) * 100}%`,
                              background: 'var(--blue)',
                            }}
                          />
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="mono text-red" style={{ width: 58 }}>
                          C {oiDisplay === 'oi' ? `${(s.call_oi / 1000).toFixed(1)}K` : `+${s.call_delta_oi}`}
                        </span>
                        <div className="bar-track" style={{ flex: 1 }}>
                          <div
                            className="bar-fill"
                            style={{
                              width: `${((oiDisplay === 'oi' ? s.call_oi : s.call_delta_oi) / (oiDisplay === 'oi' ? maxOi : maxDelta)) * 100}%`,
                              background: 'var(--red)',
                            }}
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
