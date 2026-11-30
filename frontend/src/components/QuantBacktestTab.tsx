import React, { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../api';

interface Props {
  symbol: string;
  timeframe: string;
}

export const QuantBacktestTab: React.FC<Props> = ({ symbol, timeframe }) => {
  // Deterministic tlab-calc state
  const [balance, setBalance] = useState(10000);
  const [riskPct, setRiskPct] = useState(1.0);
  const [slPips, setSlPips] = useState(150);
  const [winRate, setWinRate] = useState(58);
  const [rr, setRr] = useState(2.0);
  const [posRes, setPosRes] = useState<any>(null);
  const [kellyRes, setKellyRes] = useState<any>(null);
  const [mcRes, setMcRes] = useState<any>(null);

  // Visual Strategy Circuit Backtester state
  const [presets, setPresets] = useState<any[]>([]);
  const [presetId, setPresetId] = useState('london_sweep_fvg');
  const [customPrompt, setCustomPrompt] = useState('');
  const [btRes, setBtRes] = useState<any>(null);
  const [btLoading, setBtLoading] = useState(false);
  const [agents, setAgents] = useState<any[]>([]);
  const [deployMsg, setDeployMsg] = useState('');

  const runCalc = async () => {
    const [p, k, m] = await Promise.all([
      apiPost('/api/calc/position', { account_balance: balance, risk_pct: riskPct, sl_pips: slPips, symbol }),
      apiPost('/api/calc/kelly', { win_rate_pct: winRate, reward_risk: rr, risk_pct: riskPct }),
      apiPost('/api/calc/montecarlo', { account_balance: balance, risk_pct: riskPct, win_rate_pct: winRate, reward_risk: rr, num_trades: 50, num_runs: 500, ruin_dd_pct: 10 }),
    ]);
    setPosRes(p);
    setKellyRes(k);
    setMcRes(m);
  };

  const runBacktest = async (pid = presetId, promptStr = customPrompt) => {
    setBtLoading(true);
    setDeployMsg('');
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

  const loadAgents = async () => {
    const res = await apiGet('/api/agents');
    setAgents(res.agents || []);
  };

  useEffect(() => {
    runCalc();
    apiGet('/api/backtest/presets').then((r) => setPresets(r.presets || []));
    loadAgents();
    runBacktest('london_sweep_fvg', '');
  }, [symbol, timeframe]);

  const handleDeploy = async () => {
    if (!btRes) return;
    const res = await apiPost('/api/agents/deploy', {
      name: btRes.circuit.name,
      symbol,
      timeframe,
      nodes: btRes.circuit.nodes.map((n: any) => n.label),
      win_rate: btRes.metrics.win_rate_pct,
      profit_factor: btRes.metrics.profit_factor,
      telegram_enabled: true,
    });
    setDeployMsg(`Deploy 24/7 Agent #${res.id} สำเร็จ! ${res.telegram?.message || ''}`);
    await loadAgents();
  };

  // Build SVG paths for Monte Carlo
  const renderMcSvg = () => {
    if (!mcRes?.sample_paths?.length) return null;
    const allV = mcRes.sample_paths.flat();
    const minV = Math.min(...allV);
    const maxV = Math.max(...allV);
    return (
      <svg viewBox="0 0 540 155" style={{ width: '100%', height: 155 }}>
        {mcRes.sample_paths.map((path: number[], idx: number) => {
          const pts = path
            .map((v, i) => {
              const x = 10 + (i / (path.length - 1)) * 520;
              const y = 142 - ((v - minV) / Math.max(1, maxV - minV)) * 124;
              return `${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(' ');
          const up = path[path.length - 1] >= balance;
          return <polyline key={idx} fill="none" stroke={up ? 'var(--green)' : 'var(--red)'} strokeOpacity="0.45" strokeWidth="1.4" points={pts} />;
        })}
      </svg>
    );
  };

  // Build SVG for Backtest Strategy vs Buy & Hold
  const renderBtSvg = () => {
    if (!btRes?.equity_curve?.length) return null;
    const curve = btRes.equity_curve;
    const vals = curve.flatMap((c: any) => [c.strategy_equity, c.buy_hold_equity]);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const toPts = (key: string) =>
      curve
        .map((c: any, i: number) => {
          const x = 10 + (i / Math.max(1, curve.length - 1)) * 560;
          const y = 152 - ((c[key] - minV) / Math.max(1, maxV - minV)) * 134;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');

    return (
      <svg viewBox="0 0 580 165" style={{ width: '100%', height: 165 }}>
        <polyline fill="none" stroke="var(--muted)" strokeDasharray="4 4" strokeWidth="1.5" points={toPts('buy_hold_equity')} />
        <polyline fill="none" stroke="var(--green)" strokeWidth="2.4" points={toPts('strategy_equity')} />
      </svg>
    );
  };

  return (
    <div className="stack-md">
      <div className="grid-2">
        {/* Deterministic tlab-calc Engine */}
        <div className="card stack-md">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">TLaB-Calc Deterministic Quant Lab</h2>
              <p className="card-desc">คำนวณ Lot, Kelly และ Monte Carlo 500 รอบ พร้อม HMAC-SHA256 Signature (ห้าม AI เดาเลข)</p>
            </div>
            {posRes && <span className="badge badge-green mono">sig:{posRes.signature}</span>}
          </div>

          <div className="grid-3">
            <div>
              <label className="field-label">ทุนพอร์ต ($)</label>
              <input className="input mono" type="number" value={balance} onChange={(e) => setBalance(+e.target.value)} />
            </div>
            <div>
              <label className="field-label">เสี่ยงต่อไม้ (%)</label>
              <input className="input mono" type="number" step="0.1" value={riskPct} onChange={(e) => setRiskPct(+e.target.value)} />
            </div>
            <div>
              <label className="field-label">SL (Pips · {symbol})</label>
              <input className="input mono" type="number" value={slPips} onChange={(e) => setSlPips(+e.target.value)} />
            </div>
            <div>
              <label className="field-label">Win Rate (%)</label>
              <input className="input mono" type="number" value={winRate} onChange={(e) => setWinRate(+e.target.value)} />
            </div>
            <div>
              <label className="field-label">Reward : Risk (R)</label>
              <input className="input mono" type="number" step="0.1" value={rr} onChange={(e) => setRr(+e.target.value)} />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button className="btn btn-primary" style={{ width: '100%', padding: '9px' }} onClick={runCalc}>
                คำนวณ + รัน Monte Carlo
              </button>
            </div>
          </div>

          {posRes && kellyRes && mcRes && (
            <>
              <div className="grid-4 mono">
                <div className="card-subtle">
                  <div className="text-muted" style={{ fontSize: 12 }}>Exact Lot</div>
                  <div className="text-gold" style={{ fontSize: 18, fontWeight: 700 }}>{posRes.recommended_lots}</div>
                </div>
                <div className="card-subtle">
                  <div className="text-muted" style={{ fontSize: 12 }}>เสี่ยงจริง ($)</div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>${posRes.actual_risk_usd}</div>
                </div>
                <div className="card-subtle">
                  <div className="text-muted" style={{ fontSize: 12 }}>Half-Kelly</div>
                  <div className="text-green" style={{ fontSize: 16, fontWeight: 700 }}>{kellyRes.half_kelly_pct}%</div>
                </div>
                <div className="card-subtle">
                  <div className="text-muted" style={{ fontSize: 12 }}>Expectancy</div>
                  <div className={kellyRes.expectancy_r >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 16, fontWeight: 700 }}>
                    {kellyRes.expectancy_r >= 0 ? '+' : ''}{kellyRes.expectancy_r}R
                  </div>
                </div>
              </div>

              <div className="card-subtle">
                <div className="row-between mono" style={{ fontSize: 12, marginBottom: 6 }}>
                  <strong>Monte Carlo (500 รอบ · 50 ไม้ถัดไป)</strong>
                  <span>Median: <strong className="text-green">${mcRes.median_final_equity.toLocaleString()}</strong> · โอกาสชน DD 10%: <strong className="text-red">{mcRes.prob_hit_ruin_dd_pct}%</strong></span>
                </div>
                {renderMcSvg()}
              </div>
            </>
          )}
        </div>

        {/* Visual Strategy Circuit Backtester (QuanterLab-style) */}
        <div className="card stack-md">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">Visual Strategy Circuit Backtester ({symbol} · {timeframe})</h2>
              <p className="card-desc">พิมพ์กฎเป็นภาษาไทย/อังกฤษ หรือเลือก Preset แล้วรัน Deterministic Backtest บนแท่งเทียนจริง</p>
            </div>
            <button className="btn btn-primary btn-sm" onClick={handleDeploy} disabled={!btRes}>
              Deploy 24/7 Agent
            </button>
          </div>

          <div className="wrap-gap">
            {presets.map((p) => (
              <button
                key={p.id}
                className={`btn btn-sm ${presetId === p.id && !customPrompt ? 'btn-primary' : ''}`}
                onClick={() => {
                  setPresetId(p.id);
                  setCustomPrompt('');
                  runBacktest(p.id, '');
                }}
              >
                {p.name.split('(')[0]}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder="ลองพิมพ์กฎเอง เช่น: เทรด breakout ทะลุกรอบ เป้า 2.5R หรือ กลับตัว RSI ขอบบน เป้า 2R"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
            />
            <button className="btn btn-primary" onClick={() => runBacktest(presetId, customPrompt)} disabled={btLoading}>
              {btLoading ? 'กำลังรัน...' : 'Compile & Run'}
            </button>
          </div>

          {btRes && (
            <>
              <div className="wrap-gap">
                {btRes.circuit.nodes.map((n: any, idx: number) => (
                  <React.Fragment key={n.id}>
                    <span className="badge badge-muted">{n.label}</span>
                    {idx < btRes.circuit.nodes.length - 1 && <span className="text-muted">→</span>}
                  </React.Fragment>
                ))}
              </div>

              <div className="grid-4 mono">
                <div className="card-subtle">
                  <div className="text-muted" style={{ fontSize: 12 }}>Win Rate ({btRes.metrics.total_trades} ไม้)</div>
                  <div className="text-green" style={{ fontWeight: 700, fontSize: 16 }}>{btRes.metrics.win_rate_pct}%</div>
                </div>
                <div className="card-subtle">
                  <div className="text-muted" style={{ fontSize: 12 }}>Profit Factor</div>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>{btRes.metrics.profit_factor}</div>
                </div>
                <div className="card-subtle">
                  <div className="text-muted" style={{ fontSize: 12 }}>Max DD</div>
                  <div className="text-red" style={{ fontWeight: 700, fontSize: 16 }}>-{btRes.metrics.max_drawdown_pct}%</div>
                </div>
                <div className="card-subtle">
                  <div className="text-muted" style={{ fontSize: 12 }}>Net vs Buy&amp;Hold</div>
                  <div className={btRes.metrics.net_return_pct >= 0 ? 'text-green' : 'text-red'} style={{ fontWeight: 700, fontSize: 14 }}>
                    {btRes.metrics.net_return_pct >= 0 ? '+' : ''}{btRes.metrics.net_return_pct}% / {btRes.metrics.buy_hold_return_pct}%
                  </div>
                </div>
              </div>

              <div className="card-subtle">
                <div className="row-between" style={{ fontSize: 12, marginBottom: 4 }}>
                  <span className="text-green">● TLaB Circuit Strategy</span>
                  <span className="text-muted">-- Buy &amp; Hold ({symbol})</span>
                </div>
                {renderBtSvg()}
              </div>
            </>
          )}

          {deployMsg && <div className="badge badge-green">{deployMsg}</div>}
        </div>
      </div>

      {/* Active Deployed 24/7 Agents */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">24/7 Deployed Boss Strategy Agents ({agents.length})</h3>
            <p className="card-desc">Agent เฝ้ากราฟอัตโนมัติ (สไตล์ TradeOS) ส่งสัญญาณเข้า Telegram ผ่าน Pipeline ของคุณ</p>
          </div>
        </div>
        <div className="grid-3">
          {agents.map((a) => (
            <div key={a.id} className="card-subtle stack-sm">
              <div className="row-between">
                <strong>{a.name}</strong>
                <span className="badge badge-green">ACTIVE</span>
              </div>
              <div className="mono text-muted" style={{ fontSize: 12 }}>
                {a.symbol} · {a.timeframe} · WR {a.win_rate}% · PF {a.profit_factor}
              </div>
              <div style={{ fontSize: 12 }} className="text-gold">{a.last_signal}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
