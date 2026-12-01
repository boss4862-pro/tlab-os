import React, { useMemo, useState } from 'react';
import { ExternalLink, Play, Send, ShieldCheck } from 'lucide-react';
import { apiPost } from '../api';
import { getEcosystemConfig, saveEcosystemConfig } from '../cloudFallback';
import {
  buildTlabV308Strategies,
  dispatchTlabCloudWorkflow,
  generateTlabCompliancePost,
  pushPlanToAppsScript,
} from '../tlabStrategies';

interface Props {
  termData: any;
  livePrice?: number;
  liveQuote?: any;
}

const TLAB_MCP_STACK = [
  { name: 'tlab-os-mcp (8 Tools)', scope: 'Spot / OI-GEX / tlab-calc / Backtest / Firewall', mode: 'Cloud + Local', status: 'พร้อมใช้' },
  { name: 'xaudaily', scope: 'ราคา/สรุปทองคำสด (Read-Only)', mode: 'Cloud + Local', status: 'พร้อมใช้' },
  { name: 'mt5-readonly', scope: 'ราคา/ดีล/โพสิชัน MT5 Hardened Read-Only', mode: 'BOSSPC / VPS', status: 'พร้อมใช้เมื่อเปิด MT5' },
  { name: 'tradingview', scope: 'กราฟ/อินดิเคเตอร์ (Analysis Read-Only)', mode: 'BOSSPC :9222', status: 'เชื่อมผ่าน Debug Port' },
  { name: 'google-sheets-local', scope: 'อ่าน/เขียนคิว Queue & TextQueue (Pending)', mode: 'OAuth / Apps Script', status: 'เชื่อมผ่าน Apps Script' },
  { name: 'elevenlabs', scope: 'เสียงโคลนบอส zgrWaMHQDIHW1VwQyNAC (eleven_v4)', mode: 'Cloud + Local', status: 'ลงทะเบียนแล้ว' },
  { name: 'hyperframes + motion', scope: 'เรนเดอร์คลิป 9:16 Institutional Glass v6.1', mode: 'Local / Cloud', status: 'ลงทะเบียนแล้ว' },
  { name: 'fred + line-bot + youtube-studio', scope: 'ข้อมูลมหภาค + สถิติ LINE OA / YouTube', mode: 'Cloud + Local', status: 'พร้อมต่อ API Key' },
];

export const TlabEcosystemHub: React.FC<Props> = ({ termData, livePrice, liveQuote }) => {
  const [cfg, setCfg] = useState(() => getEcosystemConfig());
  const [tgToken, setTgToken] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  // Compliance Post Studio
  const [postMode, setPostMode] = useState<'morning_post' | 'boss_brief_script' | 'post_news_wrap'>('morning_post');
  const [copiedKey, setCopiedKey] = useState('');

  // Cloud Actions Dispatch
  const [cloudStatus, setCloudStatus] = useState('');
  const [cloudBusy, setCloudBusy] = useState(false);

  // Apps Script v3.08 Webhook test/push
  const [webhookStatus, setWebhookStatus] = useState('');

  const suite = useMemo(() => buildTlabV308Strategies(termData, livePrice, liveQuote), [termData, livePrice, liveQuote]);
  const draft = useMemo(
    () => generateTlabCompliancePost(postMode, termData, livePrice, liveQuote),
    [postMode, termData, livePrice, liveQuote]
  );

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

  const handleSaveEcosystem = async () => {
    saveEcosystemConfig(cfg);
    if (tgToken.trim() || cfg.telegram_chat_id.trim()) {
      await apiPost('/api/integrations/save', {
        telegram_bot_token: tgToken.trim() || undefined,
        telegram_chat_id: cfg.telegram_chat_id.trim(),
      });
    }
    setSavedMsg('บันทึกการเชื่อมต่อทั้งหมดลงเบราว์เซอร์ (Zero-Secret Local Vault) เรียบร้อยแล้ว ✓');
    setTimeout(() => setSavedMsg(''), 3500);
  };

  const handleSendDraftTelegram = async () => {
    setSavedMsg('กำลังส่งร่างโพสต์เข้า Telegram...');
    const res = await apiPost('/api/integrations/telegram-test', {
      message: `📝 <b>TLaB Compliance Draft (${postMode})</b>\n\n${draft.mainCaption}\n\n<b>[คอมเมนต์แรก คอลัมน์ O/M]:</b>\n${draft.firstCommentCta}`,
    });
    setSavedMsg(res?.message || 'ส่งเข้า Telegram แล้ว');
    setTimeout(() => setSavedMsg(''), 4000);
  };

  const handlePushTopPlan = async () => {
    const activePb = suite?.playbooks.find((p) => p.active_now) || suite?.playbooks[0];
    if (!activePb) return;
    setWebhookStatus('กำลังส่งแผน v3.08 เข้า Apps Script (Status=Pending)...');
    const res = await pushPlanToAppsScript(activePb.v308_pipe_line, {
      playbook: activePb.code,
      regime: suite?.regime,
      spot_price: livePrice || termData?.market?.price,
    });
    setWebhookStatus(res.message);
  };

  const handleCloudDispatch = async (
    task: 'verify_cloud' | 'morning_analysis_dry' | 'morning_newsbrief_dry' | 'trend_radar' | 'weekly_retro'
  ) => {
    setCloudBusy(true);
    setCloudStatus(`กำลังสั่งรัน ${task} (dry_run=true) บน tlab-cloud-automation...`);
    try {
      const res = await dispatchTlabCloudWorkflow(task, true);
      setCloudStatus(res.message);
    } finally {
      setCloudBusy(false);
    }
  };

  const thaiGold = liveQuote?.thai_gold ?? termData?.global_macro?.thai_gold;

  return (
    <div className="stack-md">
      <div className="section-heading" style={{ marginBottom: 0 }}>
        <h1>Trade Like a Boss — Unified Command &amp; Content Studio</h1>
        <div className="section-accent-bar" />
        <p>
          ศูนย์รวมเชื่อมทุกระบบของบอส: MT5 EA Bridge v3.08 (Apps Script) · Telegram @tlab_boss_alert_bot · GitHub Cloud Automation (00–08) · Google Sheets/Drive · Compliance Post Studio
        </p>
      </div>

      {/* Quick-Jump Real TLaB Workspaces Bar */}
      <div className="card stack-sm">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <strong>ลิงก์ตรงระบบจริงของ Trade Like a Boss (เปิดทำงานทันที)</strong>
          {thaiGold && (
            <span className="tag tag-gold mono">
              ทองแท่งไทย 96.5%: รับซื้อ {thaiGold.bar_buy} / ขายออก {thaiGold.bar_sell} บ. ({thaiGold.update_time})
            </span>
          )}
        </div>
        <div className="wrap" style={{ gap: 8 }}>
          <a
            className="pill active"
            href="https://docs.google.com/spreadsheets/d/1pPynBy4bb_IBfgxEfVXqUZlB1R-fz5jFOZPBr-FkktQ/edit"
            target="_blank"
            rel="noreferrer"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={13} /> ชีตคิวโพสต์ FB Auto-Post (Queue/TextQueue)
          </a>
          <a
            className="pill"
            href="https://docs.google.com/spreadsheets/d/1k3xfiKKd1N3Fg96ZaQdtG2c9YU96uUkB1-FekYkrKVQ/edit"
            target="_blank"
            rel="noreferrer"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={13} /> ชีต TLAB สถานะคลิป
          </a>
          <a
            className="pill"
            href="https://drive.google.com/drive/folders/1TvHjfhPEH5my2fCu5dbvvIGtNLf8yUVy"
            target="_blank"
            rel="noreferrer"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={13} /> Google Drive: TLAB Videos
          </a>
          <a
            className="pill"
            href="https://github.com/boss4862-pro/tlab-cloud-automation/actions"
            target="_blank"
            rel="noreferrer"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={13} /> GitHub Cloud Actions (00–08)
          </a>
          <a
            className="pill"
            href="https://lin.ee/S8m3XSx"
            target="_blank"
            rel="noreferrer"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={13} /> LINE OA บอส (lin.ee/S8m3XSx)
          </a>
        </div>
      </div>

      {/* Main 2-Column Workspace: Compliance Content Studio + Unified Connectors */}
      <div className="grid-2">
        {/* Col 1: GEMINI.md Compliance-Safe Content Studio */}
        <div className="card stack-md">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Compliance-Safe Content Studio (กฎ GEMINI.md)</h2>
              <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                ดึงราคา Spot สด + Basis จริง + ทองไทยสมาคมฯ + กำแพง OI มาสร้างโพสต์/บทพากย์ทันที
              </p>
            </div>
            <span className={`tag ${draft.compliant ? 'tag-green' : 'tag-red'} mono`}>
              <ShieldCheck size={13} /> {draft.compliant ? 'Compliance 100% (0 คำต้องห้าม)' : `พบคำต้องห้าม: ${draft.violations.join(', ')}`}
            </span>
          </div>

          <div className="wrap" style={{ gap: 6 }}>
            <button className={`pill ${postMode === 'morning_post' ? 'active' : ''}`} onClick={() => setPostMode('morning_post')}>
              โพสต์วิเคราะห์เช้า (07:50 น.)
            </button>
            <button className={`pill ${postMode === 'boss_brief_script' ? 'active' : ''}`} onClick={() => setPostMode('boss_brief_script')}>
              บทพากย์ BOSS BRIEF ([fast] 09:10 น.)
            </button>
            <button className={`pill ${postMode === 'post_news_wrap' ? 'active' : ''}`} onClick={() => setPostMode('post_news_wrap')}>
              สรุปหลังข่าวสหรัฐฯ (21:15 น.)
            </button>
          </div>

          <div>
            <div className="row-between" style={{ marginBottom: 4, fontSize: 12 }}>
              <strong>แคปชันหลัก / บทพากย์ (คอลัมน์ C · ปลอด TMGM / เปิดพอร์ต / การันตี)</strong>
              <button className="pill active" style={{ fontSize: 11 }} onClick={() => copyText('main', draft.mainCaption)}>
                {copiedKey === 'main' ? 'คัดลอกแล้ว ✓' : 'คัดลอกแคปชัน'}
              </button>
            </div>
            <textarea
              className="input"
              readOnly
              rows={13}
              value={draft.mainCaption}
              style={{ fontFamily: 'inherit', fontSize: 12.5, lineHeight: 1.55 }}
            />
          </div>

          <div className="card-soft stack-sm" style={{ gap: 6 }}>
            <div className="row-between" style={{ fontSize: 12 }}>
              <strong>คอมเมนต์แรก CTA (ใส่คอลัมน์ O แท็บ Queue / คอลัมน์ M แท็บ TextQueue)</strong>
              <button className="pill" style={{ fontSize: 11 }} onClick={() => copyText('cta', draft.firstCommentCta)}>
                {copiedKey === 'cta' ? 'คัดลอกแล้ว ✓' : 'คัดลอก CTA'}
              </button>
            </div>
            <div style={{ fontSize: 12.5 }}>{draft.firstCommentCta}</div>
          </div>

          <div className="wrap" style={{ gap: 8 }}>
            <button className="btn btn-gold" onClick={handleSendDraftTelegram}>
              <Send size={14} /> ส่งร่างนี้เข้า Telegram บอสตรวจ (1-Tap)
            </button>
            <span className="text-muted" style={{ fontSize: 11.5 }}>
              Voice ID ล็อก: <code className="mono">zgrWaMHQDIHW1VwQyNAC</code> (eleven_v4) · ล็อกสถานะ Pending เสมอ
            </span>
          </div>
        </div>

        {/* Col 2: Unified Bridge Config (Apps Script v3.08 + Telegram + GitHub Cloud Dispatch) */}
        <div className="card stack-md">
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>ตัวเชื่อมทุกระบบของบอส (Zero-Secret Local Vault)</h2>
            <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
              เก็บคีย์และ URL เฉพาะในเครื่อง/เบราว์เซอร์ของคุณเท่านั้น (ไม่มีวันเขียนลง GitHub)
            </p>
          </div>

          <div className="stack-sm">
            <div>
              <label className="text-muted" style={{ fontSize: 11.5 }}>1. Google Apps Script Web App URL (สำหรับ MT5 EA Bridge v3.08)</label>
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
                <input
                  className="input mono"
                  type="password"
                  placeholder="Webhook Secret ของ v3.08"
                  value={cfg.webhook_secret}
                  onChange={(e) => setCfg({ ...cfg, webhook_secret: e.target.value })}
                />
              </div>
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>Telegram Chat ID (@tlab_boss_alert_bot)</label>
                <input
                  className="input mono"
                  value={cfg.telegram_chat_id}
                  onChange={(e) => setCfg({ ...cfg, telegram_chat_id: e.target.value })}
                />
              </div>
            </div>
            <div className="grid-2">
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>Telegram Bot Token (ใส่เมื่อต้องการยิงตรง)</label>
                <input
                  className="input mono"
                  type="password"
                  placeholder="123456:ABC-DEF..."
                  value={tgToken}
                  onChange={(e) => setTgToken(e.target.value)}
                />
              </div>
              <div>
                <label className="text-muted" style={{ fontSize: 11.5 }}>GitHub PAT (TLAB_CLOUD_PAT สั่ง Actions 00–08)</label>
                <input
                  className="input mono"
                  type="password"
                  placeholder="github_pat_..."
                  value={cfg.github_pat}
                  onChange={(e) => setCfg({ ...cfg, github_pat: e.target.value })}
                />
              </div>
            </div>

            <div className="wrap" style={{ gap: 8 }}>
              <button className="btn btn-gold" onClick={handleSaveEcosystem}>
                บันทึกตัวเชื่อมทั้งหมด
              </button>
              <button className="pill active" onClick={handlePushTopPlan}>
                ส่งแผน Active v3.08 เข้า Apps Script (Pending)
              </button>
            </div>

            {savedMsg && <div className="card-soft" style={{ fontSize: 12, borderColor: 'var(--green)', fontWeight: 600 }}>{savedMsg}</div>}
            {webhookStatus && <div className="card-soft" style={{ fontSize: 12, borderColor: 'var(--gold)', fontWeight: 600 }}>{webhookStatus}</div>}
          </div>

          {/* GitHub Cloud Runner 00-08 Dispatch */}
          <div className="card-soft stack-sm">
            <div className="row-between">
              <strong style={{ fontSize: 13 }}>สั่งรัน GitHub Cloud Automation (tlab-cloud-automation)</strong>
              <span className="tag tag-ai mono">dry_run=true (Safe)</span>
            </div>
            <div className="wrap" style={{ gap: 6 }}>
              {[
                { id: 'verify_cloud', label: '00 Verify Cloud' },
                { id: 'morning_analysis_dry', label: '01 Morning Analysis' },
                { id: 'morning_newsbrief_dry', label: '02 BOSS BRIEF Video' },
                { id: 'trend_radar', label: '07 Trend & Competitor' },
                { id: 'weekly_retro', label: '06 Weekly Retro' },
              ].map((w) => (
                <button
                  key={w.id}
                  className="pill"
                  disabled={cloudBusy}
                  onClick={() => handleCloudDispatch(w.id as any)}
                >
                  <Play size={11} /> {w.label}
                </button>
              ))}
            </div>
            {cloudStatus && <div className="mono" style={{ fontSize: 11.5, color: 'var(--fg)' }}>{cloudStatus}</div>}
          </div>

          {/* 14-MCP Ecosystem Overview */}
          <div className="stack-sm">
            <strong style={{ fontSize: 13 }}>แผนที่ตัวเชื่อม MCP ครบชุดของ Trade Like a Boss (Antigravity + OpenBot)</strong>
            <div className="grid-2" style={{ gap: 6 }}>
              {TLAB_MCP_STACK.map((m) => (
                <div key={m.name} className="card-soft" style={{ padding: '8px 10px', fontSize: 11.5 }}>
                  <div className="row-between" style={{ marginBottom: 2 }}>
                    <strong className="mono">{m.name}</strong>
                    <span className="tag tag-muted" style={{ fontSize: 10 }}>{m.status}</span>
                  </div>
                  <div className="text-muted">{m.scope}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
