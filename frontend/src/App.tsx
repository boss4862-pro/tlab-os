import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Cpu,
  Globe,
  Moon,
  RefreshCw,
  ShieldAlert,
  Sun,
  Terminal,
  Zap,
} from 'lucide-react';
import { apiGet, apiPost, connectLiveQuotes } from './api';
import { TradingChart } from './components/TradingChart';
import { MacroTab } from './components/MacroTab';
import { FirewallJournalTab } from './components/FirewallJournalTab';
import { QuantBacktestTab } from './components/QuantBacktestTab';
import { IntegrationsDeskTab } from './components/IntegrationsDeskTab';

type TabKey = 'terminal' | 'structure' | 'macro' | 'firewall' | 'quant' | 'hub';

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [activeTab, setActiveTab] = useState<TabKey>('terminal');
  const [symbol, setSymbol] = useState('XAUUSD');
  const [timeframe, setTimeframe] = useState('M15');
  const [expiryMode, setExpiryMode] = useState('all');

  const [quotes, setQuotes] = useState<Record<string, any>>({});
  const [termData, setTermData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [simTilt, setSimTilt] = useState(false);
  const [queueResp, setQueueResp] = useState<any>(null);
  const [patFilter, setPatFilter] = useState<'all' | 'live' | 'reversal' | 'continuation' | 'ev'>('all');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    apiGet('/api/quotes').then(setQuotes).catch(() => {});
    const disconnect = connectLiveQuotes((q) => setQuotes(q));
    return disconnect;
  }, []);

  const loadTerminal = async (sym = symbol, tf = timeframe, exp = expiryMode) => {
    setLoading(true);
    setQueueResp(null);
    try {
      const res = await apiGet(`/api/terminal?symbol=${sym}&timeframe=${tf}&expiry_mode=${exp}`);
      setTermData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTerminal(symbol, timeframe, expiryMode);
  }, [symbol, timeframe, expiryMode]);

  const handleQueueMt5 = async () => {
    if (!termData?.smc?.boss_plan) return;
    const plan = termData.smc.boss_plan;
    const res = await apiPost('/api/mt5/queue-plan', {
      symbol,
      order_type: plan.side,
      entry_price: plan.entry_price,
      sl_price: plan.sl_price,
      tp1_price: plan.tp1_price,
      tp2_price: plan.tp2_price,
      lots: plan.sizing.recommended_lots,
      risk_usd: plan.sizing.actual_risk_usd,
      confluence_score: termData.smc.confluence.score,
      simulate_tilt: simTilt,
      notify_telegram: true,
    });
    setQueueResp(res);
  };

  const gateClass = (gate: string) =>
    gate === 'GO' ? 'badge-green' : gate === 'WAIT' ? 'badge-gold' : 'badge-red';

  const patterns = termData?.smc?.patterns?.items || [];
  const filteredPatterns = patterns.filter((p: any) => {
    if (patFilter === 'live') return p.detected_now;
    if (patFilter === 'reversal') return p.category === 'reversal';
    if (patFilter === 'continuation') return p.category === 'continuation';
    if (patFilter === 'ev') return p.expected_value_r >= 0.6;
    return true;
  });

  return (
    <div className="app-shell">
      {/* Top Institutional Navigation & Live WebSocket Ticker */}
      <header className="topbar">
        <div className="topbar-row">
          <div className="brand">
            <div className="brand-mark">TL</div>
            <div>
              <h1>
                <span>TRADE LIKE A BOSS · TLaB OS</span>
                <span className="badge badge-gold">Institutional Decision &amp; Risk OS</span>
              </h1>
              <div className="brand-sub">
                Live Swissquote/OKX + CFTC COT + ForexFactory + CME OI/GEX + MT5 EA Firewall + MCP Hub
              </div>
            </div>
          </div>

          <div className="ticker-strip">
            {['XAUUSD', 'EURUSD', 'USDJPY', 'BTCUSD'].map((sym) => {
              const q = quotes[sym];
              const digits = sym === 'EURUSD' ? 5 : sym === 'USDJPY' ? 3 : 2;
              return (
                <button
                  key={sym}
                  className={`ticker-pill mono ${symbol === sym ? 'active' : ''}`}
                  onClick={() => setSymbol(sym)}
                >
                  <span style={{ fontWeight: 700 }}>{sym === 'XAUUSD' ? 'XAUUSD ทอง' : sym}</span>
                  <span>{q ? Number(q.price).toFixed(digits) : '—'}</span>
                </button>
              );
            })}
            <button className="btn btn-sm" onClick={() => loadTerminal()} title="รีเฟรชข้อมูลสด">
              <RefreshCw size={14} />
            </button>
            <button
              className="btn btn-sm"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title="สลับโหมดสี"
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="TLaB OS Modules">
          <button className={`nav-btn ${activeTab === 'terminal' ? 'active' : ''}`} onClick={() => setActiveTab('terminal')}>
            <Terminal size={15} /> Command + CME OI/GEX
          </button>
          <button className={`nav-btn ${activeTab === 'structure' ? 'active' : ''}`} onClick={() => setActiveTab('structure')}>
            <BarChart3 size={15} /> Structure, MSS &amp; 25 EV Patterns
          </button>
          <button className={`nav-btn ${activeTab === 'macro' ? 'active' : ''}`} onClick={() => setActiveTab('macro')}>
            <Globe size={15} /> Macro, Clock &amp; Post-News
          </button>
          <button className={`nav-btn ${activeTab === 'firewall' ? 'active' : ''}`} onClick={() => setActiveTab('firewall')}>
            <ShieldAlert size={15} /> MT5 Firewall, Prop &amp; Journal
          </button>
          <button className={`nav-btn ${activeTab === 'quant' ? 'active' : ''}`} onClick={() => setActiveTab('quant')}>
            <Zap size={15} /> Quant Lab &amp; Backtest Circuit
          </button>
          <button className={`nav-btn ${activeTab === 'hub' ? 'active' : ''}`} onClick={() => setActiveTab('hub')}>
            <Cpu size={15} /> Boss Desk &amp; Connectors / MCP
          </button>
        </nav>
      </header>

      {/* ========================================================= */}
      {/* TAB 1: BOSS COMMAND + TRADINGVIEW CHART + CME OI/GEX      */}
      {/* ========================================================= */}
      {activeTab === 'terminal' && (
        <div className="stack-md">
          {loading && !termData ? (
            <div className="card text-muted">กำลังดึงข้อมูลตลาดสด Swissquote / OKX / CFTC COT / ForexFactory และคำนวณ CME OI/GEX...</div>
          ) : termData ? (
            <>
              {/* Boss Confluence Gate Banner */}
              <div className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14, alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div
                    className="card-subtle mono"
                    style={{ width: 72, height: 72, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                  >
                    <span className="text-gold" style={{ fontSize: 24, fontWeight: 800, lineHeight: 1 }}>{termData.smc.confluence.score}</span>
                    <span className="text-muted" style={{ fontSize: 11 }}>/100</span>
                  </div>
                  <div>
                    <div className="wrap-gap" style={{ marginBottom: 4 }}>
                      <span className={`badge ${gateClass(termData.smc.confluence.gate)}`}>
                        BOSS GATE: {termData.smc.confluence.gate}
                      </span>
                      <span className="badge badge-muted mono">{symbol} · {timeframe}</span>
                    </div>
                    <div style={{ fontSize: 13 }}>{termData.smc.confluence.gate_reason_th}</div>
                  </div>
                </div>

                <div className="grid-4 mono" style={{ fontSize: 12 }}>
                  <div className="card-subtle">
                    <div className="text-muted">Macro</div>
                    <div className="text-green" style={{ fontWeight: 700, fontSize: 15 }}>
                      {termData.smc.confluence.breakdown.macro.score}/{termData.smc.confluence.breakdown.macro.max}
                    </div>
                  </div>
                  <div className="card-subtle">
                    <div className="text-muted">OI &amp; GEX</div>
                    <div className="text-gold" style={{ fontWeight: 700, fontSize: 15 }}>
                      {termData.smc.confluence.breakdown.oi_gex.score}/{termData.smc.confluence.breakdown.oi_gex.max}
                    </div>
                  </div>
                  <div className="card-subtle">
                    <div className="text-muted">SMC</div>
                    <div className="text-blue" style={{ fontWeight: 700, fontSize: 15 }}>
                      {termData.smc.confluence.breakdown.smc.score}/{termData.smc.confluence.breakdown.smc.max}
                    </div>
                  </div>
                  <div className="card-subtle">
                    <div className="text-muted">Session</div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>
                      {termData.smc.confluence.breakdown.session.score}/{termData.smc.confluence.breakdown.session.max}
                    </div>
                  </div>
                </div>
              </div>

              {/* Chart (8 cols) + Boss Plan & War Room (4 cols) */}
              <div className="grid-main">
                <TradingChart
                  market={termData.market}
                  smc={termData.smc}
                  oiGex={termData.oi_gex}
                  theme={theme}
                  symbol={symbol}
                  timeframe={timeframe}
                  expiryMode={expiryMode}
                  onTimeframeChange={setTimeframe}
                  onExpiryChange={setExpiryMode}
                />

                <div className="stack-md">
                  {/* Deterministic Boss Trade Plan + MT5 EA Queue */}
                  <div className="card stack-sm">
                    <div className="row-between">
                      <h2 className="card-title">Boss Trade Plan</h2>
                      <span className="badge badge-green mono">tlab-calc ✓ {termData.smc.boss_plan.sizing.signature}</span>
                    </div>

                    <div className="card-subtle stack-sm mono" style={{ fontSize: 12 }}>
                      <div className="row-between">
                        <span className="text-muted">Order Type</span>
                        <strong className={termData.smc.boss_plan.side.includes('BUY') ? 'text-green' : 'text-red'}>
                          {termData.smc.boss_plan.side} {symbol}
                        </strong>
                      </div>
                      <div className="row-between">
                        <span className="text-muted">Entry Zone</span>
                        <strong>{termData.smc.boss_plan.entry_price}</strong>
                      </div>
                      <div className="row-between">
                        <span className="text-muted">Invalidation SL</span>
                        <strong className="text-red">{termData.smc.boss_plan.sl_price} ({termData.smc.boss_plan.sl_pips}p)</strong>
                      </div>
                      <div className="row-between">
                        <span className="text-muted">TP1 (Partial + BE)</span>
                        <strong className="text-green">{termData.smc.boss_plan.tp1_price} ({termData.smc.boss_plan.rr_tp1}R)</strong>
                      </div>
                      <div className="row-between">
                        <span className="text-muted">TP2 (OI Wall Target)</span>
                        <strong className="text-green">{termData.smc.boss_plan.tp2_price} ({termData.smc.boss_plan.rr_tp2}R)</strong>
                      </div>
                      <div className="row-between" style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                        <span className="text-muted">Exact Lot ($10k · 1%)</span>
                        <strong className="text-gold" style={{ fontSize: 14 }}>
                          {termData.smc.boss_plan.sizing.recommended_lots} Lots (${termData.smc.boss_plan.sizing.actual_risk_usd})
                        </strong>
                      </div>
                    </div>

                    {/* 5-Gate Pre-Trade Firewall */}
                    <div className="row-between" style={{ fontSize: 12 }}>
                      <strong>5-Gate MT5 Risk Firewall</strong>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }} className="text-muted">
                        <input type="checkbox" checked={simTilt} onChange={(e) => setSimTilt(e.target.checked)} />
                        จำลองสถานะ Tilt/ข่าวแรง
                      </label>
                    </div>

                    <div className="stack-sm">
                      {termData.war_room.firewall.checks.map((c: any) => (
                        <div key={c.id} className="card-subtle row-between" style={{ padding: '6px 10px', fontSize: 12 }}>
                          <span>{c.label}</span>
                          <span className={c.passed && !simTilt ? 'text-green' : 'text-red'} style={{ fontWeight: 700 }}>
                            {simTilt && (c.id === 'anti_tilt' || c.id === 'news_blackout') ? 'BLOCK' : c.detail}
                          </span>
                        </div>
                      ))}
                    </div>

                    <button className="btn btn-primary" style={{ padding: '10px' }} onClick={handleQueueMt5}>
                      ตรวจ Firewall &amp; ส่งแผนเข้า MT5 EA
                    </button>

                    {queueResp && (
                      <div
                        className="card-subtle"
                        style={{
                          fontSize: 12,
                          borderColor: queueResp.firewall.approved ? 'var(--green)' : 'var(--red)',
                          color: queueResp.firewall.approved ? 'var(--green)' : 'var(--red)',
                        }}
                      >
                        <strong>Plan #{queueResp.id} · {queueResp.status}</strong>
                        <div style={{ marginTop: 3 }}>{queueResp.firewall.reason}</div>
                      </div>
                    )}
                  </div>

                  {/* 11-Agent Boss War Room Council */}
                  <div className="card stack-sm">
                    <div className="row-between">
                      <h2 className="card-title"><Activity size={16} /> TLaB 11-Agent War Room</h2>
                      <span className="badge badge-muted">Zero-Hallucination</span>
                    </div>
                    <div className="stack-sm">
                      {termData.war_room.agents.map((a: any, i: number) => (
                        <div key={i} className="card-subtle" style={{ fontSize: 12 }}>
                          <div className="row-between" style={{ marginBottom: 3 }}>
                            <strong>{a.role}</strong>
                            <span className="mono text-gold" style={{ fontSize: 11 }}>[{a.tool_source}]</span>
                          </div>
                          <div className="text-muted">{a.summary}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: STRUCTURE, 4-STEP MSS & 25 EV PATTERNS             */}
      {/* ========================================================= */}
      {activeTab === 'structure' && termData && (
        <div className="stack-md">
          <div className="grid-2">
            {/* Linear Regression Channel */}
            <div className="card stack-sm">
              <div className="row-between">
                <div>
                  <h2 className="card-title">กรอบแนวโน้ม (Linear Regression Channel · {timeframe})</h2>
                  <p className="card-desc">ทิศทาง {termData.smc.channel.direction} · ความชัน {termData.smc.channel.slope_pips_per_bar} pips/แท่ง</p>
                </div>
                <span className={`badge ${termData.smc.channel.position_pct >= 80 ? 'badge-red' : 'badge-green'} mono`}>
                  {termData.smc.channel.position_pct}% ของกรอบ
                </span>
              </div>

              <div className="bar-track" style={{ height: 12 }}>
                <div
                  className="bar-fill"
                  style={{
                    width: `${termData.smc.channel.position_pct}%`,
                    background: termData.smc.channel.position_pct >= 80 ? 'var(--red)' : 'var(--gold)',
                  }}
                />
              </div>

              <div className="grid-3 mono" style={{ fontSize: 12 }}>
                <div className="card-subtle">
                  <div className="text-muted">ขอบล่าง (0%)</div>
                  <div className="text-green" style={{ fontWeight: 700 }}>{termData.smc.channel.lower}</div>
                  <div className="text-muted">ห่าง {termData.smc.channel.dist_to_lower_pips}p</div>
                </div>
                <div className="card-subtle">
                  <div className="text-muted">กลางกรอบ (50%)</div>
                  <div style={{ fontWeight: 700 }}>{termData.smc.channel.mid}</div>
                </div>
                <div className="card-subtle">
                  <div className="text-muted">ขอบบน (100%)</div>
                  <div className="text-red" style={{ fontWeight: 700 }}>{termData.smc.channel.upper}</div>
                  <div className="text-muted">ห่าง {termData.smc.channel.dist_to_upper_pips}p</div>
                </div>
              </div>
              <p style={{ margin: 0, fontSize: 13 }}>{termData.smc.channel.reading_th}</p>
            </div>

            {/* 4-Step MSS State Machine + Momentum Candles */}
            <div className="card stack-sm">
              <div className="row-between">
                <div>
                  <h2 className="card-title">MSS · เปลี่ยนโครงสร้าง 4 ขั้นตอน (No-Repaint)</h2>
                  <p className="card-desc">ตรวจสอบอัตโนมัติทุกแท่งบนข้อมูลจริง {symbol} {timeframe}</p>
                </div>
                <span className={`badge ${termData.smc.mss.completed_steps === 4 ? 'badge-green' : 'badge-gold'}`}>
                  {termData.smc.mss.status_th}
                </span>
              </div>

              <div className="grid-2">
                {termData.smc.mss.steps.map((s: any) => (
                  <div key={s.id} className="card-subtle row-between" style={{ fontSize: 12 }}>
                    <span>{s.id}. {s.label}</span>
                    <strong className={s.passed ? 'text-green' : 'text-muted'}>{s.passed ? '✓ ผ่าน' : 'รอ'}</strong>
                  </div>
                ))}
              </div>

              <div className="card-subtle" style={{ fontSize: 12 }}>
                <strong>แท่งโมเมนตัมล่าสุด (≥ 1.45× ATR): </strong>
                {termData.smc.smc.momentum_candles.length > 0 ? (
                  termData.smc.smc.momentum_candles.slice(-2).map((m: any, i: number) => (
                    <span key={i} className={`badge ${m.direction === 'BULLISH' ? 'badge-green' : 'badge-red'} mono`} style={{ marginLeft: 6 }}>
                      {m.direction} {m.atr_mult}×ATR ({m.bars_ago} แท่งก่อน)
                    </span>
                  ))
                ) : (
                  <span className="text-muted">ยังไม่พบแท่งแรงผิดปกติในช่วงล่าสุด</span>
                )}
              </div>
            </div>
          </div>

          {/* 25 Classic Patterns Library + Regime-Filtered EV Scanner */}
          <div className="card stack-md">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">รูปแบบกราฟ 25 แบบ — EV &amp; Regime-Filtered Scanner</h2>
                <p className="card-desc">
                  เทียบ Raw 1R Win Rate แบบเดิม (44–57%) กับ <strong className="text-green">TLaB Confluence Filter</strong> · เจอสดบนกราฟตอนนี้{' '}
                  <strong className="text-gold">{termData.smc.patterns.detected_now_count} รูปแบบ</strong>
                </p>
              </div>
              <div className="wrap-gap">
                {[
                  { id: 'all', label: 'ทั้งหมด (25)' },
                  { id: 'live', label: `เจอตอนนี้ (${termData.smc.patterns.detected_now_count})` },
                  { id: 'reversal', label: 'กลับตัว' },
                  { id: 'continuation', label: 'ไปต่อ' },
                  { id: 'ev', label: 'EV ≥ +0.6R' },
                ].map((f) => (
                  <button
                    key={f.id}
                    className={`btn btn-sm ${patFilter === f.id ? 'btn-primary' : ''}`}
                    onClick={() => setPatFilter(f.id as any)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid-3">
              {filteredPatterns.map((p: any) => (
                <div
                  key={p.id}
                  className="card-subtle stack-sm"
                  style={p.detected_now ? { borderColor: 'var(--green)' } : undefined}
                >
                  <div className="row-between">
                    <div>
                      <strong>{p.id}. {p.name_th}</strong>
                      <div className="text-muted" style={{ fontSize: 12 }}>{p.name_en}</div>
                    </div>
                    {p.detected_now && <span className="badge badge-green">เจอตอนนี้ · {p.detected_tf}</span>}
                  </div>
                  <div className="row-between mono" style={{ fontSize: 12 }}>
                    <span className="text-muted">Raw 1R: {p.raw_1r_winrate}%</span>
                    <span className="text-green" style={{ fontWeight: 700 }}>
                      TLaB: {p.tlab_filtered_winrate}% (+{p.expected_value_r}R)
                    </span>
                  </div>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${p.tlab_filtered_winrate}%`, background: 'var(--green)' }} />
                  </div>
                  <div className="text-muted" style={{ fontSize: 12 }}>
                    ตัวกรอง: <span style={{ color: 'var(--fg)' }}>{p.filter_rule}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MACRO, THAI CLOCK & POST-NEWS */}
      {activeTab === 'macro' && <MacroTab symbol={symbol} />}

      {/* TAB 4: MT5 FIREWALL, PROP & JOURNAL */}
      {activeTab === 'firewall' && <FirewallJournalTab />}

      {/* TAB 5: QUANT LAB & CIRCUIT BACKTESTER */}
      {activeTab === 'quant' && <QuantBacktestTab symbol={symbol} timeframe={timeframe} />}

      {/* TAB 6: BOSS DESK & CONNECTORS / MCP HUB */}
      {activeTab === 'hub' && <IntegrationsDeskTab />}
    </div>
  );
}

export default App;
