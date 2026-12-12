import React, { useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Crosshair, FileText, ShieldAlert, Sparkles } from 'lucide-react';
import { sanitizeForMembers } from '../memberSafe';
import { fmtThb, usdToThai, type ThaiGoldCtx } from '../v8/lib/thaiGold';
import type { DeskLevelsFeed } from './types';

interface Props {
  intel: any;
  desk: DeskLevelsFeed | null;
  thaiGoldCtx?: ThaiGoldCtx;
  isThai: boolean;
  onFocusPrice: (price: number, label: string) => void;
}

const PRICE_RE = /\$?([2-9],\d{3}(?:\.\d{1,2})?|[2-9]\d{3}(?:\.\d{1,2})?)/g;

function TokenizedText({
  text,
  onFocusPrice,
}: {
  text: string;
  onFocusPrice: (price: number, label: string) => void;
}) {
  const clean = sanitizeForMembers(String(text || ''));
  if (!clean) return null;

  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  const re = new RegExp(PRICE_RE.source, 'g');
  let key = 0;

  while ((match = re.exec(clean)) !== null) {
    const rawVal = Number(match[1].replace(/,/g, ''));
    const isGoldPrice =
      Number.isFinite(rawVal) &&
      rawVal >= 2200 &&
      rawVal <= 9999 &&
      rawVal !== 2025 &&
      rawVal !== 2026 &&
      rawVal !== 2027;
    if (!isGoldPrice) continue;

    if (match.index > lastIdx) {
      nodes.push(<React.Fragment key={`t_${key++}`}>{clean.slice(lastIdx, match.index)}</React.Fragment>);
    }
    const label = `$${rawVal.toLocaleString('en-US')}`;
    nodes.push(
      <button
        key={`p_${key++}`}
        type="button"
        className="v12-price-token mono"
        title={`กดเพื่อชี้เส้น ${label} บนกราฟ`}
        onClick={() => onFocusPrice(rawVal, `จุดจากบทวิเคราะห์ ${label}`)}
      >
        {match[0]}
        <ArrowUpRight size={11} />
      </button>
    );
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < clean.length) {
    nodes.push(<React.Fragment key={`t_${key++}`}>{clean.slice(lastIdx)}</React.Fragment>);
  }
  return <>{nodes}</>;
}

export const InteractiveDeskReport: React.FC<Props> = ({
  intel,
  desk,
  thaiGoldCtx,
  isThai,
  onFocusPrice,
}) => {
  const [tab, setTab] = useState<'scenarios' | 'full'>('scenarios');

  const spot = desk?.spot_live ?? (Number(intel?.spot_ref) || null);
  const pivot = desk?.levels_ref?.pivot ?? (Number(intel?.key_levels?.pivot) || spot);
  const res1 = Number(intel?.key_levels?.resistance?.[0]) || desk?.levels_ref?.pdh || null;
  const sup1 = Number(intel?.key_levels?.support?.[0]) || desk?.levels_ref?.pdl || null;
  const bullPct = Number(intel?.bull_pct ?? intel?.bias_up_pct ?? 55);
  const bearPct = 100 - (Number.isFinite(bullPct) ? bullPct : 55);

  const fmtLocal = (usd: number | null | undefined) => {
    if (!usd || !Number.isFinite(usd)) return '—';
    const usdStr = `$${usd.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
    if (isThai && thaiGoldCtx?.ready) {
      const thb = usdToThai(usd, thaiGoldCtx, 10);
      if (Number.isFinite(thb) && thb > 0) return `${usdStr} (~${fmtThb(thb)} ฿)`;
    }
    return usdStr;
  };

  const fullParagraphs = useMemo(() => {
    const raw = sanitizeForMembers(String(intel?.post_content || ''));
    return raw
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p && !/^---+$/.test(p));
  }, [intel?.post_content]);

  const scenarios = useMemo(() => {
    const baseBias = bullPct >= 55 ? 'ย่อซื้อในกรอบ' : bullPct <= 45 ? 'เด้งขายตามแนวต้าน' : 'แกว่งตัวในกรอบรอเบรก';
    return [
      {
        id: 'bull',
        title: 'ฉากทัศน์ขาขึ้น (Bullish)',
        tone: 'bull',
        condition: pivot ? `ยืนเหนือจุดสมดุล $${pivot.toLocaleString('en-US')} ได้ต่อเนื่อง` : 'ยืนเหนือโซนรับหลักได้',
        target: res1 ? `ทดสอบแนวต้าน $${res1.toLocaleString('en-US')}` : 'ทดสอบขอบบนกรอบรายวัน',
        invalidation: sup1 ? `หลุดแนวรับ $${sup1.toLocaleString('en-US')} ด้วยแท่ง H1` : 'หลุดฐานรับสำคัญ',
      },
      {
        id: 'base',
        title: `กรณีฐาน (${baseBias})`,
        tone: 'neutral',
        condition: intel?.daily_bias || 'รอราคาทดสอบขอบโซนและเกิดแท่งยืนยัน M15 ก่อนเข้า',
        target: pivot ? `แกว่งรอบจุดสมดุล $${pivot.toLocaleString('en-US')}` : 'เคลื่อนไหวตามกรอบสภาพคล่อง',
        invalidation: 'มีข่าวแรงนอกตารางหรือแท่ง H1 ปิดทะลุกรอบ 1SD',
      },
      {
        id: 'bear',
        title: 'ฉากทัศน์ขาลง (Bearish)',
        tone: 'bear',
        condition: pivot ? `หลุดและปิดต่ำกว่าจุดสมดุล $${pivot.toLocaleString('en-US')}` : 'หลุดโซนรับสำคัญ',
        target: sup1 ? `ทดสอบโซนรับ $${sup1.toLocaleString('en-US')}` : 'ทดสอบขอบล่างกรอบรายวัน',
        invalidation: res1 ? `ดีดกลับปิดเหนือ $${res1.toLocaleString('en-US')}` : 'ดีดกลับยืนเหนือแนวต้านหลัก',
      },
    ];
  }, [bullPct, pivot, res1, sup1, intel?.daily_bias]);

  return (
    <section className="v12-card" id="desk-report-section">
      <div className="v12-section-head">
        <div>
          <div className="v12-eyebrow">INTERACTIVE DESK REPORT · คลิกตัวเลขราคาเพื่อชี้บนกราฟทันที</div>
          <h2 className="v12-h2">{sanitizeForMembers(intel?.headline_hook || 'บทวิเคราะห์และโครงสร้างแผนทองคำรอบล่าสุด')}</h2>
        </div>
        <div className="v12-seg-tabs">
          <button type="button" className={tab === 'scenarios' ? 'on' : ''} onClick={() => setTab('scenarios')}>
            <Crosshair size={14} /> สรุปแผน &amp; 3 ฉากทัศน์
          </button>
          <button type="button" className={tab === 'full' ? 'on' : ''} onClick={() => setTab('full')}>
            <FileText size={14} /> บทวิเคราะห์ฉบับเต็ม
          </button>
        </div>
      </div>

      <div className="v12-grounding-bar">
        <span className="v12-tag-fact">
          <CheckCircle2 size={12} /> ข้อมูลจริงจากตลาด
        </span>
        <span className="mono small">
          อ้างอิงราคา {fmtLocal(spot)} · ATR H1 {desk?.volatility?.h1_atr14 ? `$${desk.volatility.h1_atr14}` : '—'} ·
          อัปเดต {intel?.generated_at_ict || desk?.updated_at_ict || '—'}
        </span>
        <span className="v12-tag-ai">
          <Sparkles size={12} /> มุมมองวิเคราะห์: ขึ้น {bullPct}% / ลง {bearPct}%
        </span>
      </div>

      {tab === 'scenarios' ? (
        <div className="v12-report-grid">
          <div className="v12-setup-pair">
            <div className="v12-setup-box bull">
              <div className="v12-setup-head">
                <span className="v12-pill bull">แผนฝั่ง BUY</span>
                <span className="v12-muted tiny">กดตัวเลขเพื่อชี้บนกราฟ</span>
              </div>
              <p className="v12-setup-body">
                <TokenizedText
                  text={intel?.buy_setup || 'รออัปเดตโซนฝั่งซื้อในรอบถัดไป'}
                  onFocusPrice={onFocusPrice}
                />
              </p>
            </div>

            <div className="v12-setup-box bear">
              <div className="v12-setup-head">
                <span className="v12-pill bear">แผนฝั่ง SELL</span>
                <span className="v12-muted tiny">กดตัวเลขเพื่อชี้บนกราฟ</span>
              </div>
              <p className="v12-setup-body">
                <TokenizedText
                  text={intel?.sell_setup || 'รออัปเดตโซนฝั่งขายในรอบถัดไป'}
                  onFocusPrice={onFocusPrice}
                />
              </p>
            </div>
          </div>

          <div className="v12-scenario-grid">
            {scenarios.map((sc) => (
              <div key={sc.id} className={`v12-scenario-card tone-${sc.tone}`}>
                <div className="v12-scenario-title">{sc.title}</div>
                <div className="v12-scenario-row">
                  <span className="v12-muted tiny">เงื่อนไข</span>
                  <div><TokenizedText text={sc.condition} onFocusPrice={onFocusPrice} /></div>
                </div>
                <div className="v12-scenario-row">
                  <span className="v12-muted tiny">ภาพที่คาด</span>
                  <div><TokenizedText text={sc.target} onFocusPrice={onFocusPrice} /></div>
                </div>
                <div className="v12-scenario-row">
                  <span className="v12-muted tiny">เป็นโมฆะเมื่อ</span>
                  <div><TokenizedText text={sc.invalidation} onFocusPrice={onFocusPrice} /></div>
                </div>
              </div>
            ))}
          </div>

          {intel?.trader_trap && (
            <div className="v12-trap-strip">
              <ShieldAlert size={16} />
              <div>
                <b>กับดักที่ต้องระวังรอบนี้: </b>
                <TokenizedText text={intel.trader_trap} onFocusPrice={onFocusPrice} />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="v12-full-prose">
          {fullParagraphs.length === 0 ? (
            <p className="v12-muted">ยังไม่มีบทวิเคราะห์ฉบับเต็มสำหรับรอบนี้</p>
          ) : (
            fullParagraphs.map((para, idx) => (
              <p key={idx}>
                <TokenizedText text={para} onFocusPrice={onFocusPrice} />
              </p>
            ))
          )}
        </div>
      )}
    </section>
  );
};
