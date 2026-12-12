import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellPlus,
  Check,
  Send,
  ShieldCheck,
  Trash2,
  Volume2,
  Webhook,
} from 'lucide-react';
import { useAuth } from '../auth';
import { functionsBaseUrl, supabase } from '../lib/supabase';
import { playAlertChime } from '../tlabAnalytics';
import { useDeskLevels, useSyncedPriceAlerts } from './hooks';

interface Props {
  livePrice?: number;
  onLogin: () => void;
}

interface AlertSettings {
  web_push_enabled: boolean;
  sound_enabled: boolean;
  discord_webhook_url: string;
  custom_webhook_url: string;
  notify_new_plan: boolean;
  notify_high_news: boolean;
  notify_price_alerts: boolean;
}

const DEFAULT_SETTINGS: AlertSettings = {
  web_push_enabled: true,
  sound_enabled: true,
  discord_webhook_url: '',
  custom_webhook_url: '',
  notify_new_plan: true,
  notify_high_news: true,
  notify_price_alerts: true,
};

export const AlertsHubPage: React.FC<Props> = ({ livePrice, onLogin }) => {
  const { user } = useAuth();
  const { data: desk } = useDeskLevels();
  const spot = livePrice || desk?.spot_live || null;
  const { alerts, syncMode, addAlert, removeAlert } = useSyncedPriceAlerts(user?.id, spot ?? undefined);

  const [newPrice, setNewPrice] = useState(spot ? String(Math.round(spot + 15)) : '3750');
  const [newLabel, setNewLabel] = useState('');
  const [settings, setSettings] = useState<AlertSettings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!supabase || !user?.id) return;
    supabase
      .from('member_alert_settings')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setSettings({
            web_push_enabled: Boolean(data.web_push_enabled),
            sound_enabled: Boolean(data.sound_enabled),
            discord_webhook_url: String(data.discord_webhook_url || ''),
            custom_webhook_url: String(data.custom_webhook_url || ''),
            notify_new_plan: Boolean(data.notify_new_plan),
            notify_high_news: Boolean(data.notify_high_news),
            notify_price_alerts: Boolean(data.notify_price_alerts),
          });
        }
      });
  }, [user?.id]);

  const showStatus = (tone: 'ok' | 'err', text: string) => {
    setStatusMsg({ tone, text });
    window.setTimeout(() => setStatusMsg((cur) => (cur?.text === text ? null : cur)), 4500);
  };

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const px = Number(newPrice);
    if (!Number.isFinite(px) || px < 500) {
      showStatus('err', 'กรุณากรอกราคาทองคำ XAU/USD ให้ถูกต้อง (เช่น 3750)');
      return;
    }
    await addAlert(px, spot, newLabel || `ระดับเป้าหมาย $${px.toLocaleString('en-US')}`);
    setNewLabel('');
    showStatus('ok', `เพิ่มแจ้งเตือนที่ $${px.toLocaleString('en-US')} เรียบร้อย`);
  };

  const handleSaveSettings = async () => {
    if (!supabase || !user?.id) {
      onLogin();
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from('member_alert_settings').upsert({
        user_id: user.id,
        ...settings,
      });
      if (error) throw error;
      showStatus('ok', 'บันทึกการตั้งค่าช่องทางแจ้งเตือนลงบัญชีของคุณเรียบร้อยแล้ว');
    } catch (err: any) {
      showStatus('err', err?.message || 'บันทึกการตั้งค่าไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const testBrowserAlert = async () => {
    try {
      playAlertChime();
    } catch {
      // ignore
    }
    if (typeof Notification !== 'undefined') {
      const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (perm === 'granted') {
        new Notification('TLaB Gold — ทดสอบแจ้งเตือนสำเร็จ', {
          body: `ราคาอ้างอิงปัจจุบัน $${spot?.toLocaleString('en-US') ?? '—'} ระบบพร้อมแจ้งเตือนบนหน้าจอแล้ว`,
        });
        showStatus('ok', 'ส่งแจ้งเตือนบนเบราว์เซอร์และทดสอบเสียงเรียบร้อย');
        return;
      }
    }
    showStatus('ok', 'ทดสอบเสียงแจ้งเตือนแล้ว (เปิดสิทธิ์ Notification ในเบราว์เซอร์เพื่อรับป๊อปอัป)');
  };

  const testWebhook = async (channel: 'discord' | 'webhook') => {
    const url = channel === 'discord' ? settings.discord_webhook_url.trim() : settings.custom_webhook_url.trim();
    if (!url) {
      showStatus('err', 'กรุณากรอกลิงก์ Webhook HTTPS ก่อนกดทดสอบ');
      return;
    }
    if (!supabase || !user?.id || !functionsBaseUrl) {
      onLogin();
      return;
    }
    setTesting(channel);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        onLogin();
        return;
      }
      const res = await fetch(`${functionsBaseUrl}/member-alerts`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'test',
          channel,
          url,
          price: spot,
          message: `ทดสอบแจ้งเตือนจาก TLaB Gold สำเร็จ · ราคาอ้างอิง XAU/USD $${spot?.toLocaleString('en-US') ?? '—'}`,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      showStatus('ok', `ส่งข้อความทดสอบเข้า ${channel === 'discord' ? 'Discord' : 'Webhook'} สำเร็จจริงแล้ว!`);
    } catch (err: any) {
      showStatus('err', err?.message || 'ส่งทดสอบไม่สำเร็จ ตรวจสอบลิงก์ HTTPS อีกครั้ง');
    } finally {
      setTesting(null);
    }
  };

  return (
    <div className="v12-page">
      <header className="v12-desk-header">
        <div className="v12-desk-head-top">
          <div>
            <div className="v12-eyebrow">ALERTS HUB · แจ้งเตือนระดับราคาและช่องทางส่วนตัว</div>
            <h1 className="v12-h1"><Bell size={26} style={{ verticalAlign: -5 }} /> ศูนย์จัดการแจ้งเตือน (Alerts Hub)</h1>
          </div>
          <span className="v12-badge gold">
            {syncMode === 'supabase' ? 'ซิงก์บัญชีคลาวด์อัตโนมัติ' : 'โหมดอุปกรณ์นี้ (เข้าสู่ระบบเพื่อซิงก์ข้ามเครื่อง)'}
          </span>
        </div>
      </header>

      {statusMsg && (
        <div className={`v12-status-banner ${statusMsg.tone}`}>
          {statusMsg.tone === 'ok' ? <Check size={15} /> : <Bell size={15} />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      <div className="v12-two-col">
        {/* Left: Add & Manage Price Alerts */}
        <section className="v12-card">
          <div className="v12-section-head">
            <div>
              <div className="v12-eyebrow">PRICE ALERTS ({alerts.filter((a) => a.is_active).length} ACTIVE)</div>
              <h2 className="v12-h2"><BellPlus size={17} style={{ verticalAlign: -3 }} /> ตั้งแจ้งเตือนระดับราคา XAU/USD</h2>
            </div>
            <span className="mono small v12-muted">ราคาอ้างอิง ${spot?.toLocaleString('en-US') ?? '—'}</span>
          </div>

          <form className="v12-alert-form" onSubmit={handleCreateAlert}>
            <label className="v12-field">
              <span>ราคาเป้าหมาย (USD)</span>
              <input
                type="number"
                step="0.5"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                required
              />
            </label>
            <label className="v12-field">
              <span>หมายเหตุ / โซนแผน</span>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="เช่น โซน Buy หลัก หรือ จุด Breakout"
              />
            </label>
            <button type="submit" className="v12-btn-primary">
              <BellPlus size={14} /> เพิ่มแจ้งเตือน
            </button>
          </form>

          <div className="v12-alerts-list" style={{ marginTop: 14 }}>
            {alerts.length === 0 ? (
              <div className="v12-muted small">ยังไม่มีรายการแจ้งเตือนราคา คุณสามารถตั้งเพิ่มจากฟอร์มนี้ หรือกดปุ่มกระดิ่งในบันไดราคาหน้า Data-Driven Trade ได้ทันที</div>
            ) : (
              alerts.map((a) => (
                <div key={a.id} className={`v12-alert-row ${a.is_active ? '' : 'done'}`}>
                  <span className="mono v12-alert-px">
                    {a.direction === 'above' ? '▲' : '▼'} ${a.target_price.toLocaleString('en-US')}
                  </span>
                  <span className="v12-alert-lbl">{a.label}</span>
                  <span className={`v12-badge ${a.is_active ? 'gold' : 'muted'}`}>
                    {a.is_active ? 'เฝ้าดู' : 'แจ้งแล้ว'}
                  </span>
                  <button type="button" className="v12-del-btn" onClick={() => removeAlert(a.id)} title="ลบ">
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right: Channels & Webhook Integrations */}
        <section className="v12-card">
          <div className="v12-section-head">
            <div>
              <div className="v12-eyebrow">CHANNELS &amp; WEBHOOKS</div>
              <h2 className="v12-h2"><Webhook size={17} style={{ verticalAlign: -3 }} /> เชื่อมต่อช่องทางรับแจ้งเตือน</h2>
            </div>
            <button type="button" className="v12-btn-ghost" onClick={testBrowserAlert}>
              <Volume2 size={14} /> ทดสอบเสียง &amp; Web
            </button>
          </div>

          {!user && (
            <div className="v12-inline-notice" style={{ marginBottom: 12 }}>
              <ShieldCheck size={15} />
              <span>เข้าสู่ระบบสมาชิกฟรีเพื่อบันทึก Webhook ส่วนตัวและซิงก์แจ้งเตือนข้ามทุกอุปกรณ์</span>
              <button type="button" className="v12-link-btn" onClick={onLogin}>เข้าสู่ระบบ</button>
            </div>
          )}

          <div className="v12-channel-stack">
            <label className="v12-field">
              <span>Discord Webhook URL (ส่งสรุปเข้าห้อง Discord ส่วนตัว)</span>
              <div className="v12-input-row">
                <input
                  type="url"
                  value={settings.discord_webhook_url}
                  onChange={(e) => setSettings({ ...settings, discord_webhook_url: e.target.value })}
                  placeholder="https://discord.com/api/webhooks/..."
                />
                <button
                  type="button"
                  className="v12-btn-ghost"
                  disabled={testing === 'discord'}
                  onClick={() => testWebhook('discord')}
                >
                  <Send size={13} /> {testing === 'discord' ? 'กำลังส่ง...' : 'ทดสอบ'}
                </button>
              </div>
            </label>

            <label className="v12-field">
              <span>Custom Webhook URL (n8n / Make / ระบบส่วนตัว HTTPS)</span>
              <div className="v12-input-row">
                <input
                  type="url"
                  value={settings.custom_webhook_url}
                  onChange={(e) => setSettings({ ...settings, custom_webhook_url: e.target.value })}
                  placeholder="https://your-webhook-endpoint.example/hook"
                />
                <button
                  type="button"
                  className="v12-btn-ghost"
                  disabled={testing === 'webhook'}
                  onClick={() => testWebhook('webhook')}
                >
                  <Send size={13} /> {testing === 'webhook' ? 'กำลังส่ง...' : 'ทดสอบ'}
                </button>
              </div>
            </label>

            <div className="v12-check-list">
              <label className="v12-layer-item">
                <input
                  type="checkbox"
                  checked={settings.notify_new_plan}
                  onChange={(e) => setSettings({ ...settings, notify_new_plan: e.target.checked })}
                />
                <span>แจ้งเตือนเมื่อออกแผนรอบใหม่ (07:00 · 14:00 · 21:00 น.)</span>
              </label>
              <label className="v12-layer-item">
                <input
                  type="checkbox"
                  checked={settings.notify_high_news}
                  onChange={(e) => setSettings({ ...settings, notify_high_news: e.target.checked })}
                />
                <span>แจ้งเตือนก่อนข่าวแรงสหรัฐฯ (High Impact) 15 นาที</span>
              </label>
              <label className="v12-layer-item">
                <input
                  type="checkbox"
                  checked={settings.sound_enabled}
                  onChange={(e) => setSettings({ ...settings, sound_enabled: e.target.checked })}
                />
                <span>เปิดเสียงเตือนเมื่อราคาแตะจุดที่ตั้งไว้บนหน้าเว็บ</span>
              </label>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
              <button type="button" className="v12-btn-primary" disabled={saving} onClick={handleSaveSettings}>
                <Check size={14} /> {saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าแจ้งเตือน'}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
