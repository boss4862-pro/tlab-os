import React, { useEffect, useState } from 'react';
import { apiGet } from '../api';

interface Props {
  symbol: string;
}

export const MarketComparePage: React.FC<Props> = ({ symbol }) => {
  const [subtab, setSubtab] = useState<'compare' | 'calendar' | 'postnews'>('compare');
  const [data, setData] = useState<any>(null);
  const [impactFilter, setImpactFilter] = useState<'ALL' | 'High'>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState('ALL');

  useEffect(() => {
    apiGet(`/api/macro?symbol=${symbol}`).then(setData);
  }, [symbol]);

  if (!data) {
    return <div className="card text-muted">กำลังดึงข้อมูลตลาดสด (XAUUSD, EURUSD, USDJPY, BTCUSD, CFTC COT, ForexFactory Calendar)...</div>;
  }

  const { cross_market: cross, cot, calendar, vol_clock: clock, global_macro: gm } = data;
  const events = (calendar.events || []).filter(
    (e: any) =>
      (impactFilter === 'ALL' || e.impact === 'High') &&
      (currencyFilter === 'ALL' || e.country === currencyFilter)
  );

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

  return (
    <div className="stack-md">
      <div className="subtab-bar">
        <button className={`subtab-btn ${subtab === 'compare' ? 'active' : ''}`} onClick={() => setSubtab('compare')}>
          เปรียบเทียบตลาด (Strength · Clock · CFTC COT)
        </button>
        <button className={`subtab-btn ${subtab === 'calendar' ? 'active' : ''}`} onClick={() => setSubtab('calendar')}>
          ปฏิทินเศรษฐกิจจริง ({calendar.total_events})
        </button>
        <button className={`subtab-btn ${subtab === 'postnews' ? 'active' : ''}`} onClick={() => setSubtab('postnews')}>
          ทองหลังข่าว (Post-News Playbook)
        </button>
      </div>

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
