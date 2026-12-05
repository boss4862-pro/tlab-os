import { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, ShieldCheck, Sparkles } from 'lucide-react';
import { getActiveFirewallConfig } from '../../cloudFallback';
import { Field, Stat } from './ui';
import { CONTRACT_OZ, POINT, fin, floorLot, fmt, num, pct, sUsd, usd, usePersisted, type LiveCtx } from './util';

interface Props {
  live: LiveCtx;
  symbol: string;
  onOpenVoice: () => void;
  onOpenFirewall: () => void;
}

interface LotForm {
  balance: string;
  risk: string;
  entry: string;
  sl: string;
  tp1: string;
  tp2: string;
  lev: string;
  comm: string;
  wr: string;
  avgR: string;
}

function firewallDefaults() {
  try {
    const fw = getActiveFirewallConfig() as Record<string, unknown>;
    const bal = Number(fw.account_balance);
    const risk = Number(fw.max_risk_per_trade_pct);
    return { balance: bal > 0 ? bal : null, risk: risk > 0 ? risk : null };
  } catch {
    return { balance: null, risk: null };
  }
}

/** Deterministic PRNG so the simulation does not jitter between renders. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MC_PATHS = 1000;
const MC_TRADES = 200;
const MC_RUIN_DD = 0.5;

interface McResult {
  ruinPct: number;
  median: number;
  p10: number;
  p90: number;
  profitPct: number;
}

function monteCarlo(balance: number, winRate: number, rr: number, riskPct: number): McResult {
  const rnd = mulberry32(20261205);
  const r = riskPct / 100;
  const ends = new Float64Array(MC_PATHS);
  let ruined = 0;
  let profitable = 0;
  for (let p = 0; p < MC_PATHS; p++) {
    let eq = 1;
    let peak = 1;
    for (let t = 0; t < MC_TRADES; t++) {
      eq *= rnd() < winRate ? 1 + r * rr : 1 - r;
      if (eq > peak) peak = eq;
      else if (eq <= peak * (1 - MC_RUIN_DD)) {
        ruined++;
        break;
      }
    }
    ends[p] = eq * balance;
    if (eq > 1) profitable++;
  }
  ends.sort();
  return {
    ruinPct: (ruined / MC_PATHS) * 100,
    median: ends[Math.floor(MC_PATHS / 2)],
    p10: ends[Math.floor(MC_PATHS * 0.1)],
    p90: ends[Math.floor(MC_PATHS * 0.9)],
    profitPct: (profitable / MC_PATHS) * 100,
  };
}

export function LotRiskTool({ live, symbol, onOpenVoice, onOpenFirewall }: Props) {
  const [fw, setFw] = useState(firewallDefaults);
  const [f, setF] = usePersisted<LotForm>('tlab_v8_tool_lot', {
    balance: fw.balance ? String(fw.balance) : '10000',
    risk: fw.risk ? String(fw.risk) : '1',
    entry: '',
    sl: '',
    tp1: '',
    tp2: '',
    lev: '500',
    comm: '',
    wr: '50',
    avgR: '2',
  });
  const userEdited = useRef(false);
  const seeded = useRef(false);
  const set = (k: keyof LotForm) => (v: string) => {
    userEdited.current = true;
    setF((p) => ({ ...p, [k]: v }));
  };

  const calc = useMemo(() => {
    const balance = num(f.balance);
    const riskPct = num(f.risk);
    const entry = num(f.entry);
    const sl = num(f.sl);
    const tp1 = num(f.tp1);
    const tp2 = num(f.tp2);
    const lev = num(f.lev);
    const comm = f.comm === '' ? 0 : num(f.comm);
    const okBal = balance > 0;
    const okRisk = riskPct > 0 && riskPct <= 100;
    const riskUsd = okBal && okRisk ? (balance * riskPct) / 100 : NaN;
    const side: 'BUY' | 'SELL' | null = entry > 0 && sl > 0 && entry !== sl ? (entry > sl ? 'BUY' : 'SELL') : null;
    const slDist = side ? Math.abs(entry - sl) : NaN;
    const commOk = comm >= 0;
    const lossPerLot = fin(slDist) && commOk ? slDist * CONTRACT_OZ + comm : NaN;
    const rawLots = fin(riskUsd) && lossPerLot > 0 ? riskUsd / lossPerLot : NaN;
    const lots = fin(rawLots) ? floorLot(rawLots) : NaN;
    const actualRisk = fin(lots) ? lots * lossPerLot : NaN;
    const tpDist = (tp: number) => {
      if (!side || !(tp > 0)) return NaN;
      const d = side === 'BUY' ? tp - entry : entry - tp;
      return d > 0 ? d : NaN;
    };
    const d1 = tpDist(tp1);
    const d2 = tpDist(tp2);
    const tp1Wrong = side !== null && tp1 > 0 && !fin(d1);
    const tp2Wrong = side !== null && tp2 > 0 && !fin(d2);
    const feeUsd = fin(lots) && commOk ? lots * comm : NaN;
    const profit = (d: number) => (fin(d) && fin(lots) && lots > 0 ? lots * CONTRACT_OZ * d - feeUsd : NaN);
    const partial = fin(d1) && fin(d2) && fin(lots) && lots > 0 ? lots * CONTRACT_OZ * (0.5 * d1 + 0.5 * d2) - feeUsd : NaN;
    const beNet = side && commOk ? (side === 'BUY' ? entry + comm / CONTRACT_OZ : entry - comm / CONTRACT_OZ) : NaN;
    const margin = fin(lots) && lots > 0 && lev > 0 && entry > 0 ? (lots * CONTRACT_OZ * entry) / lev : NaN;
    return {
      balance, riskUsd, side, slDist, slPoints: fin(slDist) ? slDist / POINT : NaN, rawLots, lots, actualRisk,
      rr1: fin(d1) ? d1 / slDist : NaN, rr2: fin(d2) ? d2 / slDist : NaN,
      p1: profit(d1), p2: profit(d2), partial, beNet, margin, feeUsd, tp1Wrong, tp2Wrong,
      tooSmall: fin(rawLots) && rawLots < 0.01,
    };
  }, [f]);

  // Kelly is cheap; the Monte Carlo runs 150 ms after the last keystroke.
  const wr = num(f.wr) / 100;
  const avgR = num(f.avgR);
  const riskPct = num(f.risk);
  const mcInputsOk = wr > 0 && wr < 1 && avgR > 0 && riskPct > 0 && riskPct < 100 && calc.balance > 0;
  const kelly = wr > 0 && wr < 1 && avgR > 0 ? (wr - (1 - wr) / avgR) * 100 : NaN;
  const expectancy = wr > 0 && wr < 1 && avgR > 0 ? wr * avgR - (1 - wr) : NaN;
  const [mc, setMc] = useState<McResult | null>(null);
  const [mcBusy, setMcBusy] = useState(false);
  useEffect(() => {
    if (!mcInputsOk) {
      setMc(null);
      return;
    }
    setMcBusy(true);
    const id = window.setTimeout(() => {
      setMc(monteCarlo(calc.balance, wr, avgR, riskPct));
      setMcBusy(false);
    }, 150);
    return () => window.clearTimeout(id);
  }, [mcInputsOk, calc.balance, wr, avgR, riskPct]);

  const atr = live.atrH1;
  // Auto-seed Entry/SL/TP1/TP2 once with live ATR → BUY defaults if blank and unedited.
  useEffect(() => {
    if (seeded.current || userEdited.current) return;
    if (f.entry || f.sl || f.tp1 || f.tp2) {
      seeded.current = true;
      return;
    }
    const spot = live.price;
    if (!spot) return;
    const applySeed = (dist: number) => {
      seeded.current = true;
      setF((p) => {
        if (p.entry || p.sl || p.tp1 || p.tp2) return p;
        return {
          ...p,
          balance: p.balance || (fw.balance ? String(fw.balance) : '10000'),
          entry: spot.toFixed(2),
          sl: (spot - dist).toFixed(2),
          tp1: (spot + dist).toFixed(2),
          tp2: (spot + 2 * dist).toFixed(2),
        };
      });
    };
    if (atr && atr > 0) {
      applySeed(atr * 1.5);
      return;
    }
    const fallbackTimer = window.setTimeout(() => {
      if (!seeded.current && !userEdited.current) {
        applySeed(Math.max(5, Math.round(spot * 0.004 * 100) / 100));
      }
    }, 500);
    return () => window.clearTimeout(fallbackTimer);
  }, [live.price, atr, f.entry, f.sl, f.tp1, f.tp2, fw.balance, setF]);

  const fillAtr = (side: 'BUY' | 'SELL') => {
    const e = num(f.entry) > 0 ? num(f.entry) : live.price;
    if (!atr || !e) return;
    const d = atr * 1.5;
    const s = side === 'BUY' ? 1 : -1;
    setF((p) => ({ ...p, entry: e.toFixed(2), sl: (e - s * d).toFixed(2), tp1: (e + s * d).toFixed(2), tp2: (e + s * 2 * d).toFixed(2) }));
  };

  const notGold = symbol !== 'XAUUSD';

  return (
    <div className="tl-stack">
      <div className="tl-split">
        <section className="v8-card">
          <div className="v8-card-head">
            <div>
              <h3>บัญชีและจุดเข้า</h3>
              <p>XAUUSD · 1 lot = 100 oz · 1 จุด = $0.01</p>
            </div>
            {calc.side ? <span className={`v8-badge ${calc.side === 'BUY' ? 'green' : 'red'}`}>{calc.side}</span> : <span className="v8-badge">ใส่ Entry และ SL</span>}
          </div>
          <div className="tl-form">
            <Field label="ทุนในบัญชี" unit="USD" value={f.balance} onChange={set('balance')} valid={(n) => n > 0} placeholder="เช่น 10000" />
            <Field label="ความเสี่ยงต่อไม้" unit="%" value={f.risk} onChange={set('risk')} valid={(n) => n > 0 && n <= 100} />
            <Field label="Leverage" unit="1:x" value={f.lev} onChange={set('lev')} valid={(n) => n >= 1} />
            <Field label="ค่าคอมต่อ lot (ไป-กลับ)" unit="USD" value={f.comm} onChange={set('comm')} placeholder="0" valid={(n) => n >= 0} />
          </div>
          <hr className="v8-divider" />
          <div className="tl-form">
            <Field label="ราคาเข้า (Entry)" value={f.entry} onChange={set('entry')} valid={(n) => n > 0} />
            <Field label="Stop Loss" value={f.sl} onChange={set('sl')} valid={(n) => n > 0} />
            <Field label="TP1 (ปิด 50%)" value={f.tp1} onChange={set('tp1')} valid={(n) => n > 0} hint={calc.tp1Wrong ? <span className="tl-red">TP1 อยู่ผิดฝั่ง</span> : undefined} />
            <Field label="TP2 (ปล่อยวิ่ง)" value={f.tp2} onChange={set('tp2')} valid={(n) => n > 0} hint={calc.tp2Wrong ? <span className="tl-red">TP2 อยู่ผิดฝั่ง</span> : undefined} />
          </div>
          <div className="v8-row tl-mt">
            <button type="button" className="v8-btn sm" disabled={!live.price} onClick={() => live.price && setF((p) => ({ ...p, entry: live.price!.toFixed(2) }))}>
              <Sparkles size={13} /> ใช้ราคาสด {live.price ? fmt(live.price) : '—'}
            </button>
            <button type="button" className="v8-btn sm" disabled={!atr || !(num(f.entry) > 0 || live.price)} onClick={() => fillAtr('BUY')}>
              ATR → BUY
            </button>
            <button type="button" className="v8-btn sm" disabled={!atr || !(num(f.entry) > 0 || live.price)} onClick={() => fillAtr('SELL')}>
              ATR → SELL
            </button>
          </div>
          <p className="tl-hint tl-mt">
            {atr ? `ATR H1 ${fmt(atr)} (${live.atrH1Src}) · SL 1.5×ATR · TP1 = 1R · TP2 = 2R` : 'ยังไม่มีค่า ATR ล่าสุด ปุ่ม ATR จึงยังใช้ไม่ได้'}
            {notGold && ` · หน้านี้คิดแบบ XAUUSD (กราฟหลักตอนนี้คือ ${symbol})`}
          </p>
        </section>

        <section className="v8-card">
          <div className="v8-card-head">
            <div>
              <h3>ขนาด Lot และผลลัพธ์</h3>
              <p>ปัดลงทีละ 0.01 · ความเสี่ยงรวมค่าคอมแล้ว</p>
            </div>
          </div>
          <div className="tl-hero">
            <span>ขนาด Lot ที่ใช้ได้</span>
            <b className={fin(calc.lots) && calc.lots > 0 ? 'v8-gold' : ''}>{fin(calc.lots) ? fmt(calc.lots, 2) : '—'}</b>
            <small>
              เสี่ยงจริง {usd(calc.actualRisk)} จากงบ {usd(calc.riskUsd)}
            </small>
          </div>
          {calc.tooSmall && <p className="tl-warn">งบความเสี่ยงไม่พอสำหรับ 0.01 lot ที่ระยะ SL นี้ ลองขยายงบหรือลดระยะ SL</p>}
          {fin(calc.margin) && calc.balance > 0 && calc.margin > calc.balance && <p className="tl-warn">มาร์จินที่ต้องใช้มากกว่าทุนในบัญชี</p>}
          <div className="tl-stats tl-mt">
            <Stat label="ระยะ SL" value={usd(calc.slDist)} sub={fin(calc.slPoints) ? `${fmt(calc.slPoints, 0)} จุด` : '—'} tone="red" />
            <Stat label="R:R TP1 / TP2" value={`${fmt(calc.rr1)} / ${fmt(calc.rr2)}`} sub="เทียบระยะ SL" />
            <Stat label="กำไรที่ TP1" value={sUsd(calc.p1)} tone={fin(calc.p1) ? 'green' : ''} sub="ปิดทั้งหมดที่ TP1" />
            <Stat label="กำไรที่ TP2" value={sUsd(calc.p2)} tone={fin(calc.p2) ? 'green' : ''} sub="ปิดทั้งหมดที่ TP2" />
            <Stat label="แบ่งปิด 50/50" value={sUsd(calc.partial)} tone={fin(calc.partial) ? 'gold' : ''} sub="TP1 ครึ่ง + TP2 ครึ่ง" />
            <Stat label="BE Net" value={fmt(calc.beNet)} sub="จุดคุ้มทุนรวมค่าคอม" />
            <Stat label="มาร์จินที่ใช้" value={usd(calc.margin)} sub={num(f.lev) > 0 ? `1:${fmt(num(f.lev), 0)}` : '—'} />
            <Stat label="ค่าคอมรวม" value={usd(calc.feeUsd)} sub="ต่อออเดอร์นี้" />
          </div>
        </section>
      </div>

      <section className="v8-card">
        <div className="v8-card-head">
          <div>
            <h3>Kelly และ Monte Carlo</h3>
            <p>
              จำลอง {fmt(MC_PATHS, 0)} เส้นทาง × {MC_TRADES} ไม้ · ถือว่าล้มเมื่อย่อจากจุดสูงสุด ≥ {MC_RUIN_DD * 100}% · เสี่ยงคงที่ {pct(riskPct, 2)} ของทุนปัจจุบัน
            </p>
          </div>
          {mcBusy && <span className="v8-badge">กำลังคำนวณ</span>}
        </div>
        <div className="tl-split even">
          <div className="tl-form">
            <Field label="Win rate ของระบบ" unit="%" value={f.wr} onChange={set('wr')} valid={(n) => n > 0 && n < 100} />
            <Field label="R เฉลี่ยต่อไม้ที่ชนะ" unit="R" value={f.avgR} onChange={set('avgR')} valid={(n) => n > 0} />
          </div>
          <div className="tl-stats">
            <Stat label="Full Kelly" value={pct(kelly)} tone={fin(kelly) && kelly > 0 ? 'green' : fin(kelly) ? 'red' : ''} sub={fin(kelly) && kelly <= 0 ? 'ระบบนี้ยังไม่มีความได้เปรียบ' : 'สัดส่วนสูงสุดตามทฤษฎี'} />
            <Stat label="Half Kelly" value={fin(kelly) ? pct(Math.max(0, kelly / 2)) : '—'} sub="ระดับที่ใช้จริงได้ปลอดภัยกว่า" />
            <Stat label="ค่าคาดหวังต่อไม้" value={fin(expectancy) ? `${expectancy > 0 ? '+' : ''}${fmt(expectancy)}R` : '—'} tone={fin(expectancy) ? (expectancy > 0 ? 'green' : 'red') : ''} />
            <Stat label="โอกาสล้ม (DD ≥ 50%)" value={mc ? pct(mc.ruinPct) : '—'} tone={mc ? (mc.ruinPct > 5 ? 'red' : 'green') : ''} sub={mc ? `จบด้วยกำไร ${pct(mc.profitPct, 0)} ของเส้นทาง` : 'ใส่ข้อมูลให้ครบ'} />
            <Stat label="ทุนกลาง (มัธยฐาน)" value={mc ? usd(mc.median, 0) : '—'} tone="gold" sub={mc ? `ช่วง 10–90%: ${usd(mc.p10, 0)} – ${usd(mc.p90, 0)}` : `หลัง ${MC_TRADES} ไม้`} />
          </div>
        </div>
      </section>

      <section className="v8-card soft">
        <div className="v8-row between">
          <div className="tl-inline">
            <ShieldCheck size={16} className="v8-gold" />
            <div>
              <b>Firewall บัญชี</b>
              <p className="tl-hint">
                ตั้งไว้: ทุน {fw.balance ? usd(fw.balance, 0) : '—'} · เสี่ยง {fw.risk ? pct(fw.risk, 2) : '—'} ต่อไม้
              </p>
            </div>
          </div>
          <div className="v8-row">
            <button
              type="button"
              className="v8-btn sm"
              onClick={() => {
                const next = firewallDefaults();
                setFw(next);
                setF((p) => ({ ...p, balance: next.balance ? String(next.balance) : p.balance, risk: next.risk ? String(next.risk) : p.risk }));
              }}
            >
              ใช้ค่าจาก Firewall
            </button>
            <button type="button" className="v8-btn sm" onClick={onOpenFirewall}>
              ตั้งค่า Firewall / บันทึกเทรด
            </button>
            <button type="button" className="v8-btn sm" onClick={onOpenVoice}>
              <Mic size={13} /> ผู้ช่วยเสียง
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
