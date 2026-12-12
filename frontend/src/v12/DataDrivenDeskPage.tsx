import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  Compass,
  History,
  Minus,
  ThumbsDown,
  ThumbsUp,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../auth';
import { usePrefs } from '../v7/prefs';
import { buildPlans } from '../v7/lib/plan';
import { currentSession, goldMarketState, ictClock, useNow } from '../v8/lib/market';
import { fmtThb, type ThaiGoldCtx } from '../v8/lib/thaiGold';
import {
  useDeskLevels,
  useNewsImpact,
  usePlanResults,
  usePlanVotes,
  useRoundHistory,
  useSyncedPriceAlerts,
} from './hooks';
import { InteractiveDeskChart, type ActivePlanOverlay } from './InteractiveDeskChart';
import { InteractiveDeskReport } from './InteractiveDeskReport';
import { PlanResultsLedger } from './PlanResultsLedger';
import type { RoundHistoryItem } from './types';

interface Props {
  termData: any;
  quote?: any;
  thaiGoldCtx?: ThaiGoldCtx;
  onNavigate?: (page: any) => void;
}

const fmtDelta = (v: number | null | undefined, suffix = '') => {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (v === 0) return `0${suffix}`;
  return `${v > 0 ? '▲ +' : '▼ '}${v.toFixed(1)}${suffix}`;
};

export const DataDrivenDeskPage: React.FC<Props> = ({ termData, quote, thaiGoldCtx, onNavigate }) => {
  const { user } = useAuth();
  const { persona, theme } = usePrefs();
  const now = useNow(15_000);
  const marketOpen = goldMarketState(now) === 'open';
  const session = currentSession(now);
  const isThai = persona === 'thai';

  const { data: desk } = useDeskLevels();
  const { data: history } = useRoundHistory();
  const { data: results } = usePlanResults();
  const { data: newsImpact } = useNewsImpact();

  const intel = termData?.morning_intel;
  const liveSpot = useMemo(() => {
    const q = Number(quote?.price);
    if (Number.isFinite(q) && q > 500) return q;
    const m = Number(termData?.market?.price);
    if (Number.isFinite(m) && m > 500) return m;
    if (desk?.spot_live && desk.spot_live > 500) return desk.spot_live;
    const r = Number(intel?.spot_ref);
    return Number.isFinite(r) && r > 500 ? r : undefined;
  }, [quote?.price, termData?.market?.price, desk?.spot_live, intel?.spot_ref]);

  const [replayRound, setReplayRound] = useState<RoundHistoryItem | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ price: number; label: string; nonce: number } | null>(null);

  const { alerts, triggeredBanner, dismissBanner, addAlert, removeAlert } = useSyncedPriceAlerts(user?.id, liveSpot);

  const activePlanId = useMemo(() => {
    const d = intel?.date_ict || desk?.date_ict || 'latest';
    const r = intel?.plan_chain?.active_session || 'morning';
    return `${d}:${r}`;
  }, [intel, desk]);

  const votes = usePlanVotes(activePlanId);

  // Extract Buy & Sell zones from morning_intel for the chart overlay
  const planOverlay = useMemo<ActivePlanOverlay | null>(() => {
    const built = buildPlans(intel, liveSpot);
    const latestRound = history?.rounds?.[0];
    const buyLow = latestRound?.buy_zone?.low ?? built.short?.entryLow ?? null;
    const buyHigh = latestRound?.buy_zone?.high ?? built.short?.entryHigh ?? null;
    const buySl = latestRound?.buy_zone?.sl ?? built.short?.sl ?? null;
    const buyTps = latestRound?.buy_zone?.tps?.length ? latestRound.buy_zone.tps : built.short?.tps || [];
    const sellLow = latestRound?.sell_zone?.low ?? null;
    const sellHigh = latestRound?.sell_zone?.high ?? null;
    const sellSl = latestRound?.sell_zone?.sl ?? null;
    const sellTps = latestRound?.sell_zone?.tps || [];
    if (!buyLow && !sellLow) return null;
    return { buyLow, buyHigh, buySl, buyTps, sellLow, sellHigh, sellSl, sellTps };
  }, [intel, liveSpot, history]);

  const handleFocusPrice = (price: number, label: string) => {
    setFocusTarget({ price, label, nonce: Date.now() });
    const el = document.getElementById('desk-chart-section');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const thaiBarSell = thaiGoldCtx?.anchorSell || desk?.thai_gold?.bar_sell || null;
  const bullPct = Number(intel?.bull_pct ?? intel?.bias_up_pct ?? 55);
  const bearPct = 100 - (Number.isFinite(bullPct) ? bullPct : 55);
  const diff = history?.diff_from_prev || null;

  // Compute SVG sparkline for CFTC COT series
  const cotSvgPoints = useMemo(() => {
    const s = desk?.cot?.series || [];
    if (s.length < 3) return '';
    const vals = s.map((p) => Number(p.managed_money_net || 0));
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = Math.max(1, max - min);
    return vals
      .map((v, i) => {
        const x = (i / (vals.length - 1)) * 280;
        const y = 64 - ((v - min) / span) * 52;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [desk?.cot?.series]);

  return (
    <div className="v12-page">
      {triggeredBanner && (
        <div className="v12-triggered-bar">
          <span>
            🔔 <b>แจ้งเตือนทำงานแล้ว:</b> {triggeredBanner.label} แตะระดับ{' '}
            <b className="mono">${triggeredBanner.target_price.toLocaleString('en-US')}</b>
          </span>
          <button type="button" onClick={dismissBanner}>รับทราบ</button>
        </div>
      )}

      {/* Top Institutional Header + KPI Strip */}
      <header className="v12-desk-header">
        <div className="v12-desk-head-top">
          <div>
            <div className="v12-eyebrow">TLAB DATA-DRIVEN TRADE · INSTITUTIONAL GOLD DESK</div>
            <h1 className="v12-h1">แผนทองคำจากข้อมูลสถาบัน &amp; กราฟสภาพคล่อง 7 ชั้น</h1>
          </div>
          <div className="v12-status-pill">
            <span className={`v12-dot ${marketOpen ? 'live' : 'closed'}`} />
            <span>
              {marketOpen ? session.label : 'ตลาดพักทำการ (ราคาปิดล่าสุด)'} · {ictClock(now)} น.
            </span>
          </div>
        </div>

        <div className="v12-top-kpis">
          <div className="v12-top-kpi">
            <span className="v12-muted tiny">{marketOpen ? 'XAU/USD Spot สด' : 'XAU/USD ราคาปิดล่าสุด'}</span>
            <b className="mono v12-top-val">
              {liveSpot ? `$${liveSpot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'กำลังโหลด'}
            </b>
            <span className={`mono tiny ${(desk?.spot_chg_24h_pct ?? 0) >= 0 ? 'bull' : 'bear'}`}>
              {desk?.spot_chg_24h_pct != null
                ? `${desk.spot_chg_24h_pct >= 0 ? '+' : ''}${desk.spot_chg_24h_pct.toFixed(2)}%`
                : `อัปเดต ${desk?.updated_at_ict || 'ล่าสุด'}`}
            </span>
          </div>

          <div className="v12-top-kpi">
            <span className="v12-muted tiny">ทองแท่งไทย 96.5% (ขายออก)</span>
            <b className="mono v12-top-val">{thaiBarSell ? `${fmtThb(thaiBarSell)} ฿` : 'รอประกาศ'}</b>
            <span className="mono tiny v12-muted">
              {desk?.thai_gold?.usd_thb ? `USD/THB ${desk.thai_gold.usd_thb.toFixed(2)}` : 'สมาคมค้าทองคำ'}
            </span>
          </div>

          <div className="v12-top-kpi">
            <span className="v12-muted tiny">จุดสมดุลราคา (Pivot)</span>
            <b className="mono v12-top-val gold">
              {desk?.levels_ref?.pivot ? `$${desk.levels_ref.pivot.toLocaleString('en-US')}` : '—'}
            </b>
            <span className="mono tiny v12-muted">
              {desk?.basis?.basis_usd != null ? `Basis ${desk.basis.basis_usd >= 0 ? '+' : ''}$${desk.basis.basis_usd}` : 'สมดุลรอบนี้'}
            </span>
          </div>

          <div className="v12-top-kpi">
            <span className="v12-muted tiny">มุมมองรอบล่าสุด</span>
            <b className={`mono v12-top-val ${bullPct >= 55 ? 'bull' : bullPct <= 45 ? 'bear' : ''}`}>
              ขึ้น {bullPct}% / ลง {bearPct}%
            </b>
            <span className="tiny v12-muted">{intel?.market_regime || 'SIDEWAYS'}</span>
          </div>

          <div className="v12-top-kpi">
            <span className="v12-muted tiny">รอบอัปเดตถัดไป (เวลาไทย)</span>
            <b className="mono v12-top-val">{marketOpen ? '07:00 · 14:00 · 21:00' : 'จันทร์ 07:00 น.'}</b>
            <span className="tiny v12-muted">รอบล่าสุด: {desk?.updated_at_ict || intel?.generated_at_ict || '—'}</span>
          </div>
        </div>

        {/* Anchor Jump Bar */}
        <nav className="v12-anchor-bar" aria-label="ข้ามไปยังหัวข้อ">
          <button type="button" onClick={() => scrollTo('desk-chart-section')}>กราฟ &amp; บันไดราคา</button>
          <button type="button" onClick={() => scrollTo('desk-diff-section')}>เปลี่ยนจากรอบก่อน &amp; ย้อนหลัง 12 รอบ</button>
          <button type="button" onClick={() => scrollTo('desk-report-section')}>บทวิเคราะห์ (กดชี้กราฟ)</button>
          <button type="button" onClick={() => scrollTo('desk-insights-section')}>ข้อมูลสถาบัน · 1SD · COT</button>
          <button type="button" onClick={() => scrollTo('desk-results-section')}>ผลลัพธ์แผนจริง</button>
          {onNavigate && (
            <button type="button" className="accent" onClick={() => onNavigate('alerts')}>
              ตั้งค่าแจ้งเตือน ↗
            </button>
          )}
        </nav>
      </header>

      {/* Main Chart + Price Ladder */}
      <InteractiveDeskChart
        desk={desk}
        livePrice={liveSpot}
        planOverlay={planOverlay}
        replayRound={replayRound}
        focusTarget={focusTarget}
        theme={theme}
        marketOpen={marketOpen}
        alerts={alerts}
        onAddAlert={addAlert}
        onRemoveAlert={removeAlert}
        onClearReplay={() => setReplayRound(null)}
      />

      {/* Community Plan Vote Bar (Backed by Supabase plan-vote Edge Function) */}
      <section className="v12-vote-bar">
        <div className="v12-vote-info">
          <b>โหวตมุมมองแผนรอบนี้ ({activePlanId})</b>
          <span className="v12-muted small">
            {votes.status === 'live'
              ? `ผู้ร่วมโหวตทั้งหมด ${votes.total} คน · อัปเดตสดจากฐานข้อมูล`
              : 'เลือกมุมมองของคุณสำหรับแผนรอบนี้'}
          </span>
        </div>
        <div className="v12-vote-actions">
          <button
            type="button"
            disabled={votes.submitting}
            className={`v12-vote-btn bull ${votes.myVote === 'bull' ? 'picked' : ''}`}
            onClick={() => votes.vote('bull')}
          >
            <ThumbsUp size={14} /> ฝั่งขึ้น ({votes.bull})
          </button>
          <button
            type="button"
            disabled={votes.submitting}
            className={`v12-vote-btn wait ${votes.myVote === 'wait' ? 'picked' : ''}`}
            onClick={() => votes.vote('wait')}
          >
            <Minus size={14} /> รอคอนเฟิร์ม ({votes.wait})
          </button>
          <button
            type="button"
            disabled={votes.submitting}
            className={`v12-vote-btn bear ${votes.myVote === 'bear' ? 'picked' : ''}`}
            onClick={() => votes.vote('bear')}
          >
            <ThumbsDown size={14} /> ฝั่งลง ({votes.bear})
          </button>
        </div>
      </section>

      {/* Round-over-Round Diff + 12-Round Historical Replay */}
      <section className="v12-card" id="desk-diff-section">
        <div className="v12-section-head">
          <div>
            <div className="v12-eyebrow">ROUND-OVER-ROUND DIFF &amp; HISTORICAL REPLAY</div>
            <h2 className="v12-h2">เปลี่ยนจากรอบก่อน &amp; ย้อนดูแผน 12 รอบล่าสุด</h2>
          </div>
          {replayRound && (
            <button type="button" className="v12-btn-ghost" onClick={() => setReplayRound(null)}>
              กลับมารอบปัจจุบัน
            </button>
          )}
        </div>

        {diff && (
          <div className="v12-diff-grid">
            <div className="v12-diff-item">
              <span className="v12-muted tiny">ราคา Spot เทียบรอบก่อน</span>
              <b className={`mono ${(diff.spot_delta ?? 0) >= 0 ? 'bull' : 'bear'}`}>{fmtDelta(diff.spot_delta, '$')}</b>
            </div>
            <div className="v12-diff-item">
              <span className="v12-muted tiny">จุดสมดุล Pivot ขยับ</span>
              <b className={`mono ${(diff.pivot_delta ?? 0) >= 0 ? 'bull' : 'bear'}`}>{fmtDelta(diff.pivot_delta, '$')}</b>
            </div>
            <div className="v12-diff-item">
              <span className="v12-muted tiny">แนวต้านหลักขยับ</span>
              <b className={`mono ${(diff.resistance_delta ?? 0) >= 0 ? 'bull' : 'bear'}`}>{fmtDelta(diff.resistance_delta, '$')}</b>
            </div>
            <div className="v12-diff-item">
              <span className="v12-muted tiny">แนวรับหลักขยับ</span>
              <b className={`mono ${(diff.support_delta ?? 0) >= 0 ? 'bull' : 'bear'}`}>{fmtDelta(diff.support_delta, '$')}</b>
            </div>
            <div className="v12-diff-item">
              <span className="v12-muted tiny">น้ำหนักฝั่งขึ้นเปลี่ยน</span>
              <b className={`mono ${(diff.bull_pct_delta ?? 0) >= 0 ? 'bull' : 'bear'}`}>{fmtDelta(diff.bull_pct_delta, '%')}</b>
            </div>
          </div>
        )}

        <div className="v12-history-strip" role="list" aria-label="ประวัติแผน 12 รอบล่าสุด">
          {(history?.rounds || []).map((r, idx) => {
            const selected = replayRound?.id === r.id || (!replayRound && idx === 0);
            return (
              <button
                key={r.id}
                type="button"
                className={`v12-round-chip ${selected ? 'on' : ''}`}
                onClick={() => {
                  setReplayRound(idx === 0 ? null : r);
                  scrollTo('desk-chart-section');
                }}
              >
                <div className="v12-round-chip-top">
                  <History size={12} />
                  <span>{r.date_ict}</span>
                  <span className="v12-round-tag">{r.round === 'morning' ? 'เช้า' : r.round === 'london' ? 'ลอนดอน' : 'ดึก'}</span>
                </div>
                <div className="mono v12-round-px">${r.spot_ref.toLocaleString('en-US')}</div>
                <div className="v12-muted tiny">
                  ขึ้น {r.bull_pct}% · Pivot {r.pivot ? `$${Math.round(r.pivot)}` : '—'}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Interactive Token-Linked Report */}
      <InteractiveDeskReport
        intel={intel}
        desk={desk}
        thaiGoldCtx={thaiGoldCtx}
        isThai={isThai}
        onFocusPrice={handleFocusPrice}
      />

      {/* Institutional Insights in 3 Seconds: 1SD Gauge + CFTC COT + Basis + TPO + News Impact */}
      <section className="v12-card" id="desk-insights-section">
        <div className="v12-section-head">
          <div>
            <div className="v12-eyebrow">INSTITUTIONAL TELEMETRY · อ่านภาพรวมสถาบันใน 3 วินาที</div>
            <h2 className="v12-h2">กรอบความผันผวน 1SD · เงินกองทุน CFTC COT · Basis &amp; TPO</h2>
          </div>
        </div>

        <div className="v12-insights-grid">
          {/* 1SD Weekly Volatility Position Gauge */}
          <div className="v12-insight-box">
            <div className="v12-insight-head">
              <Compass size={15} />
              <b>ตำแหน่งราคาในกรอบ 1SD สัปดาห์</b>
            </div>
            <div className="v12-gauge-meta mono">
              <span>ล่าง {desk?.volatility?.weekly_1sd_low ? `$${desk.volatility.weekly_1sd_low.toLocaleString('en-US')}` : '—'}</span>
              <span className="gold">
                {desk?.volatility?.position_in_weekly_1sd_pct != null
                  ? `ตำแหน่ง ${desk.volatility.position_in_weekly_1sd_pct}%`
                  : '—'}
              </span>
              <span>บน {desk?.volatility?.weekly_1sd_high ? `$${desk.volatility.weekly_1sd_high.toLocaleString('en-US')}` : '—'}</span>
            </div>
            <div className="v12-gauge-track">
              <div
                className="v12-gauge-pin"
                style={{ left: `${Math.max(4, Math.min(96, desk?.volatility?.position_in_weekly_1sd_pct ?? 50))}%` }}
              />
            </div>
            <div className="v12-kv-list">
              <div>
                <span className="v12-muted small">กรอบคาดการณ์สัปดาห์ (±1SD)</span>
                <b className="mono">{desk?.volatility?.weekly_1sd_move ? `±$${desk.volatility.weekly_1sd_move}` : '—'}</b>
              </div>
              <div>
                <span className="v12-muted small">กรอบคาดการณ์รายวัน</span>
                <b className="mono">{desk?.volatility?.daily_expected_move ? `±$${desk.volatility.daily_expected_move}` : '—'}</b>
              </div>
              <div>
                <span className="v12-muted small">ATR H1 / D1</span>
                <b className="mono">
                  ${desk?.volatility?.h1_atr14 ?? '—'} / ${desk?.volatility?.d1_atr14 ?? '—'}
                </b>
              </div>
            </div>
          </div>

          {/* CFTC COT 52W Index & Sparkline */}
          <div className="v12-insight-box">
            <div className="v12-insight-head">
              <TrendingUp size={15} />
              <b>สถานะกองทุนสถาบัน (CFTC COT)</b>
            </div>
            <div className="v12-cot-top">
              <div>
                <div className="v12-muted tiny">ดัชนีเทียบ 52 สัปดาห์</div>
                <b className="mono v12-big-num">{desk?.cot?.index_52w != null ? `${desk.cot.index_52w}/100` : '—'}</b>
              </div>
              <div className="v12-muted tiny" style={{ textAlign: 'right' }}>
                ข้อมูลล่าสุด {desk?.cot?.date || '—'}
                <div>{desk?.cot?.crowded_status_th}</div>
              </div>
            </div>
            {cotSvgPoints && (
              <svg viewBox="0 0 280 72" className="v12-sparkline" aria-label="กราฟแนวโน้มกองทุน CFTC COT">
                <polyline fill="none" stroke="var(--v12-gold)" strokeWidth="2" points={cotSvgPoints} />
              </svg>
            )}
            <div className="v12-kv-list">
              <div>
                <span className="v12-muted small">Managed Money สุทธิ</span>
                <b className="mono">
                  {desk?.cot?.managed_money_net?.toLocaleString('en-US') ?? '—'}{' '}
                  <span className={(desk?.cot?.managed_money_wow ?? 0) >= 0 ? 'bull' : 'bear'}>
                    ({desk?.cot?.managed_money_wow != null ? `${desk.cot.managed_money_wow >= 0 ? '+' : ''}${desk.cot.managed_money_wow.toLocaleString('en-US')}` : '—'})
                  </span>
                </b>
              </div>
              <div>
                <span className="v12-muted small">Swap Dealers สุทธิ</span>
                <b className="mono">
                  {desk?.cot?.swap_dealer_net?.toLocaleString('en-US') ?? '—'}
                </b>
              </div>
            </div>
          </div>

          {/* Basis (EFP) + TPO + SPDR */}
          <div className="v12-insight-box">
            <div className="v12-insight-head">
              <Activity size={15} />
              <b>Basis ตลาดล่วงหน้า · TPO · SPDR</b>
            </div>
            <div className="v12-kv-list">
              <div>
                <span className="v12-muted small">Futures vs Spot (Basis)</span>
                <b className="mono gold">
                  {desk?.basis?.basis_usd != null ? `${desk.basis.basis_usd >= 0 ? '+' : ''}$${desk.basis.basis_usd}` : '—'}
                </b>
              </div>
              <div>
                <span className="v12-muted small">ค่าเฉลี่ย 20 วัน (Z-Score)</span>
                <b className="mono">
                  ${desk?.basis?.mean_20d ?? '—'} ({desk?.basis?.z_score_20d ?? '—'}σ)
                </b>
              </div>
              <div>
                <span className="v12-muted small">TPO POC / VAH / VAL</span>
                <b className="mono">
                  ${desk?.tpo?.poc ?? '—'} ({desk?.tpo?.val ?? '—'}–{desk?.tpo?.vah ?? '—'})
                </b>
              </div>
              <div>
                <span className="v12-muted small">การย้ายฐานวอลุ่ม</span>
                <b className="small">{desk?.tpo?.migration_th || '—'}</b>
              </div>
              <div>
                <span className="v12-muted small">กองทุน SPDR ({desk?.spdr?.date_th || 'ล่าสุด'})</span>
                <b className="mono">
                  {desk?.spdr?.tonnes ? `${desk.spdr.tonnes.toLocaleString('en-US')} ตัน` : '—'}
                  {desk?.spdr?.chg_1d_tonnes != null ? ` (${desk.spdr.chg_1d_tonnes >= 0 ? '+' : ''}${desk.spdr.chg_1d_tonnes})` : ''}
                </b>
              </div>
            </div>
          </div>
        </div>

        {/* Compact Post-News 15m/1h Real Move Strip */}
        {newsImpact && newsImpact.recent_events.length > 0 && (
          <div className="v12-news-impact-strip">
            <div className="v12-news-impact-head">
              <div>
                <b><Clock size={14} /> สถิติจริง: ทองขยับหลังประกาศข่าวสหรัฐฯ (15 นาที / 1 ชม.)</b>
                <span className="v12-muted small">
                  {' '}· เฉลี่ย 15 นาทีขยับ <b>±${newsImpact.avg_abs_move_15m_usd ?? '—'}</b> · แกว่งรวม 1 ชม. <b>${newsImpact.avg_range_1h_usd ?? '—'}</b>
                </span>
              </div>
              {onNavigate && (
                <button type="button" className="v12-link-btn" onClick={() => onNavigate('ai_insights')}>
                  ดูทั้งหมดใน AI Insights <ArrowUpRight size={13} />
                </button>
              )}
            </div>
            <div className="v12-news-cards">
              {newsImpact.recent_events.slice(0, 4).map((ev) => (
                <div key={ev.id} className="v12-news-mini">
                  <div className="v12-news-mini-top">
                    <span className="v12-muted tiny mono">{ev.date_ict} {ev.time_ict}</span>
                    <span className={`v12-badge ${ev.impact === 'High' ? 'bear' : 'gold'}`}>{ev.impact}</span>
                  </div>
                  <div className="v12-news-mini-title">{ev.title}</div>
                  <div className="v12-news-mini-stat mono">
                    {ev.move_15m_usd != null ? (
                      <>
                        <span className={ev.move_15m_usd >= 0 ? 'bull' : 'bear'}>
                          {ev.move_15m_usd >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                          15m: {ev.move_15m_usd >= 0 ? '+' : ''}${ev.move_15m_usd}
                        </span>
                        {ev.range_1h_usd != null && <span className="v12-muted"> · 1h: ±${ev.range_1h_usd}</span>}
                      </>
                    ) : (
                      <span className="v12-muted">{ev.gold_note_th || 'รอข้อมูลแท่งราคา'}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Transparent Plan Results Ledger + PNG Share Card */}
      <PlanResultsLedger results={results} />
    </div>
  );
};
