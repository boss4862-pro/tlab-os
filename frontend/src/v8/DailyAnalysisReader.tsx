import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Compass,
  Crosshair,
  FileText,
  Layers,
  Newspaper,
  ShieldAlert,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { loadPublicFeed } from '../lib/feeds';
import { sanitizeForMembers } from '../memberSafe';
import type { Persona } from '../v7/prefs';
import type { GoldFlowState } from './lib/goldFlow';
import { annotateThaiText, formatPricePair, type ThaiGoldCtx } from './lib/thaiGold';
import { NewsReaderModal, useNewsWire, agoTh } from './NewsWire';

type SessionKey = 'morning' | 'london' | 'postnews';
type ReaderMode = 'summary' | 'strategies' | 'full';

interface StrategyCardData {
  id: 'scalp' | 'breakout' | 'sniper';
  badge: string;
  title: string;
  timeframe: string;
  side: 'Buy' | 'Sell' | 'Two-Way';
  status: string;
  zoneLow?: number | null;
  zoneHigh?: number | null;
  trigger?: number | null;
  sl?: number | null;
  tps: number[];
  be?: number | null;
  invalidation?: number | null;
  riskSlice: string;
  ruleTh: string;
  altSwitch?: {
    side: 'Buy' | 'Sell';
    trigger: number;
    zoneLow?: number;
    zoneHigh?: number;
    sl?: number;
    tps: number[];
  } | null;
}

const SESSION_META: Record<SessionKey, { label: string; short: string; timeHint: string }> = {
  morning: { label: 'รอบเช้า · Asia / Thai Open', short: 'รอบเช้า 07:00', timeHint: '07:00 น.' },
  london: { label: 'รอบบ่าย · London Session', short: 'รอบบ่าย 14:15', timeHint: '14:15 น.' },
  postnews: { label: 'รอบค่ำ · หลังข่าว NY', short: 'หลังข่าว 21:15', timeHint: '21:15 น.' },
};

function parseSetupNumbers(raw?: string | null): {
  zoneLow: number | null;
  zoneHigh: number | null;
  sl: number | null;
  tps: number[];
  be: number | null;
} {
  const s = String(raw || '').replace(/,/g, '');
  let zoneLow: number | null = null;
  let zoneHigh: number | null = null;
  const zm = s.match(/(?:Entry|โซนเข้า)[^0-9$]*\$?(\d{3,4}(?:\.\d+)?)\s*[-–]\s*\$?(\d{3,4}(?:\.\d+)?)/i);
  if (zm) {
    const a = Number(zm[1]);
    const b = Number(zm[2]);
    zoneLow = Math.min(a, b);
    zoneHigh = Math.max(a, b);
  }
  const slm = s.match(/(?:SL|ตัดขาดทุน)[^0-9$]*\$?(\d{3,4}(?:\.\d+)?)/i);
  const sl = slm ? Number(slm[1]) : null;
  const tpm = s.match(/(?:TP|เป้า)[^|(\n]*/i);
  const tps: number[] = [];
  if (tpm) {
    for (const m of tpm[0].matchAll(/\$?(\d{3,4}(?:\.\d+)?)/g)) {
      const n = Number(m[1]);
      if (n >= 1000 && n <= 10000) tps.push(n);
    }
  }
  const bem = s.match(/BE\s*\+?\$?(\d+(?:\.\d+)?)/i);
  const be = bem ? Number(bem[1]) : null;
  return { zoneLow, zoneHigh, sl, tps: tps.slice(0, 3), be };
}

function fmtLevel(
  val: number | null | undefined,
  persona: Persona,
  thaiGoldCtx?: ThaiGoldCtx
): string {
  if (val === null || val === undefined || !Number.isFinite(val) || val <= 0) return 'รอโครงสร้างยืนยัน';
  const pair = formatPricePair(val, persona, thaiGoldCtx, 10);
  if (persona === 'thai' && pair.secondary) {
    return `${pair.primary} (${pair.secondary})`;
  }
  return `$${val.toLocaleString('en-US', { maximumFractionDigits: 1 })}`;
}

function fmtZone(
  lo: number | null | undefined,
  hi: number | null | undefined,
  persona: Persona,
  thaiGoldCtx?: ThaiGoldCtx
): string {
  if (!lo || !hi) return fmtLevel(lo || hi, persona, thaiGoldCtx);
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  if (persona === 'thai' && thaiGoldCtx?.ready) {
    const pa = formatPricePair(a, 'thai', thaiGoldCtx, 10);
    const pb = formatPricePair(b, 'thai', thaiGoldCtx, 10);
    return `${pa.primary.replace(' บาท', '')} – ${pb.primary} ($${a.toFixed(0)}–$${b.toFixed(0)})`;
  }
  return `$${a.toFixed(0)} – $${b.toFixed(0)}`;
}

function resolveThreeStrategies(session: any, intel: any, termData: any): StrategyCardData[] {
  const riskCap = Number(session?.risk_mult_cap) || (Number(session?.gvz) >= 28 ? 0.75 : 1);
  const riskTag = riskCap < 1 ? `คุมไม้ ${riskCap}x` : 'ขนาดไม้ปกติ 1.0x';
  const spot = Number(session?.spot_ref || termData?.market?.price || intel?.spot_ref || 0);
  const atr = Number(session?.h1_atr14 || intel?.h1_atr14 || 22);
  const upPct = Number(session?.bias_up_pct ?? session?.short_term_plan?.biasUpPct ?? intel?.bias_up_pct ?? 50);
  const dnPct = Number(session?.bias_down_pct ?? session?.short_term_plan?.biasDownPct ?? intel?.bias_down_pct ?? (100 - upPct));
  const inv = Number(session?.invalidation_level || session?.short_term_plan?.invalidationLevel || intel?.key_levels?.target2 || 0) || null;
  const swingInv = Number(session?.swing_plan?.invalidationLevel || 0) || null;

  // Support native v6.0 schema `strategies: { scalp, breakout, sniper }` directly when available
  const v6 = session?.strategies || intel?.strategies;
  if (v6 && (v6.scalp || v6.breakout || v6.sniper)) {
    const mapV6 = (
      id: 'scalp' | 'breakout' | 'sniper',
      badge: string,
      title: string,
      tfDefault: string,
      raw: any
    ): StrategyCardData => ({
      id,
      badge,
      title,
      timeframe: String(raw?.timeframe || tfDefault),
      side: raw?.side === 'Sell' ? 'Sell' : raw?.side === 'Two-Way' ? 'Two-Way' : 'Buy',
      status: String(raw?.status || `พร้อมทำงาน · ${riskTag}`),
      zoneLow: Number(raw?.zoneLow ?? raw?.zone_low) || null,
      zoneHigh: Number(raw?.zoneHigh ?? raw?.zone_high) || null,
      trigger: Number(raw?.trigger) || null,
      sl: Number(raw?.sl) || null,
      tps: Array.isArray(raw?.tps) ? raw.tps.map(Number).filter(Number.isFinite) : [],
      be: Number(raw?.be) || null,
      invalidation: Number(raw?.invalidation ?? inv) || null,
      riskSlice: String(raw?.riskSlice || raw?.risk_slice || `งบเสี่ยง ${id === 'scalp' ? '0.35%' : '0.5%'} (${riskTag})`),
      ruleTh: String(raw?.ruleTh || raw?.rule_th || raw?.summary || ''),
      altSwitch: raw?.altSwitch || null,
    });
    return [
      mapV6('scalp', 'SCALP · เก็บสั้น', 'กลยุทธ์ที่ 1 · เก็บสั้นตามรอบ', 'M5 / M15', v6.scalp || {}),
      mapV6('breakout', 'BREAKOUT · เบรกเอาต์', 'กลยุทธ์ที่ 2 · ตามน้ำทะลุกรอบ', 'H1', v6.breakout || {}),
      mapV6('sniper', 'SNIPER · สไนเปอร์', 'กลยุทธ์ที่ 3 · ดักโซนลึก/กวาดสภาพคล่อง', 'H1 / H4', v6.sniper || {}),
    ];
  }

  // Fallback derived cleanly from live session buy_setup, sell_setup, switches & swing_plan
  const buyP = parseSetupNumbers(session?.buy_setup || intel?.buy_setup);
  const sellP = parseSetupNumbers(session?.sell_setup || intel?.sell_setup);
  const switches: any[] = Array.isArray(session?.switches) && session.switches.length
    ? session.switches
    : Array.isArray(intel?.switches)
      ? intel.switches
      : [];
  const swBuy = switches.find((s) => String(s?.newSide || '').toLowerCase() === 'buy') || null;
  const swSell = switches.find((s) => String(s?.newSide || '').toLowerCase() === 'sell') || null;

  const preferSell = dnPct > upPct && Boolean(sellP.zoneLow);
  const scalpMain = preferSell ? sellP : (buyP.zoneLow ? buyP : sellP);
  const scalpSide: 'Buy' | 'Sell' = preferSell ? 'Sell' : (buyP.zoneLow ? 'Buy' : 'Sell');

  const sniperSrc = scalpSide === 'Sell' && buyP.zoneLow
    ? { side: 'Buy' as const, p: buyP }
    : scalpSide === 'Buy' && sellP.zoneLow
      ? { side: 'Sell' as const, p: sellP }
      : {
          side: upPct >= dnPct ? ('Buy' as const) : ('Sell' as const),
          p: {
            zoneLow: swingInv ? swingInv + Math.round(atr * 0.4) : (spot ? Math.round(spot - atr * 1.4) : null),
            zoneHigh: swingInv ? swingInv + Math.round(atr * 0.8) : (spot ? Math.round(spot - atr * 1.0) : null),
            sl: swingInv ? swingInv - Math.round(atr * 0.5) : null,
            tps: spot ? [Math.round(spot + atr * 0.5), Math.round(spot + atr * 1.6)] : [],
            be: Math.round(atr * 0.6),
          },
        };

  const primarySw = scalpSide === 'Sell' ? (swSell || swBuy) : (swBuy || swSell);
  const secondarySw = primarySw === swBuy ? swSell : swBuy;

  const scalpCard: StrategyCardData = {
    id: 'scalp',
    badge: 'SCALP · เก็บสั้น',
    title: 'กลยุทธ์ที่ 1 · เก็บสั้นระหว่างวัน',
    timeframe: 'M5 / M15',
    side: scalpSide,
    status: `แผนหลักรอบนี้ · ${riskTag}`,
    zoneLow: scalpMain.zoneLow || (spot ? Math.round(spot - atr * 0.4) : null),
    zoneHigh: scalpMain.zoneHigh || (spot ? Math.round(spot + atr * 0.1) : null),
    sl: scalpMain.sl,
    tps: scalpMain.tps.length ? scalpMain.tps : (spot ? [Math.round(spot + (scalpSide === 'Buy' ? 1 : -1) * atr * 0.9)] : []),
    be: scalpMain.be || Math.round(atr * 0.6),
    invalidation: inv,
    riskSlice: `งบเสี่ยง 0.4% ต่อไม้ (${riskTag})`,
    ruleTh:
      scalpSide === 'Sell'
        ? 'รอราคาดีดเข้าโซนต้านแล้วเกิดแท่ง 15 นาทีปฏิเสธราคา (ไส้บนยาวหรือปิดแดงกลืนกิน) แบ่งเก็บ TP1 แล้วขยับบังหน้าทุนทันที'
        : 'รอราคาย่อเข้าโซนรับแล้วเกิดแท่ง 15 นาทียืนยันกลับตัว ไม่ไล่ซื้อกลางอากาศ แบ่งเก็บ TP1 แล้วขยับบังหน้าทุน',
  };

  const breakoutCard: StrategyCardData = {
    id: 'breakout',
    badge: 'BREAKOUT · เบรกเอาต์',
    title: 'กลยุทธ์ที่ 2 · ตามน้ำเมื่อทะลุกรอบ',
    timeframe: 'H1 Close',
    side: primarySw && secondarySw ? 'Two-Way' : primarySw?.newSide === 'Sell' ? 'Sell' : 'Buy',
    status: primarySw ? `รอปิดแท่ง H1 ยืนยัน · ${riskTag}` : 'รอเบรกกรอบหลัก',
    trigger: Number(primarySw?.trigger) || null,
    zoneLow: Number(primarySw?.zoneLow) || null,
    zoneHigh: Number(primarySw?.zoneHigh) || null,
    sl: Number(primarySw?.sl) || null,
    tps: Array.isArray(primarySw?.tps) ? primarySw.tps.map(Number).filter(Number.isFinite) : [],
    be: Number(primarySw?.be) || 14,
    invalidation: inv,
    riskSlice: `งบเสี่ยง 0.5% ต่อไม้ (${riskTag})`,
    ruleTh: primarySw
      ? `เงื่อนไขหลัก: รอแท่ง H1 ปิด${primarySw.condition === 'H1_CLOSE_BELOW' ? 'หลุดต่ำกว่า' : 'ยืนเหนือ'} $${primarySw.trigger} เต็มแท่งแล้วย่อเข้าโซนค่อยตามน้ำ (ห้ามไล่แท่งที่พุ่งเกิน 1.6× ATR)`
      : 'รอแท่ง H1 ปิดทะลุกรอบแนวรับ-ต้านหลักเต็มแท่งก่อนเข้าตามน้ำเพื่อเลี่ยงเบรกหลอก',
    altSwitch: secondarySw
      ? {
          side: secondarySw.newSide === 'Sell' ? 'Sell' : 'Buy',
          trigger: Number(secondarySw.trigger),
          zoneLow: Number(secondarySw.zoneLow) || undefined,
          zoneHigh: Number(secondarySw.zoneHigh) || undefined,
          sl: Number(secondarySw.sl) || undefined,
          tps: Array.isArray(secondarySw.tps) ? secondarySw.tps.map(Number).filter(Number.isFinite) : [],
        }
      : null,
  };

  const sniperCard: StrategyCardData = {
    id: 'sniper',
    badge: 'SNIPER · สไนเปอร์',
    title: 'กลยุทธ์ที่ 3 · ดักโซนลึก / กวาดสภาพคล่อง',
    timeframe: 'H1 / H4',
    side: sniperSrc.side,
    status: `รอโซนลึก R:R สูง · ${riskTag}`,
    zoneLow: sniperSrc.p.zoneLow,
    zoneHigh: sniperSrc.p.zoneHigh,
    sl: sniperSrc.p.sl,
    tps: sniperSrc.p.tps,
    be: sniperSrc.p.be || 14,
    invalidation: swingInv || inv,
    riskSlice: `งบเสี่ยง 0.5% ต่อไม้ (${riskTag})`,
    ruleTh:
      sniperSrc.side === 'Buy'
        ? 'ตั้งรับเฉพาะเมื่อราคาทุบลงกวาดสภาพคล่องเข้าโซนรับลึก H4 แล้วดีดกลับชัดเจน เหมาะถือลุ้นระยะกว้างควบคู่แผนหลักได้ภายใต้ Risk Budget รวม'
        : 'ดักขายเฉพาะเมื่อราคาดีดกวาดสภาพคล่องขึ้นทดสอบโซนต้านสถาบันด้านบนแล้วหมดแรง เหมาะถือระยะกว้างภายใต้ Risk Budget รวม',
  };

  return [scalpCard, breakoutCard, sniperCard];
}

function splitEasyReportSections(rawPost: string): { heading: string; paragraphs: string[] }[] {
  const cleaned = rawPost.trim();
  if (!cleaned) return [];
  const rawBlocks = cleaned.split(/\n\s*---+\s*\n/g).map((b) => b.trim()).filter(Boolean);
  return rawBlocks.map((block, idx) => {
    const lines = block.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 1) {
      return { heading: idx === 0 ? 'พาดหัว & ภาพรวมรอบนี้' : '', paragraphs: lines };
    }
    const first = lines[0];
    const isHeading = first.length <= 95 && !first.endsWith('ครับ') && !first.startsWith('-');
    return {
      heading: isHeading ? first : idx === 0 ? 'สรุปภาพรวมตลาดวันนี้' : '',
      paragraphs: isHeading ? lines.slice(1) : lines,
    };
  });
}

export const DailyAnalysisReader: React.FC<{
  termData: any;
  persona?: Persona;
  thaiGoldCtx?: ThaiGoldCtx;
  goldFlow?: GoldFlowState;
  isAdmin?: boolean;
}> = ({ termData, persona = 'thai', thaiGoldCtx, goldFlow, isAdmin = false }) => {
  const intel = termData?.morning_intel;
  const ms = termData?.market_state;
  const chains = [ms?.active_plan_chain, termData?.active_plan_chain, intel?.plan_chain].filter(Boolean);
  const newestDate = chains
    .map((c: any) => String(c?.date_ict || ''))
    .filter(Boolean)
    .sort()
    .at(-1);
  const mergedSessions: Record<string, any> = {};
  for (const c of chains) {
    if (newestDate && c?.date_ict && String(c.date_ict) !== newestDate) continue;
    const sc = c?.sessions || {};
    for (const k of ['morning', 'london', 'postnews'] as const) {
      if (sc[k]) mergedSessions[k] = { ...mergedSessions[k], ...sc[k] };
    }
  }
  const latestActiveSession =
    (mergedSessions.postnews && 'postnews') ||
    (mergedSessions.london && 'london') ||
    chains.at(-1)?.active_session ||
    (mergedSessions.morning && 'morning');
  const chain = {
    ...chains[0],
    ...chains.at(-1),
    date_ict: newestDate || chains.at(-1)?.date_ict,
    active_session: latestActiveSession,
    sessions: mergedSessions,
  };
  const rawSessions = mergedSessions;
  const { items: newsItems } = useNewsWire();
  const [liqSnap, setLiqSnap] = useState<any>(null);
  const [readerNewsIdx, setReaderNewsIdx] = useState<number | null>(null);

  useEffect(() => {
    let stop = false;
    loadPublicFeed<any>('liquidity_map.json').then((d) => {
      if (!stop && d) setLiqSnap(d);
    });
    return () => {
      stop = true;
    };
  }, []);

  const availableSessions = useMemo(() => {
    const map: Partial<Record<SessionKey, any>> = {};
    for (const k of ['morning', 'london', 'postnews'] as SessionKey[]) {
      if (rawSessions?.[k]) map[k] = rawSessions[k];
    }
    if (!map.morning && intel?.headline_hook) {
      map.morning = {
        session: 'morning',
        updated_at_ict: intel.generated_at_ict || intel.updated_at || '',
        spot_ref: intel.spot_ref,
        headline_hook: intel.headline_hook,
        daily_bias: intel.daily_bias,
        buy_setup: intel.buy_setup,
        sell_setup: intel.sell_setup,
        switches: intel.switches,
        thai_gold_bar: intel.thai_gold_morning,
        bias_up_pct: intel.bias_up_pct ?? intel.bull_pct,
        bias_down_pct: intel.bias_down_pct ?? intel.bear_pct,
        post_content: intel.post_content,
        h1_atr14: intel.h1_atr14,
      };
    }
    return map;
  }, [rawSessions, intel]);

  const defaultSession: SessionKey =
    (chain?.active_session && availableSessions[chain.active_session as SessionKey]
      ? (chain.active_session as SessionKey)
      : availableSessions.postnews
        ? 'postnews'
        : availableSessions.london
          ? 'london'
          : 'morning');

  const [selectedSession, setSelectedSession] = useState<SessionKey>(defaultSession);
  const [mode, setMode] = useState<ReaderMode>('summary');

  useEffect(() => {
    if (!availableSessions[selectedSession]) {
      setSelectedSession(defaultSession);
    }
  }, [availableSessions, selectedSession, defaultSession]);

  const active = availableSessions[selectedSession] || availableSessions[defaultSession] || null;

  const fmt = (s?: string | null) => {
    const safe = isAdmin ? String(s || '') : sanitizeForMembers(String(s || ''));
    return annotateThaiText(safe, persona, thaiGoldCtx);
  };

  const upPct = Number(active?.bias_up_pct ?? intel?.bias_up_pct ?? intel?.bull_pct ?? 50);
  const dnPct = Number(active?.bias_down_pct ?? intel?.bias_down_pct ?? intel?.bear_pct ?? (100 - upPct));
  const riskCap = Number(active?.risk_mult_cap) || (Number(active?.gvz) >= 28 ? 0.75 : 1);
  const gvzVal = active?.gvz ?? null;
  const spdrVal = termData?.cross_assets?.spdr_tonnes ?? ms?.cross_assets?.spdr_tonnes ?? intel?.spdr_tonnes ?? null;
  const sgePrem = active?.sge_premium_usd ?? termData?.thai_gold_decomposer?.shanghai_premium_usd ?? ms?.thai_gold_decomposer?.shanghai_premium_usd ?? null;
  const dxyPx = termData?.global_macro?.dxy?.price ?? termData?.cross_assets?.dxy?.price ?? ms?.cross_assets?.dxy?.price ?? null;
  const us10yPx = termData?.global_macro?.us10y?.price ?? termData?.cross_assets?.us10y ?? ms?.cross_assets?.us10y ?? null;
  const confluence = termData?.confluence || ms?.confluence;

  // Member-safe top liquidity zones from liquidity_map.json
  const topZones = useMemo(() => {
    const zs: any[] = liqSnap?.zones || [];
    const spotNow = Number(active?.spot_ref || termData?.market?.price || liqSnap?.spot || 0);
    const above = zs.filter((z) => Number(z.price) > spotNow).sort((a, b) => Number(a.price) - Number(b.price))[0];
    const below = zs.filter((z) => Number(z.price) < spotNow).sort((a, b) => Number(b.price) - Number(a.price))[0];
    return {
      res: above?.price ?? intel?.key_levels?.resistance ?? null,
      sup: below?.price ?? intel?.key_levels?.support ?? null,
    };
  }, [liqSnap, active, termData, intel]);

  // Top 3 real gold-impact news stories from news_wire
  const goldNews = useMemo(() => {
    const prio = newsItems.filter((n) => n.category === 'ทองคำ' || n.gold_impact !== 'watch');
    return (prio.length >= 2 ? prio : newsItems).slice(0, 3);
  }, [newsItems]);

  const strategies = useMemo(
    () => resolveThreeStrategies(active, intel, termData),
    [active, intel, termData]
  );

  const rawFullText = String(active?.post_content || intel?.post_content || '').trim();
  const fullSections = useMemo(() => splitEasyReportSections(rawFullText), [rawFullText]);
  const flowData = goldFlow?.data;

  if (!active && !intel) return null;

  const quickTakeaways: string[] = [
    active?.daily_bias ? fmt(active.daily_bias) : '',
    active?.short_term_plan?.summaryThai ? fmt(active.short_term_plan.summaryThai) : '',
    active?.swing_plan?.summaryThai ? fmt(active.swing_plan.summaryThai) : '',
  ].filter(Boolean);

  return (
    <section className="v8-card dar-card" aria-label="บทวิเคราะห์ทองคำประจำวัน 3 ระดับ">
      {/* Header + Session Switcher */}
      <div className="dar-head">
        <div>
          <div className="v8-row">
            <span className="v8-eyebrow">Daily Gold Analysis · 3-Level Reader</span>
            {active?.prior_plan_status && (
              <span className="v8-badge red">{fmt(active.prior_plan_status)}</span>
            )}
            <span className="v8-badge gold">
              {active?.updated_at_ict || intel?.generated_at_ict || intel?.date_ict || 'รอบล่าสุด'}
            </span>
          </div>
          <h2>บทวิเคราะห์ทองคำประจำวัน — อ่านง่าย 3 ระดับ</h2>
          <p className="v8-muted v8-small" style={{ margin: '4px 0 0' }}>
            ผสานข้อมูลสดครบทุกแหล่งบนเว็บ: Order Flow 24/7 · โซนสภาพคล่องสถาบัน · GVZ / SPDR / SGE · ปฏิทิน &amp; ข่าวเด่นคัดกรอง
          </p>
        </div>

        {/* Session Tabs (เช้า / บ่าย / หลังข่าว) */}
        <div className="v8-seg dar-sessions" role="tablist" aria-label="เลือกรอบบทวิเคราะห์">
          {(['morning', 'london', 'postnews'] as SessionKey[]).map((sk) => {
            const exists = Boolean(availableSessions[sk]);
            return (
              <button
                key={sk}
                type="button"
                role="tab"
                aria-selected={selectedSession === sk}
                className={selectedSession === sk ? 'on' : ''}
                disabled={!exists}
                onClick={() => exists && setSelectedSession(sk)}
              >
                {SESSION_META[sk].short}
                {!exists && <small style={{ opacity: 0.55, marginLeft: 4 }}>(รอ)</small>}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Mode Reading Level Toggle */}
      <div className="dar-modes" role="tablist" aria-label="เลือกระดับความละเอียดบทวิเคราะห์">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'summary'}
          className={`dar-mode-btn ${mode === 'summary' ? 'on' : ''}`}
          onClick={() => setMode('summary')}
        >
          <Zap size={14} />
          <span>
            <b>1. สรุปสั้น</b>
            <small>ใจความหลัก + อารมณ์ตลาด + ข่าวเด่น</small>
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'strategies'}
          className={`dar-mode-btn ${mode === 'strategies' ? 'on' : ''}`}
          onClick={() => setMode('strategies')}
        >
          <Crosshair size={14} />
          <span>
            <b>2. แผน 3 กลยุทธ์</b>
            <small>Scalp · Breakout · Sniper + Risk Budget</small>
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'full'}
          className={`dar-mode-btn ${mode === 'full' ? 'on' : ''}`}
          onClick={() => setMode('full')}
        >
          <FileText size={14} />
          <span>
            <b>3. ฉบับเต็ม</b>
            <small>อ่านง่าย เว้นวรรคชัด ลดศัพท์เทคนิค</small>
          </span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* MODE 1: QUICK SUMMARY + LIVE MULTI-SOURCE FUSION + TOP GOLD NEWS  */}
      {/* ================================================================= */}
      {mode === 'summary' && (
        <div className="dar-body v8-fade-in">
          <div className="dar-headline-box">
            <div className="v8-row between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span className="v8-badge">{SESSION_META[selectedSession].label}</span>
              <span className="v8-num v8-small v8-muted">
                น้ำหนักฝั่งขึ้น <b className="up">{upPct}%</b> · ฝั่งลง <b className="down">{dnPct}%</b>
              </span>
            </div>
            <h3>{fmt(active?.headline_hook || intel?.headline_hook || 'สรุปแนวโน้มทองคำประจำวัน')}</h3>
            <div className="dar-mood-bar" aria-label={`น้ำหนักฝั่งขึ้น ${upPct}% ฝั่งลง ${dnPct}%`}>
              <span className="up" style={{ width: `${upPct}%` }} />
              <span className="down" style={{ width: `${dnPct}%` }} />
            </div>
            {quickTakeaways.length > 0 && (
              <ul className="dar-bullets">
                {quickTakeaways.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            )}
            {(active?.thai_gold_bar || intel?.thai_gold_morning) && (
              <div className="dar-thai-note">
                <b>มุมทองแท่งไทย 96.5%:</b> {fmt(active?.thai_gold_bar || intel?.thai_gold_morning)}
              </div>
            )}
          </div>

          {/* 4-Source Live Market Fusion */}
          <div className="dar-fusion-grid" aria-label="ข้อมูลผสานจากทุกแหล่งบนเว็บ">
            <div className="dar-fuse-box">
              <div className="dar-fuse-head">
                <Activity size={13} className="v8-gold" />
                <span>Order Flow 24/7 (OpenMarket · 3 กระดาน)</span>
              </div>
              {flowData ? (
                <>
                  <b className="v8-num">
                    {formatPricePair(flowData.consensus.price, persona, thaiGoldCtx, 5).primary}{' '}
                    <small className={flowData.consensus.pos_change_pct >= 0 ? 'up' : 'down'}>
                      ({flowData.flow_regime.code.replace('_', ' ')})
                    </small>
                  </b>
                  <p>
                    รายใหญ่ถือซื้อ {flowData.positioning.whale_long_pct.toFixed(0)}% · รายย่อย {flowData.positioning.retail_long_pct.toFixed(0)}% · แรงเคาะซื้อ {flowData.taker_flow.buy_pct.toFixed(0)}%
                  </p>
                </>
              ) : (
                <p>กำลังซิงก์ราคาและกระแสคำสั่งซื้อขาย 24/7 จาก Binance · Gate.io · Bybit</p>
              )}
            </div>

            <div className="dar-fuse-box">
              <div className="dar-fuse-head">
                <Layers size={13} className="v8-gold" />
                <span>โซนสภาพคล่องสถาบัน (รับ–ต้านหลัก)</span>
              </div>
              <b className="v8-num">
                ต้าน {fmtLevel(topZones.res, persona, thaiGoldCtx)} · รับ {fmtLevel(topZones.sup, persona, thaiGoldCtx)}
              </b>
              <p>
                จุดเปลี่ยนหน้า (Invalidation): <strong className="v8-num">{fmtLevel(active?.invalidation_level || intel?.key_levels?.target2, persona, thaiGoldCtx)}</strong>
              </p>
            </div>

            <div className="dar-fuse-box">
              <div className="dar-fuse-head">
                <ShieldAlert size={13} className="v8-gold" />
                <span>ความผันผวน &amp; กองทุน (GVZ · SPDR · SGE)</span>
              </div>
              <b className="v8-num">
                {gvzVal ? `GVZ ${Number(gvzVal).toFixed(1)}` : 'GVZ เฝ้าระวัง'} · {spdrVal ? `SPDR ${Number(spdrVal).toLocaleString('en-US')} ตัน` : 'SPDR อัปเดต'}
              </b>
              <p>
                {sgePrem !== null && sgePrem !== undefined ? `พรีเมียมทองจีน ${Number(sgePrem) >= 0 ? '+' : ''}$${Number(sgePrem).toFixed(1)}/oz · ` : ''}
                {dxyPx ? `DXY ${Number(dxyPx).toFixed(2)}` : ''}{us10yPx ? ` · US10Y ${Number(us10yPx).toFixed(2)}%` : ''}
              </p>
            </div>

            <div className="dar-fuse-box">
              <div className="dar-fuse-head">
                <Compass size={13} className="v8-gold" />
                <span>คะแนนสอดคล้องหลายฐานข้อมูล</span>
              </div>
              <b className="v8-num">{confluence?.score != null ? `${confluence.score} / 100` : 'กำลังประเมิน'}</b>
              <p>{fmt(confluence?.verdict_th || 'รวมมหภาค กระแสเงินสถาบัน โครงสร้างกราฟ และแรงซื้อเอเชีย')}</p>
            </div>
          </div>

          {/* Real Gold-Impact News Today */}
          {goldNews.length > 0 && (
            <div className="dar-news-box">
              <div className="dar-fuse-head" style={{ marginBottom: 8 }}>
                <Newspaper size={13} className="v8-gold" />
                <span>ข่าวเด่นที่กระทบราคาทองจริงวันนี้ (กดอ่านสรุปภาษาไทยในเว็บ)</span>
              </div>
              <div className="dar-news-list">
                {goldNews.map((n, idx) => (
                  <button
                    key={n.id}
                    type="button"
                    className="dar-news-row"
                    onClick={() => setReaderNewsIdx(idx)}
                  >
                    <span className={`v8-badge ${n.gold_impact === 'bullish' ? 'green' : n.gold_impact === 'bearish' ? 'red' : 'gold'}`}>
                      {n.gold_impact === 'bullish' ? 'หนุนทอง' : n.gold_impact === 'bearish' ? 'กดดันทอง' : n.category}
                    </span>
                    <span className="dar-news-title">{fmt(n.title_th)}</span>
                    <span className="v8-muted v8-small v8-num">{n.source} · {agoTh(n.ts, Date.now())}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE 2: DYNAMIC 3-STRATEGY ACTION PLAN (SCALP / BREAKOUT / SNIPER)*/}
      {/* ================================================================= */}
      {mode === 'strategies' && (
        <div className="dar-body v8-fade-in">
          <div className="dar-risk-bar">
            <div className="dar-risk-left">
              <AlertTriangle size={16} className="v8-gold" />
              <div>
                <b>Risk Budget รวมต่อวัน (เข้าพร้อมกันได้หลายกลยุทธ์ แต่คุมความเสี่ยงรวมแน่น)</b>
                <p>
                  {active?.risk_budget_th
                    ? fmt(active.risk_budget_th)
                    : `จำกัดความเสี่ยงรวมทุกกลยุทธ์ไม่เกิน 1.5% ของพอร์ต/วัน · ตัวคูณขนาดไม้รอบนี้ ${riskCap}x${gvzVal && Number(gvzVal) >= 28 ? ` (GVZ ${Number(gvzVal).toFixed(1)} สูงกว่า 28)` : ''} · หยุดเติมไม้หากราคาทะลุจุดเสียทรง ${fmtLevel(active?.invalidation_level, persona, thaiGoldCtx)}`}
                </p>
              </div>
            </div>
            <span className="v8-badge gold v8-num">Risk Cap {riskCap}x</span>
          </div>

          <div className="dar-strat-grid">
            {strategies.map((st) => (
              <article key={st.id} className={`dar-strat-card strat-${st.id}`}>
                <div className="v8-row between" style={{ gap: 6 }}>
                  <span className="v8-badge gold">{st.badge}</span>
                  <span className={`v8-badge ${st.side === 'Buy' ? 'green' : st.side === 'Sell' ? 'red' : ''}`}>
                    {st.side === 'Buy' ? 'ฝั่ง Buy' : st.side === 'Sell' ? 'ฝั่ง Sell' : '2 ทาง (Switch)'}
                  </span>
                </div>
                <h4>{st.title}</h4>
                <div className="v8-muted v8-small v8-num">{st.timeframe} · {st.status}</div>

                <dl className="dar-levels v8-num">
                  {st.trigger && (
                    <div>
                      <dt>จุดยืนยันเบรก (Trigger)</dt>
                      <dd>{fmtLevel(st.trigger, persona, thaiGoldCtx)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>โซนเข้า (Entry)</dt>
                    <dd>{fmtZone(st.zoneLow, st.zoneHigh, persona, thaiGoldCtx)}</dd>
                  </div>
                  <div>
                    <dt>ตัดขาดทุน (SL)</dt>
                    <dd className="down">{fmtLevel(st.sl, persona, thaiGoldCtx)}</dd>
                  </div>
                  <div>
                    <dt>เป้าทำกำไร (TP)</dt>
                    <dd className="up">
                      {st.tps.length
                        ? st.tps.map((t) => fmtLevel(t, persona, thaiGoldCtx)).join(' / ')
                        : 'แบ่งปิดตามแนวรับ-ต้านถัดไป'}
                    </dd>
                  </div>
                  <div>
                    <dt>จุดเสียทรง / บังหน้าทุน</dt>
                    <dd>
                      เสียทรง {fmtLevel(st.invalidation, persona, thaiGoldCtx)}
                      {st.be ? ` · BE +$${st.be}` : ''}
                    </dd>
                  </div>
                </dl>

                {st.altSwitch && (
                  <div className="dar-alt-sw v8-num">
                    <b>ทางกลับหน้า ({st.altSwitch.side}):</b> ปิด H1 {st.altSwitch.side === 'Sell' ? 'หลุด' : 'เหนือ'}{' '}
                    {fmtLevel(st.altSwitch.trigger, persona, thaiGoldCtx)} · SL {fmtLevel(st.altSwitch.sl, persona, thaiGoldCtx)}
                  </div>
                )}

                <p className="dar-strat-rule">
                  <Target size={13} className="v8-gold" />
                  <span>{fmt(st.ruleTh)}</span>
                </p>

                <div className="dar-strat-foot v8-small">
                  <CheckCircle2 size={12} className="v8-gold" />
                  <span>{st.riskSlice}</span>
                </div>
              </article>
            ))}
          </div>

          {Array.isArray(active?.observational_warnings) && active.observational_warnings.length > 0 && (
            <div className="dar-warn-strip">
              <Sparkles size={14} className="v8-gold" />
              <div>
                <b>จุดเฝ้าระวังจากข้อมูลสดรอบนี้:</b>{' '}
                {active.observational_warnings.map((w: string) => fmt(w)).join(' · ')}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE 3: FULL EASY-THAI REPORT                                     */}
      {/* ================================================================= */}
      {mode === 'full' && (
        <div className="dar-body v8-fade-in">
          {fullSections.length > 0 ? (
            <div className="dar-full-report">
              {fullSections.map((sec, idx) => (
                <article key={idx} className="dar-report-sec">
                  {sec.heading && <h4>{fmt(sec.heading)}</h4>}
                  {sec.paragraphs.map((p, pi) => (
                    <p key={pi}>{fmt(p)}</p>
                  ))}
                </article>
              ))}
            </div>
          ) : (
            <div className="dar-full-report">
              <article className="dar-report-sec">
                <h4>{fmt(active?.headline_hook || 'บทวิเคราะห์ทองคำรอบล่าสุด')}</h4>
                {quickTakeaways.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </article>
            </div>
          )}

          <footer className="dar-report-foot">
            <div className="v8-row between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span className="v8-small">
                <BookOpen size={13} className="v8-gold" style={{ verticalAlign: -2, marginRight: 6 }} />
                เรียบเรียงโดย <b>บอส · Account Manager ของ TMGM</b> · Trade Like a Boss #TMGM
              </span>
              <span className="v8-muted v8-small">
                บทวิเคราะห์นี้จัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน
              </span>
            </div>
          </footer>
        </div>
      )}

      {readerNewsIdx !== null && goldNews[readerNewsIdx] && (
        <NewsReaderModal
          items={goldNews}
          index={readerNewsIdx}
          onSelectIndex={setReaderNewsIdx}
          onClose={() => setReaderNewsIdx(null)}
          isAdmin={isAdmin}
          persona={persona}
          thaiGoldCtx={thaiGoldCtx}
        />
      )}
    </section>
  );
};
