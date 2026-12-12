import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  ColorType,
  createChart,
  LineSeries,
  type IChartApi,
  type Time,
} from 'lightweight-charts';
import type { EquityPoint } from './portfolioMetrics';

export type ChartMode = 'gain' | 'balance' | 'profit' | 'drawdown' | 'r';
export type RangeKey = '7D' | '30D' | '90D' | 'YTD' | '1Y' | 'ALL';

interface Props {
  series: EquityPoint[];
  currency: string;
  hideMoney: boolean;
}

const MODE_LABELS: { id: ChartMode; label: string; hideInPrivacy?: boolean }[] = [
  { id: 'gain', label: 'Growth (%)' },
  { id: 'balance', label: 'Balance & Equity', hideInPrivacy: true },
  { id: 'profit', label: 'Profit ($)', hideInPrivacy: true },
  { id: 'drawdown', label: 'Drawdown (%)' },
  { id: 'r', label: 'Cumulative R' },
];

const RANGES: RangeKey[] = ['7D', '30D', '90D', 'YTD', '1Y', 'ALL'];

export const PortfolioGrowthChart: React.FC<Props> = ({ series, currency, hideMoney }) => {
  const [mode, setMode] = useState<ChartMode>('gain');
  const [range, setRange] = useState<RangeKey>('ALL');
  const [hoverPoint, setHoverPoint] = useState<EquityPoint | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);

  const effectiveMode: ChartMode = hideMoney && (mode === 'balance' || mode === 'profit') ? 'gain' : mode;

  const filtered = useMemo(() => {
    if (!series.length) return [];
    if (range === 'ALL') return series;
    const lastSec = series[series.length - 1].timeSec;
    const nowYear = new Date(lastSec * 1000).getUTCFullYear();
    const cutoffSec =
      range === '7D'
        ? lastSec - 7 * 86400
        : range === '30D'
          ? lastSec - 30 * 86400
          : range === '90D'
            ? lastSec - 90 * 86400
            : range === '1Y'
              ? lastSec - 365 * 86400
              : Math.floor(Date.UTC(nowYear, 0, 1) / 1000);
    const out = series.filter((p) => p.timeSec >= cutoffSec);
    return out.length >= 2 ? out : series;
  }, [series, range]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || !filtered.length) return;

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const bg = isDark ? '#11161f' : '#ffffff';
    const ink = isDark ? '#c5ccd8' : '#3d4452';
    const grid = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(17,19,24,0.06)';
    const border = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(17,19,24,0.12)';

    const chart: IChartApi = createChart(el, {
      width: el.clientWidth,
      height: 310,
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor: ink,
        fontFamily: "'IBM Plex Mono', 'Kanit', sans-serif",
        fontSize: 11.5,
      },
      grid: {
        vertLines: { color: grid },
        horzLines: { color: grid },
      },
      rightPriceScale: {
        borderColor: border,
        scaleMargins: { top: 0.12, bottom: 0.1 },
      },
      timeScale: {
        borderColor: border,
        timeVisible: false,
      },
      crosshair: {
        horzLine: { color: isDark ? 'rgba(212,168,67,0.45)' : 'rgba(154,111,16,0.45)' },
        vertLine: { color: isDark ? 'rgba(212,168,67,0.45)' : 'rgba(154,111,16,0.45)' },
      },
    });

    const isNeg =
      effectiveMode === 'drawdown' ||
      (effectiveMode === 'gain' && (filtered[filtered.length - 1]?.gainPct ?? 0) < 0) ||
      (effectiveMode === 'profit' && (filtered[filtered.length - 1]?.profit ?? 0) < 0);

    const lineColor =
      effectiveMode === 'drawdown'
        ? '#d13c3c'
        : isNeg
          ? '#d13c3c'
          : isDark
            ? '#d4a843'
            : '#9a6f10';

    const mainSeries = chart.addSeries(AreaSeries, {
      lineColor,
      topColor: effectiveMode === 'drawdown' ? 'rgba(209, 60, 60, 0.04)' : isNeg ? 'rgba(209, 60, 60, 0.24)' : isDark ? 'rgba(212, 168, 67, 0.26)' : 'rgba(154, 111, 16, 0.20)',
      bottomColor: effectiveMode === 'drawdown' ? 'rgba(209, 60, 60, 0.28)' : 'rgba(154, 111, 16, 0.01)',
      lineWidth: 2,
      priceFormat:
        effectiveMode === 'gain' || effectiveMode === 'drawdown'
          ? { type: 'custom', formatter: (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` }
          : effectiveMode === 'r'
            ? { type: 'custom', formatter: (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}R` }
            : { type: 'custom', formatter: (v: number) => `${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}` },
    });

    const byTime = new Map<string, EquityPoint>();
    const mainData = filtered.map((p) => {
      byTime.set(p.date, p);
      const val =
        effectiveMode === 'gain'
          ? p.gainPct
          : effectiveMode === 'balance'
            ? p.balance
            : effectiveMode === 'profit'
              ? p.profit
              : effectiveMode === 'drawdown'
                ? p.drawdownPct
                : p.cumR;
      return { time: p.date as Time, value: val };
    });
    mainSeries.setData(mainData);

    if (effectiveMode === 'balance') {
      const eqSeries = chart.addSeries(LineSeries, {
        color: '#16a374',
        lineWidth: 2,
        lineStyle: 2,
      });
      eqSeries.setData(filtered.map((p) => ({ time: p.date as Time, value: p.equity })));
    }

    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoverPoint(null);
        return;
      }
      const key = typeof param.time === 'string' ? param.time : '';
      setHoverPoint(byTime.get(key) || null);
    });

    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0) chart.applyOptions({ width: el.clientWidth });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [filtered, effectiveMode]);

  const activePoint = hoverPoint || filtered[filtered.length - 1] || null;

  return (
    <div className="mfb-card">
      <div className="mfb-chart-head">
        <div className="mfb-chart-modes" role="tablist" aria-label="ประเภทกราฟพอร์ต">
          {MODE_LABELS.filter((m) => !(hideMoney && m.hideInPrivacy)).map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={effectiveMode === m.id}
              className={`mfb-chip ${effectiveMode === m.id ? 'on' : ''}`}
              onClick={() => setMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="mfb-chart-ranges">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              className={`mfb-range-btn ${range === r ? 'on' : ''}`}
              onClick={() => setRange(r)}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {activePoint && (
        <div className="mfb-chart-legend">
          <span>วันที่ <strong>{activePoint.date}</strong></span>
          <span>
            Growth{' '}
            <strong className={activePoint.gainPct >= 0 ? 'pos' : 'neg'}>
              {activePoint.gainPct >= 0 ? '+' : ''}
              {activePoint.gainPct.toFixed(2)}%
            </strong>
          </span>
          {!hideMoney && (
            <>
              <span>
                Balance <strong>{currency} {activePoint.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              </span>
              <span>
                Equity <strong style={{ color: 'var(--v12-bull)' }}>{currency} {activePoint.equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              </span>
              <span>
                รายวัน{' '}
                <strong className={activePoint.dailyPnl >= 0 ? 'pos' : 'neg'}>
                  {activePoint.dailyPnl >= 0 ? '+' : ''}
                  {activePoint.dailyPnl.toFixed(2)}
                </strong>
              </span>
            </>
          )}
          <span>
            Drawdown <strong className="neg">{activePoint.drawdownPct.toFixed(2)}%</strong>
          </span>
          <span>
            จำนวนไม้ <strong>{activePoint.trades}</strong>
          </span>
        </div>
      )}

      {filtered.length > 0 ? (
        <div ref={hostRef} className="mfb-chart-canvas" />
      ) : (
        <div className="mfb-empty-chart">
          ยังไม่มีข้อมูลกราฟเติบโต — เชื่อมต่อ MT5 ด้วย Investor Password หรือนำเข้าไฟล์รายงาน MT5 เพื่อสร้างกราฟพอร์ตจริง
        </div>
      )}
    </div>
  );
};
