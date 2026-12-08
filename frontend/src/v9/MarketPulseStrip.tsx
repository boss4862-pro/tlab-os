import React from 'react';
import { ArrowUpRight, CalendarDays, Coins, Crosshair, TrendingUp } from 'lucide-react';
import { fmt2 } from '../v7/lib/format';
import { fmtThb, type ThaiGoldCtx } from '../v8/lib/thaiGold';
import type { PageKey } from '../v7/nav';

interface Props {
  spot?: number;
  change?: number;
  usdthb?: number;
  thaiSell?: number;
  thaiGoldCtx?: ThaiGoldCtx;
  intel?: any;
  nextNews?: any;
  onNavigate: (p: PageKey) => void;
}

export const MarketPulseStrip: React.FC<Props> = ({
  spot,
  change,
  usdthb,
  thaiSell,
  thaiGoldCtx,
  intel,
  nextNews,
  onNavigate,
}) => {
  const bull = Number(intel?.bull_probability ?? intel?.bias_pct ?? 60);
  const safeBull = Number.isFinite(bull) && bull > 0 && bull < 100 ? Math.round(bull) : 60;
  const sell = Number(thaiGoldCtx?.anchorSell || thaiSell || 0);
  const basis = thaiGoldCtx?.basisThb ?? 0;
  const newsName = nextNews?.title || nextNews?.event || 'ติดตามปฏิทินข่าววันนี้';
  const newsTime = nextNews?.time_ict || nextNews?.time_th || 'เช็กเวลาข่าว';

  return (
    <section className="v10-pulse-grid" aria-label="สรุปตลาดทองคำ 4 มิติ">
      <button type="button" className="v10-glass v10-pulse-card" onClick={() => onNavigate('chart')}>
        <div className="v10-pc-top">
          <span className="v10-pc-label"><TrendingUp size={14} /> ทองโลก XAU/USD</span>
          <ArrowUpRight size={14} className="v10-pc-arr" />
        </div>
        <div className="v10-pc-val mono">
          {spot ? `$${fmt2(spot)}` : '—'}
          {typeof change === 'number' && (
            <em className={change >= 0 ? 'pos' : 'neg'}>
              {change >= 0 ? '+' : ''}{change.toFixed(2)}%
            </em>
          )}
        </div>
        <div className="v10-pc-sub">USD/THB <b className="mono">{usdthb ? Number(usdthb).toFixed(2) : '—'}</b> · คลิกเปิดกราฟสด</div>
      </button>

      <button type="button" className="v10-glass v10-pulse-card" onClick={() => onNavigate('thai')}>
        <div className="v10-pc-top">
          <span className="v10-pc-label"><Coins size={14} /> ทองแท่งไทย 96.5%</span>
          <ArrowUpRight size={14} className="v10-pc-arr" />
        </div>
        <div className="v10-pc-val mono">
          {sell ? `${fmtThb(sell)} ฿` : '—'}
        </div>
        <div className="v10-pc-sub">
          {basis !== 0 ? `ต่างจากแฟร์ ${basis > 0 ? '+' : ''}${basis} บาท` : 'เทียบราคาสมาคมฯ และโบรคไทย'}
        </div>
      </button>

      <button type="button" className="v10-glass v10-pulse-card" onClick={() => onNavigate('plan')}>
        <div className="v10-pc-top">
          <span className="v10-pc-label"><Crosshair size={14} /> น้ำหนักแผนวันนี้</span>
          <ArrowUpRight size={14} className="v10-pc-arr" />
        </div>
        <div className="v10-pc-val mono">
          <span className={safeBull >= 50 ? 'pos' : 'neg'}>
            {safeBull >= 50 ? `ฝั่งขึ้น ${safeBull}%` : `ฝั่งลง ${100 - safeBull}%`}
          </span>
        </div>
        <div className="v10-pc-sub">แผน 3 กลยุทธ์ (Scalp · Breakout · Sniper)</div>
      </button>

      <button type="button" className="v10-glass v10-pulse-card" onClick={() => onNavigate('market')}>
        <div className="v10-pc-top">
          <span className="v10-pc-label"><CalendarDays size={14} /> ข่าวแรงถัดไป</span>
          <ArrowUpRight size={14} className="v10-pc-arr" />
        </div>
        <div className="v10-pc-news">{newsName}</div>
        <div className="v10-pc-sub">{newsTime} · กดดูปฏิทินเศรษฐกิจ</div>
      </button>
    </section>
  );
};
