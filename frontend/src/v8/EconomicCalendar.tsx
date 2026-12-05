import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { loadPublicFeed, subscribeFeedChanges } from '../lib/feeds';
import { buildEvents, CURRENCIES, goldRead, ictDayKey, parseNum, playbook, type CalEvent } from './lib/calendar';
import { countdown, useNow } from './lib/market';
import { NewsWire } from './NewsWire';
import { PastMacroCard } from './PastMacroCard';
import type { Persona } from '../v7/prefs';
import type { ThaiGoldCtx } from './lib/thaiGold';
import './calendar.css';

type DayFilter = 'past' | 'today' | 'tomorrow' | 'week' | 'nextWeek' | string;
const DAY_TH = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const DAY_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const MONTH_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const IMPACT_TH: Record<string, string> = { High: 'ข่าวแรง', Medium: 'ปานกลาง', Low: 'เบา', Holiday: 'วันหยุด' };

function keyToDate(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function dayLabel(key: string) {
  const d = keyToDate(key);
  return `วัน${DAY_TH[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_TH[d.getUTCMonth()]}`;
}
function shiftKey(key: string, days: number) {
  return ictDayKey(keyToDate(key).getTime() - 7 * 3600000 + days * 86400000 + 12 * 3600000);
}
function weekMonday(key: string) {
  const d = keyToDate(key);
  return shiftKey(key, d.getUTCDay() === 0 ? -6 : 1 - d.getUTCDay());
}

function useCalendarRaw() {
  const [raw, setRaw] = useState<any[] | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let stop = false;
    const run = async () => {
      const d = await loadPublicFeed<any[]>('calendar.json', (x) => Array.isArray(x) && x.length > 0);
      if (stop) return;
      if (d) setRaw(d);
      setLoading(false);
    };
    run();
    const t = window.setInterval(run, 5 * 60_000);
    const off = subscribeFeedChanges((c) => {
      if (c.table === 'market_feeds' && c.key === 'calendar') run();
    });
    return () => {
      stop = true;
      window.clearInterval(t);
      off();
    };
  }, []);
  return { raw, loading };
}

const fmtVal = (v: string) => (v ? v : '—');

function NumberBars({ e }: { e: CalEvent }) {
  const items = [
    { k: 'ก่อนหน้า', v: parseNum(e.previous), s: e.previous },
    { k: 'คาดการณ์', v: parseNum(e.forecast), s: e.forecast },
    { k: 'ตัวจริง', v: parseNum(e.actual), s: e.actual },
  ].filter((x) => x.v !== null);
  if (items.length < 2) return <p className="v8-muted v8-small">รายการนี้ไม่มีตัวเลขให้เทียบ (เช่น ถ้อยแถลงหรือรายงาน) ให้ดูน้ำเสียงและปฏิกิริยาราคา</p>;
  const max = Math.max(...items.map((x) => Math.abs(x.v as number))) || 1;
  return (
    <div className="ec-bars">
      {items.map((x) => (
        <div key={x.k} className={`ec-bar ${x.k === 'ตัวจริง' ? 'actual' : x.k === 'คาดการณ์' ? 'fc' : ''}`}>
          <span>{x.k}</span>
          <i><b style={{ width: `${Math.max(4, (Math.abs(x.v as number) / max) * 100)}%` }} /></i>
          <em className="v8-num">{x.s}</em>
        </div>
      ))}
    </div>
  );
}

function EventRow({ e, now, open, onToggle }: { e: CalEvent; now: number; open: boolean; onToggle: () => void }) {
  const read = goldRead(e);
  const left = e.ts - now;
  const released = left <= 0;
  const soon = !released && left < 24 * 3600000;
  const pb = open ? playbook(e) : null;
  const hasActual = Boolean(e.actual);
  const actualTone = hasActual ? (read.tone === 'up' ? 'up' : read.tone === 'down' ? 'down' : '') : '';
  return (
    <div className={`ec-row ${open ? 'open' : ''} ${released ? 'past' : ''} imp-${e.impact.toLowerCase()}`}>
      <button className="ec-line" onClick={onToggle} aria-expanded={open}>
        <span className="ec-time v8-num">{e.timeIct}</span>
        <span className="ec-imp" title={IMPACT_TH[e.impact]} />
        <span className="ec-cur">{e.currency}</span>
        <span className="ec-title">
          <b>{e.title}</b>
          {e.goldRelevant && <em className="v8-badge gold">กระทบทอง</em>}
        </span>
        <span className={`ec-num v8-num ec-actual ${actualTone}`}>{fmtVal(e.actual)}</span>
        <span className="ec-num v8-num ec-fc">{fmtVal(e.forecast)}</span>
        <span className="ec-num v8-num ec-prev">{fmtVal(e.previous)}</span>
        <span className={`ec-effect ${read.tone}`}>
          {soon ? (
            <span className="ec-cd v8-num">อีก {countdown(left)}</span>
          ) : hasActual && read.result ? (
            <span className={`v8-badge ${read.tone === 'up' ? 'green' : read.tone === 'down' ? 'red' : ''}`}>{read.result}</span>
          ) : released ? (
            <span className="v8-muted">{read.result || 'ออกแล้ว'}</span>
          ) : (
            <span className="v8-muted">{e.impact === 'High' ? 'รอประกาศ' : '—'}</span>
          )}
        </span>
        <ChevronDown size={15} className="ec-chev" />
      </button>
      {open && pb && (
        <div className="ec-detail v8-fade-in">
          <div className="ec-detail-grid">
            <div>
              <div className="v8-label">ผลต่อทอง</div>
              <p className={`ec-read ${read.tone}`}>{read.line}</p>
              <div className="v8-label">ก่อนข่าว</div>
              <p>{pb.before}</p>
              <div className="v8-label">หลังข่าว</div>
              <p>{pb.after}</p>
            </div>
            <div>
              <div className="v8-label">เทียบตัวเลข</div>
              <NumberBars e={e} />
              <p className="v8-muted v8-small ec-when">
                {dayLabel(e.dayKey)} · {e.timeIct} น. (เวลาไทย) · ระดับ {IMPACT_TH[e.impact]}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export const EconomicCalendar: React.FC<{
  isAdmin?: boolean;
  termData?: any;
  showNews?: boolean;
  persona?: Persona;
  thaiGoldCtx?: ThaiGoldCtx;
}> = ({
  isAdmin = false,
  termData,
  showNews = true,
  persona = 'thai',
  thaiGoldCtx,
}) => {
  const now = useNow(1000);
  const { raw, loading } = useCalendarRaw();
  const [day, setDay] = useState<DayFilter>('week');
  const [highOnly, setHighOnly] = useState(true);
  const [cur, setCur] = useState<(typeof CURRENCIES)[number]>('ALL');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const events = useMemo(() => buildEvents(raw || []), [raw]);
  const todayKey = ictDayKey(now);
  const tomorrowKey = shiftKey(todayKey, 1);
  const thisMon = weekMonday(todayKey);
  const nextMon = shiftKey(thisMon, 7);
  const nextSun = shiftKey(nextMon, 6);

  // Anchor the 7-day strip to the selected week (next week when nextWeek filter is active; otherwise current/majority week)
  const activeMonday = useMemo(() => {
    if (day === 'nextWeek') return nextMon;
    const thisWeekCount = events.filter((e) => weekMonday(e.dayKey) === thisMon).length;
    if (thisWeekCount > 0) return thisMon;
    const counts = new Map<string, number>();
    for (const e of events) {
      const mon = weekMonday(e.dayKey);
      counts.set(mon, (counts.get(mon) || 0) + 1);
    }
    let monday = thisMon;
    let bestCount = -1;
    for (const [mon, cnt] of counts.entries()) {
      if (cnt > bestCount || (cnt === bestCount && mon > monday)) {
        bestCount = cnt;
        monday = mon;
      }
    }
    return monday;
  }, [events, day, thisMon, nextMon]);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const key = shiftKey(activeMonday, i);
      const d = keyToDate(key);
      const dayEvents = events.filter((e) => e.dayKey === key);
      return {
        key,
        short: DAY_SHORT[d.getUTCDay()],
        num: d.getUTCDate(),
        high: dayEvents.some((e) => e.impact === 'High'),
        count: dayEvents.length,
      };
    });
  }, [events, activeMonday]);

  const nextHigh = useMemo(() => {
    const upcoming = events.filter((e) => e.impact === 'High' && e.ts > now - 60_000);
    return upcoming.find((e) => e.currency === 'USD' && e.ts === upcoming[0]?.ts) || upcoming[0] || null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, Math.floor(now / 60000)]);

  const pastWithActualCount = useMemo(
    () => events.filter((e) => e.ts <= now && Boolean(e.actual) && (!highOnly || e.impact === 'High')).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, highOnly, Math.floor(now / 60000)]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = events.filter((e) => {
      if (highOnly && e.impact !== 'High') return false;
      if (cur !== 'ALL' && e.currency !== cur) return false;
      if (day === 'past' && !(e.ts <= now && Boolean(e.actual))) return false;
      if (day === 'today' && e.dayKey !== todayKey) return false;
      if (day === 'tomorrow' && e.dayKey !== tomorrowKey) return false;
      if (day === 'nextWeek' && (e.dayKey < nextMon || e.dayKey > nextSun)) return false;
      if (day !== 'week' && day !== 'past' && day !== 'today' && day !== 'tomorrow' && day !== 'nextWeek' && e.dayKey !== day) return false;
      if (needle && !`${e.title} ${e.currency}`.toLowerCase().includes(needle)) return false;
      return true;
    });
    return day === 'past' ? [...list].sort((a, b) => b.ts - a.ts) : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, highOnly, cur, day, q, todayKey, tomorrowKey, nextMon, nextSun, Math.floor(now / 60000)]);

  const groups = useMemo(() => {
    const m = new Map<string, CalEvent[]>();
    for (const e of filtered) m.set(e.dayKey, [...(m.get(e.dayKey) || []), e]);
    return [...m.entries()].map(([key, list]) => ({
      key,
      list,
      high: events.filter((e) => e.dayKey === key && e.impact === 'High').length,
    }));
  }, [filtered, events]);

  const range = weekDays.length
    ? (() => {
        const m0 = keyToDate(weekDays[0].key).getUTCMonth();
        const m6 = keyToDate(weekDays[6].key).getUTCMonth();
        return m0 === m6
          ? `${weekDays[0].num} – ${weekDays[6].num} ${MONTH_TH[m6]}`
          : `${weekDays[0].num} ${MONTH_TH[m0]} – ${weekDays[6].num} ${MONTH_TH[m6]}`;
      })()
    : '';
  const nh = nextHigh;
  const nhRead = nh ? goldRead(nh) : null;

  return (
    <div className="v8-page ec">
      {/* Hero: next high-impact release with a live countdown */}
      <section className="ec-hero v8-card">
        {nh ? (
          <>
            <div className="ec-hero-main">
              <div className="v8-row">
                <span className="v8-eyebrow">ข่าวแรงถัดไป</span>
                <span className="v8-badge red">{IMPACT_TH[nh.impact]}</span>
                <span className="v8-badge">{nh.currency}</span>
              </div>
              <h2>{nh.title}</h2>
              <div className="ec-hero-meta">
                <span>{dayLabel(nh.dayKey)} · {nh.timeIct} น.</span>
                <span>คาดการณ์ <b className="v8-num">{fmtVal(nh.forecast)}</b></span>
                <span>ก่อนหน้า <b className="v8-num">{fmtVal(nh.previous)}</b></span>
              </div>
              {nhRead && <p className={`ec-read ${nhRead.tone}`}>{nhRead.line}</p>}
            </div>
            <div className="ec-hero-cd">
              <span>{nh.ts - now > 0 ? 'นับถอยหลัง' : 'กำลังประกาศ'}</span>
              <b className="v8-num">{countdown(nh.ts - now)}</b>
              <small>ชม. : นาที : วินาที</small>
            </div>
          </>
        ) : (
          <div className="ec-hero-main">
            <span className="v8-eyebrow">ข่าวแรงถัดไป</span>
            <h2>{loading ? 'กำลังโหลดปฏิทินข่าว' : 'ช่วงนี้ยังไม่มีข่าวแรงถัดไป'}</h2>
            {!loading && <p className="v8-muted">ปฏิทินสัปดาห์ถัดไปจะอัปเดตอัตโนมัติทุก 3 ชั่วโมง</p>}
          </div>
        )}
      </section>

      {/* Past Macro Actuals Summary Card */}
      <PastMacroCard termData={termData} compact />

      {/* Filters */}
      <section className="ec-filters">
        <div className="v8-row">
          <div className="v8-seg" role="tablist" aria-label="เลือกช่วงเวลา">
            <button className={day === 'week' ? 'on' : ''} onClick={() => setDay('week')}>ทั้งหมด (±7 วัน)</button>
            <button className={day === 'past' ? 'on' : ''} onClick={() => setDay('past')}>
              ผ่านมาแล้ว (มีตัวเลขจริง{pastWithActualCount ? ` · ${pastWithActualCount}` : ''})
            </button>
            <button className={day === 'today' ? 'on' : ''} onClick={() => setDay('today')}>วันนี้</button>
            <button className={day === 'tomorrow' ? 'on' : ''} onClick={() => setDay('tomorrow')}>พรุ่งนี้</button>
            <button className={day === 'nextWeek' ? 'on' : ''} onClick={() => setDay('nextWeek')}>สัปดาห์หน้า</button>
          </div>
          <div className="ec-days" aria-label="เลือกวันในสัปดาห์">
            {weekDays.map((d) => (
              <button
                key={d.key}
                className={`${day === d.key ? 'on' : ''} ${d.key === todayKey ? 'today' : ''}`}
                onClick={() => setDay(day === d.key ? 'week' : d.key)}
                title={`${d.count} รายการ`}
              >
                <span>{d.short}</span>
                <b className="v8-num">{d.num}</b>
                {d.high && <i />}
              </button>
            ))}
          </div>
        </div>
        <div className="v8-row">
          <div className="v8-seg">
            <button className={highOnly ? 'on' : ''} onClick={() => setHighOnly(true)}>ข่าวแรงเท่านั้น</button>
            <button className={!highOnly ? 'on' : ''} onClick={() => setHighOnly(false)}>ทั้งหมด</button>
          </div>
          <div className="v8-seg">
            {CURRENCIES.map((c) => (
              <button key={c} className={cur === c ? 'on' : ''} onClick={() => setCur(c)}>
                {c === 'ALL' ? 'ทุกสกุล' : c}
              </button>
            ))}
          </div>
          <label className="ec-search">
            <Search size={14} />
            <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="ค้นหาข่าว เช่น FOMC, NFP, CPI" aria-label="ค้นหาข่าว" />
          </label>
        </div>
      </section>

      {/* Table */}
      <section className="v8-card flush ec-table">
        <div className="ec-head">
          <span>เวลา (ไทย)</span>
          <span />
          <span>สกุล</span>
          <span>ข่าว</span>
          <span className="r">จริง</span>
          <span className="r">คาด</span>
          <span className="r ec-prev">ก่อนหน้า</span>
          <span className="r">ผลต่อทอง</span>
          <span />
        </div>
        {loading && !raw && (
          <div className="ec-loading">
            {[0, 1, 2, 3].map((i) => <div key={i} className="v8-skeleton" style={{ height: 22, margin: '14px 18px' }} />)}
          </div>
        )}
        {!loading && !groups.length && <div className="v8-empty">{raw ? 'ไม่มีข่าวตามตัวกรองนี้' : 'ไม่มีข้อมูลปฏิทินข่าวล่าสุด'}</div>}
        {groups.map((g) => (
          <div key={g.key} className="ec-group">
            <div className={`ec-day ${g.key === todayKey ? 'today' : ''}`}>
              <b>{dayLabel(g.key)}</b>
              {g.key === todayKey && <span className="v8-badge gold">วันนี้</span>}
              <span className="v8-muted">ข่าวแรง {g.high} รายการ</span>
            </div>
            {g.list.map((e) => (
              <EventRow key={e.id} e={e} now={now} open={openId === e.id} onToggle={() => setOpenId(openId === e.id ? null : e.id)} />
            ))}
          </div>
        ))}
      </section>
      <p className="v8-muted v8-small ec-source">
        ข้อมูลปฏิทิน: TradingView Economic Calendar{range ? ` · สัปดาห์ ${range}` : ''} · เวลาเป็นเวลาไทย · ตัวเลขจริงอัปเดตทุก 3 ชั่วโมง · กดที่แถวเพื่อดูแผนรับมือ
      </p>

      {showNews && <NewsWire isAdmin={isAdmin} mode="compact" persona={persona} thaiGoldCtx={thaiGoldCtx} />}
    </div>
  );
};
