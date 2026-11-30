import React, { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../api';

export const IntegrationsDeskTab: React.FC = () => {
  const [integ, setInteg] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [tgToken, setTgToken] = useState('');
  const [tgChat, setTgChat] = useState('');
  const [mt5Token, setMt5Token] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const [newPost, setNewPost] = useState({
    author: 'Boss Trader',
    symbol: 'XAUUSD',
    style_tag: 'OI + SMC',
    bias: 'BULLISH',
    title: '',
    body: '',
    entry_zone: '',
    invalidation: '',
    target_zone: '',
  });

  const loadAll = async () => {
    const [i, c] = await Promise.all([apiGet('/api/integrations'), apiGet('/api/community')]);
    setInteg(i);
    setTgChat(i.telegram?.chat_id || '');
    setMt5Token(i.mt5_bridge?.token || '');
    setPosts(c.posts || []);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const saveConnectors = async () => {
    const res = await apiPost('/api/integrations/save', {
      telegram_bot_token: tgToken || undefined,
      telegram_chat_id: tgChat,
      mt5_bridge_token: mt5Token,
    });
    setStatusMsg(res.message);
    await loadAll();
  };

  const testTelegram = async () => {
    const res = await apiPost('/api/integrations/telegram-test', {});
    setStatusMsg(res.message);
  };

  const handlePostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost('/api/community', newPost);
      setNewPost({ ...newPost, title: '', body: '', entry_zone: '', invalidation: '', target_zone: '' });
      setStatusMsg('โพสต์แผนกลยุทธ์ขึ้น Boss Desk เรียบร้อยแล้ว');
      await loadAll();
    } catch (err: any) {
      setStatusMsg(`โพสต์ไม่ผ่าน: ${err.message}`);
    }
  };

  const likePost = async (id: number) => {
    await apiPost(`/api/community/${id}/like`);
    await loadAll();
  };

  if (!integ) {
    return <div className="card text-muted">กำลังโหลดตัวเชื่อมระบบ (MCP, MT5 EA, Telegram) และ Boss Desk...</div>;
  }

  const mcpJson = JSON.stringify(integ.mcp_hub.claude_desktop_config, null, 2);

  return (
    <div className="stack-md">
      {statusMsg && (
        <div className="card-subtle" style={{ borderColor: 'var(--gold)', color: 'var(--gold)', fontWeight: 600 }}>
          {statusMsg}
        </div>
      )}

      {/* Connectors & TLaB MCP Server Hub */}
      <div className="grid-2">
        <div className="card stack-md">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">TLaB MCP Server Hub (Claude / Cursor / OpenBot)</h2>
              <p className="card-desc">รวมทั้ง QuanterLab + TradeOS + TradingCalc + MT5 Firewall ไว้ใน MCP Server ของคุณเอง</p>
            </div>
            <button
              className="btn btn-sm btn-primary"
              onClick={() => {
                navigator.clipboard?.writeText(mcpJson);
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }}
            >
              {copied ? 'คัดลอกแล้ว ✓' : 'คัดลอก MCP JSON'}
            </button>
          </div>

          <pre className="code-block">{mcpJson}</pre>

          <div className="stack-sm">
            {integ.mcp_hub.tools.map((t: any) => (
              <div key={t.name} className="card-subtle row-between" style={{ fontSize: 12 }}>
                <div>
                  <div className="mono" style={{ fontWeight: 700 }}>{t.name}</div>
                  <div className="text-muted">{t.desc}</div>
                </div>
                <span className="badge badge-gold mono">{t.domain}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Telegram & MT5 EA Bridge Connector Config */}
        <div className="stack-md">
          <div className="card stack-md">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">ตัวเชื่อม Telegram Bot (tlab-cloud-automation)</h2>
                <p className="card-desc">ใส่ Bot Token + Chat ID เพื่อส่งแจ้งเตือน Golden Zone, Firewall Lockout และ 24/7 Agent</p>
              </div>
              <span className={`badge ${integ.telegram.configured ? 'badge-green' : 'badge-gold'}`}>
                {integ.telegram.configured ? 'Configured ✓' : 'Ready'}
              </span>
            </div>

            <div className="grid-2">
              <div>
                <label className="field-label">Telegram Bot Token</label>
                <input
                  className="input mono"
                  type="password"
                  placeholder={integ.telegram.bot_token_masked || '123456:ABC-DEF...'}
                  value={tgToken}
                  onChange={(e) => setTgToken(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">Telegram Chat ID</label>
                <input
                  className="input mono"
                  placeholder="-1001234567890"
                  value={tgChat}
                  onChange={(e) => setTgChat(e.target.value)}
                />
              </div>
            </div>

            <div className="wrap-gap">
              <button className="btn btn-primary" onClick={saveConnectors}>บันทึกตัวเชื่อม</button>
              <button className="btn" onClick={testTelegram}>ทดสอบยิงแจ้งเตือนเข้า Telegram จริง</button>
            </div>
          </div>

          <div className="card stack-md">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">ตัวเชื่อม MetaTrader 5 (TLaB_OS_Bridge_EA.mq5)</h2>
                <p className="card-desc">นำไฟล์ EA ไปวางใน MQL5/Experts แล้วเพิ่ม URL ใน Tools → Options → Expert Advisors</p>
              </div>
              <span className="badge badge-blue mono">Closed-Loop EA</span>
            </div>

            <div className="stack-sm mono" style={{ fontSize: 12 }}>
              <div className="card-subtle">
                <div className="text-muted">EA Source Path</div>
                <div>{integ.mt5_bridge.ea_file}</div>
              </div>
              <div className="card-subtle">
                <div className="text-muted">Heartbeat &amp; Plan Polling Endpoint</div>
                <div className="text-gold">{integ.mt5_bridge.endpoint_heartbeat}</div>
              </div>
              <div>
                <label className="field-label">MT5 Bridge Secret Token</label>
                <input className="input mono" value={mt5Token} onChange={(e) => setMt5Token(e.target.value)} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Curated Boss Desk Strategy Community Board (Anti-Spam Moderated!) */}
      <div className="card stack-md">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">Boss Desk — บอร์ดกลยุทธ์และแผนเทรด (Curated + Anti-Spam)</h2>
            <p className="card-desc">ปิดจุดบอดบอร์ดร้างและโพสต์ขยะ: บังคับกรอกโซนเข้า/Invalidation/เป้าชัดเจน</p>
          </div>
        </div>

        <div className="grid-2">
          <div className="stack-sm">
            {posts.map((p) => (
              <div key={p.id} className="card-subtle stack-sm">
                <div className="row-between">
                  <div className="wrap-gap">
                    <strong>{p.author}</strong>
                    <span className="badge badge-gold">{p.role_badge}</span>
                    <span className="badge badge-muted mono">{p.symbol}</span>
                    <span className={`badge ${p.bias === 'BULLISH' ? 'badge-green' : p.bias === 'BEARISH' ? 'badge-red' : 'badge-blue'}`}>{p.bias}</span>
                  </div>
                  <button className="btn btn-sm" onClick={() => likePost(p.id)}>👍 เยี่ยม ({p.likes})</button>
                </div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{p.title}</div>
                <p style={{ margin: 0, fontSize: 13 }} className="text-muted">{p.body}</p>
                {(p.entry_zone || p.invalidation || p.target_zone) && (
                  <div className="wrap-gap mono" style={{ fontSize: 12 }}>
                    {p.entry_zone && <span className="badge badge-green">เข้า: {p.entry_zone}</span>}
                    {p.invalidation && <span className="badge badge-red">SL: {p.invalidation}</span>}
                    {p.target_zone && <span className="badge badge-gold">เป้า: {p.target_zone}</span>}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={handlePostSubmit} className="card-subtle stack-sm">
            <strong style={{ fontSize: 14 }}>แชร์แผนเทรดใหม่ลง Boss Desk</strong>
            <div className="grid-3">
              <div>
                <label className="field-label">ชื่อผู้โพสต์</label>
                <input className="input" value={newPost.author} onChange={(e) => setNewPost({ ...newPost, author: e.target.value })} />
              </div>
              <div>
                <label className="field-label">สินทรัพย์</label>
                <select className="select" value={newPost.symbol} onChange={(e) => setNewPost({ ...newPost, symbol: e.target.value })}>
                  <option>XAUUSD</option><option>EURUSD</option><option>USDJPY</option><option>BTCUSD</option>
                </select>
              </div>
              <div>
                <label className="field-label">มุมมอง</label>
                <select className="select" value={newPost.bias} onChange={(e) => setNewPost({ ...newPost, bias: e.target.value })}>
                  <option>BULLISH</option><option>BEARISH</option><option>NEUTRAL</option>
                </select>
              </div>
            </div>
            <div>
              <label className="field-label">หัวข้อแผนเทรด</label>
              <input className="input" required placeholder="เช่น XAUUSD รอ Sweep SSL แล้ว Buy ที่ Put Wall" value={newPost.title} onChange={(e) => setNewPost({ ...newPost, title: e.target.value })} />
            </div>
            <div>
              <label className="field-label">เหตุผลและรายละเอียด</label>
              <textarea className="textarea" rows={3} required placeholder="อธิบายโครงสร้าง SMC + CME OI/GEX + แผนคุมความเสี่ยง..." value={newPost.body} onChange={(e) => setNewPost({ ...newPost, body: e.target.value })} />
            </div>
            <div className="grid-3">
              <input className="input" placeholder="โซนเข้า (Entry)" value={newPost.entry_zone} onChange={(e) => setNewPost({ ...newPost, entry_zone: e.target.value })} />
              <input className="input" placeholder="จุดยอมแพ้ (SL)" value={newPost.invalidation} onChange={(e) => setNewPost({ ...newPost, invalidation: e.target.value })} />
              <input className="input" placeholder="เป้าหมาย (TP)" value={newPost.target_zone} onChange={(e) => setNewPost({ ...newPost, target_zone: e.target.value })} />
            </div>
            <button type="submit" className="btn btn-primary">โพสต์แผนกลยุทธ์</button>
          </form>
        </div>
      </div>
    </div>
  );
};
