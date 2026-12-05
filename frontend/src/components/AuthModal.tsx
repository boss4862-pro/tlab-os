import React, { useEffect, useState } from 'react';
import { KeyRound, Mail, ShieldCheck, UserPlus, X } from 'lucide-react';
import { useAuth, type AuthResult, type AuthTab } from '../auth';

const Label: React.FC<{ text: string; children: React.ReactNode }> = ({ text, children }) => (
  <label className="text-muted" style={{ fontSize: 11.5, display: 'block' }}>
    {text}
    {children}
  </label>
);

export const AuthModal: React.FC = () => {
  const {
    user,
    configured,
    modalOpen,
    modalInitialTab,
    closeAuthModal,
    login,
    register,
    sendMagicLink,
    requestPasswordReset,
    updatePassword,
  } = useAuth();

  const [tab, setTab] = useState<AuthTab>(modalInitialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (modalOpen) {
      setTab(modalInitialTab);
      setErr('');
      setMsg('');
      setPassword('');
    }
  }, [modalOpen, modalInitialTab]);

  if (!modalOpen) return null;

  const run = async (action: () => Promise<AuthResult>) => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await action();
      if (!res.ok) setErr(res.error || 'ทำรายการไม่สำเร็จ');
      else if (res.notice) setMsg(res.notice);
    } catch {
      setErr('เชื่อมต่อระบบสมาชิกไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setBusy(false);
    }
  };

  const submit = (action: () => Promise<AuthResult>) => (e: React.FormEvent) => {
    e.preventDefault();
    run(action);
  };

  const pick = (next: AuthTab) => {
    setTab(next);
    setErr('');
    setMsg('');
  };

  const emailField = (
    <Label text="อีเมล">
      <input className="input" type="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
    </Label>
  );

  const passwordField = (text: string, autoComplete: string) => (
    <Label text={text}>
      <input className="input" type="password" autoComplete={autoComplete} placeholder="รหัสผ่านของคุณ" value={password} onChange={(e) => setPassword(e.target.value)} required />
    </Label>
  );

  return (
    <div className="modal-backdrop" onClick={closeAuthModal}>
      <div className="modal-card stack-md" role="dialog" aria-modal="true" aria-label="บัญชีสมาชิก" onClick={(e) => e.stopPropagation()}>
        <div className="row-between">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={18} style={{ color: 'var(--gold)' }} />
            <strong style={{ fontSize: 16 }}>บัญชีสมาชิก TLaB OS</strong>
          </div>
          <button className="icon-circle" onClick={closeAuthModal} aria-label="ปิดหน้าต่าง">
            <X size={15} />
          </button>
        </div>

        {!configured && (
          <div className="card-soft" style={{ fontSize: 12 }}>ระบบสมาชิกยังไม่พร้อมใช้งานบนเว็บที่อยู่นี้ เนื้อหาสาธารณะใช้ได้ตามปกติ</div>
        )}

        {tab !== 'password' && (
          <>
            <div className="card-soft" style={{ fontSize: 12 }}>
              ผู้เยี่ยมชมดูราคา แผน และข่าวได้โดยไม่ต้องสมัคร สมัครสมาชิกฟรีเพื่อเก็บบันทึกการเทรดและการตั้งค่าไว้ใช้ได้ทุกอุปกรณ์
            </div>
            <div className="wrap" style={{ gap: 6 }}>
              <button type="button" className={`pill ${tab === 'login' ? 'active' : ''}`} onClick={() => pick('login')}>
                <KeyRound size={12} /> เข้าสู่ระบบ
              </button>
              <button type="button" className={`pill ${tab === 'register' ? 'active' : ''}`} onClick={() => pick('register')}>
                <UserPlus size={12} /> สมัครสมาชิก
              </button>
              <button type="button" className={`pill ${tab === 'magic' ? 'active' : ''}`} onClick={() => pick('magic')}>
                <Mail size={12} /> ลิงก์ทางอีเมล
              </button>
            </div>
          </>
        )}

        {tab === 'login' && (
          <form className="stack-sm" onSubmit={submit(() => login(email, password))}>
            {emailField}
            {passwordField('รหัสผ่าน', 'current-password')}
            <button className="btn btn-gold" type="submit" disabled={busy || !configured}>
              {busy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
            </button>
            <button
              type="button"
              className="pill"
              disabled={busy || !configured}
              onClick={() => (email.trim() ? run(() => requestPasswordReset(email)) : setErr('กรอกอีเมลก่อน แล้วกดลืมรหัสผ่านอีกครั้ง'))}
            >
              ลืมรหัสผ่าน
            </button>
          </form>
        )}

        {tab === 'register' && (
          <form className="stack-sm" onSubmit={submit(() => register(email, password, displayName))}>
            <Label text="ชื่อที่แสดง">
              <input className="input" autoComplete="nickname" placeholder="ชื่อเล่นของคุณ" maxLength={40} value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
            </Label>
            {emailField}
            {passwordField('รหัสผ่าน (อย่างน้อย 8 ตัวอักษร)', 'new-password')}
            <button className="btn btn-gold" type="submit" disabled={busy || !configured}>
              {busy ? 'กำลังสร้างบัญชี...' : 'สมัครสมาชิกฟรี'}
            </button>
          </form>
        )}

        {tab === 'magic' && (
          <form className="stack-sm" onSubmit={submit(() => sendMagicLink(email))}>
            {emailField}
            <div className="text-muted" style={{ fontSize: 11.5 }}>สำหรับบัญชีที่สมัครแล้ว ระบบจะส่งลิงก์เข้าสู่ระบบโดยไม่ต้องใช้รหัสผ่าน</div>
            <button className="btn btn-gold" type="submit" disabled={busy || !configured}>
              {busy ? 'กำลังส่ง...' : 'ส่งลิงก์เข้าสู่ระบบ'}
            </button>
          </form>
        )}

        {tab === 'password' && (
          <form className="stack-sm" onSubmit={submit(() => updatePassword(password))}>
            <div style={{ fontSize: 12 }}>ตั้งรหัสผ่านใหม่สำหรับ {user?.email || 'บัญชีของคุณ'}</div>
            {passwordField('รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)', 'new-password')}
            <button className="btn btn-gold" type="submit" disabled={busy || !configured}>
              {busy ? 'กำลังบันทึก...' : 'บันทึกรหัสผ่านใหม่'}
            </button>
          </form>
        )}

        {err && (
          <div role="alert" className="card-soft" style={{ borderColor: 'var(--red)', color: 'var(--red)', fontSize: 12, fontWeight: 600 }}>
            {err}
          </div>
        )}
        {msg && (
          <div role="status" className="card-soft" style={{ borderColor: 'var(--green)', color: 'var(--green)', fontSize: 12, fontWeight: 600 }}>
            {msg}
          </div>
        )}
      </div>
    </div>
  );
};
