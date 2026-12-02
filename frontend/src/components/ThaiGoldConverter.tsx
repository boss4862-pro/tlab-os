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
  const spotNow = Number(livePrice || termData?.market?.price || 3600);
  const usdthbLive = Number(Number(liveQuote?.usdthb || termData?.global_macro?.usdthb || 33.95).toFixed(2));
  const thaiGold = liveQuote?.thai_gold ?? termData?.global_macro?.thai_gold;
  const smc = termData?.smc;
  const atr = Number(smc?.atr14 || 20);
  const resistanceSpot = Math.round(Number(smc?.smc?.bsl || spotNow + atr * 1.5));
  const supportSpot = Math.round(Number(smc?.smc?.ssl || spotNow - atr * 1.5));

  const [targetSpot, setTargetSpot] = useState(() => spotNow.toFixed(0));
  const [targetThb, setTargetThb] = useState(() => usdthbLive.toFixed(2));
  const [weightBaht, setWeightBaht] = useState<number>(1);
  const [dirtySpot, setDirtySpot] = useState(false);
  const [dirtyThb, setDirtyThb] = useState(false);

  useEffect(() => {
    if (!dirtySpot && spotNow > 500) setTargetSpot(spotNow.toFixed(0));
  }, [spotNow, dirtySpot]);

  useEffect(() => {
    if (!dirtyThb && usdthbLive > 20) setTargetThb(usdthbLive.toFixed(2));
  }, [usdthbLive, dirtyThb]);

  const thaiCalc = convertSpotToThaiGold(
    parseFloat(targetSpot) || spotNow,
    spotNow,
    parseFloat(targetThb) || usdthbLive,
    usdthbLive,
    thaiGold?.bar_sell
  );

  const totalSell = thaiCalc.projectedSell * weightBaht;
  const totalDelta = thaiCalc.deltaBaht * weightBaht;

  return (
    <div className="card-tint stack-sm">
      <div className="stack-sm" style={{ gap: 6 }}>
        <div>
          <strong style={{ fontSize: 15 }}>เครื่องคำนวณเป้าราคาทองคำแท่งไทย 96.5%</strong>
          <div className="text-muted mono" style={{ fontSize: 11 }}>
            Spot ${spotNow.toFixed(2)} · USD/THB {usdthbLive.toFixed(2)} · พรีเมียมสมาคมฯ {thaiCalc.premium >= 0 ? `+${thaiCalc.premium}` : thaiCalc.premium} บ.
          </div>
        </div>
        <div className="wrap mono" style={{ gap: 5 }}>
          <button
            className="pill"
            style={{ fontSize: 11 }}
            onClick={() => { setDirtySpot(true); setTargetSpot(String(supportSpot)); }}
          >
            แนวรับ ({supportSpot})
          </button>
          <button
            className="pill active"
            style={{ fontSize: 11 }}
            onClick={() => { setDirtySpot(false); setDirtyThb(false); setTargetSpot(spotNow.toFixed(0)); setTargetThb(usdthbLive.toFixed(2)); }}
          >
            ราคาสด ({spotNow.toFixed(0)})
          </button>
          <button
            className="pill"
            style={{ fontSize: 11 }}
            onClick={() => { setDirtySpot(true); setTargetSpot(String(resistanceSpot)); }}
          >
            แนวต้าน ({resistanceSpot})
          </button>
        </div>
      </div>

      {/* Inputs (Clean 2-Column) */}
      <div className="grid-2 mono" style={{ gap: 10 }}>
        <div>
          <label className="text-muted" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>เป้า XAU/USD Spot ($)</label>
          <input
            className="input mono"
            type="number"
            step="5"
            value={targetSpot}
            onChange={(e) => { setDirtySpot(true); setTargetSpot(e.target.value); }}
          />
        </div>
        <div>
          <label className="text-muted" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>สมมติค่าเงิน USD/THB</label>
          <input
            className="input mono"
            type="number"
            step="0.05"
            value={targetThb}
            onChange={(e) => { setDirtyThb(true); setTargetThb(cleanDecimalInput(e.target.value, 2)); }}
          />
        </div>
      </div>

      {/* Baht Weight Selector */}
      <div className="row-between mono" style={{ gap: 6, flexWrap: 'wrap' }}>
        <span className="text-muted" style={{ fontSize: 11 }}>น้ำหนักทองคำแท่ง:</span>
        <div className="wrap" style={{ gap: 4 }}>
          {WEIGHT_PRESETS.map((w) => (
            <button
              key={w}
              className={`pill ${weightBaht === w ? 'active' : ''}`}
              style={{ padding: '3px 9px', fontSize: 11 }}
              onClick={() => setWeightBaht(w)}
            >
              {w} บ.
            </button>
          ))}
        </div>
      </div>

      {/* Results (Clean 2-Column — Zero Cramping!) */}
      <div className="grid-2 mono" style={{ gap: 10 }}>
        <div className="card-soft">
          <div className="text-muted" style={{ fontSize: 10.5 }}>คาดการณ์ขายออก (บาทละ)</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--gold)', marginTop: 2 }}>
            {thaiCalc.projectedSell.toLocaleString()} บ.
          </div>
          <div className={thaiCalc.deltaBaht >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 11, fontWeight: 700 }}>
            {thaiCalc.deltaBaht >= 0 ? `+${thaiCalc.deltaBaht.toLocaleString()}` : thaiCalc.deltaBaht.toLocaleString()} บ./บาททอง
          </div>
        </div>
        <div className="card-soft">
          <div className="text-muted" style={{ fontSize: 10.5 }}>
            {weightBaht > 1 ? `มูลค่ารวม (${weightBaht} บาททอง)` : 'รับซื้อคืน / สูตร $10'}
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>
            {weightBaht > 1 ? `${totalSell.toLocaleString()} บ.` : `${thaiCalc.projectedBuy.toLocaleString()} บ.`}
          </div>
          <div className={weightBaht > 1 ? (totalDelta >= 0 ? 'text-green' : 'text-red') : 'text-muted'} style={{ fontSize: 11 }}>
            {weightBaht > 1
              ? `ส่วนต่าง ${totalDelta >= 0 ? '+' : ''}${totalDelta.toLocaleString()} บ.`
              : `ทุก $10 ≈ ~${thaiCalc.bahtPer10Usd} บ.`}
          </div>
        </div>
      </div>
    </div>
  );
};
