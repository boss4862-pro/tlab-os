// Economic calendar model: ForexFactory weekly rows -> grouped, filterable events with a one-line gold read.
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
  kind: Kind;
}

type Kind = 'inflation' | 'jobs' | 'unemployment' | 'growth' | 'rates' | 'speech' | 'sentiment' | 'other';

const KIND_RULES: [Kind, RegExp][] = [
  ['unemployment', /unemployment|jobless|claims/i],
  ['jobs', /non[-\s]?farm|payroll|\bADP\b|employment change|JOLTS|job openings|earnings/i],
  ['inflation', /\bCPI\b|\bPPI\b|\bPCE\b|inflation|price index|prices/i],
  ['rates', /rate decision|funds rate|cash rate|bank rate|policy rate|FOMC|monetary policy|minutes/i],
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
      // ForexFactory marks bank holidays with impact "Holiday" and a midnight time.
      const allDay = feedImpact === 'Holiday';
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

/** +1 when a higher number usually strengthens the currency, -1 when it weakens it, 0 unknown. */
function higherIsStronger(kind: Kind): number {
  if (kind === 'unemployment') return -1;
  if (kind === 'inflation' || kind === 'jobs' || kind === 'growth' || kind === 'rates' || kind === 'sentiment') return 1;
  return 0;
}

export interface GoldRead {
  /** One short line: what the release tends to mean for gold. */
  line: string;
  tone: 'up' | 'down' | 'neutral';
  /** Result vs forecast, when the actual number is out. */
  result?: string;
}

/** One-line gold read. USD data moves gold inversely to the dollar; other currencies only through the dollar index. */
export function goldRead(e: CalEvent): GoldRead {
  const dir = higherIsStronger(e.kind);
  const isUsd = e.currency === 'USD';
  const a = parseNum(e.actual);
  const f = parseNum(e.forecast) ?? parseNum(e.previous);
  if (a !== null && f !== null && dir !== 0 && a !== f) {
    const stronger = (a > f ? 1 : -1) * dir > 0;
    const better = stronger ? 'สูงกว่าคาด' : 'ต่ำกว่าคาด';
    if (isUsd) {
      return stronger
        ? { line: `${better}: ดอลลาร์แข็ง มักกดดันทอง`, tone: 'down', result: 'ดอลลาร์แข็ง' }
        : { line: `${better}: ดอลลาร์อ่อน มักหนุนทอง`, tone: 'up', result: 'ดอลลาร์อ่อน' };
    }
    return { line: `${better}: ${e.currency} ${stronger ? 'แข็ง' : 'อ่อน'} ผลต่อทองผ่านดอลลาร์เล็กน้อย`, tone: 'neutral', result: `${e.currency} ${stronger ? 'แข็ง' : 'อ่อน'}` };
  }
  if (!isUsd) {
    if (e.kind === 'rates') return { line: `ดอกเบี้ย ${e.currency}: กระทบดอลลาร์และทองทางอ้อม`, tone: 'neutral' };
    return { line: 'กระทบทองทางอ้อมผ่านค่าเงินดอลลาร์', tone: 'neutral' };
  }
  switch (e.kind) {
    case 'inflation':
      return { line: 'เงินเฟ้อสูงกว่าคาด = ดอกเบี้ยสูงนาน กดดันทอง / ต่ำกว่าคาด หนุนทอง', tone: 'neutral' };
    case 'jobs':
      return { line: 'จ้างงานแข็งกว่าคาด กดดันทอง / อ่อนกว่าคาด หนุนทอง', tone: 'neutral' };
    case 'unemployment':
      return { line: 'ว่างงานสูงกว่าคาด หนุนทอง / ต่ำกว่าคาด กดดันทอง', tone: 'neutral' };
    case 'rates':
      return { line: 'ขึ้นหรือส่งสัญญาณคุมเข้ม กดดันทอง / ลดหรือผ่อนคลาย หนุนทอง', tone: 'neutral' };
    case 'speech':
      return { line: 'ถ้อยแถลง: น้ำเสียงคุมเข้มกดดันทอง น้ำเสียงผ่อนคลายหนุนทอง', tone: 'neutral' };
    case 'growth':
      return { line: 'เศรษฐกิจดีกว่าคาด ดอลลาร์แข็ง กดดันทอง / แย่กว่าคาด หนุนทอง', tone: 'neutral' };
    case 'sentiment':
      return { line: 'ความเชื่อมั่นดีกว่าคาด กดดันทองเล็กน้อย', tone: 'neutral' };
    default:
      return { line: 'ดูตัวเลขจริงเทียบคาดการณ์ ข้อมูลสหรัฐฯ แย่กว่าคาดมักหนุนทอง', tone: 'neutral' };
  }
}

/** Short playbook for the expanded row. Generic risk rules, not a trade signal. */
export function playbook(e: CalEvent): { before: string; after: string } {
  if (e.impact !== 'High') {
    return { before: 'ข่าวระดับกลาง/ต่ำ: ปกติไม่ต้องปรับแผน แต่ระวังถ้าตลาดบางช่วงเปิดตลาด', after: 'ใช้แผนเดิม ดูว่าราคายืนเหนือหรือใต้โซนสำคัญหลังข่าว' };
  }
  const blackout = e.kind === 'rates' || /non[-\s]?farm|payroll|\bCPI\b|FOMC/i.test(e.title) ? 15 : 10;
  return {
    before: `งดเปิดไม้ใหม่ ${blackout} นาทีก่อนข่าว เลื่อน SL ไปบังหน้าทุนถ้ามีกำไร และไม่ตั้ง Pending ใกล้ราคา`,
    after: `รอ ${blackout} นาทีหลังตัวเลขออก ให้แท่ง M15 ปิดยืนยันทิศ แล้วค่อยเข้าตามแผนพร้อม SL ชัดเจน`,
  };
}

export const CURRENCIES = ['USD', 'ALL', 'EUR', 'JPY', 'GBP'] as const;
