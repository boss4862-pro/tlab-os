import React, { useMemo, useState } from 'react';
import { Activity, ArrowRight, BarChart3, Compass, Layers, ShieldCheck, Sparkles } from 'lucide-react';
import { getActiveFirewallConfig } from '../cloudFallback';
import {
  computeInstitutionalQuant,
  computeSignalIndicators,
  scanCandlestickPatterns,
} from '../goldQuantPatterns';
import { computeVolumeProfile, getDataDrivenSessions } from '../tlabAnalytics';
import { useAuth } from '../auth';
import { ThaiGoldConverter } from './ThaiGoldConverter';
import { MorningBriefCard } from './MorningBriefCard';
import { buildTlabV308Strategies } from '../tlabStrategies';
import { TvTechnicalGauge } from './TradingViewWidgets';

interface Props {
  termData: any;
  livePrice?: number;
  liveQuote?: any;
  theme: 'light' | 'dark';
  timeframe: string;
  onNavigate: (page: string) => void;
}

export const GoldCommandDashboard: React.FC<Props> = ({
  termData,
  livePrice,
  liveQuote,
  theme,
  timeframe,
  onNavigate,
}) => {
  const { isAdmin } = useAuth();
  const [tvInterval, setTvInterval] = useState<'5m' | '15m' | '1h' | '4h' | '1D'>('15m');
  const [copiedPipe, setCopiedPipe] = useState(false);

  const candles = termData?.market?.candles || [];
  const spotNow = Number(livePrice || termData?.market?.price || 0);
  const gm = liveQuote?.dxy ? { ...(termData?.global_macro || {}), ...liveQuote } : termData?.global_macro;
  const oi = termData?.oi_gex;
  const smc = termData?.smc;
  const killzone = termData?.killzone;
  const adr = termData?.adr;
  const thaiGold = liveQuote?.thai_gold ?? gm?.thai_gold;

  const fwCfg = getActiveFirewallConfig();
  const bal = Number(fwCfg.account_balance || 10000);
  const riskPct = Number(fwCfg.max_risk_per_trade_pct || 1.0);

  const signals = useMemo(() => computeSignalIndicators(candles), [candles]);
  const candleHits = useMemo(() => scanCandlestickPatterns(candles).filter((p) => p.detected_now), [candles]);
  const quant = useMemo(() => computeInstitutionalQuant(candles, spotNow, bal, riskPct, 58, 2.0), [candles, spotNow, bal, riskPct]);
  const volProfile = useMemo(() => computeVolumeProfile(candles), [candles]);
  const suite = useMemo(() => buildTlabV308Strategies(termData, livePrice, liveQuote), [termData, livePrice, liveQuote]);
  const sessions = useMemo(() => getDataDrivenSessions(), [livePrice]);

  if (!termData) {
    return (
      <div className="card stack-sm" style={{ padding: 28, textAlign: 'center' }}>
        <strong style={{ fontSize: 16 }}>กำลังเชื่อมต่อศูนย์บัญชาการทองคำ TLaB OS...</strong>
        <span className="text-muted" style={{ fontSize: 13 }}>ดึง Spot XAU/USD, COMEX GC1!, Macro Ratios, CME OI/GEX, Order Flow และ Quant Models สด</span>
      </div>
    );
  }

  const futuresGc = liveQuote?.futures_gc ?? gm?.futures_gc ?? oi?.futures_equiv;
  const liveBasis = futuresGc && spotNow ? +(Number(futuresGc) - spotNow).toFixed(2) : Number(oi?.basis_offset || 0);
  const callSpot = oi ? (oi.is_estimated === false ? oi.call_wall.cfd_price : +(oi.call_wall.futures_strike - liveBasis).toFixed(2)) : null;
  const putSpot = oi ? (oi.is_estimated === false ? oi.put_wall.cfd_price : +(oi.put_wall.futures_strike - liveBasis).toFixed(2)) : null;
  const activePb = suite?.playbooks.find((p) => p.active_now) || suite?.playbooks[0];

  const pbLots = activePb
    ? Math.max(0.01, +((bal * ((riskPct * activePb.risk_mult) / 100)) / (Math.max(1.5, Math.abs((activePb.zone_low + activePb.zone_high) / 2 - activePb.sl)) * 100)).toFixed(2))
    : 0.1;

  const copyActivePlan = async () => {
    if (!activePb) return;
    try {
      await navigator.clipboard.writeText(activePb.v308_pipe_line);
    } catch {
      // ignore
    }
    setCopiedPipe(true);
    setTimeout(() => setCopiedPipe(false), 1800);
  };

  return (
    <div className="stack-md">
      {/* ========================================================= */}
      {/* ROW 1: EXECUTIVE GOLD COMMAND HERO (3-SECOND DECISION)    */}
      {/* ========================================================= */}
      <div className="card-tint stack-md" style={{ borderLeft: '5px solid var(--gold)' }}>
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 14 }}>
          <div className="stack-sm" style={{ gap: 4 }}>
            <div className="wrap" style={{ gap: 6 }}>
              <span className="tag tag-gold mono" style={{ fontWeight: 800 }}>GOLD COMMAND HQ</span>
              <span className={`tag mono ${smc?.confluence?.gate === 'GO' ? 'tag-green' : smc?.confluence?.gate === 'WAIT' ? 'tag-gold' : 'tag-red'}`}>
                BOSS GATE: {smc?.confluence?.gate || 'WAIT'} ({smc?.confluence?.score ?? 0}/100)
              </span>
              {suite && (
                <span className={`tag mono ${suite.regime === 'REGIME_TREND' ? 'tag-green' : suite.regime === 'REGIME_SHOCK' ? 'tag-red' : 'tag-ai'}`}>
                  {suite.regime}
                </span>
              )}
              {signals && (
                <span className={`tag mono ${signals.composite_signal.verdict.includes('BUY') ? 'tag-green' : signals.composite_signal.verdict.includes('SELL') ? 'tag-red' : 'tag-muted'}`}>
                  Signals: {signals.composite_signal.verdict}
                </span>
              )}
            </div>

            <div className="wrap mono" style={{ gap: 16, alignItems: 'baseline' }}>
              <span style={{ fontSize: 32, fontWeight: 900, letterSpacing: '-0.03em' }}>
                ${spotNow.toFixed(2)}
              </span>
              {futuresGc && (
                <span className="text-muted" style={{ fontSize: 13 }}>
                  COMEX GC1! <strong style={{ color: 'var(--fg)' }}>{Number(futuresGc).toFixed(2)}</strong> · Basis{' '}
                  <strong className="text-gold">{liveBasis >= 0 ? `+${liveBasis.toFixed(2)}` : liveBasis.toFixed(2)}</strong>
                </span>
              )}
              {thaiGold && (
                <span className="text-muted" style={{ fontSize: 13 }}>
                  ทองแท่งไทย 96.5% <strong style={{ color: 'var(--gold)', fontSize: 15 }}>{thaiGold.bar_sell}</strong> บ.
                </span>
              )}
            </div>

            <div style={{ fontSize: 13, fontWeight: 600 }}>
              {quant?.overall_regime_th || smc?.confluence?.gate_reason_th}
            </div>
          </div>

          <div className="wrap" style={{ gap: 8 }}>
            <button className="btn btn-gold btn-sm" onClick={() => onNavigate('oi')}>
              <BarChart3 size={14} /> กราฟ Spot &amp; กำแพง OI
            </button>
            <button className="btn btn-sm" onClick={() => onNavigate('signals')}>
              <Sparkles size={14} /> สัญญาณ &amp; 35 แพตเทิร์น
            </button>
            <button className="btn btn-sm" onClick={() => onNavigate('analysis')}>
              <Compass size={14} /> กลยุทธ์ v3.08
            </button>
            <button className="btn btn-sm" onClick={() => onNavigate('mcp')}>
              <Activity size={14} /> Quant Lab
            </button>
          </div>
        </div>

        {/* 4 Key Intraday Telemetry Strips */}
        <div className="grid-4 mono" style={{ fontSize: 12 }}>
          <div className="card-soft">
            <div className="row-between" style={{ fontSize: 10.5 }}>
              <span className="text-muted">กำแพง CME (หัก Basis แล้ว)</span>
              <span className={`tag ${oi?.is_estimated === false ? 'tag-green' : 'tag-gold'} mono`} style={{ fontSize: 9, padding: '1px 5px' }}>
                {oi?.data_badge || 'MODEL EST.'}
              </span>
            </div>
            <div style={{ marginTop: 2 }}>
              <span className="text-red" style={{ fontWeight: 800 }}>ต้าน {callSpot ?? '—'}</span> ·{' '}
              <span className="text-blue" style={{ fontWeight: 800 }}>รับ {putSpot ?? '—'}</span>
            </div>
            <div className="text-muted" style={{ fontSize: 10.5 }}>
              Flip {oi?.gamma_flip_cfd ?? '—'} ({oi?.dealer_regime === 'POSITIVE_GAMMA' ? 'คุมกรอบ' : 'เร่งแรง'})
            </div>
          </div>

          <div className="card-soft">
            <div className="text-muted" style={{ fontSize: 10.5 }}>Order Flow (120 แท่งสด)</div>
            <div style={{ marginTop: 2 }}>
              <strong style={{ color: '#f97316' }}>POC {volProfile?.poc ?? '—'}</strong>
            </div>
            <div className="text-muted" style={{ fontSize: 10.5 }}>
              VA 70%: {volProfile ? `${volProfile.val} – ${volProfile.vah}` : '—'}
            </div>
          </div>

          <div className="card-soft">
            <div className="text-muted" style={{ fontSize: 10.5 }}>Killzone &amp; 4 รอบเวลาไทย</div>
            <div style={{ marginTop: 2, fontWeight: 800 }} className={killzone?.active ? 'text-green' : ''}>
              {killzone?.name || 'Session'} ({killzone?.thai_time_now || sessions.thaiTimeNow})
            </div>
            <div className="text-muted" style={{ fontSize: 10.5 }}>
              รอบถัดไป {sessions.nextSession.label} (อีก {sessions.countdownText})
            </div>
          </div>

          <div className="card-soft">
            <div className="text-muted" style={{ fontSize: 10.5 }}>Daily ADR &amp; SL Quant แนะนำ</div>
            <div style={{ marginTop: 2 }}>
              <strong className={adr?.exhausted ? 'text-red' : 'text-green'}>ADR {adr?.used_pct ?? 0}%</strong>{' '}
              <span className="text-muted">(${adr?.today_range_usd ?? 0}/${adr?.adr_usd ?? 42})</span>
            </div>
            <div className="text-muted" style={{ fontSize: 10.5 }}>
              SL กันไส้สะบัด ≥ <strong>${quant?.recommended_sl_usd ?? 8}</strong> (1.6×ATR)
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* ROW 1.5: REAL BOSS MORNING DESK (H1 PLAN · COT · SPDR · XAU DAILY) */}
      {/* ========================================================= */}
      <MorningBriefCard morningIntel={termData?.morning_intel} />

      {/* ========================================================= */}
      {/* ROW 2: 6 WORLD HEDGE-FUND GOLD MACRO DRIVERS (100% LIVE)  */}
      {/* ========================================================= */}
      <div className="card stack-sm">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>6 ตัวขับเคลื่อนทองคำระดับโลก (Institutional Gold Macro Drivers)</h2>
            <div className="text-muted" style={{ fontSize: 12 }}>
              ข้อมูลสดจากตลาดโลก + คำอธิบายสั้นเข้าใจทันทีว่าตัวเลขแต่ละตัวกำลัง "หนุน" หรือ "กดดัน" ทองคำ
            </div>
          </div>
          <span className={`tag ${gm?.macro_bias === 'BULLISH' ? 'tag-green' : gm?.macro_bias === 'BEARISH' ? 'tag-red' : 'tag-muted'}`}>
            {gm?.macro_verdict_th || 'กำลังประเมินมหภาค'}
          </span>
        </div>

        <div className="grid-3 mono">
          <div className="card-soft stack-sm" style={{ gap: 3 }}>
            <div className="row-between">
              <span className="text-muted" style={{ fontSize: 11 }}>
                US 10Y &amp; Real Yield ({gm?.real_yield_is_live ? 'FRED DFII10 สด' : 'ประมาณการ'})
              </span>
              <span className={(gm?.us10y?.change_pct ?? 0) <= 0 ? 'tag tag-green' : 'tag tag-red'}>
                {(gm?.us10y?.change_pct ?? 0) <= 0 ? 'หนุนทอง' : 'กดทอง'}
              </span>
            </div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>
              {gm?.us10y?.price ? `${Number(gm.us10y.price).toFixed(2)}%` : '—'}{' '}
              <span className="text-muted" style={{ fontSize: 12 }}>
                (Real ≈ {gm?.real_yield_10y !== undefined ? `${gm.real_yield_10y}%` : '—'})
              </span>
            </div>
            <div className="text-muted" style={{ fontSize: 11, fontFamily: 'inherit' }}>
              ยีลด์จริงสวนทางทองคำ (-0.76): ยีลด์ลด = เงินไหลเข้าทองคำ
            </div>
          </div>

          <div className="card-soft stack-sm" style={{ gap: 3 }}>
            <div className="row-between">
              <span className="text-muted" style={{ fontSize: 11 }}>US Dollar Index (DXY)</span>
              <span className={(gm?.dxy?.change_pct ?? 0) <= 0 ? 'tag tag-green' : 'tag tag-red'}>
                {(gm?.dxy?.change_pct ?? 0) >= 0 ? '+' : ''}{gm?.dxy?.change_pct ?? 0}%
              </span>
            </div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>{gm?.dxy?.price ? Number(gm.dxy.price).toFixed(2) : '—'}</div>
            <div className="text-muted" style={{ fontSize: 11, fontFamily: 'inherit' }}>
              {(gm?.dxy?.change_pct ?? 0) <= 0 ? 'ดอลลาร์อ่อนตัว → หนุนแรงซื้อ XAUUSD' : 'ดอลลาร์แข็งตัว → กดดันทองคำระยะสั้น'}
            </div>
          </div>

          <div className="card-soft stack-sm" style={{ gap: 3 }}>
            <div className="row-between">
              <span className="text-muted" style={{ fontSize: 11 }}>Gold / Silver Ratio (GSR)</span>
              <span className="tag tag-gold">XAG ${gm?.silver?.price ?? '—'}</span>
            </div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>{gm?.gold_silver_ratio ?? '—'}x</div>
            <div className="text-muted" style={{ fontSize: 11, fontFamily: 'inherit' }}>
              {(gm?.gold_silver_ratio ?? 83) >= 85 ? 'GSR สูง (>85) = ตลาดกลัวความเสี่ยง (Risk-Off)' : 'โลหะเงินช่วยยืนยันแรงซื้อกลุ่มโลหะมีค่า'}
            </div>
          </div>

          <div className="card-soft stack-sm" style={{ gap: 3 }}>
            <div className="row-between">
              <span className="text-muted" style={{ fontSize: 11 }}>Gold / Oil Ratio (XAU ÷ WTI)</span>
              <span className="tag tag-muted">WTI ${gm?.oil_wti?.price ?? '—'}</span>
            </div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>{gm?.gold_oil_ratio ? `${gm.gold_oil_ratio} บาร์เรล` : '—'}</div>
            <div className="text-muted" style={{ fontSize: 11, fontFamily: 'inherit' }}>
              ทอง 1 ออนซ์ซื้อน้ำมันได้กี่บาร์เรล (สูงกว่า 30 = ตลาดเน้นสินทรัพย์ปลอดภัย)
            </div>
          </div>

          <div className="card-soft stack-sm" style={{ gap: 3 }}>
            <div className="row-between">
              <span className="text-muted" style={{ fontSize: 11 }}>Copper / Gold Ratio (Dr. Copper)</span>
              <span className="tag tag-muted">HG1! ${gm?.copper?.price ?? '—'}</span>
            </div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>{gm?.copper_gold_ratio ?? '—'}</div>
            <div className="text-muted" style={{ fontSize: 11, fontFamily: 'inherit' }}>
              ตัวชี้วัดเศรษฐกิจโลกของสถาบัน: ทองแดงอ่อนเทียบทอง = เงินหนีเข้าทองคำ
            </div>
          </div>

          <div className="card-soft stack-sm" style={{ gap: 3 }}>
            <div className="row-between">
              <span className="text-muted" style={{ fontSize: 11 }}>VIX Fear &amp; S&amp;P 500</span>
              <span className={(gm?.vix?.price ?? 18) >= 22 ? 'tag tag-gold' : 'tag tag-muted'}>
                {(gm?.vix?.price ?? 18) >= 22 ? 'Fear สูง' : 'ปกติ'}
              </span>
            </div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>
              VIX {gm?.vix?.price ?? '—'} <span className="text-muted" style={{ fontSize: 12 }}>· SPX {gm?.spx?.price?.toLocaleString() ?? '—'}</span>
            </div>
            <div className="text-muted" style={{ fontSize: 11, fontFamily: 'inherit' }}>
              VIX พุ่งแรง = ตลาดหุ้นผันผวน มักมีแรงซื้อทองคำป้องกันความเสี่ยง
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* ROW 3: LIVE SIGNALS RADAR + TRADINGVIEW TECHNICAL GAUGE   */}
      {/* ========================================================= */}
      <div className="grid-2">
        {/* Left: Live Actionable Signals, Confirmations & Camarilla Pivots */}
        <div className="card stack-md">
          <div className="row-between">
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>เรดาร์สัญญาณเทรด &amp; แท่งเทียนคอนเฟิร์มสด ({timeframe})</h2>
              <div className="text-muted" style={{ fontSize: 12 }}>สแกนอัตโนมัติจากแท่งเทียนจริง — เห็นสัญญาณครบในกล่องเดียว</div>
            </div>
            <button className="pill active" onClick={() => onNavigate('signals')}>
              ดูครบ 18+35 แบบ <ArrowRight size={12} />
            </button>
          </div>

          {/* Live Detected Candlestick Confirmations */}
          <div className="stack-sm" style={{ gap: 6 }}>
            <strong style={{ fontSize: 12.5 }}>แท่งเทียนคอนเฟิร์มที่ตรวจพบล่าสุด (6 แท่งล่าสุด):</strong>
            {candleHits.length === 0 ? (
              <div className="card-soft text-muted" style={{ fontSize: 12 }}>
                ยังไม่พบแท่งเทียนคอนเฟิร์มกลับตัว/ระเบิดตัวใน 6 แท่งล่าสุด — รอแท่งปิดยืนยันในโซนสำคัญ
              </div>
            ) : (
              <div className="wrap" style={{ gap: 6 }}>
                {candleHits.slice(0, 6).map((p) => (
                  <span
                    key={p.id}
                    className={`tag mono ${p.bias === 'BULLISH' ? 'tag-green' : p.bias === 'BEARISH' ? 'tag-red' : 'tag-gold'}`}
                    title={p.confirmation_rule_th}
                  >
                    ● {p.name_en} ({p.bars_ago === 0 ? 'แท่งล่าสุด' : `${p.bars_ago} แท่งก่อน`} @ {p.detected_price})
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Key Live Indicator Signals */}
          {signals && (
            <div className="stack-sm" style={{ gap: 6, fontSize: 12 }}>
              <div className="card-soft row-between">
                <span><strong>Supertrend (10,3)</strong> · {signals.supertrend.advice_th}</span>
                <span className={`tag mono ${signals.supertrend.trend === 'BULLISH' ? 'tag-green' : 'tag-red'}`}>
                  {signals.supertrend.trend}
                </span>
              </div>
              <div className="card-soft row-between">
                <span><strong>BB Squeeze</strong> · {signals.squeeze.status_th}</span>
                <span className={`tag mono ${signals.squeeze.is_squeeze ? 'tag-gold' : 'tag-muted'}`}>
                  {signals.squeeze.is_squeeze ? 'SQUEEZE!' : `${signals.squeeze.bb_width_pct}%`}
                </span>
              </div>
              <div className="card-soft row-between">
                <span><strong>RSI Divergence</strong> · {signals.divergence.summary_th}</span>
                <span className={`tag mono ${signals.divergence.type.includes('BULL') ? 'tag-green' : signals.divergence.type.includes('BEAR') ? 'tag-red' : 'tag-muted'}`}>
                  {signals.divergence.type === 'NONE' ? 'ปกติ' : signals.divergence.type}
                </span>
              </div>
              <div className="card-soft row-between">
                <span><strong>EMA Ribbon (9/21/50/200)</strong> · {signals.ema_ribbon.summary_th}</span>
                <span className={`tag mono ${signals.ema_ribbon.alignment.includes('BULL') ? 'tag-green' : signals.ema_ribbon.alignment.includes('BEAR') ? 'tag-red' : 'tag-muted'}`}>
                  {signals.ema_ribbon.alignment}
                </span>
              </div>
            </div>
          )}

          {/* Camarilla Institutional Intraday Pivots */}
          {signals && (
            <div className="card-soft stack-sm" style={{ gap: 6 }}>
              <div className="row-between">
                <strong style={{ fontSize: 12.5 }}>Camarilla Pivots (สูตรอินทราเดย์ทองคำระดับโลก)</strong>
                <span className="text-muted mono" style={{ fontSize: 10.5 }}>Pivot {signals.camarilla.pivot}</span>
              </div>
              <div className="grid-4 mono" style={{ fontSize: 11.5, textAlign: 'center' }}>
                <div style={{ padding: 6, borderRadius: 8, background: 'var(--red-soft)' }}>
                  <div className="text-muted" style={{ fontSize: 9.5 }}>H4 Breakout</div>
                  <strong className="text-red">{signals.camarilla.h4}</strong>
                </div>
                <div style={{ padding: 6, borderRadius: 8, background: 'var(--surface)' }}>
                  <div className="text-muted" style={{ fontSize: 9.5 }}>H3 ดัก Sell</div>
                  <strong className="text-red">{signals.camarilla.h3}</strong>
                </div>
                <div style={{ padding: 6, borderRadius: 8, background: 'var(--surface)' }}>
                  <div className="text-muted" style={{ fontSize: 9.5 }}>L3 ดัก Buy</div>
                  <strong className="text-green">{signals.camarilla.l3}</strong>
                </div>
                <div style={{ padding: 6, borderRadius: 8, background: 'var(--blue-soft)' }}>
                  <div className="text-muted" style={{ fontSize: 9.5 }}>L4 Breakdown</div>
                  <strong className="text-blue">{signals.camarilla.l4}</strong>
                </div>
              </div>
              <div className="text-muted" style={{ fontSize: 11.5 }}>{signals.camarilla.advice_th}</div>
            </div>
          )}
        </div>

        {/* Right: Official TradingView Technical Analysis Speedometer Gauge */}
        <div className="card stack-sm">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>TradingView Technical Gauge (OANDA:XAUUSD สด)</h2>
              <div className="text-muted" style={{ fontSize: 12 }}>เข็มวัดสัญญาณจริงจาก 26 อินดิเคเตอร์ของ TradingView (Oscillators + Moving Averages)</div>
            </div>
            <div className="wrap" style={{ gap: 4 }}>
              {(['5m', '15m', '1h', '4h', '1D'] as const).map((iv) => (
                <button key={iv} className={`pill ${tvInterval === iv ? 'active' : ''}`} style={{ padding: '3px 9px', fontSize: 11 }} onClick={() => setTvInterval(iv)}>
                  {iv}
                </button>
              ))}
            </div>
          </div>

          <div style={{ border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden', background: 'var(--surface-2)', minHeight: 380 }}>
            <TvTechnicalGauge symbol="OANDA:XAUUSD" interval={tvInterval} theme={theme} height={380} />
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* ROW 4: ACTIVE PLAYBOOK SPOTLIGHT + QUANT SUMMARY CARD     */}
      {/* ========================================================= */}
      <div className="grid-2">
        {activePb && (
          <div className="card stack-sm" style={{ borderColor: 'var(--gold)' }}>
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
              <div className="wrap" style={{ gap: 6 }}>
                <span className="tag tag-gold mono"><Layers size={12} /> ACTIVE v3.08 PLAYBOOK</span>
                <span className="tag tag-ai mono">{activePb.code}</span>
                <span className={`tag mono ${activePb.side === 'Buy' ? 'tag-green' : 'tag-red'}`}>{activePb.side.toUpperCase()} · {activePb.confirm_mode}</span>
              </div>
              <span className="mono text-gold" style={{ fontWeight: 800, fontSize: 12 }}>
                {pbLots} Lots (ทุน ${bal.toLocaleString()})
              </span>
            </div>
            <div style={{ fontWeight: 800, fontSize: 15 }}>{activePb.name_th}</div>
            <div className="text-muted" style={{ fontSize: 12 }}>{activePb.rationale_th}</div>
            <div className="grid-4 mono" style={{ fontSize: 11.5 }}>
              <div className="card-soft"><div className="text-muted" style={{ fontSize: 10 }}>Spot Zone</div><strong>{activePb.zone_low}–{activePb.zone_high}</strong></div>
              <div className="card-soft"><div className="text-muted" style={{ fontSize: 10 }}>SL</div><strong className="text-red">{activePb.sl}</strong></div>
              <div className="card-soft"><div className="text-muted" style={{ fontSize: 10 }}>TP1</div><strong className="text-green">{activePb.tp1}</strong></div>
              <div className="card-soft"><div className="text-muted" style={{ fontSize: 10 }}>TP2</div><strong className="text-green">{activePb.tp2}</strong></div>
            </div>
            {isAdmin ? (
              <div className="wrap" style={{ gap: 8 }}>
                <button className="btn btn-gold btn-sm" onClick={copyActivePlan}>
                  {copiedPipe ? 'คัดลอกแถว EA v3.08 แล้ว ✓' : 'คัดลอกแถว PLAN| เข้า EA v3.08'}
                </button>
                <button className="btn btn-sm" onClick={() => onNavigate('admin')}>
                  <ShieldCheck size={13} /> ไป Boss Admin &amp; ส่งเข้า Trading Bridge v3.08
                </button>
              </div>
            ) : (
              <div className="text-muted" style={{ fontSize: 11.5 }}>
                โซนอ้างอิงเพื่อการศึกษาตามโครงสร้างตลาด — บริหารความเสี่ยงก่อนตัดสินใจทุกครั้ง
              </div>
            )}
          </div>
        )}

        {quant && (
          <div className="card stack-sm">
            <div className="row-between">
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>สรุป Quant ทองคำแบบเข้าใจง่าย (Hurst · Z-Score · Volatility)</h3>
                <div className="text-muted" style={{ fontSize: 11.5 }}>คำนวณสดจากราคาจริง — แปลเป็นภาษาคนพร้อมวิธีใช้งาน</div>
              </div>
              <button className="pill active" onClick={() => onNavigate('mcp')}>
                เปิด Quant Lab เต็ม <ArrowRight size={12} />
              </button>
            </div>
            <div className="grid-3 mono" style={{ fontSize: 12 }}>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 10 }}>Hurst Exponent</div>
                <strong style={{ fontSize: 16 }} className={quant.hurst >= 0.56 ? 'text-green' : quant.hurst <= 0.44 ? 'text-blue' : 'text-gold'}>
                  H = {quant.hurst}
                </strong>
                <div className="text-muted" style={{ fontSize: 10 }}>{quant.hurst >= 0.56 ? 'เทรนด์ชัด' : quant.hurst <= 0.44 ? 'เด้งในกรอบ' : 'เปลี่ยนเฟส'}</div>
              </div>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 10 }}>Price Z-Score (20)</div>
                <strong style={{ fontSize: 16 }} className={Math.abs(quant.zscore20) >= 2 ? 'text-red' : 'text-green'}>
                  {quant.zscore20 >= 0 ? '+' : ''}{quant.zscore20}σ
                </strong>
                <div className="text-muted" style={{ fontSize: 10 }}>{Math.abs(quant.zscore20) >= 2 ? 'ยืดเกิน ห้ามไล่!' : 'ระยะปกติ'}</div>
              </div>
              <div className="card-soft">
                <div className="text-muted" style={{ fontSize: 10 }}>Vol Percentile</div>
                <strong style={{ fontSize: 16 }}>P{quant.vol_percentile}</strong>
                <div className="text-muted" style={{ fontSize: 10 }}>VaR ±${quant.var_95_1bar_usd}</div>
              </div>
            </div>
            <div className="card-soft" style={{ fontSize: 12.5 }}>
              <strong>คำแนะนำ Quant ตอนนี้:</strong> {quant.cards[0]?.how_to_trade_th} · {quant.cards[1]?.how_to_trade_th}
            </div>
          </div>
        )}
      </div>

      {/* Member Signature Tool: Live Thai Gold 96.5% World-to-Baht Converter */}
      <ThaiGoldConverter termData={termData} livePrice={livePrice} liveQuote={liveQuote} />
    </div>
  );
};
