import React, { useState } from 'react';
import { AlertTriangle, BookOpen, ChevronDown, ChevronUp, ExternalLink, Layers, ShieldAlert } from 'lucide-react';

interface Props {
  morningIntel: any;
}

export const MorningBriefCard: React.FC<Props> = ({ morningIntel }) => {
  const [showFullEditorial, setShowFullEditorial] = useState(false);

  if (!morningIntel) return null;

  const hasBrief = Boolean(morningIntel.has_morning_brief);
  const cot = morningIntel.cftc_cot_morning;
  const xd = morningIntel.xaudaily;
  const keyLevels = morningIntel.key_levels || {};
  const switches = morningIntel.switches || [];
  const noTrade = morningIntel.no_trade_windows || [];
  const bearPct = Number(morningIntel.bear_pct ?? 50);
  const bullPct = Number(morningIntel.bull_pct ?? 50);

  return (
    <div className="card stack-md" style={{ borderColor: 'var(--gold)' }}>
      {/* Header */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div className="wrap" style={{ gap: 6, marginBottom: 4 }}>
            <span className="tag tag-gold mono">BOSS MORNING DESK · REAL DATA</span>
            {morningIntel.market_regime && <span className="tag tag-ai mono">{morningIntel.market_regime}</span>}
            {morningIntel.plan_mode && <span className="tag tag-muted mono">{morningIntel.plan_mode}</span>}
            {morningIntel.generated_at_ict && (
              <span className="text-muted mono" style={{ fontSize: 11 }}>
                อัปเดต {morningIntel.generated_at_ict} น.
              </span>
            )}
          </div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
            {hasBrief ? morningIntel.headline_hook : 'สรุปปัจจัยทองคำสถาบันประจำวัน (Real Institutional Desk)'}
          </h2>
        </div>

        {hasBrief && (
          <div className="card-soft mono" style={{ minWidth: 210, padding: '8px 12px' }}>
            <div className="row-between" style={{ fontSize: 11, marginBottom: 4 }}>
              <span className="text-green" style={{ fontWeight: 700 }}>BULL {bullPct}%</span>
              <span className="text-red" style={{ fontWeight: 700 }}>BEAR {bearPct}%</span>
            </div>
            <div style={{ display: 'flex', height: 7, borderRadius: 99, overflow: 'hidden', background: 'var(--border)' }}>
              <div style={{ width: `${bullPct}%`, background: 'var(--green)' }} />
              <div style={{ width: `${bearPct}%`, background: 'var(--red)' }} />
            </div>
          </div>
        )}
      </div>

      {/* Daily Bias & Thai Gold Morning */}
      {hasBrief && morningIntel.daily_bias && (
        <div className="card-soft stack-sm" style={{ gap: 6, fontSize: 12.5 }}>
          <div>
            <strong>ภาพรวมทิศทางรอบเช้า:</strong> {morningIntel.daily_bias}
          </div>
          {morningIntel.thai_gold_morning && (
            <div className="text-muted" style={{ fontSize: 12 }}>
              <strong>ทองคำแท่งไทย 96.5% รอบเช้า:</strong> {morningIntel.thai_gold_morning}
            </div>
          )}
        </div>
      )}

      {/* Real H1 Morning Plan + Switches + Key Levels */}
      {hasBrief && (
        <div className="grid-2">
          <div className="card-soft stack-sm" style={{ borderLeft: '3px solid var(--red)' }}>
            <div className="row-between">
              <strong style={{ fontSize: 13 }}>แผนหลักฝั่ง Sell (H1 Morning Plan)</strong>
              <span className="tag tag-red mono">PRIMARY</span>
            </div>
            <div className="mono" style={{ fontSize: 12.5, fontWeight: 700 }}>{morningIntel.sell_setup || '—'}</div>
            <div style={{ fontSize: 12 }} className="text-muted">
              <strong>ฝั่ง Buy:</strong> {morningIntel.buy_setup || '—'}
            </div>
            {switches.length > 0 && (
              <div className="stack-sm" style={{ gap: 4, marginTop: 4 }}>
                <strong style={{ fontSize: 11.5 }}>เงื่อนไข Breakout Switch (เปลี่ยนหน้าเมื่อ H1 ปิดเต็มแท่ง):</strong>
                {switches.map((sw: any, idx: number) => (
                  <div key={idx} className="mono text-muted" style={{ fontSize: 11 }}>
                    • {sw.condition === 'H1_CLOSE_ABOVE' ? 'H1 ปิดเหนือ' : 'H1 ปิดต่ำกว่า'} ${sw.trigger} →{' '}
                    <strong className={sw.newSide === 'Buy' ? 'text-green' : 'text-red'}>{sw.newSide}</strong> โซน ${sw.zoneLow}–${sw.zoneHigh} | SL ${sw.sl} | TP {(sw.tps || []).map((t: number) => `$${t}`).join(' / ')}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card-soft stack-sm">
            <div className="row-between">
              <strong style={{ fontSize: 13 }}><Layers size={13} /> แนวรับ-แนวต้านจริง &amp; ช่วงห้ามเทรด</strong>
              {morningIntel.spot_ref && <span className="text-muted mono" style={{ fontSize: 11 }}>Spot รอบเช้า ${morningIntel.spot_ref}</span>}
            </div>
            <div className="mono" style={{ fontSize: 11.5 }}>
              <div>
                <span className="text-red" style={{ fontWeight: 700 }}>แนวต้าน:</span>{' '}
                {(keyLevels.resistance || []).map((x: number) => `$${x}`).join(' · ') || '—'}
              </div>
              <div>
                <span className="text-gold" style={{ fontWeight: 700 }}>Pivot กลางวัน:</span>{' '}
                {keyLevels.pivot ? `$${keyLevels.pivot}` : '—'}
              </div>
              <div>
                <span className="text-green" style={{ fontWeight: 700 }}>แนวรับ:</span>{' '}
                {(keyLevels.support || []).map((x: number) => `$${x}`).join(' · ') || '—'}
              </div>
            </div>
            {noTrade.length > 0 && (
              <div className="card-soft" style={{ padding: '6px 9px', borderColor: 'var(--red)', fontSize: 11.5 }}>
                <strong className="text-red"><ShieldAlert size={12} /> ช่วงงดเข้าไม้ใหม่ (No-Trade Windows):</strong>
                {noTrade.map((w: string, i: number) => (
                  <div key={i} className="text-muted">• {w}</div>
                ))}
              </div>
            )}
            {morningIntel.trader_trap && (
              <div style={{ fontSize: 11.5, color: 'var(--gold)' }}>
                <AlertTriangle size={12} /> <strong>กับดักที่ต้องระวัง:</strong> <span className="text-muted">{morningIntel.trader_trap}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Real Institutional Data Pillars: CFTC COT + SPDR + XAU Daily */}
      <div className="grid-3">
        {cot?.latest && (
          <div className="card-soft stack-sm" style={{ gap: 4 }}>
            <div className="row-between">
              <strong style={{ fontSize: 12.5 }}>CFTC COT กองทุนจริง</strong>
              <span className="tag tag-green mono" style={{ fontSize: 9.5 }}>CFTC {cot.latest.date}</span>
            </div>
            <div className="mono" style={{ fontSize: 15, fontWeight: 800 }}>
              Net Long {Number(cot.latest.net).toLocaleString()} <span className="text-muted" style={{ fontSize: 11 }}>({cot.latest.netTonnes} ตัน)</span>
            </div>
            <div className="text-muted mono" style={{ fontSize: 11 }}>
              WoW {cot.latest.wowChange >= 0 ? `+${cot.latest.wowChange}` : cot.latest.wowChange} · จากพีค ส.ค. {cot.pctFromPeak}%
            </div>
            <div className="text-muted" style={{ fontSize: 11 }}>
              ฝั่ง Short พุ่งแตะ <strong className="text-red">{Number(cot.latest.short).toLocaleString()}</strong> สัญญา ({cot.shortLowRef?.multipleNow}× จากฐาน ก.ย.)
            </div>
          </div>
        )}

        <div className="card-soft stack-sm" style={{ gap: 4 }}>
          <div className="row-between">
            <strong style={{ fontSize: 12.5 }}>SPDR Gold Trust &amp; ปัจจัยหลัก</strong>
            <span className="tag tag-green mono" style={{ fontSize: 9.5 }}>REAL HOLDINGS</span>
          </div>
          <div className="mono" style={{ fontSize: 15, fontWeight: 800 }}>
            {morningIntel.spdr_tonnes ? `${Number(morningIntel.spdr_tonnes).toLocaleString()} ตัน` : '—'}
          </div>
          <div className="text-muted" style={{ fontSize: 11 }}>
            {morningIntel.upcoming_catalyst ? morningIntel.upcoming_catalyst.slice(0, 170) : 'ติดตามตัวเลขเศรษฐกิจสหรัฐฯ ตามปฏิทิน'}
          </div>
        </div>

        {xd?.highlights && xd.highlights.length > 0 && (
          <div className="card-soft stack-sm" style={{ gap: 4 }}>
            <div className="row-between">
              <strong style={{ fontSize: 12.5 }}>XAU Daily Macro &amp; เซี่ยงไฮ้</strong>
              <a
                href={xd.attribution_url || 'https://xaudaily.com/'}
                target="_blank"
                rel="noreferrer"
                className="tag tag-muted mono"
                style={{ fontSize: 9.5, textDecoration: 'none' }}
              >
                xaudaily.com <ExternalLink size={9} />
              </a>
            </div>
            <div className="stack-sm" style={{ gap: 2, fontSize: 11 }}>
              {xd.highlights.slice(0, 6).map((h: any, idx: number) => (
                <div key={idx} className="row-between mono">
                  <span className="text-muted">{h.label}</span>
                  <strong>{h.value}</strong>
                </div>
              ))}
            </div>
            <div className="text-muted" style={{ fontSize: 10 }}>
              Source:{' '}
              <a href={xd.attribution_url || 'https://xaudaily.com/'} target="_blank" rel="noreferrer" style={{ color: 'var(--gold)' }}>
                Gold Data Reading · XAU Daily
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Expandable Full Morning Editorial */}
      {morningIntel.post_content && (
        <div>
          <button className="pill" onClick={() => setShowFullEditorial((v) => !v)}>
            <BookOpen size={13} />
            {showFullEditorial ? 'ซ่อนบทวิเคราะห์ฉบับเต็มรอบเช้า' : 'อ่านบทวิเคราะห์ทองคำฉบับเต็มรอบเช้า (Boss Voice)'}
            {showFullEditorial ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          {showFullEditorial && (
            <div className="card-soft" style={{ marginTop: 10, whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.7 }}>
              {morningIntel.post_content}
              {morningIntel.source_line && (
                <div className="text-muted" style={{ marginTop: 10, fontSize: 11 }}>
                  แหล่งข้อมูลอ้างอิง: {morningIntel.source_line}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
