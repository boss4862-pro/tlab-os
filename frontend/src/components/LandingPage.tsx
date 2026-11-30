import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart2,
  Check,
  Download,
  Mic,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';

interface Props {
  xauQuote: any;
  confluenceScore: number;
  confluenceGate: string;
  onNavigate: (page: string, subtab?: string) => void;
}

const PHONE_SLIDES = [
  {
    title: 'AI หาจุดที่น่ารอราคากลับตัว',
    badge: 'ช่องราคาขาขึ้น 92%',
    zone: 'Golden Zone (FVG + CME Put Wall)',
    desc: 'ระบบสแกนโซนกลับตัวที่ซ้อนทับกำแพง Put OI ของสถาบัน พร้อม SL และเป้า TP อัตโนมัติ',
    accent: '#7c6cf6',
  },
  {
    title: 'กำแพง CME OI + Dealer GEX สด',
    badge: 'Positive Gamma +GEX',
    zone: 'Call Wall ต้าน · Put Wall รับ',
    desc: 'แปลง Strike CME Futures เป็นราคา CFD จริง พร้อมบอกโหมด Pinning หรือ Breakout',
    accent: '#f5b800',
  },
  {
    title: 'เกราะ MT5 EA Risk Firewall',
    badge: '5-Gate Protection',
    zone: 'Prop-Firm & Anti-Tilt Guard',
    desc: 'ล็อกพอร์ตอัตโนมัติเมื่อใกล้ Daily DD ใกล้ข่าวแรง หรือแพ้ติดกัน 3 ไม้ ป้องกันพอร์ตแตก',
    accent: '#10b981',
  },
  {
    title: 'ห้องวางแผนทีม AI 11 ตัว',
    badge: 'Zero-Hallucination MCP',
    zone: 'Macro · OI/GEX · SMC · Risk Warden',
    desc: 'ทุกตัวเลข Lot และความเสี่ยงคำนวณจาก tlab-calc Deterministic พร้อม HMAC Signature',
    accent: '#3b82f6',
  },
];

export const LandingPage: React.FC<Props> = ({
  xauQuote,
  confluenceScore,
  confluenceGate,
  onNavigate,
}) => {
  const [slide, setSlide] = useState(0);
  const price = xauQuote?.price ? Number(xauQuote.price).toFixed(2) : '3,654.20';
  const current = PHONE_SLIDES[slide];

  return (
    <div className="stack-lg">
      {/* ========================================================= */}
      {/* HERO SECTION (Exact image.png layout upgraded for TLaB)   */}
      {/* ========================================================= */}
      <section
        className="card"
        style={{
          padding: '36px 32px 28px',
          background: 'var(--surface)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
            gap: 32,
            alignItems: 'center',
          }}
        >
          {/* Left Copy & 3 Exact CTA Buttons */}
          <div className="stack-md">
            <div>
              <span className="tag tag-green" style={{ padding: '5px 12px', fontSize: 12 }}>
                <span className="dot" style={{ background: 'var(--green)' }} />
                ใช้ฟรี · ทองคำครบทุกเครื่องมือ ไม่มีวันหมดอายุ
              </span>
            </div>

            <h1
              style={{
                margin: 0,
                fontSize: 'clamp(32px, 4.4vw, 50px)',
                fontWeight: 800,
                lineHeight: 1.15,
                letterSpacing: '-0.025em',
              }}
            >
              เทรดทองฟรี
              <br />
              <span style={{ color: '#e5a400', position: 'relative', display: 'inline-block' }}>
                แบบมีแผน
                <svg
                  viewBox="0 0 210 14"
                  style={{ position: 'absolute', left: 0, bottom: -6, width: '100%', height: 11 }}
                >
                  <path
                    d="M3 10 Q 55 2, 105 9 T 207 4"
                    fill="none"
                    stroke="#7c6cf6"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                </svg>
              </span>{' '}
              ด้วย{' '}
              <span
                style={{
                  background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
                  color: '#ffffff',
                  padding: '2px 14px',
                  borderRadius: 12,
                  display: 'inline-block',
                  fontSize: '0.86em',
                  verticalAlign: 'middle',
                }}
              >
                TLaB AI
              </span>
            </h1>

            <p style={{ margin: 0, fontSize: 15, color: 'var(--muted)', maxWidth: 540 }}>
              ใช้งานได้จริงทันที ไม่มีวันหมดอายุ — โซนกลับตัว AI, แนวรับแนวต้าน, สภาพคล่อง,
              กำแพง CME Options OI + GEX, รูปแบบกราฟ 25 แบบ และเกราะคุมพอร์ต MT5 EA
              เห็นจุดเข้า SL เป้า และขนาด Lot จริงก่อนกดออเดอร์ทุกครั้ง
            </p>

            {/* 3 Hero CTA Buttons matching image.png */}
            <div className="wrap" style={{ gap: 10, paddingTop: 4 }}>
              <button
                className="btn btn-gold"
                style={{ padding: '11px 20px', borderRadius: 14 }}
                onClick={() => onNavigate('analysis', 'overview')}
              >
                <div style={{ textAlign: 'left', lineHeight: 1.25 }}>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>เข้าแดชบอร์ด</div>
                  <div style={{ fontSize: 11, opacity: 0.85 }}>โซนกลับตัว AI + Confluence</div>
                </div>
                <ArrowRight size={17} />
              </button>

              <button
                className="btn"
                style={{ padding: '11px 18px', borderRadius: 14 }}
                onClick={() => onNavigate('analysis', 'chart')}
              >
                <div style={{ textAlign: 'left', lineHeight: 1.25 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className="dot" style={{ background: 'var(--green)' }} />
                    ดูกราฟสด
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>ราคาทองวิ่งทุกวินาที</div>
                </div>
                <ArrowRight size={16} />
              </button>

              <button
                className="btn btn-dark"
                style={{ padding: '11px 18px', borderRadius: 14, position: 'relative' }}
                onClick={() => onNavigate('oi')}
              >
                <span
                  className="badge-new"
                  style={{ position: 'absolute', top: -8, right: 8 }}
                >
                  ใหม่
                </span>
                <div style={{ textAlign: 'left', lineHeight: 1.25 }}>
                  <div style={{ fontWeight: 800, fontSize: 14, color: '#fbbf24' }}>ระบบ OI &amp; GEX</div>
                  <div style={{ fontSize: 11, color: '#cbd5e1' }}>Call / Put ตาม Strike</div>
                </div>
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    background: '#f5b800',
                    color: '#111827',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ArrowRight size={14} />
                </span>
              </button>
            </div>

            {/* 3 Trust Checkmarks */}
            <div className="wrap" style={{ gap: 16, fontSize: 12.5, color: 'var(--muted)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Check size={14} color="#f5b800" /> ใช้ฟรีตลอด ไม่ใช่ตัวทดลอง
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Check size={14} color="#f5b800" /> โซนกลับตัว AI พร้อม SL / เป้า / Lot จริง
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Check size={14} color="#f5b800" /> เชื่อม MT5 EA &amp; Claude MCP ได้ทันที
              </span>
            </div>
          </div>

          {/* Right 3D Gold Bar Candlesticks "999.9" Graphic + Live Price Pill */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <svg viewBox="0 0 440 270" style={{ width: '100%', maxWidth: 440 }}>
              <defs>
                <linearGradient id="goldBar" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fde047" />
                  <stop offset="55%" stopColor="#f5b800" />
                  <stop offset="100%" stopColor="#d97706" />
                </linearGradient>
                <linearGradient id="roseBar" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fecaca" />
                  <stop offset="100%" stopColor="#d8928d" />
                </linearGradient>
              </defs>
              {/* Soft base shadow */}
              <ellipse cx="220" cy="238" rx="170" ry="14" fill="rgba(15,23,42,0.08)" />
              {/* Wicks */}
              <line x1="95" y1="90" x2="95" y2="232" stroke="#d97706" strokeWidth="3" />
              <line x1="168" y1="120" x2="168" y2="232" stroke="#d8928d" strokeWidth="3" />
              <line x1="242" y1="68" x2="242" y2="232" stroke="#d97706" strokeWidth="3" />
              <line x1="316" y1="36" x2="316" y2="232" stroke="#d97706" strokeWidth="3" />

              {/* 4 Gold Bullion 999.9 Candles */}
              <rect x="65" y="118" width="60" height="114" rx="8" fill="url(#goldBar)" />
              <text x="95" y="150" textAnchor="middle" fill="#92400e" fontSize="13" fontWeight="700" fontFamily="monospace">999.9</text>

              <rect x="138" y="158" width="60" height="74" rx="8" fill="url(#roseBar)" />
              <text x="168" y="190" textAnchor="middle" fill="#7f1d1d" fontSize="13" fontWeight="700" fontFamily="monospace">999.9</text>

              <rect x="212" y="96" width="60" height="136" rx="8" fill="url(#goldBar)" />
              <text x="242" y="130" textAnchor="middle" fill="#92400e" fontSize="13" fontWeight="700" fontFamily="monospace">999.9</text>

              <rect x="286" y="66" width="60" height="166" rx="8" fill="url(#goldBar)" />
              <text x="316" y="102" textAnchor="middle" fill="#92400e" fontSize="13" fontWeight="700" fontFamily="monospace">999.9</text>

              {/* Glowing Upward Golden Trend Arrow */}
              <path
                d="M 28 134 L 112 92 L 154 108 L 266 64 L 278 78 L 382 26"
                fill="none"
                stroke="#f59e0b"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polygon points="392,20 374,21 384,36" fill="#f59e0b" />
            </svg>

            {/* Live XAUUSD Price Pill */}
            <div
              className="card-soft mono"
              style={{
                borderRadius: 999,
                padding: '8px 18px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 12,
                boxShadow: 'var(--shadow)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}>
                <span className="dot" style={{ background: 'var(--green)' }} />
                XAUUSD ทองคำ
              </span>
              <span style={{ fontSize: 17, fontWeight: 800 }}>{price}</span>
              <span className="tag tag-green">▲ Live Feed</span>
            </div>
          </div>
        </div>

        {/* 4-Column Live Engine Proof Bar (Upgrading weak "3 members" counter!) */}
        <div
          className="grid-4"
          style={{
            marginTop: 28,
            paddingTop: 20,
            borderTop: '1px solid var(--border)',
          }}
        >
          <div className="card-soft">
            <div className="text-muted" style={{ fontSize: 12 }}>Boss Confluence Gate (สด)</div>
            <div className="mono" style={{ fontSize: 26, fontWeight: 800, marginTop: 2 }}>
              {confluenceScore} <span className="tag tag-green">{confluenceGate}</span>
            </div>
            <div className="text-muted" style={{ fontSize: 11.5 }}>Macro + CME OI/GEX + SMC + Session</div>
          </div>

          <div className="card-soft">
            <div className="text-muted" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
              <span className="dot" style={{ background: 'var(--green)' }} /> สัญญา CME OI ที่ติดตามสด
            </div>
            <div className="mono" style={{ fontSize: 26, fontWeight: 800, marginTop: 2 }}>24.8K+</div>
            <div className="text-muted" style={{ fontSize: 11.5 }}>Call/Put Strike Walls + Black-Scholes GEX</div>
          </div>

          <div className="card-soft">
            <div className="text-muted" style={{ fontSize: 12 }}>รูปแบบกราฟ &amp; ตัวกรอง EV</div>
            <div className="mono" style={{ fontSize: 26, fontWeight: 800, marginTop: 2 }}>25 แบบ</div>
            <div className="text-muted" style={{ fontSize: 11.5 }}>สแกนสดทุกไทม์เฟรม + กรอง Expectancy</div>
          </div>

          <div className="card-soft">
            <div className="text-muted" style={{ fontSize: 12 }}>ตัวเชื่อม AI &amp; Execution</div>
            <div className="mono" style={{ fontSize: 26, fontWeight: 800, marginTop: 2 }}>8 MCP</div>
            <div className="text-muted" style={{ fontSize: 11.5 }}>Claude · Cursor · OpenBot · MT5 EA</div>
          </div>
        </div>
      </section>

      {/* ========================================================= */}
      {/* MOBILE APP / PWA SHOWCASE (Exact image_2.png layout!)     */}
      {/* ========================================================= */}
      <section className="card" style={{ padding: '32px' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))',
            gap: 28,
            alignItems: 'center',
          }}
        >
          {/* Left Feature Grid */}
          <div className="stack-md">
            <div>
              <span className="tag tag-ai">● แอป TRADE LIKE A BOSS</span>
            </div>
            <h2 style={{ margin: 0, fontSize: 30, fontWeight: 800, lineHeight: 1.2 }}>
              เห็นโซนกลับตัว
              <br />
              <span style={{ color: '#e5a400' }}>ก่อนราคาไปถึง</span>
            </h2>
            <p className="text-muted" style={{ margin: 0, fontSize: 13.5 }}>
              ระบบบอกโซนซื้อขายที่ราคามีโอกาสกลับตัว โซนกวาดสภาพคล่อง Order Block ของเจ้า
              ซ้อนทับกำแพง CME OI/GEX พร้อมเกราะคุมพอร์ต MT5 EA ใช้ได้ทั้งคอมและมือถือด้วยบัญชีเดียว
            </p>

            <div className="wrap">
              <button className="btn btn-gold" onClick={() => onNavigate('analysis', 'overview')}>
                เปิดแอปบนเว็บ <ArrowRight size={15} />
              </button>
              <button className="btn" onClick={() => onNavigate('mcp')}>
                ดูตัวเชื่อม MCP &amp; MT5
              </button>
            </div>

            <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 10 }}>เครื่องมือครบใน TLaB OS</div>
              <div className="grid-2" style={{ gap: 10 }}>
                {[
                  { icon: TrendingUp, title: 'ตลาดเชิงลึก', sub: 'Pivot · IDM · CME GEX', page: 'oi' },
                  { icon: Sparkles, title: 'ห้องวางแผนเทรด', sub: 'ทีม AI 11 ตัว (Zero-Hallucination)', page: 'analysis' },
                  { icon: Mic, title: 'Boss AI Copilot', sub: 'ถามแผน · คำนวณ Lot สด', page: 'analysis' },
                  { icon: BarChart2, title: 'Quant Lab & Circuit', sub: 'Kelly · Monte Carlo · Backtest', page: 'mcp' },
                  { icon: Users, title: 'แดชบอร์ดกลยุทธ์', sub: 'บอร์ดแชร์แผนเรียลไทม์', page: 'board' },
                  { icon: ShieldCheck, title: 'ตัวคุมพอร์ต MT5', sub: 'Prop-Firm & Anti-Tilt Guard', page: 'journal' },
                ].map((f) => (
                  <button
                    key={f.title}
                    onClick={() => onNavigate(f.page)}
                    className="card-soft"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      textAlign: 'left',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      color: 'var(--fg)',
                    }}
                  >
                    <span
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        background: 'var(--ai-soft)',
                        color: 'var(--ai-accent)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <f.icon size={16} />
                    </span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 12.5 }}>{f.title}</div>
                      <div className="text-muted" style={{ fontSize: 11 }}>{f.sub}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Center Interactive iPhone Mockup Carousel (Exact image_2.png!) */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 268,
                borderRadius: 38,
                background: '#111827',
                padding: 10,
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div
                style={{
                  background: 'var(--surface)',
                  borderRadius: 29,
                  padding: '14px 14px 16px',
                  minHeight: 440,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div className="stack-sm">
                  <div className="row-between mono" style={{ fontSize: 11 }}>
                    <strong>9:41</strong>
                    <div style={{ width: 62, height: 14, borderRadius: 999, background: '#111827' }} />
                    <span>5G 100%</span>
                  </div>

                  <div
                    style={{
                      background: `linear-gradient(135deg, ${current.accent}22, ${current.accent}10)`,
                      border: `1px solid ${current.accent}44`,
                      borderRadius: 16,
                      padding: 12,
                      marginTop: 6,
                    }}
                  >
                    <div className="row-between">
                      <span style={{ fontWeight: 800, fontSize: 12 }}>XAUUSD · {price}</span>
                      <span className="tag tag-green">{current.badge}</span>
                    </div>
                    <svg viewBox="0 0 210 90" style={{ width: '100%', height: 84, marginTop: 8 }}>
                      <rect x="0" y="54" width="210" height="18" fill="#10b98122" />
                      <polyline
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="2.4"
                        points="8,72 34,64 58,68 88,52 114,58 144,34 172,40 202,18"
                      />
                      <line x1="8" y1="20" x2="202" y2="20" stroke="#ef4444" strokeDasharray="4 3" />
                      <line x1="8" y1="62" x2="202" y2="62" stroke="#3b82f6" strokeDasharray="4 3" />
                    </svg>
                    <div style={{ fontSize: 11.5, fontWeight: 700, marginTop: 4 }}>{current.zone}</div>
                  </div>

                  <div className="card-soft" style={{ padding: 11 }}>
                    <div style={{ fontWeight: 800, fontSize: 13 }}>{current.title}</div>
                    <p className="text-muted" style={{ margin: '4px 0 0', fontSize: 11.5 }}>{current.desc}</p>
                  </div>
                </div>

                <div className="row-between" style={{ paddingTop: 10, borderTop: '1px solid var(--border)', fontSize: 10.5, color: 'var(--muted)' }}>
                  <span>หน้าหลัก</span>
                  <span>กราฟ</span>
                  <span style={{ color: 'var(--gold)', fontWeight: 800 }}>TLaB AI</span>
                  <span>ระบบ OI</span>
                  <span>พอร์ต</span>
                </div>
              </div>
            </div>

            {/* Carousel Dots */}
            <div className="wrap" style={{ gap: 6 }}>
              {PHONE_SLIDES.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setSlide(idx)}
                  aria-label={`Slide ${idx + 1}`}
                  style={{
                    width: slide === idx ? 24 : 8,
                    height: 8,
                    borderRadius: 999,
                    border: 'none',
                    background: slide === idx ? 'var(--gold)' : 'var(--border-strong)',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                  }}
                />
              ))}
            </div>
            <div className="text-muted" style={{ fontSize: 12 }}>
              {slide + 1} จาก {PHONE_SLIDES.length} · {current.title}
            </div>
          </div>

          {/* Right PWA Download + Telegram + QR */}
          <div className="stack-md">
            <div>
              <span className="tag tag-gold">👑 TLaB OS ทุกแพลตฟอร์ม</span>
            </div>
            <h3 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>
              TRADE LIKE A BOSS
              <br />
              ในมือคุณ
            </h3>
            <p className="text-muted" style={{ margin: 0, fontSize: 13 }}>
              ติดตั้งเป็นแอปบน iPhone / Android ผ่าน PWA ได้ทันที เข้าสู่ระบบด้วยบัญชีเดียวกับเว็บ
              รับแจ้งเตือน Golden Zone และ MT5 Firewall ผ่าน Telegram อัตโนมัติ
            </p>
            <div className="wrap">
              <button className="btn btn-gold" onClick={() => onNavigate('mcp')}>
                <Download size={15} /> ตั้งค่า Telegram &amp; MT5
              </button>
              <button className="btn" onClick={() => onNavigate('analysis', 'overview')}>
                เปิดแอปเลย
              </button>
            </div>
            <div className="card-soft" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  width: 72,
                  height: 72,
                  background: '#ffffff',
                  padding: 6,
                  borderRadius: 10,
                  border: '1px solid #e2e8f0',
                  flexShrink: 0,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(5, 1fr)',
                  gap: 2,
                }}
              >
                {[1,1,1,0,1, 1,0,1,1,0, 1,1,1,0,1, 0,1,0,1,1, 1,0,1,1,1].map((bit, i) => (
                  <div key={i} style={{ background: bit ? '#111827' : '#ffffff', borderRadius: 1 }} />
                ))}
              </div>
              <div style={{ fontSize: 12 }}>
                <strong>เปิดบนมือถือทันที (PWA)</strong>
                <div className="text-muted">iPhone: กด Share → Add to Home Screen</div>
                <div className="text-muted">Android: กด Install App จาก Chrome</div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
