import React, { useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { getEcosystemConfig } from '../cloudFallback';
import { askBossAiSmart } from '../kuytradeAnalytics';

interface Props {
  termData: any;
  symbol: string;
  livePrice?: number;
  liveQuote?: any;
}

export const BossCopilotDrawer: React.FC<Props> = ({ termData, symbol, livePrice, liveQuote }) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<{ role: 'ai' | 'user'; text: string }[]>([
    {
      role: 'ai',
      text: 'พร้อมช่วยวิเคราะห์ครับ! ลองพิมพ์เช่น "แผนทองตอนนี้", "Order Flow POC", "ราคาทองไทย", "คำนวณ Lot พอร์ต 25000 1.5% SL 180", หรือ "สรุป Journal"',
    },
  ]);

  const ask = async (prompt: string) => {
    const q = prompt.trim();
    if (!q || busy) return;
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setInput('');
    setBusy(true);

    try {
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
      } else {
        const eco = getEcosystemConfig();
        const res = await askBossAiSmart(q, 'auto', {
          termData,
          livePrice,
          liveQuote,
          symbol,
          geminiApiKey: eco.gemini_api_key,
        });
        reply = `[${res.engine}] ${res.text}`;
      }

      setMessages((prev) => [...prev, { role: 'ai', text: reply }]);
    } finally {
      setBusy(false);
    }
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
