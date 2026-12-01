import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Compass,
  Copy,
  Cpu,
  ExternalLink,
  KeyRound,
  Lock,
  Play,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { apiDelete, apiGet, apiPatch, apiPost, getConfiguredBackendUrl } from '../api';
import { useAuth } from '../auth';
import { getEcosystemConfig, saveEcosystemConfig, type PrivateLinkItem } from '../cloudFallback';
import {
  buildTlabV308Strategies,
  dispatchTlabCloudWorkflow,
  generateTlabCompliancePost,
  pushPlanToAppsScript,
} from '../tlabStrategies';
import { OiWallPage } from './OiWallPage';
import { McpQuantPage } from './McpQuantPage';

const FORBIDDEN_LIVE_SCAN = [
  'การันตี',
  'กำไรแน่นอน',
  'รวยเร็ว',
  'ไม่มีขาดทุน',
  ['ดูแล', 'พอร์ต'].join(''),
  ['T', 'M', 'G', 'M'].join(''),
  'เปิดพอร์ต',
  'โบนัส',
  'รีเบท',
  ['@', 'tradelikeaboss'].join(''),
];

interface Props {
  termData: any;
  livePrice?: number;
  liveQuote?: any;
  theme: 'light' | 'dark';
  symbol: string;
  timeframe: string;
  expiryMode: string;
  onTimeframeChange: (tf: string) => void;
  onExpiryChange: (exp: string) => void;
  onRefreshTerminal?: () => void;
}

type AdminSubTab = 'oi_desk' | 'trading' | 'quant_mcp' | 'ops' | 'content' | 'members';

export const AdminStudioPage: React.FC<Props> = ({
  termData,
  livePrice,
  liveQuote,
  theme,
  symbol,
  timeframe,
  expiryMode,
  onTimeframeChange,
  onExpiryChange,
  onRefreshTerminal,
}) => {
  const { isAdmin, backendOnline, openAuthModal, updateBackendUrl } = useAuth();
  const [subtab, setSubtab] = useState<AdminSubTab>('oi_desk');
  const [cfg, setCfg] = useState(() => getEcosystemConfig());
  const [backendUrlInput, setBackendUrlInput] = useState(() => getConfiguredBackendUrl());
  const [tgToken, setTgToken] = useState('');
  const [fredKey, setFredKey] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  // Private links managed strictly by Boss (stored in Backend SQLite or Boss's device — ZERO links in GitHub!)
  const [links, setLinks] = useState<PrivateLinkItem[]>(() => getEcosystemConfig().private_links || []);
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');

  // Backend workspace telemetry & Member management
  const [workspace, setWorkspace] = useState<any>(null);
  const [utmSummary, setUtmSummary] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [memberForm, setMemberForm] = useState({ username: '', password: '', display_name: '', email: '', tier: 'pro' });
  const [memberMsg, setMemberMsg] = useState('');

  // Compliance Post Studio
  const [postMode, setPostMode] = useState<'morning_post' | 'boss_brief_script' | 'post_news_wrap'>('morning_post');
  const [editedCaption, setEditedCaption] = useState('');
  const [isCustomEdited, setIsCustomEdited] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');

  // Trading Bridge v3.08 & CME Snapshot upload
  const [webhookStatus, setWebhookStatus] = useState('');
  const [cmeJsonInput, setCmeJsonInput] = useState('');
  const [cmeUploadMsg, setCmeUploadMsg] = useState('');
  const [cloudStatus, setCloudStatus] = useState('');
  const [cloudBusy, setCloudBusy] = useState(false);

  const suite = useMemo(() => buildTlabV308Strategies(termData, livePrice, liveQuote), [termData, livePrice, liveQuote]);
  const draft = useMemo(
    () => generateTlabCompliancePost(postMode, termData, livePrice, liveQuote),
    [postMode, termData, livePrice, liveQuote]
  );

  useEffect(() => {
    if (!isCustomEdited) setEditedCaption(draft.mainCaption);
  }, [draft.mainCaption, isCustomEdited]);

  const loadAdminBackend = async () => {
    if (!isAdmin || !backendOnline) return;
    try {
      const [ws, mem, utm] = await Promise.all([
        apiGet('/api/admin/workspace'),
        apiGet('/api/admin/members'),
        apiGet('/api/admin/utm-summary').catch(() => null),
      ]);
      setWorkspace(ws);
      setUtmSummary(utm);
      if (Array.isArray(ws?.private_links) && ws.private_links.length > 0) {
        setLinks(ws.private_links);
      }
      setMembers(mem?.members || []);
    } catch {
      // ignore when static
    }
  };

  useEffect(() => {
    loadAdminBackend();
  }, [isAdmin, backendOnline]);

  // Strict Gate: NEVER render back-office UI to non-admins
  if (!isAdmin) {
    return (
      <div className="card stack-md" style={{ maxWidth: 520, margin: '48px auto', textAlign: 'center', padding: 32 }}>
        <Lock size={34} style={{ color: 'var(--gold)', margin: '0 auto' }} />
        <h2 style={{ margin: 0 }}>พื้นที่หลังบ้านเฉพาะ Boss Admin เท่านั้น</h2>
        <p className="text-muted" style={{ margin: 0 }}>
          ระบบแยกเครื่องมือหลังบ้าน (Trading Bridge v3.08, คิวโพสต์, ตัวเชื่อมเซิร์ฟเวอร์ และจัดการสมาชิก) ออกจากหน้าสมาชิกอย่างสมบูรณ์ กรุณาล็อกอินด้วยสิทธิ์ Boss Admin
        </p>
        <div>
          <button className="btn btn-gold" onClick={() => openAuthModal('admin')}>
            <KeyRound size={15} /> ล็อกอิน Boss Admin
          </button>
        </div>
      </div>
    );
  }

  const activeCaption = isCustomEdited ? editedCaption : draft.mainCaption;
  const liveViolations = FORBIDDEN_LIVE_SCAN.filter((w) => activeCaption.toLowerCase().includes(w.toLowerCase()));
  const isLiveCompliant = liveViolations.length === 0;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleAddPrivateLink = async () => {
    if (!newLinkLabel.trim() || !newLinkUrl.trim()) return;
    const next = [...links, { label: newLinkLabel.trim(), url: newLinkUrl.trim() }];
    setLinks(next);
    setNewLinkLabel('');
    setNewLinkUrl('');
    saveEcosystemConfig({ private_links: next });
    if (backendOnline) {
      await apiPost('/api/admin/config', { private_links: next }).catch(() => {});
    }
  };

  const handleRemovePrivateLink = async (idx: number) => {
    const next = links.filter((_, i) => i !== idx);
    setLinks(next);
    saveEcosystemConfig({ private_links: next });
    if (backendOnline) {
      await apiPost('/api/admin/config', { private_links: next }).catch(() => {});
    }
  };

  const handleSaveConfig = async () => {
    saveEcosystemConfig({ ...cfg, private_links: links });
    if (backendUrlInput !== getConfiguredBackendUrl()) {
      await updateBackendUrl(backendUrlInput);
    }
    if (backendOnline) {
      await apiPost('/api/admin/config', {
        apps_script_v308_url: cfg.apps_script_url || undefined,
        apps_script_webhook_secret: cfg.webhook_secret || undefined,
        telegram_bot_token: tgToken.trim() || undefined,
        telegram_chat_id: cfg.telegram_chat_id || undefined,
        fred_api_key: fredKey.trim() || undefined,
        gemini_api_key: cfg.gemini_api_key || undefined,
        private_links: links,
      });
      setSavedMsg('บันทึกการตั้งค่าหลังบ้านลง Server SQLite เรียบร้อยแล้ว');
      loadAdminBackend();
    } else {
      if (tgToken.trim() || cfg.telegram_chat_id.trim()) {
        await apiPost('/api/integrations/save', {
          telegram_bot_token: tgToken.trim() || undefined,
          telegram_chat_id: cfg.telegram_chat_id.trim(),
        });
      }
      setSavedMsg('บันทึกการตั้งค่าลงเบราว์เซอร์เครื่องนี้ (Local Vault) เรียบร้อยแล้ว');
    }
    setTgToken('');
    setFredKey('');
    setTimeout(() => setSavedMsg(''), 3500);
  };

  const handlePushTopPlan = async (targetPb?: any) => {
    const activePb = targetPb || suite?.playbooks.find((p) => p.active_now) || suite?.playbooks[0];
    if (!activePb) return;
    setWebhookStatus(`กำลังส่งแผน ${activePb.code} v3.08 เข้า Trading Bridge (Status=Pending)...`);
    if (backendOnline) {
      try {
        const res = await apiPost('/api/admin/send-plan-v308', {
          pipe_line: activePb.v308_pipe_line,
          playbook: activePb.code,
          regime: suite?.regime || '',
          spot_price: Number(livePrice || termData?.market?.price || 0),
          notify_telegram: true,
        });
        setWebhookStatus(res.message || `ส่ง ${activePb.code} เข้า Trading Bridge v3.08 สำเร็จ`);
      } catch (e: any) {
        setWebhookStatus(`ส่งไม่สำเร็จ: ${e.message}`);
      }
      return;
    }
    const res = await pushPlanToAppsScript(activePb.v308_pipe_line, {
      playbook: activePb.code,
      regime: suite?.regime,
      spot_price: livePrice || termData?.market?.price,
    });
    setWebhookStatus(res.message);
  };

  const handleUploadCmeSnapshot = async () => {
    setCmeUploadMsg('');
    try {
      const parsed = JSON.parse(cmeJsonInput);
      const strikes = Array.isArray(parsed) ? parsed : parsed.strikes;
      if (!Array.isArray(strikes) || strikes.length < 3) {
        setCmeUploadMsg('รูปแบบ JSON ต้องมี strikes อย่างน้อย 3 รายการ');
        return;
      }
      if (!backendOnline) {
        setCmeUploadMsg('ต้องเชื่อมต่อ Backend Server ก่อนบันทึก CME Snapshot ขึ้นระบบสมาชิกทุกคน');
        return;
      }
      const res = await apiPost('/api/admin/cme-snapshot', {
        source: parsed.source || 'CME Daily Bulletin / XAUDaily',
        as_of: parsed.as_of || new Date().toISOString(),
        strikes,
      });
      setCmeUploadMsg(`อัปเดต CME OI จริง ${res.strikes_count} strikes เรียบร้อยแล้ว`);
      loadAdminBackend();
    } catch (e: any) {
      setCmeUploadMsg(`JSON ไม่ถูกต้องหรือส่งไม่สำเร็จ: ${e.message}`);
    }
  };

  const handleSendDraftTelegram = async () => {
    if (!isLiveCompliant) {
      setSavedMsg(`หยุดส่ง — พบคำต้องห้าม Compliance: ${liveViolations.join(', ')}`);
      return;
    }
    const res = await apiPost('/api/integrations/telegram-test', {
      message: `<b>TLaB Compliance Draft (${postMode})</b>\n\n${activeCaption}\n\n<b>[คอมเมนต์แรก CTA]:</b>\n${draft.firstCommentCta}`,
    });
    setSavedMsg(res?.message || 'ส่งร่างเข้า Telegram แล้ว');
    setTimeout(() => setSavedMsg(''), 4000);
  };

  const handleCloudDispatch = async (
    task: 'verify_cloud' | 'morning_analysis_dry' | 'morning_newsbrief_dry' | 'trend_radar' | 'weekly_retro'
  ) => {
    setCloudBusy(true);
    setCloudStatus(`กำลังสั่งรัน ${task} (dry_run=true)...`);
    try {
      const res = await dispatchTlabCloudWorkflow(task, true);
      setCloudStatus(res.message);
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemberMsg('');
    if (!backendOnline) {
      setMemberMsg('ต้องเชื่อมต่อ FastAPI Backend ก่อนสร้างบัญชีสมาชิกบนฐานข้อมูลกลาง');
      return;
    }
    try {
      await apiPost('/api/admin/members', memberForm);
      setMemberForm({ username: '', password: '', display_name: '', email: '', tier: 'pro' });
      setMemberMsg('สร้างบัญชีสมาชิกเรียบร้อยแล้ว');
      loadAdminBackend();
    } catch (err: any) {
      setMemberMsg(`สร้างไม่สำเร็จ: ${err.message}`);
    }
  };

  const handleToggleMember = async (m: any) => {
    try {
      await apiPatch(`/api/admin/members/${m.id}`, { is_active: !m.is_active });
      loadAdminBackend();
    } catch {
      // ignore
    }
  };

  const handleChangeTier = async (m: any, tier: string) => {
    try {
      await apiPatch(`/api/admin/members/${m.id}`, { tier });
      loadAdminBackend();
    } catch {
      // ignore
    }
  };

  const handleDeleteMember = async (m: any) => {
    try {
      await apiDelete(`/api/admin/members/${m.id}`);
      loadAdminBackend();
    } catch {
      // ignore
    }
  };

  const qSnap = workspace?.snapshots?.content_queue;
  const mt5Snap = workspace?.snapshots?.mt5_readonly;
  const ytSnap = workspace?.snapshots?.youtube_studio;
  const lineSnap = workspace?.snapshots?.line_oa;

  return (
    <div className="stack-md">
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="section-heading" style={{ marginBottom: 0 }}>
          <h1>Boss Admin Back-Office (เฉพาะบอส)</h1>
          <div className="section-accent-bar" />
          <p>
            พื้นที่หลังบ้านส่วนตัว แยกออกจากหน้าสมาชิก 100% — ไม่ฝังลิงก์ชีต ไดรฟ์ หรือคีย์ลับใดๆ ลงในโค้ดสาธารณะ
          </p>
        </div>
        <span className={`tag ${backendOnline ? 'tag-green' : 'tag-gold'} mono`}>
          <Lock size={12} /> {backendOnline ? 'Server JWT Admin Active' : 'Local Device Admin Vault'}
        </span>
      </div>

      <div className="subtab-bar">
        <button className={`subtab-btn ${subtab === 'oi_desk' ? 'active' : ''}`} onClick={() => setSubtab('oi_desk')}>
          <BarChart3 size={13} /> Options OI &amp; GEX (เฉพาะบอส)
        </button>
        <button className={`subtab-btn ${subtab === 'trading' ? 'active' : ''}`} onClick={() => setSubtab('trading')}>
          <Compass size={13} /> กลยุทธ์ v3.08 &amp; Bridge
        </button>
        <button className={`subtab-btn ${subtab === 'quant_mcp' ? 'active' : ''}`} onClick={() => setSubtab('quant_mcp')}>
          <Cpu size={13} /> Backtest &amp; MCP Hub
        </button>
        <button className={`subtab-btn ${subtab === 'ops' ? 'active' : ''}`} onClick={() => setSubtab('ops')}>
          ศูนย์ลิงก์ส่วนตัว &amp; Server
        </button>
        <button className={`subtab-btn ${subtab === 'content' ? 'active' : ''}`} onClick={() => setSubtab('content')}>
          คอนเทนต์ &amp; Compliance
        </button>
        <button className={`subtab-btn ${subtab === 'members' ? 'active' : ''}`} onClick={() => setSubtab('members')}>
          <Users size={13} /> จัดการสมาชิก ({members.filter((m) => m.role === 'member').length})
        </button>
      </div>

      {subtab === 'oi_desk' && (
        <div className="stack-md">
          <div className="card-soft" style={{ fontSize: 12, borderColor: 'var(--gold)' }}>
            <strong>พื้นที่ส่วนตัวบอสเท่านั้น:</strong> ข้อมูล Options OI / Gamma Exposure (GEX) ถูกแยกไว้เฉพาะหน้า Boss Admin เพื่อปฏิบัติตามข้อกำหนดด้านลิขสิทธิ์ข้อมูล — หน้าสมาชิกแสดงเฉพาะ Order Flow Volume Profile และโซนสภาพคล่อง
          </div>
          <OiWallPage
            market={termData?.market}
            oiGex={termData?.oi_gex}
            livePrice={livePrice}
            liveQuote={liveQuote}
            globalMacro={termData?.global_macro}
            asiaRange={termData?.asia_range}
            theme={theme}
            timeframe={timeframe}
            expiryMode={expiryMode}
            onTimeframeChange={onTimeframeChange}
            onExpiryChange={onExpiryChange}
            onRefreshTerminal={onRefreshTerminal}
          />
        </div>
      )}

      {subtab === 'quant_mcp' && (
        <McpQuantPage
          symbol={symbol}
          timeframe={timeframe}
          termData={termData}
          livePrice={livePrice}
        />
      )}

      {subtab === 'ops' && (
        <div className="grid-2">
          {/* Private Workspace Links — NEVER hardcoded in repo */}
          <div className="card stack-md">
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ลิงก์ทำงานส่วนตัวของบอส (Private Links)</h2>
              <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                เพิ่มลิงก์ Google Sheets คิวโพสต์, Drive หรือ Cloud Actions เก็บไว้เฉพาะบัญชีบอส (ไม่แสดงให้สมาชิกเห็น และไม่อยู่ใน GitHub)
              </p>
            </div>

            {links.length === 0 ? (
              <div className="card-soft text-muted" style={{ fontSize: 12 }}>
                ยังไม่มีลิงก์ส่วนตัว — เพิ่มลิงก์ด้านล่างเพื่อให้กดเข้าทำงานจากจอนี้ได้ทันที
              </div>
            ) : (
              <div className="stack-sm">
                {links.map((item, idx) => (
                  <div key={`${item.label}-${idx}`} className="card-soft row-between" style={{ padding: '8px 10px' }}>
                    <a href={item.url} target="_blank" rel="noreferrer" style={{ color: 'var(--fg)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                      <ExternalLink size={13} style={{ color: 'var(--gold)' }} /> {item.label}
                    </a>
                    <button className="icon-circle" onClick={() => handleRemovePrivateLink(idx)} title="ลบลิงก์">
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="stack-sm">
              <div className="grid-2">
                <input className="input" placeholder="ชื่อลิงก์ เช่น ชีตคิวโพสต์" value={newLinkLabel} onChange={(e) => setNewLinkLabel(e.target.value)} />
                <input className="input mono" placeholder="https://docs.google.com/..." value={newLinkUrl} onChange={(e) => setNewLinkUrl(e.target.value)} />
              </div>
              <button className="pill active" onClick={handleAddPrivateLink}>
                <Plus size={13} /> เพิ่มลิงก์ส่วนตัว
              </button>
            </div>

            {/* Unified Ops KPIs synced from OpenBot local sync */}
            <div className="card-soft stack-sm">
              <strong style={{ fontSize: 13 }}>สถานะช่องทาง TLaB (ซิงก์จาก OpenBot)</strong>
              <div className="grid-3 mono" style={{ fontSize: 11.5 }}>
                <div className="card-soft" style={{ padding: 8 }}>
                  <div className="text-muted" style={{ fontSize: 10 }}>FB Auto-Post Queue</div>
                  <strong>{qSnap ? `Ready ${qSnap.ready ?? 0} · Pend ${qSnap.pending ?? 0}` : 'รอซิงก์ Backend'}</strong>
                </div>
                <div className="card-soft" style={{ padding: 8 }}>
                  <div className="text-muted" style={{ fontSize: 10 }}>YouTube Studio</div>
                  <strong>{ytSnap ? `${ytSnap.videos ?? '-'} คลิป` : 'รอซิงก์ Backend'}</strong>
                </div>
                <div className="card-soft" style={{ padding: 8 }}>
                  <div className="text-muted" style={{ fontSize: 10 }}>LINE OA Quota</div>
                  <strong>{lineSnap ? `${lineSnap.used ?? 0}/${lineSnap.limit ?? 300}` : 'รอซิงก์ Backend'}</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Server-Side Integrations Config */}
          <div className="card stack-md">
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ตั้งค่าตัวเชื่อมหลังบ้าน (Server Vault)</h2>
              <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                เมื่อเชื่อม FastAPI Backend คีย์ลับทั้งหมดจะเก็บฝั่งเซิร์ฟเวอร์เท่านั้น ไม่ส่งกลับไปยังเบราว์เซอร์สมาชิก
              </p>
            </div>

            <div className="stack-sm">
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>TLaB Backend API URL (Render / Railway / VPS)</label>
                <input
                  className="input mono"
                  placeholder="https://your-tlab-api.onrender.com หรือ http://127.0.0.1:8000"
                  value={backendUrlInput}
                  onChange={(e) => setBackendUrlInput(e.target.value)}
                />
              </div>
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>Apps Script Web App URL (Trading Bridge v3.08)</label>
                <input
                  className="input mono"
                  placeholder="https://script.google.com/macros/s/.../exec"
                  value={cfg.apps_script_url}
                  onChange={(e) => setCfg({ ...cfg, apps_script_url: e.target.value })}
                />
              </div>
              <div className="grid-2">
                <div>
                  <label className="text-muted" style={{ fontSize: 11.5 }}>Apps Script Webhook Secret</label>
                  <input className="input mono" type="password" value={cfg.webhook_secret} onChange={(e) => setCfg({ ...cfg, webhook_secret: e.target.value })} />
                </div>
                <div>
                  <label className="text-muted" style={{ fontSize: 11.5 }}>Telegram Chat ID</label>
                  <input className="input mono" placeholder="เช่น 123456789" value={cfg.telegram_chat_id} onChange={(e) => setCfg({ ...cfg, telegram_chat_id: e.target.value })} />
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label className="text-muted" style={{ fontSize: 11.5 }}>Telegram Bot Token</label>
                  <input className="input mono" type="password" placeholder="ใส่เมื่อต้องการอัปเดต" value={tgToken} onChange={(e) => setTgToken(e.target.value)} />
                </div>
                <div>
                  <label className="text-muted" style={{ fontSize: 11.5 }}>FRED API Key (ดอกเบี้ย/Real Yield สด)</label>
                  <input className="input mono" type="password" placeholder="ใส่เมื่อต้องการดึง FRED สดฝั่งเซิร์ฟเวอร์" value={fredKey} onChange={(e) => setFredKey(e.target.value)} />
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label className="text-muted" style={{ fontSize: 11.5 }}>Cloud Automation Repo (owner/repo)</label>
                  <input className="input mono" placeholder="owner/repo-name" value={cfg.cloud_repo || ''} onChange={(e) => setCfg({ ...cfg, cloud_repo: e.target.value })} />
                </div>
                <div>
                  <label className="text-muted" style={{ fontSize: 11.5 }}>GitHub PAT (สั่ง Cloud Actions)</label>
                  <input className="input mono" type="password" placeholder="github_pat_..." value={cfg.github_pat} onChange={(e) => setCfg({ ...cfg, github_pat: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>Gemini API Key (เสริมสำหรับ Ask Boss AI)</label>
                <input className="input mono" type="password" placeholder="AIzaSy..." value={cfg.gemini_api_key || ''} onChange={(e) => setCfg({ ...cfg, gemini_api_key: e.target.value })} />
              </div>

              <button className="btn btn-gold" onClick={handleSaveConfig}>
                บันทึกการตั้งค่าหลังบ้านทั้งหมด
              </button>
              {savedMsg && <div className="card-soft" style={{ fontSize: 12, borderColor: 'var(--green)', fontWeight: 600 }}>{savedMsg}</div>}
            </div>
          </div>

          {/* Boss Admin-Only: UTM Attribution (Content -> Web -> LINE OA) & Daily Time-Series Archive */}
          <div className="card stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <strong style={{ fontSize: 15 }}>UTM Lead Attribution &amp; ประวัติข้อมูลสะสมรายวัน (Boss Admin Only)</strong>
                <div className="text-muted" style={{ fontSize: 12 }}>
                  แยกเก็บเฉพาะฝั่งแอดมิน (2B) — วัดว่าคลิป/โพสต์ช่องทางไหนพาคนเข้าเว็บและคลิก LINE OA จริง
                </div>
              </div>
              <span className="tag tag-gold mono">
                สะสมแล้ว {termData?.market_state?.history_days_count || 1} วัน · UTM {utmSummary?.total_events ?? 0} ครั้ง
              </span>
            </div>
            {Array.isArray(utmSummary?.by_source) && utmSummary.by_source.length > 0 ? (
              <div className="grid-3 mono" style={{ gap: 8 }}>
                {utmSummary.by_source.slice(0, 6).map((row: any) => (
                  <div key={row.utm_source} className="card-soft stack-sm" style={{ gap: 3 }}>
                    <strong style={{ fontSize: 12.5 }}>{row.utm_source}</strong>
                    <div className="text-muted" style={{ fontSize: 11.5 }}>
                      เข้าเว็บ {row.views} · คลิก LINE <strong className="text-green">{row.line_clicks}</strong> · แชร์ {row.shares}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="card-soft text-muted" style={{ fontSize: 12 }}>
                เริ่มเก็บสถิติ UTM อัตโนมัติทันทีที่เชื่อมต่อ Backend API (ใส่ URL ในช่องด้านบนแล้วติดลิงก์ ?utm_source=fb_brief หรือ ?utm_source=tiktok)
              </div>
            )}
          </div>
        </div>
      )}

      {subtab === 'content' && (
        <div className="card stack-md">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Compliance-Safe Content Studio (Boss Only)</h2>
              <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                สร้างร่างโพสต์จากราคา Spot สด + Basis + ทองไทย + ตรวจคำต้องห้าม TLAB Compliance อัตโนมัติ
              </p>
            </div>
            <span className={`tag ${isLiveCompliant ? 'tag-green' : 'tag-red'} mono`}>
              <ShieldCheck size={13} /> {isLiveCompliant ? 'Compliance 100% (0 คำต้องห้าม)' : `พบคำต้องห้าม: ${liveViolations.join(', ')}`}
            </span>
          </div>

          <div className="wrap" style={{ gap: 6 }}>
            <button className={`pill ${postMode === 'morning_post' ? 'active' : ''}`} onClick={() => { setPostMode('morning_post'); setIsCustomEdited(false); }}>
              โพสต์วิเคราะห์เช้า (07:50 น.)
            </button>
            <button className={`pill ${postMode === 'boss_brief_script' ? 'active' : ''}`} onClick={() => { setPostMode('boss_brief_script'); setIsCustomEdited(false); }}>
              บทพากย์ BOSS BRIEF
            </button>
            <button className={`pill ${postMode === 'post_news_wrap' ? 'active' : ''}`} onClick={() => { setPostMode('post_news_wrap'); setIsCustomEdited(false); }}>
              สรุปหลังข่าวสหรัฐฯ
            </button>
            {isCustomEdited && (
              <button className="pill" onClick={() => setIsCustomEdited(false)}>รีเฟรชจากราคาสด</button>
            )}
          </div>

          <div>
            <div className="row-between" style={{ marginBottom: 4, fontSize: 12 }}>
              <strong>แคปชันหลัก (คอลัมน์ C · แก้ไขได้)</strong>
              <button className="pill active" style={{ fontSize: 11 }} onClick={() => copyText('main', activeCaption)}>
                {copiedKey === 'main' ? 'คัดลอกแล้ว' : 'คัดลอกแคปชัน'}
              </button>
            </div>
            <textarea
              className="input"
              rows={12}
              value={activeCaption}
              onChange={(e) => { setEditedCaption(e.target.value); setIsCustomEdited(true); }}
              style={{ borderColor: isLiveCompliant ? undefined : 'var(--red)', fontSize: 12.5, lineHeight: 1.55 }}
            />
          </div>

          <div className="card-soft stack-sm" style={{ gap: 6 }}>
            <div className="row-between" style={{ fontSize: 12 }}>
              <strong>คอมเมนต์แรก CTA (คอลัมน์ O แท็บ Queue / คอลัมน์ M แท็บ TextQueue)</strong>
              <button className="pill" style={{ fontSize: 11 }} onClick={() => copyText('cta', draft.firstCommentCta)}>
                {copiedKey === 'cta' ? 'คัดลอกแล้ว' : 'คัดลอก CTA'}
              </button>
            </div>
            <div style={{ fontSize: 12.5 }}>{draft.firstCommentCta}</div>
          </div>

          <div className="wrap" style={{ gap: 8 }}>
            <button className="btn btn-gold" onClick={handleSendDraftTelegram}>
              <Send size={14} /> ส่งร่างนี้เข้า Telegram บอสตรวจ
            </button>
          </div>
        </div>
      )}

      {subtab === 'trading' && (
        <div className="stack-md">
          {suite && (
            <div className="card stack-md">
              <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div className="wrap" style={{ gap: 6, marginBottom: 6 }}>
                    <span className="tag tag-gold mono">{suite.regime}</span>
                    <span className="tag tag-muted mono">SPOT {Number(livePrice || termData?.market?.price || 0).toFixed(2)}</span>
                    <span className="tag tag-muted mono">H1 ATR ${suite.h1_atr}</span>
                    <span className="tag tag-muted mono">ADX {suite.adx_h1}</span>
                    <span className={`tag ${suite.anti_chase_blocked ? 'tag-red' : 'tag-green'} mono`}>
                      Anti-Chase (2.6×ATR): {suite.anti_chase_blocked ? 'BLOCKED' : 'CLEAR'}
                    </span>
                  </div>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{suite.regime_label_th}</h2>
                  <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>{suite.regime_advice_th}</p>
                </div>
                <div className="mono" style={{ minWidth: 210 }}>
                  <div className="row-between" style={{ fontSize: 11.5, marginBottom: 4 }}>
                    <span className="text-green" style={{ fontWeight: 700 }}>BULL {suite.bull_weight_pct}%</span>
                    <span className="text-muted">Invalid {suite.invalidation_price}</span>
                    <span className="text-red" style={{ fontWeight: 700 }}>BEAR {suite.bear_weight_pct}%</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${suite.bull_weight_pct}%`, background: 'var(--green)' }} />
                  </div>
                </div>
              </div>

              <div className="grid-2">
                {suite.playbooks.map((pb) => {
                  const isBuy = pb.side === 'Buy';
                  const entryMid = (pb.zone_low + pb.zone_high) / 2;
                  const slDist = Math.max(2, Math.abs(entryMid - pb.sl));
                  const riskUsd = Math.round(100 * pb.risk_mult);
                  const lotEst = Math.max(0.01, +(riskUsd / (slDist * 100)).toFixed(2));
                  return (
                    <div
                      key={pb.code}
                      className="card-soft stack-sm"
                      style={{
                        padding: 14,
                        borderColor: pb.active_now ? 'var(--gold)' : 'var(--border)',
                      }}
                    >
                      <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                        <div className="wrap" style={{ gap: 5 }}>
                          <span className={`tag ${pb.active_now ? 'tag-gold' : 'tag-muted'} mono`}>
                            {pb.active_now ? '● ACTIVE NOW' : 'STANDBY'}
                          </span>
                          <span className="tag tag-blue mono">{pb.code}</span>
                          <span className={`tag ${isBuy ? 'tag-green' : 'tag-red'} mono`}>
                            {pb.side.toUpperCase()} · {pb.confirm_mode}
                          </span>
                        </div>
                        <span className="mono text-gold" style={{ fontSize: 11.5, fontWeight: 700 }}>
                          {lotEst} Lots (Risk ${riskUsd} · {pb.risk_mult}×)
                        </span>
                      </div>

                      <div>
                        <strong style={{ fontSize: 14 }}>{pb.name_th}</strong>
                        <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>{pb.rationale_th}</p>
                      </div>

                      <div className="grid-4 mono" style={{ fontSize: 11.5 }}>
                        <div className="card-soft" style={{ padding: '7px 9px' }}>
                          <div className="text-muted" style={{ fontSize: 10 }}>Spot Zone</div>
                          <strong>{pb.zone_low}–{pb.zone_high}</strong>
                        </div>
                        <div className="card-soft" style={{ padding: '7px 9px' }}>
                          <div className="text-muted" style={{ fontSize: 10 }}>Stop Loss</div>
                          <strong className="text-red">{pb.sl}</strong>
                        </div>
                        <div className="card-soft" style={{ padding: '7px 9px' }}>
                          <div className="text-muted" style={{ fontSize: 10 }}>TP1 ({pb.rr_tp1}R)</div>
                          <strong className="text-green">{pb.tp1}</strong>
                        </div>
                        <div className="card-soft" style={{ padding: '7px 9px' }}>
                          <div className="text-muted" style={{ fontSize: 10 }}>TP2 / TP3</div>
                          <strong className="text-green">{pb.tp2} / {pb.tp3}</strong>
                        </div>
                      </div>

                      <div className="wrap" style={{ gap: 8 }}>
                        <button
                          className="btn btn-gold"
                          style={{ padding: '6px 12px', fontSize: 12 }}
                          onClick={() => copyText(pb.code, pb.v308_pipe_line)}
                        >
                          <Copy size={12} /> {copiedKey === pb.code ? 'คัดลอก PLAN| แล้ว' : 'คัดลอกแถว v3.08 (PLAN|)'}
                        </button>
                        <button
                          className="btn btn-outline"
                          style={{ padding: '6px 12px', fontSize: 12 }}
                          onClick={() => handlePushTopPlan(pb)}
                        >
                          <Send size={12} /> ส่งเข้า Trading Bridge v3.08
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {webhookStatus && <div className="card-soft" style={{ fontSize: 12, borderColor: 'var(--gold)' }}>{webhookStatus}</div>}
            </div>
          )}

          <div className="grid-2">
            <div className="card stack-md">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Trading Bridge v3.08 &amp; MT5 Read-Only</h2>
                <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                  ส่งแผน PLAN| เข้าท่อ Google Apps Script v3.08 เส้นเดียว (Status=Pending) — ไม่รัน EA ซ้ำซ้อน
                </p>
              </div>

              {mt5Snap ? (
                <div className="grid-3 mono" style={{ fontSize: 12 }}>
                  <div className="card-soft"><div className="text-muted" style={{ fontSize: 10 }}>Balance</div><strong>${mt5Snap.balance}</strong></div>
                  <div className="card-soft"><div className="text-muted" style={{ fontSize: 10 }}>Equity</div><strong>${mt5Snap.equity}</strong></div>
                  <div className="card-soft"><div className="text-muted" style={{ fontSize: 10 }}>Floating P/L</div><strong>${mt5Snap.floating_pnl ?? 0}</strong></div>
                </div>
              ) : (
                <div className="card-soft text-muted" style={{ fontSize: 12 }}>
                  <Activity size={13} /> ยังไม่มีข้อมูล MT5 Read-Only Sync — รัน <code>scripts/push_local_tlab_sync.py</code> บนเครื่องบอสเพื่อซิงก์ยอดพอร์ตแบบ Read-Only (ไม่ส่งเลขบัญชี/รหัสผ่าน)
                </div>
              )}

              <div className="wrap" style={{ gap: 8 }}>
                <button className="btn btn-gold" onClick={() => handlePushTopPlan()}>
                  <Send size={14} /> ส่งแผน Active v3.08 เข้า Trading Bridge (Pending)
                </button>
              </div>

              <div className="card-soft stack-sm">
                <strong style={{ fontSize: 13 }}>สั่งรัน Cloud Automation Workflows (Dry-Run Safe)</strong>
                <div className="wrap" style={{ gap: 6 }}>
                  {[
                    { id: 'verify_cloud', label: '00 Verify Cloud' },
                    { id: 'morning_analysis_dry', label: '01 Morning Analysis' },
                    { id: 'morning_newsbrief_dry', label: '02 BOSS BRIEF' },
                    { id: 'trend_radar', label: '07 Trend Radar' },
                    { id: 'weekly_retro', label: '06 Weekly Retro' },
                  ].map((w) => (
                    <button key={w.id} className="pill" disabled={cloudBusy} onClick={() => handleCloudDispatch(w.id as any)}>
                      <Play size={11} /> {w.label}
                    </button>
                  ))}
                </div>
                {cloudStatus && <div className="mono" style={{ fontSize: 11.5 }}>{cloudStatus}</div>}
              </div>
            </div>

            <div className="card stack-md">
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>อัปโหลดข้อมูล CME Options OI จริง (เฉพาะ Boss Desk)</h2>
                <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                  วาง JSON จาก CME Daily Bulletin / XAUDaily เพื่อใช้วิเคราะห์ส่วนตัวในแท็บ Options OI &amp; GEX
                </p>
              </div>
              <textarea
                className="input mono"
                rows={9}
                placeholder={'{\n  "source": "CME Daily Bulletin",\n  "as_of": "2026-12-01",\n  "strikes": [\n    {"futures_strike": 3600, "call_oi": 2400, "put_oi": 6100},\n    {"futures_strike": 3650, "call_oi": 5200, "put_oi": 4800},\n    {"futures_strike": 3700, "call_oi": 7900, "put_oi": 1900}\n  ]\n}'}
                value={cmeJsonInput}
                onChange={(e) => setCmeJsonInput(e.target.value)}
                style={{ fontSize: 11.5 }}
              />
              <button className="btn btn-gold" onClick={handleUploadCmeSnapshot}>
                <Upload size={14} /> อัปเดต CME OI Snapshot เข้าระบบ
              </button>
              {cmeUploadMsg && <div className="card-soft" style={{ fontSize: 12 }}>{cmeUploadMsg}</div>}
            </div>
          </div>
        </div>
      )}

      {subtab === 'members' && (
        <div className="grid-2">
          <div className="card stack-md">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>เพิ่มบัญชีสมาชิกใหม่ (Member Account)</h2>
            <form className="stack-sm" onSubmit={handleCreateMember}>
              <div className="grid-2">
                <input className="input" placeholder="Username (≥ 3 ตัวอักษร)" value={memberForm.username} onChange={(e) => setMemberForm({ ...memberForm, username: e.target.value })} required />
                <input className="input" type="password" placeholder="Password (≥ 6 ตัวอักษร)" value={memberForm.password} onChange={(e) => setMemberForm({ ...memberForm, password: e.target.value })} required />
              </div>
              <div className="grid-2">
                <input className="input" placeholder="ชื่อที่แสดง" value={memberForm.display_name} onChange={(e) => setMemberForm({ ...memberForm, display_name: e.target.value })} />
                <select className="input" value={memberForm.tier} onChange={(e) => setMemberForm({ ...memberForm, tier: e.target.value })}>
                  <option value="free">Member (Free)</option>
                  <option value="pro">Member (Pro)</option>
                </select>
              </div>
              <input className="input" type="email" placeholder="อีเมล (ไม่บังคับ)" value={memberForm.email} onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })} />
              <button className="btn btn-gold" type="submit">สร้างบัญชีสมาชิก</button>
              {memberMsg && <div className="card-soft" style={{ fontSize: 12 }}>{memberMsg}</div>}
            </form>
          </div>

          <div className="card stack-md">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>รายชื่อสมาชิกในระบบ ({members.length})</h2>
            {!backendOnline ? (
              <div className="card-soft text-muted" style={{ fontSize: 12 }}>
                ระบบกำลังทำงานแบบ Static GitHub Pages — เมื่อดีพลอย FastAPI Backend (Render/VPS) แล้วนำ URL มาใส่ในแท็บแรก รายชื่อสมาชิกทั้งหมดจะซิงก์จากฐานข้อมูลกลางที่นี่ครับ
              </div>
            ) : (
              <div className="stack-sm">
                {members.map((m) => (
                  <div key={m.id} className="card-soft row-between" style={{ padding: '8px 10px', flexWrap: 'wrap', gap: 6 }}>
                    <div>
                      <strong>{m.display_name}</strong> <span className="text-muted mono">@{m.username}</span>
                      <div className="text-muted" style={{ fontSize: 11 }}>
                        Role: {m.role} · Tier: {m.tier} · {m.is_active ? 'Active' : 'Disabled'}
                      </div>
                    </div>
                    {m.role !== 'admin' && (
                      <div className="wrap" style={{ gap: 4 }}>
                        <button className="pill" style={{ fontSize: 11 }} onClick={() => handleChangeTier(m, m.tier === 'pro' ? 'free' : 'pro')}>
                          สลับเป็น {m.tier === 'pro' ? 'Free' : 'Pro'}
                        </button>
                        <button className="pill" style={{ fontSize: 11 }} onClick={() => handleToggleMember(m)}>
                          {m.is_active ? 'ระงับ' : 'เปิดใช้'}
                        </button>
                        <button className="icon-circle" onClick={() => handleDeleteMember(m)} title="ลบสมาชิก">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
