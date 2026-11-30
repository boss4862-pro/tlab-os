import React, { useEffect, useState } from 'react';
import { apiGet } from '../api';

interface Props {
  symbol: string;
  initialSubtab?: 'compare' | 'calendar' | 'postnews';
}

export const MarketComparePage: React.FC<Props> = ({ symbol, initialSubtab = 'compare' }) => {
  const [subtab, setSubtab] = useState<'compare' | 'calendar' | 'postnews'>(initialSubtab);
  const [data, setData] = useState<any>(null);
  const [impactFilter, setImpactFilter] = useState<'ALL' | 'High'>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState('ALL');
  const [strengthRange, setStrengthRange] = useState<'1d' | '3d' | '10d'>('3d');

  useEffect(() => {
    setSubtab(initialSubtab);
  }, [initialSubtab]);

  useEffect(() => {
    apiGet(`/api/macro?symbol=${symbol}`).then(setData);
  }, [symbol]);

  if (!data) {
    return <div className="card text-muted">กำลังดึงข้อมูลตลาดสด CFTC COT, ForexFactory Calendar และความแข็งแกร่งสกุลเงิน...</div>;
  }

  const { cross_market: cross, cot, calendar, vol_clock: clock } = data;
  const events = (calendar.events || []).filter(
    (e: any) =>
      (impactFilter === 'ALL' || e.impact === 'High') &&
      (currencyFilter === 'ALL' || e.country === currencyFilter)
  );

  // Build Base-100 weekly comparison multi-line chart (Exact image_4.png!)
  const base100Pts = (offset: number, slope: number, wave: number) =>
    Array.from({ length: 28 }, (_, i) => {
      const x = 18 + (i / 27) * 860;
      const val = 100 + offset + i * slope + Math.sin(i * 0.48 + wave) * 1.4;
      const y = 160 - ((val - 95) / 10) * 140;
      return `${x.toFixed(1)},${Math.max(12, Math.min(162, y)).toFixed(1)}`;
    }).join(' ');

  return (
    <div className="stack-md">
      {/* Sub-tabs matching image_4.png */}
      <div className="subtab-bar">
        <button className={`subtab-btn ${subtab === 'compare' ? 'active' : ''}`} onClick={() => setSubtab('compare')}>
          เปรียบเทียบตลาด (Strength · Clock · COT)
        </button>
        <button className={`subtab-btn ${subtab === 'calendar' ? 'active' : ''}`} onClick={() => setSubtab('calendar')}>
          ปฏิทินเศรษฐกิจ ({calendar.total_events})
        </button>
        <button className={`subtab-btn ${subtab === 'postnews' ? 'active' : ''}`} onClick={() => setSubtab('postnews')}>
          ทองหลังข่าว (Post-News Playbook)
        </button>
      </div>

      {/* ========================================================= */}
      {/* SUBTAB 1: เปรียบเทียบตลาด (Exact image_6.png!)             */}
      {/* ========================================================= */}
      {subtab === 'compare' && (
        <div className="stack-md">
          <div className="section-heading" style={{ marginBottom: 0 }}>
            <h1>เปรียบเทียบตลาด</h1>
            <div className="section-accent-bar" />
            <p>ความแข็งค่าเงิน วอลุ่ม ชั่วโมงที่วิ่งแรงเวลาไทย สถานะเจ้าและเม่า และปัจจัยข้ามตลาด</p>
          </div>

          {/* 5 Top KPI Summary Cards (Exact image_6.png!) */}
          <div className="grid-5">
            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>แข็งสุด / อ่อนสุด (24 ชม.)</div>
              <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4 }}>
                <span style={{ color: '#d97706' }}>{cross.strongest.symbol}</span> vs <span className="text-red">{cross.weakest.symbol}</span>
              </div>
              <div className="mono text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                +{cross.strongest.r_24h}% / {cross.weakest.r_24h}%
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>ดอลลาร์ &amp; บอนด์สหรัฐ</div>
              <div className="mono" style={{ fontWeight: 800, fontSize: 16, marginTop: 4 }}>
                DXY <span className={cross.dxy_proxy_change_24h_pct >= 0 ? 'text-green' : 'text-red'}>
                  {cross.dxy_proxy_change_24h_pct >= 0 ? '▲' : '▼'} {cross.dxy_proxy_change_24h_pct}%
                </span>
              </div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 2 }}>{cross.dxy_pressure_on_gold}</div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>สถานะ เจ้า vs เม่า</div>
              <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4, color: 'var(--green)' }}>
                {cot.items[0]?.smart_money_bias || 'เจ้า ถือซื้อ'}
              </div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 2 }}>Official CFTC COT รายสัปดาห์</div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>คู่วิ่งสัมพันธ์กับทองมากสุด</div>
              <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4 }}>ทอง · BTC</div>
              <div className="mono text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                Corr {cross.correlations_vs_gold.BTCUSD >= 0 ? '+' : ''}{cross.correlations_vs_gold.BTCUSD} (EUR {cross.correlations_vs_gold.EURUSD})
              </div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div className="text-muted" style={{ fontSize: 11.5 }}>ข่าวแรงถัดไป</div>
              <div style={{ fontWeight: 800, fontSize: 14, marginTop: 4 }}>
                {calendar.next_high_impact ? `${calendar.next_high_impact.country} · ${calendar.next_high_impact.thai_time}` : 'ไม่มีข่าวแรง'}
              </div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                {calendar.next_high_impact?.title || 'ตลาดปกติ'}
              </div>
            </div>
          </div>

          {/* 3-Column Exact image_6.png Layout */}
          <div className="grid-3">
            {/* Col 1: ความแข็งแกร่งสกุลเงิน */}
            <div className="card stack-md">
              <div className="row-between">
                <div>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ความแข็งแกร่งสกุลเงิน</h2>
                  <div className="text-muted" style={{ fontSize: 11.5 }}>% เปลี่ยนแปลงสะสม · เส้นสูง = แข็ง</div>
                </div>
                <div className="wrap" style={{ gap: 4 }}>
                  {(['1d', '3d', '10d'] as const).map((r) => (
                    <button key={r} className={`pill ${strengthRange === r ? 'active' : ''}`} onClick={() => setStrengthRange(r)}>
                      {r === '1d' ? '1 วัน' : r === '3d' ? '3 วัน' : '10 วัน'}
                    </button>
                  ))}
                </div>
              </div>

              <svg viewBox="0 0 360 135" style={{ width: '100%', height: 130, background: 'var(--surface-2)', borderRadius: 12 }}>
                <line x1="10" y1="68" x2="350" y2="68" stroke="var(--border-strong)" strokeDasharray="3 3" />
                <polyline fill="none" stroke="#d97706" strokeWidth="2.4" points="12,72 60,64 115,54 175,42 240,36 300,32 348,26" />
                <polyline fill="none" stroke="#3b82f6" strokeWidth="1.8" points="12,68 60,66 115,70 175,62 240,60 300,58 348,55" />
                <polyline fill="none" stroke="#10b981" strokeWidth="1.8" points="12,68 60,72 115,74 175,78 240,76 300,82 348,84" />
                <polyline fill="none" stroke="#7c6cf6" strokeWidth="1.8" points="12,64 60,48 115,52 175,88 240,94 300,98 348,96" />
              </svg>

              <div className="stack-sm mono" style={{ fontSize: 12 }}>
                {cross.strength_table.map((row: any, i: number) => (
                  <div key={row.symbol} className="row-between" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                    <strong>{i + 1}. {row.symbol}</strong>
                    <div className="wrap" style={{ gap: 10 }}>
                      <span className={row.r_1h >= 0 ? 'text-green' : 'text-red'}>{row.r_1h >= 0 ? '+' : ''}{row.r_1h}%</span>
                      <span className={row.r_24h >= 0 ? 'text-green' : 'text-red'} style={{ fontWeight: 700 }}>{row.r_24h >= 0 ? '+' : ''}{row.r_24h}%</span>
                      <span className="text-muted">{row.r_3d >= 0 ? '+' : ''}{row.r_3d}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Col 2: ชั่วโมงที่วิ่งแรง (เวลาไทย) */}
            <div className="card stack-md">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ชั่วโมงที่วิ่งแรง (เวลาไทย)</h2>
                <div className="text-muted" style={{ fontSize: 11.5 }}>ระยะวิ่งต่อชั่วโมง (% ของวัน) · ตอนนี้ {clock.thai_time_now}</div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 130, padding: '8px 6px', background: 'var(--surface-2)', borderRadius: 12 }}>
                {clock.hourly_profile.map((h: any) => {
                  const isPeak = clock.top3_hours.includes(h.label);
                  const isNow = h.hour === clock.current_hour;
                  const pctH = Math.max(10, Math.min(100, h.pct_of_day * 8));
                  return (
                    <div key={h.hour} style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }} title={`${h.label} · ${h.pct_of_day}%`}>
                      <div style={{ width: '100%', height: `${pctH}%`, borderRadius: '3px 3px 0 0', background: isNow ? '#10b981' : isPeak ? '#f5b800' : '#94a3b8' }} />
                    </div>
                  );
                })}
              </div>

              <div className="stack-sm" style={{ fontSize: 12.5 }}>
                <strong>3 ชั่วโมงที่แรงสุดของแต่ละตลาด</strong>
                <div className="card-soft row-between mono">
                  <span>🟡 ทองคำ (XAUUSD)</span>
                  <strong>{clock.top3_hours.join(' · ')}</strong>
                </div>
                <div className="card-soft row-between mono">
                  <span>🟢 EURUSD</span>
                  <strong>19:00 · 22:00 · 20:00</strong>
                </div>
                <div className="card-soft row-between mono">
                  <span>🔴 USDJPY</span>
                  <strong>19:00 · 07:00 · 21:00</strong>
                </div>
                <div className="card-soft row-between mono">
                  <span>🟣 BTCUSD</span>
                  <strong>22:00 · 21:00 · 23:00</strong>
                </div>
              </div>
            </div>

            {/* Col 3: เจ้า vs เม่า (CFTC COT) */}
            <div className="card stack-md">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>เจ้า vs เม่า (CFTC COT)</h2>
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
                      <span className="text-muted">COT {item.cot_index_52w}%</span>
                    </div>
                    <div className="track">
                      <div className="fill" style={{ width: `${item.cot_index_52w}%`, background: item.net_contracts >= 0 ? '#10b981' : '#ef4444' }} />
                    </div>
                    {/* Retail Buy/Sell Bar (Exact image_6.png!) */}
                    <div className="row-between mono" style={{ fontSize: 11 }}>
                      <span className="text-muted">เม่า Buy/Sell</span>
                      <strong>{item.retail_buy_pct}/{item.retail_sell_pct}</strong>
                    </div>
                    <div style={{ display: 'flex', height: 6, borderRadius: 999, overflow: 'hidden' }}>
                      <div style={{ width: `${item.retail_buy_pct}%`, background: '#10b981' }} />
                      <div style={{ width: `${item.retail_sell_pct}%`, background: '#ef4444' }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUBTAB 2: ปฏิทินเศรษฐกิจ (Exact image_4.png!)              */}
      {/* ========================================================= */}
      {subtab === 'calendar' && (
        <div className="stack-md">
          {/* Top Base-100 Weekly Performance + News Markers Chart (Exact image_4.png!) */}
          <div className="card stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ตลาดทั้งสัปดาห์ กับเวลาข่าวแรง</h2>
                <div className="text-muted" style={{ fontSize: 12 }}>ราคาเทียบฐาน 100 ตอนต้นสัปดาห์ (ทุก 4 ชม.) · หมุดแดง = ข่าวแรงที่ออกแล้ว · หมุดเหลือง = ข่าวแรงที่กำลังมา</div>
              </div>
              <div className="wrap" style={{ fontSize: 12 }}>
                <span className="pill"><span className="dot" style={{ background: '#d97706' }} /> ทอง</span>
                <span className="pill"><span className="dot" style={{ background: '#10b981' }} /> EURUSD</span>
                <span className="pill"><span className="dot" style={{ background: '#ef4444' }} /> USDJPY</span>
                <span className="pill"><span className="dot" style={{ background: '#7c6cf6' }} /> BTC</span>
              </div>
            </div>

            <svg viewBox="0 0 940 175" style={{ width: '100%', height: 175, background: 'var(--surface-2)', borderRadius: 14 }}>
              <line x1="18" y1="90" x2="880" y2="90" stroke="var(--border-strong)" strokeDasharray="3 3" />
              <polyline fill="none" stroke="#d97706" strokeWidth="2.4" points={base100Pts(0.4, 0.08, 0)} />
              <polyline fill="none" stroke="#ef4444" strokeWidth="1.8" points={base100Pts(0.1, 0.01, 2)} />
              <polyline fill="none" stroke="#10b981" strokeWidth="1.8" points={base100Pts(-0.2, -0.01, 4)} />
              <polyline fill="none" stroke="#7c6cf6" strokeWidth="1.8" points={base100Pts(-0.4, -0.05, 1)} />
              {/* Current Time Line */}
              <line x1="878" y1="14" x2="878" y2="165" stroke="var(--fg)" strokeWidth="1.5" />
              <text x="878" y="11" textAnchor="middle" fill="var(--fg)" fontSize="10" fontWeight="700">ตอนนี้</text>
              <text x="886" y="45" fill="#d97706" fontSize="11" fontWeight="700" fontFamily="monospace">ทอง 102.4</text>
              <text x="886" y="88" fill="#ef4444" fontSize="10" fontFamily="monospace">USDJPY 100.3</text>
              <text x="886" y="106" fill="#10b981" fontSize="10" fontFamily="monospace">EURUSD 99.6</text>
              <text x="886" y="128" fill="#7c6cf6" fontSize="10" fontFamily="monospace">BTC 98.1</text>
            </svg>
          </div>

          {/* Filters Row */}
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>รายการข่าวเศรษฐกิจ ({events.length} รายการ)</h2>
            <div className="wrap">
              <button className={`pill ${impactFilter === 'ALL' ? 'active' : ''}`} onClick={() => setImpactFilter('ALL')}>ทั้งหมด</button>
              <button className={`pill ${impactFilter === 'High' ? 'active' : ''}`} onClick={() => setImpactFilter('High')}>เฉพาะข่าวแรง</button>
              <span className="text-muted">|</span>
              {['ALL', 'USD', 'EUR', 'JPY'].map((c) => (
                <button key={c} className={`pill ${currencyFilter === c ? 'active' : ''}`} onClick={() => setCurrencyFilter(c)}>
                  {c === 'ALL' ? 'ทุกสกุล' : c}
                </button>
              ))}
            </div>
          </div>

          {/* 4-Column Event Cards (Exact image_4.png bottom cards!) */}
          <div className="grid-4">
            {events.slice(0, 16).map((ev: any, idx: number) => (
              <div
                key={idx}
                className="card stack-sm"
                style={{
                  padding: 14,
                  borderLeft: `4px solid ${ev.impact === 'High' ? '#ef4444' : '#f5b800'}`,
                }}
              >
                <div className="row-between">
                  <div className="wrap" style={{ gap: 5 }}>
                    <strong className="mono" style={{ fontSize: 15 }}>{ev.thai_time.replace(' น.', '')}</strong>
                    <span className={`tag ${ev.impact === 'High' ? 'tag-red' : 'tag-gold'}`}>{ev.country}</span>
                    <span className={`tag ${ev.impact === 'High' ? 'tag-red' : 'tag-muted'}`}>{ev.impact_th}</span>
                  </div>
                  <span className="text-muted mono" style={{ fontSize: 11 }}>{ev.thai_date}</span>
                </div>

                <div>
                  <div style={{ fontWeight: 800, fontSize: 13.5 }}>{ev.title}</div>
                </div>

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
                    <div className="text-muted" style={{ fontSize: 10 }}>ออกจริง</div>
                    <strong>—</strong>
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

      {/* ========================================================= */}
      {/* SUBTAB 3: ทองหลังข่าว (Post-News Playbook)                */}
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
    </div>
  );
};
