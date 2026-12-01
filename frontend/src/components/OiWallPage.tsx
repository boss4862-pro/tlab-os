import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  LineStyle,
  createChart,
  type UTCTimestamp,
} from 'lightweight-charts';
import { Bell, Trash2 } from 'lucide-react';
import { apiPost } from '../api';
import { getBrokerOffset, setBrokerOffset } from '../cloudFallback';
import {
  computeVolumeProfile,
  evaluatePlanScorecard,
  getDataDrivenSessions,
  getPriceAlerts,
  playAlertChime,
  savePriceAlerts,
  type SpotPriceAlert,
} from '../tlabAnalytics';

import { TvSuperchartWidget } from './TradingViewWidgets';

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
  const seriesRef = useRef<any>(null);
  const lastCandleRef = useRef<any>(null);
  const [chartEngine, setChartEngine] = useState<'tlab_spot' | 'tradingview_oanda'>('tlab_spot');
  const [barMode, setBarMode] = useState<'live' | 'eod' | 'gex' | 'vol'>('live');
  const [showOrderFlow, setShowOrderFlow] = useState(true);
  const [showAlerts, setShowAlerts] = useState(false);
  const [alerts, setAlerts] = useState<SpotPriceAlert[]>(() => getPriceAlerts());
  const [alertPrice, setAlertPrice] = useState('');
  const [alertDir, setAlertDir] = useState<'above' | 'below'>('above');
  const [alertLabel, setAlertLabel] = useState('');
  const [triggeredBanner, setTriggeredBanner] = useState('');
  const [selectedStrike, setSelectedStrike] = useState<number | null>(null);
  const [offsetInput, setOffsetInput] = useState<string>(() => String(getBrokerOffset()));
  const [offsetSaved, setOffsetSaved] = useState(false);

  const volProfile = useMemo(() => computeVolumeProfile(market?.candles || []), [market?.candles]);
  const sessionCycle = useMemo(() => getDataDrivenSessions(), [livePrice]);
  const planScorecard = useMemo(
    () => evaluatePlanScorecard(market?.candles || [], globalMacro?.spot_atr_h1 || 8.0),
    [market?.candles, globalMacro?.spot_atr_h1]
  );

  const applyBrokerOffset = (val: number) => {
    setBrokerOffset(val);
    setOffsetInput(String(val));
    setOffsetSaved(true);
    setTimeout(() => setOffsetSaved(false), 1800);
    onRefreshTerminal?.();
  };

  const addAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const px = parseFloat(alertPrice);
    if (!Number.isFinite(px) || px < 500) return;
    const item: SpotPriceAlert = {
      id: String(Date.now()),
      price: +px.toFixed(2),
      direction: alertDir,
      label: alertLabel.trim() || `${alertDir === 'above' ? 'ทะลุขึ้น' : 'หลุดลง'} ${px.toFixed(2)}`,
      triggered: false,
      createdAt: new Date().toLocaleTimeString('th-TH', { hour12: false }),
    };
    const next = [item, ...alerts];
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

  // Monitor live Spot ticks against active user price alerts
  useEffect(() => {
    if (!livePrice || alerts.length === 0) return;
    let changed = false;
    const updated = alerts.map((a) => {
      if (a.triggered) return a;
      const hit = (a.direction === 'above' && livePrice >= a.price) || (a.direction === 'below' && livePrice <= a.price);
      if (hit) {
        changed = true;
        playAlertChime();
        const msg = `🔔 แจ้งเตือนราคา Spot แตะระดับ! XAUUSD ${livePrice.toFixed(2)} (${a.label})`;
        setTriggeredBanner(msg);
        apiPost('/api/integrations/telegram-test', { message: `🔔 <b>TLaB Price Alert Triggered!</b>\nXAUUSD Spot: <b>${livePrice.toFixed(2)}</b>\nเงื่อนไข: ${a.label}` }).catch(() => {});
        return { ...a, triggered: true, triggeredAt: new Date().toLocaleTimeString('th-TH', { hour12: false }) };
      }
      return a;
    });
    if (changed) {
      setAlerts(updated);
      savePriceAlerts(updated);
    }
  }, [livePrice]);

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
        title: oiGex.call_wall.gld_strike ? `Call Wall (GLD ${oiGex.call_wall.gld_strike})` : `Call Wall (GC ${oiGex.call_wall.futures_strike})`,
      });
      cs.createPriceLine({
        price: oiGex.put_wall.cfd_price,
        color: '#3b82f6',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: oiGex.put_wall.gld_strike ? `Put Wall (GLD ${oiGex.put_wall.gld_strike})` : `Put Wall (GC ${oiGex.put_wall.futures_strike})`,
      });
      // Breakout / Breakdown H1 Close Levels (TLaB Data-Driven Signature!)
      cs.createPriceLine({
        price: +(oiGex.call_wall.cfd_price + 6).toFixed(2),
        color: '#dc2626',
        lineWidth: 1,
        lineStyle: LineStyle.LargeDashed,
        axisLabelVisible: true,
        title: 'Breakout (H1 Close)',
      });
      cs.createPriceLine({
        price: +(oiGex.put_wall.cfd_price - 6).toFixed(2),
        color: '#2563eb',
        lineWidth: 1,
        lineStyle: LineStyle.LargeDashed,
        axisLabelVisible: true,
        title: 'Breakdown (H1 Close)',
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
          title: `Pivot / Max Pain (GC ${oiGex.max_pain.futures_strike})`,
        });
      }
      if (oiGex.upper_1sd && oiGex.lower_1sd) {
        const meanDay = +((oiGex.upper_1sd + oiGex.lower_1sd) / 2).toFixed(2);
        const sdStep = Math.max(8, (oiGex.upper_1sd - oiGex.lower_1sd) / 2);
        cs.createPriceLine({
          price: +(meanDay + sdStep * 2).toFixed(2),
          color: '#64748b',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: '+2SD',
        });
        cs.createPriceLine({
          price: oiGex.upper_1sd,
          color: '#94a3b8',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: '+1SD (68%)',
        });
        cs.createPriceLine({
          price: meanDay,
          color: '#64748b',
          lineWidth: 1,
          lineStyle: LineStyle.LargeDashed,
          axisLabelVisible: true,
          title: 'ค่าเฉลี่ยวัน',
        });
        cs.createPriceLine({
          price: oiGex.lower_1sd,
          color: '#94a3b8',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: '-1SD (68%)',
        });
        cs.createPriceLine({
          price: +(meanDay - sdStep * 2).toFixed(2),
          color: '#64748b',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: '-2SD',
        });
      }
    }

    // Live Order Flow Volume Profile (POC / VAH / VAL) — Institutional Volume Profile
    if (showOrderFlow && volProfile) {
      cs.createPriceLine({
        price: volProfile.poc,
        color: '#f97316',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: 'Order Flow POC',
      });
      cs.createPriceLine({
        price: volProfile.vah,
        color: '#fb923c',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: 'VAH (70%)',
      });
      cs.createPriceLine({
        price: volProfile.val,
        color: '#fb923c',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: 'VAL (70%)',
      });
    }

    // Plot user active price alerts right on the Spot chart
    alerts.filter((a) => !a.triggered).forEach((a) => {
      cs.createPriceLine({
        price: a.price,
        color: '#ec4899',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `🔔 ${a.label}`,
      });
    });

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
  }, [chartEngine, market, oiGex, asiaRange, showOrderFlow, volProfile, alerts, theme]);

  // Real-time tick-by-tick candle update with exact timeframe rollover (including M1) & 1.5% glitch guard
  useEffect(() => {
    if (chartEngine !== 'tlab_spot' || !livePrice || !seriesRef.current || !lastCandleRef.current) return;
    const prev = lastCandleRef.current;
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
  const maxOi = Math.max(1, ...strikesDesc.map((s: any) => Math.max(s.call_oi + (s.call_delta_oi || 0) * 0.5, s.put_oi + (s.put_delta_oi || 0) * 0.5)));
  const maxVol = Math.max(1, ...strikesDesc.map((s: any) => Math.max(s.call_delta_oi || 0, s.put_delta_oi || 0)));
  const maxGex = Math.max(0.5, ...strikesDesc.map((s: any) => Math.abs(s.net_gex_m)));
  const deltaStrikes = mappedStrikes;
  const maxDelta = Math.max(1, ...deltaStrikes.map((s: any) => Math.max(Math.abs(s.call_delta_oi || 0), Math.abs(s.put_delta_oi || 0))));

  const topAddStrike = [...deltaStrikes].sort(
    (a: any, b: any) => (b.call_delta_oi + b.put_delta_oi) - (a.call_delta_oi + a.put_delta_oi)
  )[0];
  const minDeltaStrike = [...deltaStrikes].sort(
    (a: any, b: any) => Math.min(a.call_delta_oi, a.put_delta_oi) - Math.min(b.call_delta_oi, b.put_delta_oi)
  )[0];

  const fmtK = (n: number) => (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(Math.round(n)));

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
      {triggeredBanner && (
        <div className="card-soft row-between" style={{ borderColor: 'var(--gold)', background: 'var(--gold-soft)', fontWeight: 700, fontSize: 13 }}>
          <span>{triggeredBanner}</span>
          <button className="pill" onClick={() => setTriggeredBanner('')}>รับทราบ</button>
        </div>
      )}

      {/* TLaB Institutional 4 Thai-Time Data-Driven Sessions Bar (08:00 · 13:00 · 18:30 · 21:00 น.) */}
      <div className="card row-between" style={{ flexWrap: 'wrap', gap: 10, padding: '10px 16px' }}>
        <div className="wrap" style={{ gap: 6 }}>
          <span className="tag tag-gold mono" style={{ fontWeight: 800 }}>DATA-DRIVEN 4 รอบ/วัน</span>
          {sessionCycle.sessions.map((s) => (
            <span
              key={s.id}
              className={`tag mono ${s.status === 'latest' ? 'tag-green' : s.status === 'next' ? 'tag-ai' : 'tag-muted'}`}
              title={s.title}
            >
              {s.label} {s.status === 'latest' ? '● รอบล่าสุด' : s.status === 'next' ? '→ รอบถัดไป' : s.status === 'done' ? '✓' : ''}
            </span>
          ))}
        </div>
        <div className="wrap mono" style={{ gap: 10, fontSize: 11.5 }}>
          <span className="text-muted">รอบถัดไป <strong>{sessionCycle.nextSession.label}</strong> (อีก {sessionCycle.countdownText})</span>
          {volProfile && (
            <span className="tag tag-muted">
              Order Flow POC <strong style={{ color: '#f97316' }}>{volProfile.poc}</strong> · VA {volProfile.val}–{volProfile.vah}
            </span>
          )}
        </div>
      </div>

      {/* Main Chart + Right Overlaid CME OI Wall Panel */}
      <div className="card stack-sm" style={{ padding: 16 }}>
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div className="wrap">
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              กราฟ Spot ทองคำ (OANDA:XAUUSD) กับกำแพง CME OI &amp; Order Flow
            </h1>
            <span className="tag tag-green mono">
              <span className="dot" style={{ background: 'var(--green)' }} />
              SPOT {spotNow.toFixed(2)}
            </span>
            <span className="tag tag-muted mono">{liveQuote?.source || market?.source || 'OANDA:XAUUSD Spot'}</span>
            <span className={`tag ${oiGex.dealer_regime === 'POSITIVE_GAMMA' ? 'tag-green' : 'tag-red'}`}>
              {oiGex.dealer_regime === 'POSITIVE_GAMMA' ? 'Positive GEX (คุมกรอบ)' : 'Negative GEX (เร่งเทรนด์)'}
            </span>
            <span className={`tag ${oiGex.is_estimated === false ? 'tag-green' : 'tag-gold'} mono`} title={oiGex.data_source || 'Spot-Anchored Black-Scholes Model'}>
              {oiGex.data_badge || 'MODEL EST.'}
            </span>
          </div>

          <div className="wrap" style={{ gap: 6 }}>
            <button
              className={`pill ${chartEngine === 'tlab_spot' ? 'active' : ''}`}
              onClick={() => setChartEngine('tlab_spot')}
            >
              กราฟ Spot + OI/POC
            </button>
            <button
              className={`pill ${chartEngine === 'tradingview_oanda' ? 'active' : ''}`}
              onClick={() => setChartEngine('tradingview_oanda')}
            >
              TradingView OANDA สด
            </button>
            <button
              className={`pill ${showOrderFlow ? 'active' : ''}`}
              onClick={() => setShowOrderFlow(!showOrderFlow)}
              title="แสดง/ซ่อน Order Flow Volume Profile (POC / VAH / VAL)"
            >
              Order Flow POC/VA
            </button>
            <button
              className={`pill ${showAlerts ? 'active' : ''}`}
              onClick={() => setShowAlerts(!showAlerts)}
            >
              <Bell size={12} /> ตั้งแจ้งเตือน ({alerts.filter((a) => !a.triggered).length})
            </button>
            <span className="text-muted">|</span>
            {[
              { id: 'live', label: 'OI ตอนนี้' },
              { id: 'eod', label: 'OI สิ้นวัน' },
              { id: 'vol', label: 'Volume วันนี้' },
              { id: 'gex', label: 'GEX Flow' },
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
            {['M1', 'M5', 'M15', 'H1', 'H4'].map((tf) => (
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

        {/* Interactive Spot Price Alerts Drawer (TLaB "ตั้งแจ้งเตือน" + Audio Chime + Telegram!) */}
        {showAlerts && (
          <div className="card-soft stack-sm" style={{ borderLeft: '4px solid #ec4899' }}>
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ fontSize: 13 }}>ตั้งแจ้งเตือนราคา Spot XAUUSD (เสียงเตือน + แจ้งเข้า Telegram อัตโนมัติ)</strong>
              <div className="wrap" style={{ gap: 5 }}>
                <button className="pill" style={{ fontSize: 11 }} onClick={() => { setAlertPrice(callWallSpot.toFixed(2)); setAlertDir('above'); setAlertLabel(`แตะ Call Wall ${callWallSpot.toFixed(0)}`); }}>
                  + Call Wall ({callWallSpot.toFixed(1)})
                </button>
                <button className="pill" style={{ fontSize: 11 }} onClick={() => { setAlertPrice(putWallSpot.toFixed(2)); setAlertDir('below'); setAlertLabel(`แตะ Put Wall ${putWallSpot.toFixed(0)}`); }}>
                  + Put Wall ({putWallSpot.toFixed(1)})
                </button>
                {volProfile && (
                  <button className="pill" style={{ fontSize: 11 }} onClick={() => { setAlertPrice(volProfile.poc.toFixed(2)); setAlertDir(volProfile.poc >= spotNow ? 'above' : 'below'); setAlertLabel(`แตะ POC ${volProfile.poc}`); }}>
                    + POC ({volProfile.poc})
                  </button>
                )}
              </div>
            </div>
            <form onSubmit={addAlert} className="wrap" style={{ gap: 8 }}>
              <select className="select" style={{ width: 150 }} value={alertDir} onChange={(e) => setAlertDir(e.target.value as any)}>
                <option value="above">ราคาขึ้นแตะ ≥</option>
                <option value="below">ราคาลงแตะ ≤</option>
              </select>
              <input
                className="input mono"
                style={{ width: 130 }}
                type="number"
                step="0.1"
                placeholder={spotNow.toFixed(2)}
                value={alertPrice}
                onChange={(e) => setAlertPrice(e.target.value)}
                required
              />
              <input
                className="input"
                style={{ flex: 1, minWidth: 160 }}
                placeholder="บันทึกช่วยจำ (เช่น รอ H1 ปิดเหนือแนวต้าน)"
                value={alertLabel}
                onChange={(e) => setAlertLabel(e.target.value)}
              />
              <button type="submit" className="btn btn-gold btn-sm">เพิ่มแจ้งเตือน</button>
            </form>
            {alerts.length > 0 && (
              <div className="wrap" style={{ gap: 6 }}>
                {alerts.map((a) => (
                  <span key={a.id} className={`tag mono ${a.triggered ? 'tag-green' : 'tag-ai'}`} style={{ gap: 6 }}>
                    {a.triggered ? '✓ แตะแล้ว' : a.direction === 'above' ? '▲ ≥' : '▼ ≤'} {a.price.toFixed(2)} · {a.label}
                    <button
                      onClick={() => removeAlert(a.id)}
                      style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                      title="ลบแจ้งเตือน"
                    >
                      <Trash2 size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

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
          <span className="wrap" style={{ gap: 5 }}><span className="dot" style={{ background: 'rgba(148,163,184,0.6)' }} /> เทรดเพิ่มวันนี้ (นับครึ่งหนึ่ง)</span>
          <span className="wrap" style={{ gap: 5 }}><span className="dot" style={{ background: '#94a3b8' }} /> กรอบ ±1SD / ±2SD ของวัน</span>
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
              <TvSuperchartWidget
                symbol="OANDA:XAUUSD"
                interval={timeframe === 'M1' ? '1' : timeframe === 'M5' ? '5' : timeframe === 'H1' ? '60' : timeframe === 'H4' ? '240' : '15'}
                theme={theme}
                height={430}
              />
            )}

            {/* Right-Attached Interactive OI / Volume / GEX Horizontal Histogram Ladder */}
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
                <span>
                  {barMode === 'gex'
                    ? 'Net GEX ($M)'
                    : barMode === 'vol'
                      ? 'Volume วันนี้ (C/P)'
                      : barMode === 'eod'
                        ? 'OI สิ้นวัน (EOD)'
                        : 'OI ตอนนี้ + ½Vol'}
                </span>
                <span>Spot (Strike)</span>
              </div>
              {strikesDesc.map((s: any) => {
                const isSpot = Math.abs(s.spot_price_live - spotNow) <= 18;
                const isCallWall = s.futures_strike === oiGex.call_wall.futures_strike;
                const isPutWall = s.futures_strike === oiGex.put_wall.futures_strike;
                const isMaxPain = s.futures_strike === oiGex.max_pain.futures_strike;
                const isSelected = inspectedStrike?.futures_strike === s.futures_strike;
                const callBaseW = (s.call_oi / maxOi) * 100;
                const putBaseW = (s.put_oi / maxOi) * 100;
                const callAddW = barMode === 'live' ? (((s.call_delta_oi || 0) * 0.5) / maxOi) * 100 : 0;
                const putAddW = barMode === 'live' ? (((s.put_delta_oi || 0) * 0.5) / maxOi) * 100 : 0;
                const callVolW = ((s.call_delta_oi || 0) / maxVol) * 100;
                const putVolW = ((s.put_delta_oi || 0) / maxVol) * 100;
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
                      background: isSpot
                        ? 'var(--gold-soft)'
                        : isCallWall
                          ? 'var(--red-soft)'
                          : isPutWall
                            ? 'var(--blue-soft)'
                            : 'transparent',
                    }}
                    title={`คลิกเพื่อดูรายละเอียด — ${s.gld_strike ? `GLD ${s.gld_strike} / ` : ''}GC ${s.futures_strike} → Spot ${s.spot_price_live.toFixed(2)} | Call ${s.call_oi.toLocaleString()} · Put ${s.put_oi.toLocaleString()}`}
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
                    ) : barMode === 'vol' ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-end' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 3, width: '100%', justifyContent: 'flex-end' }}>
                          {(isCallWall || isPutWall || isSpot) && (
                            <span className="mono text-muted" style={{ fontSize: 8.5 }}>C {fmtK(s.call_delta_oi || 0)}</span>
                          )}
                          <div style={{ width: `${Math.max(4, callVolW * 0.75)}%`, height: 6, borderRadius: 3, background: '#f43f5e' }} />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 3, width: '100%', justifyContent: 'flex-end' }}>
                          {(isCallWall || isPutWall || isSpot) && (
                            <span className="mono text-muted" style={{ fontSize: 8.5 }}>P {fmtK(s.put_delta_oi || 0)}</span>
                          )}
                          <div style={{ width: `${Math.max(4, putVolW * 0.75)}%`, height: 6, borderRadius: 3, background: '#3b82f6' }} />
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-end' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 2, width: '100%', justifyContent: 'flex-end' }}>
                          {(isCallWall || isPutWall || isMaxPain) && (
                            <span className="mono" style={{ fontSize: 8.5, color: isCallWall ? 'var(--red)' : 'var(--muted)' }}>
                              C {fmtK(s.call_oi)}
                            </span>
                          )}
                          {callAddW > 0.5 && (
                            <div style={{ width: `${Math.min(25, callAddW * 0.7)}%`, height: 6, borderRadius: '3px 0 0 3px', background: 'rgba(244, 63, 94, 0.35)' }} />
                          )}
                          <div style={{ width: `${Math.max(4, callBaseW * 0.72)}%`, height: 6, borderRadius: 3, background: '#f43f5e' }} />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 2, width: '100%', justifyContent: 'flex-end' }}>
                          {(isCallWall || isPutWall || isMaxPain) && (
                            <span className="mono" style={{ fontSize: 8.5, color: isPutWall ? 'var(--blue)' : 'var(--muted)' }}>
                              P {fmtK(s.put_oi)}
                            </span>
                          )}
                          {putAddW > 0.5 && (
                            <div style={{ width: `${Math.min(25, putAddW * 0.7)}%`, height: 6, borderRadius: '3px 0 0 3px', background: 'rgba(59, 130, 246, 0.35)' }} />
                          )}
                          <div style={{ width: `${Math.max(4, putBaseW * 0.72)}%`, height: 6, borderRadius: 3, background: '#3b82f6' }} />
                        </div>
                      </div>
                    )}
                    <div className="mono" style={{ textAlign: 'right', lineHeight: 1.15 }}>
                      <div style={{ fontSize: 11.5, fontWeight: isSpot || isCallWall || isPutWall ? 800 : 600 }}>
                        {s.spot_price_live.toFixed(1)}{isMaxPain ? ' ★' : ''}
                      </div>
                      <div className="text-muted" style={{ fontSize: 9.5 }}>
                        {s.gld_strike ? `GLD ${s.gld_strike}` : `GC ${s.futures_strike}`}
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
            <span className="tag tag-red">Call สุทธิ +{((oiGex.net_call_delta || 0) / 1000).toFixed(1)}K</span>
            <span className="tag tag-blue">Put สุทธิ +{((oiGex.net_put_delta || 0) / 1000).toFixed(1)}K</span>
            {topAddStrike && (
              <span className="tag tag-green">
                เพิ่มมากสุด Spot {topAddStrike.spot_price_live.toFixed(0)} ({topAddStrike.call_delta_oi >= topAddStrike.put_delta_oi ? `Call +${topAddStrike.call_delta_oi}` : `Put +${topAddStrike.put_delta_oi}`})
              </span>
            )}
            {minDeltaStrike && (
              <span className="tag tag-muted">
                เบาบางสุด Spot {minDeltaStrike.spot_price_live.toFixed(0)} ({Math.min(minDeltaStrike.call_delta_oi, minDeltaStrike.put_delta_oi)})
              </span>
            )}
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
                      <>
                        <div
                          style={{
                            position: 'absolute',
                            top: -2,
                            bottom: 24,
                            left: '50%',
                            borderLeft: '1.5px dashed #facc15',
                            pointerEvents: 'none',
                            zIndex: 3,
                          }}
                        />
                        <span
                          className="mono"
                          style={{
                            position: 'absolute',
                            top: -22,
                            background: '#141821',
                            color: '#facc15',
                            border: '1px solid rgba(250, 204, 21, 0.45)',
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
                      </>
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

      {/* TLaB Institutional Transparent Plan Result Scorecard (TLaB-Result 1.0 Rules) + Order Flow Absorption */}
      {planScorecard && (
        <div className="grid-2">
          <div className="card stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ผลลัพธ์แผนเทรด (TLaB-Result 1.0)</h2>
                <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 11.5 }}>
                  จำลองตรวจผลทีละแท่งบนราคาจริง: แบ่งปิดเท่ากัน TP1/TP2 · แท่งเดียวชน SL+TP นับ SL ก่อน · ผลจำลองไม่ใช่การเทรดจริง
                </p>
              </div>
              <div className="wrap mono" style={{ gap: 6 }}>
                <span className={`tag ${planScorecard.totalR >= 0 ? 'tag-green' : 'tag-red'}`}>
                  สุทธิ {planScorecard.totalR >= 0 ? '+' : ''}{planScorecard.totalR}R
                </span>
                <span className="tag tag-muted">WR {planScorecard.winRate}% ({planScorecard.wins}W/{planScorecard.losses}L)</span>
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }} className="mono">
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--muted)', textAlign: 'left' }}>
                    <th style={{ padding: 6 }}>รอบ / เวลา</th>
                    <th style={{ padding: 6 }}>ฝั่ง</th>
                    <th style={{ padding: 6 }}>Entry / SL</th>
                    <th style={{ padding: 6 }}>TP1 / TP2</th>
                    <th style={{ padding: 6 }}>ผลลัพธ์</th>
                  </tr>
                </thead>
                <tbody>
                  {planScorecard.rows.slice(0, 6).map((r, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: 6 }}>{r.sessionLabel} <span className="text-muted">({r.timeStr})</span></td>
                      <td style={{ padding: 6, fontWeight: 700 }} className={r.side === 'BUY' ? 'text-green' : 'text-red'}>{r.side}</td>
                      <td style={{ padding: 6 }}>{r.entry} / <span className="text-red">{r.sl}</span></td>
                      <td style={{ padding: 6 }}>{r.tp1} / {r.tp2}</td>
                      <td style={{ padding: 6, fontWeight: 800 }} className={r.rResult > 0 ? 'text-green' : r.rResult < 0 ? 'text-red' : 'text-muted'}>
                        {r.outcome === 'NO_FILL' ? 'ไม่แตะโซน' : `${r.outcome} (${r.rResult >= 0 ? '+' : ''}${r.rResult}R)`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Live Order Flow Volume Profile (POC · VAH · VAL · Absorption Zones) */}
          <div className="card stack-sm">
            <div className="row-between">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Order Flow ทองคำ (Volume Profile &amp; Absorption)</h2>
                <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 11.5 }}>
                  คำนวณจริงจาก 120 แท่งล่าสุด: จุดวอลุ่มหนาสุด (POC), กรอบ 70% Value Area (VAH/VAL) และโซนดูดซับสภาพคล่อง
                </p>
              </div>
              <span className="tag tag-gold mono">LIVE NOW</span>
            </div>

            {volProfile && (
              <>
                <div className="grid-3 mono" style={{ fontSize: 12 }}>
                  <div className="card-soft">
                    <div className="text-muted" style={{ fontSize: 10.5 }}>VAH (กรอบบน 70%)</div>
                    <strong style={{ fontSize: 15, color: '#fb923c' }}>{volProfile.vah}</strong>
                  </div>
                  <div className="card-soft" style={{ borderColor: '#f97316' }}>
                    <div className="text-muted" style={{ fontSize: 10.5 }}>POC (วอลุ่มหนาสุด)</div>
                    <strong style={{ fontSize: 15, color: '#f97316' }}>{volProfile.poc}</strong>
                  </div>
                  <div className="card-soft">
                    <div className="text-muted" style={{ fontSize: 10.5 }}>VAL (กรอบล่าง 70%)</div>
                    <strong style={{ fontSize: 15, color: '#fb923c' }}>{volProfile.val}</strong>
                  </div>
                </div>

                {/* Visual Horizontal Order Flow Buy/Sell Volume Profile Histogram */}
                {(() => {
                  const topBins = [...volProfile.bins].reverse().filter((_, idx) => idx % 2 === 0 || volProfile.bins[volProfile.bins.length - 1 - idx]?.price === volProfile.poc).slice(0, 14);
                  const maxV = Math.max(1, ...topBins.map((b) => b.totalVol));
                  return (
                    <div className="card-soft stack-sm" style={{ gap: 3, padding: '8px 10px' }}>
                      <div className="row-between mono text-muted" style={{ fontSize: 10 }}>
                        <span>ราคา Spot</span>
                        <span>Buy (เขียว) vs Sell (แดง) Volume Profile</span>
                      </div>
                      {topBins.map((b) => {
                        const isPoc = b.price === volProfile.poc;
                        const inVa = b.price >= volProfile.val && b.price <= volProfile.vah;
                        const buyW = (b.buyVol / maxV) * 100;
                        const sellW = (b.sellVol / maxV) * 100;
                        return (
                          <div
                            key={b.price}
                            className="mono"
                            style={{
                              display: 'grid',
                              gridTemplateColumns: '64px 1fr 48px',
                              alignItems: 'center',
                              gap: 6,
                              fontSize: 10.5,
                              padding: '1px 4px',
                              borderRadius: 5,
                              background: isPoc ? 'rgba(249, 115, 22, 0.14)' : inVa ? 'rgba(251, 146, 60, 0.05)' : 'transparent',
                            }}
                          >
                            <strong style={{ color: isPoc ? '#f97316' : 'var(--fg)' }}>
                              {b.price.toFixed(1)}{isPoc ? ' ★' : ''}
                            </strong>
                            <div style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: 'var(--border)' }}>
                              <div style={{ width: `${buyW}%`, background: '#10b981' }} />
                              <div style={{ width: `${sellW}%`, background: '#ef4444' }} />
                            </div>
                            <span className="text-muted" style={{ textAlign: 'right', fontSize: 9.5 }}>
                              {Math.round(b.totalVol)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                <div className="stack-sm" style={{ gap: 5 }}>
                  <strong style={{ fontSize: 12 }}>โซนดูดซับสภาพคล่องล่าสุด (Institutional Absorption Zones)</strong>
                  {volProfile.absorptionZones.length === 0 ? (
                    <div className="card-soft text-muted" style={{ fontSize: 12 }}>ยังไม่พบแท่งดูดซับวอลุ่มผิดปกติในช่วง 48 แท่งล่าสุด</div>
                  ) : (
                    volProfile.absorptionZones.map((az, idx) => (
                      <div key={idx} className="card-soft row-between mono" style={{ padding: '7px 10px', fontSize: 12 }}>
                        <span className={az.side === 'BUY_ABSORB' ? 'text-green' : 'text-red'} style={{ fontWeight: 700 }}>
                          {az.side === 'BUY_ABSORB' ? '▲ Buy Absorption (ดูดซับแรงขาย)' : '▼ Sell Absorption (ดูดซับแรงซื้อ)'}
                        </span>
                        <strong>Spot {az.price.toFixed(2)}</strong>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

