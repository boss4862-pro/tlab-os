import React, { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../api';

interface Props {
  symbol: string;
  timeframe: string;
}

export const McpQuantPage: React.FC<Props> = ({ symbol, timeframe }) => {
  // Exact image_11.png style MCP Connectors Toggle State!
  const [toggles, setToggles] = useState([
    { id: 'tlab-intel', name: 'tlab-intel (TradeOS + CME OI/GEX)', desc: 'กราฟสด, SMC, CME OI/GEX, CFTC COT, ปฏิทินข่าว', on: true },
    { id: 'tlab-calc', name: 'tlab-calc (TradingCalc Deterministic)', desc: 'คำนวณ Lot Size, Kelly, Monte Carlo พร้อม HMAC Signature', on: true },
    { id: 'tlab-backtest', name: 'tlab-backtest (QuanterLab Circuit)', desc: 'แปลงกฎเทรดเป็น Circuit แล้วรัน Backtest บนแท่งเทียนจริง', on: true },
    { id: 'tlab-mt5-guard', name: 'tlab-mt5-guard (MT5 EA Risk Firewall)', desc: 'คุม Daily DD, Anti-Tilt, Prop-Firm และส่งคำสั่งเข้า MT5', on: true },
  ]);

  const [integ, setInteg] = useState<any>(null);
  const [tgToken, setTgToken] = useState('');
  const [tgChat, setTgChat] = useState('');
  const [backendUrl, setBackendUrl] = useState(() => {
    try { return localStorage.getItem('tlab_backend_url') || ''; } catch { return ''; }
  });
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);

  // Quant Lab state
  const [balance, setBalance] = useState(10000);
  const [riskPct, setRiskPct] = useState(1.0);
  const [slPips, setSlPips] = useState(150);
  const [winRate, setWinRate] = useState(58);
  const [rr, setRr] = useState(2.0);
  const [posRes, setPosRes] = useState<any>(null);
  const [kellyRes, setKellyRes] = useState<any>(null);
  const [mcRes, setMcRes] = useState<any>(null);

  // Backtest Circuit state
  const [presetId, setPresetId] = useState('london_sweep_fvg');
  const [customPrompt, setCustomPrompt] = useState('');
  const [btRes, setBtRes] = useState<any>(null);

  const runCalc = async () => {
    const [p, k, m] = await Promise.all([
      apiPost('/api/calc/position', { account_balance: balance, risk_pct: riskPct, sl_pips: slPips, symbol }),
      apiPost('/api/calc/kelly', { win_rate_pct: winRate, reward_risk: rr, risk_pct: riskPct }),
      apiPost('/api/calc/montecarlo', { account_balance: balance, risk_pct: riskPct, win_rate_pct: winRate, reward_risk: rr }),
    ]);
    setPosRes(p);
    setKellyRes(k);
    setMcRes(m);
  };

  const runBacktest = async (pid = presetId, promptStr = customPrompt) => {
    const res = await apiPost('/api/backtest/run', {
      symbol,
      timeframe,
      preset_id: pid,
      custom_prompt: promptStr,
      initial_capital: balance,
      risk_pct: riskPct,
    });
    setBtRes(res);
  };

  useEffect(() => {
    apiGet('/api/integrations').then((r) => {
      setInteg(r);
      setTgChat(r.telegram?.chat_id || '');
    });
    runCalc();
    runBacktest('london_sweep_fvg', '');
  }, [symbol, timeframe]);

  const activeMcpJson = JSON.stringify(
    {
      mcpServers: Object.fromEntries(
        toggles
          .filter((t) => t.on)
          .map((t) => [
            t.id,
            {
              command: 'python3',
              args: ['mcp_server/tlab_mcp_server.py'],
              env: { TLAB_API_BASE: backendUrl || 'http://127.0.0.1:8000', TLAB_DOMAIN: t.id },
            },
          ])
      ),
    },
    null,
    2
  );

  const saveBackendUrl = () => {
    try {
      if (backendUrl.trim()) localStorage.setItem('tlab_backend_url', backendUrl.trim());
      else localStorage.removeItem('tlab_backend_url');
      setMsg('บันทึก Cloud Backend URL เรียบร้อยแล้ว — รีเฟรชหน้าเว็บเพื่อเชื่อม Backend สด');
    } catch {
      // ignore
    }
  };

  const saveTelegram = async () => {
    const res = await apiPost('/api/integrations/save', { telegram_bot_token: tgToken || undefined, telegram_chat_id: tgChat });
    setMsg(res.message);
  };

  const testTelegram = async () => {
    const res = await apiPost('/api/integrations/telegram-test', {});
    setMsg(res.message);
  };

  return (
    <div className="stack-md">
      <div className="section-heading" style={{ marginBottom: 0 }}>
        <h1>MCP Hub, Quant Lab &amp; Strategy Circuit</h1>
        <div className="section-accent-bar" />
        <p>รวมพลัง QuanterLab + TradeOS + TradingCalc ไว้เป็นตัวเชื่อม MCP ของ Trade Like a Boss เอง พร้อม Quant Lab และ Backtester</p>
      </div>

      {msg && <div className="card-soft" style={{ borderColor: 'var(--gold)', fontWeight: 600 }}>{msg}</div>}

      {/* Top Row: Exact image_11.png style Connector Switch Panel + Telegram/MT5/Cloud Backend */}
      <div className="grid-2">
        <div className="card stack-md">
          <div className="row-between">
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>TLaB MCP Connectors (สไตล์ Claude / Cursor)</h2>
              <div className="text-muted" style={{ fontSize: 12 }}>สลับเปิด/ปิดโมดูล MCP เพื่อสร้าง JSON Config เสียบเข้า Claude, Cursor หรือ OpenBot</div>
            </div>
            <button
              className="btn btn-gold btn-sm"
              onClick={() => {
                navigator.clipboard?.writeText(activeMcpJson);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? 'คัดลอกแล้ว ✓' : 'คัดลอก JSON'}
            </button>
          </div>

          <div className="stack-sm">
            {toggles.map((t, idx) => (
              <div key={t.id} className="card-soft row-between">
                <div>
                  <div className="mono" style={{ fontWeight: 800, fontSize: 13 }}>{t.name}</div>
                  <div className="text-muted" style={{ fontSize: 11.5 }}>{t.desc}</div>
                </div>
                <button
                  className="ios-switch"
                  style={{ background: t.on ? '#2563eb' : 'var(--border-strong)' }}
                  onClick={() => {
                    const next = [...toggles];
                    next[idx] = { ...t, on: !t.on };
                    setToggles(next);
                  }}
                  aria-label={t.id}
                >
                  <div className="ios-knob" style={{ transform: `translateX(${t.on ? '20px' : '0px'})` }} />
                </button>
              </div>
            ))}
          </div>

          <pre
            className="mono"
            style={{
              background: 'var(--surface-2)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 12,
              fontSize: 11.5,
              overflowX: 'auto',
              margin: 0,
            }}
          >
            {activeMcpJson}
          </pre>
        </div>

        <div className="stack-md">
          {/* Cloud Backend Switcher + Telegram Bot + MT5 EA */}
          <div className="card stack-sm">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ตัวเชื่อม Cloud Backend &amp; MT5 EA</h2>
            <div className="text-muted" style={{ fontSize: 12 }}>
              หากคุณกด Deploy Backend ขึ้น Render/Railway แล้ว วาง URL ด้านล่างเพื่อเชื่อม SQLite + Swissquote + MT5 EA แบบ Full-Stack
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input mono"
                placeholder="https://tlab-os.onrender.com (เว้นว่างเพื่อใช้โหมดอัตโนมัติ)"
                value={backendUrl}
                onChange={(e) => setBackendUrl(e.target.value)}
              />
              <button className="btn btn-gold btn-sm" onClick={saveBackendUrl}>เชื่อม URL</button>
            </div>
            {integ && (
              <div className="card-soft mono" style={{ fontSize: 11.5 }}>
                <div>MT5 EA File: <strong>mt5_ea/TLaB_OS_Bridge_EA.mq5</strong></div>
                <div>Token: <strong className="text-gold">{integ.mt5_bridge?.token}</strong></div>
              </div>
            )}
          </div>

          <div className="card stack-sm">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ตัวเชื่อม Telegram Bot (tlab-cloud-automation)</h2>
            <div className="grid-2">
              <input className="input mono" type="password" placeholder="TELEGRAM_BOT_TOKEN" value={tgToken} onChange={(e) => setTgToken(e.target.value)} />
              <input className="input mono" placeholder="TELEGRAM_CHAT_ID" value={tgChat} onChange={(e) => setTgChat(e.target.value)} />
            </div>
            <div className="wrap">
              <button className="btn btn-gold btn-sm" onClick={saveTelegram}>บันทึก Telegram</button>
              <button className="btn btn-sm" onClick={testTelegram}>ทดสอบส่งแจ้งเตือนจริง</button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Deterministic Quant Lab + Visual Strategy Circuit Backtester */}
      <div className="grid-2">
        <div className="card stack-md">
          <div className="row-between">
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Quant Lab · TLaB-Calc (Kelly &amp; Monte Carlo)</h2>
              <div className="text-muted" style={{ fontSize: 12 }}>คำนวณ Deterministic 100% พร้อม Signature ยืนยันทุกครั้ง</div>
            </div>
            {posRes && <span className="tag tag-green mono">sig:{posRes.signature}</span>}
          </div>

          <div className="grid-3">
            <div>
              <div className="text-muted" style={{ fontSize: 11 }}>ทุนพอร์ต ($)</div>
              <input className="input mono" type="number" value={balance} onChange={(e) => setBalance(+e.target.value)} />
            </div>
            <div>
              <div className="text-muted" style={{ fontSize: 11 }}>เสี่ยงต่อไม้ (%)</div>
              <input className="input mono" type="number" step="0.1" value={riskPct} onChange={(e) => setRiskPct(+e.target.value)} />
            </div>
            <div>
              <div className="text-muted" style={{ fontSize: 11 }}>SL (Pips)</div>
              <input className="input mono" type="number" value={slPips} onChange={(e) => setSlPips(+e.target.value)} />
            </div>
            <div>
              <div className="text-muted" style={{ fontSize: 11 }}>Win Rate (%)</div>
              <input className="input mono" type="number" value={winRate} onChange={(e) => setWinRate(+e.target.value)} />
            </div>
            <div>
              <div className="text-muted" style={{ fontSize: 11 }}>Reward:Risk (R)</div>
              <input className="input mono" type="number" step="0.1" value={rr} onChange={(e) => setRr(+e.target.value)} />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button className="btn btn-gold" style={{ width: '100%' }} onClick={runCalc}>คำนวณสด</button>
            </div>
          </div>

          {posRes && kellyRes && mcRes && (
            <div className="grid-4 mono">
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 11 }}>Exact Lot</div>
                <strong style={{ fontSize: 18, color: '#d97706' }}>{posRes.recommended_lots}</strong>
              </div>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 11 }}>Half-Kelly</div>
                <strong className="text-green" style={{ fontSize: 16 }}>{kellyRes.half_kelly_pct}%</strong>
              </div>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 11 }}>Median 50 ไม้</div>
                <strong className="text-green" style={{ fontSize: 14 }}>${mcRes.median_final_equity.toLocaleString()}</strong>
              </div>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 11 }}>โอกาสชน DD 10%</div>
                <strong className="text-red" style={{ fontSize: 16 }}>{mcRes.prob_hit_ruin_dd_pct}%</strong>
              </div>
            </div>
          )}
        </div>

        <div className="card stack-md">
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Visual Strategy Circuit Backtester ({symbol} · {timeframe})</h2>
            <div className="text-muted" style={{ fontSize: 12 }}>สไตล์ QuanterLab — พิมพ์กฎเป็นภาษาไทย/อังกฤษ แล้วรันทดสอบจริงเทียบ Buy &amp; Hold</div>
          </div>

          <div className="wrap">
            {[
              { id: 'london_sweep_fvg', l: 'London SSL Sweep + FVG' },
              { id: 'gex_breakout', l: 'Negative GEX Breakout' },
              { id: 'oi_wall_fade', l: 'Positive GEX Wall Fade' },
            ].map((p) => (
              <button
                key={p.id}
                className={`pill ${presetId === p.id && !customPrompt ? 'active' : ''}`}
                onClick={() => {
                  setPresetId(p.id);
                  setCustomPrompt('');
                  runBacktest(p.id, '');
                }}
              >
                {p.l}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder="พิมพ์กฎเอง เช่น: เทรด breakout ทะลุกรอบ เป้า 2.5R"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
            />
            <button className="btn btn-gold" onClick={() => runBacktest(presetId, customPrompt)}>รัน Backtest</button>
          </div>

          {btRes && (
            <>
              <div className="wrap">
                {btRes.circuit.nodes.map((n: any, i: number) => (
                  <React.Fragment key={n.id}>
                    <span className="tag tag-ai">{n.label}</span>
                    {i < btRes.circuit.nodes.length - 1 && <span className="text-muted">→</span>}
                  </React.Fragment>
                ))}
              </div>
              <div className="grid-4 mono">
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>Win Rate</div>
                  <strong className="text-green">{btRes.metrics.win_rate_pct}%</strong>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>Profit Factor</div>
                  <strong>{btRes.metrics.profit_factor}</strong>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>Max DD</div>
                  <strong className="text-red">-{btRes.metrics.max_drawdown_pct}%</strong>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>Return vs B&amp;H</div>
                  <strong className="text-green">+{btRes.metrics.net_return_pct}%</strong>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
