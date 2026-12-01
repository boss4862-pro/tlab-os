import React, { useState } from 'react';
import { convertSpotToThaiGold } from '../tlabAnalytics';

interface Props {
  termData: any;
  livePrice?: number;
  liveQuote?: any;
}

export const ThaiGoldConverter: React.FC<Props> = ({ termData, livePrice, liveQuote }) => {
  const spotNow = Number(livePrice || termData?.market?.price || 3625);
  const usdthbLive = Number(liveQuote?.usdthb || termData?.global_macro?.usdthb || 33.85);
  const thaiGold = liveQuote?.thai_gold ?? termData?.global_macro?.thai_gold;
  const smc = termData?.smc;
  const atr = Number(smc?.atr14 || 20);
  const resistanceSpot = Math.round(Number(smc?.bsl?.[0]?.price || spotNow + atr * 1.5));
  const supportSpot = Math.round(Number(smc?.ssl?.[0]?.price || spotNow - atr * 1.5));

  const [targetSpot, setTargetSpot] = useState(() => spotNow.toFixed(0));
  const [targetThb, setTargetThb] = useState(() => usdthbLive.toFixed(2));

  const thaiCalc = convertSpotToThaiGold(
    parseFloat(targetSpot) || spotNow,
    spotNow,
    parseFloat(targetThb) || usdthbLive,
    usdthbLive,
    thaiGold?.bar_sell
  );

  return (
    <div className="card-tint stack-sm">
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div>
          <strong style={{ fontSize: 15 }}>เครื่องคำนวณเป้าราคาทองคำแท่งไทย 96.5% (แปลง Spot → บาท)</strong>
          <div className="text-muted" style={{ fontSize: 11.5 }}>
            คำนวณจากราคาโลกสด (${spotNow.toFixed(2)}) + ค่าเงินบาท ({usdthbLive}) + ส่วนต่างสมาคมค้าทองคำจริง ({thaiCalc.premium >= 0 ? `+${thaiCalc.premium}` : thaiCalc.premium} บ.)
          </div>
        </div>
        <div className="wrap mono" style={{ gap: 5 }}>
          <button className="pill" style={{ fontSize: 11 }} onClick={() => setTargetSpot(String(supportSpot))}>
            จำลองแตะแนวรับ ({supportSpot})
          </button>
          <button className="pill active" style={{ fontSize: 11 }} onClick={() => setTargetSpot(spotNow.toFixed(0))}>
            ราคาโลกตอนนี้ ({spotNow.toFixed(0)})
          </button>
          <button className="pill" style={{ fontSize: 11 }} onClick={() => setTargetSpot(String(resistanceSpot))}>
            จำลองแตะแนวต้าน ({resistanceSpot})
          </button>
        </div>
      </div>
      <div className="grid-4 mono" style={{ alignItems: 'center' }}>
        <div>
          <div className="text-muted" style={{ fontSize: 10.5 }}>เป้า XAU/USD Spot ($)</div>
          <input className="input mono" type="number" step="5" value={targetSpot} onChange={(e) => setTargetSpot(e.target.value)} />
        </div>
        <div>
          <div className="text-muted" style={{ fontSize: 10.5 }}>สมมติค่าเงิน USD/THB</div>
          <input className="input mono" type="number" step="0.05" value={targetThb} onChange={(e) => setTargetThb(e.target.value)} />
        </div>
        <div className="card-soft">
          <div className="text-muted" style={{ fontSize: 10.5 }}>คาดการณ์ขายออก (บาทละ)</div>
          <strong style={{ fontSize: 17, color: 'var(--gold)' }}>{thaiCalc.projectedSell.toLocaleString()} บ.</strong>
          <div className={thaiCalc.deltaBaht >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 10.5 }}>
            {thaiCalc.deltaBaht >= 0 ? `+${thaiCalc.deltaBaht}` : thaiCalc.deltaBaht} บ. จากราคาสมาคมฯ ตอนนี้
          </div>
        </div>
        <div className="card-soft">
          <div className="text-muted" style={{ fontSize: 10.5 }}>คาดการณ์รับซื้อ / สูตร $10</div>
          <strong style={{ fontSize: 15 }}>{thaiCalc.projectedBuy.toLocaleString()} บ.</strong>
          <div className="text-muted" style={{ fontSize: 10.5 }}>ทุก $10 ≈ ~{thaiCalc.bahtPer10Usd} บ.</div>
        </div>
      </div>
    </div>
  );
};
