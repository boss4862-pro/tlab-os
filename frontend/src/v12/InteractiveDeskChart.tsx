import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  AlertTriangle,
  Bell,
  BellPlus,
  Camera,
  Check,
  Crosshair,
  Eye,
  Layers,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { getCachedXauBasis } from '../cloudFallback';
import type { DeskCandle, DeskLevelsFeed, DeskPriceAlert, RoundHistoryItem } from './types';

export interface ActivePlanOverlay {
  buyLow?: number | null;
  buyHigh?: number | null;
  buySl?: number | null;
  buyTps?: number[];
  sellLow?: number | null;
  sellHigh?: number | null;
  sellSl?: number | null;
  sellTps?: number[];
}

interface Props {
  desk: DeskLevelsFeed | null;
  livePrice?: number;
  planOverlay?: ActivePlanOverlay | null;
  replayRound?: RoundHistoryItem | null;
  focusTarget?: { price: number; label: string; nonce: number } | null;
  theme: 'light' | 'dark';
  marketOpen: boolean;
  alerts: DeskPriceAlert[];
  onAddAlert: (price: number, currentPrice: number | null, label?: string) => Promise<any>;
  onRemoveAlert: (id: string) => Promise<any>;
  onClearReplay?: () => void;
}

type TfKey = '5m' | '15m' | '1h' | '4h';

interface LayerState {
  sdBands: boolean;
  instLevels: boolean;
  planZones: boolean;
  starDensity: boolean;
  tpoProfile: boolean;
  orderbookWalls: boolean;
  newsBands: boolean;
}

const DEFAULT_LAYERS: LayerState = {
  sdBands: true,
  instLevels: true,
  planZones: true,
  starDensity: true,
  tpoProfile: true,
  orderbookWalls: false,
  newsBands: true,
};

const fmtUsd = (n: number | null | undefined) =>
  n !== null && n !== undefined && Number.isFinite(n)
    ? `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : '—';

async function fetchLiveGoldCandles(tf: TfKey, anchorSpot?: number | null): Promise<DeskCandle[]> {
  const intervalMap: Record<TfKey, string> = { '5m': '5m', '15m': '15m', '1h': '1h', '4h': '4h' };
  const limitMap: Record<TfKey, number> = { '5m': 140, '15m': 140, '1h': 140, '4h': 120 };
  const urls = [
    `https://data-api.binance.vision/api/v3/klines?symbol=PAXGUSDT&interval=${intervalMap[tf]}&limit=${limitMap[tf]}`,
    `https://api.binance.com/api/v3/klines?symbol=PAXGUSDT&interval=${intervalMap[tf]}&limit=${limitMap[tf]}`,
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (!res.ok) continue;
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length < 10) continue;
      const rawLast = Number(rows[rows.length - 1][4]);
      const cachedBasis = getCachedXauBasis();
      const validBasis = typeof cachedBasis === 'number' && Number.isFinite(cachedBasis) && Math.abs(cachedBasis) < 120 ? cachedBasis : 0;
      const offset: number =
        anchorSpot && Number.isFinite(anchorSpot) && rawLast > 500
          ? anchorSpot - rawLast
          : validBasis;
      return rows
        .map((r: any) => ({
          time: Math.floor(Number(r[0]) / 1000),
          open: +(Number(r[1]) + offset).toFixed(2),
          high: +(Number(r[2]) + offset).toFixed(2),
          low: +(Number(r[3]) + offset).toFixed(2),
          close: +(Number(r[4]) + offset).toFixed(2),
          volume: Number(r[5]) || 0,
        }))
        .filter((c: DeskCandle) => c.time > 0 && c.open > 500 && c.close > 500);
    } catch {
      continue;
    }
  }
  return [];
}

export const InteractiveDeskChart: React.FC<Props> = ({
  desk,
  livePrice,
  planOverlay,
  replayRound,
  focusTarget,
  theme,
  marketOpen,
  alerts,
  onAddAlert,
  onRemoveAlert,
  onClearReplay,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const markersRef = useRef<any>(null);

  const [tf, setTf] = useState<TfKey>('15m');
  const [candles, setCandles] = useState<DeskCandle[]>([]);
  const [candleSrc, setCandleSrc] = useState<'live' | 'snapshot'>('snapshot');
  const [loadingCandles, setLoadingCandles] = useState(false);
  const [layers, setLayers] = useState<LayerState>(DEFAULT_LAYERS);
  const [planOnlyMode, setPlanOnlyMode] = useState(false);
  const [showLayerPanel, setShowLayerPanel] = useState(false);
  const [clickAlertMode, setClickAlertMode] = useState(false);
  const [showAlertsList, setShowAlertsList] = useState(false);
  const [toast, setToast] = useState('');
  const [localFocus, setLocalFocus] = useState<{ price: number; label: string } | null>(null);

  const currentSpot = useMemo(() => {
    if (livePrice && Number.isFinite(livePrice) && livePrice > 500) return livePrice;
    if (desk?.spot_live && desk.spot_live > 500) return desk.spot_live;
    if (candles.length) return candles[candles.length - 1].close;
    return null;
  }, [livePrice, desk?.spot_live, candles]);

  const effectivePlan = useMemo<ActivePlanOverlay | null>(() => {
    if (replayRound) {
      return {
        buyLow: replayRound.buy_zone?.low,
        buyHigh: replayRound.buy_zone?.high,
        buySl: replayRound.buy_zone?.sl,
        buyTps: replayRound.buy_zone?.tps,
        sellLow: replayRound.sell_zone?.low,
        sellHigh: replayRound.sell_zone?.high,
        sellSl: replayRound.sell_zone?.sl,
        sellTps: replayRound.sell_zone?.tps,
      };
    }
    return planOverlay || null;
  }, [replayRound, planOverlay]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  }, []);

  const loadCandles = useCallback(async () => {
    setLoadingCandles(true);
    try {
      const liveRows = await fetchLiveGoldCandles(tf, currentSpot ?? desk?.spot_live ?? null);
      if (liveRows.length >= 10) {
        setCandles(liveRows);
        setCandleSrc('live');
        return;
      }
      const fb = tf === '15m' || tf === '5m' ? desk?.fallback_candles_m15 : desk?.fallback_candles_h1;
      if (fb && fb.length) {
        setCandles(fb);
        setCandleSrc('snapshot');
      } else if (desk?.fallback_candles_h1?.length) {
        setCandles(desk.fallback_candles_h1);
        setCandleSrc('snapshot');
      }
    } finally {
      setLoadingCandles(false);
    }
  }, [tf, currentSpot, desk]);

  useEffect(() => {
    loadCandles();
  }, [tf, desk?.spot_live]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!focusTarget?.price) return;
    setLocalFocus({ price: focusTarget.price, label: focusTarget.label });
    showToast(`ไฮไลต์ระดับ ${fmtUsd(focusTarget.price)} (${focusTarget.label}) บนกราฟแล้ว`);
  }, [focusTarget, showToast]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const isDark = theme === 'dark';

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 460,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0e1219' : '#ffffff' },
        textColor: isDark ? '#98a2b3' : '#4b5563',
        fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(255,255,255,0.045)' : 'rgba(17,19,24,0.05)' },
        horzLines: { color: isDark ? 'rgba(255,255,255,0.045)' : 'rgba(17,19,24,0.05)' },
      },
      crosshair: {
        vertLine: { color: isDark ? 'rgba(212,168,67,0.45)' : 'rgba(154,111,16,0.4)' },
        horzLine: { color: isDark ? 'rgba(212,168,67,0.45)' : 'rgba(154,111,16,0.4)' },
      },
      rightPriceScale: {
        borderColor: isDark ? 'rgba(255,255,255,0.09)' : 'rgba(17,19,24,0.1)',
        scaleMargins: { top: 0.12, bottom: 0.12 },
      },
      timeScale: {
        borderColor: isDark ? 'rgba(255,255,255,0.09)' : 'rgba(17,19,24,0.1)',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: isDark ? '#16a374' : '#0e855b',
      downColor: isDark ? '#dc4c4c' : '#c43131',
      borderVisible: false,
      wickUpColor: isDark ? '#16a374' : '#0e855b',
      wickDownColor: isDark ? '#dc4c4c' : '#c43131',
    });

    chartRef.current = chart;
    seriesRef.current = series;

    const ro = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      priceLinesRef.current = [];
      markersRef.current = null;
    };
  }, [theme]);

  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return;

    const onClick = (param: any) => {
      if (!clickAlertMode || !param?.point) return;
      const px = series.coordinateToPrice(param.point.y);
      if (px && Number.isFinite(px) && px > 500) {
        const rounded = Math.round(Number(px) * 100) / 100;
        onAddAlert(rounded, currentSpot, `ตั้งจากกราฟ $${rounded.toLocaleString('en-US')}`);
        setClickAlertMode(false);
        showToast(`ตั้งแจ้งเตือนที่ $${rounded.toLocaleString('en-US')} เรียบร้อย`);
      }
    };
    chart.subscribeClick(onClick);
    return () => {
      chart.unsubscribeClick(onClick);
    };
  }, [clickAlertMode, currentSpot, onAddAlert, showToast]);

  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart || !candles.length) return;

    const seen = new Set<number>();
    const cleanBars = candles
      .filter((c) => {
        if (seen.has(c.time)) return false;
        seen.add(c.time);
        return true;
      })
      .sort((a, b) => a.time - b.time);

    series.setData(
      cleanBars.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    for (const pl of priceLinesRef.current) {
      try {
        series.removePriceLine(pl);
      } catch {
        // ignore
      }
    }
    priceLinesRef.current = [];

    const addLine = (price: number | null | undefined, title: string, color: string, style = LineStyle.Dashed, lineWidth: 1 | 2 = 1) => {
      if (!price || !Number.isFinite(price) || price < 500) return;
      const pl = series.createPriceLine({
        price,
        color,
        lineWidth,
        lineStyle: style,
        axisLabelVisible: true,
        title,
      });
      priceLinesRef.current.push(pl);
    };

    const showSd = !planOnlyMode && layers.sdBands;
    const showInst = !planOnlyMode && layers.instLevels;
    const showPlan = planOnlyMode || layers.planZones;
    const showTpo = !planOnlyMode && layers.tpoProfile;
    const showBook = !planOnlyMode && layers.orderbookWalls;
    const showNews = !planOnlyMode && layers.newsBands;

    if (showSd && desk?.volatility) {
      addLine(desk.volatility.weekly_1sd_high, '1SD บน (สัปดาห์)', '#6366f1', LineStyle.Dotted, 1);
      addLine(desk.volatility.weekly_1sd_low, '1SD ล่าง (สัปดาห์)', '#6366f1', LineStyle.Dotted, 1);
    }

    if (showInst) {
      const pivotVal = replayRound?.pivot ?? desk?.levels_ref?.pivot;
      addLine(pivotVal, 'Pivot สมดุล', '#b48212', LineStyle.Solid, 2);
      if (replayRound) {
        addLine(replayRound.resistance_1, 'แนวต้านหลักรอบเก่า', '#c43131', LineStyle.Dashed, 1);
        addLine(replayRound.support_1, 'แนวรับหลักรอบเก่า', '#0e855b', LineStyle.Dashed, 1);
      } else if (desk?.ladder?.length) {
        const topRes = desk.ladder.filter((l) => l.category === 'resistance').slice(-2);
        const topSup = desk.ladder.filter((l) => l.category === 'support').slice(0, 2);
        topRes.forEach((l) =>
          addLine(l.price, `${l.label_th}${layers.starDensity ? ` ${'★'.repeat(l.stars)}` : ''}`, 'rgba(196,49,49,0.75)', LineStyle.Dashed, 1)
        );
        topSup.forEach((l) =>
          addLine(l.price, `${l.label_th}${layers.starDensity ? ` ${'★'.repeat(l.stars)}` : ''}`, 'rgba(14,133,91,0.75)', LineStyle.Dashed, 1)
        );
      }
    }

    if (showTpo && desk?.tpo) {
      addLine(desk.tpo.poc, 'TPO POC', '#0284c7', LineStyle.SparseDotted, 1);
      addLine(desk.tpo.vah, 'TPO VAH', 'rgba(2,132,199,0.55)', LineStyle.Dotted, 1);
      addLine(desk.tpo.val, 'TPO VAL', 'rgba(2,132,199,0.55)', LineStyle.Dotted, 1);
    }

    if (showBook && desk?.orderbook) {
      desk.orderbook.top_asks.slice(0, 2).forEach((a) =>
        addLine(a.price, `Ask Wall ${'★'.repeat(a.stars)}`, 'rgba(220,76,76,0.5)', LineStyle.Dotted, 1)
      );
      desk.orderbook.top_bids.slice(0, 2).forEach((b) =>
        addLine(b.price, `Bid Wall ${'★'.repeat(b.stars)}`, 'rgba(22,163,116,0.5)', LineStyle.Dotted, 1)
      );
    }

    if (showPlan && effectivePlan) {
      if (effectivePlan.buyLow) addLine(effectivePlan.buyLow, 'BUY โซนล่าง', '#0e855b', LineStyle.Solid, 2);
      if (effectivePlan.buyHigh && effectivePlan.buyHigh !== effectivePlan.buyLow)
        addLine(effectivePlan.buyHigh, 'BUY โซนบน', '#0e855b', LineStyle.Dashed, 1);
      if (effectivePlan.buySl) addLine(effectivePlan.buySl, 'SL Buy', '#c43131', LineStyle.Dotted, 1);
      effectivePlan.buyTps?.slice(0, 2).forEach((tp, i) => addLine(tp, `TP${i + 1} Buy`, '#0e855b', LineStyle.SparseDotted, 1));

      if (effectivePlan.sellLow) addLine(effectivePlan.sellLow, 'SELL โซนล่าง', '#c43131', LineStyle.Solid, 2);
      if (effectivePlan.sellHigh && effectivePlan.sellHigh !== effectivePlan.sellLow)
        addLine(effectivePlan.sellHigh, 'SELL โซนบน', '#c43131', LineStyle.Dashed, 1);
      if (effectivePlan.sellSl) addLine(effectivePlan.sellSl, 'SL Sell', '#991b1b', LineStyle.Dotted, 1);
      effectivePlan.sellTps?.slice(0, 2).forEach((tp, i) => addLine(tp, `TP${i + 1} Sell`, '#c43131', LineStyle.SparseDotted, 1));
    }

    alerts
      .filter((a) => a.is_active)
      .forEach((a) => addLine(a.target_price, `แจ้งเตือน ${a.direction === 'above' ? '▲' : '▼'}`, '#d97706', LineStyle.SparseDotted, 1));

    if (localFocus?.price) {
      addLine(localFocus.price, `★ ${localFocus.label}`, '#eab308', LineStyle.Solid, 2);
    }

    if (markersRef.current) {
      try {
        markersRef.current.setMarkers([]);
      } catch {
        // ignore
      }
    }
    if (showNews && desk?.no_trade_windows?.length && cleanBars.length) {
      const firstTs = cleanBars[0].time;
      const lastTs = cleanBars[cleanBars.length - 1].time;
      const markers = desk.no_trade_windows
        .filter((b) => b.event_ts >= firstTs && b.event_ts <= lastTs)
        .map((b) => {
          let best = cleanBars[0];
          let minDiff = Math.abs(cleanBars[0].time - b.event_ts);
          for (const bar of cleanBars) {
            const d = Math.abs(bar.time - b.event_ts);
            if (d < minDiff) {
              minDiff = d;
              best = bar;
            }
          }
          return {
            time: best.time as UTCTimestamp,
            position: 'aboveBar' as const,
            color: '#c43131',
            shape: 'arrowDown' as const,
            text: `ข่าวแรง: ${b.title.slice(0, 18)}`,
          };
        })
        .sort((a, b) => Number(a.time) - Number(b.time));
      if (markers.length) {
        markersRef.current = createSeriesMarkers(series, markers);
      }
    }

    chart.timeScale().fitContent();
  }, [candles, layers, planOnlyMode, desk, effectivePlan, replayRound, alerts, localFocus]);

  const exportChartPng = () => {
    const chart = chartRef.current;
    if (!chart) return;
    try {
      const canvas = chart.takeScreenshot();
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `tlab-gold-chart-${desk?.date_ict || 'live'}-${tf}.png`;
      a.click();
      showToast('บันทึกภาพกราฟ PNG เรียบร้อย');
    } catch {
      showToast('ไม่สามารถบันทึกภาพกราฟในเบราว์เซอร์นี้ได้');
    }
  };

  const toggleLayer = (key: keyof LayerState) => {
    setPlanOnlyMode(false);
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeAlerts = alerts.filter((a) => a.is_active);
  const ladderRows = useMemo(() => {
    const list = desk?.ladder ? [...desk.ladder] : [];
    if (currentSpot) {
      list.push({
        id: 'spot_now',
        price: currentSpot,
        label_th: marketOpen ? 'ราคาตลาดตอนนี้' : 'ราคาปิดล่าสุด',
        category: 'spot',
        stars: 0,
        distance_usd: 0,
        confluences_th: [],
      });
    }
    return list.sort((a, b) => b.price - a.price);
  }, [desk?.ladder, currentSpot, marketOpen]);

  return (
    <div className="v12-chart-shell" id="desk-chart-section">
      <div className="v12-chart-toolbar">
        <div className="v12-toolbar-left">
          <div className="v12-tf-group" role="tablist" aria-label="กรอบเวลากราฟ">
            {(['5m', '15m', '1h', '4h'] as TfKey[]).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tf === k}
                className={`v12-tf-btn ${tf === k ? 'on' : ''}`}
                onClick={() => setTf(k)}
              >
                {k.toUpperCase()}
              </button>
            ))}
          </div>

          <span className="v12-chip-muted mono">
            {candleSrc === 'live' ? 'แท่งเทียนสด' : 'แท่งราคาล่าสุดจากรอบปิด'}
            {desk?.basis?.basis_usd != null ? ` · Basis ${desk.basis.basis_usd >= 0 ? '+' : ''}${desk.basis.basis_usd}` : ''}
          </span>

          {replayRound && (
            <span className="v12-replay-pill">
              กำลังดูรอบย้อนหลัง: {replayRound.date_ict} {replayRound.round_label_th}
              {onClearReplay && (
                <button type="button" onClick={onClearReplay} aria-label="กลับมารอบปัจจุบัน">
                  <X size={12} />
                </button>
              )}
            </span>
          )}
        </div>

        <div className="v12-toolbar-right">
          <button
            type="button"
            className={`v12-tool-btn ${planOnlyMode ? 'on' : ''}`}
            onClick={() => setPlanOnlyMode((v) => !v)}
            title="ซ่อนเส้นอื่นทั้งหมด เหลือเฉพาะโซนแผนเข้า SL และ TP"
          >
            <Crosshair size={14} />
            <span>แผนเทรดอย่างเดียว</span>
          </button>

          <button
            type="button"
            className={`v12-tool-btn ${showLayerPanel ? 'on' : ''}`}
            onClick={() => setShowLayerPanel((v) => !v)}
          >
            <Layers size={14} />
            <span>ชั้นข้อมูล (7)</span>
          </button>

          <button
            type="button"
            className={`v12-tool-btn ${clickAlertMode ? 'warn' : ''}`}
            onClick={() => {
              setClickAlertMode((v) => !v);
              if (!clickAlertMode) showToast('แตะที่ระดับราคาใดก็ได้บนกราฟเพื่อตั้งแจ้งเตือน');
            }}
          >
            <BellPlus size={14} />
            <span>{clickAlertMode ? 'กำลังเลือกจุด...' : 'ตั้งเตือนบนกราฟ'}</span>
          </button>

          <button
            type="button"
            className={`v12-tool-btn ${showAlertsList ? 'on' : ''}`}
            onClick={() => setShowAlertsList((v) => !v)}
          >
            <Bell size={14} />
            <span>แจ้งเตือน ({activeAlerts.length})</span>
          </button>

          <button type="button" className="v12-tool-btn" onClick={exportChartPng} title="บันทึกภาพกราฟ PNG">
            <Camera size={14} />
          </button>

          <button type="button" className="v12-tool-btn" onClick={loadCandles} disabled={loadingCandles} title="รีเฟรชแท่งเทียน">
            <RefreshCw size={14} className={loadingCandles ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {!marketOpen && (
        <div className="v12-inline-notice">
          <AlertTriangle size={14} />
          <span>
            ตลาดทองโลกพักทำการเสาร์-อาทิตย์ · แสดงราคาปิดและระดับสถาบันล่าสุด ณ <b>{desk?.updated_at_ict || 'รอบล่าสุด'}</b> (เปิดตลาดเช้าวันจันทร์ 05:00 น.)
          </span>
        </div>
      )}

      {showLayerPanel && (
        <div className="v12-layer-drawer">
          <div className="v12-layer-group">
            <div className="v12-layer-title">1. ระดับราคาและแผน</div>
            <label className="v12-layer-item">
              <input type="checkbox" checked={layers.planZones} onChange={() => toggleLayer('planZones')} />
              <span>โซนแผนเข้า + SL + TP</span>
            </label>
            <label className="v12-layer-item">
              <input type="checkbox" checked={layers.instLevels} onChange={() => toggleLayer('instLevels')} />
              <span>โซนต้าน/รับสถาบัน &amp; Pivot</span>
            </label>
            <label className="v12-layer-item">
              <input type="checkbox" checked={layers.sdBands} onChange={() => toggleLayer('sdBands')} />
              <span>กรอบความผันผวน 1SD สัปดาห์</span>
            </label>
          </div>
          <div className="v12-layer-group">
            <div className="v12-layer-title">2. สภาพคล่อง &amp; Order Flow</div>
            <label className="v12-layer-item">
              <input type="checkbox" checked={layers.starDensity} onChange={() => toggleLayer('starDensity')} />
              <span>แสดงดาวความหนาแน่น ★1–5</span>
            </label>
            <label className="v12-layer-item">
              <input type="checkbox" checked={layers.tpoProfile} onChange={() => toggleLayer('tpoProfile')} />
              <span>TPO Value Area (POC / VAH / VAL)</span>
            </label>
            <label className="v12-layer-item">
              <input type="checkbox" checked={layers.orderbookWalls} onChange={() => toggleLayer('orderbookWalls')} />
              <span>กำแพง Bid / Ask Orderbook</span>
            </label>
          </div>
          <div className="v12-layer-group">
            <div className="v12-layer-title">3. ข่าวเศรษฐกิจ</div>
            <label className="v12-layer-item">
              <input type="checkbox" checked={layers.newsBands} onChange={() => toggleLayer('newsBands')} />
              <span>หมุดช่วงข่าวแรง (Blackout)</span>
            </label>
          </div>
        </div>
      )}

      {showAlertsList && (
        <div className="v12-alerts-drawer">
          <div className="v12-alerts-head">
            <b>รายการแจ้งเตือนราคาที่ตั้งไว้ ({alerts.length})</b>
            <button type="button" className="v12-icon-x" onClick={() => setShowAlertsList(false)} aria-label="ปิด">
              <X size={14} />
            </button>
          </div>
          {alerts.length === 0 ? (
            <div className="v12-muted small">ยังไม่มีแจ้งเตือน กดปุ่มกระดิ่งในบันไดราคาด้านขวา หรือกด “ตั้งเตือนบนกราฟ” ได้ทันที</div>
          ) : (
            <div className="v12-alerts-list">
              {alerts.slice(0, 12).map((a) => (
                <div key={a.id} className={`v12-alert-row ${a.is_active ? '' : 'done'}`}>
                  <span className="mono v12-alert-px">
                    {a.direction === 'above' ? '▲' : '▼'} {fmtUsd(a.target_price)}
                  </span>
                  <span className="v12-alert-lbl">{a.label}</span>
                  <span className={`v12-badge ${a.is_active ? 'gold' : 'muted'}`}>
                    {a.is_active ? 'กำลังเฝ้า' : 'แจ้งแล้ว'}
                  </span>
                  <button type="button" className="v12-del-btn" onClick={() => onRemoveAlert(a.id)} title="ลบ">
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {toast && (
        <div className="v12-toast">
          <Check size={14} />
          <span>{toast}</span>
        </div>
      )}

      <div className="v12-chart-grid">
        <div className={`v12-chart-canvas-wrap ${clickAlertMode ? 'picking' : ''}`}>
          {localFocus && (
            <div className="v12-focus-bar">
              <span>
                <Eye size={13} /> กำลังชี้ระดับ: <b className="mono">{fmtUsd(localFocus.price)}</b> ({localFocus.label})
              </span>
              <button type="button" onClick={() => setLocalFocus(null)}>ล้างไฮไลต์</button>
            </div>
          )}
          <div ref={containerRef} className="v12-chart-canvas" />
        </div>

        <aside className="v12-ladder" aria-label="บันไดระดับราคา">
          <div className="v12-ladder-head">
            <div>
              <b>บันไดระดับราคา</b>
              <div className="v12-muted tiny">กดระดับเพื่อชี้บนกราฟ · กดกระดิ่งตั้งแจ้งเตือน</div>
            </div>
          </div>

          <div className="v12-ladder-list">
            {ladderRows.map((row) => {
              const isSpot = row.category === 'spot';
              const isFocused = localFocus && Math.abs(localFocus.price - row.price) < 0.5;
              const hasAlert = activeAlerts.some((a) => Math.abs(a.target_price - row.price) < 1);
              return (
                <div
                  key={row.id}
                  className={`v12-ladder-row cat-${row.category} ${isFocused ? 'focused' : ''}`}
                >
                  <button
                    type="button"
                    className="v12-ladder-main"
                    onClick={() => {
                      if (!isSpot) {
                        setLocalFocus({ price: row.price, label: row.label_th });
                      }
                    }}
                  >
                    <div className="v12-ladder-top">
                      <span className="v12-ladder-px mono">{fmtUsd(row.price)}</span>
                      {!isSpot && row.stars > 0 && (
                        <span className="v12-stars" title={`ความหนาแน่นระดับ ${row.stars}/5`}>
                          {'★'.repeat(row.stars)}
                        </span>
                      )}
                      {isSpot && <span className="v12-spot-tag">NOW</span>}
                    </div>
                    <div className="v12-ladder-sub">
                      <span>{row.label_th}</span>
                      {!isSpot && (
                        <span className="mono">
                          {row.distance_usd >= 0 ? `+${row.distance_usd.toFixed(1)}` : row.distance_usd.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </button>
                  {!isSpot && (
                    <button
                      type="button"
                      className={`v12-bell-btn ${hasAlert ? 'set' : ''}`}
                      title={`ตั้งแจ้งเตือนที่ ${fmtUsd(row.price)}`}
                      onClick={() => {
                        onAddAlert(row.price, currentSpot, row.label_th);
                        showToast(`ตั้งแจ้งเตือนที่ ${fmtUsd(row.price)} (${row.label_th}) แล้ว`);
                      }}
                    >
                      <Bell size={13} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
};
