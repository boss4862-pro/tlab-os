import React from 'react';
import { BookOpenCheck, CheckCircle2, Compass, ExternalLink, Scale, ShieldCheck, Users } from 'lucide-react';

const PILLARS = [
  {
    num: '01',
    title: 'ความแม่นยำและแหล่งข้อมูลที่ตรวจสอบได้',
    desc: 'ตัวเลขราคาทองคำ ดัชนีดอลลาร์ ผลตอบแทนพันธบัตร ปฏิทินเศรษฐกิจ และรายงานสถานะรายใหญ่ (CFTC COT) อ้างอิงจากแหล่งสาธารณะที่ตรวจสอบย้อนหลังได้จริง หากแหล่งต้นทางยังไม่ประกาศ จะแสดงสถานะตามจริงโดยไม่แต่งตัวเลขแทน',
  },
  {
    num: '02',
    title: 'เนื้อหาต้นฉบับเฉพาะทีม Trade Like a Boss',
    desc: 'บทความ คอร์สเรียน E-Book และบทวิเคราะห์แผนเทรดทุกชิ้นเขียนขึ้นใหม่ด้วยมุมมองของทีมวิจัย TLaB โดยตรง ส่วนข่าวต่างประเทศจาก FXStreet หรือ Investing จะระบุเครดิตแหล่งข่าวและลิงก์ต้นทางชัดเจนทุกครั้ง',
  },
  {
    num: '03',
    title: 'แยกข่าว บทวิเคราะห์ และสื่อการศึกษาอย่างชัดเจน',
    desc: 'ทุกหมวดบน TLaB OS แยกประเภทเนื้อหาออกจากกันชัดเจน ระหว่างข้อเท็จจริงจากตัวเลขเศรษฐกิจ มุมมองแผนเทรดแบบสองฝั่ง (มีจุดยกเลิกแผน) และเนื้อหาเชิงความรู้ในสถาบัน TLaB Academy',
  },
  {
    num: '04',
    title: 'โปร่งใส ไม่ขายฝัน และไม่การันตีกำไร',
    desc: 'ตลาดการเงินมีความเสี่ยงสูง ไม่มีระบบใดชนะ 100% ทุกแผนการเทรดจึงยึดหลักจำกัดความเสี่ยงต่อไม้ การวาง Stop Loss ตามความผันผวน (ATR) และการพักรอ (WAIT) เมื่อตลาดไม่มีความได้เปรียบ',
  },
  {
    num: '05',
    title: 'คำเตือนความเสี่ยงและช่องทางแจ้งแก้ไขข้อมูล',
    desc: 'เนื้อหาทั้งหมดบนแพลตฟอร์มจัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจและการเรียนรู้เท่านั้น ไม่ใช่คำแนะนำการลงทุน หากพบข้อมูลคลาดเคลื่อนสามารถแจ้งทีมบรรณาธิการเพื่อตรวจสอบและแก้ไขได้ทันที',
  },
];

const FRAMEWORK = [
  { label: '01 · มหภาคและพันธบัตร', text: 'ติดตาม Fed, เงินเฟ้อ (CPI/PCE), ตลาดแรงงาน (NFP/JOLTS), ดัชนีดอลลาร์ (DXY) และ Real Yield 10 ปี' },
  { label: '02 · โครงสร้างราคาและสภาพคล่อง', text: 'โฟกัสกรอบ H1/H4 แยกแนวรับ-แนวต้าน โซนเก็บสภาพคล่อง และจุดเปลี่ยนหน้าเล่นที่ชัดเจน' },
  { label: '03 · ความสมดุลทองโลกและทองแท่งไทย 96.5%', text: 'คำนวณราคาแฟร์ทองไทยจาก Spot XAU/USD + อัตราแลกเปลี่ยน USD/THB เทียบประกาศสมาคมค้าทองคำ' },
  { label: '04 · วินัยความเสี่ยงเชิงปริมาณ', text: 'คุมความเสี่ยงเป็นเปอร์เซ็นต์ต่อไม้ บังหน้าทุนด้วยระยะ ATR และตรวจเช็กลิสต์ 6 ด่านก่อนกดคำสั่ง' },
];

export const EditorialTeam: React.FC = () => {
  return (
    <div className="v8-page ed-page">
      <section className="v8-card ed-hero">
        <div className="v8-eyebrow">About Our Team &amp; Editorial Standards</div>
        <h2>ทีมวิจัยและแนวทางการบรรณาธิการ TLaB OS</h2>
        <p className="ed-lead">
          Trade Like a Boss สร้างแพลตฟอร์มนี้ขึ้นเพื่อให้เทรดเดอร์ทองคำและผู้ลงทุนทองแท่งไทยเข้าถึงข้อมูลจริง
          แผนวิเคราะห์ที่มีโครงสร้าง และคลังความรู้ที่ตรงไปตรงมา — ไม่มีคำโฆษณาชวนเชื่อ ไม่มีราคาฝังตายตัว
        </p>
      </section>

      <div className="v8-grid c2">
        <section className="v8-card">
          <div className="v8-card-head">
            <div>
              <h3><Users size={15} className="v8-gold" style={{ verticalAlign: -2, marginRight: 6 }} />หัวหน้าทีมวิจัย — บอส (Trade Like a Boss)</h3>
              <p>ผู้ก่อตั้งเพจ Trade Like a Boss · Account Manager ของ TMGM · อดีต Market Maker ตลาดทองคำแท่งไทย</p>
            </div>
          </div>
          <p className="ed-body">
            ประสบการณ์ตรงจากการทำงานฝั่งดูแลสภาพคล่อง (Market Maker) ของธุรกิจทองคำแท่งไทย ควบคู่กับบทบาท Account Manager ของ TMGM
            และการเทรดทองคำ Spot (XAU/USD) และสัญญาซื้อขายล่วงหน้า ทำให้นำมุมมองของทั้งฝั่งราคาตลาดโลกและกลไกราคาทองไทย 96.5% มาผสานเข้ากับระบบบริหารความเสี่ยงที่เป็นรูปธรรม (#TMGM)
          </p>
          <div className="ed-bullets">
            <div><CheckCircle2 size={14} className="v8-gold" /><span>เน้นแผนเทรดสองฝั่งที่มีจุดยอมแพ้ (Invalidation) และ R:R ชัดเจน</span></div>
            <div><CheckCircle2 size={14} className="v8-gold" /><span>ยึดแนวคิด Real &amp; Honest: ตลาดไม่เคยโกหกเรา แต่คนเทรดมักหลอกตัวเอง</span></div>
            <div><CheckCircle2 size={14} className="v8-gold" /><span>คัดกรองข่าวแรงและตัวเลขเศรษฐกิจจริงย้อนหลังประกอบแผนทุกรอบ</span></div>
          </div>
        </section>

        <section className="v8-card">
          <div className="v8-card-head">
            <div>
              <h3><Compass size={15} className="v8-gold" style={{ verticalAlign: -2, marginRight: 6 }} />กรอบการวิเคราะห์ 4 มิติของ TLaB Research Desk</h3>
              <p>กระบวนการจัดทำแผนรอบเช้า · ลอนดอน · หลังข่าว</p>
            </div>
          </div>
          <div className="ed-framework">
            {FRAMEWORK.map((f) => (
              <div key={f.label} className="ed-fw-item">
                <b>{f.label}</b>
                <span>{f.text}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="v8-card">
        <div className="v8-card-head">
          <div>
            <h3><Scale size={15} className="v8-gold" style={{ verticalAlign: -2, marginRight: 6 }} />5 เสาหลักแนวทางการบรรณาธิการ</h3>
            <p>มาตรฐานการผลิตข่าว บทวิเคราะห์ และสื่อการศึกษาบน TLaB OS</p>
          </div>
          <span className="v8-badge gold"><BookOpenCheck size={12} /> ตรวจทานทุกวัน</span>
        </div>
        <div className="ed-pillars">
          {PILLARS.map((p) => (
            <div key={p.num} className="ed-pillar">
              <span className="ed-pnum v8-num">{p.num}</span>
              <div>
                <b>{p.title}</b>
                <p>{p.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="v8-card soft">
        <div className="v8-row between">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <ShieldCheck size={18} className="v8-gold" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <b style={{ fontSize: 13.5 }}>คำเตือนความเสี่ยงและการแจ้งแก้ไขข้อมูล</b>
              <p className="v8-muted v8-small" style={{ margin: '4px 0 0' }}>
                บทวิเคราะห์นี้จัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน ·
                หากพบข้อผิดพลาดของตัวเลขหรือบทความ สามารถติดต่อทีมบรรณาธิการผ่าน LINE OA ได้โดยตรง
              </p>
            </div>
          </div>
          <a className="v8-btn sm primary" href="https://lin.ee/S8m3XSx" target="_blank" rel="noreferrer noopener" style={{ textDecoration: 'none' }}>
            แจ้งแก้ไข / ติดต่อทีมงาน <ExternalLink size={13} />
          </a>
        </div>
      </section>
    </div>
  );
};
