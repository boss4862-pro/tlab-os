import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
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
  Users,
} from 'lucide-react';
import { useAuth } from '../auth';
import { getActiveFirewallConfig, getEcosystemConfig, saveEcosystemConfig, type PrivateLinkItem } from '../cloudFallback';
import { callFunction, supabase } from '../lib/supabase';
import {
  buildTlabV308Strategies,
  dispatchTlabCloudWorkflow,
  findForbiddenCaptionWords,
  generateTlabCompliancePost,
  type TlabPlaybookCard,
} from '../tlabStrategies';
import { McpQuantPage } from './McpQuantPage';

interface Props {
  termData: any;
  livePrice?: number;
  liveQuote?: any;
  symbol: string;
  timeframe: string;
}

type AdminSubTab = 'trading' | 'quant_mcp' | 'ops' | 'content' | 'members';

interface Member {
  id: string;
  email: string;
  display_name: string;
  role: 'admin' | 'member';
  tier: 'free' | 'pro' | 'boss';
  is_active: boolean;
  email_confirmed: boolean;
}

interface UtmRow {
  utm_source: string;
  views: number;
  line_clicks: number;
  shares: number;
}

function summarizeUtm(rows: { event_type: string; utm_source: string }[]): UtmRow[] {
  const by = new Map<string, UtmRow>();
  for (const r of rows) {
    const row = by.get(r.utm_source) ?? { utm_source: r.utm_source, views: 0, line_clicks: 0, shares: 0 };
    if (r.event_type === 'page_view') row.views += 1;
    else if (r.event_type === 'line_oa_click') row.line_clicks += 1;
    else if (r.event_type === 'share_copy') row.shares += 1;
    by.set(r.utm_source, row);
  }
  return [...by.values()].sort((a, b) => b.line_clicks + b.views + b.shares - (a.line_clicks + a.views + a.shares));
}

const SERVER_SECRETS = [
  'TLAB_SYNC_SECRET',
  'MT5_TOKEN',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'TLAB_APPS_SCRIPT_V308_URL',
  'TLAB_APPS_SCRIPT_SECRET',
];

export const AdminStudioPage: React.FC<Props> = ({ termData, livePrice, liveQuote, symbol, timeframe }) => {
  const { isAdmin, openAuthModal } = useAuth();
  const [subtab, setSubtab] = useState<AdminSubTab>('trading');
  const [cfg, setCfg] = useState(() => getEcosystemConfig());
  const [savedMsg, setSavedMsg] = useState('');

  // Private links live in Supabase (admin-only rows). Nothing private is stored in the repository.
  const [links, setLinks] = useState<PrivateLinkItem[]>([]);
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [linkMsg, setLinkMsg] = useState('');

  const [mt5, setMt5] = useState<any>(null);
  const [snapshots, setSnapshots] = useState<Record<string, any>>({});
  const [utm, setUtm] = useState<UtmRow[] | null>(null);
  const [utmTotal, setUtmTotal] = useState(0);
  const [members, setMembers] = useState<Member[]>([]);
  const [membersError, setMembersError] = useState('');
  const [memberForm, setMemberForm] = useState({ email: '', password: '', display_name: '', tier: 'pro' });
  const [memberMsg, setMemberMsg] = useState('');

  const [postMode, setPostMode] = useState<'morning_post' | 'boss_brief_script' | 'post_news_wrap'>('morning_post');
  const [editedCaption, setEditedCaption] = useState('');
  const [isCustomEdited, setIsCustomEdited] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');

  const [webhookStatus, setWebhookStatus] = useState('');
  const [sending, setSending] = useState(false);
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

  const loadMembers = useCallback(async () => {
    try {
      const res = await callFunction<{ members: Member[] }>('admin-members', { action: 'list' });
      setMembers(res.members || []);
      setMembersError('');
    } catch (e: any) {
      setMembersError(`โหลดรายชื่อสมาชิกไม่สำเร็จ: ${e.message}`);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin || !supabase) return;
    const db = supabase;
    db.from('app_settings')
      .select('value')
      .eq('key', 'private_links')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setLinkMsg(`โหลดลิงก์ไม่สำเร็จ: ${error.message}`);
        else setLinks(Array.isArray(data?.value) ? (data.value as PrivateLinkItem[]) : []);
      });
    db.from('mt5_telemetry')
      .select('*')
      .maybeSingle()
      .then(({ data }) => setMt5(data));
    db.from('admin_snapshots')
      .select('key, payload')
      .then(({ data }) => setSnapshots(Object.fromEntries((data || []).map((r: any) => [r.key, r.payload]))));
    db.from('utm_events')
      .select('event_type, utm_source')
      .order('created_at', { ascending: false })
      .limit(1000)
      .then(({ data }) => {
        if (!data) return;
        setUtm(summarizeUtm(data));
        setUtmTotal(data.length);
      });
    loadMembers();
  }, [isAdmin, loadMembers]);

  // The database enforces admin access; this gate only keeps the back office out of other screens.
  if (!isAdmin) {
    return (
      <div className="card stack-md" style={{ maxWidth: 520, margin: '48px auto', textAlign: 'center', padding: 32 }}>
        <Lock size={34} style={{ color: 'var(--gold)', margin: '0 auto' }} />
        <h2 style={{ margin: 0 }}>พื้นที่หลังบ้านเฉพาะผู้ดูแลระบบ</h2>
        <p className="text-muted" style={{ margin: 0 }}>กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแล</p>
        <div>
          <button className="btn btn-gold" onClick={() => openAuthModal('login')}>
            <KeyRound size={15} /> เข้าสู่ระบบ
          </button>
        </div>
      </div>
    );
  }

  const activeCaption = isCustomEdited ? editedCaption : draft.mainCaption;
  const liveViolations = findForbiddenCaptionWords(activeCaption);
  const isLiveCompliant = liveViolations.length === 0;
  const canSendDraft = isLiveCompliant && (draft.ready || isCustomEdited);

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

  const saveLinks = async (next: PrivateLinkItem[]) => {
    if (!supabase) return;
    const { error } = await supabase.from('app_settings').upsert({ key: 'private_links', value: next, updated_at: new Date().toISOString() });
    if (error) {
      setLinkMsg(`บันทึกลิงก์ไม่สำเร็จ: ${error.message}`);
      return;
    }
    setLinks(next);
    setLinkMsg('');
  };

  const handleAddPrivateLink = async () => {
    const url = newLinkUrl.trim();
    if (!newLinkLabel.trim() || !url) return;
    if (!/^https:\/\//i.test(url)) {
      setLinkMsg('ลิงก์ต้องขึ้นต้นด้วย https://');
      return;
    }
    await saveLinks([...links, { label: newLinkLabel.trim(), url }]);
    setNewLinkLabel('');
    setNewLinkUrl('');
  };

  const handleSaveDevice = () => {
    saveEcosystemConfig({ cloud_repo: cfg.cloud_repo, github_pat: cfg.github_pat, gemini_api_key: cfg.gemini_api_key });
    setSavedMsg('บันทึกไว้ในเบราว์เซอร์เครื่องนี้แล้ว');
    setTimeout(() => setSavedMsg(''), 3500);
  };

  const handleTestTelegram = async (message: string) => {
    try {
      const res = await callFunction<{ message: string }>('telegram-notify', { message });
      setSavedMsg(res.message);
    } catch (e: any) {
      setSavedMsg(`ส่ง Telegram ไม่สำเร็จ: ${e.message}`);
    }
  };

  const handlePushPlan = async (target?: TlabPlaybookCard) => {
    const pb = target || suite?.playbooks.find((p) => p.active_now) || suite?.playbooks[0];
    if (!pb) {
      setWebhookStatus('ยังไม่มีแผนจากราคาสด จึงไม่ส่ง');
      return;
    }
    if (!window.confirm(`ส่งแผน ${pb.code} (${pb.side} ${pb.zone_low}-${pb.zone_high}, SL ${pb.sl}) เข้า Trading Bridge v3.08 ใช่ไหม`)) return;
    setSending(true);
    setWebhookStatus(`กำลังส่งแผน ${pb.code} เข้า Trading Bridge v3.08...`);
    try {
      const res = await callFunction<{ message: string }>('send-plan', {
        pipe_line: pb.v308_pipe_line,
        playbook: pb.code,
        regime: suite?.regime || '',
        spot_price: Number(livePrice || termData?.market?.price || 0),
        notify_telegram: true,
      });
      setWebhookStatus(res.message);
    } catch (e: any) {
      setWebhookStatus(`ส่งไม่สำเร็จ: ${e.message}`);
    } finally {
      setSending(false);
    }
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

  const memberAction = async (body: Record<string, unknown>, done: string) => {
    setMemberMsg('');
    try {
      await callFunction('admin-members', body);
      setMemberMsg(done);
      await loadMembers();
      return true;
    } catch (e: any) {
      setMemberMsg(`ทำรายการไม่สำเร็จ: ${e.message}`);
      return false;
    }
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await memberAction({ action: 'create', ...memberForm }, 'สร้างบัญชีสมาชิกเรียบร้อยแล้ว')) {
      setMemberForm({ email: '', password: '', display_name: '', tier: 'pro' });
    }
  };

  const handleDeleteMember = (m: Member) => {
    if (!window.confirm(`ลบบัญชี ${m.email} พร้อมข้อมูลของสมาชิกคนนี้ถาวรใช่ไหม`)) return;
    memberAction({ action: 'delete', id: m.id }, 'ลบบัญชีแล้ว');
  };

  const fw = getActiveFirewallConfig();
  const baseRiskUsd = (Number(fw.account_balance) * Number(fw.max_risk_per_trade_pct)) / 100;
  const qSnap = snapshots.content_queue;
  const ytSnap = snapshots.youtube_studio;
  const lineSnap = snapshots.line_oa;
  const hasMt5 = Boolean(mt5?.last_heartbeat);

  const tabs: { id: AdminSubTab; label: string; icon?: React.ReactNode }[] = [
    { id: 'trading', label: 'กลยุทธ์ v3.08 & Bridge', icon: <Compass size={13} /> },
    { id: 'quant_mcp', label: 'Backtest & MCP Hub', icon: <Cpu size={13} /> },
    { id: 'ops', label: 'ลิงก์ส่วนตัว & ตัวเชื่อม' },
    { id: 'content', label: 'คอนเทนต์ & Compliance' },
    { id: 'members', label: `จัดการสมาชิก (${members.filter((m) => m.role === 'member').length})`, icon: <Users size={13} /> },
  ];

  return (
    <div className="stack-md">
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="section-heading" style={{ marginBottom: 0 }}>
          <h1>หลังบ้านผู้ดูแลระบบ</h1>
          <div className="section-accent-bar" />
          <p>สิทธิ์ตรวจที่ฐานข้อมูล (Row Level Security) ลิงก์และคีย์ลับไม่อยู่ในโค้ดสาธารณะ</p>
        </div>
        <span className="tag tag-green mono">
          <Lock size={12} /> Supabase Admin
        </span>
      </div>

      <div className="subtab-bar">
        {tabs.map((t) => (
          <button key={t.id} className={`subtab-btn ${subtab === t.id ? 'active' : ''}`} onClick={() => setSubtab(t.id)}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {subtab === 'quant_mcp' && <McpQuantPage symbol={symbol} timeframe={timeframe} termData={termData} livePrice={livePrice} />}

      {subtab === 'ops' && (
        <div className="grid-2">
          <div className="card stack-md">
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ลิงก์ทำงานส่วนตัว (Private Links)</h2>
              <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>เก็บในฐานข้อมูล เปิดอ่านได้เฉพาะบัญชีผู้ดูแล ใช้ได้ทุกอุปกรณ์</p>
            </div>

            {links.length === 0 ? (
              <div className="card-soft text-muted" style={{ fontSize: 12 }}>ยังไม่มีลิงก์ส่วนตัว</div>
            ) : (
              <div className="stack-sm">
                {links.map((item, idx) => (
                  <div key={`${item.label}-${idx}`} className="card-soft row-between" style={{ padding: '8px 10px' }}>
                    <a href={item.url} target="_blank" rel="noreferrer" style={{ color: 'var(--fg)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                      <ExternalLink size={13} style={{ color: 'var(--gold)' }} /> {item.label}
                    </a>
                    <button className="icon-circle" onClick={() => saveLinks(links.filter((_, i) => i !== idx))} title="ลบลิงก์">
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="stack-sm">
              <div className="grid-2">
                <input className="input" placeholder="ชื่อลิงก์" value={newLinkLabel} onChange={(e) => setNewLinkLabel(e.target.value)} />
                <input className="input mono" placeholder="https://..." value={newLinkUrl} onChange={(e) => setNewLinkUrl(e.target.value)} />
              </div>
              <button className="pill active" onClick={handleAddPrivateLink}>
                <Plus size={13} /> เพิ่มลิงก์ส่วนตัว
              </button>
              {linkMsg && <div className="card-soft" style={{ fontSize: 12 }}>{linkMsg}</div>}
            </div>

            {(qSnap || ytSnap || lineSnap) && (
              <div className="card-soft stack-sm">
                <strong style={{ fontSize: 13 }}>สถานะช่องทาง</strong>
                <div className="grid-3 mono" style={{ fontSize: 11.5 }}>
                  {qSnap && <div className="card-soft" style={{ padding: 8 }}><div className="text-muted" style={{ fontSize: 10 }}>FB Queue</div><strong>Ready {qSnap.ready ?? '—'} · Pend {qSnap.pending ?? '—'}</strong></div>}
                  {ytSnap && <div className="card-soft" style={{ padding: 8 }}><div className="text-muted" style={{ fontSize: 10 }}>YouTube</div><strong>{ytSnap.videos ?? '—'} คลิป</strong></div>}
                  {lineSnap && <div className="card-soft" style={{ padding: 8 }}><div className="text-muted" style={{ fontSize: 10 }}>LINE Quota</div><strong>{lineSnap.used ?? '—'}/{lineSnap.limit ?? '—'}</strong></div>}
                </div>
              </div>
            )}
          </div>

          <div className="card stack-md">
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ตัวเชื่อมฝั่งเซิร์ฟเวอร์</h2>
              <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                คีย์ลับตั้งที่ Supabase → Edge Functions → Secrets เท่านั้น หน้าเว็บไม่รับและไม่แสดงค่าคีย์
              </p>
            </div>
            <div className="wrap" style={{ gap: 5 }}>
              {SERVER_SECRETS.map((s) => <span key={s} className="tag tag-muted mono">{s}</span>)}
            </div>
            <button className="pill" onClick={() => handleTestTelegram('TLaB OS ทดสอบการแจ้งเตือนจากหลังบ้าน')}>
              <Send size={13} /> ทดสอบ Telegram ผ่านเซิร์ฟเวอร์
            </button>

            <div className="card-soft stack-sm">
              <strong style={{ fontSize: 13 }}>ค่าส่วนตัวของเครื่องนี้ (เก็บในเบราว์เซอร์)</strong>
              <div className="grid-2">
                <input className="input mono" placeholder="Cloud repo (owner/repo)" value={cfg.cloud_repo || ''} onChange={(e) => setCfg({ ...cfg, cloud_repo: e.target.value })} />
                <input className="input mono" type="password" placeholder="GitHub token" value={cfg.github_pat} onChange={(e) => setCfg({ ...cfg, github_pat: e.target.value })} />
              </div>
              <input className="input mono" type="password" placeholder="Gemini API key (เสริมสำหรับ Ask Boss)" value={cfg.gemini_api_key || ''} onChange={(e) => setCfg({ ...cfg, gemini_api_key: e.target.value })} />
              <button className="btn btn-gold" onClick={handleSaveDevice}>บันทึกค่าของเครื่องนี้</button>
            </div>
            {savedMsg && <div className="card-soft" style={{ fontSize: 12, borderColor: 'var(--gold)', fontWeight: 600 }}>{savedMsg}</div>}
          </div>

          <div className="card stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <strong style={{ fontSize: 15 }}>ที่มาของผู้ชม (UTM)</strong>
                <div className="text-muted" style={{ fontSize: 12 }}>คลิกและการแชร์จากหน้าเว็บ สูงสุด 1,000 เหตุการณ์ล่าสุด</div>
              </div>
              <span className="tag tag-gold mono">UTM {utmTotal} ครั้ง</span>
            </div>
            {utm && utm.length > 0 ? (
              <div className="grid-3 mono" style={{ gap: 8 }}>
                {utm.slice(0, 6).map((row) => (
                  <div key={row.utm_source} className="card-soft stack-sm" style={{ gap: 3 }}>
                    <strong style={{ fontSize: 12.5 }}>{row.utm_source}</strong>
                    <div className="text-muted" style={{ fontSize: 11.5 }}>
                      เข้าเว็บ {row.views} · คลิก LINE <strong className="text-green">{row.line_clicks}</strong> · แชร์ {row.shares}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="card-soft text-muted" style={{ fontSize: 12 }}>ยังไม่มีข้อมูล</div>
            )}
          </div>
        </div>
      )}

      {subtab === 'content' && (
        <div className="card stack-md">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Compliance-Safe Content Studio</h2>
              <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>ร่างโพสต์จากราคา Spot สดและแท่งเทียน พร้อมตรวจคำต้องห้าม</p>
            </div>
            <span className={`tag ${isLiveCompliant ? 'tag-green' : 'tag-red'} mono`}>
              <ShieldCheck size={13} /> {isLiveCompliant ? '0 คำต้องห้าม' : `พบคำต้องห้าม: ${liveViolations.join(', ')}`}
            </span>
          </div>

          <div className="wrap" style={{ gap: 6 }}>
            <button className={`pill ${postMode === 'morning_post' ? 'active' : ''}`} onClick={() => { setPostMode('morning_post'); setIsCustomEdited(false); }}>
              โพสต์วิเคราะห์เช้า
            </button>
            <button className={`pill ${postMode === 'boss_brief_script' ? 'active' : ''}`} onClick={() => { setPostMode('boss_brief_script'); setIsCustomEdited(false); }}>
              บทพากย์ BOSS BRIEF
            </button>
            <button className={`pill ${postMode === 'post_news_wrap' ? 'active' : ''}`} onClick={() => { setPostMode('post_news_wrap'); setIsCustomEdited(false); }}>
              สรุปหลังข่าวสหรัฐฯ
            </button>
            {isCustomEdited && <button className="pill" onClick={() => setIsCustomEdited(false)}>รีเฟรชจากราคาสด</button>}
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
            <button
              className="btn btn-gold"
              disabled={!canSendDraft}
              onClick={() => handleTestTelegram(`TLaB Compliance Draft (${postMode})\n\n${activeCaption}\n\n[คอมเมนต์แรก CTA]\n${draft.firstCommentCta}`)}
            >
              <Send size={14} /> ส่งร่างนี้เข้า Telegram เพื่อตรวจ
            </button>
          </div>
          {savedMsg && <div className="card-soft" style={{ fontSize: 12 }}>{savedMsg}</div>}
        </div>
      )}

      {subtab === 'trading' && (
        <div className="stack-md">
          {!suite && (
            <div className="card-soft" style={{ fontSize: 12.5 }}>
              ยังไม่มีราคาสดและแท่งเทียน XAUUSD ครบ จึงไม่สร้างแผน (ไม่ใช้ราคาค้างหรือตัวเลขสมมติ)
            </div>
          )}
          {suite && (
            <div className="card stack-md">
              <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div className="wrap" style={{ gap: 6, marginBottom: 6 }}>
                    <span className="tag tag-gold mono">{suite.regime}</span>
                    <span className="tag tag-muted mono">SPOT {Number(livePrice || termData?.market?.price).toFixed(2)}</span>
                    <span className="tag tag-muted mono">H1 ATR ${suite.h1_atr}</span>
                    <span className="tag tag-muted mono">ADX {suite.adx_h1 ?? '—'}</span>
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
                  const entryMid = (pb.zone_low + pb.zone_high) / 2;
                  const slDist = Math.max(2, Math.abs(entryMid - pb.sl));
                  const riskUsd = Math.round(baseRiskUsd * pb.risk_mult);
                  const lotEst = Math.max(0.01, +(riskUsd / (slDist * 100)).toFixed(2));
                  return (
                    <div key={pb.code} className="card-soft stack-sm" style={{ padding: 14, borderColor: pb.active_now ? 'var(--gold)' : 'var(--border)' }}>
                      <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                        <div className="wrap" style={{ gap: 5 }}>
                          <span className={`tag ${pb.active_now ? 'tag-gold' : 'tag-muted'} mono`}>{pb.active_now ? '● ACTIVE NOW' : 'STANDBY'}</span>
                          <span className="tag tag-blue mono">{pb.code}</span>
                          <span className={`tag ${pb.side === 'Buy' ? 'tag-green' : 'tag-red'} mono`}>{pb.side.toUpperCase()} · {pb.confirm_mode}</span>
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
                        <div className="card-soft" style={{ padding: '7px 9px' }}><div className="text-muted" style={{ fontSize: 10 }}>Spot Zone</div><strong>{pb.zone_low}–{pb.zone_high}</strong></div>
                        <div className="card-soft" style={{ padding: '7px 9px' }}><div className="text-muted" style={{ fontSize: 10 }}>Stop Loss</div><strong className="text-red">{pb.sl}</strong></div>
                        <div className="card-soft" style={{ padding: '7px 9px' }}><div className="text-muted" style={{ fontSize: 10 }}>TP1 ({pb.rr_tp1}R)</div><strong className="text-green">{pb.tp1}</strong></div>
                        <div className="card-soft" style={{ padding: '7px 9px' }}><div className="text-muted" style={{ fontSize: 10 }}>TP2 / TP3</div><strong className="text-green">{pb.tp2} / {pb.tp3}</strong></div>
                      </div>

                      <div className="wrap" style={{ gap: 8 }}>
                        <button className="btn btn-gold" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => copyText(pb.code, pb.v308_pipe_line)}>
                          <Copy size={12} /> {copiedKey === pb.code ? 'คัดลอกแล้ว' : 'คัดลอกแถว v3.08'}
                        </button>
                        <button className="btn btn-outline" style={{ padding: '6px 12px', fontSize: 12 }} disabled={sending} onClick={() => handlePushPlan(pb)}>
                          <Send size={12} /> ส่งเข้า Trading Bridge v3.08
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {webhookStatus && <div className="card-soft" style={{ fontSize: 12, borderColor: 'var(--gold)' }}>{webhookStatus}</div>}

          <div className="card stack-md">
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Trading Bridge v3.08 &amp; MT5</h2>
              <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>ส่งแผนเข้าท่อ Google Apps Script v3.08 เส้นเดียว (Status=Pending)</p>
            </div>

            {hasMt5 ? (
              <>
                <div className="grid-3 mono" style={{ fontSize: 12 }}>
                  <div className="card-soft"><div className="text-muted" style={{ fontSize: 10 }}>Balance</div><strong>${mt5.balance}</strong></div>
                  <div className="card-soft"><div className="text-muted" style={{ fontSize: 10 }}>Equity</div><strong>${mt5.equity}</strong></div>
                  <div className="card-soft"><div className="text-muted" style={{ fontSize: 10 }}>Floating P/L</div><strong>${mt5.floating_pnl}</strong></div>
                </div>
                <div className="text-muted" style={{ fontSize: 11.5 }}>Heartbeat ล่าสุด {new Date(mt5.last_heartbeat).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}</div>
              </>
            ) : (
              <div className="card-soft text-muted" style={{ fontSize: 12 }}>
                <Activity size={13} /> ยังไม่มี Heartbeat จาก MT5 เข้าระบบคลาวด์
              </div>
            )}

            <div className="wrap" style={{ gap: 8 }}>
              <button className="btn btn-gold" disabled={!suite || sending} onClick={() => handlePushPlan()}>
                <Send size={14} /> ส่งแผน Active เข้า Trading Bridge
              </button>
            </div>

            <div className="card-soft stack-sm">
              <strong style={{ fontSize: 13 }}>สั่งรัน Cloud Automation (Dry-Run)</strong>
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
        </div>
      )}

      {subtab === 'members' && (
        <div className="grid-2">
          <div className="card stack-md">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>เพิ่มบัญชีสมาชิกใหม่</h2>
            <form className="stack-sm" onSubmit={handleCreateMember}>
              <input className="input" type="email" autoComplete="off" placeholder="อีเมล" value={memberForm.email} onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })} required />
              <input className="input" type="password" autoComplete="new-password" placeholder="รหัสผ่านเริ่มต้น (อย่างน้อย 8 ตัว)" minLength={8} value={memberForm.password} onChange={(e) => setMemberForm({ ...memberForm, password: e.target.value })} required />
              <div className="grid-2">
                <input className="input" placeholder="ชื่อที่แสดง" value={memberForm.display_name} onChange={(e) => setMemberForm({ ...memberForm, display_name: e.target.value })} />
                <select className="input" value={memberForm.tier} onChange={(e) => setMemberForm({ ...memberForm, tier: e.target.value })}>
                  <option value="free">Member (Free)</option>
                  <option value="pro">Member (Pro)</option>
                </select>
              </div>
              <button className="btn btn-gold" type="submit">สร้างบัญชีสมาชิก</button>
              {memberMsg && <div className="card-soft" style={{ fontSize: 12 }}>{memberMsg}</div>}
            </form>
          </div>

          <div className="card stack-md">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>รายชื่อสมาชิก ({members.length})</h2>
            {membersError && <div className="card-soft" style={{ fontSize: 12 }}>{membersError}</div>}
            <div className="stack-sm">
              {members.map((m) => (
                <div key={m.id} className="card-soft row-between" style={{ padding: '8px 10px', flexWrap: 'wrap', gap: 6 }}>
                  <div>
                    <strong>{m.display_name || m.email}</strong> <span className="text-muted mono">{m.email}</span>
                    <div className="text-muted" style={{ fontSize: 11 }}>
                      Role: {m.role} · Tier: {m.tier} · {m.is_active ? 'ใช้งานได้' : 'ถูกระงับ'}{m.email_confirmed ? '' : ' · ยังไม่ยืนยันอีเมล'}
                    </div>
                  </div>
                  {m.role !== 'admin' && (
                    <div className="wrap" style={{ gap: 4 }}>
                      <button className="pill" style={{ fontSize: 11 }} onClick={() => memberAction({ action: 'update', id: m.id, tier: m.tier === 'pro' ? 'free' : 'pro' }, 'เปลี่ยนระดับแล้ว')}>
                        สลับเป็น {m.tier === 'pro' ? 'Free' : 'Pro'}
                      </button>
                      <button className="pill" style={{ fontSize: 11 }} onClick={() => memberAction({ action: 'update', id: m.id, is_active: !m.is_active }, 'อัปเดตสถานะแล้ว')}>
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
          </div>
        </div>
      )}
    </div>
  );
};
