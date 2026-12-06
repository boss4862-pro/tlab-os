import React from 'react';
import { ArrowRight } from 'lucide-react';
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
import type { GoldFlowState } from '../v8/lib/goldFlow';
import { annotateThaiText, fmtThb, type ThaiGoldCtx } from '../v8/lib/thaiGold';

interface PageProps {
  persona: Persona;
  termData: any;
  loading?: boolean;
  quote?: any;
  onNavigate: (p: PageKey) => void;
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
  if (persona === 'thai') {
    return (
      <div className="v7-page stack">
        <ThaiFairValue spot={m.price} usdthb={m.usdthb} thaiGold={m.thaiGold} variant="hero" />
        {thaiGoldCtx && <ThaiBrokerBoard ctx={thaiGoldCtx} variant="compact" />}
        <div className="grid-2-v7">
          <PlanRadar intel={m.intel} price={m.price} persona="thai" thaiGoldCtx={thaiGoldCtx} loading={loading} compact only="swing" />
          <div className="stack">
            <BiasMeter intel={m.intel} loading={loading} plain />
            <NextNews event={m.nextNews} plain />
          </div>
        </div>
        {goldFlow && <GoldOrderFlowStrip flow={goldFlow} persona="thai" thaiGoldCtx={thaiGoldCtx} onOpenMap={() => onNavigate('map')} />}
        <PastMacroCard termData={termData} compact onOpenCalendar={() => onNavigate('market')} />
        <div className="quick-grid">
          <QuickLink label="ดูราคาแฟร์ + จำลองพอร์ต" sub="ใส่จำนวนบาททองและต้นทุนของคุณ" onClick={() => onNavigate('thai')} />
          <QuickLink label="จำลองข่าวช็อกตลาด" sub="ถ้าดอลลาร์/บาท/ทองโลกขยับ ทองไทยไปไหน" onClick={() => onNavigate('lab')} />
        </div>
        <LineCta onTrack={trackLine} />
      </div>
    );
  }
  return (
    <div className="v7-page stack">
      <div className="hero-row">
        <div className="hero-price">
          <PriceHeadline price={m.price} change={m.change} staleAsOf={m.staleAsOf} />
        </div>
        <PlanRadar intel={m.intel} price={m.price} persona="xau" thaiGoldCtx={thaiGoldCtx} loading={loading} compact only="short" />
      </div>
      <div className="grid-2-v7">
        <LiquidityMap livePrice={m.price} mini />
        <div className="stack">
          <BiasMeter intel={m.intel} loading={loading} />
          <NextNews event={m.nextNews} />
        </div>
      </div>
      {goldFlow && <GoldOrderFlowStrip flow={goldFlow} persona="xau" thaiGoldCtx={thaiGoldCtx} onOpenMap={() => onNavigate('map')} />}
      <PastMacroCard termData={termData} compact onOpenCalendar={() => onNavigate('market')} />
      <SmartMoney compact />
      <div className="quick-grid">
        <QuickLink label="แผนสดเต็มรูปแบบ (สั้น + ถือรอบ)" sub="เรดาร์ระยะห่างจุดเข้า SL TP แบบเรียลไทม์" onClick={() => onNavigate('plan')} />
        <QuickLink label="สนามซ้อมกับดักรายย่อย" sub="ฝึกอ่านข่าวแรงพร้อมคะแนนวินัย" onClick={() => onNavigate('lab')} />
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
      {(() => {
        const sessions = termData?.active_plan_chain?.sessions || m.intel?.plan_chain?.sessions || {};
        const rounds = [
          { k: 'morning', label: 'รอบเช้า · Asia / Thai Open' },
          { k: 'london', label: 'รอบลอนดอน · London Open' },
          { k: 'postnews', label: 'รอบหลังข่าว · New York' },
        ].filter((r) => sessions?.[r.k]);
        if (!rounds.length) return null;
        return (
          <section className="v8-card">
            <div className="v8-card-head">
              <div>
                <span className="v8-eyebrow">3-Round Daily Briefings</span>
                <h3>สรุปแผน 3 รอบประจำวัน{plain ? ' (แปลงเป็นบาททองไทย)' : ''}</h3>
              </div>
            </div>
            <div className="ins-rounds">
              {rounds.map((r) => {
                const node = sessions[r.k];
                const txt = String(node?.headline_hook || node?.headline || node?.summary_th || '');
                const note = String(node?.action_note || node?.trader_trap || '');
                return (
                  <article key={r.k} className="ins-round">
                    <div className="ins-round-head">
                      <h4>{r.label}</h4>
                      {node?.bias && <span className="v8-badge gold">{String(node.bias)}</span>}
                    </div>
                    {txt && <p style={{ color: 'var(--fg)', fontWeight: 500 }}>{annotateThaiText(txt, persona, thaiGoldCtx)}</p>}
                    {note && <p>{annotateThaiText(note, persona, thaiGoldCtx)}</p>}
                  </article>
                );
              })}
            </div>
          </section>
        );
      })()}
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

export const ThaiPage: React.FC<PageProps> = ({ termData, quote, thaiGoldCtx }) => {
  const m = useMarket(termData, quote);
  return (
    <div className="v7-page stack">
      <SectionHead eyebrow="Thai Gold Fair-Value & Association Predictor" title="ทองแท่ง 96.5% แพงหรือถูกเกินไปไหม" sub="เทียบราคาแฟร์ที่คำนวณสดกับราคาประกาศสมาคมฯ พร้อมบอกโอกาสประกาศรอบหน้า" />
      {thaiGoldCtx && <ThaiBrokerBoard ctx={thaiGoldCtx} variant="full" />}
      <ThaiFairValue spot={m.price} usdthb={m.usdthb} thaiGold={m.thaiGold} variant="full" />
      <ShockSimulator spot={m.price} usdthb={m.usdthb} thaiGold={m.thaiGold} />
      <NextNews event={m.nextNews} plain />
    </div>
  );
};

export const MapPage: React.FC<PageProps> = ({ persona, termData, quote, thaiGoldCtx, goldFlow }) => {
  const m = useMarket(termData, quote);
  return (
    <div className="v7-page stack">
      <SectionHead eyebrow="Institutional Liquidity & Smart Money" title="สภาพคล่อง จุดเปลี่ยนเกม และสถานะรายใหญ่" sub="ดูให้จบใน 5 วินาที: ราคาอยู่ตรงไหน ใกล้โซนดักสภาพคล่องหรือจุดกลับตัวแค่ไหน และรายใหญ่ถือฝั่งไหน" />
      {goldFlow && <GoldOrderFlowPanel flow={goldFlow} persona={persona} thaiGoldCtx={thaiGoldCtx} />}
      <LiquidityMap livePrice={m.price} />
      <SmartMoney />
    </div>
  );
};

export const LabPage: React.FC<PageProps> = ({ persona, termData, quote }) => {
  const m = useMarket(termData, quote);
  return (
    <div className="v7-page stack">
      <SectionHead
        eyebrow="Trap Trainer & What-If"
        title={persona === 'thai' ? 'ลองจำลองข่าวก่อนเจอของจริง' : 'สนามซ้อมอ่านกับดัก'}
        sub="ฝึกตัดสินใจโดยไม่เสียเงินจริง และดูผลกระทบของข่าวช็อกต่อทองไทยและพอร์ต"
      />
      {persona === 'thai' ? (
        <>
          <ShockSimulator spot={m.price} usdthb={m.usdthb} thaiGold={m.thaiGold} />
          <TrapTrainer />
        </>
      ) : (
        <>
          <TrapTrainer />
          <ShockSimulator spot={m.price} usdthb={m.usdthb} thaiGold={m.thaiGold} />
        </>
      )}
    </div>
  );
};
