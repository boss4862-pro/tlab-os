import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, ClipboardCheck, Clock, Coins, Layers, Mic, Ruler, ShieldCheck, Smartphone, Sparkles } from 'lucide-react';
import '../v8/tools/tools.css';
import { atrFromDays, completeDays, dailyBars, fmt, parseThaiGold, pos, type LiveCtx } from '../v8/tools/util';
import { LotRiskTool } from '../v8/tools/LotRiskTool';
import { AtrTool } from '../v8/tools/AtrTool';
import { SessionClockTool } from '../v8/tools/SessionClockTool';
import { PropGuardTool } from '../v8/tools/PropGuardTool';
import { GoldUnitsTool } from '../v8/tools/GoldUnitsTool';
import { PivotTool } from '../v8/tools/PivotTool';
import { ChecklistTool } from '../v8/tools/ChecklistTool';
import { PwaTool } from '../v8/tools/PwaTool';
import { GammaChecklistTool } from '../v8/tools/GammaChecklistTool';
import type { Persona } from '../v7/prefs';
import type { ThaiGoldCtx } from '../v8/lib/thaiGold';

interface Props {
  symbol: string;
  livePrice?: number;
  termData?: any;
  onFirewallUpdated?: () => void;
  onOpenVoice: () => void;
  /** quotes.XAUUSD: price, bid, ask, usdthb, thai_gold, spot_atr_h1, dir, stale, as_of */
  liveQuote?: any;
  persona?: Persona;
  thaiGoldCtx?: ThaiGoldCtx;
  initialTool?: ToolId;
  onToolChange?: (tool: ToolId) => void;
  onNavigate?: (page: 'map' | 'plan') => void;
}

export type ToolId = 'lot' | 'atr' | 'clock' | 'prop' | 'units' | 'pivot' | 'check' | 'gamma' | 'pwa';

const TOOLS: { id: ToolId; short: string; title: string; desc: string; Icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'lot', short: 'Lot & R:R', title: 'คำนวณ Lot & Risk-Reward', desc: 'ขนาด lot จากความเสี่ยง จุดคุ้มทุนรวมค่าคอม มาร์จิน Kelly และ Monte Carlo', Icon: Calculator },
  { id: 'atr', short: 'ATR & BE', title: 'ATR Stop Loss & บังหน้าทุน (BE)', desc: 'วาง SL ตามความผันผวนจริง พร้อมจุดเลื่อน BE และมูลค่าเป็นบาทต่อทอง 1 บาท', Icon: Ruler },
  { id: 'clock', short: 'เซสชัน', title: 'นาฬิกาเซสชันตลาดโลก & Killzones', desc: 'เวลาไทย สถานะตลาดทอง และช่วงเวลาเปิดปิดของแต่ละตลาด', Icon: Clock },
  { id: 'prop', short: 'Prop Firm', title: 'Drawdown Recovery, Prop Firm Guard & Compounding', desc: 'คุมกฎขาดทุนของบัญชี Prop Firm คำนวณการกู้คืนและการเติบโตแบบทบต้น', Icon: ShieldCheck },
  { id: 'units', short: 'หน่วยทอง', title: 'แปลงหน่วยทองคำ & DCA ทองแท่ง 96.5%', desc: 'ออนซ์ กรัม บาท สลึง กิโลกรัม พร้อมมูลค่าและต้นทุนเฉลี่ย', Icon: Coins },
  { id: 'pivot', short: 'Pivot', title: 'Pivot Points (Classic / Fibonacci / Camarilla)', desc: 'แนวรับแนวต้านจากราคาวันก่อนหน้า พร้อมระยะห่างจากราคาสด', Icon: Layers },
  { id: 'check', short: 'เช็กลิสต์', title: 'เช็กลิสต์ 6 ด่านก่อนเทรด', desc: 'ผ่านครบ 6 ด่านก่อนกดออเดอร์ พร้อมบันทึกเทรดและ Firewall', Icon: ClipboardCheck },
  { id: 'gamma', short: 'Gamma เช็กลิสต์', title: 'Gamma + Net Drift Checklist (ฉบับเต็ม)', desc: 'เช็กลิสต์ 4 ด่านแยกกำแพงรับเกรด A ออกจากกับดักรับมีด พร้อมภาพตัวอย่างและการ์ดดาวน์โหลด', Icon: Sparkles },
  { id: 'pwa', short: 'แอปมือถือ', title: 'ติดตั้งแอปบนมือถือ (PWA)', desc: 'ติดตั้งเป็นแอปบน iPhone, Android หรือคอมพิวเตอร์', Icon: Smartphone },
];

const LS_TOOL = 'tlab_v8_tool';
const readTool = (): ToolId => {
  try {
    const v = localStorage.getItem(LS_TOOL);
    return TOOLS.some((t) => t.id === v) ? (v as ToolId) : 'lot';
  } catch {
    return 'lot';
  }
};

export const ToolsPortfolioPage: React.FC<Props> = ({ symbol, livePrice, termData, onFirewallUpdated, onOpenVoice, liveQuote, persona = 'thai', thaiGoldCtx, initialTool, onToolChange, onNavigate }) => {
  const [tool, setTool] = useState<ToolId>(() => (initialTool && TOOLS.some((t) => t.id === initialTool) ? initialTool : readTool()));
  const [checkSub, setCheckSub] = useState<'check' | 'journal'>('check');
  useEffect(() => {
    if (initialTool && TOOLS.some((t) => t.id === initialTool)) {
      setTool(initialTool);
    }
  }, [initialTool]);
  useEffect(() => {
    try {
      localStorage.setItem(LS_TOOL, tool);
    } catch {
      /* ignore */
    }
    onToolChange?.(tool);
  }, [tool, onToolChange]);

  const price = symbol === 'XAUUSD' ? pos(livePrice) ?? pos(liveQuote?.price) : pos(liveQuote?.price) ?? pos(termData?.global_macro?.spot_xau);

  // Tick direction: the feed's own flag when present, otherwise compared with the previous price.
  const prev = useRef<number | null>(null);
  const [tickDir, setTickDir] = useState<'up' | 'down' | null>(null);
  useEffect(() => {
    if (price && prev.current && price !== prev.current) setTickDir(price > prev.current ? 'up' : 'down');
    if (price) prev.current = price;
  }, [price]);
  const feedDir = liveQuote?.dir === 'up' || liveQuote?.dir === 'down' ? (liveQuote.dir as 'up' | 'down') : null;

  // Values that only change with the terminal refresh (about once a minute) are memoised on termData.
  const termCtx = useMemo(() => {
    const m = termData?.market;
    const tf = String(m?.timeframe || '');
    const d1 = atrFromDays(completeDays(dailyBars(m?.candles)));
    const mi = termData?.morning_intel;
    return {
      atrD1: d1?.atr ?? null,
      atrD1Src: d1 ? `เฉลี่ย ${d1.n} วัน จากแท่ง ${tf} ล่าสุด` : '',
      miAtr: pos(mi?.h1_atr14),
      miDate: String(mi?.date_ict || ''),
      smcAtr: tf === 'H1' ? pos(termData?.smc?.atr14) : null,
    };
  }, [termData]);

  const qAtr = pos(liveQuote?.spot_atr_h1);
  const live: LiveCtx = {
    price,
    dir: feedDir ?? tickDir,
    stale: Boolean(liveQuote?.stale),
    asOf: String(liveQuote?.as_of || ''),
    atrH1: qAtr ?? termCtx.miAtr ?? termCtx.smcAtr,
    atrH1Src: qAtr ? 'ค่าสด' : termCtx.miAtr ? `แผนเช้า ${termCtx.miDate}` : termCtx.smcAtr ? 'คำนวณจากกราฟ H1' : '',
    atrD1: termCtx.atrD1,
    atrD1Src: termCtx.atrD1Src,
    usdthb: pos(liveQuote?.usdthb) ?? pos(termData?.global_macro?.usdthb),
    thai: parseThaiGold(liveQuote?.thai_gold ?? termData?.global_macro?.thai_gold),
  };

  const active = TOOLS.find((t) => t.id === tool) ?? TOOLS[0];
  const openJournal = () => {
    setCheckSub('journal');
    setTool('check');
  };

  return (
    <div className="v8-page tl-page">
      <header className="v8-head">
        <div>
          <div className="v8-eyebrow">Tools</div>
          <h1>เครื่องมือเทรด</h1>
          <p>คำนวณความเสี่ยง วางจุดเข้า-ออก และเช็กความพร้อมก่อนเทรดทองคำในที่เดียว</p>
        </div>
        <div className="v8-row">
          <span className={`tl-chip ${live.dir ?? ''}`} title={live.asOf ? `อัปเดต ${live.asOf}` : undefined}>
            XAU/USD <b>{price ? fmt(price) : '—'}</b>
            {live.stale && <small>ข้อมูลล่าสุด</small>}
          </span>
          <button type="button" className="v8-btn sm ghost" onClick={onOpenVoice}>
            <Mic size={14} /> ผู้ช่วยเสียง
          </button>
        </div>
      </header>

      <nav className="tl-switch" aria-label="เลือกเครื่องมือ">
        {TOOLS.map(({ id, short, Icon }) => (
          <button key={id} type="button" className={tool === id ? 'on' : ''} aria-current={tool === id ? 'page' : undefined} onClick={() => setTool(id)}>
            <Icon size={15} />
            {short}
          </button>
        ))}
      </nav>

      <div className="tl-work v8-fade-in" key={tool}>
        <div className="tl-tool-head">
          <h2>{active.title}</h2>
          <p>{active.desc}</p>
        </div>
        {tool === 'lot' && <LotRiskTool live={live} symbol={symbol} onOpenVoice={onOpenVoice} onOpenFirewall={openJournal} />}
        {tool === 'atr' && <AtrTool live={live} persona={persona} thaiGoldCtx={thaiGoldCtx} />}
        {tool === 'clock' && <SessionClockTool termData={termData} />}
        {tool === 'prop' && <PropGuardTool />}
        {tool === 'units' && <GoldUnitsTool live={live} />}
        {tool === 'pivot' && <PivotTool live={live} termData={termData} persona={persona} thaiGoldCtx={thaiGoldCtx} />}
        {tool === 'check' && <ChecklistTool livePrice={livePrice} onFirewallUpdated={onFirewallUpdated} sub={checkSub} onSub={setCheckSub} />}
        {tool === 'gamma' && <GammaChecklistTool onOpenMap={onNavigate ? () => onNavigate('map') : undefined} onOpenPlan={onNavigate ? () => onNavigate('plan') : undefined} />}
        {tool === 'pwa' && <PwaTool />}
      </div>
    </div>
  );
};
