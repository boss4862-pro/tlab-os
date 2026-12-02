import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Flame,
  Layers,
  MessageCircle,
  PlayCircle,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { apiPost } from '../api';
import { useAuth } from '../auth';
import { sanitizeForMembers } from '../memberSafe';
import { computeVolumeProfile } from '../tlabAnalytics';
import { MorningBriefCard } from './MorningBriefCard';
import { SessionClockBar } from './SessionClockBar';
import { ThaiGoldConverter } from './ThaiGoldConverter';
import { TermHint } from './TermHint';

function readUtmParams() {
  try {
    const sp = new URLSearchParams(window.location.search);
    return {
      utm_source: sp.get('utm_source') || 'direct',
      utm_medium: sp.get('utm_medium') || '',
      utm_campaign: sp.get('utm_campaign') || '',
      utm_content: sp.get('utm_content') || '',
    };
  } catch {
    return { utm_source: 'direct', utm_medium: '', utm_campaign: '', utm_content: '' };
  }
}

function trackUtmEvent(event_type: 'page_view' | 'line_oa_click' | 'share_copy', page = 'today') {
  const utm = readUtmParams();
  apiPost('/api/utm/track', { event_type, page, ...utm }).catch(() => {});
}

interface Props {
  termData: any;
  livePrice?: number;
  liveQuote?: any;
  onNavigate: (page: 'today' | 'chart' | 'market' | 'tools' | 'admin') => void;
}

function formatCountdown(mins?: number | null): string {
  if (mins === undefined || mins === null || !Number.isFinite(mins)) return 'ไม่มีข่าวแรงใกล้เคียง';
  if (mins < 0) return 'เพิ่งประกาศแล้ว';
  if (mins < 60) return `อีก ${mins} นาที`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `อีก ${h} ชม. ${m} น.` : `อีก ${h} ชม.`;
}

export const TodayDashboardPage: React.FC<Props> = ({ termData, livePrice, liveQuote, onNavigate }) => {
  const { isAdmin } = useAuth();
  const [copiedShare, setCopiedShare] = useState(false);

  useEffect(() => {
    trackUtmEvent('page_view', 'today');
  }, []);

  const candles = termData?.market?.candles || [];
  const spotNow = Number(livePrice || termData?.market?.price || 0);
  const gm = liveQuote?.dxy ? { ...termData?.global_macro, ...liveQuote } : termData?.global_macro;
  const smc = termData?.smc;
  const killzone = termData?.killzone;
  const adr = termData?.adr;
  const asiaRange = termData?.asia_range;
  const thaiGold = liveQuote?.thai_gold ?? gm?.thai_gold;
  const morning = termData?.morning_intel;
  const marketState = termData?.market_state;
  const decomp = marketState?.thai_gold_decomposer;
  const confluence = marketState?.confluence;
  const nextNews = termData?.next_high_impact;

  const volProfile = useMemo(() => computeVolumeProfile(candles), [candles]);

  if (!termData) {
    return (
      <div className="card stack-sm" style={{ padding: 32, textAlign: 'center' }}>
        <strong style={{ fontSize: 16 }}>กำลังดึงข้อมูลทองคำสดวันนี้...</strong>
        <span className="text-muted" style={{ fontSize: 13 }}>
          ซิงก์ราคาทองโลก XAU/USD, ทองแท่งไทย 96.5%, Order Flow และปฏิทินข่าวแรง
        </span>
      </div>
    );
  }

  // Build 100% real, plain-Thai Institutional Supply/Demand Zones (ZERO CME / Options OI!)
  const supplyZone = Number(smc?.smc?.bsl || volProfile?.vah || (spotNow + 18));
  const balanceZone = Number(volProfile?.poc || smc?.vwap || spotNow);
  const demandZone = Number(smc?.smc?.ssl || volProfile?.val || (spotNow - 18));

  // Build Plain-Thai 3-Line Daily Action Summary for Beginners & Thai Gold Holders
  const bearBias = morning?.has_morning_brief
    ? Number(morning.bear_pct ?? 50) >= Number(morning.bull_pct ?? 50)
    : smc?.trend === 'BEARISH';
  const line1Market = morning?.has_morning_brief
    ? `ภาพรวมเช้านี้ให้น้ำหนัก${bearBias ? `ฝั่งลง ${morning.bear_pct}%` : `ฝั่งขึ้น ${morning.bull_pct}%`} (${sanitizeForMembers(morning.daily_bias || '').slice(0, 110)})`
    : `โครงสร้างราคาปัจจุบันอยู่ในฝั่ง${smc?.trend === 'BULLISH' ? 'ขาขึ้น' : 'ขาลง'} · ดอลลาร์ DXY ${gm?.dxy?.change_pct <= 0 ? 'อ่อนค่าช่วยหนุนทอง' : 'แข็งค่ากดดันทอง'}`;

  const line2Zones = `โซนต้านสถาบันใกล้สุด $${supplyZone.toFixed(1)} · จุดสมดุลวอลุ่ม (POC) $${balanceZone.toFixed(1)} · โซนรับสถาบัน $${demandZone.toFixed(1)}`;

  const noTradeText = (morning?.no_trade_windows || [])[0];
  const line3Donts = adr?.exhausted
    ? `วันนี้ทองวิ่งไปแล้ว ${adr.used_pct}% ของระยะเฉลี่ย (ADR เต็ม) — ห้ามไล่ราคา! ${noTradeText ? `และงดเข้าไม้ช่วง ${sanitizeForMembers(noTradeText)}` : 'รอราคาย่อเข้าโซนก่อนค่อยตัดสินใจ'}`
    : noTradeText
      ? `งดเปิดไม้ใหม่ช่วง ${sanitizeForMembers(noTradeText)} และไม่ไล่ราคากลางทางโดยไม่มีจุด Stop Loss ชัดเจน`
      : 'ไม่ไล่ราคากลางกรอบ รอราคาทดสอบโซนรับ-ต้านสำคัญพร้อมตั้ง Stop Loss ทุกครั้ง';

  return (
    <div className="stack-lg">
      {/* ========================================================= */}
      {/* ROW 1: 3-SECOND EXECUTIVE HERO (SPOT + THAI GOLD + KILLZONE/NEWS) */}
      {/* ========================================================= */}
      <div className="grid-4">
        {/* Card 1: Spot XAU/USD */}
        <div className="card-tint stack-sm" style={{ gap: 6, borderColor: 'rgba(229,164,0,0.4)' }}>
          <div className="row-between">
            <span className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>
              <TermHint label="ราคาทองโลก (XAU/USD)" term="SPOT" />
            </span>
            <span className={`tag mono ${(termData.market?.change_24h_pct ?? 0) >= 0 ? 'tag-green' : 'tag-red'}`}>
              {(termData.market?.change_24h_pct ?? 0) >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
              {(termData.market?.change_24h_pct ?? 0) >= 0 ? '+' : ''}
              {termData.market?.change_24h_pct ?? 0}%
            </span>
          </div>
          <div className="mono" style={{ fontSize: 30, fontWeight: 900, letterSpacing: '-0.03em', lineHeight: 1.1 }}>
            ${spotNow.toFixed(2)}
          </div>
          <div className="text-muted mono" style={{ fontSize: 11 }}>
            DXY {gm?.dxy?.price ? Number(gm.dxy.price).toFixed(2) : '—'} · US10Y {gm?.us10y?.price ? `${Number(gm.us10y.price).toFixed(2)}%` : '—'}
          </div>
        </div>

        {/* Card 2: Thai Gold 96.5% */}
        <div className="card stack-sm" style={{ gap: 6 }}>
          <div className="row-between">
            <span className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>
              <TermHint label="ทองแท่งไทย 96.5%" term="THAI_GOLD" />
            </span>
            <span className="tag tag-gold mono">สมาคมฯ</span>
          </div>
          <div className="mono text-gold" style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.02em', lineHeight: 1.1 }}>
            {thaiGold?.bar_sell ? `${thaiGold.bar_sell} บ.` : 'กำลังดึง...'}
          </div>
          <div className="text-muted mono" style={{ fontSize: 11 }}>
            รับซื้อ {thaiGold?.bar_buy || '—'} บ. · USD/THB {gm?.usdthb ? Number(gm.usdthb).toFixed(2) : '33.85'}
          </div>
        </div>

        {/* Card 3: Killzone & Daily ADR */}
        <div className="card stack-sm" style={{ gap: 6 }}>
          <div className="row-between">
            <span className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>
              <TermHint label="ช่วงวิ่งแรง & ADR วันนี้" term="ADR" />
            </span>
            <span className={`tag mono ${adr?.exhausted ? 'tag-red' : 'tag-green'}`}>
              ADR {adr?.used_pct ?? 0}%
            </span>
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Flame size={16} className={killzone?.active ? 'text-gold' : 'text-muted'} />
            <span>{killzone?.name || 'Active Session'}</span>
          </div>
          <div className="track" style={{ height: 6 }}>
            <div
              className="fill"
              style={{
                width: `${Math.min(100, adr?.used_pct || 0)}%`,
                background: adr?.exhausted ? 'var(--red)' : (adr?.used_pct || 0) >= 70 ? 'var(--gold)' : 'var(--green)',
              }}
            />
          </div>
          <div className="text-muted mono" style={{ fontSize: 11 }}>
            วิ่งแล้ว ${adr?.today_range_usd ?? '—'} / เฉลี่ย ${adr?.adr_usd ?? '—'}
          </div>
        </div>

        {/* Card 4: Next High-Impact News Countdown */}
        <div
          className="card stack-sm"
          style={{ gap: 6, cursor: 'pointer' }}
          onClick={() => onNavigate('market')}
          title="คลิกเพื่อดูปฏิทินข่าวเศรษฐกิจทั้งสัปดาห์"
        >
          <div className="row-between">
            <span className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>ข่าวแรงถัดไป (เวลาไทย)</span>
            <span className={`tag mono ${nextNews ? 'tag-red' : 'tag-green'}`}>
              <Clock size={11} /> {nextNews ? nextNews.country : 'ปกติ'}
            </span>
          </div>
          <div className="mono" style={{ fontSize: 20, fontWeight: 800, color: nextNews ? 'var(--red)' : 'var(--green)' }}>
            {nextNews ? formatCountdown(nextNews.minutes_until) : 'ไม่มีข่าวแรงใกล้'}
          </div>
          <div className="text-muted" style={{ fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {nextNews ? `${nextNews.thai_time} · ${nextNews.title}` : 'ตลาดวิ่งตามเทคนิคปกติ'}
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* ROW 2: PLAIN-THAI 3-LINE DAILY SUMMARY (SHOULD DO / DON'T) */}
      {/* ========================================================= */}
      <div className="card stack-sm" style={{ borderLeft: '4px solid var(--gold)' }}>
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <strong style={{ fontSize: 15 }}>สรุปภาษาคนใน 10 วินาที · วันนี้ควรดูอะไร / ห้ามทำอะไร</strong>
          <div className="wrap" style={{ gap: 6 }}>
            <button className="btn btn-gold btn-sm" onClick={() => onNavigate('chart')}>
              เปิดกราฟ &amp; โซนราคา <ArrowRight size={13} />
            </button>
            <button className="btn btn-outline btn-sm" onClick={() => onNavigate('tools')}>
              คำนวณ Lot ก่อนเข้าไม้
            </button>
          </div>
        </div>
        <div className="grid-3" style={{ gap: 12 }}>
          <div className="card-soft stack-sm" style={{ gap: 4 }}>
            <span className="tag tag-gold" style={{ width: 'fit-content' }}>1 · ตลาดวันนี้เป็นยังไง</span>
            <div style={{ fontSize: 12.5, lineHeight: 1.55 }}>{line1Market}</div>
          </div>
          <div className="card-soft stack-sm" style={{ gap: 4 }}>
            <span className="tag tag-blue" style={{ width: 'fit-content' }}>2 · โซนราคาที่น่าจับตา</span>
            <div style={{ fontSize: 12.5, lineHeight: 1.55 }}>{line2Zones}</div>
          </div>
          <div className="card-soft stack-sm" style={{ gap: 4, background: 'var(--red-soft)', borderColor: 'rgba(225,29,72,0.2)' }}>
            <span className="tag tag-red" style={{ width: 'fit-content' }}>
              <AlertTriangle size={11} /> 3 · ข้อห้ามวันนี้
            </span>
            <div style={{ fontSize: 12.5, lineHeight: 1.55 }}>{line3Donts}</div>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* ROW 2A: 24H GLOBAL SESSION TIMELINE & LIVE KILLZONE CLOCK */}
      <SessionClockBar />

      {/* ROW 2B: THAI GOLD DRIVER DECOMPOSER + SHANGHAI PREMIUM    */}
      {/* ========================================================= */}
      {decomp && (
        <div className="card stack-sm" style={{ borderColor: 'rgba(229,164,0,0.3)' }}>
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <strong style={{ fontSize: 15.5 }}>
                ตัวแยกแรงขับเคลื่อนทองไทยวันนี้ · ทองโลก vs ค่าเงินบาท + พรีเมียมเอเชีย
              </strong>
              <div className="text-muted" style={{ fontSize: 12 }}>
                {decomp.primary_driver_th} · อัปเดต {marketState?.updated_at_ict || 'ล่าสุด'}
              </div>
            </div>
            <div className="wrap" style={{ gap: 6 }}>
              <span className="tag tag-gold mono">
                $10 ≈ {decomp.baht_per_10usd} บ. · 0.10 THB ≈ {decomp.baht_per_010thb} บ.
              </span>
              {marketState?.share_summary_th && (
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(marketState.share_summary_th).catch(() => {});
                    trackUtmEvent('share_copy', 'today');
                    setCopiedShare(true);
                    setTimeout(() => setCopiedShare(false), 2000);
                  }}
                >
                  {copiedShare ? <><Check size={13} /> คัดลอกแล้ว</> : <><Copy size={13} /> คัดลอกสรุปแชร์</>}
                </button>
              )}
            </div>
          </div>

          <div className="grid-3" style={{ gap: 12 }}>
            <div className="card-soft stack-sm" style={{ gap: 4 }}>
              <div className="row-between">
                <span className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>แรงขับจากทองโลก (Spot)</span>
                <span className="tag tag-muted mono" style={{ fontSize: 10 }}>สด</span>
              </div>
              <div
                className={`mono ${Number(decomp.spot_driver_baht) >= 0 ? 'text-green' : 'text-red'}`}
                style={{ fontSize: 22, fontWeight: 900 }}
              >
                {Number(decomp.spot_driver_baht) >= 0 ? '+' : ''}
                {Number(decomp.spot_driver_baht).toLocaleString()} บ.
              </div>
              <div className="text-muted mono" style={{ fontSize: 11.5 }}>
                XAU {Number(decomp.spot_change_usd) >= 0 ? '+' : ''}${decomp.spot_change_usd} ({decomp.spot_change_pct >= 0 ? '+' : ''}{decomp.spot_change_pct}%)
              </div>
            </div>

            <div className="card-soft stack-sm" style={{ gap: 4 }}>
              <div className="row-between">
                <span className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>แรงขับจากค่าเงินบาท</span>
                <span className="tag tag-muted mono" style={{ fontSize: 10 }}>สด</span>
              </div>
              <div
                className={`mono ${Number(decomp.fx_driver_baht) >= 0 ? 'text-green' : 'text-red'}`}
                style={{ fontSize: 22, fontWeight: 900 }}
              >
                {Number(decomp.fx_driver_baht) >= 0 ? '+' : ''}
                {Number(decomp.fx_driver_baht).toLocaleString()} บ.
              </div>
              <div className="text-muted mono" style={{ fontSize: 11.5 }}>
                USD/THB {decomp.usdthb} ({Number(decomp.usdthb_change) >= 0 ? '+' : ''}{decomp.usdthb_change}) · ส่วนต่างไทย {decomp.local_premium_baht !== null ? `${decomp.local_premium_baht >= 0 ? '+' : ''}${decomp.local_premium_baht} บ.` : '—'}
              </div>
            </div>

            <div className="card-soft stack-sm" style={{ gap: 4 }}>
              <div className="row-between">
                <span className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>พรีเมียมทองเซี่ยงไฮ้ (SGE)</span>
                <span className="tag tag-muted mono" style={{ fontSize: 10 }}>
                  {decomp.shanghai_as_of || 'รายวัน'}
                </span>
              </div>
              <div
                className={`mono ${Number(decomp.shanghai_premium_usd ?? 0) >= 0 ? 'text-green' : 'text-red'}`}
                style={{ fontSize: 22, fontWeight: 900 }}
              >
                {decomp.shanghai_premium_usd !== null && decomp.shanghai_premium_usd !== undefined
                  ? `${Number(decomp.shanghai_premium_usd) >= 0 ? '+' : ''}$${decomp.shanghai_premium_usd}/oz`
                  : '—'}
              </div>
              <div className="text-muted" style={{ fontSize: 11.5 }}>
                {decomp.shanghai_verdict_th}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* ROW 3: MAIN 2-COLUMN WORKSPACE (MORNING DESK + THAI GOLD & ZONES) */}
      {/* ========================================================= */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.55fr) minmax(300px, 1fr)', gap: 18, alignItems: 'start' }}>
        {/* Left Column: Boss Morning Desk + Cross-DB Confluence + Media Strip */}
        <div className="stack-md">
          <MorningBriefCard morningIntel={morning} isAdmin={isAdmin} />

          {confluence && (
            <div className="card stack-sm">
              <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <strong style={{ fontSize: 15 }}>คะแนนสอดคล้อง 4 ฐานข้อมูล (Cross-Database Confluence)</strong>
                  <div className="text-muted" style={{ fontSize: 12 }}>
                    {confluence.verdict_th} · สะสมประวัติแล้ว {marketState?.history_days_count || 1} วัน
                  </div>
                </div>
                <span
                  className={`tag mono ${confluence.score >= 60 ? 'tag-green' : confluence.score <= 40 ? 'tag-red' : 'tag-gold'}`}
                  style={{ fontSize: 14, padding: '4px 10px', fontWeight: 800 }}
                >
                  {confluence.score}/100
                </span>
              </div>

              <div className="track" style={{ height: 8 }}>
                <div
                  className="fill"
                  style={{
                    width: `${Math.max(5, Math.min(100, confluence.score))}%`,
                    background: confluence.score >= 60 ? 'var(--green)' : confluence.score <= 40 ? 'var(--red)' : 'var(--gold)',
                  }}
                />
              </div>

              <div className="grid-2" style={{ gap: 10 }}>
                {(confluence.factors || []).map((f: any) => (
                  <div key={f.id} className="card-soft stack-sm" style={{ gap: 4 }}>
                    <div className="row-between" style={{ gap: 6 }}>
                      <strong style={{ fontSize: 12.5 }}>{f.label}</strong>
                      <span
                        className={`tag mono ${f.signal === 'BULLISH' ? 'tag-green' : f.signal === 'BEARISH' ? 'tag-red' : 'tag-gold'}`}
                        style={{ fontSize: 10 }}
                      >
                        {f.score}/100
                      </span>
                    </div>
                    <div className="mono" style={{ fontSize: 12 }}>{f.value}</div>
                    <div className="text-muted mono" style={{ fontSize: 10.5 }}>
                      รอบข้อมูล: {f.freshness} · ณ วันที่ {f.as_of}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Trade Like a Boss Media Strip (BOSS BRIEF & Official Channels) */}
          <div className="card row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: 'var(--gold-soft)',
                  color: 'var(--gold)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <PlayCircle size={22} />
              </div>
              <div>
                <strong style={{ fontSize: 14.5 }}>คลิปสรุปข่าวเช้า BOSS BRIEF &amp; บทวิเคราะห์รายวัน</strong>
                <div className="text-muted" style={{ fontSize: 12 }}>
                  ติดตามสรุปทองคำโลก + ทองไทยภาษาคนทุกเช้าจากเพจ Trade Like a Boss
                </div>
              </div>
            </div>
            <div className="wrap" style={{ gap: 8 }}>
              <a
                href="https://www.facebook.com/1456371810882461"
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline btn-sm"
                style={{ textDecoration: 'none' }}
              >
                เพจ Facebook <ExternalLink size={12} />
              </a>
              <a
                href="https://www.tiktok.com/@bossmkbd"
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline btn-sm"
                style={{ textDecoration: 'none' }}
              >
                TikTok @bossmkbd <ExternalLink size={12} />
              </a>
            </div>
          </div>
        </div>

        {/* Right Column: Thai Gold Converter + 3 Clean Institutional Liquidity Zones + Tasteful LINE OA Card */}
        <div className="stack-md">
          <ThaiGoldConverter
            termData={termData}
            livePrice={spotNow}
            liveQuote={liveQuote}
          />

          {/* 3 Clean Institutional Supply / Balance / Demand Zones (Order Flow + Liquidity — ZERO OI/CME!) */}
          <div className="card stack-sm">
            <div className="row-between">
              <strong style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Layers size={15} className="text-gold" /> 3 โซนสภาพคล่องสถาบันวันนี้
              </strong>
              <span className="tag tag-green mono">LIVE ORDER FLOW</span>
            </div>
            <div className="text-muted" style={{ fontSize: 12 }}>
              คำนวณสดจากปริมาณซื้อขายจริง (Volume Profile) และจุดสะสมสภาพคล่องบนกราฟ
            </div>

            <div className="card-soft row-between mono" style={{ borderLeft: '4px solid var(--red)' }}>
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700 }} className="text-red">
                  <TermHint label="โซนต้านสถาบัน (Supply / BSL)" term="BSL_SSL" />
                </div>
                <div className="text-muted" style={{ fontSize: 11 }}>
                  ห่างราคาสด {supplyZone >= spotNow ? '+' : ''}${(supplyZone - spotNow).toFixed(1)} ({Math.round((supplyZone - spotNow) * 10)} pips)
                </div>
              </div>
              <strong style={{ fontSize: 17 }}>${supplyZone.toFixed(2)}</strong>
            </div>

            <div className="card-soft row-between mono" style={{ borderLeft: '4px solid var(--gold)' }}>
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700 }} className="text-gold">
                  <TermHint label="จุดสมดุลวอลุ่ม (Order Flow POC)" term="POC" />
                </div>
                <div className="text-muted" style={{ fontSize: 11 }}>
                  กรอบมูลค่า 70%: {volProfile ? `$${volProfile.val} – $${volProfile.vah}` : 'กำลังคำนวณ'}
                </div>
              </div>
              <strong style={{ fontSize: 17 }}>${balanceZone.toFixed(2)}</strong>
            </div>

            <div className="card-soft row-between mono" style={{ borderLeft: '4px solid var(--green)' }}>
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700 }} className="text-green">
                  <TermHint label="โซนรับสถาบัน (Demand / SSL)" term="BSL_SSL" />
                </div>
                <div className="text-muted" style={{ fontSize: 11 }}>
                  ห่างราคาสด ${(demandZone - spotNow).toFixed(1)} ({Math.round((demandZone - spotNow) * 10)} pips)
                </div>
              </div>
              <strong style={{ fontSize: 17 }}>${demandZone.toFixed(2)}</strong>
            </div>

            {asiaRange && (
              <div className="row-between text-muted mono" style={{ fontSize: 11.5, paddingTop: 4 }}>
                <span>กรอบเอเชีย (06:00–13:00 น.):</span>
                <strong style={{ color: 'var(--fg)' }}>${asiaRange.low} – ${asiaRange.high}</strong>
              </div>
            )}

            <button className="btn btn-outline btn-sm" style={{ width: '100%' }} onClick={() => onNavigate('chart')}>
              เปิดดูโซนทั้งหมดบนกราฟสด <ArrowRight size={13} />
            </button>
          </div>

          {/* Tasteful Clean Modern Fintech LINE OA Card (Compliance: ดูแลบัญชีเทรด) */}
          <div
            className="card stack-sm"
            style={{
              background: 'linear-gradient(135deg, var(--surface) 0%, var(--gold-soft) 100%)',
              borderColor: 'rgba(229,164,0,0.35)',
            }}
          >
            <div className="row-between">
              <strong style={{ fontSize: 14.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={16} className="text-gold" /> ปรึกษาทีม Trade Like a Boss
              </strong>
              <span className="tag tag-gold">LINE OA</span>
            </div>
            <div className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.55 }}>
              สอบถามการใช้งานเครื่องมือ แนวทางวางแผนความเสี่ยง หรือบริการดูแลบัญชีเทรดโดยตรงผ่านช่องทางทางการ
            </div>
            <a
              href="https://lin.ee/S8m3XSx"
              target="_blank"
              rel="noreferrer"
              className="btn btn-gold btn-sm"
              style={{ textDecoration: 'none', width: '100%' }}
              onClick={() => trackUtmEvent('line_oa_click', 'today')}
            >
              <MessageCircle size={14} /> ติดต่อดูแลบัญชีเทรดผ่าน LINE OA <ExternalLink size={12} />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
