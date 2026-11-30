import React, { useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { apiPost } from '../api';

interface Props {
  termData: any;
  symbol: string;
}

export const BossCopilotDrawer: React.FC<Props> = ({ termData, symbol }) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<{ role: 'ai' | 'user'; text: string }[]>([
    {
      role: 'ai',
      text: 'สวัสดีครับ! ผมคือ TLaB Boss AI Copilot (Zero-Hallucination MCP) ถามแผนทองคำ กำแพง CME OI/GEX หรือคำนวณ Lot Size จริงได้เลยครับ',
    },
  ]);

  const ask = async (prompt: string) => {
    const q = prompt.trim();
    if (!q) return;
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setInput('');

    let reply = '';
    const lower = q.toLowerCase();

    if (lower.includes('lot') || lower.includes('ล็อต') || lower.includes('คำนวณ')) {
      const calc = await apiPost('/api/calc/position', { account_balance: 10000, risk_pct: 1.0, sl_pips: 150, symbol });
      reply = `[tlab-calc ✓ sig:${calc.signature}] พอร์ต $10,000 เสี่ยง 1% ที่ SL 150 pips (${symbol}) → ใช้ขนาด ${calc.recommended_lots} Lots (เสี่ยงจริง $${calc.actual_risk_usd})`;
    } else if (lower.includes('oi') || lower.includes('กำแพง') || lower.includes('gex')) {
      const oi = termData?.oi_gex;
      reply = oi
        ? `[tlab-intel · CME OI/GEX] ราคาสด ${oi.spot_price} · แนวต้าน Call Wall ${oi.call_wall.cfd_price} (${(oi.call_wall.contracts / 1000).toFixed(1)}K) · แนวรับ Put Wall ${oi.put_wall.cfd_price} (${(oi.put_wall.contracts / 1000).toFixed(1)}K) · Gamma Flip ${oi.gamma_flip_cfd} (${oi.dealer_regime})`
        : 'กำลังโหลดข้อมูล CME OI/GEX สดครับ';
    } else {
      const smc = termData?.smc;
      reply = smc
        ? `[tlab-intel · Boss Verdict] ${symbol} Confluence ${smc.confluence.score}/100 · GATE: ${smc.confluence.gate} · ${smc.confluence.gate_reason_th} · แผนหลัก: ${smc.boss_plan.side} @ ${smc.boss_plan.entry_price} | SL ${smc.boss_plan.sl_price} | TP1 ${smc.boss_plan.tp1_price} (${smc.boss_plan.rr_tp1}R) · Lot แนะนำ ${smc.boss_plan.sizing.recommended_lots}`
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
            width: 'min(370px, calc(100vw - 32px))',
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
              <div className="text-muted" style={{ fontSize: 11 }}>เชื่อม MCP ตรง · ห้าม AI มโนตัวเลข</div>
            </div>
            <span className="tag tag-green">Online</span>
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
            {['แผนทองคำตอนนี้?', 'สรุปกำแพง OI/GEX', 'คำนวณ Lot พอร์ต 10k'].map((q) => (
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
              placeholder="พิมพ์ถามแผนเทรดหรือคำนวณ Lot..."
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
