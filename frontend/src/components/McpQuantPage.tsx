import React, { useEffect, useMemo, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../api';
import { getActiveFirewallConfig } from '../cloudFallback';
import { computeInstitutionalQuant } from '../goldQuantPatterns';

interface Props {
  symbol: string;
  timeframe: string;
  termData?: any;
  livePrice?: number;
}

export const McpQuantPage: React.FC<Props> = ({ symbol, timeframe, termData, livePrice }) => {
  const [toggles, setToggles] = useState([
    { id: 'tlab-intel', name: 'tlab-intel (Live XAU + CME OI/GEX + COT)', desc: 'กราฟสด, SMC, CME OI/GEX, CFTC COT, ปฏิทินข่าว', on: true },
    { id: 'tlab-calc', name: 'tlab-calc (Deterministic Math)', desc: 'คำนวณ Lot Size, Kelly, Monte Carlo พร้อม HMAC Signature', on: true },
    { id: 'tlab-backtest', name: 'tlab-backtest (Strategy Circuit)', desc: 'แปลงกฎเป็น Circuit แล้วรัน Backtest บนแท่งเทียนจริง', on: true },
    { id: 'tlab-mt5-guard', name: 'tlab-mt5-guard (MT5 Risk Firewall)', desc: 'คุม Daily DD, Anti-Tilt, Prop-Firm และส่งคำสั่งเข้า MT5', on: true },
  ]);

  const [integ, setInteg] = useState<any>(null);
  const [agents, setAgents] = useState<any[]>([]);
  const [tgToken, setTgToken] = useState('');
  const [tgChat, setTgChat] = useState('');
  const [backendUrl, setBackendUrl] = useState(() => {
    try { return localStorage.getItem('tlab_backend_url') || ''; } catch { return ''; }
  });
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);

  // Quant Lab state initialized from Boss's active Firewall config
  const [balance, setBalance] = useState(() => Number(getActiveFirewallConfig().account_balance || 10000));
  const [riskPct, setRiskPct] = useState(() => Number(getActiveFirewallConfig().max_risk_per_trade_pct || 1.0));
  const [slPips, setSlPips] = useState(150);
  const [winRate, setWinRate] = useState(58);
  const [rr, setRr] = useState(2.0);
  const [posRes, setPosRes] = useState<any>(null);
  const [kellyRes, setKellyRes] = useState<any>(null);
  const [mcRes, setMcRes] = useState<any>(null);

  // Backtest Circuit state (REAL bar-by-bar simulation on live candles)
  const [presetId, setPresetId] = useState('london_sweep_fvg');
  const [customPrompt, setCustomPrompt] = useState('');
  const [btRes, setBtRes] = useState<any>(null);
  const [btLoading, setBtLoading] = useState(false);

  // Live 5 Hedge-Fund Quantitative Models on Real Candles
  const spotNow = Number(livePrice || termData?.market?.price || 3640);
  const quantModels = useMemo(
    () => computeInstitutionalQuant(termData?.market?.candles || [], spotNow, balance, riskPct, winRate, rr),
    [termData?.market?.candles, spotNow, balance, riskPct, winRate, rr]
  );

  const runCalc = async (bal = balance, rP = riskPct, sl = slPips, wr = winRate, rRatio = rr) => {
    const [p, k, m] = await Promise.all([
      apiPost('/api/calc/position', { account_balance: bal, risk_pct: rP, sl_pips: sl, symbol }),
      apiPost('/api/calc/kelly', { win_rate_pct: wr, reward_risk: rRatio, risk_pct: rP }),
      apiPost('/api/calc/montecarlo', { account_balance: bal, risk_pct: rP, win_rate_pct: wr, reward_risk: rRatio }),
    ]);
    setPosRes(p);
    setKellyRes(k);
    setMcRes(m);
  };

  const runBacktest = async (pid = presetId, promptStr = customPrompt) => {
    setBtLoading(true);
    try {
      const res = await apiPost('/api/backtest/run', {
        symbol,
        timeframe,
        preset_id: pid,
        custom_prompt: promptStr,
        initial_capital: balance,
        risk_pct: riskPct,
      });
      setBtRes(res);
    } finally {
      setBtLoading(false);
    }
  };

  const loadAgents = () => {
    apiGet('/api/agents').then((r) => setAgents(r?.agents || [])).catch(() => {});
  };

  const deployCurrentCircuit = async () => {
    if (!btRes) return;
    const res = await apiPost('/api/agents/deploy', {
      name: btRes.circuit.name || presetId,
      symbol,
      timeframe,
      nodes: (btRes.circuit.nodes || []).map((n: any) => n.label),
      win_rate: btRes.metrics.win_rate_pct,
      profit_factor: btRes.metrics.profit_factor,
      telegram_enabled: true,
    });
    setMsg(`บันทึก & เปิดเฝ้ากลยุทธ์ "${btRes.circuit.name}" สำเร็จ!${res?.telegram?.ok ? ' (แจ้งเตือนเข้า Telegram แล้ว)' : ''}`);
    loadAgents();
  };

  const removeAgent = async (id: number) => {
    await apiDelete(`/api/agents/${id}`);
    setMsg('ลบกลยุทธ์ที่เฝ้าดูเรียบร้อย');
    loadAgents();
  };

  const syncBacktestToMonteCarlo = () => {
    if (!btRes?.metrics) return;
    const nextWr = Math.max(20, Math.min(90, Math.round(btRes.metrics.win_rate_pct || 55)));
    const nextRr = Number(btRes.metrics.avg_rr || 2.0);
    setWinRate(nextWr);
    setRr(nextRr);
    runCalc(balance, riskPct, slPips, nextWr, nextRr);
    setMsg(`ซิงก์ผล Backtest (WR ${nextWr}% · RR ${nextRr}R) เข้าสู่ Quant Lab & Monte Carlo เรียบร้อย ✓`);
  };

  useEffect(() => {
    apiGet('/api/integrations').then((r) => {
      setInteg(r);
      setTgChat(r.telegram?.chat_id || '');
    });
    loadAgents();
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
      setMsg('บันทึก Backend URL เรียบร้อย — รีเฟรชหน้าเพื่อเชื่อมต่อ');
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

  // Monte Carlo SVG paths
  const renderMcSvg = () => {
    if (!mcRes?.sample_paths?.length) return null;
    const allV = mcRes.sample_paths.flat();
    const minV = Math.min(...allV);
    const maxV = Math.max(...allV);
    return (
      <svg viewBox="0 0 540 130" style={{ width: '100%', height: 130, background: 'var(--surface-2)', borderRadius: 12 }}>
        {mcRes.sample_paths.map((path: number[], idx: number) => {
          const pts = path
            .map((v, i) => {
              const x = 10 + (i / Math.max(1, path.length - 1)) * 520;
              const y = 120 - ((v - minV) / Math.max(1, maxV - minV)) * 104;
              return `${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(' ');
          return <polyline key={idx} fill="none" stroke={path[path.length - 1] >= balance ? '#10b981' : '#ef4444'} strokeOpacity="0.45" strokeWidth="1.4" points={pts} />;
        })}
      </svg>
    );
  };

  // Real Backtest Equity Curve SVG
  const renderBtSvg = () => {
    if (!btRes?.equity_curve?.length) return null;
    const curve = btRes.equity_curve;
    const allV = curve.flatMap((c: any) => [c.strategy_equity, c.buy_hold_equity]);
    const minV = Math.min(...allV);
    const maxV = Math.max(...allV);
    const pts = (k: string) =>
      curve
        .map((c: any, i: number) => {
          const x = 10 + (i / Math.max(1, curve.length - 1)) * 540;
          const y = 124 - ((c[k] - minV) / Math.max(1, maxV - minV)) * 108;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    return (
      <svg viewBox="0 0 560 136" style={{ width: '100%', height: 136, background: 'var(--surface-2)', borderRadius: 12 }}>
        <polyline fill="none" stroke="#94a3b8" strokeDasharray="4 4" strokeWidth="1.5" points={pts('buy_hold_equity')} />
        <polyline fill="none" stroke="#10b981" strokeWidth="2.4" points={pts('strategy_equity')} />
      </svg>
    );
  };

  return (
    <div className="stack-md">
      {msg && <div className="card-soft" style={{ borderColor: 'var(--gold)', fontWeight: 600 }}>{msg}</div>}

      {/* ========================================================= */}
      {/* NEW: 5 HEDGE-FUND QUANTITATIVE MODELS WITH EASY THAI GUIDES */}
      {/* ========================================================= */}
      {quantModels && (
        <div className="card-tint stack-md">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>
                ห้องแล็บ Quant ระดับกองทุนเฮดจ์ฟันด์ ({symbol} · {timeframe} สด)
              </h1>
              <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12.5 }}>
                5 สูตร Quant จริงที่โต๊ะเทรดทองคำต่างประเทศใช้ (Hurst · Z-Score · Parkinson Vol · Risk of Ruin · Autocorrelation) พร้อมคำอธิบายภาษาไทยเข้าใจง่าย
              </p>
            </div>
            <span className="tag tag-gold mono">LIVE QUANT ENGINE</span>
          </div>

          <div className="card-soft" style={{ borderLeft: '4px solid var(--gold)', fontWeight: 700, fontSize: 13 }}>
            {quantModels.overall_regime_th}
          </div>

          <div className="grid-3">
            {quantModels.cards.map((c) => (
              <div key={c.id} className="card stack-sm" style={{ padding: 15 }}>
                <div className="row-between" style={{ gap: 6 }}>
                  <strong className="mono" style={{ fontSize: 13 }}>{c.name_en}</strong>
                  <span className={`tag mono ${c.status_tone === 'green' ? 'tag-green' : c.status_tone === 'red' ? 'tag-red' : c.status_tone === 'blue' ? 'tag-blue' : 'tag-gold'}`} style={{ fontSize: 10 }}>
                    {c.status_label}
                  </span>
                </div>
                <div style={{ fontWeight: 800, fontSize: 22 }} className="mono">{c.value_display}</div>
                <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>{c.name_th}</div>
                <div className="card-soft stack-sm" style={{ gap: 5, fontSize: 11.5 }}>
                  <div><strong className="text-gold">คืออะไร:</strong> {c.what_it_is_th}</div>
                  <div><strong>ตอนนี้แปลว่า:</strong> {c.live_reading_th}</div>
                  <div className="text-green"><strong>วิธีใช้เทรดจริง:</strong> {c.how_to_trade_th}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top Row: Deterministic Quant Lab + Real Bar-by-Bar Strategy Circuit Backtester */}
      <div className="grid-2">
        <div className="card stack-md">
          <div className="row-between">
            <div>
              <h1 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Quant Lab · TLaB-Calc (Lot, Kelly &amp; Monte Carlo)</h1>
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
              <div className="text-muted" style={{ fontSize: 11 }}>SL (Pips · {symbol})</div>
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
              <button className="btn btn-gold" style={{ width: '100%' }} onClick={() => runCalc()}>คำนวณสด</button>
            </div>
          </div>

          {posRes && kellyRes && mcRes && (
            <>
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
              {renderMcSvg()}
            </>
          )}
        </div>

        {/* Real Bar-by-Bar Strategy Circuit Backtester */}
        <div className="card stack-md">
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Strategy Circuit Backtester ({symbol} · {timeframe} จริง)</h2>
            <div className="text-muted" style={{ fontSize: 12 }}>รันจำลองทีละแท่งบนข้อมูลแท่งเทียนจริง 200 แท่ง (รองรับกฎ EMA 9/21, RSI 30/70, SL 1.5ATR, TP 2.5R, BUY ONLY)</div>
          </div>

          <div className="wrap">
            {[
              { id: 'london_sweep_fvg', l: 'PB_M15: Asia Sweep + FVG' },
              { id: 'gex_breakout', l: 'PB_SWITCH: Breakout Phase 2' },
              { id: 'oi_wall_fade', l: 'PB_RANGE: OI Wall Pinbar Fade' },
            ].map((p) => (
              <button
                key={p.id}
                className={`pill ${presetId === p.id && !customPrompt ? 'active' : ''}`}
                onClick={() => { setPresetId(p.id); setCustomPrompt(''); runBacktest(p.id, ''); }}
              >
                {p.l}
              </button>
            ))}
            <button
              className="pill"
              onClick={() => { setCustomPrompt('PB_TREND EMA 9/21 SL 1.3ATR 2.2R'); runBacktest('london_sweep_fvg', 'PB_TREND EMA 9/21 SL 1.3ATR 2.2R'); }}
            >
              PB_TREND: EMA 9/21 (2.2R)
            </button>
            <button
              className="pill"
              onClick={() => { setCustomPrompt('PB_RECLAIM fade RSI 30/70 2.5R'); runBacktest('oi_wall_fade', 'PB_RECLAIM fade RSI 30/70 2.5R'); }}
            >
              PB_RECLAIM: RSI 30/70 (2.5R)
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder="พิมพ์กฎเอง เช่น: breakout SL 1.4ATR เป้า 2.5R BUY ONLY หรือ fade RSI 30/70 2R"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
            />
            <button className="btn btn-gold" onClick={() => runBacktest(presetId, customPrompt)} disabled={btLoading}>
              {btLoading ? 'กำลังรัน...' : 'รันจริง'}
            </button>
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
                  <div className="text-muted" style={{ fontSize: 11 }}>Win Rate ({btRes.metrics.total_trades} ไม้)</div>
                  <strong className="text-green">{btRes.metrics.win_rate_pct}%</strong>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>Profit Factor</div>
                  <strong>{btRes.metrics.profit_factor}</strong>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>Max DD / แพ้ติด</div>
                  <strong className="text-red">-{btRes.metrics.max_drawdown_pct}% ({btRes.metrics.max_consecutive_losses ?? 0}L)</strong>
                </div>
                <div className="card-soft">
                  <div className="text-muted" style={{ fontSize: 11 }}>Return / EV</div>
                  <strong className={btRes.metrics.net_return_pct >= 0 ? 'text-green' : 'text-red'}>
                    {btRes.metrics.net_return_pct >= 0 ? '+' : ''}{btRes.metrics.net_return_pct}% ({btRes.metrics.expectancy_r ?? 0}R)
                  </strong>
                </div>
              </div>
              {renderBtSvg()}
              <div className="wrap" style={{ gap: 8 }}>
                <button className="pill active" onClick={syncBacktestToMonteCarlo}>
                  ซิงก์ WR/RR ไปคำนวณ Monte Carlo
                </button>
                <button className="btn btn-gold btn-sm" onClick={deployCurrentCircuit}>
                  บันทึก &amp; เฝ้ากลยุทธ์นี้ (Deploy Agent)
                </button>
              </div>
              {btRes.recent_trades?.length > 0 && (
                <div style={{ maxHeight: 110, overflowY: 'auto', fontSize: 11.5 }} className="mono card-soft stack-sm">
                  {btRes.recent_trades.slice(0, 6).map((t: any, idx: number) => (
                    <div key={idx} className="row-between">
                      <span>{t.time || ''} · <strong className={t.side === 'BUY' ? 'text-green' : 'text-red'}>{t.side}</strong> {t.entry_price} → {t.exit_price}</span>
                      <strong className={t.pnl >= 0 ? 'text-green' : 'text-red'}>{t.pnl >= 0 ? '+' : ''}${t.pnl} ({t.r_multiple}R)</strong>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Active Deployed Strategy Circuits Monitor */}
      {agents.length > 0 && (
        <div className="card stack-sm">
          <div className="row-between">
            <strong style={{ fontSize: 15 }}>กลยุทธ์ที่เปิดเฝ้าดูอยู่ (Deployed Strategy Circuits · {agents.length})</strong>
            <span className="tag tag-green mono">Armed &amp; Monitored</span>
          </div>
          <div className="grid-2">
            {agents.map((ag: any) => (
              <div key={ag.id} className="card-soft row-between mono" style={{ fontSize: 12, gap: 8 }}>
                <div>
                  <strong>{ag.name}</strong> <span className="tag tag-muted">{ag.symbol} {ag.timeframe}</span>
                  <div className="text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                    WR {ag.win_rate}% · PF {ag.profit_factor} · {ag.last_signal || 'Monitoring'}
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => removeAgent(ag.id)} title="ลบกลยุทธ์">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Row: Working Connectors (Telegram Direct, MT5 EA Download, MCP Switches) */}
      <div className="grid-2">
        <div className="card stack-md">
          <div className="row-between">
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>ตัวเชื่อม MCP (Claude / Cursor / OpenBot)</h2>
              <div className="text-muted" style={{ fontSize: 12 }}>สลับเปิด/ปิดโมดูลแล้วคัดลอก JSON ไปวางใช้งานได้ทันที</div>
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

          <pre className="mono" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 12, padding: 12, fontSize: 11.5, overflowX: 'auto', margin: 0 }}>
            {activeMcpJson}
          </pre>
        </div>

        <div className="stack-md">
          {/* Direct Real Telegram Bot Connector (Works on GitHub Pages too!) */}
          <div className="card stack-sm">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ตัวเชื่อม Telegram Bot (ส่งแจ้งเตือนจริงทันที)</h2>
            <div className="text-muted" style={{ fontSize: 12 }}>
              ใส่ Bot Token + Chat ID แล้วกดบันทึก — สามารถกดทดสอบยิงเข้า Telegram มือถือจริงจากหน้าเว็บนี้ได้ทันที
            </div>
            <div className="grid-2">
              <input className="input mono" type="password" placeholder={integ?.telegram?.bot_token_masked || 'TELEGRAM_BOT_TOKEN'} value={tgToken} onChange={(e) => setTgToken(e.target.value)} />
              <input className="input mono" placeholder="TELEGRAM_CHAT_ID" value={tgChat} onChange={(e) => setTgChat(e.target.value)} />
            </div>
            <div className="wrap">
              <button className="btn btn-gold btn-sm" onClick={saveTelegram}>บันทึก Telegram</button>
              <button className="btn btn-sm" onClick={testTelegram}>ทดสอบยิงเข้า Telegram จริง</button>
            </div>
          </div>

          {/* MT5 EA Download + Cloud Backend URL */}
          <div className="card stack-sm">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ตัวเชื่อม MetaTrader 5 EA &amp; Backend Server</h2>
            <div className="wrap">
              <a
                className="btn btn-gold btn-sm"
                href="https://raw.githubusercontent.com/boss4862-pro/tlab-os/main/mt5_ea/TLaB_OS_Bridge_EA.mq5"
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <Download size={14} /> ดาวน์โหลด TLaB_OS_Bridge_EA.mq5
              </a>
              <a
                className="btn btn-sm"
                href="https://raw.githubusercontent.com/boss4862-pro/tlab-os/main/mcp_server/tlab_mcp_server.py"
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <Download size={14} /> ดาวน์โหลด tlab_mcp_server.py
              </a>
            </div>
            <div className="text-muted" style={{ fontSize: 12 }}>
              (ตัวเลือกเสริม) เชื่อม Full-Stack Backend URL จาก Render/Railway เพื่อซิงก์ MT5 EA &amp; SQLite 24/7:
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="input mono" placeholder="https://tlab-os.onrender.com" value={backendUrl} onChange={(e) => setBackendUrl(e.target.value)} />
              <button className="btn btn-sm" onClick={saveBackendUrl}>เชื่อม URL</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
