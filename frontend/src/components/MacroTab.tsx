import React, { useEffect, useState } from 'react';
import { apiGet } from '../api';

interface Props {
  symbol: string;
}

export const MacroTab: React.FC<Props> = ({ symbol }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [impactFilter, setImpactFilter] = useState<'ALL' | 'High'>('ALL');
  const [selectedPb, setSelectedPb] = useState(0);

  useEffect(() => {
    setLoading(true);
    apiGet(`/api/macro?symbol=${symbol}`)
      .then(setData)
      .finally(() => setLoading(false));
  }, [symbol]);

  if (loading || !data) {
    return <div className="card text-muted">กำลังดึงข้อมูล CFTC COT, ForexFactory Calendar และความแข็งแกร่งตลาดสด...</div>;
  }

  const { cross_market: cross, cot, calendar, vol_clock: clock } = data;
  const maxPct = Math.max(1, ...clock.hourly_profile.map((h: any) => h.pct_of_day));
  const events = (calendar.events || []).filter((e: any) => impactFilter === 'ALL' || e.impact === 'High');
  const playbooks = calendar.playbooks || [];
  const activePb = playbooks[selectedPb] || playbooks[0];

  return (
    <div className="stack-md">
      {/* Cross-Market KPI Row */}
      <div className="grid-4">
        <div className="card">
          <div className="text-muted" style={{ fontSize: 12 }}>แข็งสุด / อ่อนสุด (24 ชม.)</div>
          <div style={{ fontWeight: 700, fontSize: 16, marginTop: 4 }}>
            <span className="text-green">{cross.strongest.symbol}</span>
            <span className="text-muted"> vs </span>
            <span className="text-red">{cross.weakest.symbol}</span>
          </div>
          <div className="mono text-muted" style={{ fontSize: 12, marginTop: 2 }}>
            {cross.strongest.r_24h > 0 ? '+' : ''}{cross.strongest.r_24h}% / {cross.weakest.r_24h}%
          </div>
        </div>

        <div className="card">
          <div className="text-muted" style={{ fontSize: 12 }}>แรงกดดัน DXY Proxy (24 ชม.)</div>
          <div className={`mono ${cross.dxy_proxy_change_24h_pct > 0 ? 'text-red' : 'text-green'}`} style={{ fontWeight: 700, fontSize: 16, marginTop: 4 }}>
            DXY {cross.dxy_proxy_change_24h_pct >= 0 ? '+' : ''}{cross.dxy_proxy_change_24h_pct}%
          </div>
          <div className="text-muted" style={{ fontSize: 12, marginTop: 2 }}>{cross.dxy_pressure_on_gold}</div>
        </div>

        <div className="card">
          <div className="text-muted" style={{ fontSize: 12 }}>Gold Correlation (48 ชม.)</div>
          <div className="mono" style={{ fontWeight: 700, fontSize: 14, marginTop: 6 }}>
            BTC {cross.correlations_vs_gold.BTCUSD} · EUR {cross.correlations_vs_gold.EURUSD}
          </div>
          <div className="text-muted" style={{ fontSize: 12, marginTop: 2 }}>USDJPY Corr: {cross.correlations_vs_gold.USDJPY}</div>
        </div>

        <div className="card">
          <div className="text-muted" style={{ fontSize: 12 }}>ข่าวแรงถัดไป (ForexFactory Live)</div>
          <div style={{ fontWeight: 700, fontSize: 14, marginTop: 4 }}>
            {calendar.next_high_impact ? `${calendar.next_high_impact.country} · ${calendar.next_high_impact.title}` : 'ไม่มีข่าวแรงใกล้เคียง'}
          </div>
          <div className="mono text-gold" style={{ fontSize: 12, marginTop: 2 }}>
            {calendar.next_high_impact ? `${calendar.next_high_impact.thai_date} ${calendar.next_high_impact.thai_time}` : '—'}
          </div>
        </div>
      </div>

      {/* Thai-Time Volatility Clock + CFTC COT */}
      <div className="grid-2">
        <div className="card stack-md">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">ชั่วโมงที่วิ่งแรง (เวลาไทย UTC+7 · {symbol})</h2>
              <p className="card-desc">
                Top 3 ชั่วโมงทอง: <strong className="text-gold mono">{clock.top3_hours.join(' · ')}</strong> · ตอนนี้ {clock.thai_time_now} ({clock.current_session})
              </p>
            </div>
            <span className="badge badge-gold mono">{clock.volatility_ratio_pct}% ของค่าเฉลี่ย</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 150, paddingTop: 12 }}>
            {clock.hourly_profile.map((h: any) => {
              const isNow = h.hour === clock.current_hour;
              const isPeak = clock.top3_hours.includes(h.label);
              const pctH = Math.max(8, (h.pct_of_day / maxPct) * 100);
              return (
                <div
                  key={h.hour}
                  title={`${h.label} น. · ${h.pct_of_day}% ของวัน · เฉลี่ย ${h.avg_range}`}
                  style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}
                >
                  <div
                    style={{
                      width: '100%',
                      height: `${pctH}%`,
                      borderRadius: '4px 4px 0 0',
                      background: isNow ? 'var(--green)' : (isPeak ? 'var(--gold)' : 'var(--blue)'),
                      opacity: isNow || isPeak ? 1 : 0.45,
                    }}
                  />
                  {h.hour % 4 === 0 && (
                    <span className="mono text-muted" style={{ fontSize: 10 }}>{h.hour}</span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Multi-TF Cross Strength Table */}
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table mono">
              <thead>
                <tr>
                  <th>สินทรัพย์</th>
                  <th>ราคาสด</th>
                  <th>1 ชม.</th>
                  <th>4 ชม.</th>
                  <th>24 ชม.</th>
                  <th>3 วัน</th>
                </tr>
              </thead>
              <tbody>
                {cross.strength_table.map((r: any) => (
                  <tr key={r.symbol}>
                    <td style={{ fontWeight: 700 }}>{r.symbol}</td>
                    <td>{r.price}</td>
                    <td className={r.r_1h >= 0 ? 'text-green' : 'text-red'}>{r.r_1h >= 0 ? '+' : ''}{r.r_1h}%</td>
                    <td className={r.r_4h >= 0 ? 'text-green' : 'text-red'}>{r.r_4h >= 0 ? '+' : ''}{r.r_4h}%</td>
                    <td className={r.r_24h >= 0 ? 'text-green' : 'text-red'} style={{ fontWeight: 700 }}>{r.r_24h >= 0 ? '+' : ''}{r.r_24h}%</td>
                    <td className={r.r_3d >= 0 ? 'text-green' : 'text-red'}>{r.r_3d >= 0 ? '+' : ''}{r.r_3d}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* CFTC COT Smart Money vs Retail */}
        <div className="card stack-md">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">เจ้า vs เม่า (Official CFTC COT Live)</h2>
              <p className="card-desc">แหล่งข้อมูล: {cot.source}</p>
            </div>
          </div>

          <div className="stack-sm">
            {cot.items.map((item: any) => (
              <div key={item.symbol} className="card-subtle stack-sm">
                <div className="row-between">
                  <strong>{item.label}</strong>
                  <span className={`badge ${item.net_contracts >= 0 ? 'badge-green' : 'badge-red'}`}>
                    {item.smart_money_bias}
                  </span>
                </div>
                <div className="row-between mono" style={{ fontSize: 12 }}>
                  <span>Net: <strong>{item.net_contracts >= 0 ? '+' : ''}{item.net_contracts.toLocaleString()}</strong></span>
                  <span className="text-muted">1W: {item.delta_1w >= 0 ? '+' : ''}{item.delta_1w.toLocaleString()}</span>
                  <span>COT Index: <strong className="text-gold">{item.cot_index_52w}%</strong></span>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${item.cot_index_52w}%`,
                      background: item.net_contracts >= 0 ? 'var(--green)' : 'var(--red)',
                    }}
                  />
                </div>
                <div className="row-between" style={{ fontSize: 12 }}>
                  <span className="text-muted">รายย่อย Buy {item.retail_buy_pct}% / Sell {item.retail_sell_pct}%</span>
                  <span className="text-gold">{item.divergence_signal}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Gold Post-News Playbook */}
      {activePb && (
        <div className="card stack-md">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">Gold Post-News Historical Playbook (24 ครั้งล่าสุด)</h2>
              <p className="card-desc">สถิติระยะวิ่งจริงและโอกาสหลอกกิน SL (Whipsaw) ก่อน-หลังข่าวแรง</p>
            </div>
            <div className="wrap-gap">
              {playbooks.map((pb: any, idx: number) => (
                <button
                  key={pb.keyword}
                  className={`btn btn-sm ${selectedPb === idx ? 'btn-primary' : ''}`}
                  onClick={() => setSelectedPb(idx)}
                >
                  {pb.keyword}
                </button>
              ))}
            </div>
          </div>

          <div className="grid-4">
            <div className="card-subtle">
              <div className="text-muted" style={{ fontSize: 12 }}>วิ่งเฉลี่ย 15 นาทีแรก</div>
              <div className="mono text-gold" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>±{activePb.avg_spike_15m_pips} pips</div>
            </div>
            <div className="card-subtle">
              <div className="text-muted" style={{ fontSize: 12 }}>วิ่งเฉลี่ย 60 นาที</div>
              <div className="mono" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>±{activePb.avg_spike_60m_pips} pips</div>
            </div>
            <div className="card-subtle">
              <div className="text-muted" style={{ fontSize: 12 }}>โอกาส Whipsaw หลอกกิน SL</div>
              <div className="mono text-red" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{activePb.whipsaw_prob_pct}%</div>
            </div>
            <div className="card-subtle">
              <div className="text-muted" style={{ fontSize: 12 }}>แผนรับมือ TLaB Playbook</div>
              <div style={{ fontSize: 12, marginTop: 4 }}>{activePb.playbook}</div>
            </div>
          </div>
        </div>
      )}

      {/* Live Economic Calendar Table */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">ปฏิทินเศรษฐกิจสัปดาห์นี้ (เวลาไทย · {calendar.source})</h2>
            <p className="card-desc">ทั้งหมด {calendar.total_events} รายการ · ข่าวแรง {calendar.high_impact_count} รายการ</p>
          </div>
          <div className="wrap-gap">
            <button className={`btn btn-sm ${impactFilter === 'ALL' ? 'btn-primary' : ''}`} onClick={() => setImpactFilter('ALL')}>ทั้งหมด</button>
            <button className={`btn btn-sm ${impactFilter === 'High' ? 'btn-primary' : ''}`} onClick={() => setImpactFilter('High')}>เฉพาะข่าวแรง</button>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>วัน/เวลาไทย</th>
                <th>สกุล</th>
                <th>ระดับ</th>
                <th>เหตุการณ์</th>
                <th>คาดการณ์</th>
                <th>ครั้งก่อน</th>
                <th>Gold Playbook</th>
              </tr>
            </thead>
            <tbody>
              {events.slice(0, 18).map((ev: any, idx: number) => (
                <tr key={idx}>
                  <td className="mono" style={{ whiteSpace: 'nowrap' }}>{ev.thai_date} · {ev.thai_time}</td>
                  <td className="mono" style={{ fontWeight: 700 }}>{ev.country}</td>
                  <td>
                    <span className={`badge ${ev.impact === 'High' ? 'badge-red' : 'badge-gold'}`}>{ev.impact_th}</span>
                  </td>
                  <td style={{ fontWeight: 600 }}>{ev.title}</td>
                  <td className="mono">{ev.forecast}</td>
                  <td className="mono text-muted">{ev.previous}</td>
                  <td className="text-muted" style={{ maxWidth: 320 }}>{ev.gold_playbook?.playbook}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
