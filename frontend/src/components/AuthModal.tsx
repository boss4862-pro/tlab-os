import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, Server, ShieldCheck, UserPlus, X } from 'lucide-react';
import { getConfiguredBackendUrl } from '../api';
import { useAuth } from '../auth';

export const AuthModal: React.FC = () => {
  const {
    modalOpen,
    modalInitialTab,
    closeAuthModal,
    backendOnline,
    needsAdminSetup,
    hasLocalAdminPassphrase,
    login,
    register,
    setupAdmin,
    unlockLocalAdmin,
    updateBackendUrl,
  } = useAuth();

  const [tab, setTab] = useState<'login' | 'register' | 'admin'>(modalInitialTab);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [backendUrl, setBackendUrl] = useState(() => getConfiguredBackendUrl());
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

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const res = await login(username, password);
    setBusy(false);
    if (!res.ok) setErr(res.error || 'เข้าสู่ระบบไม่สำเร็จ');
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const res = await register(username, password, displayName, email);
    setBusy(false);
    if (!res.ok) setErr(res.error || 'สมัครสมาชิกไม่สำเร็จ');
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    if (backendOnline) {
      const res = needsAdminSetup
        ? await setupAdmin(username || 'boss', password, displayName || 'Boss Admin')
        : await login(username || 'boss', password);
      setBusy(false);
      if (!res.ok) setErr(res.error || 'ยืนยันสิทธิ์ Boss Admin ไม่สำเร็จ');
      return;
    }
    const res = await unlockLocalAdmin(password, !hasLocalAdminPassphrase);
    setBusy(false);
    if (!res.ok) setErr(res.error || 'ปลดล็อกโหมดหลังบ้านไม่สำเร็จ');
  };

  const handleTestBackend = async () => {
    setBusy(true);
    setErr('');
    setMsg('กำลังตรวจสอบการเชื่อมต่อเซิร์ฟเวอร์...');
    await updateBackendUrl(backendUrl);
    setBusy(false);
    setMsg('อัปเดต URL เซิร์ฟเวอร์แล้ว');
  };

  return (
    <div className="modal-backdrop" onClick={closeAuthModal}>
      <div className="modal-card stack-md" onClick={(e) => e.stopPropagation()}>
        <div className="row-between">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={18} style={{ color: 'var(--gold)' }} />
            <strong style={{ fontSize: 16 }}>ระบบบัญชีสมาชิก &amp; สิทธิ์การใช้งาน TLaB OS</strong>
          </div>
          <button className="icon-circle" onClick={closeAuthModal} aria-label="ปิดหน้าต่าง">
            <X size={15} />
          </button>
        </div>

        <div className="row-between" style={{ fontSize: 11.5 }}>
          <span className={`tag ${backendOnline ? 'tag-green' : 'tag-muted'} mono`}>
            {backendOnline ? 'Server Auth: Connected (JWT)' : 'Cloud Static Mode (Local Session)'}
          </span>
          <span className="text-muted">แยกสิทธิ์สมาชิกกับหลังบ้านบอส 100%</span>
        </div>

        <div className="wrap" style={{ gap: 6 }}>
          <button className={`pill ${tab === 'login' ? 'active' : ''}`} onClick={() => { setTab('login'); setErr(''); }}>
            <KeyRound size={12} /> เข้าสู่ระบบสมาชิก
          </button>
          <button className={`pill ${tab === 'register' ? 'active' : ''}`} onClick={() => { setTab('register'); setErr(''); }}>
            <UserPlus size={12} /> สมัครสมาชิก
          </button>
          <button className={`pill ${tab === 'admin' ? 'active' : ''}`} onClick={() => { setTab('admin'); setErr(''); }}>
            <Lock size={12} /> Boss Admin
          </button>
        </div>

        {tab === 'login' && (
          <form className="stack-sm" onSubmit={handleLogin}>
            <div>
              <label className="text-muted" style={{ fontSize: 11.5 }}>ชื่อผู้ใช้ (Username)</label>
              <input
                className="input"
                autoComplete="username"
                placeholder="เช่น trader01"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="text-muted" style={{ fontSize: 11.5 }}>รหัสผ่าน (Password)</label>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                placeholder="รหัสผ่านของคุณ"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <button className="btn btn-gold" type="submit" disabled={busy}>
              {busy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
            </button>
          </form>
        )}

        {tab === 'register' && (
          <form className="stack-sm" onSubmit={handleRegister}>
            <div className="grid-2">
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>ชื่อผู้ใช้ (≥ 3 ตัวอักษร)</label>
                <input className="input" placeholder="trader01" value={username} onChange={(e) => setUsername(e.target.value)} required />
              </div>
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>ชื่อที่แสดง</label>
                <input className="input" placeholder="ชื่อเล่นของคุณ" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="text-muted" style={{ fontSize: 11.5 }}>อีเมล (ไม่บังคับ)</label>
              <input className="input" type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <label className="text-muted" style={{ fontSize: 11.5 }}>รหัสผ่าน (≥ 6 ตัวอักษร)</label>
              <input className="input" type="password" placeholder="อย่างน้อย 6 ตัวอักษร" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <button className="btn btn-gold" type="submit" disabled={busy}>
              {busy ? 'กำลังสร้างบัญชี...' : 'สมัครสมาชิกฟรี (Member)'}
            </button>
          </form>
        )}

        {tab === 'admin' && (
          <form className="stack-sm" onSubmit={handleAdminSubmit}>
            <div className="card-soft" style={{ fontSize: 12 }}>
              {backendOnline ? (
                needsAdminSetup ? (
                  <span>
                    <strong>ตั้งค่าบัญชี Boss Admin ครั้งแรกบนเซิร์ฟเวอร์:</strong> กำหนดชื่อผู้ใช้และรหัสผ่าน (≥ 8 ตัวอักษร) เพื่อเปิดหลังบ้านเฉพาะบอส
                  </span>
                ) : (
                  <span>
                    <strong>ล็อกอิน Boss Admin (Server JWT):</strong> เปิดเมนูหลังบ้าน TLaB Studio, ส่งแผน EA v3.08, ซิงก์ CME/MT5 และจัดการสมาชิก
                  </span>
                )
              ) : hasLocalAdminPassphrase ? (
                <span>
                  <strong>ปลดล็อก Boss Admin (อุปกรณ์นี้):</strong> กรอกรหัสผ่านที่คุณตั้งไว้เพื่อเปิดหน้าหลังบ้านส่วนตัว
                </span>
              ) : (
                <span>
                  <strong>ตั้งรหัสผ่าน Boss Admin บนอุปกรณ์นี้ครั้งแรก (Static Mode):</strong> รหัสผ่านจะเก็บเป็นค่าแฮช SHA-256 เฉพาะบนเครื่องนี้เท่านั้น ไม่มีวันส่งขึ้น GitHub
                </span>
              )}
            </div>

            {backendOnline && (
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>ชื่อผู้ใช้ Boss Admin</label>
                <input
                  className="input mono"
                  placeholder="boss"
                  value={username || 'boss'}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
              </div>
            )}

            <div>
              <label className="text-muted" style={{ fontSize: 11.5 }}>
                {backendOnline ? 'รหัสผ่าน Boss Admin (≥ 8 ตัวอักษร)' : hasLocalAdminPassphrase ? 'รหัสผ่านปลดล็อก Boss Admin' : 'ตั้งรหัสผ่าน Boss Admin ใหม่ (≥ 8 ตัวอักษร)'}
              </label>
              <input
                className="input mono"
                type="password"
                placeholder="อย่างน้อย 8 ตัวอักษร"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <button className="btn btn-gold" type="submit" disabled={busy}>
              <Lock size={14} /> {busy ? 'กำลังตรวจสอบ...' : backendOnline && needsAdminSetup ? 'สร้างบัญชี Boss Admin' : 'เข้าสู่ระบบหลังบ้าน Boss Admin'}
            </button>

            <div className="card-soft stack-sm" style={{ marginTop: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
                <Server size={13} />
                <strong>เชื่อมต่อ TLaB FastAPI Backend (ตัวเลือกเสริมสำหรับระบบสมาชิกเต็มรูปแบบ)</strong>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="input mono"
                  style={{ fontSize: 12 }}
                  placeholder="https://your-tlab-api.onrender.com หรือ http://127.0.0.1:8000"
                  value={backendUrl}
                  onChange={(e) => setBackendUrl(e.target.value)}
                />
                <button type="button" className="pill" onClick={handleTestBackend} disabled={busy}>
                  เชื่อมต่อ
                </button>
              </div>
            </div>
          </form>
        )}

        {err && (
          <div className="card-soft" style={{ borderColor: 'var(--red)', color: 'var(--red)', fontSize: 12, fontWeight: 600 }}>
            {err}
          </div>
        )}
        {msg && (
          <div className="card-soft" style={{ borderColor: 'var(--green)', color: 'var(--green)', fontSize: 12, fontWeight: 600 }}>
            {msg}
          </div>
        )}
      </div>
    </div>
  );
};
