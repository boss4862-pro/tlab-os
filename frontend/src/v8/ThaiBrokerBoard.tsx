import React from 'react';
import { Building2, RefreshCw } from 'lucide-react';
import { fmtThb, fmtThbSigned, type ThaiGoldCtx } from './lib/thaiGold';

interface Props {
  ctx: ThaiGoldCtx;
  variant: 'compact' | 'full';
}

function shortTime(raw: string): string {
  if (!raw) return '—';
  const m = raw.match(/(\d{2}:\d{2})/);
  return m ? `${m[1]} น.` : raw.slice(0, 16);
}

export const ThaiBrokerBoard: React.FC<Props> = ({ ctx, variant }) => {
  if (!ctx.brokers.length) return null;

  if (variant === 'compact') {
    return (
      <div className="tb-compact" aria-label="เทียบราคาโบรคทองไทยสด">
        <div className="tb-compact-head">
          <span className="v8-eyebrow">ค่ากลางอ้างอิงโบรคทองไทย 96.5%</span>
          <span className="tb-bench-nums v8-num">
            รับซื้อ <b>{fmtThb(ctx.anchorBuy)}</b> · ขายออก <b className="v8-gold">{fmtThb(ctx.anchorSell)}</b>
            {ctx.basisThb !== 0 && (
              <span className={`v8-badge ${ctx.basisThb > 150 ? 'red' : ctx.basisThb < -100 ? 'green' : ''}`} style={{ marginLeft: 8 }}>
                ต่างจากแฟร์ {fmtThbSigned(ctx.basisThb)} บาท
              </span>
            )}
          </span>
        </div>
        <div className="tb-chips">
          {ctx.brokers.map((b) => (
            <div key={b.id} className={`tb-chip ${b.source_type === 'association' ? 'asso' : ''}`}>
              <span>{b.short}</span>
              <b className="v8-num">{fmtThb(b.buy)} / {fmtThb(b.sell)}</b>
              <small className="v8-num">สเปรด {b.spread}</small>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <section className="v8-card tb-full" aria-label="กระดานราคาโบรคทองไทยสดและค่ากลางอ้างอิง">
      <div className="v8-card-head">
        <div>
          <span className="v8-eyebrow">Live Thai Bullion Broker Benchmark</span>
          <h3><Building2 size={15} className="v8-gold" style={{ verticalAlign: -2, marginRight: 6 }} />กระดานราคาโบรคทองไทยสด &amp; ค่ากลางอ้างอิง 96.5%</h3>
          <p>ดึงราคาจริงจากโบรคทองคำแท่งไทย (ฮั่วเซ่งเฮง · YLG · ออโรร่า) เทียบสมาคมค้าทองคำ รีเฟรชสดทุก 30 วินาที</p>
        </div>
        <span className="v8-badge gold">
          <RefreshCw size={11} /> {ctx.livePolled ? 'อัปเดตสดจากโบรค' : 'ข้อมูลล่าสุด'}
        </span>
      </div>

      <div className="tb-kpis">
        <div className="v8-stat">
          <span>รับซื้อกลางโบรค</span>
          <b className="v8-num">{fmtThb(ctx.anchorBuy)}</b>
          <small>บาท / บาททอง 96.5%</small>
        </div>
        <div className="v8-stat">
          <span>ขายออกกลางโบรค</span>
          <b className="v8-num v8-gold">{fmtThb(ctx.anchorSell)}</b>
          <small>อ้างอิงแปลงแผนทั้งเว็บ</small>
        </div>
        <div className="v8-stat">
          <span>สเปรดกลาง</span>
          <b className="v8-num">{fmtThb(ctx.spread)} บาท</b>
          <small>ส่วนต่างขายออก−รับซื้อ</small>
        </div>
        <div className="v8-stat">
          <span>ต่างจากแฟร์ (Basis)</span>
          <b className={`v8-num ${ctx.basisThb > 150 ? 'down' : ctx.basisThb < -80 ? 'up' : ''}`}>{fmtThbSigned(ctx.basisThb)} บาท</b>
          <small>แฟร์สูตร {fmtThb(ctx.theoreticalFair)}</small>
        </div>
        {ctx.ylg9999 && (
          <div className="v8-stat">
            <span>ทองแท่ง 99.99% (YLG)</span>
            <b className="v8-num">{fmtThb(ctx.ylg9999.sell)}</b>
            <small>รับซื้อ {fmtThb(ctx.ylg9999.buy)}</small>
          </div>
        )}
      </div>

      <div className="v8-table-wrap">
        <table className="v8-table tb-table">
          <thead>
            <tr>
              <th>ผู้ค้าทอง / แหล่งอ้างอิง</th>
              <th className="num">รับซื้อ (บาท)</th>
              <th className="num">ขายออก (บาท)</th>
              <th className="num">สเปรด</th>
              <th className="num">เทียบค่ากลาง</th>
              <th className="num">อัปเดต</th>
            </tr>
          </thead>
          <tbody>
            {ctx.brokers.map((b) => {
              const diff = b.sell - ctx.anchorSell;
              return (
                <tr key={b.id}>
                  <td>
                    <b>{b.name}</b>
                    {b.source_type === 'association' && <span className="v8-badge" style={{ marginLeft: 8 }}>ประกาศทางการ</span>}
                  </td>
                  <td className="num">{fmtThb(b.buy)}</td>
                  <td className="num"><b>{fmtThb(b.sell)}</b></td>
                  <td className="num">{fmtThb(b.spread)}</td>
                  <td className={`num ${diff < 0 ? 'up' : diff > 0 ? 'down' : 'v8-muted'}`}>
                    {diff === 0 ? 'เท่าค่ากลาง' : `${fmtThbSigned(diff)} บาท`}
                  </td>
                  <td className="num v8-muted">{shortTime(b.updated_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
