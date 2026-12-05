import { useState } from 'react';
import { Field, Seg } from './ui';
import type { Persona } from '../../v7/prefs';
import { fmtThb, usdToThai, type ThaiGoldCtx } from '../lib/thaiGold';
import { OZ_PER_BAHT, POINT, fin, fmt, num, thb, usd, usePersisted, type LiveCtx } from './util';

type AtrMode = 'H1' | 'D1' | 'custom';

const ROWS: { kind: 'sl' | 'be' | 'trail'; m: number; label: string }[] = [
  { kind: 'sl', m: 1.2, label: 'SL แคบ' },
  { kind: 'sl', m: 1.5, label: 'SL มาตรฐาน' },
  { kind: 'sl', m: 2.0, label: 'SL กว้าง' },
  { kind: 'be', m: 0.8, label: 'เลื่อน BE เร็ว' },
  { kind: 'be', m: 1.0, label: 'เลื่อน BE' },
  { kind: 'trail', m: 0.5, label: 'ระยะเลื่อน SL ตาม' },
];

export function AtrTool({ live, persona = 'thai', thaiGoldCtx }: { live: LiveCtx; persona?: Persona; thaiGoldCtx?: ThaiGoldCtx }) {
  const showThb = persona === 'thai' && Boolean(thaiGoldCtx?.ready);
  const [mode, setMode] = usePersisted<AtrMode>('tlab_v8_tool_atr_mode', 'H1');
  const [customAtr, setCustomAtr] = usePersisted('tlab_v8_tool_atr_custom', '');
  const [entryIn, setEntryIn] = useState('');
  const [fxIn, setFxIn] = usePersisted('tlab_v8_tool_usdthb', '');

  const atr = mode === 'H1' ? live.atrH1 : mode === 'D1' ? live.atrD1 : num(customAtr) > 0 ? num(customAtr) : null;
  const atrSrc = mode === 'H1' ? live.atrH1Src : mode === 'D1' ? live.atrD1Src : 'ใส่เอง';
  const entry = num(entryIn) > 0 ? num(entryIn) : live.price;
  const fx = live.usdthb ?? (num(fxIn) > 0 ? num(fxIn) : null);
  const bahtPerUsdMove = fx ? OZ_PER_BAHT * fx : null;

  return (
    <div className="tl-stack">
      <section className="v8-card">
        <div className="v8-card-head">
          <div>
            <h3>เลือก ATR</h3>
            <p>ATR คือระยะแกว่งเฉลี่ยต่อแท่ง ใช้วาง SL ให้พ้นระยะสะบัดปกติของราคา</p>
          </div>
          <Seg<AtrMode>
            value={mode}
            onChange={setMode}
            label="ATR"
            options={[
              { v: 'H1', t: 'ATR H1' },
              { v: 'D1', t: 'ATR D1' },
              { v: 'custom', t: 'กำหนดเอง' },
            ]}
          />
        </div>
        <div className="tl-form">
          <div className="v8-stat">
            <span>ATR ที่ใช้</span>
            <b className={atr ? 'v8-gold' : ''}>{atr ? usd(atr) : '—'}</b>
            <small>{atr ? atrSrc : mode === 'custom' ? 'พิมพ์ค่า ATR ด้านขวา' : 'ไม่มีข้อมูลล่าสุด · เลือก "กำหนดเอง"'}</small>
          </div>
          {mode === 'custom' && <Field label="ATR (USD)" unit="USD" value={customAtr} onChange={setCustomAtr} valid={(n) => n > 0} placeholder="เช่น ATR จากกราฟ" />}
          <Field
            label="ราคาเข้า"
            value={entryIn}
            onChange={setEntryIn}
            valid={(n) => n > 0}
            placeholder={live.price ? `ราคาสด ${fmt(live.price)}` : 'ไม่มีราคาสด · พิมพ์เอง'}
            hint={num(entryIn) > 0 ? 'ใช้ราคาที่พิมพ์' : live.price ? 'เว้นว่าง = ใช้ราคาสด' : undefined}
          />
          {live.usdthb ? (
            <div className="v8-stat">
              <span>USD/THB</span>
              <b>{fmt(live.usdthb, 2)}</b>
              <small>ค่าเงินบาทล่าสุด</small>
            </div>
          ) : (
            <Field label="USD/THB" value={fxIn} onChange={setFxIn} valid={(n) => n > 0} placeholder="ไม่มีข้อมูลล่าสุด" hint="พิมพ์ค่าเงินบาทเพื่อคำนวณเป็นบาท" />
          )}
        </div>
      </section>

      <section className="v8-card flush">
        <div className="v8-table-wrap">
          <table className="v8-table">
            <thead>
              <tr>
                <th>จุด</th>
                <th className="num">×ATR</th>
                <th className="num">ระยะ $</th>
                <th className="num">จุด</th>
                <th className="num">BUY</th>
                <th className="num">SELL</th>
                <th className="num">บาท / ทอง 1 บาท</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => {
                const d = atr ? atr * r.m : NaN;
                const buy = fin(d) && entry ? (r.kind === 'sl' ? entry - d : r.kind === 'be' ? entry + d : NaN) : NaN;
                const sell = fin(d) && entry ? (r.kind === 'sl' ? entry + d : r.kind === 'be' ? entry - d : NaN) : NaN;
                return (
                  <tr key={r.label}>
                    <td>
                      <span className={`tl-dot ${r.kind}`} />
                      {r.label}
                    </td>
                    <td className="num">{r.m.toFixed(1)}</td>
                    <td className="num">{usd(d)}</td>
                    <td className="num">{fin(d) ? fmt(d / POINT, 0) : '—'}</td>
                    <td className={`num ${r.kind === 'sl' ? 'tl-red' : r.kind === 'be' ? 'tl-green' : ''}`}>
                      {r.kind === 'trail' ? 'ทีละระยะ' : (
                        <>
                          <span>{showThb && thaiGoldCtx && fin(buy) ? `${fmtThb(usdToThai(buy, thaiGoldCtx, 10))} ฿` : fmt(buy)}</span>
                          {showThb && fin(buy) && <small className="price-sub">${fmt(buy)}</small>}
                        </>
                      )}
                    </td>
                    <td className={`num ${r.kind === 'sl' ? 'tl-red' : r.kind === 'be' ? 'tl-green' : ''}`}>
                      {r.kind === 'trail' ? 'ทีละระยะ' : (
                        <>
                          <span>{showThb && thaiGoldCtx && fin(sell) ? `${fmtThb(usdToThai(sell, thaiGoldCtx, 10))} ฿` : fmt(sell)}</span>
                          {showThb && fin(sell) && <small className="price-sub">${fmt(sell)}</small>}
                        </>
                      )}
                    </td>
                    <td className="num">{fin(d) && bahtPerUsdMove ? thb(d * bahtPerUsdMove) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="v8-card soft">
        <p className="tl-note">
          วิธีใช้: วาง SL ที่ 1.5×ATR เป็นค่าเริ่มต้น เมื่อราคาวิ่งไปทางกำไร 0.8–1.0×ATR ให้เลื่อน SL มาที่จุดคุ้มทุน (บังหน้าทุน) แล้วเลื่อนตามทีละ 0.5×ATR
          ค่าบาทคิดจาก ระยะราคา (USD/oz) × {fmt(OZ_PER_BAHT, 4)} oz ต่อทองแท่ง 96.5% หนัก 1 บาท × USD/THB
        </p>
      </section>
    </div>
  );
}
