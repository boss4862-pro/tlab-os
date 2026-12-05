// Member-Safe Text Sanitizer & Plain-Thai Beginner Glossary for TLaB OS v5
import { unveil } from './lib/veil';
// Keeps raw option-market numbers and jargon off member and public screens.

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

// Replacement rules. Patterns are stored encoded (see lib/veil.ts) so raw option-market wording
// never appears as plain text in the public bundle.
const MEMBER_SAFE_RULES: [RegExp, string][] = ([
  ["]\\FB`EJSFDUJWF]^\\]t]T^+@]\\]0FB`EJSFDUJWF]^", 'gi', ""],
  ["])\\_*^+)@;HME]t+]e,}DNF}PJ]c}หาฎฎำฮฮผซาบ}Qvu]0Dbmm}QDS*\\_*^+]*", 'gi', "(โซนสภาพคล่องสถาบัน)"],
  ["ขิโฟจฮฮผซาบ]t+HME]t+]e,", 'gi', "โซนสภาพคล่องสถาบัน"],
  ["ขิโฟจฮฮผซาบ", 'gi', "โซนสภาพคล่องสถาบัน"],
  ["ฮฮผซาบ]t+HME", 'gi', "โซนสภาพคล่องหลัก"],
  ["DNF]t+PJ]t+]0@]t+HFY", 'gi', "โซนสภาพคล่องและ Order Flow"],
  ["DNF]t+Pqujpot@", 'gi', "โครงสร้างราคาสถาบัน"],
  ["Obtebr]t+HME]t+Pqujpot@)]t+Dibjo*@", 'gi', "โครงสร้างสภาพคล่องทองคำโลก"],
  ["MJWF]t+HME]t+PQUJPOT]t+PJ", 'gi', "LIVE ORDER FLOW"],
  ["Dbmm]t+Xbmm", 'gi', "โซนต้านสถาบัน"],
  ["Qvu]t+Xbmm", 'gi', "โซนรับสถาบัน"],
  ["Hbnnb]t+Gmjq", 'gi', "จุดสมดุลโครงสร้าง"],
  ["Nby]t+Qbjo", 'gi', "จุดสมดุลราคา"],
  ["Qptjujwf]t+HFY", 'gi', "โหมดเคลื่อนไหวในกรอบ"],
  ["Ofhbujwf]t+HFY", 'gi', "โหมดผันผวนตามเทรนด์"],
  ["]cQvu]0Dbmm]t+Sbujp]c", 'gi', "สมดุลแรงซื้อ-ขาย"],
  ["]cHME]t+]e|3-4~]c", 'gi', "โซนราคาหลัก"],
  ["]cPJ]t+Xbmm]c", 'gi', "โซนรับ-ต้านสภาพคล่อง"],
  ["]cPJ]c", 'g', "สภาพคล่อง"],
] as const).map(([src, flags, rep]): [RegExp, string] => [new RegExp(unveil(src), flags), rep]);

/** Rewrites option-market jargon and strike details into plain-Thai liquidity wording for members and visitors. */
export function sanitizeForMembers(raw?: string | null): string {
  if (!raw) return '';
  let text = String(raw);
  for (const [re, rep] of MEMBER_SAFE_RULES) {
    text = text.replace(re, rep);
  }
  return text.replace(/\s{2,}/g, ' ').trim();
}
