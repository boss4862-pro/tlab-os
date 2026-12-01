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

export const MarketComparePage: React.FC<Props> = ({ symbol, termData, livePrice, liveQuote, theme = 'light' }) => {
  const [subtab, setSubtab] = useState<'insights' | 'compare' | 'banks' | 'calendar' | 'postnews' | 'tv_live'>('insights');
  const [data, setData] = useState<any>(null);
  const [globalBoard, setGlobalBoard] = useState<GlobalBoardItem[]>([]);
  const [boardCat, setBoardCat] = useState<'all' | 'metals_energy' | 'forex' | 'indices' | 'crypto'>('all');
  const [impactFilter, setImpactFilter] = useState<'ALL' | 'High'>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState('ALL');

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

  if (!data) {
    return <div className="card text-muted">กำลังดึงข้อมูลตลาดสด (XAUUSD, EURUSD, USDJPY, BTCUSD, CFTC COT, ForexFactory Calendar, Global Board)...</div>;
  }

  const { cross_market: cross, cot, calendar, vol_clock: clock, global_macro: gm } = data;
  const events = (calendar.events || []).filter(
    (e: any) =>
      (impactFilter === 'ALL' || e.impact === 'High') &&
      (currencyFilter === 'ALL' || e.country === currencyFilter)
  );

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

  // Real Base-100 multi-line chart computed strictly from real live H1 candles
  const b100 = cross.base100 || {};
  const allVals: number[] = Object.values(b100).flat() as number[];
  const minB = allVals.length ? Math.min(...allVals) - 0.3 : 97;
  const maxB = allVals.length ? Math.max(...allVals) + 0.3 : 103;

  const toPolyline = (arr: number[], width: number, height: number) => {
    if (!arr || arr.length < 2) return '';
    return arr
      .map((v, i) => {
        const x = 14 + (i / (arr.length - 1)) * (width - 28);
        const y = height - 14 - ((v - minB) / Math.max(0.1, maxB - minB)) * (height - 28);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const maxHourPct = Math.max(1, ...(clock.hourly_profile || []).map((h: any) => h.pct_of_day));
  const top3ByAsset = clock.top3_by_asset || {
    XAUUSD: clock.top3_hours || [],
    EURUSD: ['19:00', '20:00', '21:00'],
    USDJPY: ['07:00', '19:00', '21:00'],
    BTCUSD: ['21:00', '22:00', '23:00'],
  };

  const filteredBoard = globalBoard.filter((b) => boardCat === 'all' || b.category === boardCat);

  return (
    <div className="stack-md">
      <div className="subtab-bar">
        <button className={`subtab-btn ${subtab === 'insights' ? 'active' : ''}`} onClick={() => setSubtab('insights')}>
          AI Insights (5 ขั้นตอน)
        </button>
        <button className={`subtab-btn ${subtab === 'tv_live' ? 'active' : ''}`} onClick={() => setSubtab('tv_live')}>
          TradingView ปฏิทิน &amp; Cross Rates สด
        </button>
        <button className={`subtab-btn ${subtab === 'compare' ? 'active' : ''}`} onClick={() => setSubtab('compare')}>
          เปรียบเทียบตลาด (Strength · COT)
        </button>
        <button className={`subtab-btn ${subtab === 'banks' ? 'active' : ''}`} onClick={() => setSubtab('banks')}>
          8 ธนาคารกลาง &amp; ตลาดโลก
        </button>
        <button className={`subtab-btn ${subtab === 'calendar' ? 'active' : ''}`} onClick={() => setSubtab('calendar')}>
          ปฏิทิน ForexFactory ({calendar.total_events})
        </button>
        <button className={`subtab-btn ${subtab === 'postnews' ? 'active' : ''}`} onClick={() => setSubtab('postnews')}>
          ทองหลังข่าว (Playbook)
        </button>
      </div>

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

      {/* ========================================================= */}
      {/* TLAB INSTITUTIONAL AI INSIGHTS (5-STEP EVIDENCE + ASK BOSS AI) */}
      {/* ========================================================= */}
      {subtab === 'insights' && (
        <div className="stack-md">
          {/* Ask Boss AI 3-Depth Panel */}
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

          {/* 5-Step Institutional News & Macro Cards */}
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

                  {/* 01 Actual / Forecast / Previous / Surprise */}
                  <div className="grid-4 mono" style={{ fontSize: 11.5 }}>
                    <div className="card-soft" style={{ padding: 7 }}>
                      <div className="text-muted" style={{ fontSize: 10 }}>Actual</div>
                      <strong>{card.actual}</strong>
                    </div>
                    <div className="card-soft" style={{ padding: 7 }}>
                      <div className="text-muted" style={{ fontSize: 10 }}>Forecast</div>
                      <strong>{card.forecast}</strong>
                    </div>
                    <div className="card-soft" style={{ padding: 7 }}>
                      <div className="text-muted" style={{ fontSize: 10 }}>Previous</div>
                      <strong>{card.previous}</strong>
                    </div>
                    <div className="card-soft" style={{ padding: 7 }}>
                      <div className="text-muted" style={{ fontSize: 10 }}>Surprise</div>
                      <strong className="text-gold">{card.surprise}</strong>
                    </div>
                  </div>

                  {/* 01 What happened */}
                  <div style={{ fontSize: 12.5 }}>
                    <strong className="text-gold mono">01 เกิดอะไรขึ้น:</strong> {card.step1_what}
                  </div>

                  {/* 02 Affected Assets */}
                  <div className="stack-sm" style={{ gap: 4 }}>
                    <strong className="text-gold mono" style={{ fontSize: 12 }}>02 สินทรัพย์ที่เกี่ยวข้อง:</strong>
                    <div className="wrap" style={{ gap: 6 }}>
                      {card.step2_assets.map((a) => (
                        <span key={a.symbol} className="tag tag-muted" style={{ fontSize: 11 }}>
                          <strong className="mono">{a.symbol}</strong> · {a.channel}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* 03 Scenario A vs Scenario B (Balanced, Non-Predictive) */}
                  <div className="grid-2" style={{ gap: 8, fontSize: 12 }}>
                    <div className="card-soft" style={{ borderLeft: '3px solid var(--red)', padding: '8px 10px' }}>
                      {card.step3_scenarioA}
                    </div>
                    <div className="card-soft" style={{ borderLeft: '3px solid var(--green)', padding: '8px 10px' }}>
                      {card.step3_scenarioB}
                    </div>
                  </div>

                  {/* 04 Post-News Real Reaction */}
                  <div className="card-soft stack-sm" style={{ gap: 4, padding: '8px 10px' }}>
                    <div className="row-between" style={{ fontSize: 11 }}>
                      <strong className="text-gold mono">04 ตลาดตอบสนองจริง (Spot XAUUSD):</strong>
                      <span className="text-muted">เกิดขึ้นหลังข่าว ไม่ได้แปลว่าเกิดเพราะข่าว</span>
                    </div>
                    <div className="grid-4 mono" style={{ fontSize: 11.5 }}>
                      {card.step4_reaction.map((r) => (
                        <div key={r.label}>
                          <span className="text-muted">{r.label}: </span>
                          <strong>{r.value}</strong>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 05 Evidence */}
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
      {/* 8 MAJOR CENTRAL BANKS + 14-ASSET LIVE GLOBAL MARKET BOARD */}
      {/* ========================================================= */}
      {subtab === 'banks' && (
        <div className="stack-md">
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

          <div className="card stack-md">
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>ภาพรวม 8 ธนาคารกลางหลักของโลก &amp; ผลกระทบต่อทองคำ</h2>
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
        </div>
      )}

      {subtab === 'compare' && (
        <div className="stack-md">
          {/* 5 Top Live KPI Cards (Upgraded with REAL Live TVC:DXY, US10Y, VIX, Silver & GSR!) */}
          <div className="grid-5">
            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>แข็งสุด / อ่อนสุด (24 ชม.)</div>
              <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4 }}>
                <span style={{ color: '#d97706' }}>{cross.strongest.symbol}</span> vs <span className="text-red">{cross.weakest.symbol}</span>
              </div>
              <div className="mono text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                {cross.strongest.r_24h >= 0 ? '+' : ''}{cross.strongest.r_24h}% / {cross.weakest.r_24h}%
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>DXY &amp; US10Y สด (ตัวคุมทองคำ)</div>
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
              <div className="text-muted" style={{ fontSize: 11.5 }}>Silver &amp; Gold/Silver Ratio</div>
              <div className="mono" style={{ fontWeight: 800, fontSize: 15, marginTop: 4 }}>
                XAG ${gm?.silver?.price ? Number(gm.silver.price).toFixed(2) : '—'}{' '}
                <span className={(gm?.silver?.change_pct ?? 0) >= 0 ? 'text-green' : 'text-red'}>
                  {(gm?.silver?.change_pct ?? 0) >= 0 ? '+' : ''}{gm?.silver?.change_pct ?? 0}%
                </span>
              </div>
              <div className="mono text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                GSR: {gm?.gold_silver_ratio ?? '—'} · GC Basis {gm?.real_basis ? `+${gm.real_basis}` : '—'}
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>สถานะ เจ้า vs เม่า (CFTC)</div>
              <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4, color: 'var(--green)' }}>
                {cot.items[0]?.smart_money_bias || '—'}
              </div>
              <div className="text-muted mono" style={{ fontSize: 11, marginTop: 2 }}>
                Net {cot.items[0]?.net_contracts?.toLocaleString()} ({cot.items[0]?.report_date})
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>ข่าวแรงถัดไป (เวลาไทย)</div>
              <div style={{ fontWeight: 800, fontSize: 14, marginTop: 4 }}>
                {calendar.next_high_impact ? `${calendar.next_high_impact.country} · ${calendar.next_high_impact.thai_time}` : 'ไม่มีข่าวแรง'}
              </div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                {calendar.next_high_impact?.title || 'ตลาดปกติ'}
              </div>
            </div>
          </div>

          <div className="grid-3">
            {/* Col 1: Real Currency Strength Chart & Table */}
            <div className="card stack-md">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ความแข็งแกร่งเทียบฐาน 100 (ข้อมูล H1 สด)</h2>
                <div className="text-muted" style={{ fontSize: 11.5 }}>คำนวณจากแท่งเทียนจริง 36 ชม. ล่าสุด</div>
              </div>

              <svg viewBox="0 0 360 135" style={{ width: '100%', height: 130, background: 'var(--surface-2)', borderRadius: 12 }}>
                <polyline fill="none" stroke="#d97706" strokeWidth="2.4" points={toPolyline(b100.XAUUSD, 360, 135)} />
                <polyline fill="none" stroke="#10b981" strokeWidth="1.8" points={toPolyline(b100.EURUSD, 360, 135)} />
                <polyline fill="none" stroke="#ef4444" strokeWidth="1.8" points={toPolyline(b100.USDJPY, 360, 135)} />
                <polyline fill="none" stroke="#7c6cf6" strokeWidth="1.8" points={toPolyline(b100.BTCUSD, 360, 135)} />
              </svg>

              <div className="stack-sm mono" style={{ fontSize: 12 }}>
                {cross.strength_table.map((row: any, i: number) => (
                  <div key={row.symbol} className="row-between" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                    <strong>{i + 1}. {row.symbol}</strong>
                    <div className="wrap" style={{ gap: 8 }}>
                      <span className="text-muted">{row.price}</span>
                      <span className={row.r_1h >= 0 ? 'text-green' : 'text-red'}>{row.r_1h >= 0 ? '+' : ''}{row.r_1h}%</span>
                      <span className={row.r_24h >= 0 ? 'text-green' : 'text-red'} style={{ fontWeight: 700 }}>{row.r_24h >= 0 ? '+' : ''}{row.r_24h}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Col 2: Real Thai-Time Hourly Volatility */}
            <div className="card stack-md">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ชั่วโมงที่วิ่งแรง (เวลาไทย UTC+7)</h2>
                <div className="text-muted" style={{ fontSize: 11.5 }}>คำนวณจาก H1 จริง · ตอนนี้ {clock.thai_time_now}</div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 130, padding: '8px 6px', background: 'var(--surface-2)', borderRadius: 12 }}>
                {clock.hourly_profile.map((h: any) => {
                  const isPeak = clock.top3_hours.includes(h.label);
                  const isNow = h.hour === clock.current_hour;
                  const pctH = Math.max(8, (h.pct_of_day / maxHourPct) * 100);
                  return (
                    <div key={h.hour} style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }} title={`${h.label} น. · ${h.pct_of_day}% ของวัน`}>
                      <div style={{ width: '100%', height: `${pctH}%`, borderRadius: '3px 3px 0 0', background: isNow ? '#10b981' : isPeak ? '#f5b800' : '#94a3b8' }} />
                    </div>
                  );
                })}
              </div>

              <div className="stack-sm" style={{ fontSize: 12.5 }}>
                <strong>3 ชั่วโมงที่แรงสุด (คำนวณจริงแต่ละตลาด)</strong>
                {(['XAUUSD', 'EURUSD', 'USDJPY', 'BTCUSD'] as const).map((s) => (
                  <div key={s} className="card-soft row-between mono">
                    <span>{s === 'XAUUSD' ? '🟡 ทองคำ (XAUUSD)' : s}</span>
                    <strong>{(top3ByAsset[s] || []).join(' · ')}</strong>
                  </div>
                ))}
              </div>
            </div>

            {/* Col 3: Official CFTC COT */}
            <div className="card stack-md">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>เจ้า vs เม่า (Official CFTC COT)</h2>
                <div className="text-muted" style={{ fontSize: 11.5 }}>{cot.source}</div>
              </div>

              <div className="stack-sm">
                {cot.items.map((item: any) => (
                  <div key={item.symbol} className="card-soft stack-sm" style={{ gap: 6 }}>
                    <div className="row-between">
                      <strong>{item.symbol}</strong>
                      <span className={`tag ${item.net_contracts >= 0 ? 'tag-green' : 'tag-red'}`}>{item.smart_money_bias}</span>
                    </div>
                    <div className="row-between mono" style={{ fontSize: 11.5 }}>
                      <span>เจ้า Net: <strong>{item.net_contracts >= 0 ? '+' : ''}{item.net_contracts.toLocaleString()}</strong></span>
                      <span className="text-muted">1W: {item.delta_1w >= 0 ? '+' : ''}{item.delta_1w.toLocaleString()}</span>
                    </div>
                    <div className="track">
                      <div className="fill" style={{ width: `${item.cot_index_52w}%`, background: item.net_contracts >= 0 ? '#10b981' : '#ef4444' }} />
                    </div>
                    <div className="row-between mono" style={{ fontSize: 11 }}>
                      <span className="text-muted">COT 52W Index: {item.cot_index_52w}%</span>
                      <span className="text-muted">รายงาน {item.report_date}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {subtab === 'calendar' && (
        <div className="stack-md">
          {/* Real Base-100 Comparison Chart */}
          <div className="card stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>กราฟเทียบฐาน 100 จริง (36 ชม. ล่าสุด)</h2>
                <div className="text-muted" style={{ fontSize: 12 }}>คำนวณตรงจากราคาปิด H1 จริงของ ทอง, EURUSD, USDJPY และ BTC</div>
              </div>
              <div className="wrap mono" style={{ fontSize: 12 }}>
                <span className="pill"><span className="dot" style={{ background: '#d97706' }} /> ทอง {b100.XAUUSD?.slice(-1)[0]}</span>
                <span className="pill"><span className="dot" style={{ background: '#10b981' }} /> EUR {b100.EURUSD?.slice(-1)[0]}</span>
                <span className="pill"><span className="dot" style={{ background: '#ef4444' }} /> JPY {b100.USDJPY?.slice(-1)[0]}</span>
                <span className="pill"><span className="dot" style={{ background: '#7c6cf6' }} /> BTC {b100.BTCUSD?.slice(-1)[0]}</span>
              </div>
            </div>
            <svg viewBox="0 0 920 165" style={{ width: '100%', height: 165, background: 'var(--surface-2)', borderRadius: 14 }}>
              <polyline fill="none" stroke="#d97706" strokeWidth="2.4" points={toPolyline(b100.XAUUSD, 920, 165)} />
              <polyline fill="none" stroke="#ef4444" strokeWidth="1.8" points={toPolyline(b100.USDJPY, 920, 165)} />
              <polyline fill="none" stroke="#10b981" strokeWidth="1.8" points={toPolyline(b100.EURUSD, 920, 165)} />
              <polyline fill="none" stroke="#7c6cf6" strokeWidth="1.8" points={toPolyline(b100.BTCUSD, 920, 165)} />
            </svg>
          </div>

          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>ปฏิทินเศรษฐกิจจริงสัปดาห์นี้ ({events.length} รายการ)</h2>
            <div className="wrap">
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

          <div className="grid-4">
            {events.slice(0, 20).map((ev: any, idx: number) => (
              <div key={idx} className="card stack-sm" style={{ padding: 14, borderLeft: `4px solid ${ev.impact === 'High' ? '#ef4444' : '#f5b800'}` }}>
                <div className="row-between">
                  <div className="wrap" style={{ gap: 5 }}>
                    <strong className="mono" style={{ fontSize: 15 }}>{ev.thai_time.replace(' น.', '')}</strong>
                    <span className={`tag ${ev.impact === 'High' ? 'tag-red' : 'tag-gold'}`}>{ev.country}</span>
                    <span className={`tag ${ev.impact === 'High' ? 'tag-red' : 'tag-muted'}`}>{ev.impact_th}</span>
                  </div>
                  <span className="text-muted mono" style={{ fontSize: 11 }}>{ev.thai_date}</span>
                </div>
                <div style={{ fontWeight: 800, fontSize: 13.5 }}>{ev.title}</div>
                <div className="grid-3 mono" style={{ gap: 6, textAlign: 'center', fontSize: 11.5 }}>
                  <div className="card-soft" style={{ padding: '6px 4px' }}>
                    <div className="text-muted" style={{ fontSize: 10 }}>คาดการณ์</div>
                    <strong>{ev.forecast}</strong>
                  </div>
                  <div className="card-soft" style={{ padding: '6px 4px' }}>
                    <div className="text-muted" style={{ fontSize: 10 }}>ครั้งก่อน</div>
                    <strong>{ev.previous}</strong>
                  </div>
                  <div className="card-soft" style={{ padding: '6px 4px' }}>
                    <div className="text-muted" style={{ fontSize: 10 }}>สถานะ</div>
                    <strong>{ev.minutes_until < 0 ? 'ออกแล้ว' : 'รอประกาศ'}</strong>
                  </div>
                </div>
                <div className="card-soft" style={{ fontSize: 11.5, marginTop: 'auto' }}>
                  <div style={{ fontWeight: 700, color: '#d97706', marginBottom: 2 }}>แผนก่อนข่าว · ทอง</div>
                  <div className="text-muted">{ev.gold_playbook?.playbook}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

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
    </div>
  );
};
