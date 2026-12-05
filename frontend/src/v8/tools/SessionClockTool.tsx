import { useMemo, useRef } from 'react';
import {
  SESSIONS,
  countdown,
  goldMarketState,
  ictClock,
  ictDateShort,
  msUntilGoldOpen,
  nextSessionChange,
  sessionIctRange,
  useNow,
  zoneParts,
  type SessionDef,
} from '../lib/market';
import { fin, fmt } from './util';

type Iv = [number, number];
const pad = (n: number) => String(n).padStart(2, '0');
const hm = (h: number) => {
  const t = Math.round((((h % 24) + 24) % 24) * 60);
  return `${pad(Math.floor(t / 60) % 24)}:${pad(t % 60)}`;
};
const toIv = (r: { from: number; to: number }): Iv[] => (r.from < r.to ? [[r.from, r.to]] : [[r.from, 24], [0, r.to]]);
function intersect(a: Iv[], b: Iv[]): Iv[] {
  const out: Iv[] = [];
  for (const x of a) for (const y of b) {
    const s = Math.max(x[0], y[0]);
    const e = Math.min(x[1], y[1]);
    if (e - s > 0.01) out.push([s, e]);
  }
  return out;
}
const left = (h: number) => `${(h / 24) * 100}%`;
const width = (iv: Iv) => `${((iv[1] - iv[0]) / 24) * 100}%`;

/** First minute after ms when gold is no longer open (daily break or weekend). */
function nextGoldClose(ms: number): number {
  const start = Math.ceil(ms / 60000) * 60000;
  for (let t = start; t < ms + 7 * 86400000; t += 60000) if (goldMarketState(t) !== 'open') return t;
  return ms;
}

interface HourBar {
  hour: number;
  avg: number;
}

function readProfile(termData: any): { bars: HourBar[]; symbol: string } | null {
  const list = termData?.vol_clock?.hourly_profile;
  if (!Array.isArray(list) || list.length !== 24) return null;
  const bars: HourBar[] = list.map((x: any, i: number) => ({ hour: Number.isInteger(x?.hour) ? x.hour : i, avg: Number(x?.avg_range) }));
  if (!bars.every((b) => fin(b.avg) && b.avg >= 0) || !bars.some((b) => b.avg > 0)) return null;
  return { bars, symbol: String(termData?.market?.symbol || '') };
}

export function SessionClockTool({ termData }: { termData: any }) {
  const now = useNow(1000);
  const ict = zoneParts(now, 'Asia/Bangkok');
  const nowH = ict.hour + ict.minute / 60 + ict.second / 3600;
  const state = goldMarketState(now);

  // Minute-by-minute searches are cached until the moment they point to has passed.
  const cache = useRef<{ sessions: Record<string, { opening: boolean; at: number }>; gold: { state: string; at: number } | null }>({ sessions: {}, gold: null });
  const sessions = SESSIONS.map((s) => {
    let c = cache.current.sessions[s.id];
    if (!c || now >= c.at) {
      c = nextSessionChange(s, now);
      cache.current.sessions[s.id] = c;
    }
    return { s, open: !c.opening, at: c.at, range: sessionIctRange(s, now) };
  });
  let gold = cache.current.gold;
  if (!gold || gold.state !== state || now >= gold.at) {
    gold = { state, at: state === 'open' ? nextGoldClose(now) : now + msUntilGoldOpen(now) };
    cache.current.gold = gold;
  }

  const byId = (id: SessionDef['id']) => sessions.find((x) => x.s.id === id)!;
  const london = byId('london');
  const ny = byId('newyork');
  const tokyo = byId('tokyo');
  const overlap = intersect(toIv(london.range), toIv(ny.range));
  const inOverlap = state === 'open' && london.open && ny.open;

  const profile = useMemo(() => readProfile(termData), [termData]);
  const top3 = useMemo(() => (profile ? [...profile.bars].sort((a, b) => b.avg - a.avg).slice(0, 3).map((b) => b.hour) : []), [profile]);
  const maxAvg = profile ? Math.max(...profile.bars.map((b) => b.avg)) : 0;

  const stateBadge =
    state === 'open' ? (
      <span className="v8-badge green">ตลาดทองเปิด · ปิดพักใน {countdown(gold.at - now)}</span>
    ) : state === 'daily-break' ? (
      <span className="v8-badge orange">พักตลาดรายวัน · เปิดใน {countdown(gold.at - now)}</span>
    ) : (
      <span className="v8-badge orange">ปิดสุดสัปดาห์ · เปิดใน {countdown(gold.at - now)}</span>
    );

  return (
    <div className="tl-stack">
      <section className="v8-card">
        <div className="tl-clock-head">
          <div>
            <div className="v8-eyebrow">เวลาประเทศไทย</div>
            <div className="tl-clock v8-num">{ictClock(now)}</div>
            <div className="v8-muted">{ictDateShort(now)}</div>
          </div>
          <div className="tl-clock-side">
            {stateBadge}
            {inOverlap && <span className="v8-badge gold">อยู่ในช่วง London–NY Overlap</span>}
          </div>
        </div>

        <div className="tl-tl">
          <div className="tl-tl-row tl-tl-axis">
            <span />
            <div className="tl-track-axis">
              {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
                <i key={h} style={{ left: left(h) }}>
                  {pad(h % 24 === 0 && h ? 24 : h)}
                </i>
              ))}
            </div>
          </div>
          <div className="tl-tl-body">
            {sessions.map(({ s, range, open }) => (
              <div className="tl-tl-row" key={s.id}>
                <span className="tl-tl-name">{s.nameTh}</span>
                <div className="tl-track">
                  {toIv(range).map((iv, i) => (
                    <i key={i} className={`tl-seg${open ? ' on' : ''}`} style={{ left: left(iv[0]), width: width(iv), background: s.color }} />
                  ))}
                </div>
              </div>
            ))}
            <div className="tl-tl-over">
              <span />
              <div className="tl-track-free">
                {overlap.map((iv, i) => (
                  <i key={i} className="tl-kz" style={{ left: left(iv[0]), width: width(iv) }} />
                ))}
                <i className="tl-now" style={{ left: left(nowH) }} />
              </div>
            </div>
          </div>
          <div className="tl-legend">
            <span><i className="tl-kz-key" /> Killzone London–NY {overlap.length ? overlap.map((iv) => `${hm(iv[0])}–${hm(iv[1])}`).join(', ') : '—'} น.</span>
            <span><i className="tl-now-key" /> ตอนนี้ {hm(nowH)} น.</span>
          </div>
        </div>
      </section>

      <section className="v8-card flush">
        <div className="v8-table-wrap">
          <table className="v8-table">
            <thead>
              <tr>
                <th>เซสชัน</th>
                <th>เวลาไทย</th>
                <th>สถานะ</th>
                <th className="num">นับถอยหลัง</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map(({ s, range, open, at }) => (
                <tr key={s.id}>
                  <td>
                    <span className="tl-swatch" style={{ background: s.color }} />
                    {s.nameTh} <span className="v8-muted v8-small">{s.name}</span>
                  </td>
                  <td className="v8-num">
                    {hm(range.from)}–{hm(range.to)}
                  </td>
                  <td>{open ? <span className="v8-badge green">เปิด</span> : <span className="v8-badge">ปิด</span>}</td>
                  <td className="num">
                    <span className="v8-muted v8-small">{open ? 'ปิดใน ' : 'เปิดใน '}</span>
                    {countdown(at - now)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="v8-card">
        <div className="v8-card-head">
          <div>
            <h3>ช่วงเวลาที่ทองวิ่งแรง</h3>
            <p>{profile ? `ค่าเฉลี่ยกรอบ High–Low ต่อชั่วโมง (เวลาไทย) จากแท่ง H1 ล่าสุด${profile.symbol ? ` ของ ${profile.symbol}` : ''}` : 'ยังไม่มีข้อมูลความผันผวนรายชั่วโมงล่าสุด'}</p>
          </div>
        </div>
        {profile && (
          <>
            <div className="tl-bars" role="img" aria-label="กราฟความผันผวนรายชั่วโมง">
              {profile.bars.map((b) => (
                <i
                  key={b.hour}
                  title={`${pad(b.hour)}:00 · เฉลี่ย $${fmt(b.avg)}`}
                  className={`${b.hour === ict.hour ? 'now' : ''} ${top3.includes(b.hour) ? 'top' : ''}`}
                  style={{ height: `${maxAvg > 0 ? Math.max(3, (b.avg / maxAvg) * 100) : 3}%` }}
                />
              ))}
            </div>
            <div className="tl-bars-axis">
              {profile.bars.map((b) => (
                <span key={b.hour}>{b.hour % 3 === 0 ? pad(b.hour) : ''}</span>
              ))}
            </div>
            <p className="tl-hint tl-mt">
              ชั่วโมงที่แกว่งแรงสุด: {top3.map((h) => `${pad(h)}:00`).join(', ')} · ชั่วโมงนี้ ({pad(ict.hour)}:00) เฉลี่ย $
              {fmt(profile.bars.find((b) => b.hour === ict.hour)?.avg)}
            </p>
          </>
        )}
        <ul className="tl-list">
          <li>
            <b>เอเชีย ({hm(tokyo.range.from)}–{hm(tokyo.range.to)} น.)</b> ราคามักแกว่งในกรอบแคบ ใช้ทำกรอบ High/Low ไว้อ้างอิง
          </li>
          <li>
            <b>เปิดลอนดอน ({hm(london.range.from)} น.)</b> ช่วงแรกมักกวาด High/Low ของฝั่งเอเชียก่อนเลือกทาง
          </li>
          <li>
            <b>London–NY Overlap ({overlap.length ? overlap.map((iv) => `${hm(iv[0])}–${hm(iv[1])}`).join(', ') : '—'} น.)</b> สภาพคล่องสูงสุดของวัน
            ข่าวเศรษฐกิจสหรัฐฯ ส่วนใหญ่ออกช่วงต้นของนิวยอร์ก เช็กปฏิทินข่าวก่อนเข้าไม้
          </li>
          <li>
            <b>ก่อนปิดนิวยอร์ก</b> สภาพคล่องบางลง สเปรดมักกว้างช่วงพักตลาดรายวัน
          </li>
        </ul>
      </section>
    </div>
  );
}
