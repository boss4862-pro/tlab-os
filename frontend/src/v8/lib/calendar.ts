// Economic calendar model: TradingView/FF rows -> grouped, filterable events with gold impact read.
import { effectiveImpact, isGoldRelevant } from '../../v7/lib/newsPriority';
import { zoneParts } from './market';

export type Impact = 'High' | 'Medium' | 'Low' | 'Holiday';

export interface CalEvent {
  id: string;
  ts: number;
  dayKey: string; // YYYY-MM-DD in Thai time
  timeIct: string; // HH:MM, or "ทั้งวัน"
  allDay: boolean;
  currency: string;
  title: string;
  impact: Impact;
  goldRelevant: boolean;
  forecast: string;
  previous: string;
  actual: string;
  goldBias?: 'bullish' | 'bearish' | 'neutral';
  goldNoteTh?: string;
  source?: string;
  kind: Kind;
}

type Kind = 'inflation' | 'jobs' | 'unemployment' | 'growth' | 'rates' | 'speech' | 'sentiment' | 'other';

const KIND_RULES: [Kind, RegExp][] = [
  ['unemployment', /unemployment|jobless|claims/i],
  ['jobs', /non[-\s]?farm|payroll|\bADP\b|employment change|JOLTS|job openings|earnings/i],
  ['inflation', /\bCPI\b|\bPPI\b|\bPCE\b|inflation|price index|prices/i],
  ['rates', /rate decision|funds rate|cash rate|bank rate|policy rate|FOMC|monetary policy|minutes|interest rate/i],
  ['speech', /speaks|speech|testifies|press conference|chair|governor|president/i],
  ['growth', /\bGDP\b|retail sales|\bPMI\b|\bISM\b|industrial|manufacturing|durable|housing|trade balance|production/i],
  ['sentiment', /sentiment|confidence|\bZEW\b|\bIfo\b/i],
];

export function kindOf(title: string): Kind {
  for (const [k, re] of KIND_RULES) if (re.test(title)) return k;
  return 'other';
}

const pad = (n: number) => String(n).padStart(2, '0');

export function ictDayKey(ms: number): string {
  const d = new Date(ms + 7 * 3600000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function buildEvents(raw: any[]): CalEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, i): CalEvent | null => {
      const ts = Date.parse(String(item?.date || ''));
      if (!Number.isFinite(ts)) return null;
      const title = String(item.title || '').trim();
      const currency = String(item.country || '').toUpperCase();
      const feedImpact = String(item.impact || 'Low');
      const impact: Impact = feedImpact === 'Holiday' ? 'Holiday' : effectiveImpact(title, currency, feedImpact);
      const p = zoneParts(ts, 'Asia/Bangkok');
      const allDay = feedImpact === 'Holiday';
      const gb = item.gold_bias;
      return {
        id: `${ts}-${currency}-${i}`,
        ts,
        dayKey: ictDayKey(ts),
        timeIct: allDay ? 'ทั้งวัน' : `${pad(p.hour)}:${pad(p.minute)}`,
        allDay,
        currency,
        title,
        impact,
        goldRelevant: isGoldRelevant(title, currency),
        forecast: String(item.forecast || '').trim(),
        previous: String(item.previous || '').trim(),
        actual: String(item.actual || '').trim(),
        goldBias: gb === 'bullish' || gb === 'bearish' || gb === 'neutral' ? gb : undefined,
        goldNoteTh: item.gold_note_th ? String(item.gold_note_th).trim() : undefined,
        source: item.source ? String(item.source) : undefined,
        kind: kindOf(title),
      };
    })
    .filter((e): e is CalEvent => e !== null)
    .sort((a, b) => a.ts - b.ts || (a.currency === 'USD' ? -1 : 0) - (b.currency === 'USD' ? -1 : 0));
}

export function parseNum(s?: string | null): number | null {
  if (!s) return null;
  const m = String(s).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  let n = parseFloat(m[0]);
  if (/[Kk]\b/.test(s)) n *= 1e3;
  if (/[Mm]\b/.test(s)) n *= 1e6;
  if (/[Bb]\b/.test(s)) n *= 1e9;
  return Number.isFinite(n) ? n : null;
}

function higherIsStronger(kind: Kind): number {
  if (kind === 'unemployment') return -1;
  if (kind === 'inflation' || kind === 'jobs' || kind === 'growth' || kind === 'rates' || kind === 'sentiment') return 1;
  return 0;
}

export interface GoldRead {
  line: string;
  tone: 'up' | 'down' | 'neutral';
  result?: string;
}

export function goldRead(e: CalEvent): GoldRead {
  if (e.actual && e.goldBias) {
    if (e.goldBias === 'bullish') {
      return { line: e.goldNoteTh || 'ตัวเลขจริงหนุนทองคำผ่านดอลลาร์อ่อนค่า', tone: 'up', result: 'หนุนทอง' };
    }
    if (e.goldBias === 'bearish') {
      return { line: e.goldNoteTh || 'ตัวเลขจริงกดดันทองคำผ่านดอลลาร์แข็งค่า', tone: 'down', result: 'กดดันทอง' };
    }
    return { line: e.goldNoteTh || 'ตัวเลขจริงใกล้เคียงคาด ผลต่อทองเป็นกลาง', tone: 'neutral', result: 'ตามคาด' };
  }

  const dir = higherIsStronger(e.kind);
  const isUsd = e.currency === 'USD';
  const a = parseNum(e.actual);
  const f = parseNum(e.forecast) ?? parseNum(e.previous);
  if (a !== null && f !== null && dir !== 0 && a !== f) {
    const stronger = (a > f ? 1 : -1) * dir > 0;
    const better = stronger ? 'สูงกว่าคาด' : 'ต่ำกว่าคาด';
    if (isUsd) {
      return stronger
        ? { line: `${better}: ดอลลาร์แข็ง มักกดดันทอง`, tone: 'down', result: 'กดดันทอง' }
        : { line: `${better}: ดอลลาร์อ่อน มักหนุนทอง`, tone: 'up', result: 'หนุนทอง' };
    }
    return {
      line: `${e.currency} ${better} — กระทบทองทางอ้อมผ่านค่าเงินดอลลาร์`,
      tone: 'neutral',
      result: stronger ? `${e.currency} แข็ง` : `${e.currency} อ่อน`,
    };
  }
  if (a !== null && f !== null && a === f) {
    return { line: 'ออกตามคาด — ตลาดมักกลับไปตามเทรนด์เดิมหลังผันผวนช่วงแรก', tone: 'neutral', result: 'ตามคาด' };
  }
  if (!isUsd) {
    return { line: `ข่าวของ ${e.currency} กระทบดัชนีดอลลาร์ทางอ้อม ไม่ค่อยเปลี่ยนเทรนด์ทองหลัก`, tone: 'neutral' };
  }
  switch (e.kind) {
    case 'inflation':
      return { line: 'สูงกว่าคาด = กดดันทอง (เฟดลดดอกเบี้ยช้า) · ต่ำกว่าคาด = หนุนทอง', tone: 'neutral' };
    case 'jobs':
      return { line: 'จ้างงานแกร่งกว่าคาด = กดดันทอง · อ่อนกว่าคาด = หนุนทอง', tone: 'neutral' };
    case 'unemployment':
      return { line: 'คนว่างงานสูงกว่าคาด = หนุนทอง · ต่ำกว่าคาด = กดดันทอง', tone: 'neutral' };
    case 'rates':
      return { line: 'ถ้อยคำเข้มงวดกดดันทอง · ส่งสัญญาณลดดอกเบี้ยหนุนทอง', tone: 'neutral' };
    case 'growth':
      return { line: 'เศรษฐกิจโตแรงกว่าคาดมักหนุนดอลลาร์และกดดันทอง · อ่อนกว่าคาดหนุนทอง', tone: 'neutral' };
    case 'speech':
      return { line: 'ฟังน้ำเสียงเรื่องดอกเบี้ยและเงินเฟ้อ ราคามักสะบัดเร็วทั้งสองทาง', tone: 'neutral' };
    case 'sentiment':
      return { line: 'ความเชื่อมั่นสูงกว่าคาดหนุนดอลลาร์ · ต่ำกว่าคาดหนุนทอง', tone: 'neutral' };
    default:
      return { line: 'เทียบตัวเลขจริงกับคาดการณ์และดูทิศทางดอลลาร์ช่วง 15 นาทีแรก', tone: 'neutral' };
  }
}

export interface Playbook {
  before: string;
  after: string;
}

export function playbook(e: CalEvent): Playbook {
  if (e.impact === 'Holiday') {
    return {
      before: 'ตลาดประเทศนี้หยุด สภาพคล่องช่วงเซสชันนั้นจะบางกว่าปกติ',
      after: 'ระวังการหลุดกรอบหลอกตอนวอลุ่มบาง รอเซสชันถัดไปเปิดยืนยัน',
    };
  }
  if (e.currency !== 'USD') {
    return {
      before: 'ทองคำมักไม่สะบัดแรงเท่าข่าวสหรัฐฯ แต่หากออกห่างคาดมากอาจดึง DXY ขยับ',
      after: 'ดูแค่ว่า DXY หลุดกรอบหรือไม่ก่อนปรับแผนทอง',
    };
  }
  if (e.kind === 'rates' || e.kind === 'speech') {
    return {
      before: 'ลดขนาดไม้หรือพักรอก่อนเวลา 15 นาที เพราะสเปรดขยายและแท่งแรกมักหลอกทั้งสองฝั่ง',
      after: 'รอจบถ้อยแถลงและรอแท่ง M15 ปิดยืนยันทิศทางจริงก่อนค่อยวางแผนเข้า',
    };
  }
  if (e.impact === 'High') {
    return {
      before: 'หลีกเลี่ยงการเปิดไม้ใหม่ก่อนประกาศ 15 นาที และอย่าตั้ง SL แคบกว่าความผันผวนช่วงข่าว',
      after: 'ปล่อยให้แท่ง 5–15 นาทีแรกเคลียร์สภาพคล่องก่อน แล้วค่อยดูโครงสร้าง H1 ว่ายังไปทางเดียวกับแผนหรือไม่',
    };
  }
  return {
    before: 'ความผันผวนระดับกลาง ยังเทรดตามแผนเดิมได้แต่ไม่ควรไล่ราคานาทีประกาศ',
    after: 'ใช้ยืนยันภาพรวมร่วมกับข่าวแรงหลักของสัปดาห์',
  };
}

export const CURRENCIES = ['ALL', 'USD', 'EUR', 'GBP', 'JPY', 'CNY', 'AUD', 'CAD'] as const;
