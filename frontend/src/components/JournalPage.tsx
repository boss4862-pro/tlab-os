import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, apiUploadFile } from '../api';

export const JournalPage: React.FC = () => {
  const [journal, setJournal] = useState<any>(null);
  const [fw, setFw] = useState<any>(null);
  const [days, setDays] = useState(90);
  const [sym, setSym] = useState('ALL');
  const [eqUnit, setEqUnit] = useState<'$' | 'R' | '%'>('$');
  const [showAi, setShowAi] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [notice, setNotice] = useState('');

  const [form, setForm] = useState({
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

  const refresh = async (s = sym, d = days) => {
    const [j, f] = await Promise.all([
      apiGet(`/api/journal?symbol=${s}&days=${d}`),
      apiGet('/api/firewall'),
    ]);
    setJournal(j);
    setFw(f);
  };

  useEffect(() => {
    refresh(sym, days);
  }, [sym, days]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiPost('/api/journal/trade', form);
    setShowAdd(false);
    setNotice('บันทึกออเดอร์ใหม่เรียบร้อยแล้ว');
    await refresh();
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await apiUploadFile('/api/journal/import-mt5', file);
    setNotice(res.message || 'นำเข้าจาก MT5 สำเร็จ');
    await refresh();
  };

  const handleExportCsv = () => {
    if (!journal?.trades?.length) return;
    const headers = ['Ticket', 'Symbol', 'Side', 'Lots', 'Entry', 'Exit', 'PnL', 'R', 'Setup', 'FollowedPlan', 'ClosedAt'];
    const rows = journal.trades.map((t: any) =>
      [t.ticket, t.symbol, t.side, t.lots, t.entry_price, t.exit_price, t.pnl, t.r_multiple, t.setup_tag, t.followed_plan, t.closed_at].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tlab_trading_journal.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const applyPreset = async (preset: string) => {
    const updated = await apiPost('/api/firewall/config', { preset });
    setFw(updated);
    setNotice(`อัปเดตกฎ Prop-Firm "${preset}" เรียบร้อย — MT5 EA จะล็อกพอร์ตตามกฎนี้ทันที`);
  };

  if (!journal || !fw) {
    return <div className="card text-muted">กำลังโหลดบันทึกการเทรดและเกราะคุมพอร์ต...</div>;
  }

  const { kpis, forensics, equity_curve, daily_calendar, trades } = journal;
  const calMap: Record<string, number> = {};
  daily_calendar.forEach((d: any) => {
    const dayNum = parseInt(d.date.slice(8, 10), 10);
    calMap[dayNum] = (calMap[dayNum] || 0) + d.pnl;
  });

  // Equity & Drawdown SVG points
  const eqVals = equity_curve.map((p: any) => (eqUnit === 'R' ? p.equity_pnl / 200 : eqUnit === '%' ? p.equity_pnl / 100 : p.equity_pnl));
  const minEq = Math.min(0, ...eqVals);
  const maxEq = Math.max(10, ...eqVals);
  const eqLine = eqVals
    .map((v: number, i: number) => {
      const x = 14 + (i / Math.max(1, eqVals.length - 1)) * 550;
      const y = 135 - ((v - minEq) / Math.max(1, maxEq - minEq)) * 115;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const ddVals = equity_curve.map((p: any) => p.drawdown || 0);
  const minDd = Math.min(-100, ...ddVals);
  const ddArea =
    '14,8 ' +
    ddVals
      .map((v: number, i: number) => {
        const x = 14 + (i / Math.max(1, ddVals.length - 1)) * 550;
        const y = 8 + (Math.abs(v) / Math.max(1, Math.abs(minDd))) * 58;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ') +
    ' 564,8';

  return (
    <div className="stack-md">
      <div className="section-heading" style={{ marginBottom: 0 }}>
        <h1>บันทึกการเทรด</h1>
        <div className="section-accent-bar" />
        <p>บันทึกทุกไม้ ดูทำไรขาดทุน สถิติ นิสัยการเทรด และเกราะ MT5 Risk Firewall (เห็นเฉพาะคุณ)</p>
      </div>

      {notice && (
        <div className="card-soft" style={{ borderColor: 'var(--gold)', fontWeight: 600 }}>
          {notice}
        </div>
      )}

      {/* Exact image_8.png Lavender-Tint Action Banner */}
      <div className="card-tint row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>บันทึกการเทรดของฉัน</h2>
          <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12.5 }}>
            เห็นจุดแข็ง จุดอ่อน และจับนิสัย Over-lot / Tilt ที่ทำให้พอร์ตพังโดยอัตโนมัติ
          </p>
        </div>
        <div className="wrap">
          <button className="btn btn-sm" onClick={() => setShowAi(!showAi)}>
            ให้ AI วิเคราะห์บันทึกของฉัน
          </button>
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            นำเข้าจาก MT5
            <input type="file" accept=".csv,.htm,.html" onChange={handleImport} style={{ display: 'none' }} />
          </label>
          <button className="btn btn-sm" onClick={handleExportCsv}>ส่งออก CSV</button>
          <button className="btn btn-sm btn-gold" onClick={() => setShowAdd(!showAdd)}>+ บันทึกเทรด</button>
        </div>
      </div>

      {/* Filters Row (Exact image_8.png!) */}
      <div className="wrap">
        {[
          { d: 7, l: '7 วัน' },
          { d: 30, l: '30 วัน' },
          { d: 90, l: '90 วัน' },
          { d: 0, l: 'ทั้งหมด' },
        ].map((r) => (
          <button key={r.d} className={`pill ${days === r.d ? 'active' : ''}`} onClick={() => setDays(r.d)}>
            {r.l}
          </button>
        ))}
        <span className="text-muted">|</span>
        {[
          { s: 'ALL', l: 'ทุกสินทรัพย์' },
          { s: 'XAUUSD', l: 'ทอง' },
          { s: 'EURUSD', l: 'EURUSD' },
          { s: 'USDJPY', l: 'USDJPY' },
          { s: 'BTCUSD', l: 'BTC' },
        ].map((a) => (
          <button key={a.s} className={`pill ${sym === a.s ? 'active' : ''}`} onClick={() => setSym(a.s)}>
            {a.l}
          </button>
        ))}
      </div>

      {/* Add Trade Form */}
      {showAdd && (
        <form onSubmit={handleAdd} className="card stack-sm">
          <strong>บันทึกออเดอร์ใหม่</strong>
          <div className="grid-4">
            <select className="select" value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value })}>
              <option>XAUUSD</option><option>EURUSD</option><option>USDJPY</option><option>BTCUSD</option>
            </select>
            <select className="select" value={form.side} onChange={(e) => setForm({ ...form, side: e.target.value })}>
              <option>BUY</option><option>SELL</option>
            </select>
            <input className="input mono" type="number" step="0.01" placeholder="Lots" value={form.lots} onChange={(e) => setForm({ ...form, lots: +e.target.value })} />
            <input className="input mono" type="number" placeholder="กำไร/ขาดทุน ($)" value={form.pnl} onChange={(e) => setForm({ ...form, pnl: +e.target.value })} />
          </div>
          <div className="row-between">
            <label style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={form.followed_plan} onChange={(e) => setForm({ ...form, followed_plan: e.target.checked })} />
              เทรดตามแผน (ไม่ Tilt / ไม่ Over-lot)
            </label>
            <button type="submit" className="btn btn-gold btn-sm">บันทึกลง Journal</button>
          </div>
        </form>
      )}

      {/* 8 Exact White KPI Cards (4x2 Grid matching image_8.png!) */}
      <div className="grid-4 mono">
        <div className="card" style={{ padding: 15, background: kpis.net_pnl < 0 ? 'var(--gold-soft)' : 'var(--surface)' }}>
          <div className="text-muted" style={{ fontSize: 12 }}>กำไรสุทธิ</div>
          <div className={kpis.net_pnl >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>
            {kpis.net_pnl >= 0 ? '+' : '-'}${Math.abs(kpis.net_pnl).toLocaleString()}
          </div>
          <div className="text-muted" style={{ fontSize: 11 }}>{kpis.total_trades} ไม้ที่ปิด</div>
        </div>

        <div className="card" style={{ padding: 15 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>Win rate</div>
          <div className="text-green" style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{kpis.win_rate_pct}%</div>
          <div className="text-muted" style={{ fontSize: 11 }}>ชนะ {kpis.wins} · แพ้ {kpis.losses}</div>
        </div>

        <div className="card" style={{ padding: 15 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>Profit factor</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4, color: 'var(--ai-accent)' }}>{kpis.profit_factor}</div>
          <div className="text-muted" style={{ fontSize: 11 }}>กำไรรวม ÷ ขาดทุนรวม</div>
        </div>

        <div className="card" style={{ padding: 15 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>R เฉลี่ยต่อไม้</div>
          <div className="text-green" style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{kpis.avg_r >= 0 ? '+' : ''}{kpis.avg_r}R</div>
          <div className="text-muted" style={{ fontSize: 11 }}>คิดจาก SL ที่ตั้งไว้</div>
        </div>

        <div className="card" style={{ padding: 15 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>คาดหวังต่อไม้</div>
          <div className={kpis.expectancy_usd >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>
            ${kpis.expectancy_usd}
          </div>
          <div className="text-muted" style={{ fontSize: 11 }}>ชนะเฉลี่ย +${kpis.avg_win_usd} · แพ้เฉลี่ย ${kpis.avg_loss_usd}</div>
        </div>

        <div className="card" style={{ padding: 15 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>Drawdown สูงสุด</div>
          <div className="text-red" style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>${kpis.max_drawdown_usd.toLocaleString()}</div>
          <div className="text-muted" style={{ fontSize: 11 }}>ลดลงจากจุดสูงสุด</div>
        </div>

        <div className="card" style={{ padding: 15 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>ไม้ที่เปิดอยู่ (MT5 EA)</div>
          <div className="text-green" style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{fw.telemetry.open_positions || 0}</div>
          <div className="text-muted" style={{ fontSize: 11 }}>{fw.telemetry.connected ? 'MT5 เชื่อมต่อสด' : 'รอ Heartbeat จาก EA'}</div>
        </div>

        <div className="card" style={{ padding: 15 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>ต่อเนื่องตอนนี้</div>
          <div className={kpis.streak_type === 'WIN' ? 'text-green' : 'text-red'} style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>
            {kpis.streak_type === 'WIN' ? `ชนะ ${kpis.streak_count}` : `แพ้ ${kpis.streak_count}`}
          </div>
          <div className="text-muted" style={{ fontSize: 11 }}>
            {kpis.streak_type === 'LOSS' ? 'เปิด Anti-Tilt Lock อัตโนมัติเมื่อครบ 3 ไม้' : 'รักษาจังหวะและคุม Lot คงที่'}
          </div>
        </div>
      </div>

      {/* AI Tilt Forensics + Prop-Firm Challenge Guardian */}
      {showAi && (
        <div className="grid-2">
          <div className="card stack-sm" style={{ borderLeft: '4px solid var(--red)' }}>
            <div className="row-between">
              <strong style={{ fontSize: 15 }}>AI Journal Tilt Forensics (ปิดจุดบอด Over-lot)</strong>
              <span className="tag tag-red">ประหยัดได้ +${forensics.money_saved_with_firewall.toLocaleString()}</span>
            </div>
            <p className="text-muted" style={{ margin: 0, fontSize: 13 }}>{forensics.diagnosis_th}</p>
          </div>

          <div className="card stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 15 }}>Prop-Firm Guardian (คุมพอร์ตกองทุน)</strong>
              <div className="wrap" style={{ gap: 4 }}>
                {Object.entries(fw.presets).map(([k, p]: [string, any]) => (
                  <button
                    key={k}
                    className={`pill ${fw.config.preset === k ? 'active' : ''}`}
                    onClick={() => applyPreset(k)}
                  >
                    {p.name.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>
            <div className="row-between mono" style={{ fontSize: 12 }}>
              <span>Daily DD: <strong>{fw.computed.daily_dd_used_pct}% / {fw.config.daily_dd_limit_pct}%</strong></span>
              <span>Max DD: <strong>{fw.computed.max_dd_used_pct}% / {fw.config.max_dd_limit_pct}%</strong></span>
              <span>Lock: <strong>{fw.config.max_consecutive_losses} แพ้ติด</strong></span>
            </div>
          </div>
        </div>
      )}

      {/* Bottom 2-Col Split: Equity + Underwater DD & Monthly Calendar Grid (Exact image_8.png!) */}
      <div className="grid-2">
        <div className="card stack-sm">
          <div className="row-between">
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>กราฟเงินทุน</h3>
              <div className="text-muted" style={{ fontSize: 12 }}>ผลสะสม {kpis.total_trades} ไม้ที่ปิดแล้ว</div>
            </div>
            <div className="wrap" style={{ gap: 4 }}>
              {(['R', '$', '%'] as const).map((u) => (
                <button key={u} className={`pill ${eqUnit === u ? 'active' : ''}`} onClick={() => setEqUnit(u)}>
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div className="mono" style={{ fontSize: 22, fontWeight: 800, color: kpis.net_pnl >= 0 ? 'var(--green)' : 'var(--red)' }}>
            {eqUnit === '$' ? `$${kpis.net_pnl.toLocaleString()}` : eqUnit === 'R' ? `${(kpis.net_pnl / 200).toFixed(1)}R` : `${(kpis.net_pnl / 100).toFixed(1)}%`}
          </div>

          <svg viewBox="0 0 580 148" style={{ width: '100%', height: 148, background: 'var(--surface-2)', borderRadius: 12 }}>
            <polyline fill="none" stroke="#3b82f6" strokeWidth="2.4" points={eqLine} />
          </svg>

          <div className="row-between" style={{ fontSize: 11.5 }}>
            <span className="text-muted">ย้อนลบจากจุดสูงสุด (Underwater Drawdown)</span>
            <span className="mono text-red">สูงสุด ${kpis.max_drawdown_usd.toLocaleString()}</span>
          </div>
          <svg viewBox="0 0 580 76" style={{ width: '100%', height: 74, background: 'var(--surface-2)', borderRadius: 10 }}>
            <polygon fill="rgba(239,68,68,0.2)" stroke="#ef4444" strokeWidth="1.5" points={ddArea} />
          </svg>
        </div>

        {/* Real 7-Column Monthly P&L Calendar Grid (Exact image_8.png right panel!) */}
        <div className="card stack-sm">
          <div className="row-between">
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ปฏิทินกำไรขาดทุน</h3>
            <span className="tag tag-muted">พฤศจิกายน 2569</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6, textAlign: 'center', fontSize: 11 }} className="text-muted">
            {['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map((d) => <div key={d}>{d}</div>)}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}>
            {Array.from({ length: 30 }, (_, i) => i + 1).map((day) => {
              const pnl = calMap[day];
              const has = pnl !== undefined;
              return (
                <div
                  key={day}
                  className="mono"
                  style={{
                    minHeight: 52,
                    padding: 6,
                    borderRadius: 10,
                    border: `1px solid ${has ? (pnl >= 0 ? 'var(--green)' : 'var(--red)') : 'var(--border)'}`,
                    background: has ? (pnl >= 0 ? 'var(--green-soft)' : 'var(--red-soft)') : 'var(--surface-2)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>{day}</span>
                  {has && (
                    <span style={{ fontSize: 11, fontWeight: 800, color: pnl >= 0 ? 'var(--green)' : 'var(--red)' }}>
                      {pnl >= 0 ? '+' : ''}{Math.abs(pnl) >= 1000 ? `${(pnl / 1000).toFixed(1)}k` : pnl}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="row-between mono" style={{ fontSize: 12, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
            <span>รวมเดือนนี้: <strong className={kpis.net_pnl >= 0 ? 'text-green' : 'text-red'}>${kpis.net_pnl.toLocaleString()}</strong></span>
            <span className="text-muted">{Object.keys(calMap).length} วันที่มีเทรด</span>
          </div>
        </div>
      </div>

      {/* Recent Trades Table */}
      <div className="card" style={{ overflowX: 'auto' }}>
        <strong style={{ fontSize: 15, display: 'block', marginBottom: 10 }}>รายการเทรดล่าสุด</strong>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }} className="mono">
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--muted)', textAlign: 'left' }}>
              <th style={{ padding: 8 }}>Ticket</th>
              <th style={{ padding: 8 }}>สินทรัพย์</th>
              <th style={{ padding: 8 }}>ฝั่ง</th>
              <th style={{ padding: 8 }}>Lots</th>
              <th style={{ padding: 8 }}>เข้า → ออก</th>
              <th style={{ padding: 8 }}>กำไร/ขาดทุน</th>
              <th style={{ padding: 8 }}>Setup / วินัย</th>
            </tr>
          </thead>
          <tbody>
            {trades.slice(0, 10).map((t: any) => (
              <tr key={t.id} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={{ padding: 8 }} className="text-muted">{t.ticket}</td>
                <td style={{ padding: 8, fontWeight: 700 }}>{t.symbol}</td>
                <td style={{ padding: 8 }} className={t.side === 'BUY' ? 'text-green' : 'text-red'}>{t.side}</td>
                <td style={{ padding: 8 }}>{t.lots}</td>
                <td style={{ padding: 8 }}>{t.entry_price} → {t.exit_price}</td>
                <td style={{ padding: 8, fontWeight: 800 }} className={t.pnl >= 0 ? 'text-green' : 'text-red'}>
                  {t.pnl >= 0 ? '+' : ''}${t.pnl}
                </td>
                <td style={{ padding: 8 }}>
                  <span className={`tag ${t.followed_plan ? 'tag-green' : 'tag-red'}`}>
                    {t.followed_plan ? t.setup_tag : `⚠ TILT: ${t.setup_tag}`}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
