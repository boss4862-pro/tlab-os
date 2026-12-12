import React, { useState } from 'react';
import { Check, Download, Info, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react';
import type { PlanResultsFeed } from './types';

interface Props {
  results: PlanResultsFeed | null;
  compact?: boolean;
}

const fmtSigned = (n: number) => `${n >= 0 ? '+' : '-'}$${Math.abs(n).toFixed(2)}`;

function downloadShareCardPng(results: PlanResultsFeed) {
  const s = results.summary;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Institutional dark obsidian canvas (clean, no neon AI slop)
  ctx.fillStyle = '#0c0f14';
  ctx.fillRect(0, 0, 1080, 1080);

  // Subtle gold hairline frame
  ctx.strokeStyle = 'rgba(212, 168, 67, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(44, 44, 992, 992);

  // Top brand capsule
  ctx.fillStyle = '#141923';
  ctx.fillRect(88, 88, 430, 52);
  ctx.strokeStyle = 'rgba(212, 168, 67, 0.45)';
  ctx.strokeRect(88, 88, 430, 52);
  ctx.fillStyle = '#d4a843';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('TRADE LIKE A BOSS · VERIFIED LEDGER', 110, 121);

  ctx.fillStyle = '#8e98a8';
  ctx.font = '500 20px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`อัปเดต ${results.updated_at_ict || ''}`, 992, 121);
  ctx.textAlign = 'left';

  // Title
  ctx.fillStyle = '#f5f6f8';
  ctx.font = '700 46px system-ui, sans-serif';
  ctx.fillText('สรุปผลตรวจแผนทองคำจริง', 88, 226);
  ctx.fillStyle = '#9aa4b2';
  ctx.font = '400 24px system-ui, sans-serif';
  ctx.fillText('บันทึกอัตโนมัติจากระบบ 3 รอบ + แผนเปลี่ยนหน้า (แสดงผลทั้งชนะ เท่าทุน และแพ้)', 88, 270);

  // 4 Primary KPI boxes
  const cards = [
    { label: 'ไม้ที่เข้าจริงทั้งหมด', val: `${s.executed_count} ไม้`, sub: `ชนะ ${s.wins} · เท่าทุน ${s.bes} · แพ้ ${s.losses}`, color: '#f5f6f8' },
    { label: 'อัตราชนะ (ไม่นับ BE)', val: `${s.win_rate_ex_be_pct}%`, sub: `ไม่แพ้ (Win+BE) ${s.win_or_be_pct}%`, color: '#d4a843' },
    { label: 'ผลรวมสุทธิทุกรอบ', val: fmtSigned(s.total_net_usd), sub: `โหมดความเสี่ยง: ${s.risk_mode}`, color: s.total_net_usd >= 0 ? '#16a374' : '#dc4c4c' },
    { label: 'เฉลี่ยบวกสูงสุด (MFE)', val: `+$${s.win_avg_mfe_usd.toFixed(0)}`, sub: `ถอยเฉลี่ยไม้ชนะ -$${s.win_avg_mae_usd.toFixed(0)}`, color: '#16a374' },
  ];

  cards.forEach((c, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 88 + col * 462;
    const y = 320 + row * 178;
    ctx.fillStyle = '#121721';
    ctx.fillRect(x, y, 442, 156);
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.strokeRect(x, y, 442, 156);
    ctx.fillStyle = '#8e98a8';
    ctx.font = '500 20px system-ui, sans-serif';
    ctx.fillText(c.label, x + 28, y + 42);
    ctx.fillStyle = c.color;
    ctx.font = '700 44px monospace';
    ctx.fillText(c.val, x + 28, y + 98);
    ctx.fillStyle = '#9aa4b2';
    ctx.font = '400 18px system-ui, sans-serif';
    ctx.fillText(c.sub, x + 28, y + 132);
  });

  // Session breakdown table
  ctx.fillStyle = '#d4a843';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('ผลแยกตามรอบวิเคราะห์ (Morning · London · Post-News · Switch)', 88, 725);

  let rowY = 768;
  results.by_session.slice(0, 4).forEach((row) => {
    ctx.fillStyle = '#121721';
    ctx.fillRect(88, rowY - 30, 904, 46);
    ctx.fillStyle = '#f5f6f8';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText(row.label_th, 108, rowY);
    ctx.fillStyle = '#9aa4b2';
    ctx.font = '500 19px monospace';
    ctx.fillText(`${row.trades} ไม้ (${row.wins}W / ${row.bes}BE / ${row.losses}L)`, 460, rowY);
    ctx.fillStyle = row.net_usd >= 0 ? '#16a374' : '#dc4c4c';
    ctx.textAlign = 'right';
    ctx.font = '700 21px monospace';
    ctx.fillText(fmtSigned(row.net_usd), 968, rowY);
    ctx.textAlign = 'left';
    rowY += 54;
  });

  // Footer disclaimer
  ctx.fillStyle = '#737d8c';
  ctx.font = '400 17px system-ui, sans-serif';
  ctx.fillText('tlabgold.com · บทวิเคราะห์และสถิติเพื่อการศึกษาประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน', 88, 1006);

  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `tlab-plan-results-${(results.updated_at_ict || 'latest').slice(0, 10)}.png`;
  a.click();
}

export const PlanResultsLedger: React.FC<Props> = ({ results, compact = false }) => {
  const [view, setView] = useState<'sessions' | 'trades' | 'rules'>('sessions');
  const [savedNotice, setSavedNotice] = useState(false);

  if (!results) {
    return (
      <section className="v12-card" id="desk-results-section">
        <div className="v12-eyebrow">VERIFIED PLAN LEDGER</div>
        <h2 className="v12-h2">ผลลัพธ์แผนเทรดโปร่งใส</h2>
        <p className="v12-muted">กำลังโหลดสถิติผลลัพธ์จริงจากระบบบันทึกแผน...</p>
      </section>
    );
  }

  const s = results.summary;

  const handleSave = () => {
    downloadShareCardPng(results);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2600);
  };

  return (
    <section className="v12-card" id="desk-results-section">
      <div className="v12-section-head">
        <div>
          <div className="v12-eyebrow">VERIFIED PLAN LEDGER · ตรวจผลจริงโปร่งใสทุกไม้</div>
          <h2 className="v12-h2">ผลลัพธ์แผนเทรดจริง (อัปเดต {results.updated_at_ict})</h2>
        </div>
        <div className="v12-head-actions">
          <button type="button" className="v12-btn-primary" onClick={handleSave}>
            {savedNotice ? <Check size={14} /> : <Download size={14} />}
            <span>{savedNotice ? 'บันทึกการ์ด PNG แล้ว' : 'บันทึกรูป · แชร์ผล'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="v12-kpi-grid">
        <div className="v12-kpi-box">
          <span className="v12-muted tiny">ไม้ที่เข้าจริงทั้งหมด</span>
          <b className="mono v12-kpi-val">{s.executed_count} ไม้</b>
          <span className="v12-muted tiny">
            ชนะ {s.wins} · เท่าทุน (BE) {s.bes} · แพ้ {s.losses}
          </span>
        </div>

        <div className="v12-kpi-box">
          <span className="v12-muted tiny">อัตราชนะ (ไม่นับ BE)</span>
          <b className="mono v12-kpi-val">{s.win_rate_ex_be_pct}%</b>
          <span className="v12-muted tiny">ไม่แพ้ (Win + BE) {s.win_or_be_pct}%</span>
        </div>

        <div className="v12-kpi-box">
          <span className="v12-muted tiny">ผลรวมสุทธิทุกรอบ</span>
          <b className={`mono v12-kpi-val ${s.total_net_usd >= 0 ? 'bull' : 'bear'}`}>
            {fmtSigned(s.total_net_usd)}
          </b>
          <span className="v12-muted tiny">ช่วง 15 ไม้ล่าสุด: {fmtSigned(s.recent_net_usd)}</span>
        </div>

        <div className="v12-kpi-box">
          <span className="v12-muted tiny">คุณภาพจุดเข้า (MFE vs MAE)</span>
          <b className="mono v12-kpi-val bull">+${s.win_avg_mfe_usd.toFixed(0)}</b>
          <span className="v12-muted tiny">
            ไม้ชนะถอยเฉลี่ย -${s.win_avg_mae_usd.toFixed(0)} · BE เคยบวก +${s.be_avg_mfe_usd.toFixed(0)}
          </span>
        </div>
      </div>

      {/* Adaptive Risk Status Banner */}
      {s.risk_insight_th && (
        <div className="v12-risk-banner">
          <ShieldCheck size={16} />
          <div>
            <b>สถานะระบบคุมความเสี่ยงปัจจุบัน ({s.risk_mode} · {s.risk_mode_mult}x): </b>
            <span>{s.risk_insight_th}</span>
          </div>
        </div>
      )}

      {!compact && (
        <>
          <div className="v12-seg-tabs" style={{ marginTop: 14 }}>
            <button type="button" className={view === 'sessions' ? 'on' : ''} onClick={() => setView('sessions')}>
              แยกตามรอบ &amp; สภาวะตลาด
            </button>
            <button type="button" className={view === 'trades' ? 'on' : ''} onClick={() => setView('trades')}>
              รายการไม้จริงล่าสุด ({results.recent_trades.length})
            </button>
            <button type="button" className={view === 'rules' ? 'on' : ''} onClick={() => setView('rules')}>
              กติกาการนับผล &amp; บทเรียน
            </button>
          </div>

          {view === 'sessions' && (
            <div className="v12-table-wrap">
              <table className="v12-table">
                <thead>
                  <tr>
                    <th>รอบวิเคราะห์</th>
                    <th className="num">จำนวนไม้</th>
                    <th className="num">ชนะ / BE / แพ้</th>
                    <th className="num">Win Rate</th>
                    <th className="num">MAE เฉลี่ย</th>
                    <th className="num">MFE เฉลี่ย</th>
                    <th className="num">ผลสุทธิ</th>
                  </tr>
                </thead>
                <tbody>
                  {results.by_session.map((r) => (
                    <tr key={r.session}>
                      <td><b>{r.label_th}</b></td>
                      <td className="num mono">{r.trades}</td>
                      <td className="num mono">
                        <span className="bull">{r.wins}W</span> / {r.bes}BE / <span className="bear">{r.losses}L</span>
                      </td>
                      <td className="num mono">{r.win_rate_pct}%</td>
                      <td className="num mono">-${r.avg_mae_usd.toFixed(1)}</td>
                      <td className="num mono bull">+${r.avg_mfe_usd.toFixed(1)}</td>
                      <td className={`num mono ${r.net_usd >= 0 ? 'bull' : 'bear'}`}>
                        <b>{fmtSigned(r.net_usd)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {view === 'trades' && (
            <div className="v12-table-wrap">
              <table className="v12-table">
                <thead>
                  <tr>
                    <th>วัน-เวลา (ICT)</th>
                    <th>ฝั่ง</th>
                    <th>กลยุทธ์ / สภาวะ</th>
                    <th>ผลลัพธ์</th>
                    <th className="num">MAE / MFE</th>
                    <th className="num">สุทธิ</th>
                  </tr>
                </thead>
                <tbody>
                  {results.recent_trades.map((t) => (
                    <tr key={t.id}>
                      <td className="mono small">{t.date_time_ict || t.name}</td>
                      <td>
                        <span className={`v12-pill ${t.side.toLowerCase() === 'buy' ? 'bull' : 'bear'}`}>
                          {t.side.toLowerCase() === 'buy' ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                          {t.side}
                        </span>
                      </td>
                      <td className="small">
                        <b>{t.strategy_th}</b>
                        <div className="v12-muted tiny">{t.regime_th}</div>
                      </td>
                      <td>
                        <span className={`v12-outcome ${t.outcome.toLowerCase()}`}>{t.outcome}</span>
                      </td>
                      <td className="num mono small">
                        <span className="bear">{t.mae_usd.toFixed(1)}</span> / <span className="bull">+{t.mfe_usd.toFixed(1)}</span>
                      </td>
                      <td className={`num mono ${t.net_usd >= 0 ? 'bull' : 'bear'}`}>
                        <b>{fmtSigned(t.net_usd)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {view === 'rules' && (
            <div className="v12-rules-grid">
              <div className="v12-subbox">
                <div className="v12-subbox-title"><Info size={14} /> บทเรียนจริงจากฐานข้อมูลรอบล่าสุด</div>
                <ul className="v12-list">
                  {results.lessons_th.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </div>
              <div className="v12-subbox">
                <div className="v12-subbox-title"><ShieldCheck size={14} /> กติกาการตรวจผลแบบโปร่งใส</div>
                <ul className="v12-list">
                  {results.methodology_th.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
