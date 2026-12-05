import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  Mic,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { apiPost } from '../api';
import { getActiveFirewallConfig } from '../cloudFallback';
import { JournalPage } from './JournalPage';
import { TermHint } from './TermHint';

interface Props {
  symbol: string;
  livePrice?: number;
  termData?: any;
  onFirewallUpdated?: () => void;
  onOpenVoice: () => void;
}

const PRETRADE_GATES = [
  { id: 'trend', label: 'ทิศทางตรงกับโครงสร้าง H1/H4 (ไม่สวนเทรนด์หลัก)' },
  { id: 'adr', label: 'ยังไม่ไล่ราคากลางทาง / ADR ยังไม่เต็ม (>85% ต้องรอย่อ)' },
  { id: 'news', label: 'เช็กปฏิทินแล้ว ไม่อยู่ในช่วง ±15 นาทีของข่าวแดงสหรัฐฯ' },
  { id: 'rr', label: 'ระยะกำไรคุ้มความเสี่ยง (R:R ≥ 1.5 หรือมีจุดแบ่งปิด TP1 + BE)' },
  { id: 'risk', label: 'ขนาด Lot คุมความเสี่ยงไม่เกิน 1%–2% ของพอร์ตจริง' },
  { id: 'mind', label: 'สภาวะอารมณ์สงบ ไม่ได้เทรดเพื่อเอาคืนไม้ที่เพิ่งแพ้ (Zero Tilt)' },
];

const DD_LEVELS = [5, 10, 15, 20, 30, 50];

export const ToolsPortfolioPage: React.FC<Props> = ({ symbol, livePrice, termData, onFirewallUpdated, onOpenVoice }) => {
  const [view, setView] = useState<'calc' | 'journal' | 'mobile'>('calc');

  // Calculator mode: price levels (Entry/SL/TP1/TP2) OR classic pips
  const [calcMode, setCalcMode] = useState<'price' | 'pips'>('price');
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [balance, setBalance] = useState(() => Number(getActiveFirewallConfig().account_balance || 10000));
  const [riskPct, setRiskPct] = useState(() => Number(getActiveFirewallConfig().max_risk_per_trade_pct || 1.0));
  const [leverage, setLeverage] = useState<number>(500);
  const [commissionPerLot, setCommissionPerLot] = useState<number>(7);
  const [slPips, setSlPips] = useState(150);

  const spotRef = Number(livePrice || termData?.market?.price) || 0;
  const pipSize = symbol === 'XAUUSD' ? 0.1 : symbol === 'EURUSD' ? 0.0001 : symbol === 'USDJPY' ? 0.01 : 1.0;

  // Price fields stay empty until a real quote arrives.
  const [entryPrice, setEntryPrice] = useState('');
  const [slPrice, setSlPrice] = useState('');
  const [tp1Price, setTp1Price] = useState('');
  const [tp2Price, setTp2Price] = useState('');
  const [calcError, setCalcError] = useState('');

  const [winRate, setWinRate] = useState(55);
  const [rr, setRr] = useState(2.0);
  const [posRes, setPosRes] = useState<any>(null);
  const [kellyRes, setKellyRes] = useState<any>(null);
  const [mcRes, setMcRes] = useState<any>(null);

  // Pre-Trade 6-Gate Checklist state
  const [checkedGates, setCheckedGates] = useState<Record<string, boolean>>({});
  const checkedCount = Object.values(checkedGates).filter(Boolean).length;

  // PWA QR Code state
  const [qrSvg, setQrSvg] = useState('');
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [installNote, setInstallNote] = useState('');

  const appUrl = useMemo(() => {
    if (typeof window !== 'undefined' && window.location.protocol.startsWith('http') && !window.location.hostname.includes('localhost')) {
      return window.location.origin + window.location.pathname;
    }
    return 'https://tradelikeaboss.pages.dev/';
  }, []);

  const syncFromLiveSpot = (nextSide: 'BUY' | 'SELL' = side) => {
    const px = spotRef;
    const step = symbol === 'XAUUSD' ? 15 : symbol === 'EURUSD' ? 0.0025 : symbol === 'USDJPY' ? 0.35 : 500;
    const dec = symbol === 'EURUSD' ? 5 : 2;
    setSide(nextSide);
    if (!px) {
      setEntryPrice('');
      setSlPrice('');
      setTp1Price('');
      setTp2Price('');
      return;
    }
    setEntryPrice(px.toFixed(dec));
    if (nextSide === 'BUY') {
      setSlPrice((px - step).toFixed(dec));
      setTp1Price((px + step * 1.5).toFixed(dec));
      setTp2Price((px + step * 2.5).toFixed(dec));
    } else {
      setSlPrice((px + step).toFixed(dec));
      setTp1Price((px - step * 1.5).toFixed(dec));
      setTp2Price((px - step * 2.5).toFixed(dec));
    }
  };

  useEffect(() => {
    syncFromLiveSpot('BUY');
  }, [symbol, spotRef > 0]);

  const effectiveSlPips = useMemo(() => {
    if (calcMode === 'pips') return Math.max(1, slPips);
    const e = parseFloat(entryPrice);
    const s = parseFloat(slPrice);
    if (!Number.isFinite(e) || !Number.isFinite(s) || Math.abs(e - s) < 1e-6) return Math.max(1, slPips);
    return Math.max(1, +(Math.abs(e - s) / pipSize).toFixed(1));
  }, [calcMode, slPips, entryPrice, slPrice, pipSize]);

  const pricePlan = useMemo(() => {
    const e = parseFloat(entryPrice) || spotRef;
    if (!e) return { rr1: 0, rr2: 0, feeUsd: 0, riskNetUsd: 0, tp1Gross: 0, tp2Gross: 0, partialTotalNet: 0, partialBeNet: 0, slDistUsd: 0 };
    const s = parseFloat(slPrice) || (e - 15 * pipSize);
    const t1 = parseFloat(tp1Price) || (e + 20 * pipSize);
    const t2 = parseFloat(tp2Price) || (e + 35 * pipSize);
    const slDist = Math.max(pipSize, Math.abs(e - s));
    const tp1Dist = Math.abs(t1 - e);
    const tp2Dist = Math.abs(t2 - e);
    const rr1 = +(tp1Dist / slDist).toFixed(2);
    const rr2 = +(tp2Dist / slDist).toFixed(2);
    const lots = Number(posRes?.recommended_lots || 0.01);
    const pipVal = Number(posRes?.pip_value_per_lot || 10);
    const feeUsd = +(lots * commissionPerLot).toFixed(2);
    const riskNetUsd = +(lots * (slDist / pipSize) * pipVal + feeUsd).toFixed(2);
    const tp1Gross = +(lots * (tp1Dist / pipSize) * pipVal).toFixed(2);
    const tp2Gross = +(lots * (tp2Dist / pipSize) * pipVal).toFixed(2);
    // Partial TP strategy: close 50% at TP1, move SL to BE, let 50% run to TP2
    const partialTotalNet = +(tp1Gross * 0.5 + tp2Gross * 0.5 - feeUsd).toFixed(2);
    const partialBeNet = +(tp1Gross * 0.5 - feeUsd).toFixed(2);
    return { rr1, rr2, feeUsd, riskNetUsd, tp1Gross, tp2Gross, partialTotalNet, partialBeNet, slDistUsd: +slDist.toFixed(symbol === 'EURUSD' ? 5 : 2) };
  }, [entryPrice, slPrice, tp1Price, tp2Price, posRes, commissionPerLot, pipSize, spotRef, symbol]);

  const runCalc = async (
    bal = balance,
    rP = riskPct,
    sl = effectiveSlPips,
    wr = winRate,
    rRatio = calcMode === 'price' && pricePlan.rr2 >= 0.5 ? pricePlan.rr2 : rr
  ) => {
    const entryNum = parseFloat(entryPrice) || spotRef;
    try {
      const [p, k, m] = await Promise.all([
        apiPost('/api/calc/position', {
          account_balance: bal,
          risk_pct: rP,
          sl_pips: sl,
          symbol,
          entry_price: entryNum || undefined,
          leverage,
        }),
        apiPost('/api/calc/kelly', { win_rate_pct: wr, reward_risk: rRatio, risk_pct: rP }),
        apiPost('/api/calc/montecarlo', { account_balance: bal, risk_pct: rP, win_rate_pct: wr, reward_risk: rRatio }),
      ]);
      setPosRes(p);
      setKellyRes(k);
      setMcRes(m);
      setCalcError('');
    } catch (e: any) {
      setPosRes(null);
      setCalcError(e?.message || 'คำนวณไม่สำเร็จ');
    }
  };

  useEffect(() => {
    runCalc();
  }, [symbol, calcMode, leverage]);

  useEffect(() => {
    QRCode.toString(appUrl, { type: 'svg', margin: 1, width: 160, color: { dark: '#0f172a', light: '#ffffff' } })
      .then(setQrSvg)
      .catch(() => {});
  }, [appUrl]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPwa = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallNote(choice?.outcome === 'accepted' ? 'ติดตั้งแอป TLaB OS ลงเครื่องเรียบร้อย ✓' : 'ยกเลิกการติดตั้ง — เพิ่มลงหน้าจอโฮมได้ทุกเมื่อ');
      setInstallPrompt(null);
      return;
    }
    setInstallNote('iPhone (Safari): กดปุ่มแชร์ (↑) → เพิ่มไปยังหน้าจอโฮม | Android (Chrome): กดเมนู ⋮ → ติดตั้งแอป');
  };

  const maxLosses5Pct = Math.max(1, Math.floor(5 / Math.max(0.1, riskPct)));
  const maxLosses10Pct = Math.max(1, Math.floor(10 / Math.max(0.1, riskPct)));

  return (
    <div className="stack-md">
      <div className="subtab-bar" style={{ marginBottom: 4 }}>
        <button className={`subtab-btn ${view === 'calc' ? 'active' : ''}`} onClick={() => setView('calc')}>
          <Calculator size={14} /> คำนวณ Lot · Partial TP · Checklist
        </button>
        <button className={`subtab-btn ${view === 'journal' ? 'active' : ''}`} onClick={() => setView('journal')}>
          <ShieldCheck size={14} /> บันทึกเทรด &amp; Firewall
        </button>
        <button className={`subtab-btn ${view === 'mobile' ? 'active' : ''}`} onClick={() => setView('mobile')}>
          <Smartphone size={14} /> แอปมือถือ (PWA) &amp; ผู้ช่วยเสียง
        </button>
      </div>

      {/* ========================================================= */}
      {/* SECTION 1: INSTITUTIONAL PRE-TRADE EXECUTION SUITE        */}
      {/* ========================================================= */}
      {view === 'calc' && (
        <div className="stack-md">
          <div className="grid-2">
            {/* Left: Position Size + Price/Pips Mode + Partial TP Planner */}
            <div className="card stack-md">
              <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>คำนวณขนาด Lot &amp; วางแผนเข้าไม้ ({symbol})</h2>
                  <p className="text-muted" style={{ margin: '3px 0 0', fontSize: 12 }}>
                    สูตรคณิตศาสตร์ 100% พร้อม Margin, ค่าธรรมเนียม และแผนแบ่งปิด TP1/TP2 + บังหน้าทุน (BE)
                  </p>
                </div>
                <div className="wrap" style={{ gap: 5 }}>
                  <button className={`pill ${calcMode === 'price' ? 'active' : ''}`} onClick={() => setCalcMode('price')}>
                    ใส่ราคา Entry/SL/TP
                  </button>
                  <button className={`pill ${calcMode === 'pips' ? 'active' : ''}`} onClick={() => setCalcMode('pips')}>
                    ใส่ระยะ Pips
                  </button>
                </div>
              </div>

              <div className="grid-3">
                <div>
                  <label className="text-muted" style={{ fontSize: 11.5 }}>ทุนพอร์ต ($)</label>
                  <input className="input mono" type="number" value={balance} onChange={(e) => setBalance(Math.max(50, Number(e.target.value)))} />
                </div>
                <div>
                  <label className="text-muted" style={{ fontSize: 11.5 }}>ความเสี่ยงต่อไม้ (%)</label>
                  <input className="input mono" type="number" step="0.1" value={riskPct} onChange={(e) => setRiskPct(Math.max(0.1, Math.min(20, Number(e.target.value))))} />
                </div>
                <div>
                  <label className="text-muted" style={{ fontSize: 11.5 }}>Leverage พอร์ต</label>
                  <select className="select mono" value={leverage} onChange={(e) => setLeverage(Number(e.target.value))}>
                    <option value={30}>1:30 (Strict)</option>
                    <option value={100}>1:100 (Prop)</option>
                    <option value={200}>1:200</option>
                    <option value={500}>1:500</option>
                    <option value={1000}>1:1000</option>
                  </select>
                </div>
              </div>

              {calcMode === 'price' ? (
                <div className="card-soft stack-sm">
                  <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                    <div className="wrap" style={{ gap: 5 }}>
                      <button
                        className={`pill ${side === 'BUY' ? 'active' : ''}`}
                        style={side === 'BUY' ? { background: 'var(--green)', color: '#fff', borderColor: 'var(--green)' } : undefined}
                        onClick={() => syncFromLiveSpot('BUY')}
                      >
                        แผน BUY
                      </button>
                      <button
                        className={`pill ${side === 'SELL' ? 'active' : ''}`}
                        style={side === 'SELL' ? { background: 'var(--red)', color: '#fff', borderColor: 'var(--red)' } : undefined}
                        onClick={() => syncFromLiveSpot('SELL')}
                      >
                        แผน SELL
                      </button>
                    </div>
                    <button className="pill" style={{ fontSize: 11 }} disabled={!spotRef} onClick={() => syncFromLiveSpot(side)}>
                      <Sparkles size={11} /> {spotRef ? `ดึงราคาล่าสุด ($${spotRef.toFixed(symbol === 'EURUSD' ? 5 : 2)})` : 'ยังไม่มีราคาล่าสุด'}
                    </button>
                  </div>
                  <div className="grid-4 mono" style={{ gap: 8 }}>
                    <div>
                      <label className="text-muted" style={{ fontSize: 10.5 }}>ราคาเข้า (Entry)</label>
                      <input className="input mono" type="number" step="0.1" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} />
                    </div>
                    <div>
                      <label className="text-red" style={{ fontSize: 10.5, fontWeight: 700 }}>Stop Loss (SL)</label>
                      <input className="input mono" type="number" step="0.1" value={slPrice} onChange={(e) => setSlPrice(e.target.value)} />
                    </div>
                    <div>
                      <label className="text-green" style={{ fontSize: 10.5, fontWeight: 700 }}>TP1 (แบ่งปิด 50%)</label>
                      <input className="input mono" type="number" step="0.1" value={tp1Price} onChange={(e) => setTp1Price(e.target.value)} />
                    </div>
                    <div>
                      <label className="text-gold" style={{ fontSize: 10.5, fontWeight: 700 }}>TP2 (รันเทรนด์)</label>
                      <input className="input mono" type="number" step="0.1" value={tp2Price} onChange={(e) => setTp2Price(e.target.value)} />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid-3">
                  <div>
                    <label className="text-muted" style={{ fontSize: 11.5 }}>ระยะ SL (Pips)</label>
                    <input className="input mono" type="number" value={slPips} onChange={(e) => setSlPips(Math.max(1, Number(e.target.value)))} />
                  </div>
                  <div>
                    <label className="text-muted" style={{ fontSize: 11.5 }}>Win Rate (%)</label>
                    <input className="input mono" type="number" value={winRate} onChange={(e) => setWinRate(Number(e.target.value))} />
                  </div>
                  <div>
                    <label className="text-muted" style={{ fontSize: 11.5 }}>เป้าหมาย R:R</label>
                    <input className="input mono" type="number" step="0.1" value={rr} onChange={(e) => setRr(Number(e.target.value))} />
                  </div>
                </div>
              )}

              <div className="grid-3">
                <div>
                  <label className="text-muted" style={{ fontSize: 11 }}>ค่าคอมมิชชัน ($/Lot)</label>
                  <input className="input mono" type="number" step="0.5" value={commissionPerLot} onChange={(e) => setCommissionPerLot(Math.max(0, Number(e.target.value)))} />
                </div>
                <div>
                  <label className="text-muted" style={{ fontSize: 11 }}>Win Rate ระบบ (%)</label>
                  <input className="input mono" type="number" value={winRate} onChange={(e) => setWinRate(Number(e.target.value))} />
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <button className="btn btn-gold" style={{ width: '100%' }} onClick={() => runCalc()}>
                    คำนวณ Lot &amp; แผนทันที
                  </button>
                </div>
              </div>

              {calcError && <div className="card-soft" style={{ borderColor: 'var(--red)', fontSize: 12 }}>{calcError}</div>}

              {posRes && (
                <div className="card-tint stack-sm" style={{ borderLeft: '4px solid var(--gold)' }}>
                  <div className="row-between">
                    <span className="text-muted" style={{ fontSize: 12 }}>ขนาด Lot ที่ปลอดภัยสำหรับ {symbol} (SL {effectiveSlPips} pips)</span>
                    <span className="tag tag-green mono">tlab-calc ✓</span>
                  </div>
                  <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                    <div className="mono" style={{ fontSize: 32, fontWeight: 900, color: 'var(--gold)', lineHeight: 1.1 }}>
                      {posRes.recommended_lots} Lots
                    </div>
                    <div className="mono" style={{ textAlign: 'right', fontSize: 11.5 }}>
                      <div>มาร์จินที่ใช้: <strong>{posRes.estimated_margin_usd ? `$${Number(posRes.estimated_margin_usd).toLocaleString()}` : '—'}</strong> (1:{leverage})</div>
                      <div className="text-muted">ค่าคอมฯ โดยประมาณ: ${pricePlan.feeUsd}</div>
                    </div>
                  </div>
                  <div className="grid-3 mono" style={{ gap: 8, marginTop: 4 }}>
                    <div className="card-soft" style={{ padding: '7px 9px' }}>
                      <div className="text-muted" style={{ fontSize: 10 }}>เสี่ยงสุทธิเมื่อชน SL</div>
                      <strong className="text-red">-${pricePlan.riskNetUsd.toLocaleString()}</strong>
                    </div>
                    <div className="card-soft" style={{ padding: '7px 9px' }}>
                      <div className="text-muted" style={{ fontSize: 10 }}>ปิด 50% TP1 + ชน BE</div>
                      <strong className="text-green">+${pricePlan.partialBeNet.toLocaleString()} ({pricePlan.rr1}R)</strong>
                    </div>
                    <div className="card-soft" style={{ padding: '7px 9px' }}>
                      <div className="text-muted" style={{ fontSize: 10 }}>กำไรเต็ม 50/50 TP1+TP2</div>
                      <strong className="text-gold">+${pricePlan.partialTotalNet.toLocaleString()} ({pricePlan.rr2}R)</strong>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right: Half-Kelly, 50-Trade Monte Carlo & Drawdown Survival */}
            <div className="card stack-md">
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                  <TermHint label="ประเมินโอกาสโตพอร์ต (Half-Kelly & Monte Carlo)" term="KELLY" />
                </h2>
                <p className="text-muted" style={{ margin: '4px 0 0', fontSize: 12.5 }}>
                  จำลองการเทรด 50 ไม้ข้างหน้า 500 รอบ เพื่อดูโอกาสติดลบหนัก 10% (Risk of Ruin)
                </p>
              </div>

              <div className="grid-3 mono">
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 10.5 }}>Half-Kelly แนะนำ</div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--green)' }}>
                    {kellyRes ? `${kellyRes.half_kelly_pct}%` : '—'}
                  </div>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 10.5 }}>พอร์ตกลางหลัง 50 ไม้</div>
                  <div style={{ fontSize: 22, fontWeight: 800 }}>
                    {mcRes ? `$${Number(mcRes.median_final_equity).toLocaleString()}` : '—'}
                  </div>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 10.5 }}>โอกาส DD ≥ 10%</div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: (mcRes?.prob_hit_ruin_dd_pct || 0) > 15 ? 'var(--red)' : 'var(--green)' }}>
                    {mcRes ? `${mcRes.prob_hit_ruin_dd_pct}%` : '—'}
                  </div>
                </div>
              </div>

              {mcRes?.sample_paths?.length > 0 && (() => {
                const paths: number[][] = mcRes.sample_paths;
                const flat = paths.flat();
                const mn = Math.min(...flat), mx = Math.max(...flat);
                return (
                  <svg viewBox="0 0 420 145" style={{ width: '100%', height: 145, background: 'var(--surface-2)', borderRadius: 12 }}>
                    {paths.slice(0, 18).map((p, idx) => (
                      <polyline
                        key={idx}
                        fill="none"
                        stroke={p[p.length - 1] >= balance ? 'rgba(22,199,132,0.52)' : 'rgba(244,63,94,0.45)'}
                        strokeWidth="1.3"
                        points={p
                          .map((v, i) => `${(12 + (i / (p.length - 1)) * 396).toFixed(1)},${(132 - ((v - mn) / Math.max(1, mx - mn)) * 116).toFixed(1)}`)
                          .join(' ')}
                      />
                    ))}
                  </svg>
                );
              })()}

              {/* Prop-Firm Consecutive Loss & Drawdown Recovery Table */}
              <div className="card-soft stack-sm" style={{ gap: 6 }}>
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <strong style={{ fontSize: 12.5 }}>ตารางกู้พอร์ต (Drawdown Recovery) &amp; โควตาแพ้ติดกัน</strong>
                  <span className="tag tag-gold mono" style={{ fontSize: 10.5 }}>
                    เสี่ยง {riskPct}% → แพ้ได้ {maxLosses5Pct} ไม้ (-5%) / {maxLosses10Pct} ไม้ (-10%)
                  </span>
                </div>
                <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 5, textAlign: 'center', fontSize: 11 }}>
                  {DD_LEVELS.map((dd) => {
                    const need = +((dd / (100 - dd)) * 100).toFixed(1);
                    return (
                      <div key={dd} style={{ background: 'var(--surface)', borderRadius: 8, padding: '6px 4px', border: '1px solid var(--border)' }}>
                        <div className="text-red" style={{ fontWeight: 800 }}>-{dd}%</div>
                        <div className="text-muted" style={{ fontSize: 9.5 }}>ต้องคืน</div>
                        <div className="text-green" style={{ fontWeight: 700 }}>+{need}%</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* 6-GATE PRE-TRADE DISCIPLINE CHECKLIST (TradeZella Style) */}
          <div className="card stack-sm" style={{ borderLeft: `4px solid ${checkedCount === PRETRADE_GATES.length ? 'var(--green)' : 'var(--gold)'}` }}>
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div className="wrap" style={{ gap: 7 }}>
                <ClipboardCheck size={17} className="text-gold" />
                <strong style={{ fontSize: 15.5 }}>เช็กลิสต์ 6 ด่านก่อนกดออเดอร์ (Pre-Trade Discipline Routine)</strong>
              </div>
              <div className="wrap" style={{ gap: 6 }}>
                <span className={`tag mono ${checkedCount === PRETRADE_GATES.length ? 'tag-green' : checkedCount >= 4 ? 'tag-gold' : 'tag-red'}`}>
                  {checkedCount === PRETRADE_GATES.length ? (
                    <><CheckCircle2 size={12} /> ผ่านครบ 6/6 · พร้อมเทรด A+ Setup</>
                  ) : (
                    <><ShieldAlert size={12} /> ผ่าน {checkedCount}/6 ด่าน · ตรวจสอบให้ครบก่อนเข้าไม้</>
                  )}
                </span>
                {checkedCount > 0 && (
                  <button className="pill" style={{ fontSize: 11 }} onClick={() => setCheckedGates({})}>
                    รีเซ็ตเช็กลิสต์
                  </button>
                )}
              </div>
            </div>
            <div className="grid-3" style={{ gap: 8 }}>
              {PRETRADE_GATES.map((g) => {
                const ok = Boolean(checkedGates[g.id]);
                return (
                  <label
                    key={g.id}
                    className="card-soft"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      cursor: 'pointer',
                      fontSize: 12.5,
                      borderColor: ok ? 'var(--green)' : 'var(--border)',
                      background: ok ? 'var(--green-soft)' : 'var(--surface-2)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={ok}
                      onChange={(e) => setCheckedGates((prev) => ({ ...prev, [g.id]: e.target.checked }))}
                      style={{ marginTop: 3 }}
                    />
                    <span>{g.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SECTION 2: TRADING JOURNAL & 5-GATE RISK FIREWALL         */}
      {/* ========================================================= */}
      {view === 'journal' && (
        <JournalPage livePrice={livePrice} onFirewallUpdated={onFirewallUpdated} />
      )}

      {/* ========================================================= */}
      {/* SECTION 3: INSTALLABLE PWA + QR CODE + TLAB VOICE         */}
      {/* ========================================================= */}
      {view === 'mobile' && (
        <div className="grid-2">
          <div className="card stack-md">
            <div>
              <span className="tag tag-gold" style={{ marginBottom: 8 }}>ใช้งานเหมือนแอปมือถือ (PWA)</span>
              <h2 style={{ margin: '6px 0 0', fontSize: 22, fontWeight: 800 }}>พก TLaB OS ไว้บนหน้าจอมือถือ</h2>
              <p className="text-muted" style={{ fontSize: 13, marginTop: 6, lineHeight: 1.6 }}>
                ติดตั้งเป็นเว็บแอปได้ทั้ง iPhone และ Android ไม่ต้องโหลดผ่านสโตร์ เปิดเช็กราคาทองโลก ทองไทย แผนเช้า และคำนวณ Lot ได้ทันที
              </p>
            </div>

            <div className="wrap" style={{ gap: 10 }}>
              <button className="btn btn-gold" onClick={handleInstallPwa}>
                <Download size={15} /> ติดตั้งแอปลงเครื่อง
              </button>
              <a href={appUrl} target="_blank" rel="noreferrer" className="btn btn-outline" style={{ textDecoration: 'none' }}>
                เปิดลิงก์เว็บแอป <ExternalLink size={13} />
              </a>
            </div>

            {installNote && (
              <div className="card-soft" style={{ fontSize: 12.5, borderLeft: '3px solid var(--gold)' }}>{installNote}</div>
            )}

            <div className="card-soft" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 14 }}>
              <div
                style={{ width: 124, height: 124, borderRadius: 12, background: '#ffffff', padding: 6, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border)' }}
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
              <div className="stack-sm" style={{ gap: 4 }}>
                <strong style={{ fontSize: 14 }}>สแกนด้วยกล้องมือถือ</strong>
                <div className="text-muted" style={{ fontSize: 12 }}>
                  Android: Chrome → ติดตั้งแอป · iPhone: Safari → กดแชร์ (↑) → เพิ่มไปยังหน้าจอโฮม
                </div>
                <div className="mono text-gold" style={{ fontSize: 10.5, wordBreak: 'break-all' }}>{appUrl}</div>
              </div>
            </div>
          </div>

          <div className="card stack-md">
            <div>
              <span className="tag tag-ai" style={{ marginBottom: 8 }}>TLAB Voice · ผู้ช่วยเสียง &amp; กราฟ</span>
              <h2 style={{ margin: '6px 0 0', fontSize: 22, fontWeight: 800 }}>พูดถามภาษาไทย หรือแนบรูปกราฟ</h2>
              <p className="text-muted" style={{ fontSize: 13, marginTop: 6, lineHeight: 1.6 }}>
                ใช้ปุ่มไมโครโฟนถามเรื่องราคาทองไทย โซน Order Flow หรือสั่งคำนวณ Lot ด้วยเสียงได้เลย พร้อมเปิดเสียงอ่านคำตอบภาษาไทยและแนบรูปกราฟให้ช่วยเช็กโครงสร้าง
              </p>
            </div>

            <div className="stack-sm" style={{ fontSize: 12.5 }}>
              <div className="card-soft">• "สรุปแผนทองวันนี้และโซน Order Flow"</div>
              <div className="card-soft">• "ราคาทองแท่งไทย 96.5% ตอนนี้เท่าไร"</div>
              <div className="card-soft">• "คำนวณ Lot พอร์ต 20000 เสี่ยง 1% SL 150"</div>
            </div>

            <button className="btn btn-gold" onClick={onOpenVoice} style={{ marginTop: 'auto' }}>
              <Mic size={15} /> เปิดผู้ช่วยเสียง TLAB Voice ตอนนี้
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
