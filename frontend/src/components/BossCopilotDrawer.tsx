import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, MessageCircle, Mic, MicOff, Send, Volume2, VolumeX, X } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useAuth } from '../auth';
import { getEcosystemConfig } from '../cloudFallback';
import { sanitizeForMembers } from '../memberSafe';
import { askBossAiSmart } from '../tlabAnalytics';

interface Props {
  termData: any;
  symbol: string;
  livePrice?: number;
  liveQuote?: any;
  voiceOpenSignal?: number;
}

interface ChatMsg {
  role: 'ai' | 'user';
  text: string;
  imagePreview?: string;
}

export const BossCopilotDrawer: React.FC<Props> = ({ termData, symbol, livePrice, liveQuote, voiceOpenSignal = 0 }) => {
  const { isAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakOut, setSpeakOut] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [attachedImg, setAttachedImg] = useState<{ dataUrl: string; name: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const recogRef = useRef<any>(null);

  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'ai',
      text: 'TLAB Voice & Boss Copilot พร้อมช่วยวิเคราะห์ครับ! กดปุ่มไมค์เพื่อพูดถามภาษาไทย แนบรูปกราฟ หรือพิมพ์เช่น "แผนทองตอนนี้", "Order Flow POC", "คำนวณ Lot 25000 1.5% SL 180"',
    },
  ]);

  useEffect(() => {
    if (voiceOpenSignal > 0) {
      setOpen(true);
      setSpeakOut(true);
    }
  }, [voiceOpenSignal]);

  const speakThai = (text: string) => {
    if (!speakOut || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const clean = text.replace(/\[[^\]]+\]/g, '').replace(/[*#`]/g, '').slice(0, 320);
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = 'th-TH';
      u.rate = 1.05;
      window.speechSynthesis.speak(u);
    } catch {
      // ignore speech synthesis errors
    }
  };

  const toggleVoiceInput = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceNote('เบราว์เซอร์นี้ยังไม่รองรับไมโครโฟน Web Speech (แนะนำ Chrome / Edge)');
      setTimeout(() => setVoiceNote(''), 4000);
      return;
    }
    if (listening && recogRef.current) {
      try {
        recogRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'th-TH';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onstart = () => {
        setListening(true);
        setVoiceNote('กำลังฟังเสียงภาษาไทย... พูดคำถามได้เลยครับ');
      };
      rec.onerror = () => {
        setListening(false);
        setVoiceNote('ไม่ได้รับเสียงหรือไมค์ถูกปิดอยู่ ลองกดใหม่อีกครั้งครับ');
        setTimeout(() => setVoiceNote(''), 3500);
      };
      rec.onend = () => {
        setListening(false);
      };
      rec.onresult = (ev: any) => {
        const transcript = ev?.results?.[0]?.[0]?.transcript || '';
        setVoiceNote('');
        if (transcript.trim()) {
          ask(transcript.trim());
        }
      };
      recogRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachedImg({ dataUrl: reader.result, name: file.name });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const analyzeImageWithTelemetry = async (prompt: string, img: { dataUrl: string; name: string }) => {
    const eco = getEcosystemConfig();
    const spot = livePrice || termData?.market?.price || 0;
    const oi = termData?.oi_gex;
    const smc = termData?.smc;

    if (eco.gemini_api_key) {
      try {
        const [meta, base64Data] = img.dataUrl.split(',');
        const mimeType = meta.match(/data:([^;]+);/)?.[1] || 'image/png';
        const contextStr = `Live TLaB OS Telemetry: ${symbol} Spot=${spot}, Trend=${smc?.trend}, Channel=${smc?.channel?.position_pct}%, CallWall=${oi?.call_wall?.cfd_price}, PutWall=${oi?.put_wall?.cfd_price}, GammaFlip=${oi?.gamma_flip_cfd}.`;
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(eco.gemini_api_key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `คุณคือผู้ช่วยวิเคราะห์กราฟ Trade Like a Boss (TLAB Voice) ตอบภาษาไทยกระชับ แยกข้อเท็จจริงและแผน 2 ฝั่ง ระบุจุด Invalid ชัดเจน ห้ามให้คำแนะนำการลงทุน\n${contextStr}\nคำถามผู้ใช้: ${prompt || 'วิเคราะห์โครงสร้างกราฟจากภาพนี้เทียบกับข้อมูลสด'}`,
                    },
                    { inline_data: { mime_type: mimeType, data: base64Data } },
                  ],
                },
              ],
            }),
          }
        );
        if (resp.ok) {
          const j = await resp.json();
          const txt = j?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (txt) return `[TLAB Voice Vision · Gemini] ${txt.trim()}`;
        }
      } catch {
        // fall through to deterministic telemetry summary
      }
    }

    const finalChecklist = `[TLAB Voice Chart Checklist · ${img.name}] รับภาพกราฟแล้วครับ เทียบกับข้อมูลสด ${symbol} Spot ${Number(spot).toFixed(2)}:
• โครงสร้างหลัก: ${smc?.trend || 'NEUTRAL'} · ตำแหน่ง Channel ${smc?.channel?.position_pct ?? '—'}% · MSS ${smc?.mss?.completed_steps ?? 0}/4 ขั้น
• โซนสภาพคล่องหลัก: ต้าน BSL ${smc?.smc?.bsl ?? '—'} | รับ SSL ${smc?.smc?.ssl ?? '—'} | VWAP ${smc?.vwap ?? '—'}
• แนวทางเช็กภาพ: ตรวจว่าจุดเข้าบนรูปไม่ไล่ราคาในโซน >80% ของ Channel และมีระยะ SL ชัดเจน`;
    return isAdmin
      ? `${finalChecklist}\n• [Boss Only] Call Wall ${oi?.call_wall?.cfd_price ?? '—'} | Put Wall ${oi?.put_wall?.cfd_price ?? '—'} | Gamma Flip ${oi?.gamma_flip_cfd ?? '—'}`
      : finalChecklist;
  };

  const ask = async (prompt: string) => {
    const q = prompt.trim();
    const imgNow = attachedImg;
    if ((!q && !imgNow) || busy) return;
    setMessages((prev) => [...prev, { role: 'user', text: q || `แนบรูปกราฟ: ${imgNow?.name}`, imagePreview: imgNow?.dataUrl }]);
    setInput('');
    setAttachedImg(null);
    setBusy(true);

    try {
      let reply = '';
      const lower = q.toLowerCase();

      if (imgNow) {
        reply = await analyzeImageWithTelemetry(q, imgNow);
      } else if (lower.includes('lot') || lower.includes('ล็อต') || lower.includes('คำนวณ') || lower.includes('sl ')) {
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

      const safeReply = isAdmin ? reply : sanitizeForMembers(reply);
      setMessages((prev) => [...prev, { role: 'ai', text: safeReply }]);
      speakThai(safeReply);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button className="fab-ai" onClick={() => setOpen(!open)} aria-label="TLAB Voice & Boss AI Copilot">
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
            width: 'min(400px, calc(100vw - 32px))',
            padding: 14,
            boxShadow: 'var(--shadow-lg)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div className="row-between" style={{ paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
            <div>
              <strong style={{ fontSize: 14 }}>TLAB Voice · ผู้ช่วยเสียง &amp; กราฟ</strong>
              <div className="text-muted" style={{ fontSize: 11 }}>พูดภาษาไทย · แนบรูปกราฟ · คำนวณจาก Engine จริง</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                className={`pill ${speakOut ? 'active' : ''}`}
                style={{ padding: '4px 8px', fontSize: 11 }}
                onClick={() => {
                  const next = !speakOut;
                  setSpeakOut(next);
                  if (!next && 'speechSynthesis' in window) window.speechSynthesis.cancel();
                }}
                title="เปิด/ปิดเสียงอ่านคำตอบภาษาไทย"
              >
                {speakOut ? <Volume2 size={13} /> : <VolumeX size={13} />}
              </button>
              <span className="tag tag-green">Live</span>
            </div>
          </div>

          <div style={{ maxHeight: 270, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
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
                  maxWidth: '92%',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {m.imagePreview && (
                  <img
                    src={m.imagePreview}
                    alt="Chart attachment"
                    style={{ width: '100%', maxHeight: 120, objectFit: 'cover', borderRadius: 8, marginBottom: 6 }}
                  />
                )}
                {m.text}
              </div>
            ))}
          </div>

          {voiceNote && (
            <div className="card-soft" style={{ fontSize: 11.5, padding: '6px 10px', borderLeft: '3px solid var(--gold)' }}>
              {voiceNote}
            </div>
          )}

          {attachedImg && (
            <div className="card-soft row-between" style={{ padding: '6px 10px', fontSize: 11.5 }}>
              <span className="mono">แนบรูป: {attachedImg.name}</span>
              <button className="pill" style={{ padding: '2px 7px', fontSize: 10.5 }} onClick={() => setAttachedImg(null)}>
                ลบ
              </button>
            </div>
          )}

          <div className="wrap" style={{ gap: 5 }}>
            {['แผนทองวันนี้', 'ราคาทองไทย', 'Order Flow POC', 'คำนวณ Lot 20000 1% SL 120'].map((q) => (
              <button key={q} className="pill" style={{ fontSize: 11 }} onClick={() => ask(q)}>
                {q}
              </button>
            ))}
          </div>

          <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleImagePick} />

          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <button
              type="button"
              className={`pill ${listening ? 'active' : ''}`}
              style={{
                padding: '0 10px',
                borderColor: listening ? 'var(--red)' : undefined,
                color: listening ? 'var(--red)' : undefined,
              }}
              onClick={toggleVoiceInput}
              title="กดเพื่อพูดถามภาษาไทย (TLAB Voice)"
            >
              {listening ? <MicOff size={15} /> : <Mic size={15} />}
            </button>
            <button
              type="button"
              className="pill"
              style={{ padding: '0 10px' }}
              onClick={() => fileRef.current?.click()}
              title="แนบรูปกราฟให้ AI วิเคราะห์"
            >
              <ImagePlus size={15} />
            </button>
            <input
              className="input"
              placeholder="พูดหรือพิมพ์ถาม เช่น แผนทองตอนนี้..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" className="btn btn-gold btn-sm" disabled={busy}>
              <Send size={14} />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
