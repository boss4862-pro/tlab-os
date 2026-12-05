import { useMemo } from 'react';
import { Field, Seg, Stat } from './ui';
import { CONTRACT_OZ, fin, floorLot, fmt, num, pct, usd, usePersisted } from './util';

type PresetId = 'topstep50' | 'ftmo100' | 'custom';
type DdType = 'trailing' | 'static';

interface Preset {
  id: PresetId;
  name: string;
  start: number;
  daily: number;
  maxDd: number;
  ddType: DdType;
  note: string;
}

// Publicly stated rules at the time of writing. Firms change rules often: the UI asks the user to verify.
const PRESETS: Preset[] = [
  { id: 'topstep50', name: 'Topstep $50K', start: 50000, daily: 1000, maxDd: 2000, ddType: 'trailing', note: 'ขาดทุนรายวัน $1,000 · Max Drawdown แบบ trailing $2,000 (หยุดเลื่อนเมื่อถึงทุนเริ่มต้น)' },
  { id: 'ftmo100', name: 'FTMO $100K', start: 100000, daily: 5000, maxDd: 10000, ddType: 'static', note: 'ขาดทุนรายวัน 5% = $5,000 · ขาดทุนรวมสูงสุด 10% = $10,000 จากทุนเริ่มต้น' },
];

interface GuardForm {
  preset: PresetId;
  start: string;
  daily: string;
  maxDd: string;
  ddType: DdType;
  balance: string;
  peak: string;
  today: string;
  riskMode: 'usd' | 'pct';
  risk: string;
  sl: string;
  dd: string;
  cStart: string;
  cMonthly: string;
  cMonths: string;
}

const DD_TABLE = [10, 20, 30, 40, 50, 60, 75];
const need = (dd: number) => (dd > 0 && dd < 100 ? (dd / (100 - dd)) * 100 : NaN);

export function PropGuardTool() {
  const [f, setF] = usePersisted<GuardForm>('tlab_v8_tool_prop', {
    preset: 'topstep50',
    start: '50000',
    daily: '1000',
    maxDd: '2000',
    ddType: 'trailing',
    balance: '',
    peak: '',
    today: '',
    riskMode: 'usd',
    risk: '',
    sl: '',
    dd: '20',
    cStart: '',
    cMonthly: '',
    cMonths: '12',
  });
  const set = (k: keyof GuardForm) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const pickPreset = (id: PresetId) => {
    const p = PRESETS.find((x) => x.id === id);
    setF((prev) => (p ? { ...prev, preset: id, start: String(p.start), daily: String(p.daily), maxDd: String(p.maxDd), ddType: p.ddType } : { ...prev, preset: id }));
  };
  const preset = PRESETS.find((x) => x.id === f.preset);
  const editable = f.preset === 'custom';

  const g = useMemo(() => {
    const start = num(f.start);
    const daily = num(f.daily);
    const maxDd = num(f.maxDd);
    const bal = num(f.balance) > 0 ? num(f.balance) : start;
    const peakIn = num(f.peak);
    const peak = Math.max(peakIn > 0 ? peakIn : bal, bal);
    const today = f.today === '' ? 0 : num(f.today);
    const sl = num(f.sl);
    const riskUsd = f.riskMode === 'usd' ? num(f.risk) : (bal * num(f.risk)) / 100;
    const dailyRoom = daily > 0 && fin(today) ? Math.max(0, daily + today) : NaN;
    const floor = !(start > 0 && maxDd > 0) ? NaN : f.ddType === 'trailing' ? Math.min(peak - maxDd, start) : start - maxDd;
    const ddRoom = fin(floor) && bal > 0 ? Math.max(0, bal - floor) : NaN;
    const room = fin(dailyRoom) && fin(ddRoom) ? Math.min(dailyRoom, ddRoom) : fin(dailyRoom) ? dailyRoom : ddRoom;
    const losses = fin(room) && riskUsd > 0 ? Math.floor(room / riskUsd + 1e-9) : NaN;
    const perTrade = fin(room) && riskUsd > 0 ? Math.min(riskUsd, room) : NaN;
    const maxLot = fin(perTrade) && sl > 0 ? floorLot(perTrade / (sl * CONTRACT_OZ)) : NaN;
    return { bal, floor, dailyRoom, ddRoom, room, losses, maxLot, riskUsd };
  }, [f]);

  const ddNow = num(f.dd);
  const cStart = num(f.cStart);
  const cRate = num(f.cMonthly);
  const months = Number(f.cMonths) || 12;
  const curve = useMemo(() => {
    if (!(cStart > 0) || !fin(cRate) || cRate <= -100) return null;
    const pts: number[] = [];
    for (let i = 0; i <= months; i++) pts.push(cStart * Math.pow(1 + cRate / 100, i));
    return pts.every(fin) ? pts : null;
  }, [cStart, cRate, months]);

  return (
    <div className="tl-stack">
      <section className="v8-card">
        <div className="v8-card-head">
          <div>
            <h3>Prop Firm Guard</h3>
            <p>คำนวณระยะที่ยังขาดทุนได้ก่อนผิดกฎ และ lot สูงสุดที่ปลอดภัย</p>
          </div>
          <Seg<PresetId>
            value={f.preset}
            onChange={pickPreset}
            label="กฎบัญชี"
            options={[
              { v: 'topstep50', t: 'Topstep 50K' },
              { v: 'ftmo100', t: 'FTMO 100K' },
              { v: 'custom', t: 'กำหนดเอง' },
            ]}
          />
        </div>
        <p className="tl-warn">
          {preset ? `${preset.name}: ${preset.note}. ` : ''}ค่าตั้งต้นอิงกฎที่บริษัทประกาศสาธารณะ ณ เวลาที่ทำเครื่องมือนี้ กฎเปลี่ยนได้ ควรตรวจสอบกับบริษัทก่อนใช้จริง
        </p>
        <div className="tl-form tl-mt">
          {editable ? (
            <>
              <Field label="ทุนเริ่มต้น" unit="USD" value={f.start} onChange={set('start')} valid={(n) => n > 0} />
              <Field label="ขาดทุนรายวันสูงสุด" unit="USD" value={f.daily} onChange={set('daily')} valid={(n) => n > 0} />
              <Field label="Max Drawdown" unit="USD" value={f.maxDd} onChange={set('maxDd')} valid={(n) => n > 0} />
              <label className="v8-field">
                <span>รูปแบบ Drawdown</span>
                <select className="v8-input" value={f.ddType} onChange={(e) => setF((p) => ({ ...p, ddType: e.target.value as DdType }))}>
                  <option value="trailing">Trailing จากจุดสูงสุด</option>
                  <option value="static">คงที่จากทุนเริ่มต้น</option>
                </select>
              </label>
            </>
          ) : null}
          <Field label="ยอดปัจจุบัน" unit="USD" value={f.balance} onChange={set('balance')} valid={(n) => n > 0} placeholder={f.start ? `${fmt(num(f.start), 0)}` : ''} />
          {f.ddType === 'trailing' && <Field label="ยอดสูงสุดที่เคยทำได้" unit="USD" value={f.peak} onChange={set('peak')} valid={(n) => n > 0} placeholder="เท่ายอดปัจจุบัน" />}
          <Field label="กำไร/ขาดทุนวันนี้" unit="USD" value={f.today} onChange={set('today')} allowNeg placeholder="เช่น -250" />
          <label className="v8-field">
            <span>ความเสี่ยงต่อไม้</span>
            <div className="tl-inline-field">
              <div className="v8-input-wrap">
                <input className="v8-input" type="text" inputMode="decimal" value={f.risk} onChange={(e) => set('risk')(e.target.value.replace(/[^\d.]/g, ''))} placeholder={f.riskMode === 'usd' ? 'เช่น 250' : 'เช่น 0.5'} />
                <em>{f.riskMode === 'usd' ? 'USD' : '%'}</em>
              </div>
              <Seg<'usd' | 'pct'> value={f.riskMode} onChange={(v) => setF((p) => ({ ...p, riskMode: v }))} options={[{ v: 'usd', t: '$' }, { v: 'pct', t: '%' }]} />
            </div>
          </label>
          <Field label="ระยะ SL" unit="USD" value={f.sl} onChange={set('sl')} valid={(n) => n > 0} placeholder="เช่น 15" />
        </div>
        <div className="tl-stats tl-mt">
          <Stat label="ขาดทุนวันนี้ได้อีก" value={usd(g.dailyRoom)} tone={fin(g.dailyRoom) ? (g.dailyRoom > 0 ? 'green' : 'red') : ''} />
          <Stat label="ห่างเส้น Max Drawdown" value={usd(g.ddRoom)} tone={fin(g.ddRoom) ? (g.ddRoom > 0 ? 'green' : 'red') : ''} sub={fin(g.floor) ? `เส้นตัดบัญชี ${usd(g.floor)}` : undefined} />
          <Stat label="แพ้ติดกันได้" value={fin(g.losses) ? `${g.losses} ไม้` : '—'} tone={fin(g.losses) ? (g.losses >= 3 ? 'green' : 'red') : ''} sub={g.riskUsd > 0 ? `ไม้ละ ${usd(g.riskUsd)}` : 'ใส่ความเสี่ยงต่อไม้'} />
          <Stat label="Lot สูงสุดที่ปลอดภัย" value={fin(g.maxLot) ? fmt(g.maxLot, 2) : '—'} tone="gold" sub="XAUUSD 100 oz/lot · ฟิวเจอร์สใช้จำนวนสัญญาแทน" />
        </div>
      </section>

      <div className="tl-split even">
        <section className="v8-card">
          <div className="v8-card-head">
            <div>
              <h3>กู้คืน Drawdown</h3>
              <p>ขาดทุนไปเท่าไร ต้องทำกำไรคืนเท่าไรถึงกลับมาเท่าทุน</p>
            </div>
          </div>
          <div className="tl-dd">
            <div>
              <span className="v8-muted v8-small">ขาดทุน</span>
              <b className="tl-red v8-num">{fin(ddNow) ? `-${fmt(ddNow, 0)}%` : '—'}</b>
            </div>
            <div>
              <span className="v8-muted v8-small">ต้องกำไรคืน</span>
              <b className="tl-green v8-num">{fin(need(ddNow)) ? `+${fmt(need(ddNow), 1)}%` : '—'}</b>
            </div>
          </div>
          <input className="v8-range" type="range" min={1} max={90} value={fin(ddNow) ? ddNow : 20} onChange={(e) => set('dd')(e.target.value)} aria-label="Drawdown" />
          <table className="v8-table tl-mt">
            <thead>
              <tr>
                <th>ขาดทุน</th>
                <th className="num">ต้องกำไรคืน</th>
              </tr>
            </thead>
            <tbody>
              {DD_TABLE.map((d) => (
                <tr key={d} className={d === ddNow ? 'tl-row-on' : ''}>
                  <td className="tl-red v8-num">-{d}%</td>
                  <td className="num tl-green">+{fmt(need(d), 1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="v8-card">
          <div className="v8-card-head">
            <div>
              <h3>ดอกเบี้ยทบต้น</h3>
              <p>ผลตอบแทนต่อเดือนคงที่ ทบทุกเดือน (เพื่อวางเป้าหมาย ไม่ใช่การรับประกัน)</p>
            </div>
          </div>
          <div className="tl-form">
            <Field label="ทุนเริ่มต้น" unit="USD" value={f.cStart} onChange={set('cStart')} valid={(n) => n > 0} placeholder="เช่น 1000" />
            <Field label="ผลตอบแทนต่อเดือน" unit="%" value={f.cMonthly} onChange={set('cMonthly')} allowNeg valid={(n) => n > -100} placeholder="เช่น 3" />
          </div>
          <div className="v8-row tl-mt">
            <Seg<string> value={f.cMonths} onChange={set('cMonths')} label="จำนวนเดือน" options={[{ v: '3', t: '3 เดือน' }, { v: '6', t: '6 เดือน' }, { v: '12', t: '12 เดือน' }]} />
          </div>
          <CompoundChart pts={curve} />
          <div className="tl-stats tl-mt">
            <Stat label={`ยอดหลัง ${months} เดือน`} value={curve ? usd(curve[curve.length - 1]) : '—'} tone="gold" />
            <Stat label="เติบโตรวม" value={curve ? pct((curve[curve.length - 1] / curve[0] - 1) * 100) : '—'} tone={curve ? (curve[curve.length - 1] >= curve[0] ? 'green' : 'red') : ''} />
          </div>
        </section>
      </div>
    </div>
  );
}

function CompoundChart({ pts }: { pts: number[] | null }) {
  if (!pts) return <div className="v8-empty">ใส่ทุนและผลตอบแทนต่อเดือนเพื่อดูกราฟ</div>;
  const W = 320;
  const H = 120;
  const P = 8;
  const mn = Math.min(...pts);
  const mx = Math.max(...pts);
  const span = mx - mn || 1;
  const xy = pts.map((v, i) => [P + (i / (pts.length - 1)) * (W - 2 * P), H - P - ((v - mn) / span) * (H - 2 * P)] as const);
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${xy[xy.length - 1][0].toFixed(1)},${H - P} L${P},${H - P} Z`;
  return (
    <svg className="tl-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="กราฟทบต้น">
      <path d={area} className="tl-chart-area" />
      <path d={line} className="tl-chart-line" />
      {xy.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === xy.length - 1 ? 3 : 1.6} className="tl-chart-dot" />
      ))}
    </svg>
  );
}
