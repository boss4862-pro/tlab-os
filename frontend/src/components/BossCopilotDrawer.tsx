import React, { useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { apiGet, apiPost } from '../api';

interface Props {
  termData: any;
  symbol: string;
  livePrice?: number;
}

export const BossCopilotDrawer: React.FC<Props> = ({ termData, symbol, livePrice }) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<{ role: 'ai' | 'user'; text: string }[]>([
    {
      role: 'ai',
      text: 'พร้อมช่วยวิเคราะห์ครับ! ลองพิมพ์เช่น "แผนทองตอนนี้", "สรุปกำแพง OI", "คำนวณ Lot พอร์ต 25000 1.5% SL 180", หรือ "สรุป Journal"',
    },
  ]);

  const ask = async (prompt: string) => {
    const q = prompt.trim();
    if (!q) return;
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setInput('');

    let reply = '';
    const lower = q.toLowerCase();

    if (lower.includes('lot') || lower.includes('ล็อต') || lower.includes('คำนวณ') || lower.includes('sl ')) {
      const nums = (q.match(/\d+(?:\.\d+)?/g) || []).map(Number);
      const balance = nums.find((n) => n >= 500) || 10000;
      const riskPct = nums.find((n) => n > 0 && n <= 10) || 1.0;
      const slPips = nums.find((n) => n > 10 && n < 500) || 150;
      const calc = await apiPost('/api/calc/position', { account_balance: balance, risk_pct: riskPct, sl_pips: slPips, symbol });
      reply = `[tlab-calc ✓ sig:${calc.signature}] พอร์ต $${balance.toLocaleString()} เสี่ยง ${riskPct}% ที่ SL ${slPips} pips (${symbol}) → ขนาดที่ถูกต้องคือ ${calc.recommended_lots} Lots (เสี่ยงจริง $${calc.actual_risk_usd})`;
    } else if (lower.includes('journal') || lower.includes('บันทึก') || lower.includes('พอร์ต') || lower.includes('tilt')) {
      const j = await apiGet('/api/journal');
      reply = `[Journal Forensics] ปิดแล้ว ${j.kpis.total_trades} ไม้ · Win Rate ${j.kpis.win_rate_pct}% · PF ${j.kpis.profit_factor} · สุทธิ $${j.kpis.net_pnl.toLocaleString()} · ${j.forensics.diagnosis_th}`;
    } else if (lower.includes('oi') || lower.includes('กำแพง') || lower.includes('gex') || lower.includes('basis')) {
      const oi = termData?.oi_gex;
      const gm = termData?.global_macro;
      const px = livePrice || oi?.spot_price;
      const basis = gm?.futures_gc && px ? (gm.futures_gc - px).toFixed(2) : oi?.basis_offset;
      reply = oi
        ? `[CME OI/GEX หัก Basis จริง] Spot ${px?.toFixed(2)} · COMEX GC1! ${gm?.futures_gc ?? oi.futures_equiv} · หัก Basis -${basis} → ต้าน Call Wall ${oi.call_wall.cfd_price} (GC ${oi.call_wall.futures_strike}, ${(oi.call_wall.contracts / 1000).toFixed(1)}K) · รับ Put Wall ${oi.put_wall.cfd_price} (GC ${oi.put_wall.futures_strike}, ${(oi.put_wall.contracts / 1000).toFixed(1)}K) · Gamma Flip ${oi.gamma_flip_cfd} (${oi.dealer_regime})`
        : 'กำลังโหลดข้อมูล CME OI/GEX สดครับ';
    } else if (lower.includes('macro') || lower.includes('dxy') || lower.includes('adr') || lower.includes('killzone')) {
      const gm = termData?.global_macro;
      const adr = termData?.adr;
      const kz = termData?.killzone;
      reply = `[Macro & Killzone สด] ${gm?.macro_verdict_th || '—'} · DXY ${gm?.dxy?.price ?? '—'} (${gm?.dxy?.change_pct ?? 0}%) · US10Y ${gm?.us10y?.price ?? '—'}% · VIX ${gm?.vix?.price ?? '—'} · GSR ${gm?.gold_silver_ratio ?? '—'} · ${kz?.name ?? ''} (${kz?.thai_time_now ?? ''}) · ADR ใช้ไปแล้ว ${adr?.used_pct ?? '—'}% ($${adr?.today_range_usd ?? '—'}/$${adr?.adr_usd ?? '—'})`;
    } else {
      const smc = termData?.smc;
      const adr = termData?.adr;
      const kz = termData?.killzone;
      const px = livePrice || termData?.market?.price;
      reply = smc
        ? `[Boss Verdict สด @ ${px?.toFixed(2)}] ${symbol} Confluence ${smc.confluence.score}/100 · GATE: ${smc.confluence.gate} · ${kz?.name ?? ''} · ADR ${adr?.used_pct ?? '—'}% · แผน: ${smc.boss_plan.side} @ ${smc.boss_plan.entry_price} | SL ${smc.boss_plan.sl_price} | TP1 ${smc.boss_plan.tp1_price} (${smc.boss_plan.rr_tp1}R) · Lot ${smc.boss_plan.sizing.recommended_lots}`
        : 'กำลังดึงข้อมูลตลาดสด กรุณารอสักครู่ครับ';
    }

    setMessages((prev) => [...prev, { role: 'ai', text: reply }]);
  };

  return (
    <>
      <button className="fab-ai" onClick={() => setOpen(!open)} aria-label="TLaB Boss AI Copilot">
        {open ? <X size={24} /> : <MessageCircle size={24} />}
      </button>

      {open && (
        <div
          className="card"
          style={{
            position: 'fixed',
            right: 22,
            bottom: 86,
            zIndex: 55,
            width: 'min(380px, calc(100vw - 32px))',
            padding: 14,
            boxShadow: 'var(--shadow-lg)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div className="row-between" style={{ paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
            <div>
              <strong style={{ fontSize: 14 }}>TLaB Boss AI Copilot</strong>
              <div className="text-muted" style={{ fontSize: 11 }}>คำนวณจาก Engine จริง · ห้าม AI มโนตัวเลข</div>
            </div>
            <span className="tag tag-green">Live</span>
          </div>

          <div style={{ maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {messages.map((m, i) => (
              <div
                key={i}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  background: m.role === 'user' ? 'var(--gold)' : 'var(--surface-2)',
                  color: m.role === 'user' ? '#111827' : 'var(--fg)',
                  padding: '8px 11px',
                  borderRadius: 12,
                  fontSize: 12.5,
                  maxWidth: '90%',
                }}
              >
                {m.text}
              </div>
            ))}
          </div>

          <div className="wrap" style={{ gap: 5 }}>
            {['แผนทองตอนนี้', 'สรุปกำแพง OI', 'คำนวณ Lot 20000 1% SL 120', 'สรุป Journal'].map((q) => (
              <button key={q} className="pill" style={{ fontSize: 11 }} onClick={() => ask(q)}>
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <input
              className="input"
              placeholder="พิมพ์ถาม เช่น คำนวณ Lot 25000 1.5% SL 180"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" className="btn btn-gold btn-sm">
              <Send size={14} />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
