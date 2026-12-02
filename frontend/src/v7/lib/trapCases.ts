// Interactive Market Replay & Trap Trainer — training cases.
// IMPORTANT: these are educational scenarios built from recurring strong-news patterns.
// Prices are illustrative (generated from scripted moves), NOT a historical chart of a specific day.

export type Choice = 'BUY' | 'SELL' | 'WAIT';

export interface Candle {
  o: number;
  h: number;
  l: number;
  c: number;
}

export interface TrapCase {
  id: string;
  title: string;
  news: string;
  setup: string;
  /** Number of candles visible when the player must decide. */
  decisionAt: number;
  candles: Candle[];
  trap: Choice;
  best: Choice;
  partial: Choice[];
  reveal: string;
  lesson: string;
  /** Retail-trap signature, shown in the debrief. */
  trapName: string;
}

/** [closeDelta, upperWick, lowerWick] relative to previous close. */
type Step = [number, number, number];

function build(start: number, steps: Step[]): Candle[] {
  const out: Candle[] = [];
  let prev = start;
  for (const [d, up, dn] of steps) {
    const o = prev;
    const c = +(o + d).toFixed(2);
    out.push({ o, h: +(Math.max(o, c) + up).toFixed(2), l: +(Math.min(o, c) - dn).toFixed(2), c });
    prev = c;
  }
  return out;
}

const calm = (n: number, seed: number): Step[] =>
  Array.from({ length: n }, (_, i) => {
    const d = [2, -3, 1, -2, 3, -1, 2, -2, 1, 2, -1, 3, -2, 1, -3, 2][(i + seed) % 16];
    return [d, 3 + ((i + seed) % 3), 3 + ((i * 2 + seed) % 3)] as Step;
  });

export const TRAP_CASES: TrapCase[] = [
  {
    id: 'nfp-fakeout',
    title: 'จ้างงานสหรัฐฯ ดีกว่าคาด — กระชากขึ้นแล้วหักหัว',
    news: 'ตัวเลขจ้างงานนอกภาคเกษตรออกมาดีกว่าคาด แท่งแรกหลังข่าววิ่งแรง',
    setup: 'ก่อนข่าวราคาแกว่งแคบ แท่งข่าวพุ่งขึ้นปิดใกล้จุดสูงสุด คนส่วนใหญ่เห็นแล้วอยากรีบ "ตามน้ำ"',
    decisionAt: 15,
    candles: build(3600, [...calm(14, 0), [26, 4, 2], [-5, 9, 3], [-15, 3, 7], [-19, 2, 8], [-11, 4, 5], [3, 5, 4], [-8, 3, 6], [-9, 2, 5], [2, 4, 3], [-6, 3, 4], [-4, 2, 3]]),
    trap: 'BUY',
    best: 'WAIT',
    partial: ['SELL'],
    trapName: 'กับดักไล่แท่งแรก (Fake-out)',
    reveal: 'แท่งแรกกวาดจุดตัดขาดทุนของคนขายก่อนแล้วกลับตัวลงทันที คนที่ไล่ซื้อบนยอดโดนหักหัวและติดดอย',
    lesson: 'อย่าเข้าในแท่งแรกหลังข่าว รอให้แท่ง M15 ปิดยืนยันหรือราคากลับมาทดสอบก่อน ถ้ายังไม่แน่ใจ "รอ" คือคำตอบที่ถูกเสมอ',
  },
  {
    id: 'cpi-sweep',
    title: 'เงินเฟ้อเย็นกว่าคาด — ทิ่มลงกวาดสภาพคล่องก่อนเด้งแรง',
    news: 'เงินเฟ้อสหรัฐฯ ออกมาเย็นกว่าที่ตลาดคาด แต่ราคาทองกลับทิ่มลงก่อน',
    setup: 'ราคาย่อลงใกล้จุดต่ำของเอเชีย แท่งข่าวแดงยาวหลุดจุดต่ำเดิม คนกลัวรีบขายตามเพราะ "หลุดแล้ว"',
    decisionAt: 15,
    candles: build(3640, [...calm(14, 3), [-22, 2, 8], [-4, 3, 9], [14, 3, 4], [19, 3, 3], [12, 4, 2], [-4, 6, 2], [9, 3, 3], [8, 4, 2], [-3, 4, 3], [7, 3, 2], [6, 2, 3]]),
    trap: 'SELL',
    best: 'WAIT',
    partial: ['BUY'],
    trapName: 'กับดักกวาดจุดต่ำ (Stop Hunt)',
    reveal: 'ราคาหลุดจุดต่ำเพื่อกวาดจุดตัดขาดทุนของฝั่งซื้อ แล้วเด้งกลับขึ้นแรง คนที่ขายตามท้ายแท่งโดนบีบ',
    lesson: 'ข่าวเป็นบวกต่อทองแต่ราคาทิ่มลง = สัญญาณเตือนกับดัก รอแท่งปิดกลับเข้ากรอบเดิมก่อนค่อยตัดสินใจ',
  },
  {
    id: 'fomc-presser',
    title: 'ประชุมเฟด — แถลงการณ์ดึงขึ้น แถลงข่าวกดลง',
    news: 'ผลประชุมเฟดออกมาตามคาด ราคาขึ้นทันที แต่การแถลงข่าวของประธานเฟดยังไม่เริ่ม',
    setup: 'หลังประกาศดอกเบี้ย ราคาพุ่งขึ้นเร็ว มีการแถลงข่าวต่ออีก 30 นาที ซึ่งมักเปลี่ยนทิศได้',
    decisionAt: 16,
    candles: build(3615, [...calm(14, 6), [18, 3, 2], [9, 4, 2], [-3, 6, 3], [-12, 3, 6], [-17, 2, 7], [-9, 4, 4], [2, 5, 3], [-11, 2, 6], [-8, 3, 4], [3, 4, 3], [-6, 2, 5]]),
    trap: 'BUY',
    best: 'WAIT',
    partial: ['SELL'],
    trapName: 'กับดักรอบสอง (Presser Reversal)',
    reveal: 'ช่วงแถลงข่าวโทนเข้มข้นขึ้น ราคากลับทิศลงเต็มแรงคืนค่าที่ขึ้นมาทั้งหมด คนที่ซื้อตามแถลงการณ์โดนกระชาก',
    lesson: 'ข่าวเฟดมี 2 รอบ (แถลงการณ์ + แถลงข่าว) ลดขนาดหรือหยุดเทรดจนกว่าจะจบรอบสองคือวินัยที่ถูกต้อง',
  },
  {
    id: 'pre-news-squeeze',
    title: 'คืนก่อนข่าวใหญ่ — บีบแคบแล้วทะลุหลอก',
    news: 'ก่อนข่าวจ้างงานเอกชน ราคาบีบแคบ มีแท่งทะลุกรอบขึ้นกลางดึก',
    setup: 'ราคาไซด์เวย์แคบมานาน แล้วแท่งหนึ่งทะลุกรอบบนพร้อมวอลุ่ม คนเห็น "เบรกเอาท์" อยากรีบซื้อ',
    decisionAt: 15,
    candles: build(3598, [...calm(8, 9), [1, 2, 2], [-1, 2, 2], [1, 2, 2], [0, 2, 2], [-1, 2, 2], [1, 2, 2], [14, 3, 1], [-2, 8, 2], [-13, 2, 6], [-9, 3, 4], [-6, 2, 4], [3, 3, 3], [-7, 2, 4], [-4, 3, 3]]),
    trap: 'BUY',
    best: 'WAIT',
    partial: ['SELL'],
    trapName: 'กับดักเบรกเอาท์หลอกก่อนข่าว',
    reveal: 'ทะลุกรอบบนแค่ 1 แท่งเพื่อกวาดคนซื้อ แล้วกลับเข้ากรอบและหลุดลงต่อ ช่วงก่อนข่าวสภาพคล่องบางทำให้หลอกง่าย',
    lesson: 'ก่อนข่าวใหญ่ 30–60 นาที การทะลุกรอบมักไม่น่าเชื่อถือ รอให้ข่าวออกและราคาแสดงทิศก่อนค่อยลงมือ',
  },
  {
    id: 'trend-retest',
    title: 'ตัวเลขร้อนแรงจริง — ย่อ/เด้งทดสอบแล้วไหลต่อ',
    news: 'ตัวเลขเศรษฐกิจสหรัฐฯ แข็งแกร่งกว่าคาดพร้อมยีลด์พุ่ง ราคาทองหลุดลงแรง แล้วเด้งกลับมาทดสอบจุดเดิม',
    setup: 'หลังแท่งข่าวลงแรง ราคาเด้งกลับมาแตะแนวรับเดิม (ที่กลายเป็นแนวต้าน) และเริ่มมีแท่งปฏิเสธราคา',
    decisionAt: 20,
    candles: build(3625, [...calm(12, 12), [-24, 2, 6], [-9, 4, 5], [-6, 3, 4], [4, 4, 2], [6, 4, 2], [5, 3, 2], [3, 2, 1], [-5, 9, 2], [-14, 3, 5], [-12, 2, 5], [-8, 3, 3], [3, 3, 3], [-10, 2, 4], [-9, 2, 4]]),
    trap: 'BUY',
    best: 'SELL',
    partial: ['WAIT'],
    trapName: 'กับดักสวนเทรนด์หลังข่าวแรง',
    reveal: 'นี่คือเคสที่ "ตามน้ำ" ถูกต้อง: เด้งทดสอบแนวต้านเดิมแล้วถูกปฏิเสธ ราคาไหลต่อ คนที่รับมีดสวนเทรนด์ตอนเด้งโดนบีบ',
    lesson: 'ไม่ใช่ทุกเคสต้องรอ ถ้าโครงสร้างชัดและมีแท่งยืนยันที่จุดทดสอบ การเข้าตามน้ำพร้อมจุดตัดขาดทุนชัดเจนคือแผนที่ดี',
  },
];

export interface ScoreResult {
  points: number;
  grade: 'best' | 'partial' | 'trap' | 'miss';
  headline: string;
}

export function scoreChoice(c: TrapCase, choice: Choice): ScoreResult {
  if (choice === c.best) return { points: 10, grade: 'best', headline: 'ถูกต้อง — ตรงกับแผนที่มีวินัย' };
  if (c.partial.includes(choice)) return { points: 4, grade: 'partial', headline: 'พอใช้ — ทิศทางไม่ผิด แต่ยังเสี่ยงเกินไป' };
  if (choice === c.trap) return { points: -8, grade: 'trap', headline: `ติดกับดัก — ${c.trapName}` };
  return { points: -2, grade: 'miss', headline: 'พลาดโอกาส — ตัดสินใจไม่ตรงกับแผน' };
}

export const TRAINER_KEY = 'tlab_v7_trainer';

export interface TrainerState {
  score: number;
  played: number;
  streak: number;
  bestStreak: number;
  done: Record<string, Choice>;
}

export function loadTrainer(): TrainerState {
  try {
    const raw = localStorage.getItem(TRAINER_KEY);
    if (raw) return { score: 0, played: 0, streak: 0, bestStreak: 0, done: {}, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return { score: 0, played: 0, streak: 0, bestStreak: 0, done: {} };
}

export function saveTrainer(s: TrainerState) {
  try {
    localStorage.setItem(TRAINER_KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}
