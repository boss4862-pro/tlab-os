import React, { useMemo, useState } from 'react';
import { ArrowUpDown, ArrowRight, Coins, Sparkles } from 'lucide-react';
import { fmt2, fmtInt } from '../v7/lib/format';
import type { ThaiGoldCtx } from '../v8/lib/thaiGold';

interface Props {
  spot?: number;
  usdthb?: number;
  thaiSell?: number;
  thaiGoldCtx?: ThaiGoldCtx;
  onOpenTools?: () => void;
}

const PRESETS_BAHT = [1, 5, 10, 20];
const PRESETS_THB = [50000, 100000, 300000, 1000000];

export const GoldConvertWidget: React.FC<Props> = ({ spot, usdthb, thaiSell, thaiGoldCtx, onOpenTools }) => {
  const [mode, setMode] = useState<'baht-to-thb' | 'thb-to-baht'>('baht-to-thb');
  const [rawVal, setRawVal] = useState<string>('5');

  const sellPrice = Number(thaiGoldCtx?.anchorSell || thaiSell || 0);
  const buyPrice = Number(thaiGoldCtx?.anchorBuy || (sellPrice > 200 ? sellPrice - 100 : 0));
  const spotN = Number(spot || 0);
  const fx = Number(usdthb || 0);

  const amount = Math.max(0, Number(rawVal.replace(/,/g, '')) || 0);

  const calc = useMemo(() => {
    if (!sellPrice) return { out: 0, grams: 0, oz: 0, usdEq: 0, spreadCost: 0 };
    if (mode === 'baht-to-thb') {
      const thb = amount * sellPrice;
      const grams = amount * 15.244;
      const oz = grams / 31.1035;
      const usdEq = fx > 0 ? thb / fx : oz * spotN;
      const spreadCost = buyPrice > 0 ? amount * Math.max(0, sellPrice - buyPrice) : 0;
      return { out: thb, grams, oz, usdEq, spreadCost };
    }
    const baht = amount / sellPrice;
    const grams = baht * 15.244;
    const oz = grams / 31.1035;
    const usdEq = fx > 0 ? amount / fx : oz * spotN;
    const spreadCost = buyPrice > 0 ? baht * Math.max(0, sellPrice - buyPrice) : 0;
    return { out: baht, grams, oz, usdEq, spreadCost };
  }, [amount, mode, sellPrice, buyPrice, fx, spotN]);

  const swap = () => {
    if (mode === 'baht-to-thb') {
      setMode('thb-to-baht');
      setRawVal(calc.out > 0 ? String(Math.round(calc.out)) : '100000');
    } else {
      setMode('baht-to-thb');
      setRawVal(calc.out > 0 ? calc.out.toFixed(2) : '5');
    }
  };

  return (
    <section className="v10-glass v10-convert-card" aria-label="เครื่องแปลงราคาทองแท่งไทยสด">
      <div className="v10-conv-head">
        <div>
          <span className="v10-eyebrow">INSTANT GOLD CONVERTER</span>
          <h3>แปลงมูลค่าทองแท่ง 96.5% สด</h3>
        </div>
        <span className="v10-rate-chip mono">
          <Sparkles size={13} /> 1 บาททอง = {sellPrice ? `${fmtInt(sellPrice)} ฿` : '—'}
        </span>
      </div>

      {/* Binance-style Stacked From -> Swap -> To Boxes */}
      <div className="v10-conv-stack">
        <div className="v10-conv-box">
          <div className="v10-conv-row-top">
            <span>จาก (From)</span>
            <div className="v10-conv-presets">
              {(mode === 'baht-to-thb' ? PRESETS_BAHT : PRESETS_THB).map((v) => (
                <button
                  key={v}
                  type="button"
                  className={Number(rawVal) === v ? 'on' : ''}
                  onClick={() => setRawVal(String(v))}
                >
                  {mode === 'baht-to-thb' ? `${v} บาททอง` : `${(v / 1000).toLocaleString('en-US')}K`}
                </button>
              ))}
            </div>
          </div>
          <div className="v10-conv-input-row">
            <div className="v10-asset-badge">
              <span className="v10-coin-dot"><Coins size={15} /></span>
              <div>
                <b>{mode === 'baht-to-thb' ? 'GOLD 96.5%' : 'THB'}</b>
                <small>{mode === 'baht-to-thb' ? 'บาททองคำ' : 'เงินบาทไทย'}</small>
              </div>
            </div>
            <input
              type="text"
              inputMode="decimal"
              className="v10-conv-input mono"
              value={rawVal}
              onChange={(e) => setRawVal(e.target.value.replace(/[^0-9.]/g, ''))}
              aria-label="จำนวนที่ต้องการแปลง"
            />
          </div>
        </div>

        <button type="button" className="v10-swap-btn" onClick={swap} aria-label="สลับฝั่งแปลงค่า" title="สลับฝั่ง">
          <ArrowUpDown size={16} />
        </button>

        <div className="v10-conv-box v10-conv-box-out">
          <div className="v10-conv-row-top">
            <span>เป็น (To · ประมาณการตามราคาขายออกสด)</span>
            <span className="mono">{calc.grams > 0 ? `${calc.grams.toFixed(2)} กรัม · ${calc.oz.toFixed(3)} oz` : '—'}</span>
          </div>
          <div className="v10-conv-input-row">
            <div className="v10-asset-badge">
              <span className="v10-coin-dot alt">{mode === 'baht-to-thb' ? '฿' : 'Au'}</span>
              <div>
                <b>{mode === 'baht-to-thb' ? 'THB' : 'GOLD 96.5%'}</b>
                <small>{mode === 'baht-to-thb' ? 'มูลค่าเงินบาท' : 'น้ำหนักบาททอง'}</small>
              </div>
            </div>
            <div className="v10-conv-output mono">
              {mode === 'baht-to-thb' ? `${fmtInt(calc.out)} ฿` : `${calc.out.toFixed(3)} บาททอง`}
            </div>
          </div>
        </div>
      </div>

      <div className="v10-conv-meta mono">
        <div>
          <span>เทียบเป็นดอลลาร์</span>
          <b>{calc.usdEq > 0 ? `$${fmt2(calc.usdEq)}` : '—'}</b>
        </div>
        <div>
          <span>ส่วนต่างซื้อ-ขาย (Spread)</span>
          <b>{calc.spreadCost > 0 ? `${fmtInt(calc.spreadCost)} ฿` : '—'}</b>
        </div>
        <div>
          <span>Spot × USD/THB</span>
          <b>{spotN > 0 && fx > 0 ? `$${fmt2(spotN)} × ${fx.toFixed(2)}` : '—'}</b>
        </div>
      </div>

      {onOpenTools && (
        <button type="button" className="v10-btn-binance-gold" onClick={onOpenTools}>
          <span>เปิดเครื่องมือแปลงหน่วย &amp; DCA ฉบับเต็ม</span>
          <ArrowRight size={16} />
        </button>
      )}
    </section>
  );
};
