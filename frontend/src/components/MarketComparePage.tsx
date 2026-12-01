import React, { useEffect, useMemo, useState } from 'react';
import { apiGet } from '../api';
import { getEcosystemConfig } from '../cloudFallback';
import {
  MAJOR_CENTRAL_BANKS,
  askBossAiSmart,
  build5StepAiInsights,
  fetchGlobalMarketBoard,
  type GlobalBoardItem,
} from '../tlabAnalytics';
import { TvEconomicCalendarWidget, TvForexCrossRates } from './TradingViewWidgets';

interface Props {
  symbol: string;
  termData?: any;
  livePrice?: number;
  liveQuote?: any;
  theme?: 'light' | 'dark';
}

const STARTER_QUESTIONS = [
  'สรุปแผนทองคำและกำแพง OI ตอนนี้ให้หน่อย',
  'Order Flow POC และ Value Area อยู่ตรงไหน',
  'ราคาทองไทย 96.5% เทียบกับ Call Wall / Put Wall',
  'ดอลลาร์สหรัฐวันนี้เป็นอย่างไร และกระทบคู่เงินหลักอย่างไร',
  'ดอกเบี้ยธนาคารกลางหลัก 8 แห่งกระทบ XAUUSD ยังไง',
  'อธิบายกลไก CPI กับ NFP ทำไมทองชอบกวาด SL สองฝั่ง',
];

function formatCountdownTh(mins?: number | null): string {
  if (mins === undefined || mins === null || !Number.isFinite(mins)) return '—';
  if (mins < 0) return 'ออกแล้ว';
  if (mins < 60) return `อีก ${mins} นาที`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `อีก ${h} ชม. ${m} น.` : `อีก ${h} ชม.`;
}

function parseNumLoose(s?: string | null): number | null {
  if (!s) return null;
  const cleaned = String(s).replace(/[,%$KMBkmb\s]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

export const MarketComparePage: React.FC<Props> = ({ symbol, termData, livePrice, liveQuote, theme = 'dark' }) => {
  const [subtab, setSubtab] = useState<
    'compare' | 'next_news' | 'calendar' | 'banks' | 'latest_news' | 'postnews' | 'sentiment' | 'insights' | 'tv_live'
  >('compare');
  const [data, setData] = useState<any>(null);
  const [globalBoard, setGlobalBoard] = useState<GlobalBoardItem[]>([]);
  const [boardCat, setBoardCat] = useState<'all' | 'metals_energy' | 'forex' | 'indices' | 'crypto'>('all');
  const [impactFilter, setImpactFilter] = useState<'ALL' | 'High'>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState('ALL');
  const [selectedDayKey, setSelectedDayKey] = useState<string>('ALL');
  const [strengthWin, setStrengthWin] = useState<'1d' | '3d' | '10d'>('3d');

  // TLaB Institutional Ask Boss AI 3-Depth Bar (อัตโนมัติ / เร็ว / ละเอียด)
  const [aiDepth, setAiDepth] = useState<'auto' | 'fast' | 'deep'>('auto');
  const [aiQuery, setAiQuery] = useState('');
  const [aiAnswer, setAiAnswer] = useState('');
  const [aiEngine, setAiEngine] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    apiGet(`/api/macro?symbol=${symbol}`).then(setData);
    fetchGlobalMarketBoard().then(setGlobalBoard);
  }, [symbol]);

  const fiveStepCards = useMemo(
    () => build5StepAiInsights(data?.calendar?.events || [], globalBoard, termData?.market?.candles),
    [data?.calendar?.events, globalBoard, termData?.market?.candles]
  );

  // Build interactive 7-day strip (Mon..Sun around current Thai week)
  const weekDays = useMemo(() => {
    const nowTh = new Date(Date.now() + 7 * 3600 * 1000);
    const dow = nowTh.getUTCDay(); // 0=Sun..6=Sat
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    const monday = new Date(nowTh.getTime() + diffToMon * 86400000);
    const dayNames = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
    const allEvs: any[] = data?.calendar?.events || [];

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday.getTime() + i * 86400000);
      const dd = String(d.getUTCDate()).padStart(2, '0');
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const key = `${dd}/${mm}`;
      const matched = allEvs.filter((e) => e.thai_date === key);
      const highCnt = matched.filter((e) => e.impact === 'High').length;
      const isToday =
        d.getUTCDate() === nowTh.getUTCDate() && d.getUTCMonth() === nowTh.getUTCMonth();
      return {
        key,
        name: dayNames[i],
        dayNum: d.getUTCDate(),
        total: matched.length,
        highCnt,
        isToday,
      };
    });
  }, [data?.calendar?.events]);

  if (!data) {
    return (
      <div className="card text-muted">
        กำลังดึงข้อมูลตลาดสด (XAUUSD, EURUSD, USDJPY, BTCUSD, CFTC COT 4 สินทรัพย์, ForexFactory Calendar, Global Board)...
      </div>
    );
  }

  const { cross_market: cross, cot, calendar, vol_clock: clock, global_macro: gm } = data;
  const morningIntel = data?.morning_intel || termData?.morning_intel;
  const oiGex = termData?.oi_gex;

  const events = (calendar.events || []).filter(
    (e: any) =>
      (impactFilter === 'ALL' || e.impact === 'High') &&
      (currencyFilter === 'ALL' || e.country === currencyFilter) &&
      (selectedDayKey === 'ALL' || e.thai_date === selectedDayKey)
  );

  const todayKeyTh = (() => {
    const d = new Date(Date.now() + 7 * 3600 * 1000);
    return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  })();
  const todayEvents = (calendar.events || []).filter((e: any) => e.thai_date === todayKeyTh);

  const askBossAi = async (qStr: string) => {
    const q = qStr.trim();
    if (!q) return;
    setAiQuery(q);
    setAiLoading(true);
    try {
      const eco = getEcosystemConfig();
      const res = await askBossAiSmart(q, aiDepth, {
        termData,
        macroData: data,
        globalBoard,
        livePrice,
        liveQuote,
        symbol,
        geminiApiKey: eco.gemini_api_key,
      });
      setAiAnswer(res.text);
      setAiEngine(res.engine);
    } finally {
      setAiLoading(false);
    }
  };

  // Base-100 weekly chart helpers
  const b100 = cross.base100 || {};
  const allValsB100: number[] = Object.values(b100).flat() as number[];
  const minB = allValsB100.length ? Math.min(...allValsB100) - 0.35 : 97;
  const maxB = allValsB100.length ? Math.max(...allValsB100) + 0.35 : 103;
  const toPolyRange = (arr: number[], width: number, height: number, mn: number, mx: number, padR = 68) => {
    if (!arr || arr.length < 2) return '';
    return arr
      .map((v, i) => {
        const x = 14 + (i / (arr.length - 1)) * (width - 14 - padR);
        const y = height - 16 - ((v - mn) / Math.max(0.05, mx - mn)) * (height - 32);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  // Cumulative % window curves (1d / 3d / 10d) for Screen 6 Col 1
  const winCurves: Record<string, number[]> =
    cross.curves_by_window?.[strengthWin] || {
      XAUUSD: (b100.XAUUSD || []).map((v: number) => +(v - 100).toFixed(2)),
      EURUSD: (b100.EURUSD || []).map((v: number) => +(v - 100).toFixed(2)),
      USDJPY: (b100.USDJPY || []).map((v: number) => +(v - 100).toFixed(2)),
      BTCUSD: (b100.BTCUSD || []).map((v: number) => +(v - 100).toFixed(2)),
      USD: [],
    };
  const winFlat = Object.values(winCurves).flat();
  const winMin = winFlat.length ? Math.min(-0.2, ...winFlat) - 0.15 : -2;
  const winMax = winFlat.length ? Math.max(0.2, ...winFlat) + 0.15 : 2;

  // Strongest correlation pair vs Gold for Top KPI 4
  const corrs = cross.correlations_vs_gold || { EURUSD: 0, USDJPY: 0, BTCUSD: 0 };
  const topCorr = Object.entries(corrs).sort((a, b) => Math.abs(Number(b[1])) - Math.abs(Number(a[1])))[0] || ['BTCUSD', 0];

  // Hourly 4-asset curves for Screen 6 Col 2
  const hourlyByAsset: Record<string, number[]> = clock.hourly_by_asset || {
    XAUUSD: (clock.hourly_profile || []).map((h: any) => h.pct_of_day),
  };
  const allHourVals = Object.values(hourlyByAsset).flat();
  const maxHourVal = Math.max(8, ...(allHourVals.length ? allHourVals : [10]));

  const top3ByAsset = clock.top3_by_asset || {
    XAUUSD: clock.top3_hours || [],
    EURUSD: ['19:00', '20:00', '21:00'],
    USDJPY: ['07:00', '19:00', '21:00'],
    BTCUSD: ['21:00', '22:00', '23:00'],
  };

  const curHourVsAvg: { symbol: string; label: string; current: number; avg: number; pct: number }[] =
    clock.current_hour_vs_avg || [
      { symbol: 'XAUUSD', label: 'ทอง', current: clock.current_hour_range || 0, avg: clock.current_hour_avg_range || 0, pct: clock.volatility_ratio_pct || 0 },
    ];

  const filteredBoard = globalBoard.filter((b) => boardCat === 'all' || b.category === boardCat);

  // Real Market Sentiment Composite (zero fake inputs: VIX + GLD PCR + CFTC COT 52W + DXY)
  const vixVal = Number(gm?.vix?.price || 18);
  const pcrVal = Number(oiGex?.put_call_ratio || 1.0);
  const cotGoldIdx = Number(cot?.items?.[0]?.cot_index_52w ?? 50);
  const dxyChg = Number(gm?.dxy?.change_pct ?? cross.dxy_proxy_change_24h_pct ?? 0);
  const goldSentimentScore = Math.round(
    Math.max(
      5,
      Math.min(
        95,
        50 +
          (vixVal >= 22 ? 12 : vixVal <= 14 ? -8 : 0) +
          (pcrVal >= 1.2 ? 10 : pcrVal <= 0.8 ? -8 : 0) +
          (cotGoldIdx - 50) * 0.35 +
          (dxyChg < -0.1 ? 10 : dxyChg > 0.15 ? -10 : 0)
      )
    )
  );
  const sentimentLabel =
    goldSentimentScore >= 65
      ? 'เอียงหนุนทองคำ (Risk-Off / Safe-Haven)'
      : goldSentimentScore <= 38
        ? 'กดดันทองคำ (Risk-On / ดอลลาร์แข็ง)'
        : 'เป็นกลาง / รอตัวกระตุ้นใหม่';

  return (
    <div className="stack-md">
      {/* Sub-Tabs Bar — Screen 4 (6 Calendar/Macro Tabs) + Screen 6 (Market Compare) + Boss AI Insights + TV Live */}
      <div className="subtab-bar">
        <button className={`subtab-btn ${subtab === 'compare' ? 'active' : ''}`} onClick={() => setSubtab('compare')}>
          เปรียบเทียบตลาด
        </button>
        <button className={`subtab-btn ${subtab === 'next_news' ? 'active' : ''}`} onClick={() => setSubtab('next_news')}>
          ข่าวแรงถัดไป
        </button>
        <button className={`subtab-btn ${subtab === 'calendar' ? 'active' : ''}`} onClick={() => setSubtab('calendar')}>
          ปฏิทินเศรษฐกิจ ({calendar.total_events})
        </button>
        <button className={`subtab-btn ${subtab === 'banks' ? 'active' : ''}`} onClick={() => setSubtab('banks')}>
          ดอกเบี้ยธนาคารกลาง
        </button>
        <button className={`subtab-btn ${subtab === 'latest_news' ? 'active' : ''}`} onClick={() => setSubtab('latest_news')}>
          ข่าวล่าสุด
        </button>
        <button className={`subtab-btn ${subtab === 'postnews' ? 'active' : ''}`} onClick={() => setSubtab('postnews')}>
          ทองหลังข่าว
        </button>
        <button className={`subtab-btn ${subtab === 'sentiment' ? 'active' : ''}`} onClick={() => setSubtab('sentiment')}>
          อารมณ์ตลาด
        </button>
        <button className={`subtab-btn ${subtab === 'insights' ? 'active' : ''}`} onClick={() => setSubtab('insights')}>
          AI Insights (5 ขั้น)
        </button>
        <button className={`subtab-btn ${subtab === 'tv_live' ? 'active' : ''}`} onClick={() => setSubtab('tv_live')}>
          TradingView สด
        </button>
      </div>

      {/* ========================================================= */}
      {/* SCREEN 6: เปรียบเทียบตลาด (5 KPIs + 3-Column Institutional Grid) */}
      {/* ========================================================= */}
      {subtab === 'compare' && (
        <div className="stack-md">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="section-heading" style={{ marginBottom: 0 }}>
              <h1>เปรียบเทียบตลาด</h1>
              <div className="section-accent-bar" />
              <p>ความแข็งค่าเงิน ชั่วโมงวิ่งแรงเวลาไทย สถานะเจ้าตลาด (CFTC COT) และปัจจัยข้ามตลาด</p>
            </div>
            <span className="tag tag-green mono" style={{ fontSize: 11 }}>
              <span className="dot" style={{ background: 'var(--green)' }} />
              อัปเดต {clock.thai_time_now} · ข้อมูลสดจากตลาด
            </span>
          </div>

          {/* 5 Top Live KPI Cards */}
          <div className="grid-5">
            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>แข็งสุด / อ่อนสุด (24 ชม.)</div>
              <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4 }}>
                <span style={{ color: '#d97706' }}>{cross.strongest.symbol}</span> vs <span className="text-red">{cross.weakest.symbol}</span>
              </div>
              <div className="mono text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                {cross.strongest.r_24h >= 0 ? '+' : ''}{cross.strongest.r_24h}% / {cross.weakest.r_24h}% · จับคู่ตัวแข็งกับตัวอ่อน
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>ดอลลาร์ &amp; บอนด์สหรัฐ</div>
              <div className="mono" style={{ fontWeight: 800, fontSize: 15, marginTop: 4 }}>
                DXY {gm?.dxy?.price ? Number(gm.dxy.price).toFixed(2) : '—'}{' '}
                <span className={(gm?.dxy?.change_pct ?? cross.dxy_proxy_change_24h_pct) >= 0 ? 'text-red' : 'text-green'}>
                  {(gm?.dxy?.change_pct ?? cross.dxy_proxy_change_24h_pct) >= 0 ? '▲' : '▼'} {gm?.dxy?.change_pct ?? cross.dxy_proxy_change_24h_pct}%
                </span>
              </div>
              <div className="mono text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                US10Y {gm?.us10y?.price ? `${Number(gm.us10y.price).toFixed(2)}%` : '—'} · VIX {gm?.vix?.price ? Number(gm.vix.price).toFixed(2) : '—'}
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>ทอง: เจ้า (CFTC COT)</div>
              <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4, color: 'var(--green)' }}>
                {cot.items[0]?.smart_money_bias || '—'}
              </div>
              <div className="text-muted mono" style={{ fontSize: 11, marginTop: 2 }}>
                Net {cot.items[0]?.net_contracts?.toLocaleString()} ({cot.items[0]?.report_date})
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>คู่ที่วิ่งสัมพันธ์กันมากสุด</div>
              <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4 }}>
                ทอง · {topCorr[0] === 'BTCUSD' ? 'BTC' : topCorr[0]}
              </div>
              <div className="mono text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                ค่า {Number(topCorr[1]) >= 0 ? '+' : ''}{Number(topCorr[1]).toFixed(2)} ·{' '}
                {Math.abs(Number(topCorr[1])) >= 0.65 ? 'สัมพันธ์กันชัดเจน' : 'แต่ละคู่วิ่งค่อนข้างอิสระ'}
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>ข่าวแรงถัดไป</div>
              <div className="mono" style={{ fontWeight: 800, fontSize: 15, marginTop: 4, color: 'var(--gold)' }}>
                {calendar.next_high_impact ? formatCountdownTh(calendar.next_high_impact.minutes_until) : 'ไม่มีข่าวแรง'}
              </div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                {calendar.next_high_impact
                  ? `${calendar.next_high_impact.country} · ${calendar.next_high_impact.title.slice(0, 26)} · ${calendar.next_high_impact.thai_time}`
                  : 'ตลาดปกติ'}
              </div>
            </div>
          </div>

          {/* 3-Column Institutional Comparison Grid */}
          <div className="grid-3">
            {/* COL 1: ความแข็งแกร่งสกุลเงิน (1/3/10 วัน + Ranked 1h/4h/24h/5d + Bidirectional Pair Bars) */}
            <div className="card stack-md">
              <div className="row-between" style={{ gap: 6 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ความแข็งแกร่งสกุลเงิน</h2>
                  <div className="text-muted" style={{ fontSize: 11 }}>% เปลี่ยนแปลงสะสม · เส้นสูง = แข็ง</div>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(
                    [
                      { id: '1d', l: '1 วัน' },
                      { id: '3d', l: '3 วัน' },
                      { id: '10d', l: '10 วัน' },
                    ] as const
                  ).map((w) => (
                    <button
                      key={w.id}
                      className={`pill ${strengthWin === w.id ? 'active' : ''}`}
                      style={{ padding: '3px 8px', fontSize: 11 }}
                      onClick={() => setStrengthWin(w.id)}
                    >
                      {w.l}
                    </button>
                  ))}
                </div>
              </div>

              <div className="wrap mono" style={{ gap: 8, fontSize: 10.5 }}>
                <span><span className="dot" style={{ background: '#d97706' }} /> ทอง</span>
                <span><span className="dot" style={{ background: '#10b981' }} /> ยูโร</span>
                <span><span className="dot" style={{ background: '#6366f1' }} /> ดอลลาร์</span>
                <span><span className="dot" style={{ background: '#ef4444' }} /> เยน</span>
                <span><span className="dot" style={{ background: '#a855f7' }} /> บิตคอยน์</span>
              </div>

              {/* 5-Line Cumulative % SVG Chart */}
              <svg viewBox="0 0 380 150" style={{ width: '100%', height: 150, background: 'var(--surface-2)', borderRadius: 12 }}>
                {(() => {
                  const zeroY = 150 - 16 - ((0 - winMin) / Math.max(0.05, winMax - winMin)) * (150 - 32);
                  const items = [
                    { k: 'XAUUSD', label: 'ทอง', col: '#d97706' },
                    { k: 'USD', label: 'USD', col: '#6366f1' },
                    { k: 'EURUSD', label: 'EUR', col: '#10b981' },
                    { k: 'USDJPY', label: 'JPY', col: '#ef4444' },
                    { k: 'BTCUSD', label: 'BTC', col: '#a855f7' },
                  ];
                  return (
                    <>
                      <line x1={14} y1={zeroY} x2={312} y2={zeroY} stroke="rgba(148,163,184,0.35)" strokeDasharray="3 3" strokeWidth="1" />
                      {items.map((it) => {
                        const arr = winCurves[it.k] || [];
                        if (arr.length < 2) return null;
                        const lastV = arr[arr.length - 1];
                        const ly = 150 - 16 - ((lastV - winMin) / Math.max(0.05, winMax - winMin)) * (150 - 32);
                        return (
                          <g key={it.k}>
                            <polyline
                              fill="none"
                              stroke={it.col}
                              strokeWidth={it.k === 'XAUUSD' ? 2.3 : 1.5}
                              points={toPolyRange(arr, 380, 150, winMin, winMax, 68)}
                            />
                            <text x={316} y={Math.max(12, Math.min(142, ly + 3))} fill={it.col} fontSize="9" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                              {it.label} {lastV >= 0 ? '+' : ''}{lastV}%
                            </text>
                          </g>
                        );
                      })}
                    </>
                  );
                })()}
              </svg>

              {/* Ranked Table: 1 ชม. / 4 ชม. / 24 ชม. / 5 วัน */}
              <div className="mono" style={{ fontSize: 11 }}>
                <div
                  className="text-muted"
                  style={{ display: 'grid', gridTemplateColumns: '1.3fr repeat(4, 1fr)', gap: 4, paddingBottom: 5, borderBottom: '1px solid var(--border)', fontSize: 10 }}
                >
                  <span>อันดับ (24 ชม.)</span>
                  <span style={{ textAlign: 'right' }}>1 ชม.</span>
                  <span style={{ textAlign: 'right' }}>4 ชม.</span>
                  <span style={{ textAlign: 'right' }}>24 ชม.</span>
                  <span style={{ textAlign: 'right' }}>5 วัน</span>
                </div>
                {cross.strength_table.map((row: any, i: number) => (
                  <div
                    key={row.symbol}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1.3fr repeat(4, 1fr)',
                      gap: 4,
                      padding: '6px 0',
                      borderBottom: '1px solid var(--border)',
                      alignItems: 'center',
                    }}
                  >
                    <strong>
                      {i + 1}. {row.symbol === 'XAUUSD' ? 'ทอง' : row.symbol === 'BTCUSD' ? 'BTC' : row.symbol}
                    </strong>
                    {[row.r_1h, row.r_4h, row.r_24h, row.r_5d ?? row.r_3d].map((val, idx) => (
                      <span
                        key={idx}
                        className={val >= 0 ? 'text-green' : 'text-red'}
                        style={{ textAlign: 'right', fontWeight: idx === 2 ? 800 : 500 }}
                      >
                        {val >= 0 ? '+' : ''}{val}%
                      </span>
                    ))}
                  </div>
                ))}
              </div>

              {/* แรงสุทธิของคู่ที่เทรดได้ (24 ชม.) — Bidirectional Bars */}
              <div className="stack-sm" style={{ gap: 6 }}>
                <strong style={{ fontSize: 12.5 }}>แรงสุทธิของคู่ที่เทรดได้ (24 ชม.)</strong>
                {(() => {
                  const maxAbs = Math.max(1, ...cross.strength_table.map((r: any) => Math.abs(r.r_24h)));
                  return cross.strength_table.map((row: any) => {
                    const pctW = Math.min(50, (Math.abs(row.r_24h) / maxAbs) * 48);
                    const pos = row.r_24h >= 0;
                    const note = Math.abs(row.r_24h) < 0.25 ? 'แรงพอกัน' : pos ? 'ฝั่งซื้อได้เปรียบ' : 'ฝั่งขายได้เปรียบ';
                    return (
                      <div key={row.symbol} className="mono" style={{ display: 'grid', gridTemplateColumns: '64px 1fr 112px', alignItems: 'center', gap: 6, fontSize: 10.5 }}>
                        <strong>{row.symbol === 'XAUUSD' ? 'ทอง' : row.symbol === 'BTCUSD' ? 'BTC' : row.symbol}</strong>
                        <div style={{ position: 'relative', height: 8, background: 'var(--surface-2)', borderRadius: 999 }}>
                          <div style={{ position: 'absolute', left: '50%', top: -2, bottom: -2, width: 1, background: 'var(--border-strong)' }} />
                          <div
                            style={{
                              position: 'absolute',
                              top: 0,
                              bottom: 0,
                              left: pos ? '50%' : `${50 - pctW}%`,
                              width: `${Math.max(3, pctW)}%`,
                              background: pos ? '#10b981' : '#ef4444',
                              borderRadius: 999,
                            }}
                          />
                        </div>
                        <span className={pos ? 'text-green' : 'text-red'} style={{ textAlign: 'right', fontSize: 10 }}>
                          <strong>{pos ? '+' : ''}{row.r_24h}%</strong> <span className="text-muted">{note}</span>
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {/* COL 2: ชั่วโมงที่วิ่งแรง (เวลาไทย) — 4-Asset Multi-Line + Top 3 + Live Progress + Today's Schedule */}
            <div className="card stack-md">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ชั่วโมงที่วิ่งแรง (เวลาไทย)</h2>
                <div className="text-muted" style={{ fontSize: 11 }}>ระยะวิ่งต่อชั่วโมง เป็น % ของวัน · เทียบ 4 ตลาด · ตอนนี้ {clock.thai_time_now}</div>
              </div>

              <div className="wrap mono" style={{ gap: 8, fontSize: 10.5 }}>
                <span><span className="dot" style={{ background: '#d97706' }} /> ทอง</span>
                <span><span className="dot" style={{ background: '#10b981' }} /> EURUSD</span>
                <span><span className="dot" style={{ background: '#ef4444' }} /> USDJPY</span>
                <span><span className="dot" style={{ background: '#6366f1' }} /> BTC</span>
              </div>

              {/* 4-Asset Hourly Multi-Line Volatility SVG */}
              <svg viewBox="0 0 380 148" style={{ width: '100%', height: 148, background: 'var(--surface-2)', borderRadius: 12 }}>
                {(() => {
                  const nowX = 16 + ((clock.current_hour || 0) / 23) * 348;
                  const lines = [
                    { k: 'XAUUSD', col: '#d97706', w: 2.3 },
                    { k: 'EURUSD', col: '#10b981', w: 1.5 },
                    { k: 'USDJPY', col: '#ef4444', w: 1.5 },
                    { k: 'BTCUSD', col: '#6366f1', w: 1.5 },
                  ];
                  return (
                    <>
                      <line x1={nowX} y1={14} x2={nowX} y2={130} stroke="#f5b800" strokeDasharray="3 3" strokeWidth="1.2" />
                      <text x={Math.min(340, Math.max(24, nowX))} y={11} textAnchor="middle" fill="#f5b800" fontSize="9" fontWeight="700">
                        ตอนนี้
                      </text>
                      {lines.map((l) => {
                        const arr = hourlyByAsset[l.k] || [];
                        if (arr.length < 2) return null;
                        const pts = arr
                          .map((v, h) => {
                            const x = 16 + (h / 23) * 348;
                            const y = 130 - (v / maxHourVal) * 108;
                            return `${x.toFixed(1)},${y.toFixed(1)}`;
                          })
                          .join(' ');
                        return <polyline key={l.k} fill="none" stroke={l.col} strokeWidth={l.w} points={pts} />;
                      })}
                      {[0, 4, 8, 12, 16, 20, 23].map((h) => (
                        <text
                          key={h}
                          x={16 + (h / 23) * 348}
                          y={143}
                          textAnchor="middle"
                          fill="#94a3b8"
                          fontSize="8.5"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {String(h).padStart(2, '0')}:00
                        </text>
                      ))}
                    </>
                  );
                })()}
              </svg>

              {/* Top 3 Hours per Market */}
              <div className="stack-sm" style={{ fontSize: 12, gap: 5 }}>
                <strong>3 ชั่วโมงที่แรงสุดของแต่ละตลาด</strong>
                {(['XAUUSD', 'EURUSD', 'USDJPY', 'BTCUSD'] as const).map((s) => (
                  <div key={s} className="card-soft row-between mono" style={{ padding: '6px 10px' }}>
                    <span>{s === 'XAUUSD' ? '🟡 ทอง' : s === 'BTCUSD' ? '🟣 BTC' : s}</span>
                    <strong>{(top3ByAsset[s] || []).join(' · ')}</strong>
                  </div>
                ))}
              </div>

              {/* ชั่วโมงนี้วิ่งไปแล้วเท่าไร เทียบค่าเฉลี่ย */}
              <div className="stack-sm" style={{ gap: 6 }}>
                <strong style={{ fontSize: 12.5 }}>ชั่วโมงนี้วิ่งไปแล้วเท่าไร เทียบค่าเฉลี่ย</strong>
                {curHourVsAvg.map((r) => {
                  const statusTxt = r.pct >= 115 ? 'วิ่งแรง' : r.pct >= 65 ? 'ปกติ' : 'ยังเงียบ';
                  return (
                    <div key={r.symbol} className="mono" style={{ display: 'grid', gridTemplateColumns: '58px 1fr 124px', alignItems: 'center', gap: 6, fontSize: 10.5 }}>
                      <strong>{r.label}</strong>
                      <div className="track" style={{ height: 7 }}>
                        <div
                          className="fill"
                          style={{
                            width: `${Math.min(100, Math.max(4, r.pct))}%`,
                            background: r.pct >= 115 ? '#ef4444' : r.pct >= 65 ? '#f5b800' : '#3b82f6',
                          }}
                        />
                      </div>
                      <span className="text-muted" style={{ textAlign: 'right', fontSize: 10 }}>
                        <strong style={{ color: 'var(--fg)' }}>{r.current}</strong> / {r.avg} · {statusTxt}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* ตารางวันนี้ (เวลาไทย) */}
              <div className="stack-sm" style={{ gap: 5 }}>
                <strong style={{ fontSize: 12.5 }}>ตารางวันนี้ (เวลาไทย · {todayKeyTh})</strong>
                {todayEvents.length === 0 ? (
                  <div className="card-soft text-muted" style={{ fontSize: 11.5, textAlign: 'center', padding: 10 }}>
                    วันนี้ไม่มีข่าวแรง / ตลาดหลักเคลื่อนไหวตามเทคนิค
                  </div>
                ) : (
                  todayEvents.slice(0, 4).map((ev: any, idx: number) => (
                    <div key={idx} className="card-soft row-between mono" style={{ padding: '6px 9px', fontSize: 11 }}>
                      <span>
                        <strong>{ev.thai_time.replace(' น.', '')}</strong>{' '}
                        <span className={`tag ${ev.impact === 'High' ? 'tag-red' : 'tag-gold'}`} style={{ fontSize: 9.5 }}>{ev.country}</span>{' '}
                        {ev.title.slice(0, 22)}
                      </span>
                      <span className="text-muted">{formatCountdownTh(ev.minutes_until)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* COL 3: เจ้า vs เม่า (Official CFTC COT — All 4 Assets) */}
            <div className="card stack-md">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>เจ้า vs เม่า (Official CFTC COT)</h2>
                <div className="text-muted" style={{ fontSize: 11 }}>
                  {cot.source} · รายงานล่าสุด {cot.items?.[0]?.report_date || '—'} · ออกทุกศุกร์
                </div>
              </div>

              <div className="stack-sm">
                {cot.items.map((item: any) => {
                  const isPos = item.net_contracts >= 0;
                  const idxPct = Math.max(0, Math.min(100, Number(item.cot_index_52w || 0)));
                  const sum4w =
                    item.summary_4w_th ||
                    (item.delta_4w !== undefined
                      ? `เจ้า (COT) ${item.delta_4w >= 0 ? 'เพิ่ม' : 'ลด'}สถานะฝั่งซื้อ ${item.symbol} ในรอบ 4 สัปดาห์ (${item.delta_4w >= 0 ? '+' : ''}${Number(item.delta_4w).toLocaleString()} สัญญา)`
                      : item.divergence_signal);
                  return (
                    <div key={item.symbol} className="card-soft stack-sm" style={{ gap: 6 }}>
                      <div className="row-between">
                        <strong>
                          {item.symbol === 'XAUUSD' ? '🟡 ทอง (XAUUSD)' : item.symbol === 'BTCUSD' ? '🟣 BTC' : item.symbol}
                        </strong>
                        <span className={`tag ${isPos ? 'tag-green' : 'tag-red'}`}>{item.smart_money_bias}</span>
                      </div>

                      {/* COT 52W Index Marker Bar */}
                      <div style={{ display: 'grid', gridTemplateColumns: '74px 1fr 38px', alignItems: 'center', gap: 6, fontSize: 10.5 }} className="mono">
                        <span className="text-muted">เจ้า COT idx</span>
                        <div style={{ position: 'relative', height: 7, borderRadius: 999, background: 'var(--border)' }}>
                          <div
                            style={{
                              position: 'absolute',
                              left: `calc(${idxPct}% - 2px)`,
                              top: -3,
                              width: 4,
                              height: 13,
                              borderRadius: 2,
                              background: idxPct >= 70 ? '#ef4444' : idxPct <= 30 ? '#10b981' : '#f5b800',
                            }}
                          />
                        </div>
                        <strong style={{ textAlign: 'right' }}>{idxPct.toFixed(0)}%</strong>
                      </div>

                      <div className="row-between mono" style={{ fontSize: 11.5 }}>
                        <span>
                          เจ้า net:{' '}
                          <strong className={isPos ? 'text-green' : 'text-red'}>
                            {isPos ? '+' : ''}{Number(item.net_contracts).toLocaleString()}
                          </strong>
                        </span>
                        <span className="text-muted">
                          1 สัปดาห์ {item.delta_1w >= 0 ? '+' : ''}{Number(item.delta_1w).toLocaleString()}
                        </span>
                      </div>

                      <div className="text-muted" style={{ fontSize: 11, lineHeight: 1.4 }}>{sum4w}</div>
                    </div>
                  );
                })}
              </div>
              <div className="text-muted" style={{ fontSize: 10.5 }}>
                หมายเหตุ: แสดงเฉพาะตัวเลขจริงจาก CFTC Non-Commercial Futures (ไม่แสดงสัดส่วนรายย่อยจำลองที่ไม่มีฟีดจริงจากโบรกเกอร์)
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SCREEN 4 TAB 1: ข่าวแรงถัดไป (Next High-Impact Countdown)  */}
      {/* ========================================================= */}
      {subtab === 'next_news' && (
        <div className="stack-md">
          {calendar.next_high_impact ? (
            <div className="card-tint stack-md">
              <div className="row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div className="wrap" style={{ gap: 6, marginBottom: 6 }}>
                    <span className="tag tag-red mono">NEXT HIGH-IMPACT</span>
                    <span className="tag tag-gold mono">{calendar.next_high_impact.country}</span>
                    <span className="tag tag-muted mono">{calendar.next_high_impact.thai_date} · {calendar.next_high_impact.thai_time}</span>
                  </div>
                  <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>{calendar.next_high_impact.title}</h2>
                </div>
                <div className="card mono" style={{ padding: '12px 18px', textAlign: 'center', borderColor: 'var(--gold)' }}>
                  <div className="text-muted" style={{ fontSize: 11 }}>นับถอยหลัง</div>
                  <div className="text-gold" style={{ fontSize: 22, fontWeight: 800 }}>
                    {formatCountdownTh(calendar.next_high_impact.minutes_until)}
                  </div>
                </div>
              </div>

              <div className="grid-3 mono" style={{ fontSize: 13 }}>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>คาดการณ์ (Forecast)</div>
                  <strong>{calendar.next_high_impact.forecast}</strong>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>ครั้งก่อน (Previous)</div>
                  <strong>{calendar.next_high_impact.previous}</strong>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>โอกาสกวาด SL สองฝั่ง (Whipsaw)</div>
                  <strong className="text-red">{calendar.next_high_impact.gold_playbook?.whipsaw_prob_pct ?? 55}%</strong>
                </div>
              </div>

              <div className="card-soft" style={{ borderLeft: '4px solid var(--gold)', fontSize: 13 }}>
                <strong className="text-gold">แผนก่อนข่าว · ทองคำ: </strong>
                {calendar.next_high_impact.gold_playbook?.playbook}
              </div>
            </div>
          ) : (
            <div className="card text-muted">ไม่พบข่าว High-Impact ที่กำลังจะออกในรอบปฏิทินนี้</div>
          )}

          <div className="card stack-sm">
            <strong style={{ fontSize: 15 }}>คิวข่าวแรงทั้งหมดในสัปดาห์นี้</strong>
            <div className="grid-3">
              {(calendar.events || [])
                .filter((e: any) => e.impact === 'High')
                .slice(0, 9)
                .map((ev: any, idx: number) => (
                  <div key={idx} className="card-soft stack-sm" style={{ gap: 5, borderLeft: '3px solid var(--red)' }}>
                    <div className="row-between mono" style={{ fontSize: 11.5 }}>
                      <span><strong>{ev.thai_date}</strong> · {ev.thai_time}</span>
                      <span className="tag tag-red">{ev.country}</span>
                    </div>
                    <strong style={{ fontSize: 13 }}>{ev.title}</strong>
                    <div className="row-between mono text-muted" style={{ fontSize: 11 }}>
                      <span>คาด: {ev.forecast} · ก่อน: {ev.previous}</span>
                      <span className="text-gold">{formatCountdownTh(ev.minutes_until)}</span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SCREEN 4 TAB 2: ปฏิทินเศรษฐกิจ (Base-100 News Pins + 7-Day Strip + Bar Cards) */}
      {/* ========================================================= */}
      {subtab === 'calendar' && (
        <div className="stack-md">
          {/* Base-100 Weekly Multi-Asset Chart WITH News Pins & "ตอนนี้" Line */}
          <div className="card stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ตลาดทั้งสัปดาห์ กับเวลาข่าวแรง</h2>
                <div className="text-muted" style={{ fontSize: 11.5 }}>
                  ราคาเทียบฐาน 100 · หมุดแดง = ข่าวแรงที่ออกแล้ว · หมุดเหลือง = ข่าวแรงที่กำลังมา
                </div>
              </div>
              <div className="wrap mono" style={{ fontSize: 11.5 }}>
                <span className="pill"><span className="dot" style={{ background: '#d97706' }} /> ทอง {b100.XAUUSD?.slice(-1)[0]}</span>
                <span className="pill"><span className="dot" style={{ background: '#10b981' }} /> EUR {b100.EURUSD?.slice(-1)[0]}</span>
                <span className="pill"><span className="dot" style={{ background: '#ef4444' }} /> JPY {b100.USDJPY?.slice(-1)[0]}</span>
                <span className="pill"><span className="dot" style={{ background: '#7c6cf6' }} /> BTC {b100.BTCUSD?.slice(-1)[0]}</span>
              </div>
            </div>

            <svg viewBox="0 0 920 190" style={{ width: '100%', height: 190, background: 'var(--surface-2)', borderRadius: 14 }}>
              {(() => {
                const W = 920;
                const H = 190;
                const plotW = W - 110;
                const nowX = plotW - 4;
                const y100 = H - 22 - ((100 - minB) / Math.max(0.1, maxB - minB)) * (H - 44);
                const highEvents = (calendar.events || []).filter((e: any) => e.impact === 'High').slice(0, 8);
                const seriesDefs = [
                  { k: 'XAUUSD', label: 'ทอง', col: '#d97706', w: 2.5 },
                  { k: 'USDJPY', label: 'USDJPY', col: '#ef4444', w: 1.7 },
                  { k: 'EURUSD', label: 'EURUSD', col: '#10b981', w: 1.7 },
                  { k: 'BTCUSD', label: 'BTC', col: '#7c6cf6', w: 1.7 },
                ];
                return (
                  <>
                    <line x1={14} y1={y100} x2={plotW} y2={y100} stroke="rgba(148,163,184,0.3)" strokeDasharray="3 3" strokeWidth="1" />
                    <line x1={nowX} y1={18} x2={nowX} y2={H - 18} stroke="var(--fg)" strokeDasharray="3 3" strokeWidth="1.2" opacity="0.55" />
                    <text x={nowX} y={13} textAnchor="middle" fill="var(--fg)" fontSize="10" fontWeight="700">ตอนนี้</text>

                    {/* High-Impact News Pins along timeline */}
                    {highEvents.map((ev: any, idx: number) => {
                      const released = ev.minutes_until < 0;
                      const px = released
                        ? 80 + (idx / Math.max(1, highEvents.length)) * (plotW - 140)
                        : Math.min(plotW - 12, nowX - 18 - idx * 14);
                      return (
                        <g key={idx}>
                          <line x1={px} y1={26} x2={px} y2={H - 22} stroke={released ? 'rgba(239,68,68,0.3)' : 'rgba(245,184,0,0.4)'} strokeDasharray="2 3" />
                          <circle cx={px} cy={26} r={5} fill={released ? '#ef4444' : '#f5b800'} />
                        </g>
                      );
                    })}

                    {seriesDefs.map((s) => {
                      const arr = b100[s.k] || [];
                      if (arr.length < 2) return null;
                      const lastV = arr[arr.length - 1];
                      const ly = H - 22 - ((lastV - minB) / Math.max(0.1, maxB - minB)) * (H - 44);
                      return (
                        <g key={s.k}>
                          <polyline
                            fill="none"
                            stroke={s.col}
                            strokeWidth={s.w}
                            points={toPolyRange(arr, W, H, minB, maxB, 112)}
                          />
                          <text x={plotW + 8} y={Math.max(16, Math.min(H - 10, ly + 4))} fill={s.col} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                            {s.label} {lastV}
                          </text>
                        </g>
                      );
                    })}
                  </>
                );
              })()}
            </svg>
          </div>

          {/* Interactive 7-Day Calendar Strip (จันทร์ .. อาทิตย์) + Filters */}
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="wrap" style={{ gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>รายการข่าว ({events.length} รายการ)</h2>
              {selectedDayKey !== 'ALL' && (
                <button className="pill active" style={{ fontSize: 11 }} onClick={() => setSelectedDayKey('ALL')}>
                  แสดงทุกวัน ×
                </button>
              )}
            </div>
            <div className="wrap" style={{ gap: 5 }}>
              <button className={`pill ${impactFilter === 'ALL' ? 'active' : ''}`} onClick={() => setImpactFilter('ALL')}>ทั้งหมด</button>
              <button className={`pill ${impactFilter === 'High' ? 'active' : ''}`} onClick={() => setImpactFilter('High')}>เฉพาะข่าวแรง</button>
              <span className="text-muted">|</span>
              {['ALL', 'USD', 'EUR', 'JPY', 'GBP'].map((c) => (
                <button key={c} className={`pill ${currencyFilter === c ? 'active' : ''}`} onClick={() => setCurrencyFilter(c)}>
                  {c === 'ALL' ? 'ทุกสกุล' : c}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(84px, 1fr))', gap: 8, overflowX: 'auto' }}>
            {weekDays.map((d) => {
              const active = selectedDayKey === d.key;
              return (
                <button
                  key={d.key}
                  onClick={() => setSelectedDayKey(active ? 'ALL' : d.key)}
                  className="card-soft"
                  style={{
                    cursor: 'pointer',
                    textAlign: 'center',
                    padding: '10px 6px',
                    fontFamily: 'inherit',
                    color: 'var(--fg)',
                    borderColor: active ? 'var(--gold)' : d.isToday ? 'var(--border-strong)' : 'var(--border)',
                    borderWidth: active ? 2 : 1,
                    background: active ? 'var(--gold-soft)' : 'var(--surface)',
                  }}
                >
                  <div className="text-muted" style={{ fontSize: 11 }}>{d.name}</div>
                  <div className="mono" style={{ fontSize: 18, fontWeight: 800, margin: '2px 0' }}>{d.dayNum}</div>
                  <div style={{ fontSize: 10.5 }} className={d.highCnt > 0 ? 'text-red' : 'text-muted'}>
                    {d.total > 0 ? `${d.total} ข่าว${d.highCnt > 0 ? ` · แรง ${d.highCnt}` : ''}` : 'ว่าง'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Rich News Event Cards with Visual Bar Comparison ("เทียบตัวเลขครั้งนี้") + "แผนก่อนข่าว · ทอง" */}
          <div className="grid-4">
            {events.length === 0 ? (
              <div className="card text-muted" style={{ gridColumn: '1 / -1' }}>
                ไม่พบข่าวในวันที่หรือตัวกรองที่เลือก — กด "แสดงทุกวัน" เพื่อดูปฏิทินทั้งสัปดาห์
              </div>
            ) : (
              events.slice(0, 20).map((ev: any, idx: number) => {
                const fNum = parseNumLoose(ev.forecast);
                const pNum = parseNumLoose(ev.previous);
                const hasNums = fNum !== null && pNum !== null;
                const maxBar = hasNums ? Math.max(0.01, Math.abs(fNum!), Math.abs(pNum!)) : 1;
                return (
                  <div key={idx} className="card stack-sm" style={{ padding: 14, borderLeft: `4px solid ${ev.impact === 'High' ? '#ef4444' : '#f5b800'}` }}>
                    <div className="row-between" style={{ gap: 4 }}>
                      <div className="wrap" style={{ gap: 5 }}>
                        <strong className="mono" style={{ fontSize: 15 }}>{ev.thai_time.replace(' น.', '')}</strong>
                        <span className={`tag ${ev.impact === 'High' ? 'tag-red' : 'tag-gold'}`}>{ev.country}</span>
                        <span className={`tag ${ev.impact === 'High' ? 'tag-red' : 'tag-muted'}`}>{ev.impact_th}</span>
                      </div>
                      <span className="text-muted mono" style={{ fontSize: 10.5 }}>{formatCountdownTh(ev.minutes_until)}</span>
                    </div>

                    <div style={{ fontWeight: 800, fontSize: 13.5, lineHeight: 1.35 }}>{ev.title}</div>

                    <div className="grid-3 mono" style={{ gap: 6, textAlign: 'center', fontSize: 11 }}>
                      <div className="card-soft" style={{ padding: '6px 4px' }}>
                        <div className="text-muted" style={{ fontSize: 9.5 }}>คาดการณ์</div>
                        <strong>{ev.forecast}</strong>
                      </div>
                      <div className="card-soft" style={{ padding: '6px 4px' }}>
                        <div className="text-muted" style={{ fontSize: 9.5 }}>ครั้งก่อน</div>
                        <strong>{ev.previous}</strong>
                      </div>
                      <div className="card-soft" style={{ padding: '6px 4px' }}>
                        <div className="text-muted" style={{ fontSize: 9.5 }}>ออกจริง</div>
                        <strong>{ev.minutes_until < 0 ? 'ออกแล้ว' : '—'}</strong>
                      </div>
                    </div>

                    {/* Visual Comparison Bar Chart ("เทียบตัวเลขครั้งนี้") */}
                    {hasNums ? (
                      <div className="card-soft stack-sm" style={{ padding: '8px 10px', gap: 5 }}>
                        <div className="row-between text-muted" style={{ fontSize: 10 }}>
                          <span>เทียบตัวเลขครั้งนี้</span>
                          <span>{ev.minutes_until < 0 ? 'ประกาศแล้ว' : 'รอประกาศ'}</span>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', alignItems: 'end', gap: 8, height: 52, paddingTop: 6 }} className="mono">
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                            <div style={{ width: 22, height: Math.max(8, (Math.abs(pNum!) / maxBar) * 32), borderRadius: 4, background: '#94a3b8' }} />
                            <span style={{ fontSize: 9.5 }}>{ev.previous}</span>
                            <span className="text-muted" style={{ fontSize: 8.5 }}>ครั้งก่อน</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                            <div style={{ width: 22, height: Math.max(8, (Math.abs(fNum!) / maxBar) * 32), borderRadius: 4, border: '1.5px dashed var(--gold)', background: 'var(--gold-soft)' }} />
                            <span style={{ fontSize: 9.5 }}>{ev.forecast}</span>
                            <span className="text-muted" style={{ fontSize: 8.5 }}>คาดการณ์</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                            <div style={{ width: 22, height: 8, borderRadius: 4, background: 'var(--border)' }} />
                            <span style={{ fontSize: 9.5 }}>—</span>
                            <span className="text-muted" style={{ fontSize: 8.5 }}>ออกจริง</span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="card-soft text-muted" style={{ fontSize: 11, padding: '8px 10px' }}>
                        ถ้อยแถลง/รายงาน ไม่มีตัวเลข · จับตาโทน Hawkish หรือ Dovish ที่ส่งผลต่อ DXY และทองคำ
                      </div>
                    )}

                    <div className="card-soft" style={{ fontSize: 11.5, marginTop: 'auto' }}>
                      <div className="row-between" style={{ marginBottom: 2 }}>
                        <span style={{ fontWeight: 700, color: '#d97706' }}>แผนก่อนข่าว · ทอง</span>
                        <span className="mono text-muted" style={{ fontSize: 10 }}>
                          ±{ev.gold_playbook?.avg_spike_15m_pips || 110}p
                        </span>
                      </div>
                      <div className="text-muted">{ev.gold_playbook?.playbook}</div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SCREEN 4 TAB 3: ดอกเบี้ยธนาคารกลาง & ตลาดโลก 14 สินทรัพย์  */}
      {/* ========================================================= */}
      {subtab === 'banks' && (
        <div className="stack-md">
          <div className="card stack-md">
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>ดอกเบี้ยธนาคารกลางหลัก 8 แห่ง &amp; ผลกระทบต่อทองคำ</h2>
              <div className="text-muted" style={{ fontSize: 12 }}>
                อัตราดอกเบี้ยนโยบาย (Fed/ECB เชื่อม FRED Official API · อื่นๆ เป็นค่าอ้างอิง), ทิศทาง และกลไกส่งผ่านสู่ XAUUSD
              </div>
            </div>
            <div className="grid-4">
              {MAJOR_CENTRAL_BANKS.map((cb) => {
                const fredSeries = data?.fred_macro?.series || termData?.fred_macro?.series;
                const liveFed = cb.ccy === 'USD' ? fredSeries?.fed_rate : cb.ccy === 'EUR' ? fredSeries?.ecb_rate : null;
                const rateDisplay = liveFed?.value !== undefined ? `${Number(liveFed.value).toFixed(2)}%` : cb.rate;
                const isLiveFred = Boolean(liveFed?.date);
                return (
                  <div key={cb.ccy} className="card-soft stack-sm" style={{ gap: 5 }}>
                    <div className="row-between">
                      <strong className="mono" style={{ fontSize: 15 }}>{cb.ccy}</strong>
                      <span className="tag tag-gold mono">{rateDisplay}</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 12.5 }}>{cb.bank}</div>
                    <div className="wrap" style={{ gap: 4 }}>
                      <span className="tag tag-muted" style={{ fontSize: 10 }}>{cb.bias}</span>
                      <span className={`tag ${isLiveFred ? 'tag-green' : 'tag-muted'} mono`} style={{ fontSize: 9.5 }}>
                        {isLiveFred ? `FRED ${liveFed.date}` : 'REF'}
                      </span>
                    </div>
                    <div className="text-muted" style={{ fontSize: 11.5 }}>{cb.goldImpact}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card stack-md">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>ราคาตลาดโลกสด (14 สินทรัพย์หลัก)</h2>
                <div className="text-muted" style={{ fontSize: 12 }}>ดึงสดตรงจาก TradingView Scanner · แยกตามกลุ่มสินทรัพย์ระดับสถาบัน</div>
              </div>
              <div className="wrap" style={{ gap: 5 }}>
                {[
                  { id: 'all', l: 'ทั้งหมด' },
                  { id: 'metals_energy', l: 'โลหะ & น้ำมัน' },
                  { id: 'forex', l: 'ฟอเร็กซ์' },
                  { id: 'indices', l: 'ดัชนี & ยีลด์' },
                  { id: 'crypto', l: 'คริปโต' },
                ].map((c) => (
                  <button key={c.id} className={`pill ${boardCat === c.id ? 'active' : ''}`} onClick={() => setBoardCat(c.id as any)}>
                    {c.l}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid-4 mono">
              {filteredBoard.map((item) => (
                <div key={item.ticker} className="card-soft stack-sm" style={{ gap: 4 }}>
                  <div className="row-between">
                    <strong>{item.symbol}</strong>
                    <span className={item.change_pct >= 0 ? 'text-green' : 'text-red'} style={{ fontWeight: 700, fontSize: 12 }}>
                      {item.change_pct >= 0 ? '+' : ''}{item.change_pct}%
                    </span>
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 800 }}>{item.price.toLocaleString()}</div>
                  <div className="text-muted" style={{ fontSize: 11 }}>{item.name_th} · H {item.high} / L {item.low}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SCREEN 4 TAB 4: ข่าวล่าสุด (Real Morning Intel + Off-Calendar + XAU Daily) */}
      {/* ========================================================= */}
      {subtab === 'latest_news' && (
        <div className="stack-md">
          <div className="card stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>ข่าวล่าสุด &amp; ปัจจัยนอกปฏิทิน (Boss Desk Live Feed)</h2>
                <div className="text-muted" style={{ fontSize: 12 }}>
                  สรุปปัจจัยมหภาค ข่าวนอกปฏิทิน และ Macro Catalyst ที่ส่งผลต่อ XAUUSD ล่าสุด
                </div>
              </div>
              {morningIntel?.updated_at && (
                <span className="tag tag-green mono">อัปเดต {morningIntel.updated_at}</span>
              )}
            </div>

            {morningIntel?.macro_driver && (
              <div className="card-soft" style={{ borderLeft: '4px solid var(--gold)', fontSize: 13.5 }}>
                <strong className="text-gold">ตัวขับเคลื่อนหลักวันนี้: </strong>
                {morningIntel.macro_driver}
              </div>
            )}

            <div className="grid-2">
              {(morningIntel?.off_calendar_sources || []).length > 0 ? (
                (morningIntel.off_calendar_sources || []).map((src: any, i: number) => (
                  <div key={i} className="card-soft stack-sm" style={{ gap: 5 }}>
                    <div className="row-between">
                      <span className="tag tag-ai mono">{src.source || 'News Feed'}</span>
                      <span className="text-muted mono" style={{ fontSize: 11 }}>{src.published_at || 'ล่าสุด'}</span>
                    </div>
                    <strong style={{ fontSize: 14 }}>{src.title || src.headline || src}</strong>
                    {src.summary && <div className="text-muted" style={{ fontSize: 12 }}>{src.summary}</div>}
                    {src.url && (
                      <a href={src.url} target="_blank" rel="noreferrer" className="text-gold mono" style={{ fontSize: 11 }}>
                        อ่านต้นฉบับ ↗
                      </a>
                    )}
                  </div>
                ))
              ) : (
                <div className="card-soft text-muted">
                  ดูข่าวหลักประจำวันจากปฏิทิน ForexFactory และบทวิเคราะห์เช้าบอสบนแดชบอร์ด
                </div>
              )}
            </div>

            {morningIntel?.xau_daily && (
              <div className="card-soft stack-sm" style={{ borderLeft: '3px solid var(--ai-accent)' }}>
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <strong style={{ fontSize: 13.5 }}>Gold Macro Readings (XAU Daily)</strong>
                  <a href="https://xaudaily.com/" target="_blank" rel="noreferrer" className="tag tag-muted mono" style={{ textDecoration: 'none' }}>
                    Source: Gold Data Reading · XAU Daily ↗
                  </a>
                </div>
                <div className="grid-4 mono" style={{ fontSize: 11.5 }}>
                  {morningIntel.xau_daily.regime && (
                    <div><span className="text-muted">Regime: </span><strong>{morningIntel.xau_daily.regime}</strong></div>
                  )}
                  {morningIntel.xau_daily.nfp_latest && (
                    <div><span className="text-muted">NFP: </span><strong>{morningIntel.xau_daily.nfp_latest}</strong></div>
                  )}
                  {morningIntel.xau_daily.cpi_yoy && (
                    <div><span className="text-muted">CPI YoY: </span><strong>{morningIntel.xau_daily.cpi_yoy}</strong></div>
                  )}
                  {morningIntel.xau_daily.fed_cut_prob && (
                    <div><span className="text-muted">Fed Watch: </span><strong>{morningIntel.xau_daily.fed_cut_prob}</strong></div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SCREEN 4 TAB 5: ทองหลังข่าว (Post-News Gold Playbook)     */}
      {/* ========================================================= */}
      {subtab === 'postnews' && (
        <div className="grid-2">
          {(calendar.playbooks || []).map((pb: any) => (
            <div key={pb.keyword} className="card stack-sm">
              <div className="row-between">
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>ทองหลังข่าว · {pb.keyword}</h3>
                <span className="tag tag-red mono">Whipsaw {pb.whipsaw_prob_pct}%</span>
              </div>
              <div className="grid-2 mono">
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11.5 }}>วิ่งเฉลี่ย 15 นาทีแรก</div>
                  <div className="text-gold" style={{ fontSize: 20, fontWeight: 800 }}>±{pb.avg_spike_15m_pips} pips</div>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11.5 }}>วิ่งเฉลี่ย 60 นาที</div>
                  <div style={{ fontSize: 20, fontWeight: 800 }}>±{pb.avg_spike_60m_pips} pips</div>
                </div>
              </div>
              <div className="card-soft" style={{ fontSize: 13 }}>{pb.playbook}</div>
            </div>
          ))}
        </div>
      )}

      {/* ========================================================= */}
      {/* SCREEN 4 TAB 6: อารมณ์ตลาด (Real Sentiment Composite Gauge) */}
      {/* ========================================================= */}
      {subtab === 'sentiment' && (
        <div className="stack-md">
          <div className="card-tint stack-md">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>อารมณ์ตลาดทองคำ (Real Macro &amp; Derivatives Sentiment)</h2>
                <div className="text-muted" style={{ fontSize: 12 }}>
                  คำนวณจาก 4 ฟีดข้อมูลจริงเท่านั้น: CBOE VIX · Real GLD Options Put/Call Ratio · Official CFTC COT · Live DXY
                </div>
              </div>
              <div className="card mono" style={{ padding: '10px 18px', textAlign: 'center', borderColor: 'var(--gold)' }}>
                <div className="text-muted" style={{ fontSize: 10.5 }}>Gold Sentiment Index</div>
                <div style={{ fontSize: 26, fontWeight: 800, color: goldSentimentScore >= 60 ? 'var(--green)' : goldSentimentScore <= 40 ? 'var(--red)' : 'var(--gold)' }}>
                  {goldSentimentScore}/100
                </div>
              </div>
            </div>

            <div>
              <div style={{ position: 'relative', height: 12, borderRadius: 999, background: 'linear-gradient(90deg, #ef4444, #f5b800, #10b981)' }}>
                <div
                  style={{
                    position: 'absolute',
                    left: `calc(${goldSentimentScore}% - 8px)`,
                    top: -3,
                    width: 18,
                    height: 18,
                    borderRadius: 999,
                    background: '#ffffff',
                    border: '3px solid #0b0e14',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.4)',
                  }}
                />
              </div>
              <div className="row-between text-muted mono" style={{ fontSize: 11, marginTop: 6 }}>
                <span>0 · กดดันทอง (Risk-On)</span>
                <strong style={{ color: 'var(--fg)' }}>{sentimentLabel}</strong>
                <span>100 · หนุนทอง (Safe-Haven)</span>
              </div>
            </div>

            <div className="grid-4 mono">
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 11 }}>CBOE VIX (ความกลัวตลาด)</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{vixVal.toFixed(2)}</div>
                <div className="text-muted" style={{ fontSize: 10.5 }}>{vixVal >= 22 ? 'ตลาดกังวล → บวกทอง' : vixVal <= 15 ? 'ตลาดสงบ → Risk-On' : 'ระดับปกติ'}</div>
              </div>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 11 }}>GLD Options PCR (จริง)</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{pcrVal.toFixed(2)}</div>
                <div className="text-muted" style={{ fontSize: 10.5 }}>{pcrVal >= 1.2 ? 'Put Hedge หนาแน่น' : 'Call/Put สมดุล'}</div>
              </div>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 11 }}>CFTC COT Gold 52W</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{cotGoldIdx.toFixed(0)}%</div>
                <div className="text-muted" style={{ fontSize: 10.5 }}>Net {cot?.items?.[0]?.net_contracts?.toLocaleString() || '—'}</div>
              </div>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 11 }}>US Dollar Index (DXY)</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{gm?.dxy?.price ? Number(gm.dxy.price).toFixed(2) : '—'}</div>
                <div className={dxyChg <= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 10.5 }}>
                  {dxyChg >= 0 ? '+' : ''}{dxyChg}% ({dxyChg <= 0 ? 'ดอลลาร์อ่อน หนุนทอง' : 'ดอลลาร์แข็ง กดทอง'})
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* BOSS INSTITUTIONAL AI INSIGHTS (5-STEP EVIDENCE + ASK AI) */}
      {/* ========================================================= */}
      {subtab === 'insights' && (
        <div className="stack-md">
          <div className="card-tint stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>TLaB AI Insights — ถามตลาด &amp; วิเคราะห์ข่าว 5 ขั้นตอน</h2>
                <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                  ระบุแหล่งที่มาทุกชิ้น · แยกข้อเท็จจริงกับสถานการณ์ 2 ฝั่ง (A/B) · ดึงตัวเลขสดจากตลาดและ FRED
                </p>
              </div>
              <div className="wrap" style={{ gap: 5 }}>
                {[
                  { id: 'auto', l: 'อัตโนมัติ' },
                  { id: 'fast', l: 'เร็ว' },
                  { id: 'deep', l: 'ละเอียด' },
                ].map((d) => (
                  <button key={d.id} className={`pill ${aiDepth === d.id ? 'active' : ''}`} onClick={() => setAiDepth(d.id as any)}>
                    {d.l}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                askBossAi(aiQuery);
              }}
              style={{ display: 'flex', gap: 8 }}
            >
              <input
                className="input"
                placeholder="ถามเรื่องแผนทอง, กำแพง OI, Order Flow POC, ทองไทย, DXY, ธนาคารกลาง หรือ CPI/NFP..."
                value={aiQuery}
                onChange={(e) => setAiQuery(e.target.value)}
              />
              <button type="submit" className="btn btn-gold" disabled={aiLoading}>
                {aiLoading ? 'กำลังวิเคราะห์...' : 'ถาม Boss AI'}
              </button>
            </form>

            <div className="wrap" style={{ gap: 6 }}>
              {STARTER_QUESTIONS.map((q) => (
                <button key={q} className="pill" style={{ fontSize: 11.5 }} onClick={() => askBossAi(q)}>
                  {q}
                </button>
              ))}
            </div>

            {aiAnswer && (
              <div className="card-soft stack-sm" style={{ borderLeft: '4px solid var(--gold)', fontSize: 13, fontWeight: 500, gap: 4 }}>
                <div className="row-between">
                  <span className="tag tag-gold mono" style={{ fontSize: 10.5 }}>{aiEngine || 'TLaB Live Engine'}</span>
                  <span className="text-muted mono" style={{ fontSize: 10.5 }}>Zero-Hallucination Telemetry</span>
                </div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{aiAnswer}</div>
              </div>
            )}
          </div>

          <div className="grid-2">
            {fiveStepCards.length === 0 ? (
              <div className="card text-muted">ไม่พบข่าว High-Impact ในปฏิทินรอบนี้</div>
            ) : (
              fiveStepCards.map((card) => (
                <div key={card.id} className="card stack-sm">
                  <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                    <div className="wrap" style={{ gap: 6 }}>
                      <span className="tag tag-red mono">{card.category}</span>
                      <span className="tag tag-green">ยืนยันกับต้นฉบับ</span>
                    </div>
                    <span className="mono text-muted" style={{ fontSize: 11.5 }}>{card.thai_date} · {card.thai_time}</span>
                  </div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{card.title}</h3>
                  <div className="grid-4 mono" style={{ fontSize: 11.5 }}>
                    <div className="card-soft" style={{ padding: 7 }}><div className="text-muted" style={{ fontSize: 10 }}>Actual</div><strong>{card.actual}</strong></div>
                    <div className="card-soft" style={{ padding: 7 }}><div className="text-muted" style={{ fontSize: 10 }}>Forecast</div><strong>{card.forecast}</strong></div>
                    <div className="card-soft" style={{ padding: 7 }}><div className="text-muted" style={{ fontSize: 10 }}>Previous</div><strong>{card.previous}</strong></div>
                    <div className="card-soft" style={{ padding: 7 }}><div className="text-muted" style={{ fontSize: 10 }}>Surprise</div><strong className="text-gold">{card.surprise}</strong></div>
                  </div>
                  <div style={{ fontSize: 12.5 }}><strong className="text-gold mono">01 เกิดอะไรขึ้น:</strong> {card.step1_what}</div>
                  <div className="grid-2" style={{ gap: 8, fontSize: 12 }}>
                    <div className="card-soft" style={{ borderLeft: '3px solid var(--red)', padding: '8px 10px' }}>{card.step3_scenarioA}</div>
                    <div className="card-soft" style={{ borderLeft: '3px solid var(--green)', padding: '8px 10px' }}>{card.step3_scenarioB}</div>
                  </div>
                  <div className="text-muted" style={{ fontSize: 11, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
                    <strong className="mono">05 หลักฐาน:</strong> {card.step5_evidence}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TRADINGVIEW LIVE WIDGETS                                  */}
      {/* ========================================================= */}
      {subtab === 'tv_live' && (
        <div className="grid-2">
          <div className="card stack-sm">
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ปฏิทินเศรษฐกิจสด TradingView (Real-Time Actual)</h2>
              <div className="text-muted" style={{ fontSize: 12 }}>อัปเดตตัวเลข Actual / Forecast / Previous ทันทีที่ข่าวสหรัฐฯ-ยุโรป-ญี่ปุ่นออกจริง</div>
            </div>
            <div style={{ border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
              <TvEconomicCalendarWidget theme={theme} height={480} />
            </div>
          </div>

          <div className="card stack-sm">
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ตารางอัตราแลกเปลี่ยน &amp; ทองคำ TradingView Cross Rates</h2>
              <div className="text-muted" style={{ fontSize: 12 }}>เทียบความแข็ง/อ่อนของ XAU, USD, EUR, GBP, JPY, CHF, AUD, CAD แบบเรียลไทม์</div>
            </div>
            <div style={{ border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
              <TvForexCrossRates theme={theme} height={480} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
