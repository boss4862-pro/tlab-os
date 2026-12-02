import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { apiDelete, apiGet, apiPost, apiUploadFile } from '../api';
import { useAuth } from '../auth';
import { handleCloudFallback } from '../cloudFallback';

const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const EMOTIONS = ['สงบตามแผน', 'มั่นใจมีระบบ', 'FOMO / รีบเข้า', 'กลัวตกรถ / ลังเล', 'หัวร้อน / เอาคืน'];
const MISTAKES = ['ไม่มี (ตามแผน)', 'Over-lot / เสี่ยงเกิน', 'ไล่ราคา / เข้าก่อนปิดแท่ง', 'เลื่อน SL / ไม่ยอมคัต', 'เทรดชนข่าวแรง'];

interface Props {
  livePrice?: number;
  onFirewallUpdated?: () => void;
}

export const JournalPage: React.FC<Props> = ({ livePrice, onFirewallUpdated }) => {
  const { user, isAdmin, openAuthModal } = useAuth();
  const [journal, setJournal] = useState<any>(null);
  const [fw, setFw] = useState<any>(null);
  const [days, setDays] = useState(90);
  const [sym, setSym] = useState('ALL');
  const [eqUnit, setEqUnit] = useState<'$' | 'R' | '%'>('$');
  const [showAdd, setShowAdd] = useState(false);
  const [notice, setNotice] = useState('');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [customBal, setCustomBal] = useState('');
  const [customRisk, setCustomRisk] = useState('');

  // Dynamic real current month/year for calendar
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth()); // 0-indexed

  const [form, setForm] = useState({
    symbol: 'XAUUSD',
    side: 'BUY',
    lots: 0.25,
    entry_price: livePrice ? +livePrice.toFixed(2) : 3640,
    exit_price: livePrice ? +(livePrice + 15).toFixed(2) : 3655,
    pnl: 375,
    risk_usd: 200,
    session: 'NY',
    setup_tag: 'PB_TREND',
    emotion_pre: 'สงบตามแผน',
    emotion_post: 'สงบตามแผน',
    mistake_tag: 'ไม่มี (ตามแผน)',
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
    if (f?.config) {
      setCustomBal(String(f.config.account_balance || 10000));
      setCustomRisk(String(f.config.max_risk_per_trade_pct || 1.0));
    }
  };

  useEffect(() => {
    refresh(sym, days);
  }, [sym, days]);

  const autoCalcPnl = () => {
    const mult = form.symbol === 'XAUUSD' ? 100 : form.symbol === 'EURUSD' ? 100000 : form.symbol === 'USDJPY' ? 660 : 1;
    const diff = form.side === 'BUY' ? form.exit_price - form.entry_price : form.entry_price - form.exit_price;
    const estPnl = +(diff * form.lots * mult).toFixed(2);
    setForm((prev) => ({ ...prev, pnl: estPnl }));
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const packedNotes = `[Pre:${form.emotion_pre}|Post:${form.emotion_post}|Mistake:${form.mistake_tag}] ${form.notes}`.trim();
    try {
      await apiPost('/api/journal/trade', { ...form, notes: packedNotes });
      setShowAdd(false);
      setNotice('บันทึกออเดอร์พร้อม Risk, อารมณ์ และแท็กความผิดพลาดเรียบร้อยแล้ว');
      await refresh();
    } catch (err: any) {
      setNotice(err?.message || 'กรุณาเข้าสู่ระบบก่อนบันทึกออเดอร์ส่วนตัว');
      if (!user) openAuthModal('login');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiDelete(`/api/journal/trade/${id}`);
      setNotice('ลบรายการเทรดเรียบร้อยแล้ว');
      await refresh();
    } catch (err: any) {
      setNotice(err?.message || 'ไม่สามารถลบรายการตัวอย่างได้ — กรุณาเข้าสู่ระบบเพื่อจัดการพอร์ตส่วนตัว');
    }
  };

  const handleReset = async () => {
    if (!window.confirm('ต้องการล้างข้อมูลเทรดส่วนตัวทั้งหมดเพื่อเริ่มบันทึกพอร์ตจริงใช่ไหม?')) return;
    try {
      const res = await apiPost('/api/journal/reset');
      setNotice(res.message || 'ล้างข้อมูลเรียบร้อย');
      await refresh();
    } catch (err: any) {
      setNotice(err?.message || 'กรุณาเข้าสู่ระบบก่อนล้างประวัติส่วนตัว');
      if (!user) openAuthModal('login');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await apiUploadFile('/api/journal/import-mt5', file);
    setNotice(res.message || 'นำเข้าจาก MT5 สำเร็จ');
    e.target.value = '';
    await refresh();
  };

  const handleExportCsv = () => {
    if (!journal?.trades?.length) return;
    const headers = ['Ticket', 'Symbol', 'Side', 'Lots', 'Entry', 'Exit', 'PnL', 'RiskUSD', 'R', 'Session', 'Setup', 'FollowedPlan', 'Notes', 'ClosedAt'];
    const rows = journal.trades.map((t: any) =>
      [t.ticket, t.symbol, t.side, t.lots, t.entry_price, t.exit_price, t.pnl, t.risk_usd, t.r_multiple, t.session, t.setup_tag, t.followed_plan, `"${String(t.notes || '').replace(/"/g, "'")}"`, t.closed_at].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tlab_journal_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const applyPreset = async (preset: string) => {
    const updated = isAdmin
      ? await apiPost('/api/firewall/config', { preset })
      : await handleCloudFallback('POST', '/api/firewall/config', { preset });
    setFw(updated);
    if (updated?.config) {
      setCustomBal(String(updated.config.account_balance));
      setCustomRisk(String(updated.config.max_risk_per_trade_pct));
    }
    setNotice(
      isAdmin
        ? `ตั้งค่า Global Risk Firewall "${preset}" เรียบร้อย`
        : `บันทึกโปรไฟล์ความเสี่ยงส่วนตัว "${preset}" บนเครื่องนี้เรียบร้อย — อัปเดต Lot Calculator แล้ว ✓`
    );
    onFirewallUpdated?.();
  };

  const saveCustomFirewall = async () => {
    const bal = Math.max(100, parseFloat(customBal) || 10000);
    const rPct = Math.max(0.1, Math.min(10, parseFloat(customRisk) || 1.0));
    const payload = {
      preset: fw?.config?.preset || 'tlab_v308_live',
      account_balance: bal,
      max_risk_per_trade_pct: rPct,
    };
    const updated = isAdmin
      ? await apiPost('/api/firewall/config', payload)
      : await handleCloudFallback('POST', '/api/firewall/config', payload);
    setFw(updated);
    setNotice(`บันทึกทุนพอร์ต $${bal.toLocaleString()} · เสี่ยง ${rPct}%/ไม้ เรียบร้อย — อัปเดตการคำนวณ Lot ทั้งระบบแล้ว ✓`);
    onFirewallUpdated?.();
  };

  if (!journal || !fw) {
    return <div className="card text-muted">กำลังโหลดบันทึกการเทรดและเกราะคุมพอร์ต...</div>;
  }

  const { kpis, forensics, equity_curve, daily_calendar, trades } = journal;

  // TLaB Institutional Analytics Breakdown: Setup, Session & Mistake Cost ($)
  const setupMap: Record<string, { trades: number; wins: number; pnl: number }> = {};
  const sessionMap: Record<string, { trades: number; wins: number; pnl: number }> = {};
  const mistakeMap: Record<string, { count: number; cost: number }> = {};
  trades.forEach((t: any) => {
    const sk = t.setup_tag || 'General';
    if (!setupMap[sk]) setupMap[sk] = { trades: 0, wins: 0, pnl: 0 };
    setupMap[sk].trades += 1;
    if (t.pnl > 0) setupMap[sk].wins += 1;
    setupMap[sk].pnl += Number(t.pnl || 0);

    const se = t.session || 'NY';
    if (!sessionMap[se]) sessionMap[se] = { trades: 0, wins: 0, pnl: 0 };
    sessionMap[se].trades += 1;
    if (t.pnl > 0) sessionMap[se].wins += 1;
    sessionMap[se].pnl += Number(t.pnl || 0);

    const noteStr = String(t.notes || '');
    const mMatch = noteStr.match(/Mistake:([^\]|]+)/);
    const mk = mMatch ? mMatch[1].trim() : (!t.followed_plan ? 'Over-lot / นอกแผน (Tilt)' : 'ไม่มี (ตามแผน)');
    if (mk !== 'ไม่มี (ตามแผน)') {
      if (!mistakeMap[mk]) mistakeMap[mk] = { count: 0, cost: 0 };
      mistakeMap[mk].count += 1;
      mistakeMap[mk].cost += Number(t.pnl || 0);
    }
  });

  // Dynamic calendar cells for selected (calYear, calMonth)
  const firstDayOfWeek = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const prefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
  const calMap: Record<number, number> = {};
  let monthNet = 0;
  daily_calendar.forEach((d: any) => {
    if (d.date.startsWith(prefix)) {
      const dayNum = parseInt(d.date.slice(8, 10), 10);
      calMap[dayNum] = (calMap[dayNum] || 0) + d.pnl;
      monthNet += d.pnl;
    }
  });

  const selectedDayTrades = selectedDay
    ? trades.filter((t: any) => String(t.closed_at).slice(0, 10) === selectedDay)
    : [];

  const shiftMonth = (delta: number) => {
    const d = new Date(calYear, calMonth + delta, 1);
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth());
    setSelectedDay(null);
  };

  // Accurate equity curve using actual account balance (%) and actual cumulative R
  const acctBalance = Math.max(100, Number(fw.config?.account_balance || 10000));
  const tradesChrono = [...trades].reverse();
  let cumR = 0;
  const cumRSeries = tradesChrono.map((t: any) => {
    cumR += Number(t.r_multiple || 0);
    return +cumR.toFixed(2);
  });
  const eqVals =
    eqUnit === 'R'
      ? cumRSeries
      : equity_curve.map((p: any) => (eqUnit === '%' ? +((p.equity_pnl / acctBalance) * 100).toFixed(2) : p.equity_pnl));
  const minEq = Math.min(0, ...eqVals);
  const maxEq = Math.max(eqUnit === 'R' ? 2 : eqUnit === '%' ? 2 : 10, ...eqVals);
  const eqLine = eqVals
    .map((v: number, i: number) => {
      const x = 14 + (i / Math.max(1, eqVals.length - 1)) * 550;
      const y = 135 - ((v - minEq) / Math.max(0.1, maxEq - minEq)) * 115;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const ddVals = equity_curve.map((p: any) => p.drawdown || 0);
  const minDd = Math.min(-100, ...ddVals);
  const ddArea =
    ddVals.length > 0
      ? '14,8 ' +
        ddVals
          .map((v: number, i: number) => {
            const x = 14 + (i / Math.max(1, ddVals.length - 1)) * 550;
            const y = 8 + (Math.abs(v) / Math.max(1, Math.abs(minDd))) * 58;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ') +
        ' 564,8'
      : '';

  return (
    <div className="stack-md">
      {!user && journal?.is_demo && (
        <div className="card-soft row-between" style={{ borderLeft: '4px solid var(--gold)', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ fontSize: 12.5 }}>
            <strong>โหมดตัวอย่าง (Demo Journal):</strong> ข้อมูลด้านล่างเป็นชุดสาธิตสาธารณะ — เข้าสู่ระบบเพื่อบันทึกพอร์ตส่วนตัวและนำเข้าไฟล์ MT5 ของคุณเองแบบเป็นความลับ 100%
          </div>
          <button className="btn btn-gold btn-sm" onClick={() => openAuthModal('login')}>
            เข้าสู่ระบบ / สมัครฟรี
          </button>
        </div>
      )}
      {notice && <div className="card-soft" style={{ borderColor: 'var(--gold)', fontWeight: 600 }}>{notice}</div>}

      {/* Action Header */}
      <div className="card-tint row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>บันทึกการเทรด (Journal Pro) &amp; เกราะคุมพอร์ต MT5</h1>
          <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12.5 }}>
            รู้ว่ากำไรมาจาก Setup/Session ไหน · ขาดทุนเพราะอารมณ์หรือความผิดพลาดข้อไหน · กดดูรายวันในปฏิทิน + นำเข้า MT5
          </p>
        </div>
        <div className="wrap">
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            นำเข้าจาก MT5 (CSV/HTML)
            <input type="file" accept=".csv,.htm,.html" onChange={handleImport} style={{ display: 'none' }} />
          </label>
          <button className="btn btn-sm" onClick={handleExportCsv}>ส่งออก CSV</button>
          <button className="btn btn-sm" onClick={() => window.print()}>พิมพ์รายงาน PDF</button>
          <button className="btn btn-sm" onClick={handleReset}>ล้างข้อมูลตัวอย่าง</button>
          <button className="btn btn-sm btn-gold" onClick={() => setShowAdd(!showAdd)}>+ บันทึกเทรด</button>
        </div>
      </div>

      {/* Filters */}
      <div className="wrap">
        {[{ d: 7, l: '7 วัน' }, { d: 30, l: '30 วัน' }, { d: 90, l: '90 วัน' }, { d: 0, l: 'ทั้งหมด' }].map((r) => (
          <button key={r.d} className={`pill ${days === r.d ? 'active' : ''}`} onClick={() => setDays(r.d)}>{r.l}</button>
        ))}
        <span className="text-muted">|</span>
        {[{ s: 'ALL', l: 'ทุกสินทรัพย์' }, { s: 'XAUUSD', l: 'ทอง' }, { s: 'EURUSD', l: 'EURUSD' }, { s: 'USDJPY', l: 'USDJPY' }, { s: 'BTCUSD', l: 'BTC' }].map((a) => (
          <button key={a.s} className={`pill ${sym === a.s ? 'active' : ''}`} onClick={() => setSym(a.s)}>{a.l}</button>
        ))}
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="card stack-sm">
          <strong>บันทึกออเดอร์ใหม่ (Setup · อารมณ์ก่อน/หลัง · แท็กความผิดพลาด · บทเรียน)</strong>
          <div className="grid-4">
            <select className="select" value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value })}>
              <option>XAUUSD</option><option>EURUSD</option><option>USDJPY</option><option>BTCUSD</option>
            </select>
            <select className="select" value={form.side} onChange={(e) => setForm({ ...form, side: e.target.value })}>
              <option>BUY</option><option>SELL</option>
            </select>
            <select className="select" value={form.session} onChange={(e) => setForm({ ...form, session: e.target.value })}>
              <option value="Asia">Asia Session</option>
              <option value="London">London Killzone</option>
              <option value="NY">NY Overlap</option>
            </select>
            <input className="input mono" type="number" placeholder="กำไร/ขาดทุน ($)" value={form.pnl} onChange={(e) => setForm({ ...form, pnl: +e.target.value })} />
          </div>
          <div className="grid-4">
            <input className="input mono" type="number" step="0.01" placeholder="Lots" value={form.lots} onChange={(e) => setForm({ ...form, lots: +e.target.value })} />
            <input className="input mono" type="number" step="0.01" placeholder="ราคาเข้า" value={form.entry_price} onChange={(e) => setForm({ ...form, entry_price: +e.target.value })} />
            <input className="input mono" type="number" step="0.01" placeholder="ราคาออก" value={form.exit_price} onChange={(e) => setForm({ ...form, exit_price: +e.target.value })} />
            <input className="input mono" type="number" step="1" placeholder="ความเสี่ยงตั้งต้น Risk ($)" value={form.risk_usd} onChange={(e) => setForm({ ...form, risk_usd: Math.max(1, +e.target.value) })} />
          </div>
          <div className="grid-4">
            <input className="input" placeholder="Setup Tag (เช่น PB_TREND)" value={form.setup_tag} onChange={(e) => setForm({ ...form, setup_tag: e.target.value })} />
            <select className="select" value={form.emotion_pre} onChange={(e) => setForm({ ...form, emotion_pre: e.target.value })}>
              {EMOTIONS.map((em) => <option key={em} value={em}>อารมณ์ก่อนเข้า: {em}</option>)}
            </select>
            <select className="select" value={form.emotion_post} onChange={(e) => setForm({ ...form, emotion_post: e.target.value })}>
              {EMOTIONS.map((em) => <option key={em} value={em}>อารมณ์หลังปิด: {em}</option>)}
            </select>
            <select
              className="select"
              value={form.mistake_tag}
              onChange={(e) => setForm({ ...form, mistake_tag: e.target.value, followed_plan: e.target.value === 'ไม่มี (ตามแผน)' })}
            >
              {MISTAKES.map((m) => <option key={m} value={m}>ความผิดพลาด: {m}</option>)}
            </select>
          </div>
          <div className="wrap" style={{ gap: 8 }}>
            <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="บทเรียน / หมายเหตุ" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            <button type="button" className="pill" onClick={autoCalcPnl} title="คำนวณ P&L จาก Entry → Exit และ Lots อัตโนมัติ">
              คำนวณ P&amp;L อัตโนมัติ
            </button>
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

      {/* 8 KPI Cards */}
      <div className="grid-4 mono">
        <div className="card" style={{ padding: 14 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>กำไรสุทธิ ({kpis.total_trades} ไม้)</div>
          <div className={kpis.net_pnl >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>
            {kpis.net_pnl >= 0 ? '+' : '-'}${Math.abs(kpis.net_pnl).toLocaleString()}
          </div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>Win rate ({kpis.wins}W / {kpis.losses}L)</div>
          <div className="text-green" style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{kpis.win_rate_pct}%</div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>Profit factor</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4, color: 'var(--ai-accent)' }}>{kpis.profit_factor}</div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>R เฉลี่ยต่อไม้</div>
          <div className={kpis.avg_r >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{kpis.avg_r >= 0 ? '+' : ''}{kpis.avg_r}R</div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>คาดหวังต่อไม้ (EV)</div>
          <div className={kpis.expectancy_usd >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>${kpis.expectancy_usd}</div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>Drawdown สูงสุด</div>
          <div className="text-red" style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>${kpis.max_drawdown_usd.toLocaleString()}</div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>เฉลี่ยชนะ / แพ้</div>
          <div style={{ fontSize: 15, fontWeight: 800, marginTop: 6 }}>+${kpis.avg_win_usd} / ${kpis.avg_loss_usd}</div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>ต่อเนื่องตอนนี้</div>
          <div className={kpis.streak_type === 'WIN' ? 'text-green' : kpis.streak_type === 'LOSS' ? 'text-red' : 'text-muted'} style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
            {kpis.streak_type === 'WIN' ? `ชนะ ${kpis.streak_count}` : kpis.streak_type === 'LOSS' ? `แพ้ ${kpis.streak_count}` : '—'}
          </div>
        </div>
      </div>

      {/* TLaB Institutional Analytics: Setup Performance + Session Breakdown + Mistake Cost ($) */}
      <div className="grid-3">
        <div className="card stack-sm">
          <strong style={{ fontSize: 14 }}>สถิติแยกตาม Setup (ทำเงินจากท่าไหน?)</strong>
          {Object.entries(setupMap).map(([name, st]) => (
            <div key={name} className="card-soft row-between mono" style={{ padding: '7px 10px', fontSize: 12 }}>
              <span><strong>{name}</strong> ({st.trades} ไม้ · WR {Math.round((st.wins / st.trades) * 100)}%)</span>
              <strong className={st.pnl >= 0 ? 'text-green' : 'text-red'}>{st.pnl >= 0 ? '+' : ''}${st.pnl.toFixed(0)}</strong>
            </div>
          ))}
        </div>

        <div className="card stack-sm">
          <strong style={{ fontSize: 14 }}>สถิติแยกตามช่วงตลาด (Session)</strong>
          {Object.entries(sessionMap).map(([name, st]) => (
            <div key={name} className="card-soft row-between mono" style={{ padding: '7px 10px', fontSize: 12 }}>
              <span><strong>{name}</strong> ({st.trades} ไม้ · WR {Math.round((st.wins / st.trades) * 100)}%)</span>
              <strong className={st.pnl >= 0 ? 'text-green' : 'text-red'}>{st.pnl >= 0 ? '+' : ''}${st.pnl.toFixed(0)}</strong>
            </div>
          ))}
        </div>

        <div className="card stack-sm">
          <strong style={{ fontSize: 14 }}>ราคาของความผิดพลาด (Mistake Cost)</strong>
          {Object.keys(mistakeMap).length === 0 ? (
            <div className="card-soft text-green" style={{ fontSize: 12 }}>ยอดเยี่ยม! ยังไม่มีต้นทุนจากความผิดพลาดนอกแผน</div>
          ) : (
            Object.entries(mistakeMap).map(([name, st]) => (
              <div key={name} className="card-soft row-between mono" style={{ padding: '7px 10px', fontSize: 12, borderLeft: '3px solid var(--red)' }}>
                <span>⚠ {name} ({st.count} ครั้ง)</span>
                <strong className="text-red">${st.cost.toFixed(0)}</strong>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Tilt Forensics + Prop-Firm / TLaB v3.08 Guardian */}
      <div className="grid-2">
        <div className="card stack-sm" style={{ borderLeft: `4px solid ${forensics.has_tilt_warning ? 'var(--red)' : 'var(--green)'}` }}>
          <div className="row-between">
            <strong style={{ fontSize: 15 }}>TLaB Tilt Forensics (จับ Over-lot / ไม้นอกแผน)</strong>
            <span className={`tag ${forensics.has_tilt_warning ? 'tag-red' : 'tag-green'}`}>
              {forensics.has_tilt_warning ? `ประหยัดได้ +$${forensics.money_saved_with_firewall.toLocaleString()}` : 'วินัยดีเยี่ยม'}
            </span>
          </div>
          <p className="text-muted" style={{ margin: 0, fontSize: 13 }}>{forensics.diagnosis_th}</p>
        </div>

        <div className="card stack-sm">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 15 }}>Prop-Firm &amp; TLaB v3.08 Guardian</strong>
            <div className="wrap" style={{ gap: 4 }}>
              {Object.entries(fw.presets).map(([k, p]: [string, any]) => (
                <button key={k} className={`pill ${fw.config.preset === k ? 'active' : ''}`} onClick={() => applyPreset(k)}>
                  {p.name}
                </button>
              ))}
            </div>
          </div>
          <div className="row-between mono" style={{ fontSize: 12 }}>
            <span>Risk/Trade: <strong>{fw.config.max_risk_per_trade_pct}%</strong></span>
            <span>Daily DD ใช้ไป: <strong>{fw.computed?.daily_dd_used_pct ?? 0}% / {fw.config.daily_dd_limit_pct}%</strong></span>
            <span>Max DD: <strong>{fw.config.max_dd_limit_pct}%</strong></span>
            <span>Anti-Tilt: <strong>{fw.telemetry?.consecutive_losses ?? 0}/{fw.config.max_consecutive_losses} แพ้ติด</strong></span>
          </div>
          <div className="wrap mono" style={{ gap: 6, paddingTop: 4, borderTop: '1px solid var(--border)', fontSize: 11.5 }}>
            <span className="text-muted">ปรับทุนจริง ($):</span>
            <input className="input mono" style={{ width: 98, padding: '4px 8px', fontSize: 12 }} type="number" value={customBal} onChange={(e) => setCustomBal(e.target.value)} />
            <span className="text-muted">เสี่ยง (%):</span>
            <input className="input mono" style={{ width: 64, padding: '4px 8px', fontSize: 12 }} type="number" step="0.1" value={customRisk} onChange={(e) => setCustomRisk(e.target.value)} />
            <button type="button" className="btn btn-gold btn-sm" onClick={saveCustomFirewall}>บันทึก &amp; อัปเดต Lot ทั้งเว็บ</button>
          </div>
        </div>
      </div>

      {/* Equity Curve + Interactive Clickable Monthly Calendar */}
      <div className="grid-2">
        <div className="card stack-sm">
          <div className="row-between">
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>กราฟเงินทุน &amp; Drawdown</h3>
            <div className="wrap" style={{ gap: 4 }}>
              {(['R', '$', '%'] as const).map((u) => (
                <button key={u} className={`pill ${eqUnit === u ? 'active' : ''}`} onClick={() => setEqUnit(u)}>{u}</button>
              ))}
            </div>
          </div>
          <svg viewBox="0 0 580 148" style={{ width: '100%', height: 148, background: 'var(--surface-2)', borderRadius: 12 }}>
            {eqLine && <polyline fill="none" stroke="#3b82f6" strokeWidth="2.4" points={eqLine} />}
          </svg>
          <svg viewBox="0 0 580 76" style={{ width: '100%', height: 74, background: 'var(--surface-2)', borderRadius: 10 }}>
            {ddArea && <polygon fill="rgba(239,68,68,0.2)" stroke="#ef4444" strokeWidth="1.5" points={ddArea} />}
          </svg>
        </div>

        <div className="card stack-sm">
          <div className="row-between">
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>ปฏิทินกำไรขาดทุน (กดวันเพื่อดูเทรด)</h3>
            </div>
            <div className="wrap" style={{ gap: 6 }}>
              <button className="btn btn-sm" onClick={() => shiftMonth(-1)}>‹</button>
              <span className="tag tag-muted">{THAI_MONTHS[calMonth]} {calYear + 543}</span>
              <button className="btn btn-sm" onClick={() => shiftMonth(1)}>›</button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5, textAlign: 'center', fontSize: 11 }} className="text-muted">
            {['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map((d) => <div key={d}>{d}</div>)}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5 }}>
            {Array.from({ length: firstDayOfWeek }).map((_, i) => <div key={`e${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
              const pnl = calMap[day];
              const has = pnl !== undefined;
              const isoDay = `${prefix}-${String(day).padStart(2, '0')}`;
              const isSel = selectedDay === isoDay;
              return (
                <div
                  key={day}
                  className="mono"
                  onClick={() => setSelectedDay(isSel ? null : isoDay)}
                  style={{
                    minHeight: 48,
                    padding: 5,
                    borderRadius: 9,
                    cursor: 'pointer',
                    border: `1.5px solid ${isSel ? 'var(--gold)' : has ? (pnl >= 0 ? 'var(--green)' : 'var(--red)') : 'var(--border)'}`,
                    background: has ? (pnl >= 0 ? 'var(--green-soft)' : 'var(--red-soft)') : 'var(--surface-2)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ fontSize: 10, color: 'var(--muted)' }}>{day}</span>
                  {has && (
                    <span style={{ fontSize: 10.5, fontWeight: 800, color: pnl >= 0 ? 'var(--green)' : 'var(--red)' }}>
                      {pnl >= 0 ? '+' : ''}{Math.abs(pnl) >= 1000 ? `${(pnl / 1000).toFixed(1)}k` : pnl}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {selectedDay && (
            <div className="card-soft stack-sm" style={{ gap: 4, borderLeft: '3px solid var(--gold)', fontSize: 12 }}>
              <div className="row-between">
                <strong>รายละเอียดวันที่ {selectedDay} ({selectedDayTrades.length} ไม้)</strong>
                <button className="pill" style={{ fontSize: 10 }} onClick={() => setSelectedDay(null)}>ปิด</button>
              </div>
              {selectedDayTrades.length === 0 ? (
                <div className="text-muted">ไม่มีออเดอร์ที่ปิดในวันนี้</div>
              ) : (
                selectedDayTrades.map((t: any) => (
                  <div key={t.id} className="row-between mono">
                    <span>{t.symbol} {t.side} {t.lots}L ({t.setup_tag})</span>
                    <strong className={t.pnl >= 0 ? 'text-green' : 'text-red'}>{t.pnl >= 0 ? '+' : ''}${t.pnl}</strong>
                  </div>
                ))
              )}
            </div>
          )}

          <div className="row-between mono" style={{ fontSize: 12, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
            <span>รวมเดือนนี้: <strong className={monthNet >= 0 ? 'text-green' : 'text-red'}>${monthNet.toLocaleString()}</strong></span>
            <span className="text-muted">{Object.keys(calMap).length} วันที่มีเทรด</span>
          </div>
        </div>
      </div>

      {/* Trade List with Delete Button */}
      <div className="card" style={{ overflowX: 'auto' }}>
        <strong style={{ fontSize: 15, display: 'block', marginBottom: 10 }}>ประวัติการเทรด ({trades.length} รายการ)</strong>
        {trades.length === 0 ? (
          <div className="text-muted" style={{ fontSize: 13 }}>ยังไม่มีรายการ — กด "+ บันทึกเทรด" หรือ "นำเข้าจาก MT5" เพื่อเริ่มต้น</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }} className="mono">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--muted)', textAlign: 'left' }}>
                <th style={{ padding: 8 }}>วันที่</th>
                <th style={{ padding: 8 }}>สินทรัพย์</th>
                <th style={{ padding: 8 }}>ฝั่ง</th>
                <th style={{ padding: 8 }}>Lots</th>
                <th style={{ padding: 8 }}>เข้า → ออก</th>
                <th style={{ padding: 8 }}>กำไร/ขาดทุน</th>
                <th style={{ padding: 8 }}>Setup / วินัย</th>
                <th style={{ padding: 8 }}></th>
              </tr>
            </thead>
            <tbody>
              {trades.slice(0, 30).map((t: any) => (
                <tr key={t.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: 8 }} className="text-muted">{String(t.closed_at).slice(0, 10)}</td>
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
                  <td style={{ padding: 8 }}>
                    <button className="btn btn-sm" onClick={() => handleDelete(t.id)} title="ลบรายการ">
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* MT5 Pending Plans & Firewall Audit Queue */}
      {fw.recent_plans?.length > 0 && (
        <div className="card stack-sm" style={{ overflowX: 'auto' }}>
          <div className="row-between">
            <strong style={{ fontSize: 15 }}>คิวคำสั่งเข้า MT5 EA &amp; ประวัติการตรวจ Firewall ({fw.recent_plans.length} รายการ)</strong>
            <span className="tag tag-ai mono">Human-in-the-Loop Audit</span>
          </div>
          <div className="stack-sm mono" style={{ gap: 6, fontSize: 12 }}>
            {fw.recent_plans.slice(0, 8).map((pl: any) => (
              <div
                key={pl.id}
                className="card-soft row-between"
                style={{
                  borderLeft: `4px solid ${pl.firewall_status === 'APPROVED' ? 'var(--green)' : 'var(--red)'}`,
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <div>
                  <strong>#{pl.id} {pl.order_type} {pl.symbol}</strong> · {pl.lots} Lots @ {pl.entry_price} (SL {pl.sl_price} / TP1 {pl.tp1_price})
                </div>
                <span className={`tag ${pl.firewall_status === 'APPROVED' ? 'tag-green' : 'tag-red'}`}>
                  {pl.status} · {pl.firewall_reason || pl.firewall_status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
