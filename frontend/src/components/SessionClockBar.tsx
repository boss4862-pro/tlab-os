import React, { useEffect, useState } from 'react';
import { Clock, Flame, Globe2 } from 'lucide-react';

interface SessionDef {
  id: string;
  name: string;
  city: string;
  startHr: number; // ICT hour (0-24)
  endHr: number;   // ICT hour (may wrap past 24)
  color: string;
  tag: string;
}

const SESSIONS: SessionDef[] = [
  { id: 'sydney', name: 'Sydney', city: 'ซิดนีย์', startHr: 4, endHr: 13, color: '#38bdf8', tag: '04:00–13:00' },
  { id: 'tokyo', name: 'Tokyo / Asia', city: 'โตเกียว·เอเชีย', startHr: 6, endHr: 15, color: '#a855f7', tag: '06:00–15:00' },
  { id: 'london', name: 'London', city: 'ลอนดอน', startHr: 14, endHr: 23, color: '#f5b800', tag: '14:00–23:00' },
  { id: 'ny', name: 'New York', city: 'นิวยอร์ก', startHr: 19, endHr: 28, color: '#16c784', tag: '19:00–04:00' },
];

const KILLZONES = [
  { label: 'London KZ', start: 13, end: 17, color: 'rgba(245, 184, 0, 0.24)' },
  { label: 'NY Overlap (ทองวิ่งแรงสุด)', start: 19, end: 23, color: 'rgba(22, 199, 132, 0.24)' },
];

function isHourInRange(hr: number, start: number, end: number): boolean {
  if (end <= 24) return hr >= start && hr < end;
  return hr >= start || hr < (end - 24);
}

function getNextKillzoneCountdown(nowMinIct: number): { label: string; text: string; active: boolean } {
  const ranges = [
    { label: 'London Killzone', start: 13 * 60, end: 17 * 60 },
    { label: 'NY Overlap Prime', start: 19 * 60, end: 23 * 60 },
  ];
  for (const r of ranges) {
    if (nowMinIct >= r.start && nowMinIct < r.end) {
      const rem = r.end - nowMinIct;
      const h = Math.floor(rem / 60);
      const m = rem % 60;
      return { label: r.label, text: `กำลังเปิด · เหลือ ${h > 0 ? `${h} ชม. ` : ''}${m} น.`, active: true };
    }
  }
  let bestDiff = 24 * 60;
  let bestLabel = 'London Killzone';
  for (const r of ranges) {
    let diff = r.start - nowMinIct;
    if (diff < 0) diff += 24 * 60;
    if (diff < bestDiff) {
      bestDiff = diff;
      bestLabel = r.label;
    }
  }
  const h = Math.floor(bestDiff / 60);
  const m = bestDiff % 60;
  return { label: bestLabel, text: `อีก ${h > 0 ? `${h} ชม. ` : ''}${m} น.`, active: false };
}

export const SessionClockBar: React.FC = () => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const ict = new Date(nowMs + 7 * 3600 * 1000);
  const hr = ict.getUTCHours();
  const min = ict.getUTCMinutes();
  const nowMin = hr * 60 + min;
  const nowPct = (nowMin / (24 * 60)) * 100;
  const timeStr = `${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')} น. (ICT)`;
  const kzStatus = getNextKillzoneCountdown(nowMin);

  return (
    <div className="card stack-sm" style={{ padding: '14px 18px' }}>
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="wrap" style={{ gap: 8 }}>
          <Globe2 size={16} className="text-gold" />
          <strong style={{ fontSize: 14.5 }}>นาฬิกาตลาดโลก 24 ชม. &amp; โซนสภาพคล่องทองคำ (เวลาไทย ICT)</strong>
          <span className="tag tag-muted mono" style={{ fontSize: 11 }}>
            <Clock size={11} /> {timeStr}
          </span>
        </div>
        <div className="wrap" style={{ gap: 6 }}>
          <span className={`tag mono ${kzStatus.active ? 'tag-green' : 'tag-gold'}`} style={{ fontSize: 11 }}>
            <Flame size={11} /> {kzStatus.label}: {kzStatus.text}
          </span>
        </div>
      </div>

      {/* Active Session Status Pills */}
      <div className="grid-4" style={{ gap: 8 }}>
        {SESSIONS.map((s) => {
          const open = isHourInRange(hr + min / 60, s.startHr, s.endHr);
          return (
            <div
              key={s.id}
              className="card-soft row-between mono"
              style={{
                padding: '7px 10px',
                borderColor: open ? s.color : 'var(--border)',
                background: open ? 'var(--surface)' : 'var(--surface-2)',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700 }}>
                  <span className="dot" style={{ background: open ? s.color : 'var(--muted)' }} />
                  <span>{s.name}</span>
                </div>
                <div className="text-muted" style={{ fontSize: 10 }}>{s.city} · {s.tag}</div>
              </div>
              <span className={`tag ${open ? 'tag-green' : 'tag-muted'}`} style={{ fontSize: 9.5 }}>
                {open ? 'OPEN' : 'ปิด'}
              </span>
            </div>
          );
        })}
      </div>

      {/* 24H Visual Horizontal Timeline with Killzone Highlights & Live NOW Line */}
      <div style={{ position: 'relative', paddingTop: 18, paddingBottom: 16 }}>
        {/* Killzone Shaded Bands */}
        {KILLZONES.map((kz) => (
          <div
            key={kz.label}
            style={{
              position: 'absolute',
              top: 16,
              bottom: 16,
              left: `${(kz.start / 24) * 100}%`,
              width: `${((kz.end - kz.start) / 24) * 100}%`,
              background: kz.color,
              borderRadius: 6,
              pointerEvents: 'none',
            }}
          >
            <span
              className="mono"
              style={{
                position: 'absolute',
                top: -15,
                left: 4,
                fontSize: 9.5,
                fontWeight: 700,
                color: 'var(--gold)',
                whiteSpace: 'nowrap',
              }}
            >
              {kz.label}
            </span>
          </div>
        ))}

        {/* Session Bars */}
        <div className="stack-sm" style={{ gap: 5, position: 'relative', zIndex: 2 }}>
          {SESSIONS.map((s) => {
            const segments =
              s.endHr <= 24
                ? [{ left: (s.startHr / 24) * 100, width: ((s.endHr - s.startHr) / 24) * 100 }]
                : [
                    { left: (s.startHr / 24) * 100, width: ((24 - s.startHr) / 24) * 100 },
                    { left: 0, width: ((s.endHr - 24) / 24) * 100 },
                  ];
            const open = isHourInRange(hr + min / 60, s.startHr, s.endHr);
            return (
              <div key={s.id} style={{ position: 'relative', height: 10, background: 'var(--surface-2)', borderRadius: 999, overflow: 'hidden' }}>
                {segments.map((seg, idx) => (
                  <div
                    key={idx}
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: `${seg.left}%`,
                      width: `${seg.width}%`,
                      background: s.color,
                      opacity: open ? 0.92 : 0.32,
                      borderRadius: 999,
                    }}
                  />
                ))}
              </div>
            );
          })}
        </div>

        {/* Live NOW Vertical Indicator */}
        <div
          style={{
            position: 'absolute',
            top: 12,
            bottom: 14,
            left: `${nowPct}%`,
            width: 2,
            background: '#f5b800',
            boxShadow: '0 0 8px rgba(245, 184, 0, 0.85)',
            zIndex: 5,
            pointerEvents: 'none',
          }}
        >
          <div
            className="mono"
            style={{
              position: 'absolute',
              top: -14,
              left: '50%',
              transform: 'translateX(-50%)',
              background: '#f5b800',
              color: '#0c1018',
              fontSize: 9,
              fontWeight: 800,
              padding: '0 5px',
              borderRadius: 4,
              whiteSpace: 'nowrap',
            }}
          >
            NOW
          </div>
        </div>

        {/* Hour Ticks */}
        <div
          className="mono text-muted"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 9.5,
            marginTop: 5,
          }}
        >
          {['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '24:00'].map((lbl) => (
            <span key={lbl}>{lbl}</span>
          ))}
        </div>
      </div>
    </div>
  );
};
