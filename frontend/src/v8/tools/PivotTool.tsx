import { useEffect, useMemo } from 'react';
import { RotateCcw } from 'lucide-react';
import { Field, Seg } from './ui';
import { POINT, completeDays, dailyBars, fin, fmt, num, pos, usePersisted, type LiveCtx } from './util';
import type { Persona } from '../../v7/prefs';
import { fmtThb, usdToThai, type ThaiGoldCtx } from '../lib/thaiGold';

type Method = 'classic' | 'fib' | 'cam';
interface Hlc {
  h: number | null;
  l: number | null;
  c: number | null;
  src: string;
}

function autoHlc(termData: any): Hlc | null {
  const m = termData?.market;
  const all = dailyBars(m?.candles);
  const done = completeDays(all);
  // The oldest group may start mid-day, so a usable previous day needs at least one earlier day.
  if (done.length >= 2) {
    const d = done[done.length - 1];
    return { h: d.high, l: d.low, c: d.close, src: `แท่งวันที่ปิดแล้วล่าสุด (${d.key}) จากกราฟ ${m?.timeframe || ''}` };
  }
  const mi = termData?.morning_intel;
  const h = pos(mi?.pdh);
  const l = pos(mi?.pdl);
  if (h && l) return { h, l, c: null, src: `แผนเช้า ${mi?.date_ict || ''} (มีแค่ High/Low · ใส่ราคาปิดเอง)` };
  return null;
}

function levels(method: Method, H: number, L: number, C: number): { k: string; v: number }[] {
  const P = (H + L + C) / 3;
  const R = H - L;
  if (method === 'fib')
    return [
      { k: 'R3', v: P + R }, { k: 'R2', v: P + 0.618 * R }, { k: 'R1', v: P + 0.382 * R }, { k: 'P', v: P },
      { k: 'S1', v: P - 0.382 * R }, { k: 'S2', v: P - 0.618 * R }, { k: 'S3', v: P - R },
    ];
  if (method === 'cam')
    return [
      { k: 'R3', v: C + (R * 1.1) / 4 }, { k: 'R2', v: C + (R * 1.1) / 6 }, { k: 'R1', v: C + (R * 1.1) / 12 }, { k: 'P', v: P },
      { k: 'S1', v: C - (R * 1.1) / 12 }, { k: 'S2', v: C - (R * 1.1) / 6 }, { k: 'S3', v: C - (R * 1.1) / 4 },
    ];
  return [
    { k: 'R3', v: H + 2 * (P - L) }, { k: 'R2', v: P + R }, { k: 'R1', v: 2 * P - L }, { k: 'P', v: P },
    { k: 'S1', v: 2 * P - H }, { k: 'S2', v: P - R }, { k: 'S3', v: L - 2 * (H - P) },
  ];
}

const s2 = (v: number | null) => (v && fin(v) ? v.toFixed(2) : '');

export function PivotTool({ live, termData, persona = 'thai', thaiGoldCtx }: { live: LiveCtx; termData: any; persona?: Persona; thaiGoldCtx?: ThaiGoldCtx }) {
  const showThb = persona === 'thai' && Boolean(thaiGoldCtx?.ready);
  const [method, setMethod] = usePersisted<Method>('tlab_v8_tool_pivot_m', 'classic');
  const [form, setForm] = usePersisted('tlab_v8_tool_pivot', { h: '', l: '', c: '', dirty: false });
  const auto = useMemo(() => autoHlc(termData), [termData]);
  const ah = s2(auto?.h ?? null);
  const al = s2(auto?.l ?? null);
  const ac = s2(auto?.c ?? null);

  // Follow the latest data until the user edits a value; "reset" returns to following it.
  useEffect(() => {
    if (form.dirty) return;
    setForm((p) => (p.dirty || (p.h === ah && p.l === al && p.c === ac) ? p : { h: ah, l: al, c: ac, dirty: false }));
  }, [ah, al, ac, form.dirty, setForm]);

  const edit = (k: 'h' | 'l' | 'c') => (v: string) => setForm((p) => ({ ...p, [k]: v, dirty: true }));
  const reset = () => setForm({ h: ah, l: al, c: ac, dirty: false });

  const H = num(form.h);
  const L = num(form.l);
  const C = num(form.c);
  const valid = H > 0 && L > 0 && C > 0 && H >= L;
  const cOutside = valid && (C > H || C < L);
  const lv = valid ? levels(method, H, L, C) : [];
  const price = live.price;
  const nearest = price && lv.length ? lv.reduce((a, b) => (Math.abs(b.v - price) < Math.abs(a.v - price) ? b : a)) : null;
  const between = (() => {
    if (!price || !lv.length) return '';
    if (price >= lv[0].v) return `เหนือ ${lv[0].k}`;
    if (price <= lv[lv.length - 1].v) return `ต่ำกว่า ${lv[lv.length - 1].k}`;
    for (let i = 0; i < lv.length - 1; i++) if (price <= lv[i].v && price >= lv[i + 1].v) return `ระหว่าง ${lv[i].k} กับ ${lv[i + 1].k}`;
    return '';
  })();
  const hi = lv.length ? Math.max(lv[0].v, price ?? -Infinity) : 0;
  const lo = lv.length ? Math.min(lv[lv.length - 1].v, price ?? Infinity) : 0;
  const top = (v: number) => `${hi > lo ? ((hi - v) / (hi - lo)) * 100 : 50}%`;

  return (
    <div className="tl-stack">
      <section className="v8-card">
        <div className="v8-card-head">
          <div>
            <h3>ราคาวันก่อนหน้า</h3>
            <p>{form.dirty ? 'แก้ไขเอง' : auto ? `ข้อมูลจาก${auto.src}` : 'ไม่มีข้อมูลล่าสุด · พิมพ์ High / Low / Close เอง'}</p>
          </div>
          <Seg<Method> value={method} onChange={setMethod} label="สูตร" options={[{ v: 'classic', t: 'Classic' }, { v: 'fib', t: 'Fibonacci' }, { v: 'cam', t: 'Camarilla' }]} />
        </div>
        <div className="tl-form">
          <Field label="High" value={form.h} onChange={edit('h')} valid={(n) => n > 0} />
          <Field label="Low" value={form.l} onChange={edit('l')} valid={(n) => n > 0 && !(H > 0 && n > H)} />
          <Field label="Close" value={form.c} onChange={edit('c')} valid={(n) => n > 0} />
          <div className="v8-field">
            <span>&nbsp;</span>
            <button type="button" className="v8-btn" onClick={reset} disabled={!auto && !form.h && !form.l && !form.c}>
              <RotateCcw size={14} /> รีเซ็ตเป็นข้อมูลล่าสุด
            </button>
          </div>
        </div>
        {H > 0 && L > 0 && H < L && <p className="tl-warn tl-mt">High ต้องไม่น้อยกว่า Low</p>}
        {cOutside && <p className="tl-warn tl-mt">ราคาปิดอยู่นอกกรอบ High–Low ตรวจสอบตัวเลขอีกครั้ง</p>}
      </section>

      <section className="v8-card">
        <div className="v8-card-head">
          <div>
            <h3>แนวรับแนวต้าน</h3>
            <p>{price ? `ราคาสด ${fmt(price)} · ${between || '—'}` : 'ไม่มีราคาสด · ระยะห่างจะแสดงเมื่อมีราคา'}</p>
          </div>
          {nearest && <span className="v8-badge gold">ใกล้สุด {nearest.k}</span>}
        </div>
        {!valid ? (
          <div className="v8-empty">ใส่ High, Low และ Close ให้ครบเพื่อคำนวณ</div>
        ) : (
          <div className="tl-pivot">
            <div className="tl-ladder" aria-hidden="true">
              <i className="tl-ladder-line" />
              {lv.map((x) => (
                <i key={x.k} className={`tl-ladder-lv ${x.k[0]}${nearest?.k === x.k ? ' near' : ''}`} style={{ top: top(x.v) }} />
              ))}
              {price && <i className="tl-ladder-px" style={{ top: top(price) }} />}
            </div>
            <table className="v8-table">
              <thead>
                <tr>
                  <th>ระดับ</th>
                  <th className="num">ราคา (USD)</th>
                    {showThb && <th className="num">ทองไทย 96.5%</th>}
                  <th className="num">ห่าง $</th>
                  <th className="num">จุด</th>
                </tr>
              </thead>
              <tbody>
                {lv.map((x) => {
                  const dist = price ? x.v - price : NaN;
                  return (
                    <tr key={x.k} className={nearest?.k === x.k ? 'tl-row-on' : ''}>
                      <td>
                        <b className={x.k[0] === 'R' ? 'tl-red' : x.k[0] === 'S' ? 'tl-green' : 'v8-gold'}>{x.k}</b>
                      </td>
                      <td className="num">{fmt(x.v)}</td>
                      {showThb && thaiGoldCtx && <td className="num v8-gold"><b>{fmtThb(usdToThai(x.v, thaiGoldCtx, 10))} บาท</b></td>}
                      <td className="num">{fin(dist) ? `${dist > 0 ? '+' : ''}${fmt(dist)}` : '—'}</td>
                      <td className="num">{fin(dist) ? `${dist > 0 ? '+' : ''}${fmt(dist / POINT, 0)}` : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
