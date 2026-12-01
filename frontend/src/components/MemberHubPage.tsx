import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Download,
  ExternalLink,
  MessageSquare,
  Mic,
  Pause,
  Play,
  Send,
  ShieldCheck,
  Smartphone,
  ThumbsUp,
  Users,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useAuth } from '../auth';

interface Props {
  termData: any;
  livePrice?: number;
  onNavigate: (page: 'hq' | 'oi' | 'signals' | 'analysis' | 'market' | 'mcp' | 'journal', subtab?: string) => void;
  onOpenVoice: () => void;
}

const SLIDE_TITLES = [
  '1 จาก 6 · AI หาจุดน่ารอราคากลับตัว & Golden Zone',
  '2 จาก 6 · กำแพง Options OI & Gamma Flip สด',
  '3 จาก 6 · โครงสร้าง Channel & Elliott Wave',
  '4 จาก 6 · แผนทองเช้าบอส (Boss Morning Desk)',
  '5 จาก 6 · Killzone, ADR & ทองไทย 96.5%',
  '6 จาก 6 · TLaB Risk Firewall & MT5 Guard',
];

export const MemberHubPage: React.FC<Props> = ({ termData, livePrice, onNavigate, onOpenVoice }) => {
  const { user, openAuthModal } = useAuth();
  const [slideIdx, setSlideIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [qrSvg, setQrSvg] = useState<string>('');
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [installNote, setInstallNote] = useState('');

  // Live Member Community Board state
  const [posts, setPosts] = useState<any[]>([]);
  const [commSym, setCommSym] = useState('ALL');
  const [commBias, setCommBias] = useState('ALL');
  const [showComposer, setShowComposer] = useState(false);
  const [newPost, setNewPost] = useState({
    symbol: 'XAUUSD',
    style_tag: 'OI Wall + SMC',
    bias: 'BULLISH',
    title: '',
    entry_zone: '',
    invalidation: '',
    target_zone: '',
    body: '',
  });
  const [postStatus, setPostStatus] = useState('');

  const appUrl = useMemo(() => {
    if (typeof window !== 'undefined' && window.location.protocol.startsWith('http') && !window.location.hostname.includes('localhost')) {
      return window.location.origin + window.location.pathname;
    }
    return 'https://boss4862-pro.github.io/tlab-os/';
  }, []);

  // Generate real scannable ISO QR SVG for TLaB OS URL
  useEffect(() => {
    QRCode.toString(appUrl, {
      type: 'svg',
      margin: 1,
      width: 150,
      color: { dark: '#0b0e14', light: '#ffffff' },
    })
      .then(setQrSvg)
      .catch(() => {});
  }, [appUrl]);

  // Capture browser PWA install prompt when available
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Auto-rotate mobile showcase carousel
  useEffect(() => {
    if (!autoPlay) return;
    const t = setInterval(() => setSlideIdx((i) => (i + 1) % SLIDE_TITLES.length), 4200);
    return () => clearInterval(t);
  }, [autoPlay]);

  const loadCommunity = () => {
    apiGet(`/api/community${commSym !== 'ALL' ? `?symbol=${commSym}` : ''}`)
      .then((res) => setPosts(res?.posts || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadCommunity();
  }, [commSym]);

  const handleInstallPwa = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallNote(choice?.outcome === 'accepted' ? 'ติดตั้งแอป TLaB OS ลงเครื่องเรียบร้อย ✓' : 'ยกเลิกการติดตั้ง — สามารถกดเพิ่มลงหน้าจอโฮมได้ทุกเมื่อ');
      setInstallPrompt(null);
      return;
    }
    setInstallNote('iPhone (Safari): กดปุ่มแชร์ (↑) → เพิ่มไปยังหน้าจอโฮม | Android (Chrome): กดเมนู ⋮ → ติดตั้งแอป');
  };

  const submitPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPost.title.trim() || !newPost.body.trim()) return;
    setPostStatus('กำลังโพสต์แผน...');
    const res = await apiPost('/api/community', {
      ...newPost,
      author: user?.display_name || 'TLAB Member',
    });
    if (res?.ok) {
      setNewPost({
        symbol: 'XAUUSD',
        style_tag: 'OI Wall + SMC',
        bias: 'BULLISH',
        title: '',
        entry_zone: '',
        invalidation: '',
        target_zone: '',
        body: '',
      });
      setShowComposer(false);
      setPostStatus('แชร์แผนเทรดเข้าห้องรวมเรียบร้อย ✓');
      loadCommunity();
    } else {
      setPostStatus('บันทึกไม่สำเร็จ ลองใหม่อีกครั้งครับ');
    }
    setTimeout(() => setPostStatus(''), 3500);
  };

  const likePost = async (id: number) => {
    await apiPost(`/api/community/${id}/like`, {});
    setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, likes: Number(p.likes || 0) + 1 } : p)));
  };

  const spot = livePrice || termData?.market?.price || 0;
  const smc = termData?.smc;
  const oi = termData?.oi_gex;
  const morning = termData?.morning_intel;
  const adr = termData?.adr;
  const kz = termData?.killzone;
  const thaiGold = termData?.global_macro?.thai_gold;

  const visiblePosts = posts.filter((p) => commBias === 'ALL' || p.bias === commBias);

  const tools = [
    {
      title: 'ตลาดเชิงลึก',
      sub: 'Pivot · IDM · สภาพคล่อง',
      icon: <BarChart3 size={16} />,
      onClick: () => onNavigate('analysis', 'liquidity'),
    },
    {
      title: 'ห้องวางแผนเทรด',
      sub: 'ทีม AI 5 บทบาท',
      icon: <Users size={16} />,
      onClick: () => onNavigate('analysis', 'overview'),
    },
    {
      title: 'TLAB Voice ผู้ช่วยเสียง',
      sub: 'เสียงภาษาไทย · รูปกราฟ',
      icon: <Mic size={16} />,
      onClick: onOpenVoice,
    },
    {
      title: 'Quant Lab',
      sub: 'Kelly · Monte Carlo',
      icon: <Activity size={16} />,
      onClick: () => onNavigate('mcp'),
    },
    {
      title: 'ห้องแชตรวมแผนเทรด',
      sub: 'เรียลไทม์ · แชร์มุมมอง',
      icon: <MessageSquare size={16} />,
      onClick: () => document.getElementById('tlab-community-board')?.scrollIntoView({ behavior: 'smooth' }),
    },
    {
      title: 'ตัวคุมความเสี่ยง & Firewall',
      sub: 'ความเสี่ยงรวม · Anti-Tilt',
      icon: <ShieldCheck size={16} />,
      onClick: () => onNavigate('journal'),
    },
  ];

  return (
    <div className="stack-lg">
      {/* ========================================================= */}
      {/* HERO: TLAB OS MOBILE APP SHOWCASE + QR CODE + 6 TOOLS     */}
      {/* ========================================================= */}
      <div
        className="card"
        style={{
          padding: '28px 24px',
          background: 'linear-gradient(135deg, var(--surface) 0%, var(--surface-2) 100%)',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            gap: 28,
            alignItems: 'center',
          }}
        >
          {/* Left: Headline + CTA + 6 App Tool Quick-Cards */}
          <div className="stack-md">
            <div>
              <span className="tag tag-ai" style={{ marginBottom: 10 }}>
                <Smartphone size={12} /> แอป TLAB OS · Trade Like a Boss
              </span>
              <h1 style={{ margin: '8px 0 0', fontSize: 34, lineHeight: 1.15, fontWeight: 800 }}>
                เห็นโซนกลับตัว
                <br />
                <span className="text-gold">ก่อนราคาไปถึง</span>
              </h1>
              <p className="text-muted" style={{ marginTop: 10, fontSize: 13.5, lineHeight: 1.65 }}>
                แอปบอกโซนซื้อขายที่ราคามีโอกาสกลับตัว โซนกวาดสภาพคล่อง Order Block ของเจ้า กำแพง Options OI
                และจุดที่โครงสร้างเปลี่ยน พร้อมให้ AI สรุปว่าควรรอราคาที่ไหน ใช้ได้ทั้งบนคอมและมือถือด้วยบัญชีเดียวกับเว็บ
              </p>
            </div>

            <div className="wrap" style={{ gap: 10 }}>
              <button className="btn btn-gold" onClick={() => onNavigate('hq')}>
                เปิดแอปบนเว็บ <ArrowRight size={15} />
              </button>
              <button className="btn btn-outline" onClick={() => onNavigate('analysis', 'chart')}>
                ดูกราฟ &amp; เครื่องมือทั้งหมด
              </button>
            </div>

            <div className="wrap text-muted" style={{ gap: 14, fontSize: 12 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <CheckCircle2 size={14} className="text-green" /> ใช้บัญชีเดียวกับเว็บ
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <CheckCircle2 size={14} className="text-green" /> ข้อมูลสดตรงกันทั้งเว็บและมือถือ
              </span>
            </div>

            <div className="stack-sm" style={{ marginTop: 4 }}>
              <strong style={{ fontSize: 13 }}>เครื่องมือในแอป TLaB OS</strong>
              <div className="grid-3" style={{ gap: 8 }}>
                {tools.map((t) => (
                  <button
                    key={t.title}
                    onClick={t.onClick}
                    className="card-soft"
                    style={{
                      textAlign: 'left',
                      cursor: 'pointer',
                      padding: '10px 11px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 9,
                      fontFamily: 'inherit',
                      color: 'var(--fg)',
                    }}
                  >
                    <div
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 9,
                        background: 'var(--gold-soft)',
                        color: 'var(--gold)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {t.icon}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 12, lineHeight: 1.25 }}>{t.title}</div>
                      <div className="text-muted" style={{ fontSize: 10.5, marginTop: 2 }}>{t.sub}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Center: Interactive Mobile Mockup Carousel (Powered by Real Live Data!) */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 288,
                borderRadius: 34,
                border: '8px solid #161b26',
                background: 'var(--bg)',
                boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
                overflow: 'hidden',
              }}
            >
              {/* Phone Top Notch / Status Bar */}
              <div
                className="mono"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 16px 6px',
                  fontSize: 10.5,
                  color: 'var(--muted)',
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <span>{new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false })}</span>
                <span style={{ width: 64, height: 14, borderRadius: 999, background: '#0b0e14' }} />
                <span className="text-gold">TLAB</span>
              </div>

              {/* Phone Body — Live Dynamic Slide */}
              <div style={{ padding: 12, minHeight: 375, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="row-between">
                  <div>
                    <div className="text-muted" style={{ fontSize: 10 }}>อัปเดตสด · XAUUSD</div>
                    <strong className="mono" style={{ fontSize: 17 }}>
                      {spot ? Number(spot).toFixed(2) : '—'}
                    </strong>
                  </div>
                  <span className={`tag ${smc?.trend === 'BULLISH' ? 'tag-green' : 'tag-red'} mono`} style={{ fontSize: 10 }}>
                    {smc?.trend || 'LIVE'}
                  </span>
                </div>

                {slideIdx === 0 && (
                  <>
                    <div
                      style={{
                        borderRadius: 14,
                        padding: 12,
                        background: 'linear-gradient(135deg, rgba(124,108,246,0.28), rgba(212,160,23,0.16))',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div className="row-between">
                        <strong style={{ fontSize: 13 }}>กรอบราคา &amp; Confluence</strong>
                        <strong className="mono text-gold" style={{ fontSize: 18 }}>
                          {smc?.confluence?.score ?? 78}/100
                        </strong>
                      </div>
                      <div className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>
                        Boss Gate: <strong>{smc?.confluence?.gate || 'WAIT'}</strong> · Channel {smc?.channel?.position_pct ?? 50}%
                      </div>
                    </div>

                    <div className="card-soft stack-sm" style={{ padding: 10, gap: 6 }}>
                      <div className="row-between">
                        <strong style={{ fontSize: 12 }}>จุดน่ารอราคากลับตัว (AI)</strong>
                        <span className="tag tag-ai" style={{ fontSize: 9.5 }}>Golden Zone</span>
                      </div>
                      <div className="mono" style={{ fontSize: 11.5 }}>
                        Zone: <strong className="text-green">{smc?.smc?.golden_zone ? `${smc.smc.golden_zone.low} – ${smc.smc.golden_zone.high}` : 'กำลังคำนวณ'}</strong>
                      </div>
                      <div className="mono text-muted" style={{ fontSize: 10.5 }}>
                        BSL {smc?.smc?.bsl ?? '—'} · SSL {smc?.smc?.ssl ?? '—'}
                      </div>
                    </div>
                  </>
                )}

                {slideIdx === 1 && (
                  <div className="card-soft stack-sm" style={{ padding: 10, gap: 6 }}>
                    <div className="row-between">
                      <strong style={{ fontSize: 12 }}>กำแพง Options OI สด</strong>
                      <span className="tag tag-green mono" style={{ fontSize: 9 }}>{oi?.data_badge || 'LIVE OI'}</span>
                    </div>
                    <div className="row-between mono" style={{ fontSize: 11.5 }}>
                      <span className="text-red">Call Wall</span>
                      <strong>{oi?.call_wall?.cfd_price ?? '—'}</strong>
                    </div>
                    <div className="row-between mono" style={{ fontSize: 11.5 }}>
                      <span className="text-gold">Gamma Flip</span>
                      <strong>{oi?.gamma_flip_cfd ?? '—'}</strong>
                    </div>
                    <div className="row-between mono" style={{ fontSize: 11.5 }}>
                      <span className="text-blue">Put Wall</span>
                      <strong>{oi?.put_wall?.cfd_price ?? '—'}</strong>
                    </div>
                    <div className="text-muted" style={{ fontSize: 10.5 }}>
                      {oi?.dealer_regime === 'POSITIVE_GAMMA' ? 'Positive Gamma: เจ้ามือคุมกรอบ' : 'Negative Gamma: ระวังเบรกแรง'}
                    </div>
                  </div>
                )}

                {slideIdx === 2 && (
                  <div className="card-soft stack-sm" style={{ padding: 10, gap: 6 }}>
                    <strong style={{ fontSize: 12 }}>โครงสร้าง MSS &amp; Channel</strong>
                    <div className="mono" style={{ fontSize: 11.5 }}>
                      Channel: <strong>{smc?.channel?.direction || '—'}</strong> ({smc?.channel?.position_pct ?? 50}%)
                    </div>
                    <div className="mono" style={{ fontSize: 11.5 }}>
                      MSS 4 ขั้น: <strong className="text-gold">{smc?.mss?.completed_steps ?? 0}/4</strong> ({smc?.mss?.status_th || 'เฝ้าดู'})
                    </div>
                    <div className="mono text-muted" style={{ fontSize: 10.5 }}>
                      VWAP: {smc?.vwap ?? '—'} · RSI(14): {smc?.rsi14_now ?? '—'}
                    </div>
                  </div>
                )}

                {slideIdx === 3 && (
                  <div className="card-soft stack-sm" style={{ padding: 10, gap: 6 }}>
                    <strong style={{ fontSize: 12 }}>Boss Morning Desk (H1)</strong>
                    <div className="mono" style={{ fontSize: 11.5 }}>
                      Bias: <strong className="text-gold">{morning?.bias_label || 'ดูแผนเช้าบนแดชบอร์ด'}</strong>
                    </div>
                    <div className="mono text-muted" style={{ fontSize: 10.5 }}>
                      {morning?.regime ? `Regime: ${morning.regime}` : 'อัปเดตบทวิเคราะห์ทองคำรายวัน'}
                    </div>
                  </div>
                )}

                {slideIdx === 4 && (
                  <div className="card-soft stack-sm" style={{ padding: 10, gap: 6 }}>
                    <strong style={{ fontSize: 12 }}>Killzone · ADR · ทองไทย</strong>
                    <div className="mono" style={{ fontSize: 11.5 }}>
                      Killzone: <strong className="text-gold">{kz?.name || 'Active'}</strong>
                    </div>
                    <div className="mono" style={{ fontSize: 11.5 }}>
                      ADR วันนี้: <strong>{adr ? `${adr.used_pct}% ($${adr.today_range_usd}/$${adr.adr_usd})` : '—'}</strong>
                    </div>
                    {thaiGold && (
                      <div className="mono" style={{ fontSize: 11.5 }}>
                        ทองแท่งไทย: <strong className="text-gold">{thaiGold.bar_sell} บ.</strong>
                      </div>
                    )}
                  </div>
                )}

                {slideIdx === 5 && (
                  <div className="card-soft stack-sm" style={{ padding: 10, gap: 6 }}>
                    <strong style={{ fontSize: 12 }}>TLaB Risk Firewall (5 ด่าน)</strong>
                    <div className="mono text-green" style={{ fontSize: 11.5 }}>
                      {termData?.war_room?.firewall?.approved ? '✓ APPROVED · พร้อมเทรดตามแผน' : '⛔ BLOCKED · ป้องกันพอร์ตอัตโนมัติ'}
                    </div>
                    <div className="text-muted" style={{ fontSize: 10.5 }}>
                      ตรวจ Max Risk, Daily DD, News Blackout, Anti-Tilt และ Spread Guard ก่อนส่งออเดอร์
                    </div>
                  </div>
                )}

                {/* Bottom Phone Action Strip */}
                <div style={{ marginTop: 'auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <button className="pill active" style={{ justifyContent: 'center', fontSize: 11 }} onClick={() => onNavigate('oi')}>
                    ดูบนกราฟ
                  </button>
                  <button className="pill" style={{ justifyContent: 'center', fontSize: 11 }} onClick={() => onNavigate('analysis', 'patterns')}>
                    คู่มือ 25 แบบ
                  </button>
                </div>
              </div>
            </div>

            {/* Carousel Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                className="icon-circle"
                style={{ width: 28, height: 28 }}
                onClick={() => setAutoPlay(!autoPlay)}
                title={autoPlay ? 'หยุดสไลด์ชั่วคราว' : 'เล่นสไลด์อัตโนมัติ'}
              >
                {autoPlay ? <Pause size={12} /> : <Play size={12} />}
              </button>
              <div style={{ display: 'flex', gap: 5 }}>
                {SLIDE_TITLES.map((_, idx) => (
                  <button
                    key={idx}
                    onClick={() => setSlideIdx(idx)}
                    style={{
                      width: slideIdx === idx ? 18 : 7,
                      height: 7,
                      borderRadius: 999,
                      border: 'none',
                      cursor: 'pointer',
                      background: slideIdx === idx ? 'var(--gold)' : 'var(--border-strong)',
                      transition: 'all 0.2s',
                    }}
                    aria-label={`Slide ${idx + 1}`}
                  />
                ))}
              </div>
            </div>
            <div className="text-muted" style={{ fontSize: 11.5, textAlign: 'center' }}>
              {SLIDE_TITLES[slideIdx]}
            </div>
          </div>

          {/* Right: TLAB OS ในมือคุณ + Install PWA + Real Scannable QR Code */}
          <div className="stack-md">
            <div>
              <span className="tag tag-gold" style={{ marginBottom: 8 }}>สำหรับสมาชิก TLaB OS</span>
              <h2 style={{ margin: '6px 0 0', fontSize: 24, fontWeight: 800 }}>
                TLAB OS
                <br />
                ในมือคุณ
              </h2>
              <p className="text-muted" style={{ fontSize: 13, marginTop: 8, lineHeight: 1.6 }}>
                ติดตั้งเป็นแอปบน Android หรือ iPhone ผ่านเว็บแอป (PWA) เข้าสู่ระบบด้วยบัญชีเดียวกับเว็บ
                ข้อมูลสดตรงกันทุกเครื่อง พร้อมรับแจ้งเตือนผ่าน Telegram ได้ทันที
              </p>
            </div>

            <div className="wrap" style={{ gap: 8 }}>
              <button className="btn btn-gold" onClick={handleInstallPwa}>
                <Download size={15} /> ติดตั้งแอป (PWA)
              </button>
              <a
                href={appUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline"
                style={{ textDecoration: 'none' }}
              >
                เปิดแอป <ExternalLink size={14} />
              </a>
            </div>

            <div className="text-muted" style={{ fontSize: 11.5 }}>
              <strong>Android:</strong> เปิดใน Chrome → กดติดตั้งแอป · <strong>iPhone:</strong> เปิดใน Safari → กดแชร์แล้วเพิ่มลงหน้าจอโฮม
            </div>

            {installNote && (
              <div className="card-soft" style={{ fontSize: 12, borderLeft: '3px solid var(--gold)' }}>
                {installNote}
              </div>
            )}

            {/* Real Scannable QR Code Card */}
            <div className="card-soft" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 12 }}>
              <div
                style={{
                  width: 116,
                  height: 116,
                  borderRadius: 12,
                  background: '#ffffff',
                  padding: 6,
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
              <div className="stack-sm" style={{ gap: 4 }}>
                <strong style={{ fontSize: 13 }}>สแกนด้วยกล้องมือถือ</strong>
                <div className="text-muted" style={{ fontSize: 11.5 }}>
                  เพื่อเปิด TLaB OS บนมือถือทันทีและเพิ่มลงหน้าจอโฮม
                </div>
                <div className="mono text-gold" style={{ fontSize: 10.5, wordBreak: 'break-all' }}>
                  {appUrl}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* LIVE MEMBER COMMUNITY STRATEGY BOARD (ห้องแชตรวมแผนเทรด)  */}
      {/* ========================================================= */}
      <div id="tlab-community-board" className="card stack-md">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              ห้องแชตรวมแผนเทรดสมาชิก (TLaB Community Desk)
            </h2>
            <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
              แลกเปลี่ยนมุมมองโซนราคา จุด Invalidation และแผนเทรดอย่างมีวินัย · ทุกโพสต์เป็นข้อมูลศึกษาไม่ใช่คำแนะนำการลงทุน
            </p>
          </div>
          <div className="wrap" style={{ gap: 6 }}>
            {['ALL', 'XAUUSD', 'EURUSD', 'USDJPY', 'BTCUSD'].map((s) => (
              <button key={s} className={`pill ${commSym === s ? 'active' : ''}`} onClick={() => setCommSym(s)}>
                {s === 'ALL' ? 'ทุกคู่' : s}
              </button>
            ))}
            <span className="text-muted">|</span>
            {[
              { id: 'ALL', label: 'ทุกฝั่ง' },
              { id: 'BULLISH', label: 'ฝั่งซื้อ' },
              { id: 'BEARISH', label: 'ฝั่งขาย' },
            ].map((b) => (
              <button key={b.id} className={`pill ${commBias === b.id ? 'active' : ''}`} onClick={() => setCommBias(b.id)}>
                {b.label}
              </button>
            ))}
            <button
              className="btn btn-gold btn-sm"
              onClick={() => (user ? setShowComposer(!showComposer) : openAuthModal('login'))}
            >
              {user ? (showComposer ? 'ปิดฟอร์ม' : '+ แชร์แผนเทรด') : 'เข้าสู่ระบบเพื่อโพสต์'}
            </button>
          </div>
        </div>

        {postStatus && (
          <div className="card-soft" style={{ fontSize: 12.5, borderLeft: '3px solid var(--gold)', fontWeight: 600 }}>
            {postStatus}
          </div>
        )}

        {showComposer && (
          <form onSubmit={submitPost} className="card-soft stack-sm" style={{ borderLeft: '4px solid var(--gold)' }}>
            <div className="grid-3">
              <select
                className="select"
                value={newPost.symbol}
                onChange={(e) => setNewPost({ ...newPost, symbol: e.target.value })}
              >
                <option value="XAUUSD">XAUUSD (ทองคำ)</option>
                <option value="EURUSD">EURUSD</option>
                <option value="USDJPY">USDJPY</option>
                <option value="BTCUSD">BTCUSD</option>
              </select>
              <select
                className="select"
                value={newPost.bias}
                onChange={(e) => setNewPost({ ...newPost, bias: e.target.value })}
              >
                <option value="BULLISH">มุมมองฝั่งซื้อ (BULLISH)</option>
                <option value="BEARISH">มุมมองฝั่งขาย (BEARISH)</option>
                <option value="NEUTRAL">เฝ้าดูในกรอบ (NEUTRAL)</option>
              </select>
              <input
                className="input"
                placeholder="สไตล์ (เช่น OI Wall + SMC)"
                value={newPost.style_tag}
                onChange={(e) => setNewPost({ ...newPost, style_tag: e.target.value })}
              />
            </div>
            <input
              className="input"
              placeholder="หัวข้อแผนเทรด (เช่น รอ Sweep Asia Low แล้วกลับเข้า FVG)"
              value={newPost.title}
              onChange={(e) => setNewPost({ ...newPost, title: e.target.value })}
              required
            />
            <div className="grid-3">
              <input
                className="input mono"
                placeholder="โซนเฝ้าดู (Entry Zone)"
                value={newPost.entry_zone}
                onChange={(e) => setNewPost({ ...newPost, entry_zone: e.target.value })}
              />
              <input
                className="input mono"
                placeholder="จุดยกเลิกแผน (Invalidation)"
                value={newPost.invalidation}
                onChange={(e) => setNewPost({ ...newPost, invalidation: e.target.value })}
              />
              <input
                className="input mono"
                placeholder="เป้าหมาย (Target Zone)"
                value={newPost.target_zone}
                onChange={(e) => setNewPost({ ...newPost, target_zone: e.target.value })}
              />
            </div>
            <textarea
              className="textarea"
              rows={3}
              placeholder="เหตุผลประกอบตามโครงสร้าง / กำแพง OI / ข่าว..."
              value={newPost.body}
              onChange={(e) => setNewPost({ ...newPost, body: e.target.value })}
              required
            />
            <div className="row-between">
              <span className="text-muted" style={{ fontSize: 11.5 }}>
                โพสต์ในชื่อ <strong>{user?.display_name || 'TLAB Member'}</strong> · เพื่อการศึกษาเท่านั้น
              </span>
              <button type="submit" className="btn btn-gold btn-sm">
                <Send size={13} /> ส่งแผนเข้าห้องรวม
              </button>
            </div>
          </form>
        )}

        <div className="grid-2">
          {visiblePosts.length === 0 ? (
            <div className="card-soft text-muted">ยังไม่มีแผนเทรดในตัวกรองนี้</div>
          ) : (
            visiblePosts.map((p) => (
              <div
                key={p.id}
                className="card-soft stack-sm"
                style={{
                  borderLeft: `4px solid ${p.bias === 'BULLISH' ? 'var(--green)' : p.bias === 'BEARISH' ? 'var(--red)' : 'var(--gold)'}`,
                }}
              >
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <div className="wrap" style={{ gap: 6 }}>
                    <span className="tag tag-gold mono">{p.symbol}</span>
                    <span className={`tag ${p.bias === 'BULLISH' ? 'tag-green' : p.bias === 'BEARISH' ? 'tag-red' : 'tag-muted'}`}>
                      {p.bias}
                    </span>
                    <span className="tag tag-muted">{p.style_tag}</span>
                  </div>
                  <span className="text-muted mono" style={{ fontSize: 11 }}>
                    {p.author}
                  </span>
                </div>

                <div style={{ fontWeight: 800, fontSize: 14.5 }}>{p.title}</div>
                <div className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.55 }}>{p.body}</div>

                {(p.entry_zone || p.invalidation || p.target_zone) && (
                  <div className="grid-3 mono" style={{ fontSize: 11, gap: 6 }}>
                    <div className="card" style={{ padding: '6px 8px' }}>
                      <div className="text-muted" style={{ fontSize: 9.5 }}>โซนเฝ้าดู</div>
                      <strong>{p.entry_zone || '—'}</strong>
                    </div>
                    <div className="card" style={{ padding: '6px 8px' }}>
                      <div className="text-muted" style={{ fontSize: 9.5 }}>Invalidation</div>
                      <strong className="text-red">{p.invalidation || '—'}</strong>
                    </div>
                    <div className="card" style={{ padding: '6px 8px' }}>
                      <div className="text-muted" style={{ fontSize: 9.5 }}>เป้าหมาย</div>
                      <strong className="text-green">{p.target_zone || '—'}</strong>
                    </div>
                  </div>
                )}

                <div className="row-between" style={{ paddingTop: 4, borderTop: '1px solid var(--border)', fontSize: 11.5 }}>
                  <span className="text-muted mono">
                    {p.created_at ? new Date(p.created_at).toLocaleString('th-TH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}
                  </span>
                  <button className="pill" style={{ fontSize: 11 }} onClick={() => likePost(p.id)}>
                    <ThumbsUp size={12} /> เห็นด้วย ({p.likes || 0})
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
