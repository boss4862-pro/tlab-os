import React, { useMemo } from 'react';
import { useFeed, type LiquidityPayload, type LiquidityZone } from '../data';
import { fmt0, fmt2, fmtSigned } from '../lib/format';

interface Props {
  livePrice?: number;
  /** Mini = home card (top zones only, no full chart). */
  mini?: boolean;
}

const KIND_LABEL: Record<string, string> = {
  reversal: 'จุดกลับตัวสถาบัน',
  stop_hunt: 'โซนดักสภาพคล่อง',
  magnet: 'จุดสมดุลแม่เหล็ก',
  pivot: 'จุดเปลี่ยนเกม',
};

function zoneFor(price: number, zones: LiquidityZone[], step: number): LiquidityZone | undefined {
  const half = step / 2;
  return zones.find((z) => price + half > z.low && price - half < z.high);
}

export const LiquidityMap: React.FC<Props> = ({ livePrice, mini }) => {
  const { data, source, loading } = useFeed<LiquidityPayload>('/api/liquidity-map', 'liquidity_map.json', 45_000);
  const spot = Number(livePrice) > 0 ? Number(livePrice) : data?.spot ?? 0;

  const rows = useMemo(() => {
    if (!data) return [] as { price: number; intensity: number; zone?: LiquidityZone; line?: boolean }[];
    const out: { price: number; intensity: number; zone?: LiquidityZone; line?: boolean }[] = [];
    let placed = !spot;
    for (const b of data.profile) {
      if (!placed && b.price < spot) {
        out.push({ price: spot, intensity: 0, line: true });
        placed = true;
      }
      out.push({ price: b.price, intensity: b.intensity, zone: zoneFor(b.price, data.zones, data.step) });
    }
    if (!placed) out.push({ price: spot, intensity: 0, line: true });
    return out;
  }, [data, spot]);

  if (!data) {
    return (
      <section className="v7-card">
        <div className="eyebrow">โครงสร้างสภาพคล่อง</div>
        <p className="plain">{loading ? 'กำลังโหลดแผนที่สภาพคล่อง...' : 'ยังไม่มีข้อมูลแผนที่สภาพคล่องรอบนี้ ระบบจะลองใหม่อัตโนมัติ'}</p>
      </section>
    );
  }

  const zonesSorted = [...data.zones].sort((a, b) => b.mid - a.mid);
  const topZones = mini ? zonesSorted.filter((z) => z.kind !== 'pivot').slice(0, 3) : zonesSorted;

  return (
    <section className="v7-card liq">
      <header className="liq-head">
        <div>
          <div className="eyebrow">Institutional Liquidity &amp; Pivot Map</div>
          <h3>โครงสร้างสภาพคล่องและจุดเปลี่ยนเกม</h3>
        </div>
        <span className="data-badge" title={data.badge_note_th}>{data.badge}</span>
      </header>
      <p className="plain">{data.reading_th}</p>

      <div className="legend">
        <span className="lg lg-reversal">จุดกลับตัวสถาบัน</span>
        <span className="lg lg-stop_hunt">โซนดักสภาพคล่อง</span>
        <span className="lg lg-magnet">จุดสมดุลแม่เหล็ก</span>
        <span className="lg lg-pivot">จุดเปลี่ยนเกม</span>
      </div>

      {!mini && (
        <div className="hbars" role="img" aria-label="กราฟแท่งแนวนอนแสดงความหนาแน่นสภาพคล่องตามระดับราคา">
          {rows.map((r, i) =>
            r.line ? (
              <div key={`live-${i}`} className="hbar-live">
                <span className="mono">{fmt2(r.price)}</span>
                <i />
                <em>ราคาสด</em>
              </div>
            ) : (
              <div key={r.price} className={`hbar ${r.zone ? `z-${r.zone.kind}` : ''}`}>
                <span className="hbar-price mono">{fmt0(r.price)}</span>
                <span className="hbar-track">
                  <span className="hbar-fill" style={{ width: `${Math.max(2, r.intensity)}%` }} />
                </span>
                <span className="hbar-tag">{r.zone ? KIND_LABEL[r.zone.kind] : ''}</span>
              </div>
            )
          )}
        </div>
      )}

      <div className="zone-list">
        {topZones.map((z) => (
          <article key={z.id} className={`zone-item z-${z.kind}`}>
            <div className="zone-top">
              <span className={`lg lg-${z.kind}`}>{KIND_LABEL[z.kind]}</span>
              <b className="mono">{fmt0(z.low)}–{fmt0(z.high)}</b>
              <span className="mono muted">{fmtSigned(z.distance, 1)} จากราคาสด</span>
            </div>
            {!mini && <p>{z.explain_th}</p>}
          </article>
        ))}
      </div>
      {data.pivot_note_th && !mini && <p className="callout">{data.pivot_note_th}</p>}
      <div className="basis">
        {data.badge_note_th} · อัปเดต {data.as_of} · {source === 'live' ? 'คำนวณสดจากเซิร์ฟเวอร์' : 'ข้อมูลที่ซิงก์ล่าสุด'}
      </div>
    </section>
  );
};
