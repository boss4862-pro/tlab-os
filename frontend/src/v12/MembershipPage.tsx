import React, { useEffect, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Flame,
  Gift,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../auth';
import { supabase } from '../lib/supabase';

interface Props {
  onLogin: () => void;
  onNavigate?: (page: any) => void;
}

interface MemberProfileExtra {
  tier: string;
  referral_code: string;
  referral_count: number;
  pro_until: string | null;
  checkin_streak: number;
  last_checkin_date: string | null;
  xp_points: number;
  referred_by: string | null;
}

const TIERS = [
  {
    id: 'free',
    name: 'Free Member',
    price: 'ฟรี ฿0',
    sub: 'เริ่มต้นใช้งานได้ทันที',
    featured: false,
    perks: [
      'แผนทองคำรายวัน 3 รอบ (07:00 · 14:00 · 21:00 น.)',
      'กราฟสภาพคล่อง 7 ชั้น + บันไดระดับราคา ★1–5',
      'ราคาแฟร์ทองแท่งไทย 96.5% & เทียบโบรคไทยสด',
      'Trading Journal ฟรี 1 บัญชี (นำเข้า MT5 + วัดคะแนนวินัย)',
      'อินดิเคเตอร์ TradingView Pine v6 + เครื่องมือคำนวณ 9 ตัว',
    ],
  },
  {
    id: 'pro',
    name: 'Pro Trader',
    price: 'ปลดล็อกฟรีเมื่อชวนเพื่อน 1 คน',
    sub: 'หรือสิทธิ์สมาชิกเชิงลึกสำหรับเทรดเดอร์จริงจัง',
    featured: true,
    perks: [
      'ทุกฟีเจอร์ของ Free Member ครบทั้งหมด',
      'ย้อนดูประวัติแผน 12 รอบ + Round-over-Round Diff เต็มรูปแบบ',
      'แจ้งเตือนราคาสูงสุด 50 ระดับ + เชื่อม Discord & Custom Webhook',
      'Trading Journal ซิงก์ MT5 อัตโนมัติ + วิเคราะห์อารมณ์ & MAE/MFE',
      'ชวนเพื่อนสมัคร 1 คน รับสิทธิ์ Pro เพิ่มอัตโนมัติ +30 วันทันที',
    ],
  },
  {
    id: 'partner',
    name: 'Partner Desk (1-on-1)',
    price: 'ติดต่อทีมดูแลบัญชี',
    sub: 'สำหรับผู้ใช้งานระบบเทรดอัตโนมัติ (MT5 EA) และดูแลใกล้ชิด',
    featured: false,
    perks: [
      'ทุกฟีเจอร์ของ Pro Trader ครบทั้งหมด',
      'สิทธิ์ใช้งานระบบเทรดอัตโนมัติ MT5 Gold EA + คู่มือตั้งค่า VPS',
      'เช็กอินและปรึกษาโครงสร้างการบริหารความเสี่ยงผ่าน LINE OA 1-on-1',
      'อัปเดตอินดิเคเตอร์และเวอร์ชันระบบใหม่ก่อนใคร',
    ],
  },
];

export const MembershipPage: React.FC<Props> = ({ onLogin, onNavigate }) => {
  const { user } = useAuth();
  const [extra, setExtra] = useState<MemberProfileExtra | null>(null);
  const [refInput, setRefInput] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('ref') || '';
  });
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const loadProfile = async () => {
    if (!supabase || !user?.id) return;
    const { data } = await supabase
      .from('profiles')
      .select('tier, referral_code, referral_count, pro_until, checkin_streak, last_checkin_date, xp_points, referred_by')
      .eq('id', user.id)
      .maybeSingle();
    if (data) {
      setExtra({
        tier: String(data.tier || 'free'),
        referral_code: String(data.referral_code || `TLAB${user.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`),
        referral_count: Number(data.referral_count || 0),
        pro_until: data.pro_until || null,
        checkin_streak: Number(data.checkin_streak || 0),
        last_checkin_date: data.last_checkin_date || null,
        xp_points: Number(data.xp_points || 0),
        referred_by: data.referred_by || null,
      });
    }
  };

  useEffect(() => {
    loadProfile();
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const notify = (tone: 'ok' | 'err', text: string) => {
    setMsg({ tone, text });
    window.setTimeout(() => setMsg((cur) => (cur?.text === text ? null : cur)), 4500);
  };

  const refUrl = extra?.referral_code
    ? `${typeof window !== 'undefined' ? window.location.origin : 'https://tlabgold.com'}/?ref=${extra.referral_code}`
    : '';

  const copyRef = async () => {
    if (!refUrl) return;
    try {
      await navigator.clipboard.writeText(refUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // ignore
    }
  };

  const handleCheckin = async () => {
    if (!supabase || !user?.id) {
      onLogin();
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('claim_daily_checkin');
      if (error) throw error;
      if (data?.already_checked_in) {
        notify('ok', `วันนี้คุณเช็กอินวินัยแล้ว (ต่อเนื่อง ${data.checkin_streak} วัน · ${data.xp_points} XP)`);
      } else {
        notify('ok', `เช็กอินวินัยสำเร็จ! ต่อเนื่อง ${data.checkin_streak} วัน · สะสม ${data.xp_points} XP`);
      }
      await loadProfile();
    } catch (err: any) {
      notify('err', err?.message || 'เช็กอินไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user?.id) {
      onLogin();
      return;
    }
    if (!refInput.trim()) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('apply_referral_code', { p_code: refInput.trim() });
      if (error) throw error;
      if (!data?.ok) {
        notify('err', data?.error || 'ใช้รหัสแนะนำไม่สำเร็จ');
      } else {
        notify('ok', 'ยืนยันรหัสแนะนำสำเร็จ! ผู้ชวนได้รับสิทธิ์ Pro +30 วัน และคุณได้รับโบนัส +50 XP');
        setRefInput('');
        await loadProfile();
      }
    } catch (err: any) {
      notify('err', err?.message || 'ไม่สามารถยืนยันรหัสแนะนำได้');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="v12-page">
      <header className="v12-desk-header">
        <div className="v12-desk-head-top">
          <div>
            <div className="v12-eyebrow">TLAB MEMBERSHIP &amp; DISCIPLINE REWARDS</div>
            <h1 className="v12-h1"><Crown size={26} style={{ verticalAlign: -5 }} /> แพ็กเกจสมาชิก · เช็กอินวินัย &amp; ชวนเพื่อนปลดล็อก Pro</h1>
          </div>
          {!user && (
            <button type="button" className="v12-btn-primary" onClick={onLogin}>
              สมัคร / เข้าสู่ระบบฟรี
            </button>
          )}
        </div>
      </header>

      {msg && (
        <div className={`v12-status-banner ${msg.tone}`}>
          {msg.tone === 'ok' ? <Check size={15} /> : <ShieldCheck size={15} />}
          <span>{msg.text}</span>
        </div>
      )}

      {/* Logged-in Member Control Panel */}
      {user ? (
        <section className="v12-card">
          <div className="v12-member-bar">
            <div>
              <div className="v12-eyebrow">ACTIVE MEMBER ACCOUNT</div>
              <h2 className="v12-h2">
                {user.display_name}{' '}
                <span className="v12-badge gold">{(extra?.tier || 'free').toUpperCase()}</span>
              </h2>
              <div className="v12-muted small">
                {extra?.pro_until
                  ? `สิทธิ์ Pro ใช้งานได้ถึง ${new Date(extra.pro_until).toLocaleDateString('th-TH')}`
                  : 'ชวนเพื่อนสมัครฟรี 1 คนเพื่อปลดล็อกสิทธิ์ Pro 30 วันอัตโนมัติ'}
              </div>
            </div>

            <div className="v12-member-stats">
              <div className="v12-mini-stat">
                <Flame size={15} className="gold" />
                <div>
                  <b className="mono">{extra?.checkin_streak ?? 0} วัน</b>
                  <div className="v12-muted tiny">เช็กอินต่อเนื่อง</div>
                </div>
              </div>
              <div className="v12-mini-stat">
                <Award size={15} className="gold" />
                <div>
                  <b className="mono">{extra?.xp_points ?? 0} XP</b>
                  <div className="v12-muted tiny">คะแนนวินัย</div>
                </div>
              </div>
              <div className="v12-mini-stat">
                <Users size={15} className="gold" />
                <div>
                  <b className="mono">{extra?.referral_count ?? 0} คน</b>
                  <div className="v12-muted tiny">ชวนเพื่อนสำเร็จ</div>
                </div>
              </div>
              <button type="button" className="v12-btn-primary" disabled={busy} onClick={handleCheckin}>
                <Flame size={14} /> เช็กอินวินัยวันนี้
              </button>
            </div>
          </div>

          <div className="v12-ref-grid">
            <div className="v12-subbox">
              <div className="v12-subbox-title"><Gift size={14} /> ลิงก์ชวนเพื่อนของคุณ (+30 วัน Pro ต่อ 1 เพื่อน)</div>
              <div className="v12-input-row">
                <input type="text" readOnly value={refUrl || 'กำลังสร้างรหัส...'} className="mono small" />
                <button type="button" className="v12-btn-primary" onClick={copyRef}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}</span>
                </button>
              </div>
              <div className="v12-muted tiny" style={{ marginTop: 6 }}>
                รหัสแนะนำของคุณ: <b className="mono">{extra?.referral_code || '—'}</b>
              </div>
            </div>

            {!extra?.referred_by && (
              <form className="v12-subbox" onSubmit={handleApplyReferral}>
                <div className="v12-subbox-title"><Users size={14} /> มีรหัสแนะนำจากเพื่อน? กรอกรับโบนัส +50 XP</div>
                <div className="v12-input-row">
                  <input
                    type="text"
                    value={refInput}
                    onChange={(e) => setRefInput(e.target.value.toUpperCase())}
                    placeholder="เช่น TLAB9A3F12"
                    className="mono"
                  />
                  <button type="submit" className="v12-btn-ghost" disabled={busy}>
                    ยืนยันรหัส
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      ) : (
        <section className="v12-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <b>สมัครสมาชิกฟรีเพื่อปลดล็อกระบบซิงก์แจ้งเตือนข้ามเครื่อง + Trading Journal บนคลาวด์ + ลิงก์ชวนเพื่อนรับ Pro ฟรี</b>
            <div className="v12-muted small">ใช้อีเมลสมัครได้ใน 10 วินาที ไม่มีค่าใช้จ่ายแอบแฝง</div>
          </div>
          <button type="button" className="v12-btn-primary" onClick={onLogin}>เข้าสู่ระบบ / สมัครฟรี</button>
        </section>
      )}

      {/* Tier Comparison Cards */}
      <div className="v12-tier-grid">
        {TIERS.map((t) => (
          <div key={t.id} className={`v12-tier-card ${t.featured ? 'featured' : ''}`}>
            {t.featured && <div className="v12-tier-ribbon">แนะนำสำหรับเทรดเดอร์</div>}
            <div className="v12-eyebrow">{t.id.toUpperCase()}</div>
            <h2 className="v12-h2" style={{ marginTop: 4 }}>{t.name}</h2>
            <div className="v12-tier-price">{t.price}</div>
            <div className="v12-muted small" style={{ marginBottom: 14 }}>{t.sub}</div>
            <ul className="v12-tier-list">
              {t.perks.map((p, i) => (
                <li key={i}>
                  <Check size={14} className="gold" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
            <div style={{ marginTop: 'auto', paddingTop: 14 }}>
              {t.id === 'partner' ? (
                <a
                  href="https://lin.ee/S8m3XSx"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="v12-btn-ghost"
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  ติดต่อทีมดูแลบัญชี (LINE OA) <ExternalLink size={14} />
                </a>
              ) : user ? (
                <button
                  type="button"
                  className={t.featured ? 'v12-btn-primary' : 'v12-btn-ghost'}
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => onNavigate?.('alerts')}
                >
                  {t.featured ? 'ไปจัดการแจ้งเตือน & สิทธิ์ Pro' : 'เริ่มใช้งานเลย'}
                </button>
              ) : (
                <button
                  type="button"
                  className={t.featured ? 'v12-btn-primary' : 'v12-btn-ghost'}
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={onLogin}
                >
                  สมัครใช้งานฟรี
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
