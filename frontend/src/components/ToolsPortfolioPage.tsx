import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Calculator, Download, ExternalLink, Mic, ShieldCheck, Smartphone } from 'lucide-react';
import { apiPost } from '../api';
import { getActiveFirewallConfig } from '../cloudFallback';
import { JournalPage } from './JournalPage';
import { TermHint } from './TermHint';

interface Props {
  symbol: string;
  livePrice?: number;
  onFirewallUpdated?: () => void;
  onOpenVoice: () => void;
}

export const ToolsPortfolioPage: React.FC<Props> = ({ symbol, livePrice, onFirewallUpdated, onOpenVoice }) => {
  const [view, setView] = useState<'calc' | 'journal' | 'mobile'>('calc');

  // Deterministic Lot & Kelly Calculator state
  const [balance, setBalance] = useState(() => Number(getActiveFirewallConfig().account_balance || 10000));
  const [riskPct, setRiskPct] = useState(() => Number(getActiveFirewallConfig().max_risk_per_trade_pct || 1.0));
  const [slPips, setSlPips] = useState(150);
  const [winRate, setWinRate] = useState(55);
  const [rr, setRr] = useState(2.0);
  const [posRes, setPosRes] = useState<any>(null);
  const [kellyRes, setKellyRes] = useState<any>(null);
  const [mcRes, setMcRes] = useState<any>(null);

  // PWA QR Code state
  const [qrSvg, setQrSvg] = useState('');
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [installNote, setInstallNote] = useState('');

  const appUrl = useMemo(() => {
    if (typeof window !== 'undefined' && window.location.protocol.startsWith('http') && !window.location.hostname.includes('localhost')) {
      return window.location.origin + window.location.pathname;
    }
    return 'https://boss4862-pro.github.io/tlab-os/';
  }, []);

  const runCalc = async (bal = balance, rP = riskPct, sl = slPips, wr = winRate, rRatio = rr) => {
    const [p, k, m] = await Promise.all([
      apiPost('/api/calc/position', { account_balance: bal, risk_pct: rP, sl_pips: sl, symbol }),
      apiPost('/api/calc/kelly', { win_rate_pct: wr, reward_risk: rRatio, risk_pct: rP }),
      apiPost('/api/calc/montecarlo', { account_balance: bal, risk_pct: rP, win_rate_pct: wr, reward_risk: rRatio }),
    ]);
    setPosRes(p);
    setKellyRes(k);
    setMcRes(m);
  };

  useEffect(() => {
    runCalc();
  }, [symbol]);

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

  return (
    <div className="stack-md">
      {/* Clean 3-Section Switch (ZERO MCP dev toggles, ZERO Community spam!) */}
      <div className="subtab-bar" style={{ marginBottom: 4 }}>
        <button className={`subtab-btn ${view === 'calc' ? 'active' : ''}`} onClick={() => setView('calc')}>
          <Calculator size={14} /> คำนวณ Lot &amp; ความเสี่ยง
        </button>
        <button className={`subtab-btn ${view === 'journal' ? 'active' : ''}`} onClick={() => setView('journal')}>
          <ShieldCheck size={14} /> บันทึกเทรด &amp; Firewall
        </button>
        <button className={`subtab-btn ${view === 'mobile' ? 'active' : ''}`} onClick={() => setView('mobile')}>
          <Smartphone size={14} /> แอปมือถือ (PWA) &amp; ผู้ช่วยเสียง
        </button>
      </div>

      {/* ========================================================= */}
      {/* SECTION 1: DETERMINISTIC LOT + HALF-KELLY + MONTE CARLO   */}
      {/* ========================================================= */}
      {view === 'calc' && (
        <div className="grid-2">
          <div className="card stack-md">
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>คำนวณขนาด Lot ที่ปลอดภัย (Deterministic)</h2>
              <p className="text-muted" style={{ margin: '4px 0 0', fontSize: 12.5 }}>
                คำนวณด้วยสูตรคณิตศาสตร์แม่นยำ 100% ก่อนกดออเดอร์ {symbol} เพื่อไม่ให้เผลอ Over-lot
              </p>
            </div>

            <div className="grid-3">
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>ทุนพอร์ต ($)</label>
                <input className="input mono" type="number" value={balance} onChange={(e) => setBalance(Number(e.target.value))} />
              </div>
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>ความเสี่ยงต่อไม้ (%)</label>
                <input className="input mono" type="number" step="0.1" value={riskPct} onChange={(e) => setRiskPct(Number(e.target.value))} />
              </div>
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>ระยะ SL (Pips)</label>
                <input className="input mono" type="number" value={slPips} onChange={(e) => setSlPips(Number(e.target.value))} />
              </div>
            </div>

            <div className="grid-2">
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>Win Rate โดยประมาณ (%)</label>
                <input className="input mono" type="number" value={winRate} onChange={(e) => setWinRate(Number(e.target.value))} />
              </div>
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>อัตราส่วนกำไร:ขาดทุน (R:R)</label>
                <input className="input mono" type="number" step="0.1" value={rr} onChange={(e) => setRr(Number(e.target.value))} />
              </div>
            </div>

            <button className="btn btn-gold" onClick={() => runCalc()}>
              คำนวณ Lot &amp; จำลองความเสี่ยงทันที
            </button>

            {posRes && (
              <div className="card-tint stack-sm" style={{ borderLeft: '4px solid var(--gold)' }}>
                <div className="row-between">
                  <span className="text-muted" style={{ fontSize: 12 }}>ขนาด Lot ที่แนะนำสำหรับ {symbol}</span>
                  <span className="tag tag-green mono">tlab-calc ✓</span>
                </div>
                <div className="mono" style={{ fontSize: 32, fontWeight: 900, color: 'var(--gold)' }}>
                  {posRes.recommended_lots} Lots
                </div>
                <div className="text-muted mono" style={{ fontSize: 12 }}>
                  ความเสี่ยงจริงเมื่อชน SL: <strong style={{ color: 'var(--fg)' }}>${posRes.actual_risk_usd}</strong> ({riskPct}% ของพอร์ต ${balance.toLocaleString()})
                </div>
              </div>
            )}
          </div>

          {/* Right: Half-Kelly & 50-Trade Monte Carlo Stress Test */}
          <div className="card stack-md">
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                <TermHint label="ประเมินโอกาสโตพอร์ต (Half-Kelly & Monte Carlo)" term="KELLY" />
              </h2>
              <p className="text-muted" style={{ margin: '4px 0 0', fontSize: 12.5 }}>
                จำลองการเทรด 50 ไม้ข้างหน้า 400 รอบ เพื่อดูโอกาสติดลบหนัก 10% (Risk of Ruin)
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
                <svg viewBox="0 0 420 155" style={{ width: '100%', height: 155, background: 'var(--surface-2)', borderRadius: 12 }}>
                  {paths.slice(0, 18).map((p, idx) => (
                    <polyline
                      key={idx}
                      fill="none"
                      stroke={p[p.length - 1] >= balance ? 'rgba(5,150,105,0.45)' : 'rgba(225,29,72,0.4)'}
                      strokeWidth="1.3"
                      points={p
                        .map((v, i) => `${(12 + (i / (p.length - 1)) * 396).toFixed(1)},${(142 - ((v - mn) / Math.max(1, mx - mn)) * 126).toFixed(1)}`)
                        .join(' ')}
                    />
                  ))}
                </svg>
              );
            })()}

            <div className="card-soft" style={{ fontSize: 12 }}>
              <strong>กฎเหล็กมืออาชีพ:</strong> ไม่ว่า Win Rate จะสูงแค่ไหน ไม่ควรเสี่ยงเกิน <strong>1%–2% ต่อไม้</strong> เพื่อให้อยู่รอดผ่านช่วงแพ้ติดกันได้เสมอครับ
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
