import React, { useState } from 'react';
import { BookOpen, CheckCircle2, ChevronDown, ChevronUp, Compass, Flame, ShieldAlert, Sparkles } from 'lucide-react';
import { useFeed, type LiquidityPayload } from '../v7/data';
import type { GoldFlowState } from './lib/goldFlow';

interface Props {
  livePrice?: number;
  goldFlow?: GoldFlowState;
  onOpenChecklist?: () => void;
}

function fmtCompactSignedUsd(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const sign = v > 0 ? '+' : v < 0 ? '−' : '';
  const abs = Math.abs(v);
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${Math.round(abs / 1e3)}K`;
  return `${sign}$${Math.round(abs)}`;
}

export const WhereIfLiveRadar: React.FC<Props> = ({ livePrice, goldFlow, onOpenChecklist }) => {
  const { data: liq } = useFeed<LiquidityPayload>('liquidity_map.json', 60_000);
  const [showGuide, setShowGuide] = useState(false);

  const flow = goldFlow?.data;
  const spot = Number(livePrice) > 0 ? Number(livePrice) : flow?.consensus?.price || liq?.spot || 0;

  const zones = liq?.zones || [];
  const reversals = zones.filter((z) => z.kind === 'reversal');
  const upperWall = reversals
    .filter((z) => z.mid >= spot)
    .sort((a, b) => a.mid - b.mid)[0] || reversals.sort((a, b) => b.mid - a.mid)[0];
  const lowerWall = reversals
    .filter((z) => z.mid <= spot)
    .sort((a, b) => b.mid - a.mid)[0] || reversals.sort((a, b) => a.mid - b.mid)[0];
  const pivot = zones.find((z) => z.kind === 'pivot');

  const abovePivot = pivot && spot > 0 ? spot >= pivot.mid : null;
  const cvd = flow?.cvd_profile;
  const cvd1h = cvd?.cvd_1h_usd ?? null;
  const buyPct = flow?.taker_flow?.buy_pct ?? 50;
  const sellPct = flow?.taker_flow?.sell_pct ?? 50;
  const regimeCode = flow?.flow_regime?.code || 'balanced';

  const cvdPos = cvd1h !== null && cvd1h > 500_000;
  const cvdNeg = cvd1h !== null && cvd1h < -500_000;
  const buyFlowStrong = cvdPos || (cvd1h === null && buyPct >= 53) || (!cvdNeg && buyPct >= 55);
  const sellFlowStrong = cvdNeg || (cvd1h === null && sellPct >= 53) || (!cvdPos && sellPct >= 55);
  const mixedFlow = (cvdNeg && buyPct >= 53) || (cvdPos && sellPct >= 53);

  let verdictTone: 'green' | 'red' | 'gold' = 'gold';
  let verdictTitle = 'แรงซื้อ–ขายยังสมดุล · รอราคาเข้าโซนกำแพงก่อนค่อยตัดสินใจ';
  let verdictDetail = 'ยังไม่เห็นแรงเคาะนำชัดเจนฝั่งใดฝั่งหนึ่ง ให้รอราคาแตะโซนจุดกลับตัวสถาบันหรือขอบ Value Area แล้วค่อยเช็ก CVD + แท่งปิดยืนยัน';

  if (mixedFlow) {
    verdictTone = 'gold';
    verdictTitle = 'สัญญาณแรงเงินยังสวนทาง · รอ CVD และแรงเคาะชี้ทางเดียวกัน';
    verdictDetail = 'แรงเคาะระยะสั้นกับ CVD 1 ชม. ยังขัดแย้งกัน ให้ดูฟองวอลุ่มบนกราฟสดด้านล่าง รอจนทั้ง CVD และแท่งปิดยืนยันตรงกันก่อนค่อยเข้าออเดอร์';
  } else if (buyFlowStrong && abovePivot !== false) {
    verdictTone = 'green';
    verdictTitle = 'ฝั่งรับได้เปรียบ · โหมดนิ่ง + แรงซื้อสดและ CVD นำ';
    verdictDetail = 'ราคาอยู่เหนือจุดเปลี่ยนเกมและแรงเคาะซื้อจริงไหลเข้าหนุน หากราคาย่อแตะแนวรับหรือ POC แล้วไม่หลุด มีลุ้นตั้งฐานรับอยู่ (รอแท่งเทียนปิดยืนยัน + วาง SL เสมอ)';
  } else if (sellFlowStrong && abovePivot === false) {
    verdictTone = 'red';
    verdictTitle = 'ระวังกับดักรับมีด · อยู่ใต้จุดเปลี่ยนเกม + แรงขายกดทับ';
    verdictDetail = 'ราคาอยู่ใต้เส้นแบ่งโหมดและ CVD / แรงเคาะขายกดลงต่อเนื่อง แนวรับมีโอกาสแตกง่ายกว่าปกติ ห้ามรีบสวนซื้อตั้งแต่แท่งแรก';
  } else if (sellFlowStrong) {
    verdictTone = 'red';
    verdictTitle = 'แรงขายระยะสั้นกดนำ · อย่ารีบรับมีดก่อนเห็น CVD พลิกบวก';
    verdictDetail = 'แม้ราคายังอยู่เหนือจุดเปลี่ยนเกม แต่แรงเคาะขายและ CVD ช่วง 1 ชม. ติดลบ รอให้แรงขายแผ่วและ CVD เริ่มพลิกกลับก่อนค่อยมองหาจังหวะรับ';
  } else if (buyFlowStrong && abovePivot === false) {
    verdictTone = 'gold';
    verdictTitle = 'เริ่มมีแรงซื้อสวนในโหมดผันผวนแรง · เล่นสั้นอย่างระมัดระวัง';
    verdictDetail = 'แรงซื้อระยะสั้นและ CVD เป็นบวก แต่ราคายังอยู่ใต้จุดเปลี่ยนเกม ความเหวี่ยงยังสูง เน้นแบ่งเก็บและคุม Stop Loss เข้มงวด';
  }

  return (
    <section
      className="v8-card stack v9-dark-panel"
      style={{
        gap: 14,
        border: '1px solid rgba(244,193,82,0.38)',
        background: 'linear-gradient(135deg, rgba(13,20,38,0.96) 0%, rgba(9,14,28,0.98) 70%, rgba(56,189,248,0.08) 100%)',
      }}
      aria-label="เรดาร์เช็กเงื่อนไข 4 ขั้นแบบสด"
    >
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div className="v8-row" style={{ gap: 8 }}>
            <span className="v8-badge gold">WHERE + IF · LIVE</span>
            <span className="v8-muted v8-small">อ่านเงื่อนไขแบบในคลิปได้จริงจากข้อมูลสด 24/7</span>
          </div>
          <h2 style={{ margin: '6px 0 0', fontSize: 19 }}>
            กระดานเช็ก 4 ขั้นก่อนกดออเดอร์ (อัปเดตสดอัตโนมัติ)
          </h2>
        </div>
        <div className="v8-row" style={{ gap: 8 }}>
          {onOpenChecklist && (
            <button type="button" className="v8-btn sm primary" onClick={onOpenChecklist}>
              <Sparkles size={13} /> เปิดเช็กลิสต์กดติ๊ก + โหลดการ์ด
            </button>
          )}
          <button type="button" className="v8-btn sm ghost" onClick={() => setShowGuide((v) => !v)}>
            <BookOpen size={13} /> {showGuide ? 'ซ่อนวิธีดู' : 'สอนวิธีดู 10 วิ'}
            {showGuide ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      </div>

      {/* 4 Live Step Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        {/* Step 1 */}
        <div className="card-soft stack-sm" style={{ gap: 6, padding: 14 }}>
          <div className="v8-row between">
            <span className="mono" style={{ fontSize: 11, fontWeight: 800, color: 'var(--gold)' }}>ขั้นที่ 1 · WHERE</span>
            <Compass size={14} style={{ color: 'var(--gold)' }} />
          </div>
          <div style={{ fontWeight: 700, fontSize: 13.5 }}>กำแพงรับ–ต้านใกล้สุด &amp; โซนวอลุ่ม 6 ชม.</div>
          <div className="mono" style={{ fontSize: 12.5, lineHeight: 1.65 }}>
            <div>ต้านบน: <b style={{ color: '#fb7185' }}>{upperWall ? `${Math.round(upperWall.low)}–${Math.round(upperWall.high)}` : '—'}</b></div>
            <div>รับล่าง: <b style={{ color: '#34d399' }}>{lowerWall ? `${Math.round(lowerWall.low)}–${Math.round(lowerWall.high)}` : '—'}</b></div>
            {cvd && (
              <div className="v8-muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                POC <b>{cvd.poc}</b> · VA {cvd.val}–{cvd.vah}
              </div>
            )}
          </div>
        </div>

        {/* Step 2 */}
        <div className="card-soft stack-sm" style={{ gap: 6, padding: 14 }}>
          <div className="v8-row between">
            <span className="mono" style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8' }}>ขั้นที่ 2 · REGIME</span>
            <span className={`v8-badge ${abovePivot === true ? 'green' : abovePivot === false ? 'red' : ''}`}>
              {abovePivot === true ? 'เหนือเส้น' : abovePivot === false ? 'ใต้เส้น' : 'รอข้อมูล'}
            </span>
          </div>
          <div style={{ fontWeight: 700, fontSize: 13.5 }}>เทียบเส้นจุดเปลี่ยนเกม (โหมดตลาด)</div>
          <div className="mono" style={{ fontSize: 12.5, lineHeight: 1.6 }}>
            <div>เส้นเปลี่ยนเกม: <b>{pivot ? `${Math.round(pivot.low)}–${Math.round(pivot.high)}` : '—'}</b></div>
            <div className="v8-muted" style={{ fontSize: 11.5 }}>
              {abovePivot === true
                ? 'อยู่เหนือเส้น = ตลาดนิ่ง กำแพงมีแรงพยุงสูงกว่า'
                : abovePivot === false
                ? 'อยู่ใต้เส้น = เหวี่ยงแรง กำแพงแตกง่ายกว่าปกติ'
                : 'ดูเทียบกับราคาสดปัจจุบัน'}
            </div>
          </div>
        </div>

        {/* Step 3 */}
        <div className="card-soft stack-sm" style={{ gap: 6, padding: 14 }}>
          <div className="v8-row between">
            <span className="mono" style={{ fontSize: 11, fontWeight: 800, color: '#34d399' }}>ขั้นที่ 3 · IF (แรงเงินสด)</span>
            <Flame size={14} style={{ color: cvd1h !== null && cvd1h < 0 ? '#fb7185' : '#34d399' }} />
          </div>
          <div style={{ fontWeight: 700, fontSize: 13.5 }}>CVD สด 1 ชม. &amp; แรงเคาะซื้อ/ขาย</div>
          <div className="mono" style={{ fontSize: 12.5, lineHeight: 1.65 }}>
            <div>
              CVD 1 ชม.:{' '}
              <b className={cvd1h !== null && cvd1h > 0 ? 'up' : cvd1h !== null && cvd1h < 0 ? 'down' : ''}>
                {fmtCompactSignedUsd(cvd1h)}
              </b>
              {cvd && <span className="v8-muted" style={{ fontSize: 11 }}> (4 ชม. {fmtCompactSignedUsd(cvd.cvd_4h_usd)})</span>}
            </div>
            <div>
              แรงเคาะ 1 ชม.: <b className={buyPct >= 50 ? 'up' : 'down'}>{buyPct.toFixed(0)}% / {sellPct.toFixed(0)}%</b>
            </div>
            <div className="v8-muted" style={{ fontSize: 11.5 }}>
              โหมดสัญญาคงค้าง: <b>{regimeCode}</b>
            </div>
          </div>
        </div>

        {/* Step 4 */}
        <div
          className="card-soft stack-sm"
          style={{
            gap: 6,
            padding: 14,
            border:
              verdictTone === 'green'
                ? '1px solid rgba(52,211,153,0.45)'
                : verdictTone === 'red'
                ? '1px solid rgba(251,113,133,0.45)'
                : '1px solid rgba(244,193,82,0.35)',
          }}
        >
          <div className="v8-row between">
            <span className="mono" style={{ fontSize: 11, fontWeight: 800, color: verdictTone === 'green' ? '#34d399' : verdictTone === 'red' ? '#fb7185' : 'var(--gold)' }}>
              ขั้นที่ 4 · DECISION
            </span>
            <CheckCircle2 size={14} style={{ color: verdictTone === 'green' ? '#34d399' : verdictTone === 'red' ? '#fb7185' : 'var(--gold)' }} />
          </div>
          <div style={{ fontWeight: 700, fontSize: 13.5, lineHeight: 1.35 }}>{verdictTitle}</div>
          <div className="v8-muted" style={{ fontSize: 12, lineHeight: 1.5 }}>{verdictDetail}</div>
        </div>
      </div>

      {/* Built-in 10-Second How-To-Read Tutorial */}
      {showGuide && (
        <div
          style={{
            padding: '14px 16px',
            borderRadius: 12,
            background: 'rgba(15,23,42,0.72)',
            border: '1px solid rgba(148,163,184,0.22)',
          }}
          className="stack-sm"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13.5 }}>
            <BookOpen size={15} style={{ color: 'var(--gold)' }} />
            <span>สอนวิธีดู 4 ขั้นใน 10 วินาที (เทียบคำศัพท์จากคลิป → จุดดูฟรีบนเว็บนี้)</span>
          </div>
          <ol style={{ margin: '4px 0 0', paddingLeft: 20, fontSize: 12.8, lineHeight: 1.65 }} className="v8-muted">
            <li>
              <b style={{ color: '#f8fafc' }}>หาแนวกำแพงบน–ล่าง (WHERE):</b> ดูที่กล่อง <b>โครงสร้างสภาพคล่องและจุดเปลี่ยนเกม</b> ด้านล่าง ป้ายสี <b>จุดกลับตัวสถาบัน</b> ด้านบนคือแนวต้านหลัก ด้านล่างคือแนวรับหลัก และดู <b>POC / VA</b> ด้านบนเพื่อเช็กจุดที่วอลุ่มซื้อขายหนาแน่นสุดรอบ 6 ชม.
            </li>
            <li>
              <b style={{ color: '#f8fafc' }}>เช็กโหมดตลาด (เหนือหรือใต้จุดเปลี่ยนเกม):</b> ดูป้าย <b>จุดเปลี่ยนเกม</b> ถ้าราคาสดอยู่ <b>เหนือเส้น</b> ตลาดมักแกว่งในกรอบและกำแพงรับง่ายกว่า · ถ้าอยู่ <b>ใต้เส้น</b> ตลาดเหวี่ยงแรง ให้ระวังกำแพงแตก
            </li>
            <li>
              <b style={{ color: '#f8fafc' }}>ห้ามรีบสวนตอนชนกำแพง — เช็กแรงเงินสด (IF):</b> เมื่อราคาลงมาแตะแนวรับ ให้ดู <b>CVD 1 ชม.</b> (แรงเคาะซื้อลบแรงเคาะขายสุทธิเป็นดอลลาร์) คู่กับ <b>แรงเคาะซื้อ/ขาย (1H)</b> และ <b>พฤติกรรมสัญญาคงค้าง</b> ด้านบน
            </li>
            <li>
              <b style={{ color: '#f8fafc' }}>แยกหน้าเทรดเกรด A ออกจากกับดักรับมีด:</b> ถ้าราคาชะลอที่แนวรับ + <b>CVD พลิกบวก</b> + <b>แรงซื้อนำ (≥ 53%)</b> + แท่งเทียนปิดยืนได้ = กำแพงมีลุ้นรับอยู่ · แต่ถ้า <b>CVD ติดลบหนัก</b> + <b>แรงขายนำ</b> = แรงทุบยังกดทับ ห้ามรับมีดเด็ดขาด
            </li>
          </ol>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, marginTop: 4 }} className="v8-muted">
            <ShieldAlert size={13} style={{ color: 'var(--gold)', flex: 'none' }} />
            <span>CVD และ Volume Profile คำนวณสดจากกระดานสัญญาซื้อขายทองคำ 24/7 (อัปเดตทุก 15 วินาที) ใช้ประกอบการบริหารความเสี่ยง ไม่ใช่สัญญาณซื้อขายอัตโนมัติ</span>
          </div>
        </div>
      )}
    </section>
  );
};
