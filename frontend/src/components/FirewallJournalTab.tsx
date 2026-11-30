import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, apiUploadFile } from '../api';

export const FirewallJournalTab: React.FC = () => {
  const [fw, setFw] = useState<any>(null);
  const [journal, setJournal] = useState<any>(null);
  const [symFilter, setSymFilter] = useState('ALL');
  const [msg, setMsg] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const [newTrade, setNewTrade] = useState({
    symbol: 'XAUUSD',
    side: 'BUY',
    lots: 0.25,
    entry_price: 3640,
    exit_price: 3656,
    pnl: 400,
    risk_usd: 200,
    session: 'NY',
    setup_tag: 'Golden Zone FVG',
    followed_plan: true,
    notes: '',
  });

  const refresh = async (sym = symFilter) => {
    const [f, j] = await Promise.all([
      apiGet('/api/firewall'),
      apiGet(`/api/journal?symbol=${sym}&days=90`),
    ]);
    setFw(f);
    setJournal(j);
  };

  useEffect(() => {
    refresh(symFilter);
  }, [symFilter]);

  const applyPreset = async (presetKey: string) => {
    const updated = await apiPost('/api/firewall/config', { preset: presetKey });
    setFw(updated);
    setMsg(`บันทึก Prop-Firm Preset "${presetKey}" ลงฐานข้อมูลแล้ว — MT5 EA จะดึงค่าใหม่ในรอบ Heartbeat ถัดไป`);
  };

  const handleAddTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiPost('/api/journal/trade', newTrade);
    setShowAdd(false);
    setMsg('บันทึกออเดอร์ใหม่เข้า Journal และอัปเดต Tilt Forensics เรียบร้อยแล้ว');
    await refresh();
  };

  const handleImportMt5 = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await apiUploadFile('/api/journal/import-mt5', file);
      setMsg(res.message || 'นำเข้าไฟล์ MT5 สำเร็จ');
      await refresh();
    } catch (err: any) {
      setMsg(`นำเข้าไม่สำเร็จ: ${err.message}`);
    }
  };

  if (!fw || !journal) {
    return <div className="card text-muted">กำลังโหลดสถานะ MT5 Risk Firewall &amp; Trading Journal...</div>;
  }

  const { config, telemetry, computed, presets, recent_plans } = fw;
  const { kpis, forensics, equity_curve, daily_calendar, trades } = journal;

  // Build SVG polyline for Equity Curve
  const eqVals = equity_curve.map((p: any) => p.equity_pnl);
  const eqMin = Math.min(0, ...eqVals);
  const eqMax = Math.max(100, ...eqVals);
  const eqPoints = equity_curve
    .map((p: any, i: number) => {
      const x = equity_curve.length > 1 ? (i / (equity_curve.length - 1)) * 580 + 10 : 300;
      const y = 145 - ((p.equity_pnl - eqMin) / Math.max(1, eqMax - eqMin)) * 125;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="stack-md">
      {msg && (
        <div className="card-subtle" style={{ borderColor: 'var(--gold)', color: 'var(--gold)', fontWeight: 600 }}>
          {msg}
        </div>
      )}

      {/* Prop-Firm Challenge Guardian + MT5 Bridge Telemetry */}
      <div className="grid-2">
        <div className="card stack-md">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">Prop-Firm Challenge Guardian &amp; Risk Firewall</h2>
              <p className="card-desc">คลิกเลือกกฎกองทุนเพื่อตั้งค่าล็อกพอร์ตอัตโนมัติบน TLaB MT5 EA</p>
            </div>
            <span className={`badge ${telemetry.connected ? 'badge-green' : 'badge-gold'}`}>
              {telemetry.connected ? 'MT5 EA Connected' : 'Standby (Waiting EA)'}
            </span>
          </div>

          <div className="wrap-gap">
            {Object.entries(presets).map(([k, p]: [string, any]) => (
              <button
                key={k}
                className={`btn btn-sm ${config.preset === k ? 'btn-primary' : ''}`}
                onClick={() => applyPreset(k)}
              >
                {p.name}
              </button>
            ))}
          </div>

          <div className="stack-sm mono" style={{ fontSize: 12 }}>
            <div>
              <div className="row-between" style={{ marginBottom: 4 }}>
                <span className="text-muted">Daily Drawdown Used</span>
                <strong>{computed.daily_dd_used_pct}% / {config.daily_dd_limit_pct}%</strong>
              </div>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${Math.min(100, (computed.daily_dd_used_pct / config.daily_dd_limit_pct) * 100)}%`, background: 'var(--amber)' }} />
              </div>
            </div>
            <div>
              <div className="row-between" style={{ marginBottom: 4 }}>
                <span className="text-muted">Max Overall Drawdown</span>
                <strong>{computed.max_dd_used_pct}% / {config.max_dd_limit_pct}%</strong>
              </div>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${Math.min(100, (computed.max_dd_used_pct / config.max_dd_limit_pct) * 100)}%`, background: 'var(--red)' }} />
              </div>
            </div>
          </div>

          <div className="grid-3 mono" style={{ fontSize: 12 }}>
            <div className="card-subtle">
              <div className="text-muted">Max Risk / Trade</div>
              <div style={{ fontWeight: 700, marginTop: 2 }}>{config.max_risk_per_trade_pct}%</div>
            </div>
            <div className="card-subtle">
              <div className="text-muted">Anti-Tilt Lock</div>
              <div style={{ fontWeight: 700, marginTop: 2 }}>{config.max_consecutive_losses} ไม้แพ้ติด</div>
            </div>
            <div className="card-subtle">
              <div className="text-muted">News Blackout</div>
              <div style={{ fontWeight: 700, marginTop: 2 }}>±{config.news_blackout_minutes} นาที</div>
            </div>
          </div>
        </div>

        {/* Journal Tilt Forensics (Solves AI SIGNAL -$18.1k Bug) */}
        <div className="card stack-md">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">TLaB Journal Tilt Forensics</h2>
              <p className="card-desc">จับนิสัย Over-lot / Revenge Trade อัตโนมัติ พร้อมคำนวณเงินที่ Firewall ช่วยประหยัดได้</p>
            </div>
            <span className={`badge ${forensics.has_tilt_warning ? 'badge-red' : 'badge-green'}`}>
              {forensics.has_tilt_warning ? `พบ ${forensics.tilt_trades_count} ไม้นอกแผน` : 'วินัยดีเยี่ยม'}
            </span>
          </div>

          <p style={{ margin: 0, fontSize: 13 }}>{forensics.diagnosis_th}</p>

          <div className="grid-3 mono">
            <div className="card-subtle">
              <div className="text-muted" style={{ fontSize: 12 }}>กำไรจริง (รวม Tilt)</div>
              <div className={forensics.actual_net_pnl >= 0 ? 'text-green' : 'text-red'} style={{ fontWeight: 700, fontSize: 16 }}>
                ${forensics.actual_net_pnl.toLocaleString()}
              </div>
            </div>
            <div className="card-subtle">
              <div className="text-muted" style={{ fontSize: 12 }}>ถ้าเทรดตามแผน 100%</div>
              <div className="text-green" style={{ fontWeight: 700, fontSize: 16 }}>
                ${forensics.disciplined_net_pnl.toLocaleString()}
              </div>
            </div>
            <div className="card-subtle">
              <div className="text-muted" style={{ fontSize: 12 }}>Firewall ประหยัดให้</div>
              <div className="text-gold" style={{ fontWeight: 700, fontSize: 16 }}>
                +${forensics.money_saved_with_firewall.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Recent Queued MT5 Plans */}
          <div>
            <div className="text-muted" style={{ fontSize: 12, marginBottom: 6, fontWeight: 600 }}>คิวแผนเทรดล่าสุดที่ส่งไป MT5 EA ({recent_plans.length})</div>
            {recent_plans.length === 0 ? (
              <div className="card-subtle text-muted" style={{ fontSize: 12 }}>ยังไม่มีแผนที่ส่งจากหน้า Terminal</div>
            ) : (
              <div className="stack-sm">
                {recent_plans.slice(0, 3).map((pl: any) => (
                  <div key={pl.id} className="card-subtle row-between mono" style={{ fontSize: 12 }}>
                    <span>#{pl.id} {pl.order_type} {pl.symbol} @ {pl.entry_price} ({pl.lots}L)</span>
                    <span className={`badge ${pl.firewall_status === 'APPROVED' ? 'badge-green' : 'badge-red'}`}>{pl.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Trading Journal Full Analytics */}
      <div className="card stack-md">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">บันทึกการเทรด (Closed-Loop Trading Journal)</h2>
            <p className="card-desc">ซิงก์อัตโนมัติจาก TLaB MT5 EA หรืออัปโหลดไฟล์ CSV/HTML จาก MT5 ได้ทันที</p>
          </div>
          <div className="wrap-gap">
            {['ALL', 'XAUUSD', 'EURUSD', 'BTCUSD'].map((s) => (
              <button key={s} className={`btn btn-sm ${symFilter === s ? 'btn-primary' : ''}`} onClick={() => setSymFilter(s)}>
                {s === 'ALL' ? 'ทุกสินทรัพย์' : s}
              </button>
            ))}
            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
              นำเข้าไฟล์ MT5 (CSV/HTML)
              <input type="file" accept=".csv,.htm,.html" onChange={handleImportMt5} style={{ display: 'none' }} />
            </label>
            <button className="btn btn-sm btn-primary" onClick={() => setShowAdd(!showAdd)}>
              + บันทึกเทรด
            </button>
          </div>
        </div>

        {/* Manual Trade Entry Form */}
        {showAdd && (
          <form onSubmit={handleAddTrade} className="card-subtle stack-sm">
            <div className="grid-4">
              <div>
                <label className="field-label">สินทรัพย์</label>
                <select className="select" value={newTrade.symbol} onChange={(e) => setNewTrade({ ...newTrade, symbol: e.target.value })}>
                  <option>XAUUSD</option><option>EURUSD</option><option>USDJPY</option><option>BTCUSD</option>
                </select>
              </div>
              <div>
                <label className="field-label">ฝั่ง</label>
                <select className="select" value={newTrade.side} onChange={(e) => setNewTrade({ ...newTrade, side: e.target.value })}>
                  <option>BUY</option><option>SELL</option>
                </select>
              </div>
              <div>
                <label className="field-label">Lots</label>
                <input className="input mono" type="number" step="0.01" value={newTrade.lots} onChange={(e) => setNewTrade({ ...newTrade, lots: +e.target.value })} />
              </div>
              <div>
                <label className="field-label">กำไร/ขาดทุน ($)</label>
                <input className="input mono" type="number" step="1" value={newTrade.pnl} onChange={(e) => setNewTrade({ ...newTrade, pnl: +e.target.value })} />
              </div>
            </div>
            <div className="grid-4">
              <div>
                <label className="field-label">ราคาเข้า</label>
                <input className="input mono" type="number" step="0.01" value={newTrade.entry_price} onChange={(e) => setNewTrade({ ...newTrade, entry_price: +e.target.value })} />
              </div>
              <div>
                <label className="field-label">ราคาออก</label>
                <input className="input mono" type="number" step="0.01" value={newTrade.exit_price} onChange={(e) => setNewTrade({ ...newTrade, exit_price: +e.target.value })} />
              </div>
              <div>
                <label className="field-label">Setup Tag</label>
                <input className="input" value={newTrade.setup_tag} onChange={(e) => setNewTrade({ ...newTrade, setup_tag: e.target.value })} />
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={newTrade.followed_plan} onChange={(e) => setNewTrade({ ...newTrade, followed_plan: e.target.checked })} />
                  ทำตามแผน
                </label>
                <button type="submit" className="btn btn-primary" style={{ marginLeft: 'auto' }}>บันทึก</button>
              </div>
            </div>
          </form>
        )}

        {/* 8 KPI Cards */}
        <div className="grid-4 mono">
          <div className="card-subtle">
            <div className="text-muted" style={{ fontSize: 12 }}>กำไรสุทธิ ({kpis.total_trades} ไม้)</div>
            <div className={kpis.net_pnl >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 18, fontWeight: 700 }}>${kpis.net_pnl.toLocaleString()}</div>
          </div>
          <div className="card-subtle">
            <div className="text-muted" style={{ fontSize: 12 }}>Win Rate ({kpis.wins}W / {kpis.losses}L)</div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>{kpis.win_rate_pct}%</div>
          </div>
          <div className="card-subtle">
            <div className="text-muted" style={{ fontSize: 12 }}>Profit Factor</div>
            <div className={kpis.profit_factor >= 1.5 ? 'text-green' : 'text-gold'} style={{ fontSize: 18, fontWeight: 700 }}>{kpis.profit_factor}</div>
          </div>
          <div className="card-subtle">
            <div className="text-muted" style={{ fontSize: 12 }}>Avg R / ไม้</div>
            <div className={kpis.avg_r >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 18, fontWeight: 700 }}>{kpis.avg_r >= 0 ? '+' : ''}{kpis.avg_r}R</div>
          </div>
          <div className="card-subtle">
            <div className="text-muted" style={{ fontSize: 12 }}>Expectancy / ไม้</div>
            <div className={kpis.expectancy_usd >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 16, fontWeight: 700 }}>${kpis.expectancy_usd}</div>
          </div>
          <div className="card-subtle">
            <div className="text-muted" style={{ fontSize: 12 }}>Max Drawdown</div>
            <div className="text-red" style={{ fontSize: 16, fontWeight: 700 }}>${kpis.max_drawdown_usd.toLocaleString()}</div>
          </div>
          <div className="card-subtle">
            <div className="text-muted" style={{ fontSize: 12 }}>เฉลี่ยชนะ / แพ้</div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>+${kpis.avg_win_usd} / ${kpis.avg_loss_usd}</div>
          </div>
          <div className="card-subtle">
            <div className="text-muted" style={{ fontSize: 12 }}>ต่อเนื่องตอนนี้</div>
            <div className={kpis.streak_type === 'WIN' ? 'text-green' : 'text-red'} style={{ fontSize: 16, fontWeight: 700 }}>
              {kpis.streak_type === 'WIN' ? `ชนะ ${kpis.streak_count}` : `แพ้ ${kpis.streak_count}`}
            </div>
          </div>
        </div>

        {/* Equity Curve SVG + Daily P&L Calendar */}
        <div className="grid-2">
          <div className="card-subtle">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>กราฟเงินทุนสะสม (Equity Curve)</strong>
              <span className="mono text-muted" style={{ fontSize: 12 }}>Peak ${eqMax.toLocaleString()}</span>
            </div>
            <svg viewBox="0 0 600 160" style={{ width: '100%', height: 155 }}>
              <line x1="10" y1="145" x2="590" y2="145" stroke="var(--border)" strokeDasharray="3 3" />
              {eqPoints && (
                <polyline fill="none" stroke="var(--gold)" strokeWidth="2.5" points={eqPoints} />
              )}
            </svg>
          </div>

          <div className="card-subtle">
            <strong style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>ปฏิทินกำไรขาดทุนรายวัน (Daily P&amp;L Heatmap)</strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(95px, 1fr))', gap: 6 }}>
              {daily_calendar.map((d: any) => (
                <div
                  key={d.date}
                  className="mono"
                  style={{
                    padding: '7px 8px',
                    borderRadius: 8,
                    background: d.pnl >= 0 ? 'var(--green-soft)' : 'var(--red-soft)',
                    border: `1px solid ${d.pnl >= 0 ? 'var(--green)' : 'var(--red)'}`,
                    fontSize: 12,
                  }}
                >
                  <div className="text-muted" style={{ fontSize: 11 }}>{d.date.slice(5)}</div>
                  <div className={d.pnl >= 0 ? 'text-green' : 'text-red'} style={{ fontWeight: 700 }}>
                    {d.pnl >= 0 ? '+' : ''}${d.pnl}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Trade History Table */}
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table mono">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>สินทรัพย์</th>
                <th>ฝั่ง</th>
                <th>Lots</th>
                <th>เข้า → ออก</th>
                <th>P&amp;L ($)</th>
                <th>R</th>
                <th>Setup / วินัย</th>
              </tr>
            </thead>
            <tbody>
              {trades.slice(0, 12).map((t: any) => (
                <tr key={t.id}>
                  <td className="text-muted">{t.ticket}</td>
                  <td style={{ fontWeight: 700 }}>{t.symbol}</td>
                  <td className={t.side === 'BUY' ? 'text-green' : 'text-red'}>{t.side}</td>
                  <td>{t.lots}</td>
                  <td>{t.entry_price} → {t.exit_price}</td>
                  <td className={t.pnl >= 0 ? 'text-green' : 'text-red'} style={{ fontWeight: 700 }}>
                    {t.pnl >= 0 ? '+' : ''}${t.pnl}
                  </td>
                  <td>{t.r_multiple >= 0 ? '+' : ''}{t.r_multiple}R</td>
                  <td>
                    <span className={`badge ${t.followed_plan ? 'badge-green' : 'badge-red'}`}>
                      {t.followed_plan ? t.setup_tag : `⚠ TILT: ${t.setup_tag}`}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
