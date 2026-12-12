import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock, RefreshCw, Server, ShieldCheck, X } from 'lucide-react';
import { callFunction } from '../../lib/supabase';
import type { Mt5SyncJob } from './portfolioMetrics';

interface Props {
  open: boolean;
  workerOnline: boolean;
  onClose: () => void;
  onSynced: () => Promise<void> | void;
}

const POPULAR_SERVERS = [
  { label: 'TradeMaxGlobal-Live', broker: 'TradeMax Global' },
  { label: 'TradeMaxGlobal-Demo', broker: 'TradeMax Global' },
  { label: 'Exness-MT5Real', broker: 'Exness' },
  { label: 'Exness-MT5Trial', broker: 'Exness' },
  { label: 'ICMarketsSC-MT5', broker: 'IC Markets' },
  { label: 'XMGlobal-MT5', broker: 'XM Global' },
  { label: 'VantageInternational-Live', broker: 'Vantage' },
  { label: 'Pepperstone-MT5-Live01', broker: 'Pepperstone' },
];

const STAGE_TH: Record<string, string> = {
  queued: 'เข้าคิวซิงก์เรียบร้อย กำลังส่งให้ MT5 Sync Engine...',
  connecting: 'กำลังเชื่อมต่อเซิร์ฟเวอร์ MT5 ของโบรกเกอร์...',
  verifying_readonly: 'กำลังตรวจสอบสิทธิ์ Read-Only (ยืนยันว่าไม่ใช่ Master Password)...',
  fetching_history: 'กำลังดึงออเดอร์เปิดอยู่และประวัติการเทรดย้อนหลัง...',
  computing_metrics: 'กำลังคำนวณ Time-Weighted Return, Drawdown และสถิติพอร์ต...',
  done: 'ซิงก์ข้อมูลจาก MT5 เสร็จสมบูรณ์!',
  error: 'ซิงก์ไม่สำเร็จ',
};

export const Mt5ConnectModal: React.FC<Props> = ({ open, workerOnline, onClose, onSynced }) => {
  const [login, setLogin] = useState('');
  const [investorPassword, setInvestorPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [server, setServer] = useState('');
  const [brokerName, setBrokerName] = useState('');
  const [accountLabel, setAccountLabel] = useState('');
  const [daysBack, setDaysBack] = useState(365);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [activeJob, setActiveJob] = useState<Mt5SyncJob | null>(null);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  if (!open) return null;

  const stopPolling = () => {
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    setActiveJob(null);

    try {
      const res = await callFunction('mt5-investor-sync', {
        action: 'connect',
        login: login.trim(),
        investor_password: investorPassword,
        server: server.trim(),
        broker_name: brokerName.trim(),
        account_label: accountLabel.trim() || `MT5 ${login.trim().slice(-4)}`,
        days_back: daysBack,
      });

      const job: Mt5SyncJob | null = res?.job || null;
      setActiveJob(job);
      setInvestorPassword(''); // Clear password from browser RAM immediately

      if (!job) {
        setSubmitting(false);
        await onSynced();
        onClose();
        return;
      }

      // Poll job progress every 2 seconds for up to 90 seconds
      const startedAt = Date.now();
      pollRef.current = window.setInterval(async () => {
        try {
          const st = await callFunction('mt5-investor-sync', { action: 'status' });
          const matched: Mt5SyncJob | undefined = (st?.jobs || []).find((j: Mt5SyncJob) => j.id === job.id);
          if (matched) {
            setActiveJob(matched);
            if (matched.status === 'completed') {
              stopPolling();
              setSubmitting(false);
              await onSynced();
              window.setTimeout(() => onClose(), 1100);
              return;
            }
            if (matched.status === 'failed') {
              stopPolling();
              setSubmitting(false);
              setError(matched.error_message || 'เชื่อมต่อ MT5 ไม่สำเร็จ กรุณาตรวจสอบข้อมูลอีกครั้ง');
              await onSynced();
              return;
            }
          }
          if (Date.now() - startedAt > 90_000) {
            stopPolling();
            setSubmitting(false);
            setError(
              'บันทึกการเชื่อมต่อและเข้าคิวซิงก์เรียบร้อยแล้ว (หากตัวซิงก์ MT5 กำลังทำงานอยู่ ข้อมูลจะอัปเดตบนแดชบอร์ดอัตโนมัติในไม่ช้า)',
            );
            await onSynced();
          }
        } catch {
          // ignore transient poll glitch
        }
      }, 2000);
    } catch (err: any) {
      setSubmitting(false);
      setError(err?.message || 'ไม่สามารถเชื่อมต่อ MT5 ได้ กรุณาลองใหม่');
    }
  };

  return (
    <div className="mfb-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="mfb-connect-title">
      <div className="mfb-modal">
        <div className="mfb-modal-head">
          <div>
            <div className="v12-eyebrow">SECURE READ-ONLY CONNECTION · AES-256-GCM VAULT</div>
            <h2 id="mfb-connect-title">เชื่อมต่อบัญชี MT5 อัตโนมัติ (Investor Password)</h2>
          </div>
          <button type="button" className="mfb-icon-btn" onClick={() => { stopPolling(); onClose(); }} aria-label="ปิดหน้าต่าง">
            <X size={18} />
          </button>
        </div>

        <div className="mfb-sec-banner">
          <ShieldCheck size={18} />
          <div>
            <strong>ปลอดภัย 3 ชั้น — อ่านข้อมูลอย่างเดียวเท่านั้น:</strong>
            <ul>
              <li>รหัส Investor Password ถูกเข้ารหัส <code>AES-256-GCM</code> ฝั่งเซิร์ฟเวอร์ ไม่เก็บเป็นข้อความธรรมดาและไม่ส่งกลับหน้าเว็บ</li>
              <li>ระบบตรวจสอบสิทธิ์อัตโนมัติ: <strong>หากกรอก Master Password (สั่งเทรดได้) ระบบจะปฏิเสธและลบรหัสทิ้งทันที</strong></li>
              <li>ยกเลิกการเชื่อมต่อและลบรหัสผ่านถาวรได้ทุกเมื่อใน 1 คลิก</li>
            </ul>
          </div>
        </div>

        {!workerOnline && (
          <div className="mfb-warn-banner">
            ขณะนี้ <strong>MT5 Sync Engine</strong> อยู่ในโหมดสแตนด์บาย ระบบจะเข้ารหัสและเก็บคิวการเชื่อมต่อไว้ให้ เมื่อตัวซิงก์ทำงานจะดึงข้อมูลพอร์ตให้อัตโนมัติทันที (ระหว่างนี้สามารถนำเข้าไฟล์ MT5 HTML/CSV ได้เช่นกัน)
          </div>
        )}

        <form onSubmit={handleSubmit} className="mfb-form">
          <div className="mfb-form-grid">
            <label className="mfb-field">
              <span>เลขบัญชี MT5 (Login) *</span>
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="เช่น 50123456"
                value={login}
                onChange={(e) => setLogin(e.target.value.replace(/[^\d]/g, ''))}
                disabled={submitting}
              />
            </label>

            <label className="mfb-field">
              <span>Investor Password (ดูอย่างเดียวเท่านั้น) *</span>
              <div className="mfb-pwd-wrap">
                <input
                  type={showPwd ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  placeholder="กรอกรหัส Investor Password"
                  value={investorPassword}
                  onChange={(e) => setInvestorPassword(e.target.value)}
                  disabled={submitting}
                />
                <button type="button" className="mfb-pwd-eye" onClick={() => setShowPwd((v) => !v)} aria-label="แสดงหรือซ่อนรหัสผ่าน">
                  {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>
          </div>

          <label className="mfb-field">
            <span><Server size={13} style={{ verticalAlign: -2 }} /> ชื่อ MT5 Server (ต้องตรงกับในแอป MT5) *</span>
            <input
              type="text"
              required
              placeholder="เช่น TradeMaxGlobal-Live หรือ Exness-MT5Real"
              value={server}
              onChange={(e) => setServer(e.target.value)}
              disabled={submitting}
            />
            <div className="mfb-server-chips">
              {POPULAR_SERVERS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className={`mfb-srv-chip ${server === s.label ? 'on' : ''}`}
                  onClick={() => {
                    setServer(s.label);
                    if (!brokerName) setBrokerName(s.broker);
                  }}
                  disabled={submitting}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </label>

          <div className="mfb-form-grid">
            <label className="mfb-field">
              <span>ชื่อพอร์ตที่แสดงบนแดชบอร์ด</span>
              <input
                type="text"
                placeholder="เช่น พอร์ตทองคำหลัก XAUUSD"
                value={accountLabel}
                onChange={(e) => setAccountLabel(e.target.value)}
                disabled={submitting}
              />
            </label>

            <label className="mfb-field">
              <span>ดึงประวัติย้อนหลัง</span>
              <select value={daysBack} onChange={(e) => setDaysBack(Number(e.target.value))} disabled={submitting}>
                <option value={30}>30 วันล่าสุด</option>
                <option value={90}>90 วันล่าสุด</option>
                <option value={365}>1 ปีล่าสุด (แนะนำ)</option>
                <option value={1825}>ทั้งหมด (สูงสุด 5 ปี)</option>
              </select>
            </label>
          </div>

          {activeJob && (
            <div className={`mfb-progress-box ${activeJob.status === 'completed' ? 'done' : activeJob.status === 'failed' ? 'err' : ''}`}>
              <div className="mfb-progress-top">
                <span>
                  {activeJob.status === 'completed' ? (
                    <CheckCircle2 size={15} style={{ verticalAlign: -3, marginRight: 6 }} />
                  ) : (
                    <RefreshCw size={14} className="mfb-spin" style={{ verticalAlign: -2, marginRight: 6 }} />
                  )}
                  {STAGE_TH[activeJob.stage] || activeJob.stage}
                </span>
                <strong>{activeJob.progress_pct}%</strong>
              </div>
              <div className="mfb-progress-track">
                <div className="mfb-progress-fill" style={{ width: `${activeJob.progress_pct}%` }} />
              </div>
              {activeJob.status === 'completed' && (
                <div className="mfb-progress-sub">
                  ดึงสำเร็จ {activeJob.trades_synced} ออเดอร์ปิดแล้ว · {activeJob.positions_synced} ไม้เปิดอยู่
                </div>
              )}
            </div>
          )}

          {error && <div className="mfb-err-box">{error}</div>}

          <div className="mfb-modal-actions">
            <button type="button" className="v12-btn-ghost" onClick={() => { stopPolling(); onClose(); }}>
              ปิด
            </button>
            <button type="submit" className="v12-btn-primary" disabled={submitting}>
              {submitting ? (
                <>
                  <RefreshCw size={14} className="mfb-spin" /> กำลังเชื่อมต่อและซิงก์ MT5...
                </>
              ) : (
                <>
                  <KeyRound size={14} /> <Lock size={13} /> เข้ารหัสและเชื่อมต่อ MT5 ทันที
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
