import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  CandlestickChart,
  CheckCircle2,
  ChevronDown,
  Coins,
  Crosshair,
  Gamepad2,
  Layers,
  PlayCircle,
  Radar,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { apiPost } from '../api';
import type { PageKey } from '../v7/nav';
import { usePrefs } from '../v7/prefs';
import { buildPlans } from '../v7/lib/plan';
import { fmt2 } from '../v7/lib/format';
import { fmtThb, usdToThai, type ThaiGoldCtx } from '../v8/lib/thaiGold';
import { currentSession, goldMarketState, ictClock, useNow } from '../v8/lib/market';
import type { GoldFlowState } from '../v8/lib/goldFlow';
import { DailyAnalysisReader } from '../v8/DailyAnalysisReader';
import { CuratedNewsRadar } from '../v8/CuratedNewsRadar';
import { DailyVideoBriefs } from '../v8/DailyVideoBriefs';
import { ThaiFairValue } from '../v7/components/ThaiFairValue';
import { GoldConvertWidget } from './GoldConvertWidget';
import { SERVICE_MENU_ITEMS } from '../v7/nav';
import { useDeskLevels, usePlanResults } from '../v12/hooks';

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
    q: 'Trade Like a Boss (TLaB OS) ใช้งานฟรีจริงไหม ต้องสมัครสมาชิกก่อนหรือไม่?',
    a: 'เปิดให้ใช้งานฟรีได้ทันทีโดยไม่ต้องสมัครสมาชิกก่อน ทั้งแผนทองคำรายวัน 3 รอบ ราคาแฟร์ทองแท่งไทย 96.5% เรดาร์ข่าวเด่น ปฏิทินเศรษฐกิจ สถาบัน TLaB Academy และเครื่องมือคำนวณความเสี่ยงทั้ง 9 ตัว',
  },
  {
    q: 'TLaB OS คำนวณราคาแฟร์ทองแท่งไทย 96.5% เทียบสมาคมค้าทองคำอย่างไร?',
    a: 'คำนวณราคาทฤษฎีแบบเรียลไทม์จากสูตร Spot XAU/USD × อัตราแลกเปลี่ยน USD/THB × (15.244 / 31.1035) × 0.965 แล้วเทียบกับราคาประกาศสมาคมฯ และโบรคทองไทย เพื่อให้เห็นทันทีว่าตอนนี้แพงหรือถูกกว่าแฟร์กี่บาท',
  },
  {
    q: 'แผนวิเคราะห์ทองคำรายวันอัปเดตกี่โมงบ้าง?',
    a: 'อัปเดตต่อเนื่องวันละ 3 รอบตามเวลาไทย (ICT) ได้แก่ รอบเช้า 07:00 น. รอบลอนดอน 14:15 น. และรอบหลังข่าวสหรัฐฯ 21:15 น. โดยทุกรอบจะตรวจเทียบแผนเดิมกับราคาจริงบนกราฟว่ายังใช้ได้หรือถูกยกเลิกแล้ว',
  },
  {
    q: 'เทรดทองแท่งไทย 96.5% กับเทรดทองโลก XAU/USD ใช้เว็บนี้ได้ทั้งคู่ไหม?',
    a: 'ได้ทั้งคู่ครับ แค่กดสลับมุมมอง “ทองไทย” หรือ “XAU/USD” บนแถบเมนูด้านบน ระบบจะปรับตัวเลข โซนแผน และเครื่องมือหลักให้ตรงกับหน่วยที่คุณใช้งานจริงทันที',
  },
  {
    q: 'บทวิเคราะห์บน TLaB OS เป็นคำแนะนำการลงทุนหรือการันตีกำไรหรือไม่?',
    a: 'ไม่ใช่ครับ บทวิเคราะห์และเครื่องมือทั้งหมดจัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจและการบริหารความเสี่ยงเท่านั้น ไม่ใช่คำแนะนำการลงทุน ไม่มีการันตีกำไร และเน้นการวาง Stop Loss ทุกครั้ง',
  },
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
  const { persona } = usePrefs();
  const now = useNow(15000);
  const [wsTab, setWsTab] = useState<'analysis' | 'radar' | 'convert' | 'videos'>('analysis');
  const [openFaq, setOpenFaq] = useState<number>(0);

  const isThai = persona === 'thai';
  const gm = termData?.global_macro;
  const intel = termData?.morning_intel;
  const { data: desk } = useDeskLevels();
  const { data: planResults } = usePlanResults();
  const marketState = goldMarketState(now);
  const session = currentSession(now);

  const spot = num(quote?.price ?? termData?.market?.price ?? desk?.spot_live ?? intel?.spot_ref);
  const chg = typeof quote?.change_24h_pct === 'number' ? quote.change_24h_pct : (desk?.spot_chg_24h_pct ?? null);
  const usdthb = num(quote?.usdthb ?? gm?.usdthb ?? desk?.thai_gold?.usd_thb);
  const thaiGoldRaw = quote?.thai_gold ?? gm?.thai_gold;
  const thaiSell = num(thaiGoldCtx?.anchorSell || thaiGoldRaw?.bar_sell || desk?.thai_gold?.bar_sell);
  const thaiBuy = num(thaiGoldCtx?.anchorBuy || thaiGoldRaw?.bar_buy || desk?.thai_gold?.bar_buy);
  const fairBasis =
    typeof thaiGoldCtx?.basisThb === 'number'
      ? Math.round(thaiGoldCtx.basisThb)
      : desk?.thai_gold?.premium_baht != null
        ? Math.round(desk.thai_gold.premium_baht)
        : null;

  const rawBull = Number(intel?.bull_pct ?? intel?.bull_probability ?? intel?.bias_pct ?? 50);
  const bullPct = Number.isFinite(rawBull) && rawBull > 0 && rawBull < 100 ? Math.round(rawBull) : 50;
  const bearPct = 100 - bullPct;

  const plans = buildPlans(intel, spot ?? undefined);
  const activePlan = isThai ? plans.swing || plans.short : plans.short || plans.swing;
  const entryLow = activePlan?.entryLow ?? null;
  const entryHigh = activePlan?.entryHigh ?? null;
  const slVal = activePlan?.sl ?? null;
  const tp1Val = activePlan?.tps?.[0] ?? null;
  const tp2Val = activePlan?.tps?.[1] ?? null;
  const hasLiveLevels = Boolean((entryLow && entryHigh) || slVal || tp1Val);

  const toLocalLevel = (usdVal: number | null): string => {
    if (!usdVal) return 'รอเปิดตลาด';
    if (isThai && thaiGoldCtx?.ready) {
      const thb = usdToThai(usdVal, thaiGoldCtx, 10);
      if (Number.isFinite(thb) && thb > 0) return `${fmtThb(thb)} ฿`;
    }
    return `$${Math.round(usdVal).toLocaleString('en-US')}`;
  };

  const entryDisplay =
    entryLow && entryHigh ? `${toLocalLevel(entryLow)} – ${toLocalLevel(entryHigh)}` : 'รอเปิดตลาด';
  const slDisplay = slVal ? toLocalLevel(slVal) : '—';
  const tp1Display = tp1Val ? toLocalLevel(tp1Val) : '—';
  const tp2Display = tp2Val ? toLocalLevel(tp2Val) : '—';

  const headlineSummary =
    intel?.daily_bias ||
    intel?.headline_hook ||
    'ติดตามโครงสร้างราคาทองคำและโซนสภาพคล่องสำคัญ อัปเดตแผนต่อเนื่อง 3 รอบต่อวัน (07:00 · 14:15 · 21:15 น.)';

  const regimeLabel = intel?.market_regime
    ? String(intel.market_regime)
    : bullPct >= 55
      ? 'เอียงฝั่งขึ้น'
      : bullPct <= 45
        ? 'เอียงฝั่งลง'
        : 'SIDEWAYS';

  const planDateLabel = intel?.generated_at_ict || intel?.updated_at || intel?.date_ict || 'อัปเดต 3 รอบ/วัน (ICT)';
  const nextNewsTitle = termData?.next_high_impact?.title || termData?.next_high_impact?.event || 'ตรวจปฏิทินข่าวเศรษฐกิจสหรัฐฯ';
  const nextNewsTime = termData?.next_high_impact?.time_ict || termData?.next_high_impact?.time_th || 'ปฏิทินข่าว';
  const flowStatus = goldFlow?.data?.flow_regime?.label_th || goldFlow?.data?.verdict_th || 'ติดตามแรงซื้อ-ขายและสภาพคล่อง 24/7';

  const trackLine = () => {
    apiPost('/api/utm/track', { event_type: 'line_oa_click', page: 'v14_home', utm_source: 'tlab_os' }).catch(() => {});
  };

  return (
    <div className="v14-home">
      {/* 1. EDITORIAL MASTHEAD & LIVE BULLION COMMAND HERO */}
      <div>
        <div className="v14-issue-bar" aria-label="สถานะรอบแผนและตลาด">
          <div className="v14-issue-left">
            <span className="v14-issue-tag">TLAB OS · DESK</span>
            <span>แผนทองคำรายวัน 3 รอบ (07:00 · 14:15 · 21:15 น.) · ข้อมูลมหภาค FRED &amp; CFTC COT</span>
          </div>
          <div className="v14-issue-right">
            <span className="v14-live-pill">
              <span className={`v14-dot ${marketState === 'open' ? '' : 'closed'}`} />
              <span>{marketState === 'open' ? session.label : 'ตลาดทองโลกพักทำการ'}</span>
            </span>
            <span>{ictClock(now)} ICT</span>
          </div>
        </div>

        <section className="v14-hero" aria-label="ภาพรวมราคาทองคำและแผนล่าสุด">
          {/* Left: Editorial Headline + Architectural Bullion Ledger */}
          <div className="v14-hero-editorial">
            <div>
              <div className="v14-kicker">
                <span className="v14-kicker-line" />
                <span>{isThai ? 'THAI BULLION 96.5% · LIVE FAIR VALUE' : 'XAU/USD SPOT · INSTITUTIONAL DESK'}</span>
              </div>

              <h1 className="v14-h1" style={{ marginTop: 12 }}>
                {isThai ? (
                  <>
                    ราคาแฟร์ <span className="v14-h1-accent">ทองแท่งไทย 96.5%</span>
                    <br />
                    และแผนทองคำสดรายวัน
                  </>
                ) : (
                  <>
                    แผนเทรด <span className="v14-h1-serif">XAU/USD</span>
                    <br />
                    และโครงสร้างสภาพคล่องสด
                  </>
                )}
              </h1>

              <p className="v14-lead" style={{ marginTop: 14 }}>
                {isThai
                  ? 'เทียบราคาทองแท่งไทยกับราคาแฟร์ตาม Spot โลกและค่าเงินบาทแบบเรียลไทม์ พร้อมแผนรับมือ 3 รอบต่อวันในภาษาคนเข้าใจง่าย'
                  : 'แผนเทรดทองคำสองฝั่งที่มีโซนเข้า จุดตัดขาดทุน และจุดยกเลิกแผนชัดเจน อ้างอิงข้อมูลมหภาค FRED และ CFTC COT ตรวจสอบย้อนหลังได้'}
              </p>
            </div>

            {/* Hairline Live Price Ledger (Zero Nested Box Soup) */}
            <div className="v14-quote-block">
              <div className="v14-quote-primary">
                <div>
                  <div className="v14-quote-label">
                    {isThai ? <Coins size={14} /> : <BarChart3 size={14} />}
                    <span>{isThai ? 'ทองแท่งไทย 96.5% (ขายออกอ้างอิงสด)' : 'ทองคำโลก XAU/USD (Spot)'}</span>
                  </div>
                  <div className="v14-quote-figure-row">
                    <span className="v14-quote-figure">
                      {isThai ? (thaiSell ? `${fmtThb(thaiSell)} ฿` : '—') : spot ? `$${fmt2(spot)}` : '—'}
                    </span>
                    {isThai ? (
                      fairBasis !== null && fairBasis !== 0 ? (
                        <span className={`v14-delta-pill ${fairBasis > 0 ? 'gold' : 'up'}`}>
                          {fairBasis > 0 ? `สูงกว่าแฟร์ +${fairBasis} ฿` : `ต่ำกว่าแฟร์ ${fairBasis} ฿`}
                        </span>
                      ) : null
                    ) : chg !== null ? (
                      <span className={`v14-delta-pill ${chg >= 0 ? 'up' : 'down'}`}>
                        {chg >= 0 ? '+' : ''}
                        {chg.toFixed(2)}%
                      </span>
                    ) : null}
                  </div>
                  <div className="v14-quote-sub">
                    {isThai
                      ? `รับซื้อ ${thaiBuy ? `${fmtThb(thaiBuy)} ฿` : '—'} · อ้างอิง Spot โลก ${spot ? `$${fmt2(spot)}` : '—'}`
                      : `ทองแท่งไทย 96.5% ขายออก ${thaiSell ? `${fmtThb(thaiSell)} ฿` : '—'}`}
                  </div>
                </div>
              </div>

              <div className="v14-metrics-strip">
                <div className="v14-metric-col">
                  <span>{isThai ? 'ทองโลก XAU/USD' : 'ทองแท่งไทย 96.5%'}</span>
                  <strong>
                    {isThai ? (spot ? `$${fmt2(spot)}` : '—') : thaiSell ? `${fmtThb(thaiSell)} ฿` : '—'}
                  </strong>
                </div>
                <div className="v14-metric-col">
                  <span>อัตราแลกเปลี่ยน USD/THB</span>
                  <strong>{usdthb ? `${Number(usdthb).toFixed(2)} ฿` : '—'}</strong>
                </div>
                <div className="v14-metric-col">
                  <span>น้ำหนักทิศทางวันนี้</span>
                  <strong>
                    <span className="pos">ขึ้น {bullPct}%</span> · <span className="neg">ลง {bearPct}%</span>
                  </strong>
                </div>
              </div>
            </div>

            <div className="v14-cta-row">
              <button type="button" className="v14-btn-primary" onClick={() => onNavigate('today')}>
                <span>เปิดแดชบอร์ดแผนวันนี้</span>
                <ArrowRight size={16} />
              </button>
              <button type="button" className="v14-btn-secondary" onClick={() => onNavigate(isThai ? 'thai' : 'chart')}>
                {isThai ? <Coins size={16} /> : <CandlestickChart size={16} />}
                <span>{isThai ? 'เทียบโบรคและพอร์ตทองไทย' : 'เปิดกราฟ & โซนราคา'}</span>
              </button>
              {!user && (
                <button type="button" className="v14-btn-ghost" onClick={onLogin}>
                  เข้าสู่ระบบสมาชิก
                </button>
              )}
            </div>
          </div>

          {/* Right: Active Gold Plan Dossier (Smart Weekend State — Zero Empty Dashes) */}
          <aside className="v14-dossier" aria-label="สรุปแผนทองคำรอบล่าสุด">
            <div className="v14-dossier-head">
              <div>
                <h2>แผนทองคำรอบล่าสุด</h2>
                <div className="v14-dossier-meta">{planDateLabel}</div>
              </div>
              <span className="v14-regime-chip">{regimeLabel}</span>
            </div>

            <div className="v14-bias-wrap">
              <div className="v14-bias-labels">
                <span className="pos">ฝั่งขึ้น {bullPct}%</span>
                <span className="neg">ฝั่งลง {bearPct}%</span>
              </div>
              <div className="v14-bias-track" aria-label={`น้ำหนักขึ้น ${bullPct}% ลง ${bearPct}%`}>
                <div className="v14-bias-bull" style={{ width: `${bullPct}%` }} />
                <div className="v14-bias-bear" style={{ width: `${bearPct}%` }} />
              </div>
            </div>

            <blockquote className="v14-dossier-quote">{headlineSummary}</blockquote>

            {hasLiveLevels ? (
              <div className="v14-ledger-grid">
                <div className="v14-ledger-cell">
                  <span>โซนจับตาหลัก ({isThai ? 'บาททอง' : 'USD'})</span>
                  <strong>{entryDisplay}</strong>
                </div>
                <div className="v14-ledger-cell">
                  <span>จุดตัดขาดทุน (SL)</span>
                  <strong className="neg">{slDisplay}</strong>
                </div>
                <div className="v14-ledger-cell">
                  <span>เป้าหมายแรก (TP1)</span>
                  <strong className="pos">{tp1Display}</strong>
                </div>
                <div className="v14-ledger-cell">
                  <span>เป้าหมายถัดไป (TP2)</span>
                  <strong className="pos">{tp2Display}</strong>
                </div>
              </div>
            ) : (
              <div className="v14-ledger-grid">
                <div className="v14-ledger-cell">
                  <span>ราคาปิดล่าสุด (Spot)</span>
                  <strong>{spot ? `$${fmt2(spot)}` : '—'}</strong>
                </div>
                <div className="v14-ledger-cell">
                  <span>ทองแท่ง 96.5% อ้างอิง</span>
                  <strong className="gold">{thaiSell ? `${fmtThb(thaiSell)} ฿` : '—'}</strong>
                </div>
                <div className="v14-ledger-cell">
                  <span>รอบอัปเดตแผน (ICT)</span>
                  <strong>07:00 · 14:15 · 21:15</strong>
                </div>
                <div className="v14-ledger-cell">
                  <span>สถิติตรวจแผนจริง</span>
                  <strong className="pos">
                    {planResults
                      ? `Win+BE ${planResults.summary.win_or_be_pct}% (${planResults.summary.executed_count} ไม้)`
                      : 'ตรวจเทียบกราฟทุกรอบ'}
                  </strong>
                </div>
              </div>
            )}

            <div className="v14-event-row">
              <span className="v14-event-left">
                <CalendarDays size={15} />
                <b>{nextNewsTitle}</b>
              </span>
              <span className="v14-event-time">{nextNewsTime}</span>
            </div>

            <button
              type="button"
              className="v14-btn-primary"
              style={{ width: '100%' }}
              onClick={() => onNavigate('plan')}
            >
              <span>เปิดแผนเต็ม 3 กลยุทธ์ &amp; จุดเปลี่ยนหน้า</span>
              <ArrowRight size={16} />
            </button>
          </aside>
        </section>
      </div>

      {/* 2. ARCHITECTURAL 5-PILLAR ECOSYSTEM STRIP */}
      <section className="v14-section" aria-label="บริการหลักของ TLaB Gold">
        <div className="v14-sec-header">
          <div>
            <div className="v14-eyebrow">TLAB GOLD ECOSYSTEM · 5 CORE MODULES</div>
            <h2 className="v14-h2">เลือกเครื่องมือและบริการที่ใช้งานจริงได้ทันที</h2>
          </div>
          {planResults && (
            <button type="button" className="v14-proof-link" onClick={() => onNavigate('today')}>
              <span>
                ผลตรวจแผนจริง {planResults.summary.executed_count} ไม้ (Win+BE {planResults.summary.win_or_be_pct}%)
              </span>
              <ArrowUpRight size={14} />
            </button>
          )}
        </div>

        <div className="v14-ecosystem-grid">
          {SERVICE_MENU_ITEMS.map((svc) => (
            <button key={svc.id} type="button" className="v14-eco-tile" onClick={() => onNavigate(svc.id)}>
              <div className="v14-eco-top">
                <span className="v14-eco-icon">{svc.icon}</span>
                <ArrowUpRight size={16} className="v14-eco-arrow" />
              </div>
              <strong>{svc.title}</strong>
              <p>{svc.desc}</p>
            </button>
          ))}
        </div>
      </section>

      {/* 3. LIVE INTERACTIVE WORKSPACE STAGE */}
      <section className="v14-section" aria-label="พื้นที่ใช้งานข้อมูลสด">
        <div className="v14-sec-header">
          <div>
            <div className="v14-eyebrow">LIVE WORKSPACE · REAL-TIME DESK</div>
            <h2 className="v14-h2">ข้อมูลสดประกอบการตัดสินใจวันนี้</h2>
            <p className="v14-sec-sub">
              อ่านบทวิเคราะห์ เช็กเรดาร์ข่าวเด่น แปลงมูลค่าทองแท่งไทย หรือดูคลิปสรุปได้ทันทีในหน้าเดียว
            </p>
          </div>

          <div className="v14-ws-tabs" role="tablist" aria-label="สลับโมดูลข้อมูลสด">
            <button
              type="button"
              role="tab"
              aria-selected={wsTab === 'analysis'}
              className={`v14-ws-tab ${wsTab === 'analysis' ? 'on' : ''}`}
              onClick={() => setWsTab('analysis')}
            >
              <Crosshair size={14} />
              <span>บทวิเคราะห์ &amp; แผน</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={wsTab === 'radar'}
              className={`v14-ws-tab ${wsTab === 'radar' ? 'on' : ''}`}
              onClick={() => setWsTab('radar')}
            >
              <Radar size={14} />
              <span>เรดาร์ข่าวเด่น</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={wsTab === 'convert'}
              className={`v14-ws-tab ${wsTab === 'convert' ? 'on' : ''}`}
              onClick={() => setWsTab('convert')}
            >
              <Coins size={14} />
              <span>แปลงทอง 96.5% สด</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={wsTab === 'videos'}
              className={`v14-ws-tab ${wsTab === 'videos' ? 'on' : ''}`}
              onClick={() => setWsTab('videos')}
            >
              <PlayCircle size={14} />
              <span>คลิปสรุปตลาด</span>
            </button>
          </div>
        </div>

        <div className="v14-ws-stage">
          {wsTab === 'analysis' && (
            <DailyAnalysisReader termData={termData} persona={persona} thaiGoldCtx={thaiGoldCtx} goldFlow={goldFlow} />
          )}
          {wsTab === 'radar' && <CuratedNewsRadar termData={termData} onOpenFull={() => onNavigate('market')} />}
          {wsTab === 'convert' && (
            <div className="v11-thai-desk-grid">
              <GoldConvertWidget
                spot={spot ?? undefined}
                usdthb={usdthb ?? undefined}
                thaiGoldCtx={thaiGoldCtx}
                onOpenTools={() => onNavigate('thai')}
              />
              <ThaiFairValue
                spot={spot ?? undefined}
                usdthb={usdthb ?? undefined}
                thaiGold={thaiGoldRaw}
                variant="hero"
              />
            </div>
          )}
          {wsTab === 'videos' && <DailyVideoBriefs />}
        </div>
      </section>

      {/* 4. ASYMMETRIC EDITORIAL CAPABILITIES BENTO */}
      <section className="v14-section" aria-label="เครื่องมือหลักบน TLaB OS">
        <div className="v14-sec-header">
          <div>
            <div className="v14-eyebrow">RISK ARCHITECTURE &amp; INTELLIGENCE</div>
            <h2 className="v14-h2">ระบบวิเคราะห์และเครื่องมือบริหารความเสี่ยงครบวงจร</h2>
            <p className="v14-sec-sub">
              ออกแบบสำหรับทั้งนักลงทุนทองแท่งไทยและเทรดเดอร์ XAU/USD โดยยึดวินัยความเสี่ยงเป็นศูนย์กลาง
            </p>
          </div>
        </div>

        <div className="v14-bento">
          <div className="v14-bento-card featured v14-span-7">
            <div>
              <h3>แผนที่สภาพคล่องและ Order Flow 24/7</h3>
              <p>
                เห็นภาพรวมแรงซื้อ-ขายจริงในตลาดทองคำและจุดดักสภาพคล่องสำคัญ ลดความเสี่ยงจากการไล่ราคาผิดจังหวะหรือโดนสะบัดกินสต็อป
                — สถานะล่าสุด: <strong>{flowStatus}</strong>
              </p>
            </div>
            <div className="v14-tags">
              <span className="v14-tag">Order Flow 24/7</span>
              <span className="v14-tag">โซนสภาพคล่อง H1/H4</span>
              <span className="v14-tag">กราฟแท่งเทียนสด</span>
              <span className="v14-tag">CFTC COT รายสัปดาห์</span>
            </div>
            <div className="v14-bento-actions">
              <button type="button" className="v14-bento-btn" onClick={() => onNavigate('map')}>
                <span>เปิดแผนที่สภาพคล่อง</span>
                <ArrowRight size={15} />
              </button>
              <button type="button" className="v14-bento-btn-ghost" onClick={() => onNavigate('chart')}>
                <Layers size={15} />
                <span>เปิดกราฟสด</span>
              </button>
            </div>
          </div>

          <div className="v14-bento-card v14-span-5">
            <div>
              <h3>เครื่องมือคุมความเสี่ยง 9 ตัว</h3>
              <p>
                คำนวณ Lot Size จากความเสี่ยงเป็นเปอร์เซ็นต์ วางระยะ SL/บังหน้าทุนตาม ATR แปลงหน่วยน้ำหนักทอง และเช็กลิสต์วินัยก่อนกดคำสั่ง
              </p>
            </div>
            <div className="v14-tags">
              <span className="v14-tag">Lot/Risk</span>
              <span className="v14-tag">ATR Stop</span>
              <span className="v14-tag">Prop Guard</span>
              <span className="v14-tag">6-Gate Checklist</span>
            </div>
            <div className="v14-bento-actions">
              <button type="button" className="v14-bento-btn" onClick={() => onNavigate('tools')}>
                <Wrench size={15} />
                <span>เปิดศูนย์เครื่องมือทั้งหมด</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>

          <div className="v14-bento-card v14-span-5">
            <div>
              <h3>สนามซ้อมอ่านกับดัก &amp; จำลองข่าวช็อก</h3>
              <p>
                ทดลองจำลองผลกระทบเมื่อ Spot หรือค่าเงินบาทขยับแรงต่อพอร์ตทองไทย พร้อมฝึกแยกโครงสร้างกับดักตลาดก่อนลงสนามจริง
              </p>
            </div>
            <div className="v14-tags">
              <span className="v14-tag">Shock Simulator</span>
              <span className="v14-tag">Trap Trainer</span>
            </div>
            <div className="v14-bento-actions">
              <button type="button" className="v14-bento-btn" onClick={() => onNavigate('lab')}>
                <Gamepad2 size={15} />
                <span>เข้าสนามซ้อม</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>

          <div className="v14-bento-card v14-span-7">
            <div>
              <h3>สถาบัน TLaB Academy — คลังความรู้ทองคำและมหภาค</h3>
              <p>
                รวบรวมบทความเจาะลึก คอร์สเรียนเป็นขั้นตอน E-Book และคลังคำศัพท์การเทรดที่อธิบายกลไกตลาดจริงด้วยภาษาไทยเข้าใจง่าย ไม่มีคำขายฝัน
              </p>
            </div>
            <div className="v14-tags">
              <span className="v14-tag">บทความเจาะลึก</span>
              <span className="v14-tag">คอร์สเรียนฟรี</span>
              <span className="v14-tag">E-Book</span>
              <span className="v14-tag">คลังคำศัพท์ &amp; FAQ</span>
            </div>
            <div className="v14-bento-actions">
              <button type="button" className="v14-bento-btn" onClick={() => onNavigate('academy')}>
                <BookOpen size={15} />
                <span>เข้าสู่สถาบัน TLaB Academy</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 5. EDITORIAL TRANSPARENCY & ACCORDION FAQ */}
      <section className="v14-trust-faq" aria-label="มาตรฐานบรรณาธิการและคำถามที่พบบ่อย">
        <div className="v14-trust-box">
          <div className="v14-trust-head">
            <ShieldCheck size={20} />
            <h2>โปร่งใส ตรวจสอบได้ ภายใต้แนวคิด Real &amp; Honest</h2>
          </div>
          <p>
            TLaB OS แยกข้อมูลตัวเลขเศรษฐกิจ มุมมองแผนเทรดสองฝั่ง และสื่อการเรียนรู้ออกจากกันอย่างชัดเจน
            อ้างอิงจากแหล่งสาธารณะที่ตรวจสอบย้อนหลังได้จริง และยึดวินัยบริหารความเสี่ยงเป็นอันดับแรก
          </p>
          <ul className="v14-source-list">
            <li>
              <CheckCircle2 size={15} />
              <span>ผลตอบแทนพันธบัตรและมหภาคจาก Federal Reserve (FRED)</span>
            </li>
            <li>
              <CheckCircle2 size={15} />
              <span>สถานะนักลงทุนสถาบันจากรายงาน CFTC COT และ World Gold Council</span>
            </li>
            <li>
              <CheckCircle2 size={15} />
              <span>ราคาอ้างอิงทองแท่ง 96.5% จากสมาคมค้าทองคำและอัตราแลกเปลี่ยน ธปท.</span>
            </li>
            <li>
              <CheckCircle2 size={15} />
              <span>ไม่การันตีกำไร และระบุจุดยกเลิกแผน (Invalidation) ทุกรอบ</span>
            </li>
          </ul>
          <div className="v14-cta-row" style={{ marginTop: 6 }}>
            <a
              className="v14-btn-primary"
              href="https://lin.ee/S8m3XSx"
              target="_blank"
              rel="noopener noreferrer"
              onClick={trackLine}
            >
              <span>สอบถามเรื่องการดูแลบัญชี · LINE OA</span>
              <ArrowUpRight size={15} />
            </a>
            <a className="v14-btn-secondary" href="/about.html">
              <span>อ่านมาตรฐานบรรณาธิการ</span>
            </a>
          </div>
        </div>

        <div className="v14-faq-list">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className={`v14-faq-item ${isOpen ? 'open' : ''}`}>
                <button
                  type="button"
                  className="v14-faq-q"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                >
                  <span>{item.q}</span>
                  <ChevronDown size={17} />
                </button>
                {isOpen && (
                  <div className="v14-faq-a">
                    <p>{item.a}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
