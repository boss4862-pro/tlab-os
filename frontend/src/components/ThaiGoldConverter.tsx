import React, { useEffect, useState } from 'react';
import { cleanDecimalInput } from '../v7/lib/format';
import { convertSpotToThaiGold } from '../tlabAnalytics';

interface Props {
  termData: any;
  livePrice?: number;
  liveQuote?: any;
}

const WEIGHT_PRESETS = [1, 5, 10, 20, 50];

export const ThaiGoldConverter: React.FC<Props> = ({ termData, livePrice, liveQuote }) => {
  const spotNow = Number(livePrice || termData?.market?.price) || 0;
  const usdthbLive = Number(Number(liveQuote?.usdthb || termData?.global_macro?.usdthb || 0).toFixed(2));
  const thaiGold = liveQuote?.thai_gold ?? termData?.global_macro?.thai_gold;
  const stale = Boolean(liveQuote ? liveQuote.stale : termData?.market?.stale);
  const asOf = String(liveQuote?.as_of || termData?.market?.as_of || '');
  const resistanceSpot = Math.round(Number(termData?.smc?.smc?.bsl) || 0);
  const supportSpot = Math.round(Number(termData?.smc?.smc?.ssl) || 0);

  const [targetSpot, setTargetSpot] = useState(() => (spotNow ? spotNow.toFixed(0) : ''));
  const [targetThb, setTargetThb] = useState(() => (usdthbLive ? usdthbLive.toFixed(2) : ''));
  const [weightBaht, setWeightBaht] = useState<number>(1);
  const [dirtySpot, setDirtySpot] = useState(false);
  const [dirtyThb, setDirtyThb] = useState(false);

  useEffect(() => {
    if (!dirtySpot && spotNow > 500) setTargetSpot(spotNow.toFixed(0));
  }, [spotNow, dirtySpot]);

  useEffect(() => {
    if (!dirtyThb && usdthbLive > 20) setTargetThb(usdthbLive.toFixed(2));
  }, [usdthbLive, dirtyThb]);

  if (!spotNow || !usdthbLive) {
    return (
      <div className="card-tint stack-sm">
        <strong style={{ fontSize: 15 }}>เครื่องคำนวณเป้าราคาทองคำแท่งไทย 96.5%</strong>
        <div className="text-muted" style={{ fontSize: 12.5 }}>ไม่มีข้อมูลราคาทองโลกหรือค่าเงินบาทล่าสุด จึงยังไม่คำนวณ ระบบจะลองใหม่อัตโนมัติ</div>
      </div>
    );
  }

  const thaiCalc = convertSpotToThaiGold(
    parseFloat(targetSpot) || spotNow,
    spotNow,
    parseFloat(targetThb) || usdthbLive,
    usdthbLive,
    thaiGold?.bar_sell,
    thaiGold?.bar_buy
  );

  const totalSell = thaiCalc.projectedSell * weightBaht;
  const delta = thaiCalc.deltaBaht;

  return (
    <div className="card-tint stack-sm">
      <div className="stack-sm" style={{ gap: 6 }}>
        <div>
          <strong style={{ fontSize: 15 }}>เครื่องคำนวณเป้าราคาทองคำแท่งไทย 96.5%</strong>
          <div className="text-muted mono" style={{ fontSize: 11 }}>
            Spot ${spotNow.toFixed(2)} · USD/THB {usdthbLive.toFixed(2)} ·{' '}
            {thaiCalc.premium === null ? 'สูตรล้วน ยังไม่รวมพรีเมียมสมาคมฯ' : `พรีเมียมสมาคมฯ ${thaiCalc.premium >= 0 ? '+' : ''}${thaiCalc.premium} บ.`}
          </div>
          {stale && <div className="warn-line" style={{ fontSize: 11 }}>ข้อมูล ณ {asOf || 'รอบก่อน'} ไม่ใช่ราคาสด</div>}
        </div>
        <div className="wrap mono" style={{ gap: 5 }}>
          {supportSpot > 0 && (
            <button className="pill" style={{ fontSize: 11 }} onClick={() => { setDirtySpot(true); setTargetSpot(String(supportSpot)); }}>
              แนวรับ ({supportSpot})
            </button>
          )}
          <button
            className="pill active"
            style={{ fontSize: 11 }}
            onClick={() => { setDirtySpot(false); setDirtyThb(false); setTargetSpot(spotNow.toFixed(0)); setTargetThb(usdthbLive.toFixed(2)); }}
          >
            ราคาล่าสุด ({spotNow.toFixed(0)})
          </button>
          {resistanceSpot > 0 && (
            <button className="pill" style={{ fontSize: 11 }} onClick={() => { setDirtySpot(true); setTargetSpot(String(resistanceSpot)); }}>
              แนวต้าน ({resistanceSpot})
            </button>
          )}
        </div>
      </div>

      {/* Inputs (Clean 2-Column) */}
      <div className="grid-2 mono" style={{ gap: 10 }}>
        <div>
          <label className="text-muted" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>เป้า XAU/USD Spot ($)</label>
          <input className="input mono" type="number" step="5" value={targetSpot} onChange={(e) => { setDirtySpot(true); setTargetSpot(e.target.value); }} />
        </div>
        <div>
          <label className="text-muted" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>สมมติค่าเงิน USD/THB</label>
          <input className="input mono" type="number" step="0.05" value={targetThb} onChange={(e) => { setDirtyThb(true); setTargetThb(cleanDecimalInput(e.target.value, 2)); }} />
        </div>
      </div>

      {/* Baht Weight Selector */}
      <div className="row-between mono" style={{ gap: 6, flexWrap: 'wrap' }}>
        <span className="text-muted" style={{ fontSize: 11 }}>น้ำหนักทองคำแท่ง:</span>
        <div className="wrap" style={{ gap: 4 }}>
          {WEIGHT_PRESETS.map((w) => (
            <button key={w} className={`pill ${weightBaht === w ? 'active' : ''}`} style={{ padding: '3px 9px', fontSize: 11 }} onClick={() => setWeightBaht(w)}>
              {w} บ.
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      <div className="grid-2 mono" style={{ gap: 10 }}>
        <div className="card-soft">
          <div className="text-muted" style={{ fontSize: 10.5 }}>คาดการณ์ขายออก (บาทละ)</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--gold)', marginTop: 2 }}>{thaiCalc.projectedSell.toLocaleString()} บ.</div>
          {delta !== null && (
            <div className={delta >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 11, fontWeight: 700 }}>
              {delta >= 0 ? '+' : ''}{delta.toLocaleString()} บ./บาททอง
            </div>
          )}
        </div>
        <div className="card-soft">
          <div className="text-muted" style={{ fontSize: 10.5 }}>{weightBaht > 1 ? `มูลค่ารวม (${weightBaht} บาททอง)` : 'รับซื้อคืน / สูตร $10'}</div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>
            {weightBaht > 1 ? `${totalSell.toLocaleString()} บ.` : thaiCalc.projectedBuy === null ? '—' : `${thaiCalc.projectedBuy.toLocaleString()} บ.`}
          </div>
          {weightBaht > 1 && delta !== null ? (
            <div className={delta >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 11 }}>
              ส่วนต่าง {delta >= 0 ? '+' : ''}{(delta * weightBaht).toLocaleString()} บ.
            </div>
          ) : (
            <div className="text-muted" style={{ fontSize: 11 }}>ทุก $10 ≈ ~{thaiCalc.bahtPer10Usd} บ.</div>
          )}
        </div>
      </div>
    </div>
  );
};
