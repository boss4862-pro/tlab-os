import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, ImagePlus, MessageCircle, Mic, MicOff, Send, Volume2, VolumeX, X } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useAuth } from '../auth';
import { getEcosystemConfig } from '../cloudFallback';
import { sanitizeForMembers } from '../memberSafe';
import { askBossAiSmart } from '../tlabAnalytics';
import { usePrefs } from '../v7/prefs';
import { buildShareCard, groundedAnswer } from '../v7/lib/askBoss';
import { LINE_URL } from '../v7/components/Cards';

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
  badge?: string;
}

const QUICK: Record<'thai' | 'xau', string[]> = {
  thai: ['ราคาทองแท่งตอนนี้แพงไหม', 'แผนถือรอบวันนี้', 'ติดดอยทองแท่ง 60,000 อยู่ 10 บาท ทำไงดี', 'ข่าวถัดไปกระทบทองยังไง'],
  xau: ['แผนสั้นตอนนี้', 'แผนถือรอบ', 'โซนดักสภาพคล่องอยู่ตรงไหน', 'คำนวณ Lot 1000 1% SL 150'],
};

export const BossCopilotDrawer: React.FC<Props> = ({ termData, symbol, livePrice, liveQuote, voiceOpenSignal = 0 }) => {
  const { isAdmin } = useAuth();
  const { persona } = usePrefs();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakOut, setSpeakOut] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [attachedImg, setAttachedImg] = useState<{ dataUrl: string; name: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const recogRef = useRef<any>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'ai',
      text: 'ถามบอสได้เลยครับ ผมตอบจากข้อมูลสดของ TLAB: แผนสั้น/ถือรอบ ทองแท่งไทย ขนาด Lot และแนวทางเมื่อติดดอย กดปุ่มการ์ดแชร์ด้านล่างเพื่อคัดลอกสรุปวันนี้ส่งต่อได้',
    },
  ]);

  useEffect(() => {
    if (voiceOpenSignal > 0) {
      setOpen(true);
      setSpeakOut(true);
    }
  }, [voiceOpenSignal]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, open]);

  const speakThai = (text: string) => {
    if (!speakOut || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/\[[^\]]+\]/g, '').replace(/[*#`]/g, '').slice(0, 320));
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
      setVoiceNote('เบราว์เซอร์นี้ยังไม่รองรับไมโครโฟน (แนะนำ Chrome / Edge)');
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
        setVoiceNote('กำลังฟังภาษาไทย... พูดคำถามได้เลยครับ');
      };
      rec.onerror = () => {
        setListening(false);
        setVoiceNote('ไม่ได้รับเสียง ลองกดใหม่อีกครั้งครับ');
        setTimeout(() => setVoiceNote(''), 3500);
      };
      rec.onend = () => setListening(false);
      rec.onresult = (ev: any) => {
        const transcript = ev?.results?.[0]?.[0]?.transcript || '';
        setVoiceNote('');
        if (transcript.trim()) ask(transcript.trim());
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
      if (typeof reader.result === 'string') setAttachedImg({ dataUrl: reader.result, name: file.name });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const analyzeImage = async (prompt: string, img: { dataUrl: string; name: string }) => {
    const eco = getEcosystemConfig();
    const spot = Number(livePrice || termData?.market?.price) || 0;
    const spotText = !spot ? 'ไม่มีข้อมูลราคาล่าสุด' : termData?.market?.stale && !livePrice ? `${spot.toFixed(2)} (ข้อมูล ณ ${termData.market.as_of || 'รอบก่อน'})` : spot.toFixed(2);
    const smc = termData?.smc;
    if (eco.gemini_api_key) {
      try {
        const [meta, base64Data] = img.dataUrl.split(',');
        const mimeType = meta.match(/data:([^;]+);/)?.[1] || 'image/png';
        const contextStr = `TLaB OS data: ${symbol} Spot=${spotText}, Trend=${smc?.trend ?? 'ไม่มีข้อมูล'}, Channel=${smc?.channel?.position_pct ?? '—'}%. Never invent a price that is not given here.`;
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(eco.gemini_api_key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: `คุณคือผู้ช่วยวิเคราะห์กราฟ Trade Like a Boss ตอบภาษาไทยกระชับ แยกข้อเท็จจริงและแผน 2 ฝั่ง ระบุจุดยกเลิกแผนชัดเจน ห้ามให้คำแนะนำการลงทุน\n${contextStr}\nคำถามผู้ใช้: ${prompt || 'วิเคราะห์โครงสร้างกราฟจากภาพนี้เทียบกับข้อมูลสด'}` },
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
          if (txt) return txt.trim();
        }
      } catch {
        // fall through
      }
    }
    return `รับภาพกราฟ ${img.name} แล้วครับ ยังไม่ได้อ่านเนื้อหาในภาพ (ต้องตั้ง Gemini API Key ก่อน) ข้อมูลอ้างอิงของ ${symbol}: ${spotText}\n• โครงสร้างหลัก: ${smc?.trend || 'ไม่มีข้อมูล'} · ตำแหน่งในกรอบ ${smc?.channel?.position_pct ?? '—'}%\n• เช็กว่าจุดเข้าบนภาพไม่ไล่ราคาในโซนปลายกรอบ และมีจุดยอมถอยชัดเจน`;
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
      let badge = 'ข้อมูล TLAB';
      const lower = q.toLowerCase();
      if (imgNow) {
        reply = await analyzeImage(q, imgNow);
        badge = 'วิเคราะห์ภาพ';
      } else if (/lot|ล็อต|ขนาดไม้/.test(lower) || /คำนวณ.*(lot|ไม้)/.test(lower)) {
        const nums = (q.replace(/,/g, '').match(/\d+(?:\.\d+)?/g) || []).map(Number);
        const balance = nums.find((n) => n >= 100) || 10000;
        const riskPct = nums.find((n) => n > 0 && n <= 10) || 1.0;
        const slPips = nums.find((n) => n > 10 && n < 500 && n !== balance) || 150;
        const calc = await apiPost('/api/calc/position', { account_balance: balance, risk_pct: riskPct, sl_pips: slPips, symbol });
        reply = `พอร์ต $${balance.toLocaleString()} เสี่ยง ${riskPct}% ที่จุดตัดขาดทุน ${slPips} pips (${symbol}) → ขนาดที่เหมาะสมคือ ${calc.recommended_lots} Lots (เสี่ยงจริงประมาณ $${calc.actual_risk_usd})`;
        badge = 'เครื่องคำนวณ Lot';
      } else if (/journal|บันทึกเทรด|สมุดเทรด|tilt/.test(lower)) {
        const j = await apiGet('/api/journal');
        reply = `ปิดแล้ว ${j.kpis.total_trades} ไม้ · Win Rate ${j.kpis.win_rate_pct}% · PF ${j.kpis.profit_factor} · สุทธิ $${j.kpis.net_pnl.toLocaleString()} · ${j.forensics.diagnosis_th}`;
        badge = 'สมุดบันทึกเทรด';
      } else {
        const g = await groundedAnswer(q, { termData, price: livePrice, quote: liveQuote });
        if (g) {
          reply = g.text;
        } else {
          const eco = getEcosystemConfig();
          const res = await askBossAiSmart(q, 'auto', { termData, livePrice, liveQuote, symbol, geminiApiKey: eco.gemini_api_key });
          reply = res.text;
          badge = res.engine || 'Boss AI';
        }
      }
      const safe = isAdmin ? reply : sanitizeForMembers(reply);
      setMessages((prev) => [...prev, { role: 'ai', text: safe, badge }]);
      speakThai(safe);
    } catch {
      setMessages((prev) => [...prev, { role: 'ai', text: 'ขออภัยครับ ตอนนี้ดึงข้อมูลสดไม่สำเร็จ ลองใหม่อีกครั้งในอีกสักครู่' }]);
    } finally {
      setBusy(false);
    }
  };

  const copyShareCard = async () => {
    const card = buildShareCard({ termData, price: livePrice, quote: liveQuote });
    setMessages((prev) => [...prev, { role: 'ai', text: card, badge: 'การ์ดแชร์' }]);
    try {
      await navigator.clipboard.writeText(card);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setVoiceNote('คัดลอกอัตโนมัติไม่ได้ กดค้างที่ข้อความการ์ดเพื่อคัดลอกเองได้ครับ');
      setTimeout(() => setVoiceNote(''), 4000);
    }
    apiPost('/api/utm/track', { event_type: 'share_copy', page: 'ask_boss', utm_source: 'tlab_os' }).catch(() => {});
  };

  return (
    <>
      <button className="fab-ai v7-fab" onClick={() => setOpen(!open)} aria-label="ถามบอส AI">
        {open ? <X size={22} /> : <MessageCircle size={22} />}
        {!open && <span className="fab-label">ถามบอส</span>}
      </button>

      {open && (
        <div className="ask-panel" role="dialog" aria-label="Ask Boss AI">
          <div className="ask-head">
            <div>
              <b>Ask Boss AI</b>
              <small>ตอบจากข้อมูลสดของ TLAB · ภาษาคน</small>
            </div>
            <div className="ask-head-actions">
              <button
                className={`chip ${speakOut ? 'on' : ''}`}
                onClick={() => {
                  const next = !speakOut;
                  setSpeakOut(next);
                  if (!next && 'speechSynthesis' in window) window.speechSynthesis.cancel();
                }}
                title="เปิด/ปิดเสียงอ่านคำตอบ"
                aria-label="เสียงอ่านคำตอบ"
              >
                {speakOut ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>
              <button className="icon-btn" onClick={() => setOpen(false)} aria-label="ปิด"><X size={16} /></button>
            </div>
          </div>

          <div className="ask-body">
            {messages.map((m, i) => (
              <div key={i} className={`bubble ${m.role}`}>
                {m.imagePreview && <img src={m.imagePreview} alt="ภาพกราฟที่แนบ" />}
                {m.badge && m.role === 'ai' && <span className="bubble-badge">{m.badge}</span>}
                {m.text}
              </div>
            ))}
            {busy && <div className="bubble ai muted">กำลังดึงข้อมูลสด...</div>}
            <div ref={endRef} />
          </div>

          {voiceNote && <div className="ask-note">{voiceNote}</div>}
          {attachedImg && (
            <div className="ask-note row">
              <span className="mono">แนบรูป: {attachedImg.name}</span>
              <button className="chip" onClick={() => setAttachedImg(null)}>ลบ</button>
            </div>
          )}

          <div className="chips ask-quick">
            {QUICK[persona].map((q) => (
              <button key={q} className="chip" onClick={() => ask(q)}>{q}</button>
            ))}
          </div>

          <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleImagePick} />
          <form className="ask-form" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
            <button type="button" className={`icon-btn ${listening ? 'danger' : ''}`} onClick={toggleVoiceInput} aria-label="พูดถาม">
              {listening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>
            <button type="button" className="icon-btn" onClick={() => fileRef.current?.click()} aria-label="แนบรูปกราฟ">
              <ImagePlus size={16} />
            </button>
            <input className="input" placeholder="พิมพ์ถาม เช่น แผนถือรอบ, ทองแท่งแพงไหม..." value={input} onChange={(e) => setInput(e.target.value)} />
            <button type="submit" className="btn-v7 primary" disabled={busy} aria-label="ส่ง"><Send size={15} /></button>
          </form>
          <div className="ask-foot">
            <button className="btn-v7" onClick={copyShareCard}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'คัดลอกแล้ว' : 'คัดลอกการ์ดแชร์'}
            </button>
            <a className="btn-v7" href={LINE_URL} target="_blank" rel="noreferrer">LINE</a>
          </div>
        </div>
      )}
    </>
  );
};
