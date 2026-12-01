// Member-Safe Text Sanitizer & Plain-Thai Beginner Glossary for TLaB OS v5
// Enforces Boss's strict rule: NEVER redistribute raw CME / Options OI / Call-Put Wall numbers on Member/Public screens.

export const GLOSSARY_TH: Record<string, { title: string; meaning: string }> = {
  SPOT: {
    title: 'Spot XAU/USD (ราคาทองโลก)',
    meaning: 'ราคาทองคำบริสุทธิ์ 99.99% ซื้อขายจริงทั่วโลกเป็นดอลลาร์ต่อทรอยออนซ์ (1 ออนซ์ ≈ 2.04 บาททองคำไทย)',
  },
  THAI_GOLD: {
    title: 'ทองแท่งไทย 96.5%',
    meaning: 'ราคาประกาศสมาคมค้าทองคำไทย เคลื่อนไหวตาม 2 ปัจจัยหลักคือ ราคาทองโลก (Spot) และค่าเงินบาท (USD/THB) โดยทองโลกขยับ $10 มักกระทบราคาไทยราว 150–170 บาท',
  },
  ADR: {
    title: 'ADR (ระยะวิ่งเฉลี่ยต่อวัน)',
    meaning: 'ระยะห่างสูงสุด–ต่ำสุดเฉลี่ยของทองคำใน 1 วัน หากวันนี้วิ่งเกิน 85% ของ ADR แล้ว แปลว่าวิ่งมาไกลมาก ไม่ควรไล่ราคาเพราะเสี่ยงโดนย่อกลับ',
  },
  KILLZONE: {
    title: 'Killzone (ช่วงเวลาทองวิ่งแรง)',
    meaning: 'ช่วงเวลาที่ตลาดใหญ่เปิดซ้อนกัน ได้แก่ รอบลอนดอน (13:00–17:00 น.) และรอบนิวยอร์กซ้อนลอนดอน (19:00–23:00 น.) สภาพคล่องสูงสุดและเกิดจังหวะสวยบ่อยที่สุด',
  },
  POC: {
    title: 'Order Flow POC (จุดวอลุ่มหนาสุด)',
    meaning: 'ระดับราคาที่มีปริมาณการซื้อขายหนาแน่นที่สุดในช่วงที่ผ่านมา มักทำหน้าที่เป็นแม่เหล็กดึงราคาหรือแนวรับ-ต้านสมดุลสำคัญ',
  },
  VA: {
    title: 'Value Area (กรอบมูลค่า 70% · VAH/VAL)',
    meaning: 'ช่วงราคาที่ตลาดยอมรับและซื้อขายกันมากถึง 70% ของวอลุ่มทั้งหมด ขอบบน (VAH) มักเป็นแนวต้าน และขอบล่าง (VAL) มักเป็นแนวรับ',
  },
  BSL_SSL: {
    title: 'BSL / SSL (โซนกวาดสภาพคล่อง)',
    meaning: 'จุดที่มีคำสั่ง Stop Loss ของคนส่วนใหญ่สะสมอยู่เหนือยอดเดิม (BSL) หรือใต้ฐานเดิม (SSL) รายใหญ่มักดันราคาไปกวาดก่อนกลับทิศจริง',
  },
  BOS_CHOCH: {
    title: 'BOS / CHoCH (จุดเปลี่ยนโครงสร้าง)',
    meaning: 'BOS คือราคาทะลุโครงสร้างไปต่อตามเทรนด์เดิม ส่วน CHoCH คือสัญญาณแรกที่ราคาเริ่มเปลี่ยนทิศจากขาขึ้นเป็นขาลง (หรือกลับกัน)',
  },
  FVG: {
    title: 'FVG (Fair Value Gap)',
    meaning: 'ช่องว่างราคาที่เกิดจากแท่งเทียนพุ่งแรงจนฝั่งซื้อ-ขายไม่สมดุล ราคามักย้อนกลับมาเติมช่องว่างนี้ก่อนไปต่อ',
  },
  DXY: {
    title: 'DXY (ดัชนีดอลลาร์สหรัฐ)',
    meaning: 'วัดความแข็งค่าของเงินดอลลาร์เทียบสกุลเงินหลัก 6 สกุล โดยทั่วไปเมื่อ DXY อ่อนตัวมักหนุนทองคำขึ้น และเมื่อ DXY แข็งตัวมักกดดันทองคำ',
  },
  US10Y: {
    title: 'US10Y (ผลตอบแทนพันธบัตรสหรัฐฯ 10 ปี)',
    meaning: 'อัตราดอกเบี้ยบอนด์รัฐบาลสหรัฐฯ อายุ 10 ปี หากยีลด์พุ่งสูงมักกดดันทองคำเพราะทองคำไม่มีดอกเบี้ยในตัวเอง',
  },
  VIX: {
    title: 'VIX (ดัชนีความกลัวตลาด)',
    meaning: 'วัดความผันผวนและความกังวลของตลาดหุ้นสหรัฐฯ เมื่อ VIX สูงขึ้น (เกิน 20–22) นักลงทุนมักย้ายเงินเข้าสินทรัพย์ปลอดภัยอย่างทองคำ',
  },
  COT: {
    title: 'CFTC COT (รายงานสถานะกองทุนใหญ่)',
    meaning: 'รายงานทางการรายสัปดาห์จากสหรัฐฯ (ออกทุกวันศุกร์) แสดงยอดสัญญาซื้อ-ขายสุทธิของกองทุนขนาดใหญ่ ใช้อ่านทิศทางเงินทุนระยะกลาง',
  },
  ELLIOTT: {
    title: 'Elliott Wave (ทฤษฎีคลื่นราคา)',
    meaning: 'การนับจังหวะขึ้น-ลงของราคาเป็นคลื่น 5 จังหวะตามเทรนด์หลัก (0-5) ตามด้วยการพักตัว 3 จังหวะ (A-B-C) โดยมักย่อเข้าโซน 38.2–61.8%',
  },
  FIREWALL: {
    title: 'Risk Firewall (เกราะคุมวินัยพอร์ต)',
    meaning: 'ระบบตรวจ 5 ด่านก่อนเข้าเทรด ได้แก่ ขนาดความเสี่ยงต่อไม้, ขาดทุนสูงสุดต่อวัน, ช่วงข่าวแรง, แพ้ติดกัน (กันหัวร้อน) และค่าสเปรด',
  },
  KELLY: {
    title: 'Half-Kelly (สูตรขนาดความเสี่ยง)',
    meaning: 'สูตรคณิตศาสตร์คำนวณ % ความเสี่ยงที่เหมาะสมจาก Win Rate และ R:R เพื่อโตพอร์ตระยะยาวโดยลดโอกาสล้างพอร์ต',
  },
  VWAP: {
    title: 'Session VWAP (ต้นทุนเฉลี่ยสถาบัน)',
    meaning: 'ราคาเฉลี่ยถ่วงน้ำหนักด้วยปริมาณซื้อขายตลอดรอบวัน ถ้าราคายืนเหนือ VWAP แปลว่าฝั่งซื้อคุมต้นทุนได้เปรียบ',
  },
};

/**
 * Strips CME / Options OI / GLD Options strike numbers and option-chain jargon from free text
 * before displaying to Members or public visitors, preserving plain-Thai readability.
 */
export function sanitizeForMembers(raw?: string | null): string {
  if (!raw) return '';
  let text = String(raw);
  // Strip any [EA_DIRECTIVE] blocks defensively
  text = text.replace(/\[EA_DIRECTIVE\][\s\S]*?\[\/EA_DIRECTIVE\]/gi, '');
  // Remove parenthetical GLD/CME option strike details like "(GLD 340 · OI รวม 17,564 สัญญา)"
  text = text.replace(/\([^)]*(?:GLD\s*\d+|CME|OI\b|สัญญาออปชัน|Put\/Call|PCR)[^)]*\)/gi, '(โซนสภาพคล่องสถาบัน)');
  // Replace specific option-market terms with honest price-structure / liquidity zone terminology
  const replacements: [RegExp, string][] = [
    [/กำแพงออปชัน\s*GLD\s*\d+/gi, 'โซนสภาพคล่องสถาบัน'],
    [/กำแพงออปชัน/gi, 'โซนสภาพคล่องสถาบัน'],
    [/ออปชัน\s*GLD/gi, 'โซนสภาพคล่องหลัก'],
    [/CME\s*OI\s*\/?\s*GEX/gi, 'โซนสภาพคล่องและ Order Flow'],
    [/CME\s*Options?/gi, 'โครงสร้างราคาสถาบัน'],
    [/Nasdaq\s*GLD\s*Options?(\s*Chain)?/gi, 'โครงสร้างสภาพคล่องทองคำโลก'],
    [/LIVE\s*GLD\s*OPTIONS\s*OI/gi, 'LIVE ORDER FLOW'],
    [/Call\s*Wall/gi, 'โซนต้านสถาบัน'],
    [/Put\s*Wall/gi, 'โซนรับสถาบัน'],
    [/Gamma\s*Flip/gi, 'จุดสมดุลโครงสร้าง'],
    [/Max\s*Pain/gi, 'จุดสมดุลราคา'],
    [/Positive\s*GEX/gi, 'โหมดเคลื่อนไหวในกรอบ'],
    [/Negative\s*GEX/gi, 'โหมดผันผวนตามเทรนด์'],
    [/\bPut\/Call\s*Ratio\b/gi, 'สมดุลแรงซื้อ-ขาย'],
    [/\bGLD\s*\d{2,3}\b/gi, 'โซนราคาหลัก'],
    [/\bOI\s*Wall\b/gi, 'โซนรับ-ต้านสภาพคล่อง'],
    [/\bOI\b/g, 'สภาพคล่อง'],
  ];
  for (const [re, rep] of replacements) {
    text = text.replace(re, rep);
  }
  return text.replace(/\s{2,}/g, ' ').trim();
}
