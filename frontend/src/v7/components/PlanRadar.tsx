import React, { useMemo } from 'react';
import { Crosshair, ShieldAlert } from 'lucide-react';
import { buildPlans, evaluatePlan, radarScale, type TradePlan } from '../lib/plan';
import { fmt0, fmt2, fmtSigned } from '../lib/format';
import {
  annotateThaiText,
  fmtThb,
  fmtThbSigned,
  formatPricePair,
  formatZonePair,
  usdDeltaToThai,
  usdToThai,
  type ThaiGoldCtx,
} from '../../v8/lib/thaiGold';

interface Props {
  intel: any;
  price?: number;
  persona: 'thai' | 'xau';
  thaiGoldCtx?: ThaiGoldCtx;
  loading?: boolean;
  /** Compact = hero strip (one plan, no metrics). */
  compact?: boolean;
  only?: 'short' | 'swing';
}

const SIDE_TH: Record<string, string> = { BUY: 'ซื้อ', SELL: 'ขาย', WAIT: 'รอ' };

function RadarBar({ plan, price, persona, ctx }: { plan: TradePlan; price?: number; persona: 'thai' | 'xau'; ctx?: ThaiGoldCtx }) {
  const sc = radarScale(plan, price);
  if (!sc || plan.entryLow === null || plan.entryHigh === null || plan.sl === null) return null;
  const p = Number(price);
  const useThb = persona === 'thai' && Boolean(ctx?.ready);
  const fmtAxis = (v: number) => (useThb && ctx ? `${fmtThb(usdToThai(v, ctx, 10))} ฿` : fmt0(v));
  const fmtMarker = (v: number) => (useThb && ctx ? `${fmtThb(usdToThai(v, ctx, 5))} ฿` : fmt2(v));
  const zonePair = formatZonePair(plan.entryLow, plan.entryHigh, persona, ctx);

  const marks: { v: number; cls: string; label: string }[] = [
    { v: plan.sl, cls: 'rm-sl', label: 'SL' },
    ...plan.tps.map((t, i) => ({ v: t, cls: 'rm-tp', label: `TP${i + 1}` })),
  ];
  if (plan.invalidation !== null && Math.abs(plan.invalidation - plan.sl) > 0.5) marks.push({ v: plan.invalidation, cls: 'rm-inv', label: 'ยกเลิก' });
  return (
    <div className="radar" aria-label="เรดาร์ราคาเทียบแผน">
      <div className="radar-track">
        <div
          className="radar-zone"
          style={{ left: `${sc.pos(plan.entryLow)}%`, width: `${Math.max(1.5, sc.pos(plan.entryHigh) - sc.pos(plan.entryLow))}%` }}
          title={`โซนเข้า ${zonePair.primary}${zonePair.secondary ? ` (${zonePair.secondary})` : ''}`}
        >
          <span>โซนเข้า</span>
        </div>
        {marks.map((m, i) => (
          <div key={i} className={`radar-mark ${m.cls}`} style={{ left: `${sc.pos(m.v)}%` }}>
            <i />
            <b>{m.label}</b>
          </div>
        ))}
        {Number.isFinite(p) && p > 0 && (
          <div className="radar-price" style={{ left: `${sc.pos(p)}%` }} title={useThb ? `XAU/USD $${fmt2(p)}` : undefined}>
            <i />
            <b className="mono">{fmtMarker(p)}</b>
          </div>
        )}
      </div>
      <div className="radar-axis mono">
        <span>{fmtAxis(sc.min)}</span>
        <span>{fmtAxis(sc.max)}</span>
      </div>
    </div>
  );
}

function PlanCard({
  plan,
  price,
  persona,
  ctx,
  compact,
  stale,
}: {
  plan: TradePlan;
  price?: number;
  persona: 'thai' | 'xau';
  ctx?: ThaiGoldCtx;
  compact?: boolean;
  stale: boolean;
}) {
  const st = evaluatePlan(plan, price);
  const plain = persona === 'thai';
  const useThb = plain && Boolean(ctx?.ready);
  const labels = plain
    ? { sl: 'จุดยอมถอย (SL)', tp: 'เป้าที่', entry: 'โซนเข้า' }
    : { sl: 'SL', tp: 'TP', entry: 'โซนเข้า' };

  const entryPair = plan.entryLow !== null && plan.entryHigh !== null ? formatZonePair(plan.entryLow, plan.entryHigh, persona, ctx) : null;
  const slPair = plan.sl !== null ? formatPricePair(plan.sl, persona, ctx) : null;
  const fmtDist = (d: number | null, negate = false) => {
    if (d === null) return '—';
    const val = negate ? -d : d;
    if (val === 0) return 'อยู่ในโซน';
    if (useThb && ctx) {
      const thbD = usdDeltaToThai(val, ctx);
      return `${fmtThbSigned(thbD)} บาท`;
    }
    return fmtSigned(val, 2);
  };

  return (
    <section className={`v7-card plan-card tone-${st.tone}`}>
      <header className="plan-head">
        <div>
          <div className="eyebrow">
            {plan.frame}{useThb ? ' · ราคาทองแท่งไทย 96.5%' : ''}
          </div>
          <h3>{plan.title}</h3>
        </div>
        <span className={`side-chip side-${plan.side.toLowerCase()}`}>{SIDE_TH[plan.side]}</span>
      </header>

      <div className={`status-pill tone-${st.tone}`}>
        {st.id === 'INVALIDATED' ? <ShieldAlert size={16} /> : <Crosshair size={16} />}
        <strong>{st.label}</strong>
      </div>
      <p className="plain">{annotateThaiText(st.plain, persona, ctx)}</p>
      {stale && <p className="warn-line">แผนนี้เป็นของรอบวันก่อน กำลังรอรอบอัปเดตล่าสุด ใช้ประกอบการดูเท่านั้น</p>}

      {plan.side !== 'WAIT' && <RadarBar plan={plan} price={price} persona={persona} ctx={ctx} />}

      {plan.side !== 'WAIT' && entryPair && slPair && (
        <>
          <dl className="levels">
            <div>
              <dt>{labels.entry}</dt>
              <dd className="mono">
                <span>{entryPair.primary}</span>
                {entryPair.secondary && <small className="price-sub">{entryPair.secondary}</small>}
              </dd>
            </div>
            <div>
              <dt>{labels.sl}</dt>
              <dd className="mono neg">
                <span>{slPair.primary}</span>
                {slPair.secondary && <small className="price-sub">{slPair.secondary}</small>}
              </dd>
            </div>
            {plan.tps.slice(0, compact ? 2 : 3).map((t, i) => {
              const tpPair = formatPricePair(t, persona, ctx);
              return (
                <div key={i}>
                  <dt>{labels.tp}{plain ? ` ${i + 1}` : `${i + 1}`}</dt>
                  <dd className="mono pos">
                    <span>{tpPair.primary}</span>
                    {tpPair.secondary && <small className="price-sub">{tpPair.secondary}</small>}
                  </dd>
                </div>
              );
            })}
          </dl>
          {!compact && (
            <div className="dist-row mono">
              <span>ถึงโซนเข้า <b>{fmtDist(st.distEntry)}</b></span>
              <span>ถึง{labels.sl} <b>{fmtDist(st.distSl, true)}</b></span>
              {st.distTp1 !== null && <span>ถึงเป้า 1 <b>{fmtDist(st.distTp1)}</b></span>}
              {st.distTp2 !== null && <span>ถึงเป้า 2 <b>{fmtDist(st.distTp2)}</b></span>}
            </div>
          )}
        </>
      )}

      <p className="invalid-note">
        <b>จุดเปลี่ยนหน้า:</b> {annotateThaiText(plan.invalidationNote, persona, ctx)}
      </p>
      <div className="basis">
        {useThb && ctx
          ? `แปลงจากแผน XAU/USD อ้างอิงค่ากลางโบรคทองไทย ${fmtThb(ctx.anchorBuy)} / ${fmtThb(ctx.anchorSell)} บาท (${plan.basis})`
          : plan.basis}
      </div>
    </section>
  );
}

export const PlanRadar: React.FC<Props> = ({ intel, price, persona, thaiGoldCtx, loading, compact, only }) => {
  const plans = useMemo(() => buildPlans(intel, price), [intel, price]);
  const order: ('short' | 'swing')[] = only ? [only] : persona === 'thai' ? ['swing', 'short'] : ['short', 'swing'];
  if (loading && !intel) {
    return (
      <div className={`plan-radar ${compact ? 'is-compact' : ''}`}>
        {order.map((k) => (
          <section key={k} className="v7-card plan-card" aria-busy="true">
            <div className="eyebrow">{k === 'swing' ? 'Swing H4/D1' : 'Intraday H1/M15'}</div>
            <div className="v8-skeleton" style={{ height: 22, width: '48%', margin: '6px 0 12px' }} />
            <div className="v8-skeleton" style={{ height: 34, borderRadius: 10, marginBottom: 10 }} />
            <div className="v8-skeleton" style={{ height: 14, width: '80%' }} />
            <div className="basis" style={{ marginTop: 10 }}>กำลังโหลดแผนเทรดล่าสุด...</div>
          </section>
        ))}
      </div>
    );
  }
  return (
    <div className={`plan-radar ${compact ? 'is-compact' : ''}`}>
      {order.map((k) => (
        <PlanCard key={k} plan={plans[k]} price={price} persona={persona} ctx={thaiGoldCtx} compact={compact} stale={plans.stale} />
      ))}
    </div>
  );
};

export { buildPlans, evaluatePlan };
