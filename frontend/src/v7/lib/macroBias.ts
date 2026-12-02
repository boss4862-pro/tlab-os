// TypeScript mirror of backend/engines/macro_bias.py (levels + changes, never self-contradicting).

export type MacroBias = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export interface MacroVerdict {
  bias: MacroBias;
  verdict_th: string;
  score: number;
  reasons_th: string[];
}

const price = (b: any): number | null => {
  const n = Number(b && typeof b === 'object' ? b.price : b);
  return Number.isFinite(n) && b !== null && b !== undefined ? n : null;
};
const chg = (b: any): number => {
  const n = Number(b && typeof b === 'object' ? b.change_pct : 0);
  return Number.isFinite(n) ? n : 0;
};

export function computeMacroBias(dxy?: any, us10y?: any, vix?: any, silver?: any): MacroVerdict {
  let score = 0;
  const reasons: string[] = [];

  const y = price(us10y);
  if (y !== null) {
    if (y >= 4.75) { score -= 2; reasons.push(`ผลตอบแทนพันธบัตรสหรัฐฯ 10 ปี ${y.toFixed(2)}% อยู่ระดับสูง กดดันทอง`); }
    else if (y >= 4.4) { score -= 1; reasons.push(`ผลตอบแทนพันธบัตร 10 ปี ${y.toFixed(2)}% ค่อนข้างสูง`); }
    else if (y <= 3.9) { score += 2; reasons.push(`ผลตอบแทนพันธบัตร 10 ปี ${y.toFixed(2)}% ต่ำ หนุนทอง`); }
    else if (y <= 4.2) { score += 1; reasons.push(`ผลตอบแทนพันธบัตร 10 ปี ${y.toFixed(2)}% ลดลง หนุนทอง`); }
    const yc = chg(us10y);
    if (yc <= -1) { score += 1; reasons.push('ยีลด์ลดลงในวันนี้'); }
    else if (yc >= 1) { score -= 1; reasons.push('ยีลด์เพิ่มขึ้นในวันนี้'); }
  }

  const d = price(dxy);
  if (d !== null) {
    if (d >= 104) { score -= 2; reasons.push(`ดัชนีดอลลาร์ ${d.toFixed(2)} แข็งค่า กดดันทอง`); }
    else if (d >= 102.5) { score -= 1; reasons.push(`ดัชนีดอลลาร์ ${d.toFixed(2)} ค่อนข้างแข็ง`); }
    else if (d <= 99) { score += 2; reasons.push(`ดัชนีดอลลาร์ ${d.toFixed(2)} อ่อนค่า หนุนทอง`); }
    else if (d <= 100.5) { score += 1; reasons.push(`ดัชนีดอลลาร์ ${d.toFixed(2)} ค่อนข้างอ่อน`); }
    const dc = chg(dxy);
    if (dc <= -0.2) { score += 1; reasons.push('ดอลลาร์อ่อนลงในวันนี้'); }
    else if (dc >= 0.2) { score -= 1; reasons.push('ดอลลาร์แข็งขึ้นในวันนี้'); }
  }

  const sc = chg(silver);
  if (sc >= 0.8) { score += 1; reasons.push('เงินนำตลาดโลหะมีค่าขึ้น'); }
  else if (sc <= -0.8) { score -= 1; reasons.push('เงินร่วง ตลาดโลหะมีค่าอ่อนแรง'); }
  if (chg(vix) >= 8) { score += 1; reasons.push('ความกลัวตลาดพุ่ง (VIX) มีแรงซื้อที่หลบภัย'); }

  if (score >= 2) return { bias: 'BULLISH', verdict_th: 'มหภาคหนุนทอง — ดอลลาร์และยีลด์เอื้อให้ทองขึ้น', score, reasons_th: reasons };
  if (score <= -2) return { bias: 'BEARISH', verdict_th: 'มหภาคกดดันทอง — ดอลลาร์และ/หรือยีลด์อยู่ระดับสูง', score, reasons_th: reasons };
  return { bias: 'NEUTRAL', verdict_th: 'มหภาคเป็นกลาง — ปัจจัยหนุนและกดดันหักล้างกัน', score, reasons_th: reasons };
}
