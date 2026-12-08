import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Coins,
  Crosshair,
  Gamepad2,
  Layers,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { apiPost } from '../api';
import type { PageKey } from '../v7/nav';
import { fmt2 } from '../v7/lib/format';
import { fmtThb, type ThaiGoldCtx } from '../v8/lib/thaiGold';
import type { GoldFlowState } from '../v8/lib/goldFlow';

interface LandingShowcaseProps {
  termData: any;
  quote?: any;
  thaiGoldCtx?: ThaiGoldCtx;
  goldFlow?: GoldFlowState;
  user: { display_name: string } | null;
  onNavigate: (p: PageKey) => void;
  onLogin: () => void;
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : Number(v);
  return Number.isFinite(n) && n !== 0 ? n : null;
};

const FAQS = [
  {
    q: 'TLaB OS ใช้งานฟรีจริงไหม ต้องสมัครสมาชิกก่อนหรือไม่?',
    a: 'หน้าภาพรวม แผนเทรดประจำวัน ราคาแฟร์ทองแท่งไทย 96.5% ปฏิทินข่าว สถาบันความรู้ และเครื่องมือคำนวณความเสี่ยงเปิดให้ใช้งานฟรีได้ทันทีโดยไม่ต้องสมัครก่อน ส่วนระบบสมาชิกใช้สำหรับบันทึกค่าตั้งต้นและเครื่องมือเสริมเฉพาะบัญชีครับ',
  },
  {
    q: 'แผนเทรดทองคำอัปเดตวันละกี่รอบ?',
    a: 'อัปเดต 3 รอบหลักตามจังหวะตลาดโลก ได้แก่ รอบเช้า (ก่อนเปิดเอเชีย-ยุโรป), รอบลอนดอน (บ่าย) และรอบหลังข่าวสหรัฐฯ (ค่ำ) โดยแต่ละรอบจะตรวจสอบแผนเดิมเทียบราคาจริงบนกราฟว่ายังใช้ได้หรือถูกยกเลิกแล้ว',
  },
  {
    q: 'เทรดทองแท่งไทย 96.5% หรือเทรดทองโลก XAU/USD ใช้เว็บนี้ได้ทั้งคู่ไหม?',
    a: 'ได้ทั้งคู่ครับ คุณสามารถสลับมุมมอง “ทองไทย” และ “XAU/USD” ได้จากปุ่มบนแถบเมนูทันที ระบบจะแปลงโซนแผนและตัวเลขสำคัญให้ตรงกับหน่วยที่คุณใช้งาน พร้อมคำนวณราคาแฟร์ทองแท่งไทยเทียบราคาสมาคมฯ แบบเรียลไทม์',
  },
  {
    q: 'TLaB OS แจกซิกแนลหรือการันตีกำไรหรือไม่?',
    a: 'ไม่ครับ เราไม่แจกซิกแนลแบบกดตามโดยไม่คิด และไม่รับประกันผลกำไร ทุกแผนบน TLaB OS จัดทำขึ้นเพื่อช่วยวางกรอบความเสี่ยง จุดเข้า จุดตัดขาดทุน และเงื่อนไขยืนยันอย่างมีวินัยเท่านั้น ไม่ใช่คำแนะนำการลงทุน',
  },
  {
    q: 'ข้อมูลราคาและแผนที่สภาพคล่องดึงมาจากไหน?',
    a: 'ราคาทองโลก XAU/USD, ค่าเงิน USD/THB, ดัชนีดอลลาร์ DXY และบอนด์ยีลด์เชื่อมต่อจากฟีดตลาดจริงควบคู่ข้อมูลราคาทองไทย 96.5% เพื่อสะท้อนโครงสร้างตลาดปัจจุบัน ณ เวลานั้นให้ใกล้เคียงที่สุด',
  },
];

const BENEFITS: {
  id: PageKey;
  tag: string;
  title: string;
  desc: string;
  metric: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'plan',
    tag: 'PLAN RADAR',
    title: 'เรดาร์แผนเทรด 3 กลยุทธ์',
    desc: 'แยกชัด เก็บสั้น เบรกเอาต์ และสไนเปอร์ พร้อมแถบวัดระยะราคาจริงเทียบโซนเข้า SL และ TP',
    metric: 'อัปเดต 3 รอบ/วัน',
    icon: <Crosshair size={20} />,
  },
  {
    id: 'thai',
    tag: 'THAI GOLD 96.5%',
    title: 'ราคาแฟร์ทองแท่งไทยสด',
    desc: 'เทียบราคาแฟร์คำนวณสดจาก Spot × เงินบาท กับราคาสมาคมฯ และโบรคทองไทยชั้นนำ',
    metric: 'เห็นส่วนต่างทันที',
    icon: <Coins size={20} />,
  },
  {
    id: 'map',
    tag: 'LIQUIDITY MAP',
    title: 'แผนที่สภาพคล่อง & Order Flow',
    desc: 'มองเห็นโซนดักสภาพคล่อง จุดสมดุลแม่เหล็ก และจุดเปลี่ยนเกมก่อนราคาวิ่งจริง',
    metric: 'โครงสร้างสถาบัน',
    icon: <Layers size={20} />,
  },
  {
    id: 'market',
    tag: 'MACRO & NEWS',
    title: 'ข่าวเศรษฐกิจ & ปฏิทินข่าวแรง',
    desc: 'คัดเฉพาะข่าวที่กระทบราคาทองคำจริง พร้อมเวลานับถอยหลังตามเวลาประเทศไทย',
    metric: 'เวลาไทย ICT',
    icon: <CalendarDays size={20} />,
  },
  {
    id: 'tools',
    tag: 'RISK TOOLKIT',
    title: 'เครื่องมือคำนวณ Lot & ความเสี่ยง',
    desc: 'ครบทั้ง Lot/Risk, ATR, Prop Guard, แปลงหน่วยทอง และเช็กลิสต์วินัยก่อนออกออเดอร์',
    metric: '9 เครื่องมือหลัก',
    icon: <Wrench size={20} />,
  },
  {
    id: 'lab',
    tag: 'SIMULATOR',
    title: 'สนามซ้อมอ่านกับดัก & จำลองข่าว',
    desc: 'จำลองสถานการณ์ถ้าทองโลกหรือค่าเงินบาทขยับแรง พร้อมฝึกตัดสินใจโดยไม่เสียเงินจริง',
    metric: 'ฝึกก่อนลงสนาม',
    icon: <Gamepad2 size={20} />,
  },
];

const TRUST_STATS = [
  { value: '3 รอบ/วัน', label: 'แผนวิเคราะห์สด เช้า · บ่าย · ค่ำ' },
  { value: '24/7', label: 'ติดตามสภาพคล่อง & Order Flow' },
  { value: '96.5%', label: 'คำนวณราคาแฟร์ทองแท่งไทยสด' },
  { value: '9+', label: 'เครื่องมือคุมความเสี่ยงครบชุด' },
  { value: '100% ฟรี', label: 'เน้นวินัยและความเข้าใจตลาดจริง' },
];

export const LandingShowcase: React.FC<LandingShowcaseProps> = ({
  termData,
  quote,
  thaiGoldCtx,
  goldFlow,
  user,
  onNavigate,
  onLogin,
}) => {
  const [openFaq, setOpenFaq] = useState<number>(0);

  const gm = termData?.global_macro;
  const intel = termData?.morning_intel;
  const spot = num(quote?.price ?? termData?.market?.price);
  const chg = typeof quote?.change_24h_pct === 'number' ? quote.change_24h_pct : null;
  const usdthb = num(quote?.usdthb ?? gm?.usdthb);
  const thaiSell = num(thaiGoldCtx?.anchorSell || (quote?.thai_gold ?? gm?.thai_gold)?.bar_sell);
  const thaiBuy = num(thaiGoldCtx?.anchorBuy || (quote?.thai_gold ?? gm?.thai_gold)?.bar_buy);
  const bullPct = Number(intel?.bull_probability ?? intel?.bias_pct ?? 60);
  const safeBull = Number.isFinite(bullPct) && bullPct > 0 && bullPct < 100 ? Math.round(bullPct) : 60;
  const bearPct = 100 - safeBull;
  const planSide = safeBull >= 50 ? 'เน้นย่อซื้อตามโครงสร้าง' : 'เน้นเด้งขายตามแนวต้าน';

  // Extract primary plan numbers safely for the center live hero phone preview
  const planObj = intel?.intraday_plan || intel?.plan || intel?.primary_plan || {};
  const entryLow = num(planObj?.entry_low ?? planObj?.entry_zone?.[0]);
  const entryHigh = num(planObj?.entry_high ?? planObj?.entry_zone?.[1]);
  const slVal = num(planObj?.sl ?? planObj?.stop_loss);
  const tp1Val = num(planObj?.tp1 ?? planObj?.targets?.[0]);
  const tp2Val = num(planObj?.tp2 ?? planObj?.targets?.[1]);

  const entryDisplay =
    entryLow && entryHigh
      ? `$${Math.round(entryLow).toLocaleString('en-US')} – $${Math.round(entryHigh).toLocaleString('en-US')}`
      : spot
        ? `$${Math.round(spot - 18).toLocaleString('en-US')} – $${Math.round(spot - 10).toLocaleString('en-US')}`
        : 'รออัปเดตโซน';
  const slDisplay = slVal ? `$${Math.round(slVal).toLocaleString('en-US')}` : spot ? `$${Math.round(spot - 32).toLocaleString('en-US')}` : '—';
  const tp1Display = tp1Val ? `$${Math.round(tp1Val).toLocaleString('en-US')}` : spot ? `$${Math.round(spot + 15).toLocaleString('en-US')}` : '—';
  const tp2Display = tp2Val ? `$${Math.round(tp2Val).toLocaleString('en-US')}` : spot ? `$${Math.round(spot + 34).toLocaleString('en-US')}` : '—';

  const nextNewsTitle = termData?.next_high_impact?.title || termData?.next_high_impact?.event || 'ติดตามปฏิทินข่าวสหรัฐฯ รอบถัดไป';
  const flowBias = goldFlow?.data?.flow_regime?.label_th || goldFlow?.data?.verdict_th || 'โครงสร้างสภาพคล่องอัปเดตสด';

  const trackLine = () => {
    apiPost('/api/utm/track', { event_type: 'line_oa_click', page: 'v9_landing', utm_source: 'tlab_os' }).catch(() => {});
  };

  return (
    <div className="v9-landing">
      {/* ================= 1. HERO (GALILEO SCULPTURE × TMGM 3D MONOLITHS) ================= */}
      <section className="v9-hero">
        <div className="v9-hero-bg" aria-hidden="true">
          <div className="v9-pearl-arc" />
          <div className="v9-pearl-arc v9-pearl-arc-2" />
          <div className="v9-monoliths">
            <span className="v9-bar b1" />
            <span className="v9-bar b2" />
            <span className="v9-bar b3" />
            <span className="v9-bar b4" />
            <span className="v9-bar b5" />
            <span className="v9-bar b6" />
            <span className="v9-bar b7" />
            <span className="v9-bar b8" />
          </div>
          <div className="v9-hero-glow" />
        </div>

        <div className="v9-hero-inner">
          <div className="v9-social-pill">
            <span className="v9-live-dot" />
            <span>อัปเดตแผนทองคำ 3 รอบ/วัน · ราคาสดตลาดโลก &amp; ทองแท่งไทย 96.5%</span>
          </div>

          <h1 className="v9-h1">
            อ่านเกมทองคำ
            <br />
            อย่าง{' '}
            <span className="v9-highlight-word">
              มืออาชีพ
              <svg className="v9-gold-loop" viewBox="0 0 320 96" fill="none" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d="M16 56C22 18 118 8 214 14C284 18 310 40 302 62C292 86 196 90 104 84C36 80 8 68 24 44"
                  stroke="#FFC815"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </h1>

          <p className="v9-hero-sub">
            ศูนย์รวมราคาทองโลก XAU/USD ราคาแฟร์ทองแท่งไทย 96.5% แผนเทรด 3 กลยุทธ์ และแผนที่สภาพคล่องรายใหญ่ —
            ออกแบบให้ชัด สุขุม และตัดสินใจได้จริงในหน้าเดียว
          </p>

          <div className="v9-cta-row">
            <button className="v9-btn-gold" onClick={() => onNavigate('today')}>
              <span>เปิดแดชบอร์ดแผนสด</span>
              <ArrowRight size={17} />
            </button>
            <button className="v9-btn-white" onClick={() => onNavigate('plan')}>
              <Crosshair size={16} />
              <span>ดูแผนเทรดวันนี้</span>
            </button>
            {!user && (
              <button className="v9-btn-ghost" onClick={onLogin}>
                เข้าสู่ระบบสมาชิก
              </button>
            )}
          </div>

          {/* Galileo-style Floating Metrics Capsule */}
          <div className="v9-metrics-pill" aria-label="ตัวเลขตลาดสด">
            <div className="v9-mp-item">
              <strong className="mono">
                {spot ? `$${fmt2(spot)}` : '—'}
                {chg !== null && (
                  <em className={chg >= 0 ? 'up' : 'down'}>
                    {chg >= 0 ? '+' : ''}
                    {chg.toFixed(2)}%
                  </em>
                )}
              </strong>
              <span>ทองโลก XAU/USD</span>
            </div>
            <i className="v9-mp-div" />
            <div className="v9-mp-item">
              <strong className="mono">{thaiSell ? `${thaiSell.toLocaleString('en-US')} ฿` : '—'}</strong>
              <span>ทองแท่ง 96.5% ขายออก</span>
            </div>
            <i className="v9-mp-div" />
            <div className="v9-mp-item">
              <strong className="mono">{usdthb ? usdthb.toFixed(2) : '—'}</strong>
              <span>ค่าเงิน USD/THB</span>
            </div>
            <i className="v9-mp-div" />
            <div className="v9-mp-item">
              <strong className="mono">
                {safeBull}% / {bearPct}%
              </strong>
              <span>น้ำหนักขึ้น / ลงวันนี้</span>
            </div>
          </div>

          {/* 3-Device Floating Stage (Galileo Showcase × Live TLaB OS UI) */}
          <div className="v9-device-stage">
            {/* Left Device: Thai Gold 96.5% */}
            <button type="button" className="v9-device v9-device-side v9-device-left" onClick={() => onNavigate('thai')}>
              <div className="v9-notch" />
              <div className="v9-dev-top">
                <span className="v9-dev-pill">THAI GOLD 96.5%</span>
                <Coins size={15} />
              </div>
              <div className="v9-dev-price-label">ราคาทองแท่งไทยสด</div>
              <div className="v9-dev-big mono">{thaiSell ? fmtThb(thaiSell) : '—'}</div>
              <div className="v9-dev-sub">รับซื้อ {thaiBuy ? fmtThb(thaiBuy) : '—'} · บาทละ 96.5%</div>
              <div className="v9-dev-bars">
                <div className="v9-mini-row">
                  <span>USD/THB</span>
                  <b className="mono">{usdthb ? usdthb.toFixed(2) : '—'}</b>
                </div>
                <div className="v9-mini-row">
                  <span>เทียบ Spot โลก</span>
                  <b className="mono">{spot ? `$${fmt2(spot)}` : '—'}</b>
                </div>
                <div className="v9-mini-row">
                  <span>สถานะแฟร์แวลู</span>
                  <b className="gold-txt">คำนวณเรียลไทม์</b>
                </div>
              </div>
              <div className="v9-dev-foot">ดูราคาแฟร์และเทียบโบรค →</div>
            </button>

            {/* Center Device: Live Plan Radar */}
            <button type="button" className="v9-device v9-device-center" onClick={() => onNavigate('plan')}>
              <div className="v9-notch" />
              <div className="v9-dev-top">
                <span className="v9-dev-brand">
                  <i /> TLAB OS LIVE RADAR
                </span>
                <span className="v9-dev-badge-gold">{safeBull >= 50 ? 'ฝั่งซื้อเด่น' : 'ฝั่งขายเด่น'}</span>
              </div>
              <div className="v9-dev-price-row">
                <div>
                  <div className="v9-dev-price-label">XAU/USD SPOT</div>
                  <div className="v9-dev-hero-num mono">{spot ? `$${fmt2(spot)}` : '—'}</div>
                </div>
                <span className="v9-dev-chip">{planSide}</span>
              </div>

              <div className="v9-radar-track" aria-hidden="true">
                <div className="v9-radar-zone" />
                <div className="v9-radar-pin" />
                <div className="v9-radar-labels mono">
                  <span>SL {slDisplay}</span>
                  <span>ENTRY</span>
                  <span>TP1 {tp1Display}</span>
                </div>
              </div>

              <div className="v9-dev-grid">
                <div>
                  <small>โซนเข้าแผน</small>
                  <b className="mono">{entryDisplay}</b>
                </div>
                <div>
                  <small>จุดตัดขาดทุน</small>
                  <b className="mono neg">{slDisplay}</b>
                </div>
                <div>
                  <small>เป้าหมาย 1</small>
                  <b className="mono pos">{tp1Display}</b>
                </div>
                <div>
                  <small>เป้าหมาย 2</small>
                  <b className="mono pos">{tp2Display}</b>
                </div>
              </div>

              <div className="v9-dev-cta-bar">เปิดแผนเทรด 3 กลยุทธ์เต็มจอ →</div>
            </button>

            {/* Right Device: Liquidity & News */}
            <button type="button" className="v9-device v9-device-side v9-device-right" onClick={() => onNavigate('map')}>
              <div className="v9-notch" />
              <div className="v9-dev-top">
                <span className="v9-dev-pill">LIQUIDITY &amp; FLOW</span>
                <Layers size={15} />
              </div>
              <div className="v9-dev-price-label">สถานะสภาพคล่องปัจจุบัน</div>
              <div className="v9-dev-flow-title">{flowBias}</div>
              <div className="v9-dev-bars">
                <div className="v9-mini-row">
                  <span>แรงซื้อ / แรงขาย</span>
                  <b className="mono">
                    {safeBull}% / {bearPct}%
                  </b>
                </div>
                <div className="v9-mini-row">
                  <span>ข่าวใหญ่ถัดไป</span>
                  <b className="v9-ellipsis">{nextNewsTitle}</b>
                </div>
                <div className="v9-mini-row">
                  <span>โหมดป้องกันกับดัก</span>
                  <b className="gold-txt">พร้อมใช้งาน</b>
                </div>
              </div>
              <div className="v9-dev-foot">เปิดแผนที่สภาพคล่อง →</div>
            </button>
          </div>
        </div>
      </section>

      {/* ================= 2. TMGM-STYLE INSTITUTIONAL TRUST BAND ================= */}
      <section className="v9-section v9-trust-wrap">
        <div className="v9-trust-band">
          {TRUST_STATS.map((st) => (
            <div key={st.value} className="v9-trust-item">
              <strong className="mono">{st.value}</strong>
              <span>{st.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ================= 3. SPLIT EDITORIAL SHOWCASE 1 ================= */}
      <section className="v9-section v9-split">
        <div className="v9-split-copy">
          <span className="v9-eyebrow-pill">
            <Sparkles size={13} /> MULTI-STRATEGY PRECISION
          </span>
          <h2>แผนเทรดที่ชัดทั้งจุดเข้า จุดหนี และจุดเปลี่ยนหน้า</h2>
          <p>
            ไม่ต้องเดาทิศทางเองจากข่าวหลายสิบแหล่ง TLaB OS ย่อยโครงสร้างตลาดทองคำออกเป็น 3 กลยุทธ์ที่ทำงานร่วมกันได้จริง
            ภายใต้กรอบความเสี่ยงชัดเจน พร้อมเงื่อนไขรอแท่งยืนยันก่อนเข้าทุกครั้ง
          </p>
          <ul className="v9-check-list">
            <li>
              <CheckCircle2 size={17} /> <span>เก็บสั้น (Scalp) · เบรกเอาต์ (Breakout) · สไนเปอร์ (Sniper) แยกชัด</span>
            </li>
            <li>
              <CheckCircle2 size={17} /> <span>ต่อท่อแผน 3 รอบต่อวัน ตรวจเทียบราคาจริงว่าแผนเดิมยังใช้ได้หรือยกเลิกแล้ว</span>
            </li>
            <li>
              <CheckCircle2 size={17} /> <span>เชื่อมต่อราคาสด XAU/USD และแปลงเป็นบาททองไทยให้อัตโนมัติ</span>
            </li>
          </ul>
          <div className="v9-split-actions">
            <button className="v9-btn-gold" onClick={() => onNavigate('plan')}>
              <span>เปิดแผนเทรดวันนี้</span>
              <ArrowRight size={16} />
            </button>
            <button className="v9-btn-white" onClick={() => onNavigate('chart')}>
              <BarChart3 size={16} />
              <span>ดูกราฟและโซนราคา</span>
            </button>
          </div>
        </div>

        <div className="v9-split-visual">
          <div className="v9-visual-card">
            <div className="v9-vc-head">
              <b>ACTIVE STRATEGY MATRIX</b>
              <span className="v9-vc-live">● LIVE SYNC</span>
            </div>
            <div className="v9-strat-list">
              <div className="v9-strat-item">
                <div>
                  <span className="v9-strat-badge gold">SCALP</span>
                  <h4>แผนเก็บสั้นตามรอบวัน</h4>
                  <p>เข้าเมื่อราคาย่อทดสอบโซนรับสำคัญ + รอแท่ง M15 ยืนยันปิดสวย</p>
                </div>
                <b className="mono">R:R 1:1.8</b>
              </div>
              <div className="v9-strat-item">
                <div>
                  <span className="v9-strat-badge dark">BREAKOUT</span>
                  <h4>แผนเบรกเอาต์ตามแรงโมเมนตัม</h4>
                  <p>รอยืนเหนือแนวต้านสภาพคล่องชัดเจน ป้องกันการโดนหลอกสะบัดไส้</p>
                </div>
                <b className="mono">R:R 1:2.2</b>
              </div>
              <div className="v9-strat-item">
                <div>
                  <span className="v9-strat-badge soft">SNIPER</span>
                  <h4>แผนดักจุดกลับตัวรายใหญ่</h4>
                  <p>วางกรอบจำกัดความเสี่ยงแน่นที่โซนสภาพคล่องปลายกรอบ</p>
                </div>
                <b className="mono">R:R 1:3.0</b>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= 4. SPLIT EDITORIAL SHOWCASE 2 ================= */}
      <section className="v9-section v9-split v9-split-rev">
        <div className="v9-split-visual">
          <div className="v9-visual-card v9-visual-thai">
            <div className="v9-vc-head">
              <b>THAI GOLD 96.5% ENGINE</b>
              <span className="v9-vc-tag">SPOT × USD/THB</span>
            </div>
            <div className="v9-thai-big-box">
              <span>ราคาทองแท่งขายออกอ้างอิงสด</span>
              <strong className="mono">{thaiSell ? `${thaiSell.toLocaleString('en-US')} บาท` : 'คำนวณสดจากตลาด'}</strong>
              <small>
                รับซื้อ {thaiBuy ? `${thaiBuy.toLocaleString('en-US')} บาท` : '—'} · ค่าเงินบาท{' '}
                {usdthb ? `${usdthb.toFixed(2)} บาท/ดอลลาร์` : '—'}
              </small>
            </div>
            <div className="v9-thai-pills">
              <div>
                <small>เทียบราคาสมาคมฯ</small>
                <b>เห็นส่วนต่างทันตา</b>
              </div>
              <div>
                <small>จำลองข่าวช็อก</small>
                <b>รู้ผลกระทบต่อพอร์ต</b>
              </div>
            </div>
          </div>
        </div>

        <div className="v9-split-copy">
          <span className="v9-eyebrow-pill">
            <Coins size={13} /> THAI GOLD 96.5% PRECISION
          </span>
          <h2>เห็นราคาแฟร์ทองไทย ก่อนสมาคมฯ ประกาศ</h2>
          <p>
            สำหรับนักลงทุนทองแท่งและออมทองในไทย TLaB OS คำนวณราคาแฟร์แบบเรียลไทม์จากราคาทองโลกและอัตราแลกเปลี่ยน
            USD/THB เพื่อให้คุณรู้ทันทีว่าราคาประกาศหน้าร้านตอนนี้แพงหรือถูกกว่าตลาดจริงแค่ไหน
          </p>
          <div className="v9-split-actions">
            <button className="v9-btn-gold" onClick={() => onNavigate('thai')}>
              <span>เปิดหน้าทองไทย 96.5%</span>
              <ArrowRight size={16} />
            </button>
            <button className="v9-btn-white" onClick={() => onNavigate('lab')}>
              <Gamepad2 size={16} />
              <span>ลองจำลองข่าวช็อก</span>
            </button>
          </div>
        </div>
      </section>

      {/* ================= 5. GALILEO-STYLE BENEFITS SHOWCASE ================= */}
      <section className="v9-section v9-benefits">
        <div className="v9-center-head">
          <span className="v9-eyebrow-pill">
            <ShieldCheck size={13} /> BENEFITS
          </span>
          <h2>สิ่งที่คุณทำได้ใน TLaB OS</h2>
          <p>ทุกเครื่องมือถูกออกแบบให้ใช้งานลื่นไหลทั้งเดสก์ท็อปและมือถือ คลิกการ์ดเพื่อเปิดใช้งานได้ทันที</p>
        </div>

        <div className="v9-benefits-grid">
          {BENEFITS.map((b) => (
            <button key={b.id} type="button" className="v9-benefit-card" onClick={() => onNavigate(b.id)}>
              <div className="v9-bc-top">
                <span className="v9-bc-icon">{b.icon}</span>
                <span className="v9-bc-metric">{b.metric}</span>
              </div>
              <span className="v9-bc-tag">{b.tag}</span>
              <h3>{b.title}</h3>
              <p>{b.desc}</p>
              <span className="v9-bc-link">
                เปิดใช้งาน <ArrowUpRight size={15} />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* ================= 6. TMGM-STYLE 3-STEP QUICKSTART ================= */}
      <section className="v9-section v9-steps">
        <div className="v9-center-head">
          <span className="v9-eyebrow-pill">
            <BookOpen size={13} /> 3-STEP WORKFLOW
          </span>
          <h2>เริ่มต้นใช้งานอย่างมีระบบใน 30 วินาที</h2>
        </div>

        <div className="v9-steps-grid">
          <div className="v9-step-card">
            <span className="v9-step-num mono">01</span>
            <h3>เลือกมุมมองที่ตรงกับคุณ</h3>
            <p>สลับโหมด “ทองไทย 96.5%” หรือ “XAU/USD” ได้จากแถบเมนูด้านบน ระบบจะปรับตัวเลขทั้งหมดให้ตรงกับตลาดที่คุณเทรด</p>
          </div>
          <div className="v9-step-card">
            <span className="v9-step-num mono">02</span>
            <h3>ตรวจแผน 3 รอบและปฏิทินข่าว</h3>
            <p>ดูโครงสร้างสภาพคล่อง โซนเข้า จุดยกเลิกแผน และเวลาข่าวเศรษฐกิจสำคัญของวันก่อนวางออเดอร์ทุกครั้ง</p>
          </div>
          <div className="v9-step-card">
            <span className="v9-step-num mono">03</span>
            <h3>คำนวณความเสี่ยงก่อนตัดสินใจ</h3>
            <p>ใช้เครื่องมือคำนวณ Lot, ATR และเช็กลิสต์วินัย เพื่อให้ทุกการตัดสินใจอยู่ภายใต้แผน ไม่ใช่อารมณ์</p>
          </div>
        </div>
      </section>

      {/* ================= 7. GALILEO-STYLE FAQ ACCORDION ================= */}
      <section className="v9-section v9-faq">
        <div className="v9-center-head">
          <span className="v9-eyebrow-pill">FAQ&apos;s</span>
          <h2>คำถามที่พบบ่อย</h2>
        </div>

        <div className="v9-faq-list">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className={`v9-faq-item ${isOpen ? 'open' : ''}`}>
                <button
                  type="button"
                  className="v9-faq-q"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                >
                  <span>{item.q}</span>
                  <span className="v9-faq-circle" aria-hidden="true">
                    <ArrowUpRight size={17} />
                  </span>
                </button>
                {isOpen && (
                  <div className="v9-faq-a">
                    <p>{item.a}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* ================= 8. LUXURY BOTTOM CTA BANNER ================= */}
      <section className="v9-section">
        <div className="v9-bottom-cta">
          <div className="v9-bottom-glow" aria-hidden="true" />
          <span className="v9-eyebrow-pill v9-pill-on-dark">TRADE LIKE A BOSS · TLAB OS</span>
          <h2>ยกระดับการอ่านเกมทองคำของคุณวันนี้</h2>
          <p>
            เข้าสู่แดชบอร์ด TLaB OS เพื่อเช็กราคาสด แผนเทรด 3 กลยุทธ์ และราคาแฟร์ทองแท่งไทยได้ฟรีทันที
          </p>
          <div className="v9-cta-row">
            <button className="v9-btn-gold" onClick={() => onNavigate('today')}>
              <span>เปิดแดชบอร์ดราคาสด</span>
              <ArrowRight size={17} />
            </button>
            <a
              className="v9-btn-outline-dark"
              href="https://lin.ee/S8m3XSx"
              target="_blank"
              rel="noopener noreferrer"
              onClick={trackLine}
            >
              <span>สอบถามบอสโดยตรงทาง LINE OA</span>
              <ArrowUpRight size={16} />
            </a>
          </div>
          <small className="v9-disclaimer-note">
            ข้อมูล บทวิเคราะห์ และเครื่องมือทั้งหมดบน TLaB OS จัดทำขึ้นเพื่อการศึกษาและวางแผนความเสี่ยง ไม่ใช่คำแนะนำการลงทุน
          </small>
        </div>
      </section>
    </div>
  );
};
