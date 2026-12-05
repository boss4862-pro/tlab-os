import React from 'react';
import { Activity, ArrowRight, Flame, Gauge, Layers, RefreshCw, ShieldAlert, TrendingDown, TrendingUp, Users } from 'lucide-react';
import type { Persona } from '../v7/prefs';
import { ictClock } from './lib/market';
import { fmtThbSigned, formatPricePair, type ThaiGoldCtx } from './lib/thaiGold';
import type { GoldFlowState } from './lib/goldFlow';

function fmtCompactUsd(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '$0';
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${Math.round(v)}`;
}

function fmtSignedUsd(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '—';
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}$${Math.abs(v).toFixed(2)}`;
}

function regimeTone(code: string): string {
  if (code === 'new_longs') return 'green';
  if (code === 'new_shorts') return 'red';
  if (code === 'short_covering' || code === 'long_liquidation') return 'gold';
  return '';
}

function regimeShort(code: string): string {
  switch (code) {
    case 'new_longs':
      return 'New Longs';
    case 'short_covering':
      return 'Short Covering';
    case 'new_shorts':
      return 'New Shorts';
    case 'long_liquidation':
      return 'Long Unwind';
    default:
      return 'Balanced';
  }
}

/* =========================================================================
   1. COMPACT STRIP — Overview & Trade Plan
   ========================================================================= */
export const GoldOrderFlowStrip: React.FC<{
  flow: GoldFlowState;
  persona: Persona;
  thaiGoldCtx?: ThaiGoldCtx;
  onOpenMap: () => void;
}> = ({ flow, persona, thaiGoldCtx, onOpenMap }) => {
  const d = flow.data;
  if (!d) return null;

  const px = formatPricePair(d.consensus.price, persona, thaiGoldCtx, 5);
  const gapText =
    persona === 'thai' && flow.gapThb !== null
      ? `${fmtThbSigned(flow.gapThb)} บาท (${fmtSignedUsd(flow.gapUsd)})`
      : fmtSignedUsd(flow.gapUsd);
  const takerUp = d.taker_flow.buy_pct >= 50;
  const liqDom = d.liquidations_24h.dominant_side;

  return (
    <section className="v8-card of-strip" aria-label="เรดาร์ทองคำ 24/7 และ Order Flow">
      <div className="of-strip-head">
        <div className="v8-row">
          <span className="of-live-pill"><i />LIVE 24/7</span>
          <h3>เรดาร์ทองคำ 24/7 &amp; Order Flow</h3>
          <span className="v8-muted v8-small">
            {d.venues.map((v) => v.name.replace(' Futures', '').replace(' Linear', '')).join(' · ')}
          </span>
        </div>
        <button type="button" className="v8-btn sm ghost" onClick={onOpenMap}>
          เจาะลึก Order Flow <ArrowRight size={13} />
        </button>
      </div>

      <div className="of-strip-grid">
        {/* 1. 24/7 Price & Gap */}
        <div className="of-cell">
          <span className="of-lbl">ราคาทอง 24/7 &amp; แนวโน้ม Gap</span>
          <b className="v8-num">{px.primary}</b>
          <div className="of-sub v8-num">
            <span>เทียบราคาปิด {gapText}</span>
          </div>
          <span className={`v8-badge ${flow.gapTone === 'up' ? 'green' : flow.gapTone === 'down' ? 'red' : ''}`}>{flow.gapLabel}</span>
        </div>

        {/* 2. Standing Positions & Regime */}
        <div className="of-cell">
          <span className="of-lbl">สัญญาคงค้าง &amp; พฤติกรรมตลาด</span>
          <b className="v8-num">
            {fmtCompactUsd(d.consensus.total_pos_usd)}{' '}
            <small className={d.consensus.pos_change_pct >= 0 ? 'up' : 'down'}>
              {d.consensus.pos_change_pct >= 0 ? '+' : ''}{d.consensus.pos_change_pct.toFixed(2)}%
            </small>
          </b>
          <span className={`v8-badge ${regimeTone(d.flow_regime.code)}`}>{regimeShort(d.flow_regime.code)}</span>
        </div>

        {/* 3. Whales vs Retail */}
        <div className="of-cell">
          <span className="of-lbl">รายใหญ่ vs รายย่อย (Long)</span>
          <div className="of-mini-bars">
            <div className="of-mini-row">
              <span>รายใหญ่</span>
              <i className="of-bar"><b style={{ width: `${d.positioning.whale_long_pct}%` }} /></i>
              <em className="v8-num">{d.positioning.whale_long_pct.toFixed(0)}%</em>
            </div>
            <div className="of-mini-row retail">
              <span>รายย่อย</span>
              <i className="of-bar"><b style={{ width: `${d.positioning.retail_long_pct}%` }} /></i>
              <em className="v8-num">{d.positioning.retail_long_pct.toFixed(0)}%</em>
            </div>
          </div>
        </div>

        {/* 4. Aggressive Taker 1H */}
        <div className="of-cell">
          <span className="of-lbl">แรงเคาะซื้อ/ขาย (1H)</span>
          <b className={`v8-num ${takerUp ? 'up' : 'down'}`}>
            {d.taker_flow.buy_pct.toFixed(0)}% / {d.taker_flow.sell_pct.toFixed(0)}%
          </b>
          <span className={`v8-badge ${d.taker_flow.buy_pct >= 53 ? 'green' : d.taker_flow.sell_pct >= 53 ? 'red' : ''}`}>
            {d.taker_flow.buy_pct >= 53 ? 'แรงซื้อนำ' : d.taker_flow.sell_pct >= 53 ? 'แรงขายนำ' : 'สมดุล'}
          </span>
        </div>

        {/* 5. 24h Liquidations & Funding */}
        <div className="of-cell">
          <span className="of-lbl">ยอดบังคับปิด 24 ชม. / Funding</span>
          <b className="v8-num">
            <span className="down">L {fmtCompactUsd(d.liquidations_24h.long_usd)}</span>
            {' · '}
            <span className="up">S {fmtCompactUsd(d.liquidations_24h.short_usd)}</span>
          </b>
          <span className={`v8-badge ${liqDom === 'short' ? 'green' : liqDom === 'long' ? 'red' : ''}`}>
            Funding {(d.consensus.funding_rate_8h * 100).toFixed(4)}%
          </span>
        </div>
      </div>

      <p className="of-verdict">{d.verdict_th}</p>
    </section>
  );
};

/* =========================================================================
   2. FULL INSTITUTIONAL PANEL — Top of MapPage (สภาพคล่อง & รายใหญ่)
   ========================================================================= */
export const GoldOrderFlowPanel: React.FC<{
  flow: GoldFlowState;
  persona: Persona;
  thaiGoldCtx?: ThaiGoldCtx;
}> = ({ flow, persona, thaiGoldCtx }) => {
  const d = flow.data;
  if (!d) {
    return (
      <section className="v8-card">
        <div className="v8-skeleton" style={{ height: 140 }} />
      </section>
    );
  }

  const px = formatPricePair(d.consensus.price, persona, thaiGoldCtx, 5);
  const hiPx = formatPricePair(d.consensus.high_24h, persona, thaiGoldCtx, 10);
  const loPx = formatPricePair(d.consensus.low_24h, persona, thaiGoldCtx, 10);
  const rangeSpan = Math.max(0.01, d.consensus.high_24h - d.consensus.low_24h);
  const rangePos = Math.max(0, Math.min(100, ((d.consensus.price - d.consensus.low_24h) / rangeSpan) * 100));

  const posVals = d.pos_series.map((x) => x.usd);
  const posMin = posVals.length ? Math.min(...posVals) : 0;
  const posMax = posVals.length ? Math.max(...posVals) : 1;

  const liqTot = Math.max(1, d.liquidations_24h.total_usd);
  const liqLongPct = Math.round((d.liquidations_24h.long_usd / liqTot) * 100);
  const liqShortPct = 100 - liqLongPct;

  const fundPct = d.consensus.funding_rate_8h * 100;
  const fundGaugePos = Math.max(5, Math.min(95, 50 + (d.consensus.funding_rate_8h / 0.0005) * 45));

  return (
    <div className="v8-page of-panel">
      {/* Header + 3 Venue Pills */}
      <section className="v8-card of-hero">
        <div className="of-hero-head">
          <div>
            <div className="v8-row">
              <span className="of-live-pill"><i />LIVE 24/7 ORDER FLOW &amp; LIQUIDITY RADAR</span>
              <span className="v8-muted v8-small v8-num">
                {flow.lastPolledAt ? `อัปเดตสด ${ictClock(flow.lastPolledAt)}` : 'ซิงก์ทุก 15 วินาที'}
              </span>
            </div>
            <h2>สัญญาซื้อขายทองคำ 24/7 และกระแสคำสั่งซื้อขาย (Order Flow)</h2>
          </div>
          <button type="button" className="v8-btn sm ghost" onClick={flow.reload} disabled={flow.polling} aria-label="รีเฟรชข้อมูล Order Flow">
            <RefreshCw size={14} className={flow.polling ? 'spin' : ''} /> รีเฟรชสด
          </button>
        </div>

        <div className="of-venues">
          {d.venues.map((v) => {
            const vp = formatPricePair(v.last, persona, thaiGoldCtx, 5);
            const basis = v.mark - v.index;
            return (
              <div key={v.id} className="of-venue">
                <div className="v8-row between">
                  <b>{v.name}</b>
                  <span className="v8-muted v8-small v8-num">{v.symbol}</span>
                </div>
                <div className="of-venue-px v8-num">
                  <b>{vp.primary}</b>
                  {vp.secondary && <small className="v8-muted">{vp.secondary}</small>}
                </div>
                <div className="of-venue-meta v8-num">
                  <span>วอลุ่ม 24 ชม. {fmtCompactUsd(v.volume_24h_usd)}</span>
                  <span>Mark−Idx {basis >= 0 ? '+' : ''}{basis.toFixed(2)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section A — 24/7 Consensus Price & Weekend/Monday Gap Monitor */}
      <div className="v8-grid c2">
        <section className="v8-card">
          <div className="v8-card-head">
            <div>
              <span className="v8-eyebrow">24/7 Consensus &amp; Gap Monitor</span>
              <h3>ราคากลางทอง 24/7 &amp; แนวโน้ม Gap เปิดตลาด</h3>
            </div>
            <span className={`v8-badge ${flow.gapTone === 'up' ? 'green' : flow.gapTone === 'down' ? 'red' : ''}`}>{flow.gapLabel}</span>
          </div>
          <div className="of-big-px">
            <b className="v8-num">{px.primary}</b>
            <div>
              {px.secondary && <span className="v8-num v8-muted">{px.secondary}</span>}
              <span className={`v8-num ${d.consensus.change_24h_pct >= 0 ? 'up' : 'down'}`} style={{ marginLeft: 10 }}>
                {d.consensus.change_24h_pct >= 0 ? '+' : ''}{d.consensus.change_24h_pct.toFixed(2)}% (24 ชม.)
              </span>
            </div>
          </div>

          <div className="of-range">
            <div className="of-range-labels v8-num">
              <span>ต่ำสุด 24 ชม. {loPx.primary}</span>
              <span>สูงสุด 24 ชม. {hiPx.primary}</span>
            </div>
            <div className="of-range-track">
              <i style={{ left: `${rangePos}%` }} />
            </div>
          </div>

          <div className="of-gap-box">
            <div>
              <span className="v8-muted v8-small">ส่วนต่างเทียบราคาปิดตลาด Spot ล่าสุด</span>
              <b className={`v8-num ${flow.gapTone === 'up' ? 'up' : flow.gapTone === 'down' ? 'down' : ''}`}>
                {fmtSignedUsd(flow.gapUsd)}
                {flow.gapThb !== null ? ` · ${fmtThbSigned(flow.gapThb)} บาท` : ''}
              </b>
            </div>
            <p className="v8-muted v8-small" style={{ margin: 0 }}>
              วอลุ่มรวม 3 กระดาน {fmtCompactUsd(d.consensus.total_volume_24h_usd)} · ใช้ติดตามแรงซื้อขายช่วงวันหยุดและประเมินโอกาสกระโดด Gap เช้าวันจันทร์
            </p>
          </div>
        </section>

        {/* Section B — 4-Quadrant Regime + 12h Contract Positions + Funding Gauge */}
        <section className="v8-card">
          <div className="v8-card-head">
            <div>
              <span className="v8-eyebrow">Positions Regime &amp; Funding</span>
              <h3><Layers size={14} className="v8-gold" style={{ verticalAlign: -2, marginRight: 6 }} />พฤติกรรมสัญญาคงค้าง &amp; ค่า Funding</h3>
            </div>
            <span className={`v8-badge ${regimeTone(d.flow_regime.code)}`}>{d.flow_regime.label_th}</span>
          </div>

          <div className="v8-grid c2" style={{ marginBottom: 12 }}>
            <div className="v8-stat">
              <span>ปริมาณสัญญาคงค้างรวม</span>
              <b className="v8-num">{fmtCompactUsd(d.consensus.total_pos_usd)}</b>
              <small className="v8-num">{Math.round(d.consensus.total_pos_oz).toLocaleString('en-US')} oz · 12 ชม. {d.consensus.pos_change_pct >= 0 ? '+' : ''}{d.consensus.pos_change_pct.toFixed(2)}%</small>
            </div>
            <div className="v8-stat">
              <span>ค่า Funding (8 ชม.)</span>
              <b className="v8-num">{fundPct >= 0 ? '+' : ''}{fundPct.toFixed(4)}%</b>
              <small className="v8-num">คิดเป็น {d.consensus.funding_annualized_pct >= 0 ? '+' : ''}{d.consensus.funding_annualized_pct.toFixed(1)}% ต่อปี</small>
            </div>
          </div>

          {d.pos_series.length >= 2 && (
            <div className="of-spark" aria-label="แนวโน้มสัญญาคงค้าง 12 ชั่วโมง">
              {d.pos_series.map((pt, idx) => {
                const hPct = posMax > posMin ? 22 + ((pt.usd - posMin) / (posMax - posMin)) * 78 : 55;
                return <span key={idx} style={{ height: `${hPct}%` }} title={`${fmtCompactUsd(pt.usd)}`} />;
              })}
            </div>
          )}

          <p className="v8-muted v8-small" style={{ margin: '10px 0 8px', lineHeight: 1.55 }}>{d.flow_regime.detail_th}</p>

          <div className="of-gauge">
            <div className="v8-row between v8-small">
              <span className="down">ขายแออัด</span>
              <span className="v8-muted"><Gauge size={12} style={{ verticalAlign: -2 }} /> {d.crowding.label_th}</span>
              <span className="up">ซื้อแออัด</span>
            </div>
            <div className="of-gauge-track">
              <i style={{ left: `${fundGaugePos}%` }} />
            </div>
          </div>
        </section>
      </div>

      {/* Section C & D — Whales vs Retail + 12h Taker Flow & 24h Liquidations */}
      <div className="v8-grid c2">
        <section className="v8-card">
          <div className="v8-card-head">
            <div>
              <span className="v8-eyebrow">Smart Money vs Retail</span>
              <h3><Users size={14} className="v8-gold" style={{ verticalAlign: -2, marginRight: 6 }} />สัดส่วนรายใหญ่ vs รายย่อย</h3>
              <p>เทียบตำแหน่งถือครองของเทรดเดอร์รายใหญ่ (Binance Top + Gate Top) กับบัญชีรายย่อย (Binance + Bybit + Gate)</p>
            </div>
          </div>

          <div className="of-pos-group">
            <div className="of-pos-item">
              <div className="v8-row between">
                <b>รายใหญ่ (Top Traders · {d.positioning.whale_ratio}x)</b>
                <span className="v8-num"><b className="up">Long {d.positioning.whale_long_pct.toFixed(1)}%</b> · <span className="down">Short {d.positioning.whale_short_pct.toFixed(1)}%</span></span>
              </div>
              <div className="of-stack-bar">
                <span className="long" style={{ width: `${d.positioning.whale_long_pct}%` }} />
                <span className="short" style={{ width: `${d.positioning.whale_short_pct}%` }} />
              </div>
            </div>

            <div className="of-pos-item">
              <div className="v8-row between">
                <b>รายย่อย (Global Accounts · {d.positioning.retail_ratio}x)</b>
                <span className="v8-num"><b className="up">Long {d.positioning.retail_long_pct.toFixed(1)}%</b> · <span className="down">Short {d.positioning.retail_short_pct.toFixed(1)}%</span></span>
              </div>
              <div className="of-stack-bar">
                <span className="long" style={{ width: `${d.positioning.retail_long_pct}%` }} />
                <span className="short" style={{ width: `${d.positioning.retail_short_pct}%` }} />
              </div>
            </div>
          </div>

          <div className="of-callout">
            <ShieldAlert size={14} className="v8-gold" />
            <span>{d.positioning.divergence_th}</span>
          </div>
        </section>

        <section className="v8-card">
          <div className="v8-card-head">
            <div>
              <span className="v8-eyebrow">Aggressive Taker Flow &amp; Liquidations</span>
              <h3><Flame size={14} className="v8-gold" style={{ verticalAlign: -2, marginRight: 6 }} />แรงเคาะซื้อ–ขาย 12 ชม. &amp; ยอดบังคับปิด 24 ชม.</h3>
            </div>
            <span className={`v8-badge ${d.taker_flow.buy_pct >= 53 ? 'green' : d.taker_flow.sell_pct >= 53 ? 'red' : ''}`}>
              {d.taker_flow.buy_pct >= 53 ? <TrendingUp size={12} /> : d.taker_flow.sell_pct >= 53 ? <TrendingDown size={12} /> : <Activity size={12} />}
              {d.taker_flow.net_delta_label_th}
            </span>
          </div>

          {d.taker_flow.series.length > 0 && (
            <div className="of-taker-chart" aria-label="กราฟแรงเคาะซื้อขายรายชั่วโมง 12 ชั่วโมง">
              {d.taker_flow.series.map((bar, i) => {
                const delta = bar.ratio - 1;
                const up = delta >= 0;
                const mag = Math.min(100, Math.max(16, Math.abs(delta) * 140));
                return (
                  <div key={i} className="of-tbar-col" title={`Ratio ${bar.ratio.toFixed(2)} (Buy ${bar.buy_vol} / Sell ${bar.sell_vol})`}>
                    <div className="of-tbar-top">{up && <i className="up" style={{ height: `${mag}%` }} />}</div>
                    <div className="of-tbar-bot">{!up && <i className="down" style={{ height: `${mag}%` }} />}</div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="of-liq-box">
            <div className="v8-row between">
              <span className="v8-small v8-muted">ยอดบังคับปิดสถานะ 24 ชม. (Gate.io Real Data)</span>
              <b className="v8-num">{fmtCompactUsd(d.liquidations_24h.total_usd)}</b>
            </div>
            <div className="of-stack-bar">
              <span className="short" style={{ width: `${liqLongPct}%` }} title="ฝั่งซื้อถูกบังคับปิด" />
              <span className="long" style={{ width: `${liqShortPct}%` }} title="ฝั่งขายถูกบังคับปิด" />
            </div>
            <div className="v8-row between v8-small v8-num">
              <span className="down">ฝั่งซื้อโดนล้าง: {fmtCompactUsd(d.liquidations_24h.long_usd)} ({liqLongPct}%)</span>
              <span className="up">ฝั่งขายโดนล้าง: {fmtCompactUsd(d.liquidations_24h.short_usd)} ({liqShortPct}%)</span>
            </div>
          </div>
        </section>
      </div>

      {/* Section E — Plain-Thai Institutional Synthesis & Legend */}
      <section className="v8-card soft of-synth">
        <div className="v8-eyebrow">สรุปอ่านเกมสำหรับเทรดเดอร์</div>
        <p className="of-synth-main">{d.verdict_th}</p>
        <div className="of-legend">
          <div><b>สัญญาคงค้าง:</b> ปริมาณสัญญาที่เปิดค้างในตลาด 24/7 บอกว่าเงินใหม่กำลังไหลเข้าหรือกำลังปิดหนี</div>
          <div><b>Funding Rate:</b> ค่าธรรมเนียมระหว่างฝั่งซื้อและฝั่งขาย หากบวกสูงแปลว่าฝั่งซื้อเริ่มแออัด</div>
          <div><b>Taker Flow:</b> แรงเคาะคำสั่งแบบ Market ทันที สะท้อนว่าฝั่งใดกำลังคุมโมเมนตัมระยะสั้น</div>
          <div><b>Liquidations:</b> ยอดออเดอร์ที่ถูกบังคับปิดเมื่อราคาวิ่งสวนทาง มักเกิดบริเวณแนวเก็บสภาพคล่อง</div>
        </div>
      </section>
    </div>
  );
};
