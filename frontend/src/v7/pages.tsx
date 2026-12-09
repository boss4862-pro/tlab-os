import React, { useState } from 'react';
import { ArrowRight, BarChart3, CandlestickChart, Coins, Crosshair, Layers, PlayCircle, Radar } from 'lucide-react';
import { apiPost } from '../api';
import type { PageKey } from './nav';
import type { Persona } from './prefs';
import { PlanRadar } from './components/PlanRadar';
import { LiquidityMap } from './components/LiquidityMap';
import { SmartMoney } from './components/SmartMoney';
import { ThaiFairValue } from './components/ThaiFairValue';
import { ShockSimulator } from './components/ShockSimulator';
import { TrapTrainer } from './components/TrapTrainer';
import { BiasMeter, LineCta, NextNews, PriceHeadline } from './components/Cards';
import { PastMacroCard } from '../v8/PastMacroCard';
import { ThaiBrokerBoard } from '../v8/ThaiBrokerBoard';
import { GoldOrderFlowPanel, GoldOrderFlowStrip } from '../v8/GoldOrderFlow';
import { WhereIfLiveRadar } from '../v8/WhereIfLiveRadar';
import { GoldWhereIfChart } from '../v8/GoldWhereIfChart';
import { DailyAnalysisReader } from '../v8/DailyAnalysisReader';
import { DailyVideoBriefs } from '../v8/DailyVideoBriefs';
import { CuratedNewsRadar } from '../v8/CuratedNewsRadar';
import type { GoldFlowState } from '../v8/lib/goldFlow';
import { fmtThb, type ThaiGoldCtx } from '../v8/lib/thaiGold';
import { MarketPulseStrip } from '../v9/MarketPulseStrip';
import { GoldConvertWidget } from '../v9/GoldConvertWidget';

interface PageProps {
  persona: Persona;
  termData: any;
  loading?: boolean;
  quote?: any;
  onNavigate: (p: PageKey) => void;
  onOpenGamma?: () => void;
  thaiGoldCtx?: ThaiGoldCtx;
  goldFlow?: GoldFlowState;
}

function useMarket(termData: any, quote?: any) {
  const gm = termData?.global_macro;
  return {
    intel: termData?.morning_intel,
    price: Number(quote?.price ?? termData?.market?.price) || undefined,
    change: typeof quote?.change_24h_pct === 'number' ? quote.change_24h_pct : undefined,
    staleAsOf: quote ? (quote.stale ? String(quote.as_of || '') : undefined) : termData?.market?.stale ? String(termData.market.as_of || '') : undefined,
    usdthb: quote?.usdthb ?? gm?.usdthb,
    thaiGold: quote?.thai_gold ?? gm?.thai_gold,
    nextNews: termData?.next_high_impact,
  };
}

const trackLine = () => {
  apiPost('/api/utm/track', { event_type: 'line_oa_click', page: 'v7_home', utm_source: 'tlab_os' }).catch(() => {});
};

const SectionHead: React.FC<{ eyebrow: string; title: string; sub?: string }> = ({ eyebrow, title, sub }) => (
  <div className="page-head">
    <div className="eyebrow">{eyebrow}</div>
    <h1>{title}</h1>
    {sub && <p>{sub}</p>}
  </div>
);

const QuickLink: React.FC<{ label: string; sub: string; onClick: () => void }> = ({ label, sub, onClick }) => (
  <button className="quick-link" onClick={onClick}>
    <span><b>{label}</b><small>{sub}</small></span>
    <ArrowRight size={16} />
  </button>
);

export const HomePage: React.FC<PageProps> = ({ persona, termData, loading, quote, onNavigate, thaiGoldCtx, goldFlow }) => {
  const m = useMarket(termData, quote);
  const [wsTab, setWsTab] = useState<'analysis' | 'radar' | 'secondary' | 'videos' | 'macro'>('analysis');
  const isThai = persona === 'thai';
  const thaiSell = thaiGoldCtx?.anchorSell || m.thaiGold?.bar_sell;

  const wsTabs = isThai
    ? [
        { id: 'analysis' as const, label: 'บทวิเคราะห์ & 3 กลยุทธ์', icon: <Crosshair size={14} /> },
        { id: 'radar' as const, label: 'เรดาร์ข่าวเด่น', icon: <Radar size={14} /> },
        { id: 'secondary' as const, label: 'เทียบโบรคทองไทย 96.5%', icon: <Coins size={14} /> },
        { id: 'videos' as const, label: 'คลิปสรุปตลาด', icon: <PlayCircle size={14} /> },
        { id: 'macro' as const, label: 'ผลข่าวรอบล่าสุด', icon: <BarChart3 size={14} /> },
      ]
    : [
        { id: 'analysis' as const, label: 'บทวิเคราะห์ & 3 กลยุทธ์', icon: <Crosshair size={14} /> },
        { id: 'radar' as const, label: 'เรดาร์ข่าวเด่น', icon: <Radar size={14} /> },
        { id: 'secondary' as const, label: 'แผนที่สภาพคล่องย่อ', icon: <Layers size={14} /> },
        { id: 'videos' as const, label: 'คลิปสรุปตลาด', icon: <PlayCircle size={14} /> },
        { id: 'macro' as const, label: 'ผลข่าวรอบล่าสุด', icon: <BarChart3 size={14} /> },
      ];

  return (
    <div className="v7-page stack v9-cmd-page">
      {/* BINANCE MARKETS 4-CARD PULSE STRIP */}
      <MarketPulseStrip
        spot={m.price}
        change={m.change}
        usdthb={m.usdthb}
        thaiSell={thaiSell}
        thaiGoldCtx={thaiGoldCtx}
        intel={m.intel}
        nextNews={m.nextNews}
        onNavigate={onNavigate}
      />

      {/* MOBILE-ONLY THUMB-FIRST 2x2 QUICK ACTION GRID */}
      <section className="v10-mob-quick" aria-label="ทางลัดมือถือ">
        <button type="button" className="v10-glass v10-mq-btn primary" onClick={() => onNavigate('plan')}>
          <Crosshair size={18} />
          <span><b>แผนเทรดวันนี้</b><small>3 กลยุทธ์สด</small></span>
        </button>
        <button type="button" className="v10-glass v10-mq-btn" onClick={() => onNavigate('thai')}>
          <Coins size={18} />
          <span><b>แปลงทอง 96.5%</b><small>แฟร์แวลู + สมาคมฯ</small></span>
        </button>
        <button type="button" className="v10-glass v10-mq-btn" onClick={() => onNavigate('map')}>
          <Layers size={18} />
          <span><b>สภาพคล่อง &amp; กราฟ</b><small>Order Flow 24/7</small></span>
        </button>
        <button type="button" className="v10-glass v10-mq-btn" onClick={() => onNavigate('tools')}>
          <BarChart3 size={18} />
          <span><b>คำนวณ Lot</b><small>9 เครื่องมือวินัย</small></span>
        </button>
      </section>

      {/* LAYER 1: ABOVE-THE-FOLD 2-COLUMN COMMAND HERO (LIVE PRICE + ACTIVE PLAN) */}
      <section className="v9-cmd-hero">
        <div className="v9-cmd-left stack">
          {isThai ? (
            <ThaiFairValue spot={m.price} usdthb={m.usdthb} thaiGold={m.thaiGold} variant="hero" />
          ) : (
            <div className="v7-card v9-xau-hero-card">
              <div className="v9-xau-top">
                <span className="eyebrow">LIVE SPOT MARKET</span>
                <span className="v9-xau-pill">XAU/USD</span>
              </div>
              <PriceHeadline price={m.price} change={m.change} staleAsOf={m.staleAsOf} />
              <div className="v9-xau-refs">
                <div>
                  <small>ทองแท่งไทย 96.5%</small>
                  <b className="mono">{thaiSell ? `${fmtThb(thaiSell)} บาท` : '—'}</b>
                </div>
                <div>
                  <small>ค่าเงิน USD/THB</small>
                  <b className="mono">{m.usdthb ? Number(m.usdthb).toFixed(2) : '—'}</b>
                </div>
              </div>
            </div>
          )}

          <div className="v9-cmd-shortcuts">
            <button type="button" className="v9-shortcut-btn" onClick={() => onNavigate('chart')}>
              <CandlestickChart size={16} />
              <span>ดูกราฟ &amp; โซนราคาสด</span>
              <ArrowRight size={14} />
            </button>
            <button type="button" className="v9-shortcut-btn" onClick={() => onNavigate(isThai ? 'thai' : 'map')}>
              {isThai ? <Coins size={16} /> : <Layers size={16} />}
              <span>{isThai ? 'จำลองพอร์ตทองไทย' : 'ดูแผนที่สภาพคล่อง'}</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>

        <div className="v9-cmd-right">
          <PlanRadar
            intel={m.intel}
            price={m.price}
            persona={persona}
            thaiGoldCtx={thaiGoldCtx}
            loading={loading}
            compact
            only={isThai ? 'swing' : 'short'}
          />
        </div>
      </section>

      {/* LAYER 2: DECISION CONTEXT (BIAS + NEXT HIGH-IMPACT NEWS + ORDER FLOW) */}
      <section className="v9-cmd-context">
        <BiasMeter intel={m.intel} loading={loading} plain={isThai} />
        <NextNews event={m.nextNews} plain={isThai} />
      </section>

      {goldFlow && (
        <GoldOrderFlowStrip
          flow={goldFlow}
          persona={persona}
          thaiGoldCtx={thaiGoldCtx}
          onOpenMap={() => onNavigate('map')}
        />
      )}

      {/* LAYER 3: CLEAN TABBED WORKSPACE (NO ENDLESS SCROLLING) */}
      <section className="v9-workspace">
        <div className="v9-ws-head">
          <div>
            <span className="eyebrow">DEEP DIVE WORKSPACE</span>
            <h2 className="v9-ws-title">เจาะลึกข้อมูลประกอบการตัดสินใจ</h2>
          </div>
          <div className="v9-ws-tabs" role="tablist" aria-label="สลับข้อมูลเชิงลึก">
            {wsTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={wsTab === t.id}
                className={`v9-ws-tab ${wsTab === t.id ? 'on' : ''}`}
                onClick={() => setWsTab(t.id)}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="v9-ws-body">
          {wsTab === 'analysis' && (
            <DailyAnalysisReader termData={termData} persona={persona} thaiGoldCtx={thaiGoldCtx} goldFlow={goldFlow} />
          )}
          {wsTab === 'radar' && (
            <CuratedNewsRadar termData={termData} compact onOpenFull={() => onNavigate('market')} />
          )}
          {wsTab === 'secondary' &&
            (isThai ? (
              thaiGoldCtx ? (
                <ThaiBrokerBoard ctx={thaiGoldCtx} variant="full" />
              ) : (
                <div className="v7-card muted">กำลังโหลดข้อมูลกระดานโบรคทองไทย...</div>
              )
            ) : (
              <div className="grid-2-v7">
                <LiquidityMap livePrice={m.price} mini />
                <SmartMoney compact />
              </div>
            ))}
          {wsTab === 'videos' && <DailyVideoBriefs termData={termData} compact />}
          {wsTab === 'macro' && <PastMacroCard termData={termData} compact onOpenCalendar={() => onNavigate('market')} />}
        </div>
      </section>

      {/* LAYER 4: QUICK LAUNCH TO OTHER HUBS */}
      <div className="quick-grid">
        <QuickLink
          label="เปิดแผนเทรดฉบับเต็ม (สั้น + ถือรอบ)"
          sub="เช็กเรดาร์ระยะห่างจุดเข้า SL TP ทั้ง 2 กรอบเวลา"
          onClick={() => onNavigate('plan')}
        />
        <QuickLink
          label="คำนวณ Lot / ความเสี่ยง & เช็กลิสต์วินัย"
          sub="คุมความเสี่ยงเป็นระบบก่อนออกออเดอร์ทุกครั้ง"
          onClick={() => onNavigate('tools')}
        />
        <QuickLink
          label="สนามซ้อมอ่านกับดัก & จำลองข่าวช็อก"
          sub="จำลองผลกระทบถ้าดอลลาร์หรือทองโลกขยับแรง"
          onClick={() => onNavigate('lab')}
        />
      </div>

      <LineCta onTrack={trackLine} />
    </div>
  );
};

export const PlanPage: React.FC<PageProps> = ({ persona, termData, loading, quote, onNavigate, thaiGoldCtx, goldFlow }) => {
  const m = useMarket(termData, quote);
  const plain = persona === 'thai';
  return (
    <div className="v7-page stack">
      <SectionHead
        eyebrow="Live Plan Radar & Invalidation Engine"
        title={plain ? 'แผนถือรอบและแผนเทรดสั้น' : 'แผนเทรดมีชีวิต'}
        sub={plain ? 'ดูว่าราคาอยู่ตรงไหนของแผน และแผนยังใช้ได้อยู่หรือเปล่า อัปเดตตามราคาสดทุกวินาที' : 'แยกแผนสั้น Intraday H1/M15 และแผนถือรอบ Swing H4/D1 พร้อมสถานะอัตโนมัติและจุดยกเลิกแผน'}
      />
      {plain && thaiGoldCtx?.ready && (
        <div className="thb-banner" role="status">
          <span className="v8-badge gold">โหมดราคาทองไทย</span>
          <span>
            อ้างอิงค่ากลางโบรคทองไทย ({thaiGoldCtx.brokers.filter((b) => b.source_type === 'broker').map((b) => b.short).join(' · ') || 'สมาคมฯ'}){' '}
            <b className="v8-num">{fmtThb(thaiGoldCtx.anchorBuy)} / {fmtThb(thaiGoldCtx.anchorSell)} บาท</b> (คำนวณสดตามราคาตลาด)
          </span>
        </div>
      )}
      <PlanRadar intel={m.intel} price={m.price} persona={persona} thaiGoldCtx={thaiGoldCtx} loading={loading} />
      <DailyAnalysisReader termData={termData} persona={persona} thaiGoldCtx={thaiGoldCtx} goldFlow={goldFlow} />
      <div className="grid-2-v7">
        <BiasMeter intel={m.intel} plain={plain} />
        <section className="v7-card">
          <div className="eyebrow">วิธีใช้เรดาร์</div>
          <ol className="howto">
            <li><b>รอเข้าโซน</b> ราคายังไม่ถึงจุดที่แผนอนุญาต อย่าเข้าก่อน</li>
            <li><b>อยู่ในโซนเข้า</b> ต้องรอแท่งยืนยันที่ปิดแล้วก่อนกดเข้า</li>
            <li><b>ถึงเป้า</b> แบ่งเก็บกำไรและเลื่อนจุดตัดขาดทุนมาบังหน้าทุน</li>
            <li><b>แผนถูกยกเลิก</b> ราคาทะลุจุดเปลี่ยนหน้า หยุดใช้แผนนี้และรอรอบวิเคราะห์ใหม่</li>
          </ol>
        </section>
      </div>
      {goldFlow && <GoldOrderFlowStrip flow={goldFlow} persona={persona} thaiGoldCtx={thaiGoldCtx} onOpenMap={() => onNavigate('map')} />}
      <PastMacroCard termData={termData} compact onOpenCalendar={() => onNavigate('market')} />
      <NextNews event={m.nextNews} plain={plain} />
    </div>
  );
};

export const ThaiPage: React.FC<PageProps> = ({ termData, quote, thaiGoldCtx, onNavigate }) => {
  const m = useMarket(termData, quote);
  const [tab, setTab] = useState<'fair' | 'brokers' | 'shock'>('fair');
  return (
    <div className="v7-page stack">
      <div className="v9-ws-head">
        <div>
          <span className="eyebrow">THAI GOLD 96.5% EXECUTIVE DESK</span>
          <h1 className="v9-ws-title" style={{ fontSize: 28 }}>ทองแท่ง 96.5% แพงหรือถูกเกินไปไหม</h1>
        </div>
        <div className="v9-mod-tabs" role="tablist" aria-label="หมวดทองไทย">
          <button type="button" role="tab" aria-selected={tab === 'fair'} className={`v9-mod-tab ${tab === 'fair' ? 'on' : ''}`} onClick={() => setTab('fair')}>
            <Coins size={15} /> ราคาแฟร์ &amp; พอร์ตของฉัน
          </button>
          <button type="button" role="tab" aria-selected={tab === 'brokers'} className={`v9-mod-tab ${tab === 'brokers' ? 'on' : ''}`} onClick={() => setTab('brokers')}>
            <BarChart3 size={15} /> เทียบโบรคทองไทยสด
          </button>
          <button type="button" role="tab" aria-selected={tab === 'shock'} className={`v9-mod-tab ${tab === 'shock' ? 'on' : ''}`} onClick={() => setTab('shock')}>
            <Crosshair size={15} /> จำลองข่าวช็อกกระทบไทย
          </button>
        </div>
      </div>

      {tab === 'fair' && (
        <>
          <div className="v10-thai-split">
            <ThaiFairValue spot={m.price} usdthb={m.usdthb} thaiGold={m.thaiGold} variant="full" />
            <GoldConvertWidget
              spot={m.price}
              usdthb={m.usdthb}
              thaiSell={m.thaiGold?.bar_sell}
              thaiGoldCtx={thaiGoldCtx}
              onOpenTools={() => onNavigate('tools')}
            />
          </div>
          {thaiGoldCtx && <ThaiBrokerBoard ctx={thaiGoldCtx} variant="compact" />}
        </>
      )}
      {tab === 'brokers' && (
        <>
          {thaiGoldCtx && <ThaiBrokerBoard ctx={thaiGoldCtx} variant="full" />}
          <ThaiFairValue spot={m.price} usdthb={m.usdthb} thaiGold={m.thaiGold} variant="hero" />
        </>
      )}
      {tab === 'shock' && <ShockSimulator spot={m.price} usdthb={m.usdthb} thaiGold={m.thaiGold} />}

      <NextNews event={m.nextNews} plain />
    </div>
  );
};

export const MapPage: React.FC<PageProps> = ({ persona, termData, quote, thaiGoldCtx, goldFlow, onOpenGamma }) => {
  const m = useMarket(termData, quote);
  const [tab, setTab] = useState<'orderflow' | 'liquidity'>('orderflow');
  return (
    <div className="v7-page stack">
      <div className="v9-ws-head">
        <div>
          <span className="eyebrow">INSTITUTIONAL LIQUIDITY &amp; ORDER FLOW</span>
          <h1 className="v9-ws-title" style={{ fontSize: 26 }}>สภาพคล่อง จุดเปลี่ยนเกม และกราฟ Order Flow สด</h1>
        </div>
        <div className="v9-mod-tabs" role="tablist" aria-label="โหมดสภาพคล่อง">
          <button type="button" role="tab" aria-selected={tab === 'orderflow'} className={`v9-mod-tab ${tab === 'orderflow' ? 'on' : ''}`} onClick={() => setTab('orderflow')}>
            <CandlestickChart size={15} /> เรดาร์ &amp; กราฟ Order Flow สด
          </button>
          <button type="button" role="tab" aria-selected={tab === 'liquidity'} className={`v9-mod-tab ${tab === 'liquidity' ? 'on' : ''}`} onClick={() => setTab('liquidity')}>
            <Layers size={15} /> แผนที่สภาพคล่อง &amp; รายใหญ่
          </button>
        </div>
      </div>

      {tab === 'orderflow' ? (
        <>
          <WhereIfLiveRadar livePrice={m.price} goldFlow={goldFlow} onOpenChecklist={onOpenGamma} />
          <GoldWhereIfChart livePrice={m.price} goldFlow={goldFlow} />
          {goldFlow && <GoldOrderFlowPanel flow={goldFlow} persona={persona} thaiGoldCtx={thaiGoldCtx} />}
        </>
      ) : (
        <div className="grid-2-v7">
          <LiquidityMap livePrice={m.price} />
          <SmartMoney />
        </div>
      )}
    </div>
  );
};

export const LabPage: React.FC<PageProps> = ({ persona, termData, quote }) => {
  const m = useMarket(termData, quote);
  const [tab, setTab] = useState<'trap' | 'shock'>(persona === 'thai' ? 'shock' : 'trap');
  return (
    <div className="v7-page stack">
      <div className="v9-ws-head">
        <div>
          <span className="eyebrow">TRAP TRAINER &amp; NEWS SHOCK LAB</span>
          <h1 className="v9-ws-title" style={{ fontSize: 26 }}>สนามซ้อมอ่านกับดัก &amp; จำลองข่าวช็อกตลาด</h1>
        </div>
        <div className="v9-mod-tabs" role="tablist" aria-label="โหมดสนามซ้อม">
          <button type="button" role="tab" aria-selected={tab === 'trap'} className={`v9-mod-tab ${tab === 'trap' ? 'on' : ''}`} onClick={() => setTab('trap')}>
            <Crosshair size={15} /> สนามซ้อมอ่านกับดักกราฟ
          </button>
          <button type="button" role="tab" aria-selected={tab === 'shock'} className={`v9-mod-tab ${tab === 'shock' ? 'on' : ''}`} onClick={() => setTab('shock')}>
            <BarChart3 size={15} /> จำลองข่าวช็อก (What-If)
          </button>
        </div>
      </div>

      {tab === 'trap' ? <TrapTrainer /> : <ShockSimulator spot={m.price} usdthb={m.usdthb} thaiGold={m.thaiGold} />}
    </div>
  );
};
