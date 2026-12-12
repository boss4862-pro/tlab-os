// High-Resolution 1080x1080 Verified Portfolio Performance Share Card (PNG)
import type { Mt5Connection, MyfxbookMetrics } from './portfolioMetrics';

export function exportPortfolioCardPng(
  metrics: MyfxbookMetrics,
  account: Mt5Connection | null,
  hideMoney: boolean,
): void {
  const W = 1080;
  const H = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Obsidian institutional backdrop
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0a0d12');
  bg.addColorStop(1, '#121824');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle gold hairline border
  ctx.strokeStyle = 'rgba(212, 168, 67, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  // Header brand capsule
  ctx.fillStyle = 'rgba(212, 168, 67, 0.14)';
  ctx.fillRect(72, 72, 410, 44);
  ctx.fillStyle = '#d4a843';
  ctx.font = '700 20px "IBM Plex Mono", sans-serif';
  ctx.fillText('TRADE LIKE A BOSS · VERIFIED DESK', 90, 101);

  const dateStr = new Date().toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: 'numeric' });
  ctx.fillStyle = '#8a94a6';
  ctx.font = '500 20px "IBM Plex Mono", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(dateStr, W - 72, 101);
  ctx.textAlign = 'left';

  // Account title
  ctx.fillStyle = '#f2f4f8';
  ctx.font = '700 40px "Kanit", sans-serif';
  ctx.fillText(account?.account_label || 'TLaB Trading Portfolio', 72, 178);

  ctx.fillStyle = '#8a94a6';
  ctx.font = '500 22px "Kanit", sans-serif';
  const sub = account
    ? `${account.broker_name || account.server_name} · ${account.account_type.toUpperCase()} · ${account.is_readonly_verified ? 'MT5 Read-Only Verified' : 'MT5 Sync'}`
    : `สรุปผลพอร์ตจริง · ${metrics.totalTrades} ออเดอร์`;
  ctx.fillText(sub, 72, 214);

  // Big Hero Gain %
  ctx.fillStyle = metrics.gainPct >= 0 ? '#16a374' : '#e05252';
  ctx.font = '700 94px "IBM Plex Mono", sans-serif';
  ctx.fillText(`${metrics.gainPct >= 0 ? '+' : ''}${metrics.gainPct.toFixed(2)}%`, 72, 326);

  ctx.fillStyle = '#8a94a6';
  ctx.font = '500 22px "Kanit", sans-serif';
  ctx.fillText('TIME-WEIGHTED RETURN (GAIN %)', 72, 360);

  // Mini Growth Sparkline
  const pts = metrics.equitySeries;
  if (pts.length >= 2) {
    const gx = 72;
    const gy = 395;
    const gw = W - 144;
    const gh = 210;
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    ctx.fillRect(gx, gy, gw, gh);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.strokeRect(gx, gy, gw, gh);

    const vals = pts.map((p) => p.gainPct);
    const minV = Math.min(0, ...vals);
    const maxV = Math.max(1, ...vals);
    const span = Math.max(0.5, maxV - minV);

    ctx.beginPath();
    pts.forEach((p, idx) => {
      const x = gx + 16 + (idx / (pts.length - 1)) * (gw - 32);
      const y = gy + gh - 20 - ((p.gainPct - minV) / span) * (gh - 40);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = metrics.gainPct >= 0 ? '#d4a843' : '#e05252';
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // 6 KPI Cards Grid
  const cards = [
    { label: 'WIN RATE', val: `${metrics.winRate.toFixed(1)}%`, sub: `${metrics.wins}W / ${metrics.losses}L` },
    { label: 'PROFIT FACTOR', val: metrics.profitFactor.toFixed(2), sub: `Payoff ${metrics.payoffRatio.toFixed(2)}x` },
    { label: 'MAX DRAWDOWN', val: `-${metrics.maxDrawdownPct.toFixed(2)}%`, sub: `Recovery ${metrics.recoveryFactor.toFixed(2)}` },
    { label: 'SHARPE RATIO', val: metrics.sharpeRatio.toFixed(2), sub: `Z-Score ${metrics.zScore.toFixed(2)}` },
    { label: 'PLAN DISCIPLINE', val: `${metrics.planCompliancePct.toFixed(0)}%`, sub: `${metrics.planFollowedCount}/${metrics.totalTrades} ตามแผน` },
    {
      label: hideMoney ? 'NET PIPS' : 'NET PROFIT',
      val: hideMoney
        ? `${metrics.totalPips >= 0 ? '+' : ''}${metrics.totalPips.toFixed(1)}`
        : `${metrics.netProfit >= 0 ? '+' : ''}$${metrics.netProfit.toLocaleString('en-US', { maximumFractionDigits: 2 })}`,
      sub: hideMoney ? 'ซ่อนยอดเงิน (Privacy Mode)' : `Expectancy $${metrics.expectancyUsd.toFixed(2)}/ไม้`,
    },
  ];

  cards.forEach((c, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const cx = 72 + col * 320;
    const cy = 640 + row * 155;
    ctx.fillStyle = '#161d29';
    ctx.fillRect(cx, cy, 296, 132);
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.strokeRect(cx, cy, 296, 132);

    ctx.fillStyle = '#8a94a6';
    ctx.font = '600 17px "IBM Plex Mono", sans-serif';
    ctx.fillText(c.label, cx + 22, cy + 36);

    ctx.fillStyle = '#f2f4f8';
    ctx.font = '700 36px "IBM Plex Mono", sans-serif';
    ctx.fillText(c.val, cx + 22, cy + 84);

    ctx.fillStyle = '#c5ccd8';
    ctx.font = '400 17px "Kanit", sans-serif';
    ctx.fillText(c.sub, cx + 22, cy + 114);
  });

  // Compliance footer
  ctx.fillStyle = '#8a94a6';
  ctx.font = '400 18px "Kanit", sans-serif';
  ctx.fillText('tlabgold.com · ข้อมูลเพื่อประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน ผลการดำเนินงานในอดีตไม่ยืนยันผลในอนาคต', 72, H - 62);

  const link = document.createElement('a');
  link.download = `TLAB_Verified_Portfolio_${new Date().toISOString().slice(0, 10)}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
