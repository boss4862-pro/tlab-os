import React, { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import { apiGet } from '../api';
import { MAJOR_CENTRAL_BANKS, fetchGlobalMarketBoard, type GlobalBoardItem } from '../tlabAnalytics';
import { TermHint } from './TermHint';
import { ArrowRight, BookOpen } from 'lucide-react';
import { EconomicCalendar } from '../v8/EconomicCalendar';
import { NewsReaderModal, NewsWire, useNewsWire, agoTh } from '../v8/NewsWire';
import { PastMacroCard } from '../v8/PastMacroCard';
import { EditorialTeam } from '../v8/EditorialTeam';
import { sanitizeForMembers } from '../memberSafe';
import type { Persona } from '../v7/prefs';
import { annotateThaiText, fmtThb, type ThaiGoldCtx } from '../v8/lib/thaiGold';

function formatCountdownTh(mins?: number | null): string {
  if (mins === undefined || mins === null || !Number.isFinite(mins)) return '—';
  if (mins < 0) return 'ออกแล้ว';
  if (mins < 60) return `อีก ${mins} นาที`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `อีก ${h} ชม. ${m} น.` : `อีก ${h} ชม.`;
}

interface Props {
  symbol: string;
  termData?: any;
  isAdmin?: boolean;
}

const MACRO_DIV_LABEL: Record<string, string> = {
  STRUCTURAL_DIVERGENCE: 'แรงซื้อเชิงโครงสร้าง',
  MACRO_TAILWIND: 'มหภาคหนุนทอง',
  MACRO_HEADWIND: 'มหภาคกดดันทอง',
};

const MarketInsights: React.FC<Props & { view: 'compare' | 'macro' | 'both' }> = ({ symbol, termData, view }) => {
  const [data, setData] = useState<any>(null);
  const [globalBoard, setGlobalBoard] = useState<GlobalBoardItem[]>([]);
  const [boardCat, setBoardCat] = useState<'all' | 'metals_energy' | 'forex' | 'indices' | 'crypto'>('all');
  const [strengthWin, setStrengthWin] = useState<'1d' | '3d' | '10d'>('3d');
  const [corrWin, setCorrWin] = useState<'w48' | 'w120'>('w48');

  useEffect(() => {
    apiGet(`/api/macro?symbol=${symbol}`).then(setData);
    fetchGlobalMarketBoard().then(setGlobalBoard);
  }, [symbol]);

  if (!data) {
    return (
      <div className="card text-muted" style={{ padding: 28, textAlign: 'center' }}>
        กำลังดึงข้อมูลปฏิทินข่าวแรง, เปรียบเทียบ 4 ตลาด และรายงาน CFTC COT สด...
      </div>
    );
  }

  const { cross_market: cross, cot, calendar, vol_clock: clock, global_macro: gm } = data;
  const todayKeyTh = (() => {
    const d = new Date(Date.now() + 7 * 3600 * 1000);
    return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  })();
  const todayEvents = (calendar.events || []).filter((e: any) => e.thai_date === todayKeyTh);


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

  const winCurves: Record<string, number[]> = cross.curves_by_window?.[strengthWin] || {};
  const winFlat = Object.values(winCurves).flat();
  const winMin = winFlat.length ? Math.min(-0.2, ...winFlat) - 0.15 : -2;
  const winMax = winFlat.length ? Math.max(0.2, ...winFlat) + 0.15 : 2;

  const topCorr = Object.entries(cross.correlations_vs_gold || {}).sort((a, b) => Math.abs(Number(b[1])) - Math.abs(Number(a[1])))[0];

  const hourlyByAsset: Record<string, number[]> = clock.hourly_by_asset || {
    XAUUSD: (clock.hourly_profile || []).map((h: any) => h.pct_of_day),
  };
  const allHourVals = Object.values(hourlyByAsset).flat();
  const maxHourVal = Math.max(8, ...(allHourVals.length ? allHourVals : [10]));
  const top3ByAsset = clock.top3_by_asset || { XAUUSD: clock.top3_hours || [], EURUSD: [], USDJPY: [], BTCUSD: [] };
  const curHourVsAvg: { symbol: string; label: string; current: number; avg: number; pct: number }[] =
    clock.current_hour_vs_avg || [];
  const filteredBoard = globalBoard.filter((b) => boardCat === 'all' || b.category === boardCat);

  // Macro composite from public feeds only. A missing factor stays missing and is not scored.
  const num = (v: unknown): number | null => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const goldCot = cot?.items?.find((x: any) => x.symbol === 'XAUUSD');
  const vixVal = num(gm?.vix?.price);
  const us10yVal = num(gm?.us10y?.price);
  const cotGoldIdx = num(goldCot?.cot_index_52w);
  const dxyChg = num(gm?.dxy?.change_pct ?? cross.dxy_proxy_change_24h_pct);
  const factorCount = [vixVal, us10yVal, cotGoldIdx, dxyChg].filter((v) => v !== null).length;
  const goldSentimentScore =
    factorCount < 2
      ? null
      : Math.round(
          Math.max(
            5,
            Math.min(
              95,
              50 +
                (vixVal === null ? 0 : vixVal >= 21 ? 14 : vixVal <= 14 ? -10 : 0) +
                (us10yVal === null ? 0 : us10yVal >= 4.7 ? -10 : us10yVal <= 4.0 ? 10 : 0) +
                (cotGoldIdx === null ? 0 : (cotGoldIdx - 50) * 0.35) +
                (dxyChg === null ? 0 : dxyChg < -0.1 ? 10 : dxyChg > 0.15 ? -10 : 0)
            )
          )
        );
  const sentimentLabel =
    goldSentimentScore === null
      ? 'ข้อมูลล่าสุดไม่พอสำหรับให้คะแนน'
      : goldSentimentScore >= 64
        ? 'เอียงหนุนทองคำ (ตลาดถือสินทรัพย์ปลอดภัย)'
        : goldSentimentScore <= 38
          ? 'กดดันทองคำ (ดอลลาร์/ยีลด์แข็ง)'
          : 'เป็นกลาง / รอตัวเลขเศรษฐกิจใหม่';

  return (
    <div className="stack-md">
      {/* ========================================================= */}
      {/* VIEW 2: 4-ASSET MARKET COMPARISON & OFFICIAL CFTC COT     */}
      {/* ========================================================= */}
      {(view === 'compare' || view === 'both') && (
        <div className="stack-md">
          {/* Base-100 Weekly Multi-Asset Chart with Red/Yellow News Pins */}
          <div className="card stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ตลาดทั้งสัปดาห์ กับเวลาข่าวแรง</h2>
                <div className="text-muted" style={{ fontSize: 11.5 }}>
                  ราคาเทียบฐาน 100 · หมุดแดง = ข่าวแรงที่ออกแล้ว ตามเวลาจริงบนกราฟ
                </div>
              </div>
              <div className="wrap mono" style={{ fontSize: 11.5 }}>
                <span className="pill"><span className="dot" style={{ background: '#d99b00' }} /> ทอง {b100.XAUUSD?.slice(-1)[0] ?? '—'}</span>
                <span className="pill"><span className="dot" style={{ background: '#059669' }} /> EUR {b100.EURUSD?.slice(-1)[0] ?? '—'}</span>
                <span className="pill"><span className="dot" style={{ background: '#e11d48' }} /> JPY {b100.USDJPY?.slice(-1)[0] ?? '—'}</span>
                <span className="pill"><span className="dot" style={{ background: '#6366f1' }} /> BTC {b100.BTCUSD?.slice(-1)[0] ?? '—'}</span>
              </div>
            </div>

            <svg viewBox="0 0 920 180" style={{ width: '100%', height: 180, background: 'var(--surface-2)', borderRadius: 14 }}>
              {(() => {
                const W = 920, H = 180, plotW = W - 110, nowX = plotW - 4;
                const y100 = H - 22 - ((100 - minB) / Math.max(0.1, maxB - minB)) * (H - 44);
                // Pins sit at the real release time; releases outside the chart window are not drawn.
                const times: number[] = cross.base100_times || [];
                const nowSec = Date.now() / 1000;
                const pins: number[] = (calendar.events || [])
                  .filter((e: any) => e.impact === 'High' && e.minutes_until < 0)
                  .map((e: any) => {
                    const at = nowSec + e.minutes_until * 60;
                    const i = times.findIndex((t) => t >= at);
                    if (times.length < 2 || at < times[0]) return null;
                    return 14 + ((i < 0 ? times.length - 1 : i) / (times.length - 1)) * (W - 14 - 112);
                  })
                  .filter((x: number | null) => x !== null);
                const seriesDefs = [
                  { k: 'XAUUSD', label: 'ทอง', col: '#d99b00', w: 2.5 },
                  { k: 'USDJPY', label: 'USDJPY', col: '#e11d48', w: 1.6 },
                  { k: 'EURUSD', label: 'EURUSD', col: '#059669', w: 1.6 },
                  { k: 'BTCUSD', label: 'BTC', col: '#6366f1', w: 1.6 },
                ];
                return (
                  <>
                    <line x1={14} y1={y100} x2={plotW} y2={y100} stroke="rgba(100,116,139,0.28)" strokeDasharray="3 3" strokeWidth="1" />
                    <line x1={nowX} y1={18} x2={nowX} y2={H - 18} stroke="var(--fg)" strokeDasharray="3 3" strokeWidth="1.2" opacity="0.5" />
                    <text x={nowX} y={13} textAnchor="middle" fill="var(--fg)" fontSize="10" fontWeight="700">ตอนนี้</text>
                    {pins.map((px, idx) => (
                      <g key={idx}>
                        <line x1={px} y1={24} x2={px} y2={H - 22} stroke="rgba(225,29,72,0.25)" strokeDasharray="2 3" />
                        <circle cx={px} cy={24} r={4.5} fill="#e11d48" />
                      </g>
                    ))}
                    {(() => {
                      const active = seriesDefs
                        .map((s) => {
                          const arr = b100[s.k] || [];
                          if (arr.length < 2) return null;
                          const lastV = arr[arr.length - 1];
                          const rawY = H - 22 - ((lastV - minB) / Math.max(0.1, maxB - minB)) * (H - 44);
                          return { ...s, arr, lastV, y: Math.max(16, Math.min(H - 10, rawY + 4)) };
                        })
                        .filter((x): x is NonNullable<typeof x> => x !== null)
                        .sort((a, b) => a.y - b.y);
                      for (let i = 1; i < active.length; i++) {
                        if (active[i].y - active[i - 1].y < 13) {
                          active[i].y = Math.min(H - 8, active[i - 1].y + 13);
                        }
                      }
                      return active.map((s) => (
                        <g key={s.k}>
                          <polyline fill="none" stroke={s.col} strokeWidth={s.w} points={toPolyRange(s.arr, W, H, minB, maxB, 112)} />
                          <text x={plotW + 8} y={s.y} fill={s.col} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                            {s.label} {s.lastV}
                          </text>
                        </g>
                      ));
                    })()}
                  </>
                );
              })()}
            </svg>
          </div>
          <div className="grid-5">
            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>แข็งสุด / อ่อนสุด (24 ชม.)</div>
              <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4 }}>
                {cross.strongest ? (
                  <>
                    <span className="text-gold">{cross.strongest.symbol}</span> vs <span className="text-red">{cross.weakest.symbol}</span>
                  </>
                ) : 'ไม่มีข้อมูล'}
              </div>
              <div className="mono text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                {cross.strongest ? `${cross.strongest.r_24h >= 0 ? '+' : ''}${cross.strongest.r_24h}% / ${cross.weakest.r_24h}%` : '—'}
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}><TermHint label="ดอลลาร์ & บอนด์สหรัฐ" term="DXY" /></div>
              <div className="mono" style={{ fontWeight: 800, fontSize: 15, marginTop: 4 }}>
                DXY {gm?.dxy?.price ? Number(gm.dxy.price).toFixed(2) : '—'}{' '}
                {num(gm?.dxy?.change_pct) !== null && (
                  <span className={gm.dxy.change_pct >= 0 ? 'text-red' : 'text-green'}>
                    {gm.dxy.change_pct >= 0 ? '▲' : '▼'} {gm.dxy.change_pct}%
                  </span>
                )}
              </div>
              <div className="mono text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                US10Y {us10yVal === null ? '—' : `${us10yVal.toFixed(2)}%`} · VIX {vixVal === null ? '—' : vixVal.toFixed(1)}
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}><TermHint label="ทอง: กองทุนใหญ่ (COT)" term="COT" /></div>
              <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4, color: 'var(--green)' }}>
                {goldCot?.smart_money_bias || 'ไม่มีข้อมูล'}
              </div>
              <div className="text-muted mono" style={{ fontSize: 11, marginTop: 2 }}>
                {goldCot ? `Net ${goldCot.net_contracts.toLocaleString()} (${goldCot.report_date})` : '—'}
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>คู่ที่วิ่งสัมพันธ์กับทองมากสุด</div>
              <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4 }}>
                {topCorr ? `ทอง · ${topCorr[0] === 'BTCUSD' ? 'BTC' : topCorr[0]}` : 'ไม่มีข้อมูล'}
              </div>
              <div className="mono text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                {topCorr ? `ค่า ${Number(topCorr[1]) >= 0 ? '+' : ''}${Number(topCorr[1]).toFixed(2)}` : '—'}
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>ข่าวแรงถัดไป</div>
              <div className="mono text-gold" style={{ fontWeight: 800, fontSize: 15, marginTop: 4 }}>
                {calendar.next_high_impact ? formatCountdownTh(calendar.next_high_impact.minutes_until) : 'ไม่มีข่าวแรง'}
              </div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                {calendar.next_high_impact ? `${calendar.next_high_impact.country} · ${calendar.next_high_impact.thai_time}` : 'ตลาดปกติ'}
              </div>
            </div>
          </div>

          <div className="grid-3">
            {/* Col 1: Currency Strength 1/3/10d + Table + Bidirectional Net Bars */}
            <div className="card stack-md">
              <div className="row-between" style={{ gap: 6 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ความแข็งแกร่งสกุลเงิน</h2>
                  <div className="text-muted" style={{ fontSize: 11 }}>% เปลี่ยนแปลงสะสม · เส้นสูง = แข็ง</div>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(['1d', '3d', '10d'] as const).map((w) => (
                    <button key={w} className={`pill ${strengthWin === w ? 'active' : ''}`} style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => setStrengthWin(w)}>
                      {w === '1d' ? '1 วัน' : w === '3d' ? '3 วัน' : '10 วัน'}
                    </button>
                  ))}
                </div>
              </div>

              <svg viewBox="0 0 380 148" style={{ width: '100%', height: 148, background: 'var(--surface-2)', borderRadius: 12 }}>
                {(() => {
                  const zeroY = 148 - 16 - ((0 - winMin) / Math.max(0.05, winMax - winMin)) * (148 - 32);
                  const items = [
                    { k: 'XAUUSD', label: 'ทอง', col: '#d99b00' },
                    { k: 'USD', label: 'USD', col: '#6366f1' },
                    { k: 'EURUSD', label: 'EUR', col: '#059669' },
                    { k: 'USDJPY', label: 'JPY', col: '#e11d48' },
                    { k: 'BTCUSD', label: 'BTC', col: '#a855f7' },
                  ];
                  return (
                    <>
                      <line x1={14} y1={zeroY} x2={312} y2={zeroY} stroke="rgba(100,116,139,0.3)" strokeDasharray="3 3" strokeWidth="1" />
                      {items.map((it) => {
                        const arr = winCurves[it.k] || [];
                        if (arr.length < 2) return null;
                        const lastV = arr[arr.length - 1];
                        const ly = 148 - 16 - ((lastV - winMin) / Math.max(0.05, winMax - winMin)) * (148 - 32);
                        return (
                          <g key={it.k}>
                            <polyline fill="none" stroke={it.col} strokeWidth={it.k === 'XAUUSD' ? 2.3 : 1.5} points={toPolyRange(arr, 380, 148, winMin, winMax, 68)} />
                            <text x={316} y={Math.max(12, Math.min(140, ly + 3))} fill={it.col} fontSize="9" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                              {it.label} {lastV >= 0 ? '+' : ''}{lastV}%
                            </text>
                          </g>
                        );
                      })}
                    </>
                  );
                })()}
              </svg>

              <div className="mono" style={{ fontSize: 11 }}>
                <div className="text-muted" style={{ display: 'grid', gridTemplateColumns: '1.3fr repeat(4, 1fr)', gap: 4, paddingBottom: 5, borderBottom: '1px solid var(--border)', fontSize: 10 }}>
                  <span>อันดับ (24 ชม.)</span><span style={{ textAlign: 'right' }}>1 ชม.</span><span style={{ textAlign: 'right' }}>4 ชม.</span><span style={{ textAlign: 'right' }}>24 ชม.</span><span style={{ textAlign: 'right' }}>5 วัน</span>
                </div>
                {cross.strength_table.map((row: any, i: number) => (
                  <div key={row.symbol} style={{ display: 'grid', gridTemplateColumns: '1.3fr repeat(4, 1fr)', gap: 4, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                    <strong>{i + 1}. {row.symbol === 'XAUUSD' ? 'ทอง' : row.symbol === 'BTCUSD' ? 'BTC' : row.symbol}</strong>
                    {[row.r_1h, row.r_4h, row.r_24h, row.r_5d ?? row.r_3d].map((val, idx) => (
                      <span key={idx} className={val >= 0 ? 'text-green' : 'text-red'} style={{ textAlign: 'right', fontWeight: idx === 2 ? 800 : 500 }}>
                        {val >= 0 ? '+' : ''}{val}%
                      </span>
                    ))}
                  </div>
                ))}
              </div>

              <div className="stack-sm" style={{ gap: 6 }}>
                <strong style={{ fontSize: 12.5 }}>แรงสุทธิของคู่ที่เทรดได้ (24 ชม.)</strong>
                {(() => {
                  const maxAbs = Math.max(1, ...cross.strength_table.map((r: any) => Math.abs(r.r_24h)));
                  return cross.strength_table.map((row: any) => {
                    const pctW = Math.min(50, (Math.abs(row.r_24h) / maxAbs) * 48);
                    const pos = row.r_24h >= 0;
                    const note = Math.abs(row.r_24h) < 0.25 ? 'แรงพอกัน' : pos ? 'ฝั่งซื้อได้เปรียบ' : 'ฝั่งขายได้เปรียบ';
                    return (
                      <div key={row.symbol} className="mono" style={{ display: 'grid', gridTemplateColumns: '58px 1fr 112px', alignItems: 'center', gap: 6, fontSize: 10.5 }}>
                        <strong>{row.symbol === 'XAUUSD' ? 'ทอง' : row.symbol === 'BTCUSD' ? 'BTC' : row.symbol}</strong>
                        <div style={{ position: 'relative', height: 8, background: 'var(--surface-2)', borderRadius: 999 }}>
                          <div style={{ position: 'absolute', left: '50%', top: -2, bottom: -2, width: 1, background: 'var(--border-strong)' }} />
                          <div style={{ position: 'absolute', top: 0, bottom: 0, left: pos ? '50%' : `${50 - pctW}%`, width: `${Math.max(3, pctW)}%`, background: pos ? '#059669' : '#e11d48', borderRadius: 999 }} />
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

            {/* Col 2: Thai-Time Hourly Volatility */}
            <div className="card stack-md">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ชั่วโมงที่วิ่งแรง (เวลาไทย)</h2>
                <div className="text-muted" style={{ fontSize: 11 }}>เทียบ 4 ตลาด · ตอนนี้ {clock.thai_time_now}</div>
              </div>

              <svg viewBox="0 0 380 148" style={{ width: '100%', height: 148, background: 'var(--surface-2)', borderRadius: 12 }}>
                {(() => {
                  const nowX = 16 + ((clock.current_hour || 0) / 23) * 348;
                  const lines = [
                    { k: 'XAUUSD', col: '#d99b00', w: 2.3 },
                    { k: 'EURUSD', col: '#059669', w: 1.5 },
                    { k: 'USDJPY', col: '#e11d48', w: 1.5 },
                    { k: 'BTCUSD', col: '#6366f1', w: 1.5 },
                  ];
                  return (
                    <>
                      <line x1={nowX} y1={14} x2={nowX} y2={130} stroke="#e5a400" strokeDasharray="3 3" strokeWidth="1.2" />
                      <text x={Math.min(340, Math.max(24, nowX))} y={11} textAnchor="middle" fill="#b45309" fontSize="9" fontWeight="700">ตอนนี้</text>
                      {lines.map((l) => {
                        const arr = hourlyByAsset[l.k] || [];
                        if (arr.length < 2) return null;
                        return <polyline key={l.k} fill="none" stroke={l.col} strokeWidth={l.w} points={arr.map((v, h) => `${(16 + (h / 23) * 348).toFixed(1)},${(130 - (v / maxHourVal) * 108).toFixed(1)}`).join(' ')} />;
                      })}
                      {[0, 4, 8, 12, 16, 20, 23].map((h) => (
                        <text key={h} x={16 + (h / 23) * 348} y={143} textAnchor="middle" fill="#64748b" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                          {String(h).padStart(2, '0')}:00
                        </text>
                      ))}
                    </>
                  );
                })()}
              </svg>

              <div className="stack-sm" style={{ fontSize: 12, gap: 5 }}>
                <strong>3 ชั่วโมงที่แรงสุดของแต่ละตลาด</strong>
                {(['XAUUSD', 'EURUSD', 'USDJPY', 'BTCUSD'] as const).map((s) => (
                  <div key={s} className="card-soft row-between mono" style={{ padding: '6px 10px' }}>
                    <span>{s === 'XAUUSD' ? 'ทอง (XAU)' : s === 'BTCUSD' ? 'BTC' : s}</span>
                    <strong>{(top3ByAsset[s] || []).join(' · ')}</strong>
                  </div>
                ))}
              </div>

              <div className="stack-sm" style={{ gap: 6 }}>
                <strong style={{ fontSize: 12.5 }}>ชั่วโมงนี้วิ่งไปแล้วเท่าไร เทียบค่าเฉลี่ย</strong>
                {curHourVsAvg.map((r) => (
                  <div key={r.symbol} className="mono" style={{ display: 'grid', gridTemplateColumns: '56px 1fr 122px', alignItems: 'center', gap: 6, fontSize: 10.5 }}>
                    <strong>{r.label}</strong>
                    <div className="track" style={{ height: 7 }}>
                      <div className="fill" style={{ width: `${Math.min(100, Math.max(4, r.pct))}%`, background: r.pct >= 115 ? 'var(--red)' : r.pct >= 65 ? 'var(--gold)' : 'var(--blue)' }} />
                    </div>
                    <span className="text-muted" style={{ textAlign: 'right', fontSize: 10 }}>
                      <strong style={{ color: 'var(--fg)' }}>{r.current}</strong> / {r.avg} · {r.pct >= 115 ? 'วิ่งแรง' : r.pct >= 65 ? 'ปกติ' : 'เงียบ'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="stack-sm" style={{ gap: 5 }}>
                <strong style={{ fontSize: 12.5 }}>ตารางข่าววันนี้ ({todayKeyTh})</strong>
                {todayEvents.length === 0 ? (
                  <div className="card-soft text-muted" style={{ fontSize: 11.5, textAlign: 'center', padding: 10 }}>วันนี้ไม่มีข่าวแรง</div>
                ) : (
                  todayEvents.slice(0, 4).map((ev: any, idx: number) => (
                    <div key={idx} className="card-soft row-between mono" style={{ padding: '6px 9px', fontSize: 11 }}>
                      <span><strong>{ev.thai_time.replace(' น.', '')}</strong> <span className={`tag ${ev.impact === 'High' ? 'tag-red' : 'tag-gold'}`} style={{ fontSize: 9.5 }}>{ev.country}</span> {ev.title.slice(0, 22)}</span>
                      <span className="text-muted">{formatCountdownTh(ev.minutes_until)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Col 3: Official CFTC COT (4 Assets) */}
            <div className="card stack-md">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                  <TermHint label="สถานะกองทุนใหญ่ (CFTC COT)" term="COT" />
                </h2>
                <div className="text-muted" style={{ fontSize: 11 }}>รายงานทางการสหรัฐฯ · ออกทุกวันศุกร์</div>
              </div>

              <div className="stack-sm">
                {cot.items.length === 0 && <div className="card-soft text-muted" style={{ fontSize: 12 }}>ไม่มีข้อมูล CFTC COT ล่าสุด</div>}
                {cot.items.map((item: any) => {
                  const isPos = item.net_contracts >= 0;
                  const idxPct = Math.max(0, Math.min(100, Number(item.cot_index_52w || 0)));
                  return (
                    <div key={item.symbol} className="card-soft stack-sm" style={{ gap: 6 }}>
                      <div className="row-between">
                        <strong>{item.symbol === 'XAUUSD' ? 'ทองคำ (XAUUSD)' : item.symbol === 'BTCUSD' ? 'BTC' : item.symbol}</strong>
                        <span className={`tag ${isPos ? 'tag-green' : 'tag-red'}`}>{item.smart_money_bias}</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '74px 1fr 38px', alignItems: 'center', gap: 6, fontSize: 10.5 }} className="mono">
                        <span className="text-muted">COT Index</span>
                        <div style={{ position: 'relative', height: 7, borderRadius: 999, background: 'var(--border)' }}>
                          <div style={{ position: 'absolute', left: `calc(${idxPct}% - 2px)`, top: -3, width: 4, height: 13, borderRadius: 2, background: idxPct >= 70 ? '#e11d48' : idxPct <= 30 ? '#059669' : '#e5a400' }} />
                        </div>
                        <strong style={{ textAlign: 'right' }}>{idxPct.toFixed(0)}%</strong>
                      </div>
                      <div className="row-between mono" style={{ fontSize: 11.5 }}>
                        <span>Net: <strong className={isPos ? 'text-green' : 'text-red'}>{isPos ? '+' : ''}{Number(item.net_contracts).toLocaleString()}</strong></span>
                        <span className="text-muted">1 สัปดาห์ {item.delta_1w >= 0 ? '+' : ''}{Number(item.delta_1w).toLocaleString()}</span>
                      </div>
                      <div className="text-muted" style={{ fontSize: 11 }}>{item.summary_4w_th || item.divergence_signal}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 5x5 INTERACTIVE CROSS-ASSET CORRELATION HEATMAP & SMT DIVERGENCE (Koyfin / Myfxbook style) */}
          {(() => {
            const cm = cross.correlation_matrix;
            const syms: string[] = cm?.symbols || ['XAUUSD', 'USD', 'EURUSD', 'USDJPY', 'BTCUSD'];
            const mat: Record<string, Record<string, number>> | null = cm?.[corrWin] || null;
            if (!mat) return null;
            const lbl = (s: string) => (s === 'XAUUSD' ? 'ทอง (XAU)' : s === 'USD' ? 'DXY Proxy' : s === 'BTCUSD' ? 'BTC' : s);
            const cellStyle = (r: number, same: boolean) => {
              if (same) return { background: 'var(--surface-2)', color: 'var(--muted)' };
              const a = Math.min(0.85, Math.max(0.12, Math.abs(r) * 0.78));
              return r >= 0
                ? { background: `rgba(22, 199, 132, ${a.toFixed(2)})`, color: a > 0.45 ? '#ffffff' : 'var(--fg)' }
                : { background: `rgba(244, 63, 94, ${a.toFixed(2)})`, color: a > 0.45 ? '#ffffff' : 'var(--fg)' };
            };
            const smt = cm?.smt_alert;
            return (
              <div className="card stack-md">
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <div className="wrap" style={{ gap: 7 }}>
                      <Activity size={16} className="text-gold" />
                      <strong style={{ fontSize: 16 }}>ตารางสหสัมพันธ์ข้ามสินทรัพย์ (Cross-Asset Correlation Matrix)</strong>
                    </div>
                    <div className="text-muted" style={{ fontSize: 12 }}>
                      ค่า +1.00 = วิ่งทิศทางเดียวกันเป๊ะ · ค่า -1.00 = วิ่งสวนทางกันตรงข้าม (จับสัญญาณ SMT Divergence แบบสถาบัน)
                    </div>
                  </div>
                  <div className="wrap" style={{ gap: 5 }}>
                    <button className={`pill ${corrWin === 'w48' ? 'active' : ''}`} onClick={() => setCorrWin('w48')}>48 ชม. (ระยะสั้น)</button>
                    <button className={`pill ${corrWin === 'w120' ? 'active' : ''}`} onClick={() => setCorrWin('w120')}>120 ชม. (5 วัน)</button>
                  </div>
                </div>

                {smt && (
                  <div
                    className="card-soft stack-sm"
                    style={{
                      gap: 3,
                      borderLeft: `4px solid ${smt.status === 'DIVERGENCE_SAFE_HAVEN' ? 'var(--gold)' : smt.status === 'CLASSIC_INVERSE' ? 'var(--green)' : 'var(--blue)'}`,
                    }}
                  >
                    <strong style={{ fontSize: 13 }}>{smt.label_th}</strong>
                    <div className="text-muted" style={{ fontSize: 12 }}>{smt.detail_th}</div>
                  </div>
                )}

                <div style={{ overflowX: 'auto' }}>
                  <div
                    className="mono"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: `110px repeat(${syms.length}, minmax(72px, 1fr))`,
                      gap: 6,
                      alignItems: 'center',
                      minWidth: 500,
                    }}
                  >
                    <div />
                    {syms.map((s) => (
                      <div key={s} className="text-muted" style={{ textAlign: 'center', fontSize: 11, fontWeight: 700 }}>{lbl(s)}</div>
                    ))}
                    {syms.map((rowSym) => (
                      <React.Fragment key={rowSym}>
                        <div style={{ fontSize: 11.5, fontWeight: 700 }}>{lbl(rowSym)}</div>
                        {syms.map((colSym) => {
                          const v = Number(mat[rowSym]?.[colSym] ?? 0);
                          const same = rowSym === colSym;
                          return (
                            <div key={colSym} className="corr-cell" style={cellStyle(v, same)}>
                              {same ? '1.00' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}`}
                            </div>
                          );
                        })}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ========================================================= */}
      {/* VIEW 3: CENTRAL BANKS (8) + REAL MACRO SENTIMENT + 14 ASSETS */}
      {/* ========================================================= */}
      {(view === 'macro' || view === 'both') && (
        <div className="stack-md">
          {/* Real Macro Sentiment Composite Gauge (ZERO Options PCR!) */}
          <div className="card-tint stack-md">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>อารมณ์ตลาดทองคำ (Real Macro Sentiment)</h2>
                <div className="text-muted" style={{ fontSize: 12 }}>
                  CBOE VIX · US10Y Yield · CFTC COT · DXY · มีข้อมูล {factorCount}/4 ตัวชี้วัด
                </div>
              </div>
              <div className="card mono" style={{ padding: '10px 18px', textAlign: 'center', borderColor: 'var(--gold)' }}>
                <div className="text-muted" style={{ fontSize: 10.5 }}>Gold Macro Score</div>
                <div style={{ fontSize: 26, fontWeight: 900, color: goldSentimentScore === null ? 'var(--muted)' : goldSentimentScore >= 60 ? 'var(--green)' : goldSentimentScore <= 40 ? 'var(--red)' : 'var(--gold)' }}>
                  {goldSentimentScore === null ? '—' : `${goldSentimentScore}/100`}
                </div>
              </div>
            </div>

            <div>
              <div style={{ position: 'relative', height: 11, borderRadius: 999, background: 'linear-gradient(90deg, #e11d48, #e5a400, #059669)' }}>
                {goldSentimentScore !== null && (
                  <div style={{ position: 'absolute', left: `calc(${goldSentimentScore}% - 8px)`, top: -3, width: 17, height: 17, borderRadius: 999, background: '#ffffff', border: '3px solid #0f172a', boxShadow: '0 2px 6px rgba(0,0,0,0.25)' }} />
                )}
              </div>
              <div className="row-between text-muted mono" style={{ fontSize: 11, marginTop: 6 }}>
                <span>0 · กดดันทอง</span>
                <strong style={{ color: 'var(--fg)' }}>{sentimentLabel}</strong>
                <span>100 · หนุนทอง</span>
              </div>
            </div>

            <div className="grid-4 mono">
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 11 }}><TermHint label="CBOE VIX" term="VIX" /></div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{vixVal === null ? '—' : vixVal.toFixed(2)}</div>
                <div className="text-muted" style={{ fontSize: 10.5 }}>{vixVal === null ? 'ไม่มีข้อมูลล่าสุด' : vixVal >= 21 ? 'ตลาดกังวล → บวกทอง' : 'ระดับปกติ'}</div>
              </div>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 11 }}><TermHint label="US 10Y Yield" term="US10Y" /></div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{us10yVal === null ? '—' : `${us10yVal.toFixed(2)}%`}</div>
                <div className="text-muted" style={{ fontSize: 10.5 }}>{us10yVal === null ? 'ไม่มีข้อมูลล่าสุด' : us10yVal >= 4.7 ? 'ยีลด์สูง → กดทอง' : us10yVal <= 4.0 ? 'ยีลด์ต่ำ → หนุนทอง' : 'ระดับกลาง'}</div>
              </div>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 11 }}><TermHint label="CFTC COT 52W" term="COT" /></div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{cotGoldIdx === null ? '—' : `${cotGoldIdx.toFixed(0)}%`}</div>
                <div className="text-muted" style={{ fontSize: 10.5 }}>{goldCot ? `Net ${goldCot.net_contracts.toLocaleString()} · ${goldCot.report_date}` : 'ไม่มีข้อมูลล่าสุด'}</div>
              </div>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 11 }}><TermHint label="US Dollar (DXY)" term="DXY" /></div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{gm?.dxy?.price ? Number(gm.dxy.price).toFixed(2) : '—'}</div>
                {dxyChg === null ? (
                  <div className="text-muted" style={{ fontSize: 10.5 }}>ไม่มีข้อมูลล่าสุด</div>
                ) : (
                  <div className={dxyChg <= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 10.5 }}>
                    {dxyChg >= 0 ? '+' : ''}{dxyChg}% ({dxyChg <= 0 ? 'อ่อนค่า หนุนทอง' : 'แข็งค่า กดทอง'}){num(gm?.dxy?.change_pct) === null && ' · ประมาณจาก EUR/JPY'}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* FRED Official Macro Full Suite & Gold vs Real Yield Divergence */}
          {(() => {
            const ms = data?.market_state || termData?.market_state;
            const div = ms?.macro_divergence;
            const fredS = data?.fred_macro?.series || termData?.fred_macro?.series || {};
            const fredItems = [
              { k: 'real_yield_10y', label: 'Real Yield 10Y (DFII10)', fmt: (v: number) => `${v.toFixed(2)}%` },
              { k: 'us10y', label: 'US 10Y Yield (DGS10)', fmt: (v: number) => `${v.toFixed(2)}%` },
              { k: 'breakeven_10y', label: 'เงินเฟ้อคาดการณ์ 10Y', fmt: (v: number) => `${v.toFixed(2)}%` },
              { k: 'yield_curve_10y2y', label: 'ส่วนต่างบอนด์ 10Y–2Y', fmt: (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` },
              { k: 'fed_balance_sheet', label: 'งบดุลเฟด (WALCL)', fmt: (v: number) => `$${(v / 1_000_000).toFixed(2)}T` },
              { k: 'dxy_broad', label: 'ดัชนีดอลลาร์ FRED', fmt: (v: number) => v.toFixed(2) },
            ].filter((x) => fredS[x.k]?.value !== undefined);

            if (!div && fredItems.length === 0) return null;
            return (
              <div className="card stack-md" style={{ borderLeft: '4px solid var(--gold)' }}>
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                      ฐานข้อมูลมหภาคเฟด (FRED) &amp; ภาวะทองคำสวนดอกเบี้ยแท้จริง
                    </h2>
                    <div className="text-muted" style={{ fontSize: 12 }}>
                      แหล่งข้อมูลทางการ Federal Reserve Economic Data (อัปเดตอัตโนมัติรายวัน · แสดงวันที่ข้อมูลชัดเจน)
                    </div>
                  </div>
                  {div?.gold_silver_ratio && (
                    <span className="tag tag-gold mono">Gold/Silver Ratio {div.gold_silver_ratio}</span>
                  )}
                </div>

                {div && (
                  <div className="card-soft stack-sm" style={{ gap: 4 }}>
                    <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                      <strong style={{ fontSize: 14 }}>{div.title_th}</strong>
                      <span className="tag tag-blue">{MACRO_DIV_LABEL[div.status] || div.status}</span>
                    </div>
                    <div className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.55 }}>{div.description_th}</div>
                  </div>
                )}

                {fredItems.length > 0 && (
                  <div className="grid-3 mono" style={{ gap: 10 }}>
                    {fredItems.map((it) => {
                      const s = fredS[it.k];
                      return (
                        <div key={it.k} className="card-soft stack-sm" style={{ gap: 3 }}>
                          <div className="row-between">
                            <span className="text-muted" style={{ fontSize: 11 }}>{it.label}</span>
                            <span className="tag tag-green" style={{ fontSize: 9.5 }}>{s.date}</span>
                          </div>
                          <div style={{ fontSize: 19, fontWeight: 800 }}>{it.fmt(Number(s.value))}</div>
                          {s.delta !== undefined && s.delta !== 0 && (
                            <div className="text-muted" style={{ fontSize: 10.5 }}>
                              เปลี่ยนรอบล่าสุด {Number(s.delta) >= 0 ? '+' : ''}{Number(s.delta).toFixed(2)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* 8 Major Central Banks (FRED Live) */}
          <div className="card stack-md">
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>ดอกเบี้ยธนาคารกลางหลัก 8 แห่ง &amp; ผลต่อทองคำ</h2>
              <div className="text-muted" style={{ fontSize: 12 }}>แสดงอัตราดอกเบี้ยเฉพาะแห่งที่มีข้อมูล FRED พร้อมวันที่ · แห่งอื่นยังไม่มีฟีด</div>
            </div>
            <div className="grid-4">
              {MAJOR_CENTRAL_BANKS.map((cb) => {
                const fredSeries = data?.fred_macro?.series || termData?.fred_macro?.series;
                const liveFed = cb.ccy === 'USD' ? fredSeries?.fed_rate : cb.ccy === 'EUR' ? fredSeries?.ecb_rate : null;
                const rateDisplay = liveFed?.value !== undefined && liveFed?.date ? `${Number(liveFed.value).toFixed(2)}%` : '—';
                return (
                  <div key={cb.ccy} className="card-soft stack-sm" style={{ gap: 5 }}>
                    <div className="row-between">
                      <strong className="mono" style={{ fontSize: 15 }}>{cb.ccy}</strong>
                      <span className="tag tag-gold mono">{rateDisplay}</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 12.5 }}>{cb.bank}</div>
                    <div className="wrap" style={{ gap: 4 }}>
                      <span className={`tag ${liveFed?.date ? 'tag-green' : 'tag-muted'} mono`} style={{ fontSize: 9.5 }}>
                        {liveFed?.date ? `FRED ${liveFed.date}` : 'ไม่มีข้อมูลล่าสุด'}
                      </span>
                    </div>
                    <div className="text-muted" style={{ fontSize: 11.5 }}>{cb.goldImpact}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 14-Asset Global Market Board */}
          <div className="card stack-md">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>ราคาตลาดโลก (สินทรัพย์หลัก)</h2>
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
              {filteredBoard.length === 0 && <div className="card-soft text-muted" style={{ fontSize: 12 }}>ไม่มีข้อมูลราคาล่าสุด</div>}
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
    </div>
  );
};



/** Calendar first (loads at once); the heavier 4-market and central-bank views load only when opened. */
export type MarketTab = 'overview' | 'news' | 'insights' | 'calendar' | 'compare' | 'editorial';

const MarketOverviewTab: React.FC<{
  termData?: any;
  isAdmin?: boolean;
  persona?: Persona;
  thaiGoldCtx?: ThaiGoldCtx;
  onSwitch: (t: MarketTab) => void;
}> = ({ termData, isAdmin = false, persona = 'thai', thaiGoldCtx, onSwitch }) => {
  const { items, loading } = useNewsWire();
  const [readerIdx, setReaderIdx] = useState<number | null>(null);
  const gm = termData?.global_macro;
  const spot = Number(termData?.market?.price ?? gm?.spot_xau) || null;
  const usdthb = Number(gm?.usdthb) || null;
  const thaiSell = Number(thaiGoldCtx?.anchorSell || gm?.thai_gold?.bar_sell) || null;
  const dxy = gm?.dxy;
  const us10y = gm?.us10y;
  const vix = gm?.vix;
  const clean = (s: string) => (isAdmin ? s : sanitizeForMembers(s));

  const featuredIdx = Math.max(0, items.findIndex((x) => x.category === 'ทองคำ'));
  const featured = items[featuredIdx] || items[0] || null;
  const movers = [
    { label: 'XAU/USD', val: spot ? spot.toFixed(2) : '—', sub: 'Spot Gold' },
    { label: 'ทองแท่ง 96.5%', val: thaiSell ? thaiSell.toLocaleString('en-US') : '—', sub: thaiGoldCtx?.anchorBuy ? `รับซื้อ ${fmtThb(thaiGoldCtx.anchorBuy)} · ค่ากลางโบรค` : 'บาท/บาททอง' },
    { label: 'USD/THB', val: usdthb ? usdthb.toFixed(2) : '—', sub: 'อัตราแลกเปลี่ยน' },
    { label: 'DXY', val: dxy?.price != null ? Number(dxy.price).toFixed(2) : '—', sub: dxy?.change_pct != null ? `${dxy.change_pct >= 0 ? '+' : ''}${Number(dxy.change_pct).toFixed(2)}%` : 'Dollar Index' },
    { label: 'US10Y', val: us10y?.price != null ? `${Number(us10y.price).toFixed(2)}%` : '—', sub: 'บอนด์ 10 ปีสหรัฐฯ' },
    { label: 'VIX', val: vix?.price != null ? Number(vix.price).toFixed(2) : '—', sub: 'ดัชนีความผันผวน' },
  ];

  return (
    <div className="v8-page">
      {featured ? (
        <section className="v8-card mh-feat">
          <div className="v8-row">
            <span className="v8-eyebrow">Featured Gold &amp; Macro Story</span>
            <span className="v8-badge gold">{featured.category}</span>
            <span className="v8-muted v8-small">
              {featured.source} · {agoTh(featured.ts, Date.now())} · อ่าน ~{featured.read_minutes || 1} นาที
            </span>
          </div>
          <h2 className="mh-feat-title" onClick={() => setReaderIdx(featuredIdx)} style={{ cursor: 'pointer' }}>
            {annotateThaiText(clean(featured.title_th), persona, thaiGoldCtx)}
          </h2>
          {featured.summary_th && <p>{annotateThaiText(clean(featured.summary_th), persona, thaiGoldCtx)}</p>}
          <div className="v8-row">
            <button type="button" className="v8-btn sm primary" onClick={() => setReaderIdx(featuredIdx)}>
              <BookOpen size={13} /> อ่านสรุปภาษาไทย
            </button>
            <button type="button" className="v8-btn sm" onClick={() => onSwitch('news')}>
              ดูข่าวตลาดทั้งหมด <ArrowRight size={13} />
            </button>
            <button type="button" className="v8-btn sm ghost" onClick={() => onSwitch('calendar')}>
              เปิดปฏิทินเศรษฐกิจ
            </button>
          </div>
        </section>
      ) : (
        loading && <div className="v8-skeleton" style={{ height: 150 }} />
      )}

      <div className="mh-movers" aria-label="ตัวเลขตลาดหลักประจำวัน">
        {movers.map((m) => (
          <div key={m.label} className="mh-mover">
            <span>{m.label}</span>
            <b>{m.val}</b>
            <small className="v8-muted">{m.sub}</small>
          </div>
        ))}
      </div>

      <PastMacroCard termData={termData} limit={5} onOpenCalendar={() => onSwitch('calendar')} />

      <NewsWire isAdmin={isAdmin} mode="compact" limit={5} persona={persona} thaiGoldCtx={thaiGoldCtx} />

      {readerIdx !== null && items[readerIdx] && (
        <NewsReaderModal
          items={items}
          index={readerIdx}
          onSelectIndex={setReaderIdx}
          onClose={() => setReaderIdx(null)}
          isAdmin={isAdmin}
          persona={persona}
          thaiGoldCtx={thaiGoldCtx}
        />
      )}
    </div>
  );
};

const MarketInsightsTab: React.FC<{ termData?: any; isAdmin?: boolean; persona?: Persona; thaiGoldCtx?: ThaiGoldCtx }> = ({ termData, isAdmin = false, persona = 'thai', thaiGoldCtx }) => {
  const intel = termData?.morning_intel;
  const sessions = termData?.active_plan_chain?.sessions || intel?.plan_chain?.sessions || {};
  const clean = (s: string) => (isAdmin ? s : sanitizeForMembers(s));

  const roundDefs = [
    { key: 'morning', label: 'รอบเช้า · Asia / Thai Open', fallback: intel?.headline_hook || intel?.summary_th },
    { key: 'london', label: 'รอบบ่าย · London Session', fallback: null },
    { key: 'postnews', label: 'รอบค่ำ · NY / หลังข่าวแรง', fallback: null },
  ];

  return (
    <div className="v8-page">
      <section className="v8-card">
        <div className="v8-card-head">
          <div>
            <span className="v8-eyebrow">TLaB 3-Round Daily Gold Briefings</span>
            <h3>บทวิเคราะห์เจาะลึกทองคำ 3 รอบประจำวัน</h3>
            <p>สรุปมุมมองโครงสร้างราคา มหภาค และจุดเปลี่ยนหน้าเล่นจากทีม Trade Like a Boss</p>
          </div>
          <div className="v8-row">
            {persona === 'thai' && thaiGoldCtx?.ready && (
              <span className="v8-badge">ราคาทองไทยอ้างอิงโบรค {fmtThb(thaiGoldCtx.anchorBuy)}/{fmtThb(thaiGoldCtx.anchorSell)}</span>
            )}
            {intel?.date_ict && <span className="v8-badge gold">อัปเดต {intel.date_ict}</span>}
          </div>
        </div>
        <div className="ins-rounds">
          {roundDefs.map((rd) => {
            const node = sessions?.[rd.key];
            const headline = node?.headline_hook || node?.headline || node?.bias_summary || rd.fallback;
            const bias = node?.bias || (rd.key === 'morning' ? intel?.bias : null);
            const planNote = node?.summary_th || node?.action_note || (rd.key === 'morning' ? intel?.trader_trap : null);
            return (
              <article key={rd.key} className="ins-round">
                <div className="ins-round-head">
                  <h4>{rd.label}</h4>
                  {bias && <span className="v8-badge gold">{String(bias)}</span>}
                </div>
                {headline ? (
                  <>
                    <p style={{ color: 'var(--fg)', fontWeight: 500 }}>{annotateThaiText(clean(String(headline)), persona, thaiGoldCtx)}</p>
                    {planNote && <p>{annotateThaiText(clean(String(planNote)), persona, thaiGoldCtx)}</p>}
                  </>
                ) : (
                  <p className="v8-muted">รอรอบวิเคราะห์อัปเดตเมื่อถึงช่วงเวลานี้ (อัปเดตอัตโนมัติผ่าน Supabase Realtime)</p>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <PastMacroCard termData={termData} compact />
      <NewsWire isAdmin={isAdmin} mode="insights" persona={persona} thaiGoldCtx={thaiGoldCtx} />
    </div>
  );
};

export const MarketComparePage: React.FC<Props & { initialTab?: MarketTab; persona?: Persona; thaiGoldCtx?: ThaiGoldCtx }> = ({
  symbol,
  termData,
  isAdmin = false,
  initialTab,
  persona = 'thai',
  thaiGoldCtx,
}) => {
  const [tab, setTab] = useState<MarketTab>(initialTab || 'calendar');

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  const TABS: { id: MarketTab; label: string }[] = [
    { id: 'overview', label: 'ภาพรวมตลาด' },
    { id: 'news', label: 'ข่าวตลาด' },
    { id: 'insights', label: 'เจาะลึกตลาด' },
    { id: 'calendar', label: 'ปฏิทินเศรษฐกิจ' },
    { id: 'compare', label: 'เปรียบเทียบ & COT' },
    { id: 'editorial', label: 'ทีมงาน & บรรณาธิการ' },
  ];

  return (
    <div className="v8-page">
      <header className="v8-head">
        <div>
          <span className="v8-eyebrow">News &amp; Analysis Hub</span>
          <h1>ข่าวสารและบทวิเคราะห์ตลาดทองคำ</h1>
          <p>ปฏิทินเศรษฐกิจพร้อมตัวเลขจริงย้อนหลัง ข่าวตลาดโลกแปลไทย บทวิเคราะห์ 3 รอบ และรายงาน CFTC COT</p>
        </div>
      </header>

      <div className="v8-seg" role="tablist" aria-label="หมวดข่าวและวิเคราะห์">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'on' : ''}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && <MarketOverviewTab termData={termData} isAdmin={isAdmin} persona={persona} thaiGoldCtx={thaiGoldCtx} onSwitch={setTab} />}
      {tab === 'news' && <NewsWire isAdmin={isAdmin} mode="full" persona={persona} thaiGoldCtx={thaiGoldCtx} />}
      {tab === 'insights' && <MarketInsightsTab termData={termData} isAdmin={isAdmin} persona={persona} thaiGoldCtx={thaiGoldCtx} />}
      {tab === 'calendar' && <EconomicCalendar isAdmin={isAdmin} termData={termData} showNews persona={persona} thaiGoldCtx={thaiGoldCtx} />}
      {tab === 'compare' && (
        <div className="v8-page">
          <MarketInsights symbol={symbol} termData={termData} isAdmin={isAdmin} view="both" />
        </div>
      )}
      {tab === 'editorial' && <EditorialTeam />}
    </div>
  );
};
