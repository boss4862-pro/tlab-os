import { useMemo, useState } from 'react';
import { Field, Seg, Stat } from './ui';
import { BAHT_GRAMS, OZ_PER_BAHT, THAI_PURITY, TROY_OZ_GRAMS, cleanNum, fin, fmt, num, sThb, thb, usd, usePersisted, type LiveCtx } from './util';

type Unit = 'oz' | 'g' | 'baht' | 'salueng' | 'kg';
const UNITS: { id: Unit; label: string; grams: number; d: number }[] = [
  { id: 'baht', label: 'บาททองคำ', grams: BAHT_GRAMS, d: 4 },
  { id: 'salueng', label: 'สลึง', grams: BAHT_GRAMS / 4, d: 3 },
  { id: 'g', label: 'กรัม', grams: 1, d: 3 },
  { id: 'oz', label: 'ทรอยออนซ์', grams: TROY_OZ_GRAMS, d: 4 },
  { id: 'kg', label: 'กิโลกรัม', grams: 1000, d: 5 },
];

const trim = (v: number, d: number) => (fin(v) ? String(Number(v.toFixed(d))) : '');

interface DcaForm {
  holdQty: string;
  holdAvg: string;
  buyQty: string;
  buyPrice: string;
}

export function GoldUnitsTool({ live }: { live: LiveCtx }) {
  const [edit, setEdit] = useState<{ unit: Unit; raw: string }>({ unit: 'baht', raw: '1' });
  const [purity, setPurity] = usePersisted<'965' | '9999'>('tlab_v8_tool_purity', '965');
  const [dca, setDca] = usePersisted<DcaForm>('tlab_v8_tool_dca', { holdQty: '', holdAvg: '', buyQty: '', buyPrice: '' });
  const setD = (k: keyof DcaForm) => (v: string) => setDca((p) => ({ ...p, [k]: v }));

  const unitDef = UNITS.find((u) => u.id === edit.unit)!;
  const qty = num(edit.raw);
  const grams = qty >= 0 ? qty * unitDef.grams : NaN;
  const purityF = purity === '965' ? THAI_PURITY : 0.9999;
  const pureOz = fin(grams) ? (grams * purityF) / TROY_OZ_GRAMS : NaN;
  const bahtW = fin(grams) ? grams / BAHT_GRAMS : NaN;
  const usdValue = fin(pureOz) && live.price ? pureOz * live.price : NaN;
  const thaiLive = purity === '965' && live.thai;
  const thbEstimate = fin(pureOz) && live.price && live.usdthb ? pureOz * live.price * live.usdthb : NaN;

  // Price per baht-weight of 96.5% bar gold: association price first, spot-derived estimate otherwise.
  const estPerBaht = live.price && live.usdthb ? live.price * OZ_PER_BAHT * live.usdthb : null;
  const nowPerBaht = live.thai?.buy ?? estPerBaht;
  const nowIsEstimate = !live.thai?.buy;

  const d = useMemo(() => {
    const hq = dca.holdQty === '' ? 0 : num(dca.holdQty);
    const ha = dca.holdAvg === '' ? 0 : num(dca.holdAvg);
    const bq = dca.buyQty === '' ? 0 : num(dca.buyQty);
    const bp = dca.buyPrice === '' ? 0 : num(dca.buyPrice);
    if (![hq, ha, bq, bp].every((x) => fin(x) && x >= 0)) return null;
    if (hq > 0 && !(ha > 0)) return null;
    if (bq > 0 && !(bp > 0)) return null;
    const totalQty = hq + bq;
    if (!(totalQty > 0)) return null;
    const cost = hq * ha + bq * bp;
    const avg = cost / totalQty;
    const value = nowPerBaht ? totalQty * nowPerBaht : NaN;
    return { totalQty, cost, avg, value, pl: fin(value) ? value - cost : NaN, plPct: fin(value) ? ((value - cost) / cost) * 100 : NaN };
  }, [dca, nowPerBaht]);

  return (
    <div className="tl-stack">
      <section className="v8-card">
        <div className="v8-card-head">
          <div>
            <h3>แปลงหน่วยทองคำ</h3>
            <p>พิมพ์ช่องไหนก็ได้ ช่องอื่นคำนวณให้ทันที · 1 บาททองคำ = 15.244 กรัม</p>
          </div>
          <Seg<'965' | '9999'> value={purity} onChange={setPurity} label="ความบริสุทธิ์" options={[{ v: '965', t: 'ทองแท่ง 96.5%' }, { v: '9999', t: 'ทอง 99.99%' }]} />
        </div>
        <div className="tl-form">
          {UNITS.map((u) => (
            <label className="v8-field" key={u.id}>
              <span>{u.label}</span>
              <input
                className={`v8-input${u.id === edit.unit && edit.raw !== '' && !(qty >= 0) ? ' tl-bad' : ''}`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={u.id === edit.unit ? edit.raw : fin(grams) ? trim(grams / u.grams, u.d) : ''}
                onChange={(e) => setEdit({ unit: u.id, raw: cleanNum(e.target.value) })}
              />
            </label>
          ))}
        </div>
        <div className="tl-stats tl-mt">
          <Stat label="ทองบริสุทธิ์" value={fin(pureOz) ? `${fmt(pureOz, 4)} oz` : '—'} sub={`ความบริสุทธิ์ ${purity === '965' ? '96.5%' : '99.99%'}`} />
          <Stat label="มูลค่า USD" value={usd(usdValue)} sub={live.price ? `ราคาโลก ${fmt(live.price)} / oz` : 'ไม่มีราคาโลกล่าสุด'} />
          {thaiLive && live.thai ? (
            <>
              <Stat label="มูลค่า (ราคาขายออก)" value={thb(live.thai.sell && fin(bahtW) ? bahtW * live.thai.sell : NaN)} tone="gold" sub={live.thai.sell ? `฿${fmt(live.thai.sell, 0)} / บาท` : '—'} />
              <Stat label="มูลค่า (ราคารับซื้อ)" value={thb(live.thai.buy && fin(bahtW) ? bahtW * live.thai.buy : NaN)} sub={live.thai.time ? `สมาคมค้าทองคำ ${live.thai.time}` : 'สมาคมค้าทองคำ'} />
            </>
          ) : (
            <Stat label="มูลค่า THB" value={thb(thbEstimate)} tone="gold" sub={fin(thbEstimate) ? 'ประมาณจากราคาโลก' : 'ไม่มีราคาโลกหรือค่าเงินบาทล่าสุด'} />
          )}
        </div>
      </section>

      <section className="v8-card">
        <div className="v8-card-head">
          <div>
            <h3>DCA ทองแท่ง 96.5%</h3>
            <p>เฉลี่ยต้นทุนเมื่อซื้อเพิ่ม · ราคาเป็นบาทต่อทองหนัก 1 บาท</p>
          </div>
        </div>
        <div className="tl-form">
          <Field label="ถืออยู่" unit="บาท" value={dca.holdQty} onChange={setD('holdQty')} valid={(n) => n >= 0} placeholder="0" />
          <Field label="ต้นทุนเฉลี่ยเดิม" unit="฿/บาท" value={dca.holdAvg} onChange={setD('holdAvg')} valid={(n) => n > 0} />
          <Field label="ซื้อเพิ่ม" unit="บาท" value={dca.buyQty} onChange={setD('buyQty')} valid={(n) => n >= 0} placeholder="0" />
          <Field
            label="ราคาที่ซื้อ"
            unit="฿/บาท"
            value={dca.buyPrice}
            onChange={setD('buyPrice')}
            valid={(n) => n > 0}
            hint={
              live.thai?.sell ? (
                <button type="button" className="tl-link" onClick={() => setD('buyPrice')(String(live.thai!.sell))}>
                  ใช้ราคาขายออกล่าสุด ฿{fmt(live.thai.sell, 0)}
                </button>
              ) : undefined
            }
          />
        </div>
        <div className="tl-stats tl-mt">
          <Stat label="ต้นทุนเฉลี่ยใหม่" value={d ? thb(d.avg) : '—'} tone="gold" sub={d ? `รวม ${fmt(d.totalQty, 2)} บาททองคำ` : 'ใส่จำนวนและราคา'} />
          <Stat label="ต้นทุนรวม" value={d ? thb(d.cost) : '—'} />
          <Stat label="มูลค่าตอนนี้" value={d ? thb(d.value) : '—'} sub={nowPerBaht ? `${nowIsEstimate ? 'ประมาณจากราคาโลก' : 'ราคารับซื้อ'} ฿${fmt(nowPerBaht, 0)}` : 'ไม่มีข้อมูลล่าสุด'} />
          <Stat label="กำไร/ขาดทุน" value={d ? sThb(d.pl) : '—'} tone={d && fin(d.pl) ? (d.pl >= 0 ? 'green' : 'red') : ''} sub={d && fin(d.plPct) ? `${d.plPct >= 0 ? '+' : ''}${fmt(d.plPct, 2)}%` : undefined} />
          <Stat label="ราคาคุ้มทุน" value={d ? thb(d.avg) : '—'} sub="ราคารับซื้อต้องถึงระดับนี้" />
        </div>
      </section>
    </div>
  );
}
