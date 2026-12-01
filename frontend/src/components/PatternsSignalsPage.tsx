import React, { useMemo, useState } from 'react';
import {
  computeSignalIndicators,
  scanCandlestickPatterns,
  scanProInstitutionalPatterns,
  type CandlestickPatternItem,
} from '../goldQuantPatterns';

interface Props {
  termData: any;
  livePrice?: number;
  symbol: string;
  timeframe: string;
  onTimeframeChange: (tf: string) => void;
}

// Crisp mini SVG renderer for each of the 18 candlestick confirmation patterns
function CandleSchematicSvg({ id }: { id: string }) {
  const G = '#10b981';
  const R = '#ef4444';
  const W = '#94a3b8';

  const bar = (x: number, bodyTop: number, bodyH: number, wickTop: number, wickBot: number, col: string) => (
    <g key={`${x}-${bodyTop}`}>
      <line x1={x} y1={wickTop} x2={x} y2={wickBot} stroke={col} strokeWidth="2" strokeLinecap="round" />
      <rect x={x - 7} y={bodyTop} width="14" height={Math.max(3, bodyH)} rx="2.5" fill={col} />
    </g>
  );

  let els: React.ReactNode[] = [];
  if (id === 'bull_pinbar') {
    els = [bar(65, 22, 16, 18, 78, G)];
  } else if (id === 'bear_pinbar') {
    els = [bar(65, 56, 16, 14, 76, R)];
  } else if (id === 'bull_engulf') {
    els = [bar(50, 38, 22, 32, 66, R), bar(76, 22, 46, 16, 74, G)];
  } else if (id === 'bear_engulf') {
    els = [bar(50, 34, 22, 28, 62, G), bar(76, 20, 46, 14, 74, R)];
  } else if (id === 'morning_star') {
    els = [bar(38, 20, 38, 16, 62, R), bar(64, 58, 10, 52, 76, W), bar(90, 24, 36, 18, 64, G)];
  } else if (id === 'evening_star') {
    els = [bar(38, 34, 38, 30, 76, G), bar(64, 20, 10, 14, 36, W), bar(90, 32, 38, 26, 76, R)];
  } else if (id === 'dragonfly_doji') {
    els = [bar(65, 22, 4, 20, 78, G)];
  } else if (id === 'gravestone_doji') {
    els = [bar(65, 68, 4, 14, 74, R)];
  } else if (id === 'inside_bar') {
    els = [bar(50, 18, 54, 12, 78, G), bar(76, 34, 22, 28, 62, W)];
  } else if (id === 'fakey_bull') {
    els = [bar(38, 22, 44, 16, 70, G), bar(64, 34, 20, 28, 58, R), bar(90, 26, 32, 22, 82, G)];
  } else if (id === 'fakey_bear') {
    els = [bar(38, 24, 44, 18, 72, R), bar(64, 34, 20, 28, 60, G), bar(90, 32, 32, 10, 68, R)];
  } else if (id === 'tweezer_bottom') {
    els = [bar(50, 24, 42, 18, 74, R), bar(76, 30, 36, 22, 74, G)];
  } else if (id === 'tweezer_top') {
    els = [bar(50, 24, 42, 16, 72, G), bar(76, 24, 40, 16, 74, R)];
  } else if (id === 'bull_marubozu') {
    els = [bar(65, 16, 60, 14, 78, G)];
  } else if (id === 'bear_marubozu') {
    els = [bar(65, 16, 60, 14, 78, R)];
  } else if (id === 'piercing_line') {
    els = [bar(50, 18, 46, 14, 68, R), bar(76, 34, 38, 30, 76, G)];
  } else if (id === 'dark_cloud') {
    els = [bar(50, 26, 46, 22, 76, G), bar(76, 18, 38, 14, 60, R)];
  } else {
    els = [bar(38, 50, 24, 46, 76, G), bar(64, 34, 24, 30, 62, G), bar(90, 18, 24, 14, 46, G)];
  }

  return (
    <svg viewBox="0 0 130 90" style={{ width: '100%', height: 78, background: 'var(--surface-2)', borderRadius: 12 }}>
      <line x1="10" y1="45" x2="120" y2="45" stroke="var(--border-strong)" strokeDasharray="3 4" strokeWidth="1" />
      {els}
    </svg>
  );
}

// Schematic SVG for Classic + Institutional Pro Patterns
function PatternLineSvg({ nameEn, category }: { nameEn: string; category: string }) {
  const n = nameEn.toLowerCase();
  const isBull =
    n.includes('inverse') || n.includes('bottom') || n.includes('ascending') || n.includes('falling wedge') ||
    n.includes('bull') || n.includes('cup') || n.includes('spring') || n.includes('silver bullet') ||
    n.includes('gartley') || n.includes('bat');
  const col = isBull ? '#10b981' : category === 'bilateral' || category === 'smc_ict' ? '#7c6cf6' : '#ef4444';

  let path = 'M15,72 L40,36 L65,58 L95,20 L125,58 L150,36 L172,72';
  let guide = 'M25,60 L175,60';
  let arrow = 'M162,60 L188,80';

  if (n.includes('silver bullet') || n.includes('breaker')) {
    path = 'M16,74 L48,66 L70,22 L98,46 L124,42 L162,18';
    guide = 'M68,42 L152,42 M68,54 L152,54';
    arrow = 'M158,20 L188,12';
  } else if (n.includes('judas') || n.includes('turtle') || n.includes('spring')) {
    path = 'M16,52 L54,52 L74,78 L98,44 L132,30 L164,18';
    guide = 'M16,60 L175,60';
    arrow = 'M160,20 L188,12';
  } else if (n.includes('utad')) {
    path = 'M16,46 L54,46 L78,16 L102,52 L134,68 L166,78';
    guide = 'M16,36 L175,36';
    arrow = 'M162,76 L188,86';
  } else if (n.includes('quasimodo') || n.includes('qm')) {
    path = 'M14,68 L42,34 L66,56 L96,16 L124,74 L148,34 L172,72';
    guide = 'M36,34 L174,34';
    arrow = 'M168,70 L188,86';
  } else if (n.includes('gartley') || n.includes('bat')) {
    path = 'M14,76 L56,18 L86,52 L116,28 L148,68';
    guide = 'M14,76 L148,68 M56,18 L116,28';
    arrow = 'M148,68 L186,20';
  } else if (n.includes('power of 3')) {
    path = 'M14,50 L56,48 L78,76 L114,34 L164,16';
    guide = 'M14,44 L64,44 M14,58 L64,58';
    arrow = 'M160,18 L188,12';
  } else if (n.includes('double bottom') || n.includes('inverse head')) {
    path = 'M18,22 L52,76 L94,38 L134,76 L165,32';
    guide = 'M42,38 L175,38';
    arrow = 'M160,38 L186,14';
  } else if (n.includes('double top')) {
    path = 'M18,78 L52,24 L94,62 L134,24 L165,68';
    guide = 'M42,62 L175,62';
    arrow = 'M160,62 L186,84';
  } else if (n.includes('flag') || n.includes('channel')) {
    const bull = n.includes('bull') || n.includes('ascending');
    path = bull ? 'M20,82 L58,24 L82,42 L106,28 L130,48 L156,34' : 'M20,18 L58,76 L82,58 L106,72 L130,52 L156,66';
    guide = bull ? 'M54,22 L160,34 M54,44 L160,56' : 'M54,56 L160,44 M54,78 L160,66';
    arrow = bull ? 'M156,34 L188,14' : 'M156,66 L188,86';
  }

  return (
    <svg viewBox="0 0 205 94" style={{ width: '100%', height: 86, background: 'var(--surface-2)', borderRadius: 12 }}>
      <path d={guide} fill="none" stroke="#94a3b8" strokeWidth="1.4" strokeDasharray="4 4" />
      <path d={path} fill="none" stroke="var(--fg)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d={arrow} fill="none" stroke={col} strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

export const PatternsSignalsPage: React.FC<Props> = ({
  termData,
  livePrice,
  symbol,
  timeframe,
  onTimeframeChange,
}) => {
  const [subtab, setSubtab] = useState<'candles' | 'signals' | 'patterns'>('candles');
  const [candleFilter, setCandleFilter] = useState<'all' | 'live' | 'BULLISH' | 'BEARISH'>('all');
  const [patFilter, setPatFilter] = useState<'all' | 'live' | 'pro' | 'reversal' | 'continuation' | 'bilateral'>('all');

  const candles = termData?.market?.candles || [];
  const spotNow = Number(livePrice || termData?.market?.price || 0);

  const candlePatterns = useMemo(() => scanCandlestickPatterns(candles), [candles]);
  const liveCandleHits = candlePatterns.filter((c) => c.detected_now);
  const signals = useMemo(() => computeSignalIndicators(candles), [candles]);

  const proPatterns = useMemo(
    () => scanProInstitutionalPatterns(candles, termData?.smc, termData?.oi_gex, termData?.asia_range, timeframe),
    [candles, termData?.smc, termData?.oi_gex, termData?.asia_range, timeframe]
  );

  const classicPatterns = (termData?.smc?.patterns?.items || []) as any[];
  const all35Patterns = useMemo(() => [...proPatterns, ...classicPatterns], [proPatterns, classicPatterns]);
  const live35Hits = all35Patterns.filter((p) => p.detected_now);

  const filteredCandles = candlePatterns.filter((c: CandlestickPatternItem) => {
    if (candleFilter === 'live') return c.detected_now;
    if (candleFilter === 'BULLISH') return c.bias === 'BULLISH';
    if (candleFilter === 'BEARISH') return c.bias === 'BEARISH';
    return true;
  });

  const filteredPatterns = all35Patterns.filter((p: any) => {
    if (patFilter === 'live') return p.detected_now;
    if (patFilter === 'pro') return p.category === 'smc_ict' || p.category === 'harmonic' || p.category === 'wyckoff';
    if (patFilter === 'reversal') return p.category === 'reversal';
    if (patFilter === 'continuation') return p.category === 'continuation';
    if (patFilter === 'bilateral') return p.category === 'bilateral';
    return true;
  });

  if (!termData) {
    return <div className="card text-muted">กำลังสแกนแท่งเทียนคอนเฟิร์มและรูปแบบกราฟสด...</div>;
  }

  return (
    <div className="stack-md">
      {/* Header + Timeframe Bar */}
      <div className="card-tint row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
            ศูนย์สแกนสัญญาณ, แท่งเทียนคอนเฟิร์ม (18 แบบ) &amp; รูปแบบกราฟ (35 แบบ)
          </h1>
          <p className="text-muted" style={{ margin: '2px 0 0', fontSize: 12.5 }}>
            สแกนสดบน {symbol} · {timeframe} (Spot {spotNow.toFixed(2)}) — รวม Price Action, SMC/ICT, Wyckoff, Harmonic, Divergence, Supertrend &amp; Camarilla Pivots
          </p>
        </div>

        <div className="wrap" style={{ gap: 6 }}>
          {['M1', 'M5', 'M15', 'H1', 'H4'].map((tf) => (
            <button key={tf} className={`pill ${timeframe === tf ? 'active' : ''}`} onClick={() => onTimeframeChange(tf)}>
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* Subtabs */}
      <div className="subtab-bar">
        <button className={`subtab-btn ${subtab === 'candles' ? 'active' : ''}`} onClick={() => setSubtab('candles')}>
          แท่งเทียนคอนเฟิร์ม 18 แบบ ({liveCandleHits.length} เจอสด!)
        </button>
        <button className={`subtab-btn ${subtab === 'signals' ? 'active' : ''}`} onClick={() => setSubtab('signals')}>
          สัญญาณชี้วัด · Divergence · Camarilla · Fib
        </button>
        <button className={`subtab-btn ${subtab === 'patterns' ? 'active' : ''}`} onClick={() => setSubtab('patterns')}>
          รูปแบบกราฟ 35 แบบ ({live35Hits.length} เจอสด!)
        </button>
      </div>

      {/* ========================================================= */}
      {/* SUBTAB 1: 18 CANDLESTICK CONFIRMATION PATTERNS            */}
      {/* ========================================================= */}
      {subtab === 'candles' && (
        <div className="stack-md">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="wrap">
              {[
                { id: 'all', l: `ทั้งหมด (${candlePatterns.length})` },
                { id: 'live', l: `เจอสด 6 แท่งล่าสุด (${liveCandleHits.length})` },
                { id: 'BULLISH', l: 'ฝั่ง Buy / กลับตัวขึ้น' },
                { id: 'BEARISH', l: 'ฝั่ง Sell / กลับตัวลง' },
              ].map((f) => (
                <button key={f.id} className={`pill ${candleFilter === f.id ? 'active' : ''}`} onClick={() => setCandleFilter(f.id as any)}>
                  {f.l}
                </button>
              ))}
            </div>
            <span className="text-muted" style={{ fontSize: 12 }}>
              กฎทองคำ: แท่งเทียนคอนเฟิร์มจะแม่นสุดเมื่อเกิดตรงโซน CME OI Wall, FVG หรือ Sweep สภาพคล่องเท่านั้น
            </span>
          </div>

          <div className="grid-3">
            {filteredCandles.map((c) => (
              <div
                key={c.id}
                className="card stack-sm"
                style={{
                  borderColor: c.detected_now ? (c.bias === 'BULLISH' ? 'var(--green)' : c.bias === 'BEARISH' ? 'var(--red)' : 'var(--gold)') : 'var(--border)',
                  borderWidth: c.detected_now ? 2 : 1,
                }}
              >
                <div className="row-between">
                  <span className={`tag ${c.bias === 'BULLISH' ? 'tag-green' : c.bias === 'BEARISH' ? 'tag-red' : 'tag-gold'}`}>
                    {c.bias === 'BULLISH' ? '▲ ฝั่งซื้อ (BUY)' : c.bias === 'BEARISH' ? '▼ ฝั่งขาย (SELL)' : '◆ รอเบรก 2 ทาง'}
                  </span>
                  {c.detected_now ? (
                    <span className="tag mono" style={{ background: '#10b981', color: '#fff', fontSize: 10.5 }}>
                      ● เจอสด {c.bars_ago === 0 ? 'แท่งนี้' : `${c.bars_ago} แท่งก่อน`} @ {c.detected_price}
                    </span>
                  ) : (
                    <span className="tag tag-muted mono">{c.candles_count} แท่ง · {'★'.repeat(c.strength)}</span>
                  )}
                </div>

                <CandleSchematicSvg id={c.id} />

                <div>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>{c.name_th}</div>
                  <div className="text-muted mono" style={{ fontSize: 11 }}>{c.name_en}</div>
                </div>

                <div className="card-soft stack-sm" style={{ gap: 4, fontSize: 11.5 }}>
                  <div><strong className="text-gold">วิธีคอนเฟิร์ม:</strong> {c.confirmation_rule_th}</div>
                  <div><strong className="text-red">จุดวาง SL:</strong> {c.sl_rule_th}</div>
                  <div className="text-muted"><strong>จุดใช้แม่นสุด:</strong> {c.when_best_th}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUBTAB 2: LIVE TECHNICAL SIGNALS · DIVERGENCE · CAMARILLA */}
      {/* ========================================================= */}
      {subtab === 'signals' && signals && (
        <div className="stack-md">
          {/* Composite Signal Verdict */}
          <div className="card-tint row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div className="wrap" style={{ gap: 8 }}>
                <span className={`tag mono ${signals.composite_signal.verdict.includes('BUY') ? 'tag-green' : signals.composite_signal.verdict.includes('SELL') ? 'tag-red' : 'tag-gold'}`} style={{ fontSize: 13 }}>
                  สรุปสัญญาณรวม: {signals.composite_signal.verdict}
                </span>
                <span className="tag tag-muted mono">
                  Bull {signals.composite_signal.bull_count} vs Bear {signals.composite_signal.bear_count}
                </span>
              </div>
              <div className="text-muted" style={{ fontSize: 12.5, marginTop: 4 }}>
                คำนวณสดจาก Supertrend (10,3), RSI Regular/Hidden Divergence, Bollinger-Keltner Squeeze, EMA 9/21/50/200 Ribbon และ Pivot Structure
              </div>
            </div>
            <div className="mono" style={{ fontSize: 18, fontWeight: 800 }}>
              {symbol} {spotNow.toFixed(2)} ({timeframe})
            </div>
          </div>

          <div className="grid-2">
            {/* Divergence & Momentum Signals */}
            <div className="card stack-sm">
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>สัญญาณโมเมนตัม &amp; Divergence สด</h2>
              <div className="card-soft stack-sm" style={{ borderLeft: `4px solid ${signals.divergence.type.includes('BULL') ? 'var(--green)' : signals.divergence.type.includes('BEAR') ? 'var(--red)' : 'var(--border-strong)'}` }}>
                <div className="row-between">
                  <strong>1. RSI (14) Regular &amp; Hidden Divergence</strong>
                  <span className={`tag mono ${signals.divergence.type.includes('BULL') ? 'tag-green' : signals.divergence.type.includes('BEAR') ? 'tag-red' : 'tag-muted'}`}>
                    {signals.divergence.type}
                  </span>
                </div>
                <div style={{ fontSize: 12.5 }}>{signals.divergence.summary_th}</div>
              </div>

              <div className="card-soft stack-sm" style={{ borderLeft: `4px solid ${signals.supertrend.trend === 'BULLISH' ? 'var(--green)' : 'var(--red)'}` }}>
                <div className="row-between">
                  <strong>2. Supertrend (ATR 10, Mult 3.0)</strong>
                  <span className={`tag mono ${signals.supertrend.trend === 'BULLISH' ? 'tag-green' : 'tag-red'}`}>
                    {signals.supertrend.trend} · {signals.supertrend.level}
                  </span>
                </div>
                <div style={{ fontSize: 12.5 }}>{signals.supertrend.advice_th}</div>
              </div>

              <div className="card-soft stack-sm" style={{ borderLeft: `4px solid ${signals.squeeze.is_squeeze ? 'var(--gold)' : 'var(--blue)'}` }}>
                <div className="row-between">
                  <strong>3. TTM Bollinger-Keltner Squeeze Detector</strong>
                  <span className={`tag mono ${signals.squeeze.is_squeeze ? 'tag-gold' : 'tag-muted'}`}>
                    {signals.squeeze.is_squeeze ? '⚡ SQUEEZE ON' : 'EXPANSION'}
                  </span>
                </div>
                <div style={{ fontSize: 12.5 }}>{signals.squeeze.status_th}</div>
              </div>

              <div className="card-soft stack-sm">
                <div className="row-between">
                  <strong>4. Stochastic RSI (14) &amp; EMA Ribbon (9/21/50/200)</strong>
                  <span className="tag tag-ai mono">Stoch {signals.stoch_rsi.k}</span>
                </div>
                <div style={{ fontSize: 12 }}>{signals.stoch_rsi.advice_th}</div>
                <div className="grid-4 mono" style={{ fontSize: 11, textAlign: 'center', marginTop: 4 }}>
                  <div className="card" style={{ padding: 6 }}><div className="text-muted">EMA 9</div><strong>{signals.ema_ribbon.ema9}</strong></div>
                  <div className="card" style={{ padding: 6 }}><div className="text-muted">EMA 21</div><strong>{signals.ema_ribbon.ema21}</strong></div>
                  <div className="card" style={{ padding: 6 }}><div className="text-muted">EMA 50</div><strong>{signals.ema_ribbon.ema50}</strong></div>
                  <div className="card" style={{ padding: 6 }}><div className="text-muted">EMA 200</div><strong>{signals.ema_ribbon.ema200}</strong></div>
                </div>
              </div>
            </div>

            {/* Camarilla Pivots + Classic Pivots + Auto Fibonacci */}
            <div className="card stack-sm">
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Camarilla Pivots, Classic Pivots &amp; Auto Fibonacci</h2>
              <div className="card-soft stack-sm">
                <strong style={{ fontSize: 13 }}>Camarilla Pivots (สูตรเทรดทองรายวันของโต๊ะ Floor Trader ต่างประเทศ)</strong>
                <div className="grid-5 mono" style={{ fontSize: 11.5, textAlign: 'center' }}>
                  <div style={{ padding: 6, borderRadius: 8, background: 'var(--red-soft)' }}><div className="text-muted">H4 Break</div><strong className="text-red">{signals.camarilla.h4}</strong></div>
                  <div style={{ padding: 6, borderRadius: 8, background: 'var(--surface)' }}><div className="text-muted">H3 Sell</div><strong className="text-red">{signals.camarilla.h3}</strong></div>
                  <div style={{ padding: 6, borderRadius: 8, background: 'var(--gold-soft)' }}><div className="text-muted">Pivot</div><strong className="text-gold">{signals.camarilla.pivot}</strong></div>
                  <div style={{ padding: 6, borderRadius: 8, background: 'var(--surface)' }}><div className="text-muted">L3 Buy</div><strong className="text-green">{signals.camarilla.l3}</strong></div>
                  <div style={{ padding: 6, borderRadius: 8, background: 'var(--blue-soft)' }}><div className="text-muted">L4 Break</div><strong className="text-blue">{signals.camarilla.l4}</strong></div>
                </div>
                <div className="text-muted" style={{ fontSize: 12 }}>{signals.camarilla.advice_th}</div>
              </div>

              <div className="card-soft stack-sm">
                <strong style={{ fontSize: 13 }}>Classic Floor Pivots (R2 · R1 · P · S1 · S2)</strong>
                <div className="grid-5 mono" style={{ fontSize: 11.5, textAlign: 'center' }}>
                  <div><div className="text-muted">R2</div><strong className="text-red">{signals.camarilla.r2}</strong></div>
                  <div><div className="text-muted">R1</div><strong className="text-red">{signals.camarilla.r1}</strong></div>
                  <div><div className="text-muted">P</div><strong className="text-gold">{signals.camarilla.pivot}</strong></div>
                  <div><div className="text-muted">S1</div><strong className="text-green">{signals.camarilla.s1}</strong></div>
                  <div><div className="text-muted">S2</div><strong className="text-green">{signals.camarilla.s2}</strong></div>
                </div>
              </div>

              <div className="card-soft stack-sm">
                <div className="row-between">
                  <strong style={{ fontSize: 13 }}>Auto Swing Fibonacci Retracement (48 แท่งล่าสุด)</strong>
                  <span className="tag tag-ai mono">Swing {signals.auto_fib.swing_low} → {signals.auto_fib.swing_high} ({signals.auto_fib.direction})</span>
                </div>
                <div className="grid-5 mono" style={{ fontSize: 11.5, textAlign: 'center' }}>
                  <div className="card" style={{ padding: 6 }}><div className="text-muted">23.6%</div><strong>{signals.auto_fib.f236}</strong></div>
                  <div className="card" style={{ padding: 6 }}><div className="text-muted">38.2%</div><strong>{signals.auto_fib.f382}</strong></div>
                  <div className="card" style={{ padding: 6, borderColor: 'var(--gold)' }}><div className="text-gold">50.0%</div><strong>{signals.auto_fib.f500}</strong></div>
                  <div className="card" style={{ padding: 6, borderColor: 'var(--green)' }}><div className="text-green">61.8% OTE</div><strong>{signals.auto_fib.f618}</strong></div>
                  <div className="card" style={{ padding: 6, borderColor: 'var(--ai-accent)' }}><div style={{ color: 'var(--ai-accent)' }}>78.6%</div><strong>{signals.auto_fib.f786}</strong></div>
                </div>
                <div className="text-muted" style={{ fontSize: 11.5 }}>
                  โซนทองคำ ICT Optimal Trade Entry (OTE) อยู่ระหว่าง <strong>61.8% ({signals.auto_fib.f618}) – 78.6% ({signals.auto_fib.f786})</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUBTAB 3: 35 CHART + SMC / ICT / WYCKOFF / HARMONIC PATTERNS */}
      {/* ========================================================= */}
      {subtab === 'patterns' && (
        <div className="stack-md">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="wrap">
              {[
                { id: 'all', l: `ทั้งหมด (${all35Patterns.length})` },
                { id: 'live', l: `เจอตอนนี้ (${live35Hits.length})` },
                { id: 'pro', l: 'SMC · ICT · Wyckoff · Harmonic (10)' },
                { id: 'reversal', l: 'กลับตัว (คลาสสิก)' },
                { id: 'continuation', l: 'ไปต่อ (คลาสสิก)' },
                { id: 'bilateral', l: 'สองทาง' },
              ].map((f) => (
                <button key={f.id} className={`pill ${patFilter === f.id ? 'active' : ''}`} onClick={() => setPatFilter(f.id as any)}>
                  {f.l}
                </button>
              ))}
            </div>
          </div>

          <div className="grid-4">
            {filteredPatterns.map((p: any) => {
              const isPro = p.category === 'smc_ict' || p.category === 'harmonic' || p.category === 'wyckoff';
              return (
                <div
                  key={`${p.id}-${p.name_en}`}
                  className="card stack-sm"
                  style={{
                    padding: 13,
                    position: 'relative',
                    borderColor: p.detected_now ? 'var(--green)' : isPro ? 'var(--ai-accent)' : 'var(--border)',
                    borderWidth: p.detected_now ? 2 : 1,
                  }}
                >
                  {p.detected_now && (
                    <span className="tag" style={{ position: 'absolute', top: 8, right: 8, background: '#10b981', color: '#fff', fontSize: 10 }}>
                      ● เจอสด {p.detected_tf}
                    </span>
                  )}

                  <PatternLineSvg nameEn={p.name_en} category={p.category} />

                  <div>
                    <div style={{ fontWeight: 800, fontSize: 13.5 }}>{p.id}. {p.name_th}</div>
                    <div className="text-muted mono" style={{ fontSize: 11 }}>{p.name_en}</div>
                  </div>

                  <div className="wrap" style={{ gap: 4 }}>
                    <span className={`tag ${isPro ? 'tag-ai' : p.category === 'reversal' ? 'tag-red' : p.category === 'continuation' ? 'tag-green' : 'tag-gold'}`}>
                      {p.category === 'smc_ict' ? 'SMC / ICT' : p.category === 'wyckoff' ? 'Wyckoff' : p.category === 'harmonic' ? 'Harmonic' : p.category === 'reversal' ? 'กลับตัว' : p.category === 'continuation' ? 'ไปต่อ' : 'สองทาง'}
                    </span>
                  </div>

                  <div className="text-muted" style={{ fontSize: 11.5 }}>
                    <strong style={{ color: 'var(--fg)' }}>เงื่อนไข TLaB:</strong> {p.filter_rule}
                  </div>
                  {p.how_to_trade_th && (
                    <div className="card-soft" style={{ fontSize: 11, padding: '6px 8px' }}>
                      <strong className="text-gold">วิธีเทรด:</strong> {p.how_to_trade_th}
                    </div>
                  )}

                  <div className="stack-sm" style={{ gap: 4, marginTop: 'auto' }}>
                    <div className="row-between mono" style={{ fontSize: 11 }}>
                      <span className="text-muted">ดิบ {p.raw_1r_winrate}%</span>
                      <strong className="text-green">TLaB {p.tlab_filtered_winrate}% (+{p.expected_value_r}R)</strong>
                    </div>
                    <div className="track">
                      <div className="fill" style={{ width: `${p.tlab_filtered_winrate}%`, background: '#10b981' }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
