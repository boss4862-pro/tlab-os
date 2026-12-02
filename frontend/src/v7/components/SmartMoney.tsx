import React from 'react';
import { useFeed, type SmartMoneyPayload } from '../data';
import { fmtInt, fmtSigned } from '../lib/format';

interface Pt {
  date: string;
  v: number;
}

function Bars({ pts, color, label }: { pts: Pt[]; color: string; label: string }) {
  const W = 320;
  const H = 96;
  const pad = 6;
  const vals = pts.map((p) => p.v);
  const max = Math.max(0, ...vals);
  const min = Math.min(0, ...vals);
  const span = Math.max(1, max - min);
  const y = (v: number) => pad + ((max - v) / span) * (H - pad * 2);
  const zero = y(0);
  const bw = (W - pad * 2) / Math.max(1, pts.length);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="cot-svg" role="img" aria-label={label}>
      <line x1={pad} x2={W - pad} y1={zero} y2={zero} className="cot-zero" />
      {pts.map((p, i) => {
        const top = Math.min(y(p.v), zero);
        const h = Math.max(1.5, Math.abs(y(p.v) - zero));
        return <rect key={p.date} x={pad + i * bw + bw * 0.18} y={top} width={bw * 0.64} height={h} rx={1.5} fill={color} opacity={i === pts.length - 1 ? 1 : 0.55} />;
      })}
    </svg>
  );
}

export const SmartMoney: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { data, loading } = useFeed<SmartMoneyPayload>('/api/smart-money', 'smart_money.json', 30 * 60_000);
  if (!data || !data.series?.length) {
    return (
      <section className="v7-card">
        <div className="eyebrow">Smart Money Positioning</div>
        <p className="plain">{loading ? 'กำลังโหลดสถานะรายใหญ่...' : 'ยังโหลดข้อมูลสถานะรายใหญ่ไม่ได้ ระบบจะลองใหม่อัตโนมัติ'}</p>
      </section>
    );
  }
  const s = data.summary;
  const funds = data.series.map((r) => ({ date: r.date, v: r.funds_net }));
  const comm = data.series.map((r) => ({ date: r.date, v: r.commercial_net }));
  const first = data.series[0]?.date;
  const last = data.series[data.series.length - 1]?.date;
  return (
    <section className="v7-card cot">
      <header className="liq-head">
        <div>
          <div className="eyebrow">Smart Money Positioning · รายสัปดาห์</div>
          <h3>สรุปสถานะรายใหญ่</h3>
        </div>
        <span className="data-badge">{last}</span>
      </header>

      <div className={`cot-grid ${compact ? 'is-compact' : ''}`}>
        <div className="cot-panel">
          <div className="cot-title"><i style={{ background: 'var(--c-funds)' }} />กองทุน (Managed Money)</div>
          <div className="cot-num mono">{s ? fmtInt(s.funds_net) : '—'} <small>สัญญาสุทธิ</small></div>
          <Bars pts={funds} color="var(--c-funds)" label="สถานะสุทธิกองทุนรายสัปดาห์" />
          {s && <p className="plain">{s.funds_trend_th} ({fmtSigned(s.funds_4w_change)} ใน 4 สัปดาห์)</p>}
        </div>
        <div className="cot-panel">
          <div className="cot-title"><i style={{ background: 'var(--c-comm)' }} />ผู้ผลิต/รายใหญ่ (Commercials)</div>
          <div className="cot-num mono">{s ? fmtInt(s.commercial_net) : '—'} <small>สัญญาสุทธิ</small></div>
          <Bars pts={comm} color="var(--c-comm)" label="สถานะสุทธิผู้ผลิตรายสัปดาห์" />
          {s && <p className="plain">{s.commercial_trend_th} ({fmtSigned(s.commercial_4w_change)} ใน 4 สัปดาห์)</p>}
        </div>
      </div>
      {!compact && (
        <p className="callout">
          วิธีอ่านแบบคนทั่วไป: กองทุนคือฝั่งที่เก็งกำไรตามแนวโน้ม ส่วนผู้ผลิต/รายใหญ่คือฝั่งป้องกันความเสี่ยงที่มักทำตรงข้าม ถ้ากองทุนสะสมฝั่งซื้อต่อเนื่องหลายสัปดาห์แปลว่าแรงหนุนยังอยู่ แต่ถ้าเริ่มทยอยลดต่อเนื่อง ระวังแรงหนุนอ่อนลง
        </p>
      )}
      <div className="basis">แหล่งข้อมูล: {data.source} · ช่วง {first} ถึง {last} · รายงานออกสัปดาห์ละครั้ง ไม่ใช่เรียลไทม์</div>
    </section>
  );
};
