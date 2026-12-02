import React, { useMemo, useState } from 'react';
import { DXY_BETA_USD_PER_PCT, SHOCK_PRESETS, readThaiQuote, simulateShock, type ShockInput } from '../lib/thaiGold';
import { fmt2, fmtInt, fmtSigned, num, round } from '../lib/format';
import { usePortfolio } from '../lib/usePortfolio';

interface Props {
  spot?: number;
  usdthb?: number;
  thaiGold?: any;
}

export const ShockSimulator: React.FC<Props> = ({ spot, usdthb, thaiGold }) => {
  const spotN = num(spot, 0);
  const thb = round(usdthb, 2);
  const q = readThaiQuote(thaiGold);
  const [pf] = usePortfolio();
  const [s, setS] = useState<ShockInput>(SHOCK_PRESETS[0].s);
  const [active, setActive] = useState<string>(SHOCK_PRESETS[0].id);

  const r = useMemo(
    () => (spotN > 500 && Number.isFinite(thb) ? simulateShock(spotN, thb, q, s, pf) : null),
    [spotN, thb, q, s, pf]
  );

  if (!r) {
    return (
      <section className="v7-card">
        <div className="eyebrow">What-If News Shock</div>
        <p className="plain">รอราคาทองโลกและค่าเงินบาทสดก่อนจึงจะจำลองได้</p>
      </section>
    );
  }

  const set = (patch: Partial<ShockInput>) => {
    setActive('custom');
    setS((prev) => ({ ...prev, ...patch }));
  };

  return (
    <section className="v7-card shock">
      <header className="liq-head">
        <div>
          <div className="eyebrow">What-If News Shock Simulator</div>
          <h3>ถ้าข่าวคืนนี้ช็อกตลาด ทองไทยและพอร์ตจะเป็นอย่างไร</h3>
        </div>
      </header>

      <div className="chips">
        {SHOCK_PRESETS.map((p) => (
          <button key={p.id} className={`chip ${active === p.id ? 'on' : ''}`} onClick={() => { setActive(p.id); setS(p.s); }} title={p.plain}>
            {p.label}
          </button>
        ))}
      </div>

      <div className="sliders">
        <label>
          <span>ทองโลก XAU/USD <b className="mono">{fmtSigned(s.dXau, 0)} ดอลลาร์</b></span>
          <input type="range" min={-80} max={80} step={5} value={s.dXau} onChange={(e) => set({ dXau: Number(e.target.value) })} />
        </label>
        <label>
          <span>ดัชนีดอลลาร์ DXY <b className="mono">{fmtSigned(s.dDxyPct, 2)}%</b></span>
          <input type="range" min={-1.5} max={1.5} step={0.05} value={s.dDxyPct} onChange={(e) => set({ dDxyPct: round(e.target.value, 2) })} />
        </label>
        <label>
          <span>ค่าเงิน USD/THB <b className="mono">{fmtSigned(s.dUsdthb, 2)} บาท</b></span>
          <input type="range" min={-0.8} max={0.8} step={0.05} value={s.dUsdthb} onChange={(e) => set({ dUsdthb: round(e.target.value, 2) })} />
        </label>
      </div>

      <div className="split-2 results">
        <div className="mini-stat">
          <span>ทองโลกหลังข่าว</span>
          <b className="mono">${fmt2(r.xauAfter)}</b>
        </div>
        <div className="mini-stat">
          <span>USD/THB หลังข่าว</span>
          <b className="mono">{fmt2(r.thbAfter)}</b>
        </div>
        <div className={`mini-stat ${r.thaiMove >= 0 ? 'pos' : 'neg'}`}>
          <span>ทองแท่งไทยขยับ</span>
          <b className="mono">{r.thaiMove === 0 ? 'แทบไม่เปลี่ยน' : `${fmtSigned(r.thaiMove)} บาท`}</b>
        </div>
        <div className="mini-stat">
          <span>ราคารับซื้อหลังข่าว</span>
          <b className="mono">{r.thaiBuyAfter === null ? '—' : fmtInt(r.thaiBuyAfter)}</b>
        </div>
      </div>
      {typeof r.portfolioDelta === 'number' && (
        <div className={`sim-port ${r.portfolioDelta >= 0 ? 'pos' : 'neg'}`}>
          พอร์ตทองแท่ง {fmt2(pf.baht)} บาททอง จะเปลี่ยน <b className="mono">{fmtSigned(r.portfolioDelta)} บาท</b>
          {typeof r.pnlAfter === 'number' && <> · กำไร/ขาดทุนรวมหลังข่าว <b className="mono">{fmtSigned(r.pnlAfter)} บาท</b></>}
        </div>
      )}
      <div className="basis">
        จำลองด้วยสมมติฐาน: ดอลลาร์ +1% กดทองประมาณ {Math.abs(DXY_BETA_USD_PER_PCT)} ดอลลาร์ และสมาคมฯ ปรับราคาครั้งละ 50 บาท เป็นเพียงภาพประกอบการตัดสินใจ ไม่ใช่การคาดการณ์ที่แน่นอน
      </div>
    </section>
  );
};
