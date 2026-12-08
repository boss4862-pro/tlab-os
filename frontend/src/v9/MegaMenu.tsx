import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  CalendarDays,
  CandlestickChart,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Coins,
  Crosshair,
  Gamepad2,
  GraduationCap,
  Layers,
  Ruler,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { PageKey } from '../v7/nav';
import type { ToolId } from '../components/ToolsPortfolioPage';
import { fmt2 } from '../v7/lib/format';
import { fmtThb, type ThaiGoldCtx } from '../v8/lib/thaiGold';

export type MegaKey = 'analyze' | 'toolkit';

interface Props {
  kind: MegaKey;
  quote?: any;
  termData?: any;
  thaiGoldCtx?: ThaiGoldCtx;
  onNavigate: (p: PageKey) => void;
  onSelectTool?: (t: ToolId) => void;
  onClose: () => void;
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : Number(v);
  return Number.isFinite(n) && n !== 0 ? n : null;
};

const ANALYZE_ITEMS: { id: PageKey; title: string; sub: string; badge?: string; icon: React.ReactNode }[] = [
  { id: 'plan', title: 'แผนเทรด 3 กลยุทธ์', sub: 'Scalp · Breakout · Sniper พร้อมจุดยกเลิกแผน', badge: 'LIVE', icon: <Crosshair size={18} /> },
  { id: 'chart', title: 'กราฟ & โซนราคาสด', sub: 'กราฟแท่งเทียนพร้อมเส้นรับ-ต้านสำคัญ', icon: <CandlestickChart size={18} /> },
  { id: 'map', title: 'สภาพคล่อง & Order Flow', sub: 'กระดานเช็ก 4 ขั้น ฟองวอลุ่ม และแรงเคาะ 24/7', badge: 'PRO', icon: <Layers size={18} /> },
  { id: 'market', title: 'ข่าว & ปฏิทินเศรษฐกิจ', sub: 'ข่าวแรงกระทบราคาทองและคลิปสรุปรายวัน', icon: <CalendarDays size={18} /> },
  { id: 'thai', title: 'ทองแท่งไทย 96.5%', sub: 'ราคาแฟร์ เทียบโบรคไทย และเครื่องแปลงทองสด', icon: <Coins size={18} /> },
];

const TOOLKIT_ITEMS: { id: PageKey; tool?: ToolId; title: string; sub: string; badge?: string; icon: React.ReactNode }[] = [
  { id: 'tools', tool: 'lot', title: 'คำนวณ Lot & Risk-Reward', sub: 'ขนาด Lot จากความเสี่ยง มาร์จิน และ Monte Carlo', badge: 'ฮิต', icon: <Calculator size={18} /> },
  { id: 'tools', tool: 'gamma', title: 'Gamma + Net Drift เช็กลิสต์', sub: '4 ด่านแยกกำแพงรับเกรด A ออกจากกับดักรับมีด', badge: 'NEW', icon: <Sparkles size={18} /> },
  { id: 'lab', title: 'สนามซ้อมอ่านกับดัก & ข่าวช็อก', sub: 'ฝึกตัดสินใจกราฟจริง + จำลองข่าว What-If', icon: <Gamepad2 size={18} /> },
  { id: 'academy', title: 'สถาบัน TLaB Academy', sub: 'บทความเจาะลึก คอร์ส 3 ระดับ E-Book และคำศัพท์', icon: <GraduationCap size={18} /> },
];

const QUICK_TOOLS: { tool: ToolId; code: string; name: string; tag: string; icon: React.ReactNode }[] = [
  { tool: 'lot', code: 'LOT', name: 'คำนวณ Lot & R:R', tag: 'คุมความเสี่ยง', icon: <Calculator size={15} /> },
  { tool: 'atr', code: 'ATR', name: 'ATR Stop Loss & BE', tag: 'ระยะผันผวนจริง', icon: <Ruler size={15} /> },
  { tool: 'prop', code: 'PROP', name: 'Prop Firm Guard', tag: 'คุม Drawdown', icon: <ShieldCheck size={15} /> },
  { tool: 'units', code: '96.5%', name: 'แปลงหน่วยทอง & DCA', tag: 'บาท/กรัม/oz', icon: <Coins size={15} /> },
  { tool: 'pivot', code: 'PVT', name: 'Pivot Points', tag: 'รับ-ต้านรายวัน', icon: <Layers size={15} /> },
  { tool: 'clock', code: 'TIME', name: 'นาฬิกาเซสชันตลาด', tag: 'Killzones ICT', icon: <Clock size={15} /> },
  { tool: 'check', code: 'CHK', name: 'เช็กลิสต์ 6 ด่านก่อนเทรด', tag: 'วินัยก่อนกด', icon: <ClipboardCheck size={15} /> },
  { tool: 'gamma', code: 'GMA', name: 'Gamma เช็กลิสต์ 4 ด่าน', tag: 'คัดจุดรับเกรด A', icon: <Sparkles size={15} /> },
];

export const MegaMenu: React.FC<Props> = ({
  kind,
  quote,
  termData,
  thaiGoldCtx,
  onNavigate,
  onSelectTool,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [rightTab, setRightTab] = useState<'primary' | 'secondary'>('primary');

  const gm = termData?.global_macro;
  const spot = num(quote?.price ?? termData?.market?.price);
  const spotChg = typeof quote?.change_24h_pct === 'number' ? quote.change_24h_pct : null;
  const usdthb = num(quote?.usdthb ?? gm?.usdthb);
  const thaiSell = num(thaiGoldCtx?.anchorSell || (quote?.thai_gold ?? gm?.thai_gold)?.bar_sell);
  const dxy = quote?.dxy ?? gm?.dxy;
  const us10y = quote?.us10y ?? gm?.us10y;
  const vix = quote?.vix ?? gm?.vix;
  const bull = Number(termData?.morning_intel?.bull_probability ?? 60);
  const safeBull = Number.isFinite(bull) && bull > 0 && bull < 100 ? Math.round(bull) : 60;

  const marketRows = useMemo(
    () => [
      {
        code: 'XAU/USD',
        name: 'Gold Spot · ทองคำโลก',
        price: spot ? `$${fmt2(spot)}` : '—',
        sub: spotChg !== null ? `${spotChg >= 0 ? '+' : ''}${spotChg.toFixed(2)}%` : 'ราคาสด',
        tone: spotChg !== null ? (spotChg >= 0 ? 'pos' : 'neg') : '',
        page: 'chart' as PageKey,
        dot: 'gold',
      },
      {
        code: 'GOLD 96.5%',
        name: 'ทองแท่งไทย · ค่ากลางโบรค',
        price: thaiSell ? `${fmtThb(thaiSell)} ฿` : '—',
        sub: thaiGoldCtx?.spread ? `สเปรด ${thaiGoldCtx.spread} บาท` : 'เทียบสมาคมฯ',
        tone: 'gold',
        page: 'thai' as PageKey,
        dot: 'gold',
      },
      {
        code: 'USD/THB',
        name: 'อัตราแลกเปลี่ยนบาท/ดอลลาร์',
        price: usdthb ? usdthb.toFixed(2) : '—',
        sub: 'ฐานคำนวณแฟร์ทองไทย',
        tone: '',
        page: 'thai' as PageKey,
        dot: 'dark',
      },
      {
        code: 'DXY',
        name: 'US Dollar Index',
        price: dxy?.price != null ? fmt2(dxy.price) : '—',
        sub: typeof dxy?.change_pct === 'number' ? `${dxy.change_pct >= 0 ? '+' : ''}${dxy.change_pct.toFixed(2)}%` : 'ดอลลาร์สหรัฐ',
        tone: typeof dxy?.change_pct === 'number' ? (dxy.change_pct >= 0 ? 'pos' : 'neg') : '',
        page: 'market' as PageKey,
        dot: 'dark',
      },
      {
        code: 'US10Y',
        name: 'US 10Y Treasury Yield',
        price: us10y?.price != null ? `${fmt2(us10y.price)}%` : '—',
        sub: 'บอนด์ยีลด์สหรัฐฯ',
        tone: '',
        page: 'market' as PageKey,
        dot: 'dark',
      },
      {
        code: 'VIX',
        name: 'Volatility Index',
        price: vix?.price != null ? fmt2(vix.price) : '—',
        sub: 'ความผันผวนตลาดโลก',
        tone: '',
        page: 'map' as PageKey,
        dot: 'dark',
      },
    ],
    [spot, spotChg, thaiSell, thaiGoldCtx?.spread, usdthb, dxy, us10y, vix]
  );

  const q = query.trim().toLowerCase();
  const filteredMarkets = q
    ? marketRows.filter((r) => r.code.toLowerCase().includes(q) || r.name.toLowerCase().includes(q))
    : marketRows;
  const filteredTools = q
    ? QUICK_TOOLS.filter((t) => t.code.toLowerCase().includes(q) || t.name.toLowerCase().includes(q) || t.tag.toLowerCase().includes(q))
    : QUICK_TOOLS;

  const isAnalyze = kind === 'analyze';

  return (
    <div className="v10-mega" role="menu" aria-label={isAnalyze ? 'เมนูวิเคราะห์และกราฟ' : 'เมนูเครื่องมือและเรียนรู้'}>
      {/* LEFT COLUMN: Structured Category List (like Binance TradFi dropdown) */}
      <div className="v10-mega-left">
        {(isAnalyze ? ANALYZE_ITEMS : TOOLKIT_ITEMS).map((it) => (
          <button
            key={it.title}
            type="button"
            className="v10-mega-cat"
            onClick={() => {
              const t = (it as { tool?: ToolId }).tool;
              if (!isAnalyze && t && onSelectTool) {
                onSelectTool(t);
              } else {
                onNavigate(it.id);
              }
              onClose();
            }}
          >
            <span className="v10-mega-ico">{it.icon}</span>
            <span className="v10-mega-copy">
              <b>
                {it.title}
                {it.badge && <em className="v10-mega-badge">{it.badge}</em>}
              </b>
              <small>{it.sub}</small>
            </span>
            <ChevronRight size={15} className="v10-mega-chev" />
          </button>
        ))}
      </div>

      {/* RIGHT COLUMN: Live Quick Watchlist / Instant Tool Search */}
      <div className="v10-mega-right">
        <div className="v10-mega-rtabs">
          <button
            type="button"
            className={rightTab === 'primary' ? 'on' : ''}
            onClick={() => setRightTab('primary')}
          >
            {isAnalyze ? 'ราคาตลาดสด' : 'เครื่องมือ 9 ตัว'}
          </button>
          <button
            type="button"
            className={rightTab === 'secondary' ? 'on' : ''}
            onClick={() => setRightTab('secondary')}
          >
            {isAnalyze ? 'สถานะแผนวันนี้' : 'คลังความรู้ด่วน'}
          </button>
        </div>

        <div className="v10-mega-search">
          <Search size={14} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isAnalyze ? 'ค้นหา XAU, ทองไทย, DXY...' : 'ค้นหา Lot, ATR, Prop, Gamma...'}
          />
        </div>

        {isAnalyze && rightTab === 'primary' && (
          <div className="v10-mega-list">
            <div className="v10-mega-list-head">
              <span>สินทรัพย์ / ดัชนี</span>
              <span>ราคาล่าสุด / เปลี่ยนแปลง</span>
            </div>
            {filteredMarkets.map((r) => (
              <button
                key={r.code}
                type="button"
                className="v10-mega-row"
                onClick={() => {
                  onNavigate(r.page);
                  onClose();
                }}
              >
                <span className="v10-mega-row-l">
                  <i className={`v10-mega-dot ${r.dot}`}><TrendingUp size={12} /></i>
                  <span>
                    <b>{r.code}</b>
                    <small>{r.name}</small>
                  </span>
                </span>
                <span className="v10-mega-row-r mono">
                  <b>{r.price}</b>
                  <small className={r.tone}>{r.sub}</small>
                </span>
              </button>
            ))}
          </div>
        )}

        {isAnalyze && rightTab === 'secondary' && (
          <div className="v10-mega-plan-preview">
            <div className="v10-mpp-row">
              <span>น้ำหนักตลาดวันนี้</span>
              <b className={safeBull >= 50 ? 'pos mono' : 'neg mono'}>
                {safeBull >= 50 ? `ฝั่งขึ้น ${safeBull}%` : `ฝั่งลง ${100 - safeBull}%`}
              </b>
            </div>
            <div className="v10-mpp-row">
              <span>ทองโลก XAU/USD</span>
              <b className="mono">{spot ? `$${fmt2(spot)}` : '—'}</b>
            </div>
            <div className="v10-mpp-row">
              <span>ทองแท่งไทย 96.5%</span>
              <b className="mono">{thaiSell ? `${fmtThb(thaiSell)} ฿` : '—'}</b>
            </div>
            <button
              type="button"
              className="v10-btn-binance-gold"
              style={{ marginTop: 8, padding: '10px 14px', fontSize: 13 }}
              onClick={() => {
                onNavigate('plan');
                onClose();
              }}
            >
              เปิดเรดาร์แผนเทรด 3 กลยุทธ์ →
            </button>
          </div>
        )}

        {!isAnalyze && rightTab === 'primary' && (
          <div className="v10-mega-list">
            <div className="v10-mega-list-head">
              <span>เครื่องมือ</span>
              <span>หมวดการใช้งาน</span>
            </div>
            {filteredTools.map((t) => (
              <button
                key={t.tool}
                type="button"
                className="v10-mega-row"
                onClick={() => {
                  if (onSelectTool) onSelectTool(t.tool);
                  else onNavigate('tools');
                  onClose();
                }}
              >
                <span className="v10-mega-row-l">
                  <i className="v10-mega-dot gold">{t.icon}</i>
                  <span>
                    <b>{t.name}</b>
                    <small>{t.code}</small>
                  </span>
                </span>
                <span className="v10-mega-row-r">
                  <small className="v10-mega-tag">{t.tag}</small>
                </span>
              </button>
            ))}
          </div>
        )}

        {!isAnalyze && rightTab === 'secondary' && (
          <div className="v10-mega-list">
            <button type="button" className="v10-mega-row" onClick={() => { onNavigate('academy'); onClose(); }}>
              <span className="v10-mega-row-l">
                <i className="v10-mega-dot gold"><BookOpen size={13} /></i>
                <span><b>บทความเจาะลึกทองคำ &amp; มหภาค</b><small>12 บทความอ่านง่าย</small></span>
              </span>
              <ChevronRight size={14} />
            </button>
            <button type="button" className="v10-mega-row" onClick={() => { onNavigate('academy'); onClose(); }}>
              <span className="v10-mega-row-l">
                <i className="v10-mega-dot dark"><GraduationCap size={13} /></i>
                <span><b>คอร์สเรียน 3 ระดับ + แบบทดสอบ</b><small>เริ่มต้น → กลยุทธ์ → ระดับสูง</small></span>
              </span>
              <ChevronRight size={14} />
            </button>
            <button type="button" className="v10-mega-row" onClick={() => { onNavigate('lab'); onClose(); }}>
              <span className="v10-mega-row-l">
                <i className="v10-mega-dot gold"><Gamepad2 size={13} /></i>
                <span><b>สนามซ้อมอ่านกับดัก 5 เคสจริง</b><small>ฝึกวินัยก่อนลงตลาดจริง</small></span>
              </span>
              <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
