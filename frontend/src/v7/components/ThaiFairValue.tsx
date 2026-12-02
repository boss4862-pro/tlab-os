import React, { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { computeFairValue, readThaiQuote, simulatePortfolio, type FairValue } from '../lib/thaiGold';
import { cleanDecimalInput, fmt2, fmtInt, fmtSigned, num, round } from '../lib/format';
import { usePortfolio } from '../lib/usePortfolio';

interface Props {
  spot?: number;
  usdthb?: number;
  thaiGold?: any;
  /** Hero = one focal number only; full = adds predictor details + portfolio simulator. */
  variant: 'hero' | 'full';
}

export function useFairValue(spot?: number, usdthb?: number, thaiGold?: any): { fv: FairValue | null; thb: number; spotN: number } {
  const spotN = num(spot);
  const thb = round(usdthb, 2);
  const q = readThaiQuote(thaiGold);
  const fv = useMemo(
    () => (q && Number.isFinite(spotN) && spotN > 500 && Number.isFinite(thb) && thb > 20 ? computeFairValue(spotN, thb, q) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spotN, thb, q?.sell, q?.buy]
  );
  return { fv, thb, spotN };
}

const DirIcon = ({ d }: { d: FairValue['direction'] }) =>
  d === 'UP' ? <ArrowUpRight size={18} /> : d === 'DOWN' ? <ArrowDownRight size={18} /> : <Minus size={18} />;

export const ThaiFairValue: React.FC<Props> = ({ spot, usdthb, thaiGold, variant }) => {
  const { fv, thb, spotN } = useFairValue(spot, usdthb, thaiGold);
  const q = readThaiQuote(thaiGold);
  const [pf, setPf] = usePortfolio();
  const [baht, setBaht] = useState(String(pf.baht));
  const [cost, setCost] = useState(String(pf.costPerBaht));

  if (!fv || !q) {
    return (
      <section className="v7-card hero-card">
        <div className="eyebrow">ทองแท่ง 96.5%</div>
        <p className="plain">กำลังรอราคาทองโลกและราคาสมาคมฯ ล่าสุด...</p>
      </section>
    );
  }

  const tone = fv.verdict === 'AT_FAIR' ? 'muted' : fv.verdict === 'ABOVE_FAIR' ? 'red' : 'green';
  const sim = simulatePortfolio({ baht: num(baht, 0), costPerBaht: num(cost, 0) || 1 }, q, fv.predictedMove);

  return (
    <section className={`v7-card hero-card fair tone-${tone}`}>
      <header className="liq-head">
        <div>
          <div className="eyebrow">ราคาแฟร์ทองแท่ง 96.5% ตอนนี้</div>
          <h3 className="sr-only">ราคาแฟร์เทียบสมาคมฯ</h3>
        </div>
        <span className="data-badge">ประมาณการ</span>
      </header>

      <div className="fair-main">
        <div className="fair-big mono">{fmtInt(fv.fairSell)}<small> บาท</small></div>
        <div className="fair-vs">
          <span>ประกาศสมาคมฯ ล่าสุด</span>
          <b className="mono">{fmtInt(q.sell)}</b>
          <span className={`gap-chip tone-${tone}`}>
            {fv.verdict === 'AT_FAIR' ? 'ใกล้เคียงแฟร์' : `${fmtSigned(-fv.gap)} บาท`}
          </span>
        </div>
      </div>
      <p className="plain strong">{fv.verdictPlain}</p>

      <div className={`predict dir-${fv.direction.toLowerCase()}`}>
        <DirIcon d={fv.direction} />
        <div>
          <b>{fv.predictionPlain}</b>
          <div className="muted small">คำนวณจากทองโลก ${fmt2(spotN)} และค่าเงิน {fmt2(thb)} บาท/ดอลลาร์ · สมาคมฯ ปรับครั้งละ 50 บาท</div>
        </div>
      </div>

      {variant === 'full' && (
        <>
          <div className="split-2">
            <div className="mini-stat"><span>ราคาแฟร์ (รับซื้อ)</span><b className="mono">{fmtInt(fv.fairBuy)}</b></div>
            <div className="mini-stat"><span>สมาคมฯ รับซื้อ</span><b className="mono">{fmtInt(q.buy)}</b></div>
            <div className="mini-stat"><span>ทองโลก</span><b className="mono">${fmt2(spotN)}</b></div>
            <div className="mini-stat"><span>ค่าเงินบาท</span><b className="mono">{fmt2(thb)}</b></div>
          </div>
          <div className="sub-card">
            <div className="eyebrow">จำลองพอร์ตทองแท่งของคุณ</div>
            <div className="split-2 inputs">
              <label>
                <span>ถืออยู่ (บาททอง)</span>
                <input
                  className="input mono"
                  inputMode="decimal"
                  value={baht}
                  onChange={(e) => {
                    const v = cleanDecimalInput(e.target.value, 2);
                    setBaht(v);
                    if (Number.isFinite(num(v))) setPf({ baht: num(v) });
                  }}
                />
              </label>
              <label>
                <span>ต้นทุนต่อบาททอง (บาท)</span>
                <input
                  className="input mono"
                  inputMode="decimal"
                  value={cost}
                  onChange={(e) => {
                    const v = cleanDecimalInput(e.target.value, 2);
                    setCost(v);
                    if (Number.isFinite(num(v)) && num(v) > 0) setPf({ costPerBaht: num(v) });
                  }}
                />
              </label>
            </div>
            <div className="split-2">
              <div className="mini-stat">
                <span>มูลค่าขายคืนตอนนี้</span>
                <b className="mono">{fmtInt(sim.valueNow)} บาท</b>
              </div>
              <div className={`mini-stat ${sim.pnlNow >= 0 ? 'pos' : 'neg'}`}>
                <span>กำไร/ขาดทุนตอนนี้</span>
                <b className="mono">{fmtSigned(sim.pnlNow)} บาท ({fmtSigned(sim.pnlPctNow, 1)}%)</b>
              </div>
              <div className="mini-stat">
                <span>ถ้าสมาคมฯ ปรับตามที่คาด</span>
                <b className="mono">{fmtInt(sim.valueNext)} บาท</b>
              </div>
              <div className="mini-stat">
                <span>ต้องให้ราคารับซื้อถึง (คืนทุน)</span>
                <b className="mono">{fmtInt(sim.breakevenBuy)}</b>
                <small className="muted">{sim.gapToBreakeven > 0 ? `ห่างอีก ${fmtInt(sim.gapToBreakeven)} บาท` : 'เลยจุดคืนทุนแล้ว'}</small>
              </div>
            </div>
          </div>
          <div className="basis">
            ราคาแฟร์คำนวณจากสูตรทองโลก × ค่าเงินบาท × 0.47295 + ส่วนต่างปกติของสมาคมฯ (ประมาณ) ไม่ใช่ราคาทางการและไม่ใช่คำแนะนำการลงทุน
          </div>
        </>
      )}
    </section>
  );
};
