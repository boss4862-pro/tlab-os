import React, { useState } from 'react';
import { CheckCircle2, Circle, Download, ExternalLink, RotateCcw, ShieldAlert, Sparkles } from 'lucide-react';

interface Props {
  onOpenMap?: () => void;
  onOpenPlan?: () => void;
}

const STEPS = [
  {
    id: 's1',
    num: '01',
    badge: 'WHERE · หาแนวกำแพง',
    title: 'หาตำแหน่ง Put Wall และ Call Wall ที่ใกล้ราคาสุด',
    detail: 'ดูแท่ง GEX ด้านข้างกราฟเพื่อระบุจุดที่ผู้ดูแลสภาพคล่อง (Market Maker) มีออปชันสะสมหนาแน่นสุด — Put Wall คือแนวรับเชิงโครงสร้าง · Call Wall คือแนวต้านเชิงโครงสร้าง',
    check: 'รู้ชัดแล้วว่าแนวกำแพงใกล้สุดอยู่ราคาไหน (ไม่เดาสุ่มกลางอากาศ)',
    tone: 'gold',
  },
  {
    id: 's2',
    num: '02',
    badge: 'REGIME · ตรวจโหมดตลาด',
    title: 'เช็กว่าราคาอยู่ "เหนือ" หรือ "ใต้" เส้น Gamma Flip',
    detail: 'เหนือ Gamma Flip (Positive Gamma) ตลาดมักนิ่ง แรงซื้อ-ขายจะช่วยซับแรงเหวี่ยงทำให้กำแพงมักรับอยู่ · ใต้ Gamma Flip (Negative Gamma) ความผันผวนจะเร่งตัว กำแพงแตกได้ง่ายกว่าปกติ',
    check: 'แยกได้แล้วว่าตอนนี้อยู่ฝั่งนิ่ง (เหนือเส้น) หรือฝั่งเหวี่ยงแรง (ใต้เส้น)',
    tone: 'cyan',
  },
  {
    id: 's3',
    num: '03',
    badge: 'IF · รอแรงยืนยันจริง',
    title: 'ราคาชนกำแพงแล้ว ห้ามรีบสวน — เปิดเช็ก Net Drift ทันที',
    detail: 'Put Wall บอกแค่ "ที่ไหน (WHERE)" แต่ไม่ได้รับประกันว่าราคาจะเด้งเสมอไป ต้องเช็กกระแสเงินออปชันสด (Net Drift) ว่าเงินจริงไหลเข้าฝั่งรับหรือไหลตามฝั่งทุบ',
    check: 'รอจนราคาแตะโซนกำแพงจริง แล้วค่อยอ่านทิศ Net Drift ณ เวลานั้น',
    tone: 'mint',
  },
  {
    id: 's4',
    num: '04',
    badge: 'DECISION · แยกเกรดหน้าเทรด',
    title: 'Calls พุ่ง = กำแพงรับ (Grade A) · Puts พุ่ง = กำแพงแตก (ห้ามรับมีด)',
    detail: 'ถ้าชน Put Wall แล้วเส้น Calls พุ่งขึ้นและ Puts นิ่งหรือย่อลง แปลว่าแรงป้องกันทำงานจริง · แต่ถ้า Puts พุ่งสวนขึ้นแรงพร้อมแท่งเทียนกดทับ แปลว่าคนไล่ซื้อ Put กดดันตลาด กำแพงพร้อมแตก ห้ามสวนซื้อเด็ดขาด',
    check: 'ยืนยันทิศ Calls vs Puts สอดคล้องกัน + วาง Stop Loss ชัดเจนก่อนกดออเดอร์',
    tone: 'rose',
  },
] as const;

export const GammaChecklistTool: React.FC<Props> = ({ onOpenMap, onOpenPlan }) => {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const doneCount = STEPS.filter((s) => checked[s.id]).length;
  const allDone = doneCount === STEPS.length;

  const toggle = (id: string) => setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  const reset = () => setChecked({});

  return (
    <div className="stack" style={{ gap: 18 }}>
      {/* Hero Banner */}
      <section
        className="v8-card"
        style={{
          background: 'linear-gradient(135deg, rgba(15,23,42,0.96) 0%, rgba(10,16,32,0.98) 65%, rgba(244,193,82,0.12) 100%)',
          border: '1px solid rgba(244,193,82,0.38)',
          padding: 20,
        }}
      >
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div className="stack-sm" style={{ gap: 6, maxWidth: 680 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="v8-badge gold">NEONFLOW LAB · EP01</span>
              <span className="v8-badge">เช็กลิสต์ฉบับเต็มฟรี</span>
            </div>
            <h2 style={{ margin: 0, fontSize: 22, lineHeight: 1.3 }}>
              GEX + Net Drift Checklist — 4 ขั้นตอนเช็กก่อนกดออเดอร์
            </h2>
            <p className="v8-muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}>
              Put Wall ไม่ใช่พื้นรับเสมอไป · ใช้เช็กลิสต์ 4 ข้อนี้เทียบโครงสร้าง (<b>WHERE</b>) กับกระแสเงินจริง (<b>IF</b>) เพื่อแยกหน้าเทรดเกรด A ออกจากกับดักรับมีด
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <a
              href="/gamma-checklist-card.jpg"
              download="TLAB-GEX-NetDrift-Checklist.jpg"
              className="v8-btn primary"
              style={{ textDecoration: 'none' }}
            >
              <Download size={15} /> เซฟการ์ดเก็บไว้บนมือถือ
            </a>
            {onOpenMap && (
              <button type="button" className="v8-btn" onClick={onOpenMap}>
                เปิดแผนที่สภาพคล่องสด
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Interactive 4-Step Checklist */}
      <section className="v8-card stack" style={{ gap: 12, padding: 18 }}>
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={16} style={{ color: 'var(--gold)' }} />
            <strong>เช็กลิสต์ 4 ด่านก่อนเปิดออเดอร์จริง</strong>
            <span className="v8-badge" style={{ background: allDone ? 'rgba(16,185,129,0.2)' : undefined, color: allDone ? '#34d399' : undefined }}>
              ผ่านแล้ว {doneCount} / {STEPS.length} ข้อ
            </span>
          </div>
          {doneCount > 0 && (
            <button type="button" className="v8-btn sm ghost" onClick={reset}>
              <RotateCcw size={13} /> ล้างติ๊กใหม่
            </button>
          )}
        </div>

        <div className="stack-sm" style={{ gap: 10 }}>
          {STEPS.map((st) => {
            const on = !!checked[st.id];
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => toggle(st.id)}
                style={{
                  textAlign: 'left',
                  padding: '14px 16px',
                  borderRadius: 12,
                  border: on ? '1.5px solid rgba(52,211,153,0.65)' : '1px solid rgba(148,163,184,0.22)',
                  background: on ? 'rgba(16,185,129,0.10)' : 'rgba(15,23,42,0.55)',
                  color: 'inherit',
                  cursor: 'pointer',
                  display: 'flex',
                  gap: 12,
                  alignItems: 'flex-start',
                  width: '100%',
                }}
              >
                <span style={{ marginTop: 2, color: on ? '#34d399' : 'var(--gold)', flex: 'none' }}>
                  {on ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                </span>
                <div className="stack-sm" style={{ gap: 4, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontSize: 11, fontWeight: 800, color: 'var(--gold)' }}>STEP {st.num}</span>
                    <span className="v8-muted" style={{ fontSize: 11.5 }}>{st.badge}</span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.35 }}>{st.title}</div>
                  <div className="v8-muted" style={{ fontSize: 13, lineHeight: 1.55 }}>{st.detail}</div>
                  <div style={{ fontSize: 12, color: on ? '#34d399' : '#93c5fd', marginTop: 2 }}>
                    เกณฑ์ผ่าน: {st.check}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {allDone && (
          <div
            style={{
              padding: '12px 16px',
              borderRadius: 10,
              background: 'rgba(16,185,129,0.16)',
              border: '1px solid rgba(52,211,153,0.5)',
              fontSize: 13.5,
              fontWeight: 600,
              color: '#6ee7b7',
            }}
          >
            ครบทั้ง 4 ด่านแล้ว — ขั้นสุดท้ายอย่าลืมคำนวณขนาด Lot และวาง Stop Loss ให้เหมาะกับขนาดบัญชีของคุณก่อนกดออเดอร์ครับ
          </div>
        )}
      </section>

      {/* Side-by-Side Visual Example: Grade A vs Trap */}
      <section className="v8-card stack" style={{ gap: 14, padding: 18 }}>
        <div>
          <div className="v8-eyebrow">Visual Cheat Sheet</div>
          <h3 style={{ margin: '4px 0 0', fontSize: 17 }}>ตัวอย่างภาพจริง: แยก "กำแพงรับอยู่" ออกจาก "กับดักรับมีด"</h3>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
          {/* Grade A */}
          <div style={{ padding: 14, borderRadius: 12, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(52,211,153,0.45)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ color: '#34d399', fontSize: 14.5 }}>กำแพงรับอยู่ · หน้าเทรดเกรด A</strong>
              <span className="v8-badge" style={{ background: 'rgba(16,185,129,0.2)', color: '#34d399' }}>HOLD</span>
            </div>
            <svg viewBox="0 0 320 140" style={{ width: '100%', height: 'auto', borderRadius: 8, background: '#070c18', display: 'block', marginBottom: 10 }}>
              <line x1="16" y1="96" x2="304" y2="96" stroke="#f43f5e" strokeWidth="1.8" strokeDasharray="5 4" />
              <text x="20" y="90" fill="#fb7185" fontSize="10" fontWeight="700">PUT WALL</text>
              <polyline points="24,38 72,58 118,80 156,95 198,74 246,52 292,34" fill="none" stroke="#e2e8f0" strokeWidth="2.5" />
              <polyline points="156,120 198,108 246,84 292,62" fill="none" stroke="#34d399" strokeWidth="2.5" />
              <text x="195" y="126" fill="#34d399" fontSize="10.5" fontWeight="700">CALLS พุ่งขึ้น (แรงรับเข้าจริง)</text>
              <circle cx="156" cy="95" r="5" fill="#34d399" />
            </svg>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.6 }} className="v8-muted">
              <li>ราคาลงมาแตะ Put Wall แล้วชะลอตัว (แท่งเทียนปฏิเสธราคา)</li>
              <li>Net Drift ฝั่ง <b>Calls พุ่งขึ้น</b> ขณะที่ Puts นิ่งหรือเริ่มหดตัว</li>
              <li>โครงสร้าง (WHERE) + กระแสเงิน (IF) ชี้ทางเดียวกัน</li>
            </ul>
          </div>

          {/* Trap */}
          <div style={{ padding: 14, borderRadius: 12, background: 'rgba(244,63,94,0.08)', border: '1px solid rgba(244,63,94,0.45)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ color: '#fb7185', fontSize: 14.5 }}>กำแพงแตก · กับดักรับมีด</strong>
              <span className="v8-badge" style={{ background: 'rgba(244,63,94,0.2)', color: '#fb7185' }}>AVOID</span>
            </div>
            <svg viewBox="0 0 320 140" style={{ width: '100%', height: 'auto', borderRadius: 8, background: '#070c18', display: 'block', marginBottom: 10 }}>
              <line x1="16" y1="68" x2="304" y2="68" stroke="#f43f5e" strokeWidth="1.8" strokeDasharray="5 4" />
              <text x="20" y="62" fill="#fb7185" fontSize="10" fontWeight="700">PUT WALL (แตก)</text>
              <polyline points="24,24 72,42 118,58 156,69 198,94 246,114 292,130" fill="none" stroke="#f87171" strokeWidth="2.5" />
              <polyline points="156,42 198,32 246,22 292,14" fill="none" stroke="#fb7185" strokeWidth="2.5" />
              <text x="160" y="48" fill="#fb7185" fontSize="10.5" fontWeight="700">PUTS พุ่งสวนแรง (แรงทุบเร่งตัว)</text>
              <circle cx="156" cy="69" r="5" fill="#f43f5e" />
            </svg>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.6 }} className="v8-muted">
              <li>ราคาอยู่ใต้ Gamma Flip แล้วไหลลงชน Put Wall เต็มแรง</li>
              <li>Net Drift ฝั่ง <b>Puts พุ่งสวนขึ้นแรง</b> (แรงซื้อฝั่งป้องกันความเสี่ยงเร่งตัว)</li>
              <li>ห้ามรีบสวนซื้อ — รอโครงสร้างกลับตัวหรือตามแรงไหลอย่างมีแผน</li>
            </ul>
          </div>
        </div>
      </section>

      {/* How to Check Live for FREE on tlabgold.com & OpenMarket */}
      <section className="v8-card stack" style={{ gap: 12, padding: 18, border: '1px solid rgba(56,189,248,0.35)' }}>
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div className="v8-eyebrow">How to Read Live · ฟรี ฿0</div>
            <h3 style={{ margin: '4px 0 0', fontSize: 17 }}>ดูเงื่อนไข 4 ข้อนี้จริงตรงไหน? (ไม่ต้องเสียเงินค่าฟีดออปชันรายเดือน)</h3>
          </div>
          {onOpenMap && (
            <button type="button" className="v8-btn sm primary" onClick={onOpenMap}>
              เปิดหน้าดูค่าสดตอนนี้ (?p=map)
            </button>
          )}
        </div>
        <p className="v8-muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>
          ข้อมูล <b>Net Drift ออปชันรายวินาที</b> ของตลาดสหรัฐฯ เป็นฟีดเสียเงินรายเดือน (~$50–$150/เดือน) แต่คุณเช็กครบทั้ง 2 ครึ่ง (<b>WHERE + IF</b>) พร้อม <b>กราฟแท่งเทียนสด + ฟองวอลุ่ม (Volume Bubbles) + เส้นกำแพง + กราฟ CVD + สัญญาคงค้าง</b> ได้ครบในหน้าเดียวฟรี ฿0 บนเว็บ <b>tlabgold.com</b> หน้า <b>สภาพคล่อง &amp; รายใหญ่</b> โดยไม่ต้องสลับไปเปิดเว็บอื่น:
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
          <div className="card-soft stack-sm" style={{ padding: 12, gap: 4 }}>
            <span className="mono" style={{ fontSize: 11, fontWeight: 800, color: 'var(--gold)' }}>ข้อ 1 · Put Wall / Call Wall</span>
            <strong style={{ fontSize: 13.5 }}>ดูป้าย "จุดกลับตัวสถาบัน" + POC / VA</strong>
            <span className="v8-muted" style={{ fontSize: 12, lineHeight: 1.5 }}>โซนบน = กำแพงต้าน · โซนล่าง = กำแพงรับ · POC/VA = จุดวอลุ่มหนาแน่นสุดรอบ 6 ชม.</span>
          </div>
          <div className="card-soft stack-sm" style={{ padding: 12, gap: 4 }}>
            <span className="mono" style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8' }}>ข้อ 2 · Gamma Flip</span>
            <strong style={{ fontSize: 13.5 }}>ดูป้าย "จุดเปลี่ยนเกม"</strong>
            <span className="v8-muted" style={{ fontSize: 12, lineHeight: 1.5 }}>เว็บเช็กให้อัตโนมัติว่าราคาสดอยู่เหนือเส้น (โหมดนิ่ง) หรือใต้เส้น (เหวี่ยงแรง)</span>
          </div>
          <div className="card-soft stack-sm" style={{ padding: 12, gap: 4 }}>
            <span className="mono" style={{ fontSize: 11, fontWeight: 800, color: '#34d399' }}>ข้อ 3 · Net Drift (IF)</span>
            <strong style={{ fontSize: 13.5 }}>ดู "CVD 1 ชม." + "แรงเคาะซื้อ/ขาย"</strong>
            <span className="v8-muted" style={{ fontSize: 12, lineHeight: 1.5 }}>อัปเดตสดทุก 15 วิ จากตลาดทองคำ 24/7 บอกชัดว่าเงินจริงกำลังเคาะซื้อหรือเคาะขาย</span>
          </div>
          <div className="card-soft stack-sm" style={{ padding: 12, gap: 4 }}>
            <span className="mono" style={{ fontSize: 11, fontWeight: 800, color: '#fb7185' }}>ข้อ 4 · แยก Grade A vs กับดัก</span>
            <strong style={{ fontSize: 13.5 }}>ดู "กระดานเช็ก 4 ขั้น" + แท่งปิดยืนยัน</strong>
            <span className="v8-muted" style={{ fontSize: 12, lineHeight: 1.5 }}>CVD บวก + แรงซื้อ ≥ 53% + New Longs = มีลุ้นรับอยู่ · CVD ลบหนัก + แรงขายนำ = ห้ามรับมีด</span>
          </div>
        </div>
      </section>

      {/* Mobile Cheat-Sheet Preview + Next Steps */}
      <section className="v8-card" style={{ padding: 18 }}>
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 14 }}>
          <div className="stack-sm" style={{ gap: 6, maxWidth: 620 }}>
            <strong style={{ fontSize: 15 }}>ดูแผนทองคำสดวันนี้ + เครื่องมือฟรีอื่นๆ บน tlabgold.com</strong>
            <div className="v8-muted" style={{ fontSize: 13, lineHeight: 1.55 }}>
              เช็กแผนทองคำอัปเดตวันละ 3 รอบ (เช้า · ลอนดอน · หลังข่าว), ราคาทองไทย 96.5% และเครื่องมือคำนวณ Lot/ATR ได้ฟรีทุกวันไม่ต้องล็อกอิน
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
              {onOpenPlan && (
                <button type="button" className="v8-btn sm primary" onClick={onOpenPlan}>
                  ดูแผนทองคำสด 3 รอบ
                </button>
              )}
              <a
                href="/gamma-checklist-card.jpg"
                download="TLAB-GEX-NetDrift-Checklist.jpg"
                className="v8-btn sm"
                style={{ textDecoration: 'none' }}
              >
                <Download size={14} /> ดาวน์โหลดการ์ดเช็กลิสต์ (.JPG)
              </a>
              <a
                href="https://lin.ee/S8m3XSx"
                target="_blank"
                rel="noreferrer noopener"
                className="v8-btn sm ghost"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={14} /> ห้องข่าว & ดูแลบัญชีทาง LINE OA
              </a>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }} className="v8-muted">
            <ShieldAlert size={15} style={{ color: 'var(--gold)', flex: 'none' }} />
            <span>เนื้อหาเพื่อการศึกษาและประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน</span>
          </div>
        </div>
      </section>
    </div>
  );
};
