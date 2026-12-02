// TypeScript mirror of backend/engines/news_priority.py (USD first, gold-relevant always High).

const USD_GOLD_TITLES =
  /non[-\s]?farm|\bNFP\b|\bADP\b|\bCPI\b|core\s+PCE|\bPCE\b|\bPPI\b|\bFOMC\b|federal\s+funds|\bISM\b|retail\s+sales|\bJOLTS\b|\bGDP\b|unemployment\s+(?:claims|rate)|fed\s+chair|\bpowell\b|\bwarsh\b/i;
const SPEAKER_ANY = /\bpowell\b|\bwarsh\b|fed\s+chair/i;
const RANK: Record<string, number> = { High: 0, Medium: 1, Low: 2 };

export function isGoldRelevant(title: string, country: string): boolean {
  if (SPEAKER_ANY.test(title || '')) return true;
  return (country || '').toUpperCase() === 'USD' && USD_GOLD_TITLES.test(title || '');
}

export function effectiveImpact(title: string, country: string, impact: string): 'High' | 'Medium' | 'Low' {
  if (isGoldRelevant(title, country)) return 'High';
  return (impact in RANK ? impact : 'Low') as 'High' | 'Medium' | 'Low';
}

export function priorityCompare(a: any, b: any): number {
  const ka = [String(a.date_iso || ''), (a.country || '').toUpperCase() === 'USD' ? 0 : 1, a.gold_relevant ? 0 : 1, RANK[a.impact] ?? 3, String(a.title || '')];
  const kb = [String(b.date_iso || ''), (b.country || '').toUpperCase() === 'USD' ? 0 : 1, b.gold_relevant ? 0 : 1, RANK[b.impact] ?? 3, String(b.title || '')];
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] < kb[i]) return -1;
    if (ka[i] > kb[i]) return 1;
  }
  return 0;
}

/** Earliest upcoming High event; USD wins ties; falls back to earliest upcoming. */
export function pickNextHigh<T extends { minutes_until: number; impact: string }>(events: T[], graceMin = -10): T | null {
  const upcoming = events.filter((e) => e.minutes_until >= graceMin).sort(priorityCompare);
  return upcoming.find((e) => e.impact === 'High') || upcoming[0] || null;
}

/** Normalise raw ForexFactory rows into the shape used by the app. */
export function buildCalendarEvents(raw: any[], nowMs = Date.now()) {
  const out = raw
    .map((item) => {
      const title = String(item.title || '');
      const country = String(item.country || '');
      const impact = effectiveImpact(title, country, String(item.impact || 'Low'));
      return { item, title, country, impact };
    })
    .filter((x) => x.impact === 'High' || x.impact === 'Medium')
    .map(({ item, title, country, impact }) => {
      const dt = new Date(item.date);
      const diffMin = Math.round((dt.getTime() - nowMs) / 60000);
      return {
        title,
        country,
        impact,
        impact_feed: item.impact,
        gold_relevant: isGoldRelevant(title, country),
        impact_th: impact === 'High' ? 'ข่าวแรง' : 'ปานกลาง',
        date_iso: dt.toISOString(),
        thai_date: dt.toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit' }),
        thai_time: dt.toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }) + ' น.',
        minutes_until: diffMin,
        forecast: item.forecast || '—',
        previous: item.previous || '—',
      };
    });
  out.sort(priorityCompare);
  return out;
}
