import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  Newspaper,
  Send,
  Sparkles,
} from 'lucide-react';
import { sanitizeForMembers } from '../memberSafe';
import { CuratedNewsRadar } from '../v8/CuratedNewsRadar';
import { NewsWire } from '../v8/NewsWire';
import { fmtThb, type ThaiGoldCtx } from '../v8/lib/thaiGold';
import { useDeskLevels, useNewsImpact, usePlanResults } from './hooks';

interface Props {
  termData: any;
  quote?: any;
  thaiGoldCtx?: ThaiGoldCtx;
  onNavigate?: (page: any) => void;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  facts?: string[];
}

const QUICK_PROMPTS = [
  'สรุปแผนทองคำวันนี้และโซนสำคัญหน่อย',
  'ราคาทองแท่งไทย 96.5% ตอนนี้แพงหรือถูกกว่าแฟร์?',
  'ข่าวแรงสหรัฐฯ ที่ผ่านมาเขย่าทองกี่ดอลลาร์?',
  'CFTC COT กับ Basis ตลาดล่วงหน้าตอนนี้บอกอะไร?',
  'สถิติผลตรวจแผนล่าสุดเป็นยังไงบ้าง?',
  'กับดักที่ต้องระวังที่สุดในรอบนี้คืออะไร?',
];

export const AiInsightsPage: React.FC<Props> = ({ termData, quote, thaiGoldCtx, onNavigate }) => {
  const { data: desk } = useDeskLevels();
  const { data: newsImpact } = useNewsImpact();
  const { data: results } = usePlanResults();

  const intel = termData?.morning_intel;
  const spot = Number(quote?.price ?? termData?.market?.price ?? desk?.spot_live ?? intel?.spot_ref) || null;
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'สวัสดีครับ ผมคือผู้ช่วยวิเคราะห์ TLaB AI Insights ข้อมูลทุกตัวเลขที่ผมตอบอ้างอิงจากฐานข้อมูลสดของระบบ (ราคาทองโลก ทองไทย 96.5% แผน 3 รอบ สถิติทองหลังข่าว และ CFTC COT) เลือกคำถามด่วนหรือพิมพ์ถามได้เลยครับ',
    },
  ]);

  const answerQuestion = useMemo(() => {
    return (qRaw: string): { text: string; facts: string[] } => {
      const q = qRaw.toLowerCase();
      const facts: string[] = [];

      if (q.includes('ทองไทย') || q.includes('96.5') || q.includes('แฟร์') || q.includes('บาท')) {
        const barSell = thaiGoldCtx?.anchorSell || desk?.thai_gold?.bar_sell;
        const barBuy = thaiGoldCtx?.anchorBuy || desk?.thai_gold?.bar_buy;
        const fair = desk?.thai_gold?.fair_value_baht;
        const prem = desk?.thai_gold?.premium_baht;
        const fx = thaiGoldCtx?.usdThb || desk?.thai_gold?.usd_thb;
        if (barSell) facts.push(`ทองแท่งไทยขายออก ${fmtThb(barSell)} ฿ / รับซื้อ ${barBuy ? fmtThb(barBuy) : '—'} ฿`);
        if (fair) facts.push(`ราคาทฤษฎีแฟร์ ~${fmtThb(fair)} ฿ (ส่วนต่าง ${prem != null ? `${prem >= 0 ? '+' : ''}${prem}` : '—'} บาท)`);
        if (fx) facts.push(`USD/THB ${fx.toFixed(2)}`);
        return {
          text:
            barSell && fair
              ? `ตอนนี้ทองแท่งไทย 96.5% ขายออกอยู่ที่ ${fmtThb(barSell)} บาท เทียบราคาแฟร์ทฤษฎี ${fmtThb(fair)} บาท (${
                  (prem ?? 0) > 150
                    ? 'แพงกว่าแฟร์ ระวังไล่ซื้อ'
                    : (prem ?? 0) < -100
                      ? 'ถูกกว่าแฟร์ ได้เปรียบต้นทุน'
                      : 'ใกล้เคียงราคาแฟร์ปกติ'
                }) อ้างอิง Spot $${spot?.toLocaleString('en-US') ?? '—'} และค่าเงินบาท ${fx?.toFixed(2) ?? '—'} ครับ`
              : 'กำลังซิงก์ราคาทองแท่งไทยล่าสุด สามารถเปิดหน้า ทองไทย 96.5% เพื่อเทียบราคาโบรคสดได้ทันทีครับ',
          facts,
        };
      }

      if (q.includes('ข่าว') || q.includes('15 นาที') || q.includes('เขย่า')) {
        const avg15 = newsImpact?.avg_abs_move_15m_usd;
        const avg1h = newsImpact?.avg_range_1h_usd;
        const top3 = (newsImpact?.recent_events || []).slice(0, 3);
        if (avg15 != null) facts.push(`เฉลี่ย 15 นาทีหลังข่าวขยับ ±$${avg15}`);
        if (avg1h != null) facts.push(`กรอบแกว่งเฉลี่ย 1 ชม. หลังข่าว $${avg1h}`);
        const lines = top3.map(
          (e) =>
            `• ${e.title} (${e.date_ict}): ${
              e.move_15m_usd != null ? `15 นาที ${e.move_15m_usd >= 0 ? '+' : ''}$${e.move_15m_usd} / กรอบ 1 ชม. $${e.range_1h_usd ?? '—'}` : e.gold_note_th || 'ประกาศแล้ว'
            }`
        );
        return {
          text: `จากสถิติแท่งราคาจริงหลังประกาศข่าวสหรัฐฯ ${newsImpact?.measured_count ?? top3.length} รอบล่าสุด ทองคำขยับเฉลี่ย ±$${avg15 ?? '—'} ใน 15 นาทีแรก และแกว่งเฉลี่ย $${avg1h ?? '—'} ใน 1 ชั่วโมงแรกครับ:\n${lines.join('\n')}`,
          facts,
        };
      }

      if (q.includes('cot') || q.includes('basis') || q.includes('กองทุน') || q.includes('สถาบัน')) {
        const cot = desk?.cot;
        const basis = desk?.basis;
        if (cot?.index_52w != null) facts.push(`ดัชนี CFTC COT 52W: ${cot.index_52w}/100 (${cot.date})`);
        if (basis?.basis_usd != null) facts.push(`Basis ตลาดล่วงหน้า: ${basis.basis_usd >= 0 ? '+' : ''}$${basis.basis_usd}`);
        if (desk?.tpo?.poc) facts.push(`TPO POC: $${desk.tpo.poc} (${desk.tpo.migration_th})`);
        return {
          text: `ข้อมูลสถาบันล่าสุด: กองทุน Managed Money ถือสุทธิ ${cot?.managed_money_net?.toLocaleString('en-US') ?? '—'} สัญญา (ดัชนี 52 สัปดาห์อยู่ที่ ${cot?.index_52w ?? '—'}/100 · ${cot?.crowded_status_th || 'สมดุล'}) ส่วนต่างตลาดล่วงหน้า (Basis) อยู่ที่ ${basis?.basis_usd != null ? `${basis.basis_usd >= 0 ? '+' : ''}$${basis.basis_usd}` : '—'} (${basis?.status_th || 'ปกติ'}) และฐานวอลุ่ม TPO POC อยู่ที่ $${desk?.tpo?.poc ?? '—'} ครับ`,
          facts,
        };
      }

      if (q.includes('ผล') || q.includes('สถิติ') || q.includes('win') || q.includes('แพ้') || q.includes('ชนะ')) {
        const s = results?.summary;
        if (!s) return { text: 'กำลังโหลดสถิติผลตรวจแผนล่าสุดครับ', facts };
        facts.push(`ไม้จริงทั้งหมด ${s.executed_count} ไม้ (${s.wins}W / ${s.bes}BE / ${s.losses}L)`);
        facts.push(`Win Rate (ไม่นับ BE) ${s.win_rate_ex_be_pct}% · Win+BE ${s.win_or_be_pct}%`);
        facts.push(`ผลรวมสุทธิ ${s.total_net_usd >= 0 ? '+' : ''}$${s.total_net_usd.toFixed(2)} · โหมด ${s.risk_mode}`);
        return {
          text: `สถิติผลตรวจแผนจริงทั้งหมด ${s.executed_count} ไม้: ชนะ ${s.wins} · เท่าทุน (BE) ${s.bes} · แพ้ ${s.losses} (ไม่แพ้ ${s.win_or_be_pct}%) ไม้ชนะวิ่งบวกเฉลี่ย +$${s.win_avg_mfe_usd.toFixed(0)} ขณะที่ถอยเฉลี่ย -$${s.win_avg_mae_usd.toFixed(0)} ปัจจุบันระบบคุมความเสี่ยงอยู่ในโหมด ${s.risk_mode} (${s.risk_mode_mult}x): ${s.risk_insight_th}`,
          facts,
        };
      }

      if (q.includes('กับดัก') || q.includes('ระวัง') || q.includes('ความเสี่ยง')) {
        const trap = sanitizeForMembers(String(intel?.trader_trap || 'ระวังการไล่ราคาในโซนยืดตัวและช่วงก่อนประกาศข่าวแรงโดยไม่มีแท่งยืนยัน M15'));
        if (desk?.volatility?.h1_atr14) facts.push(`ATR H1 ปัจจุบัน $${desk.volatility.h1_atr14}`);
        return {
          text: `จุดที่ต้องระวังที่สุดในรอบนี้: ${trap}`,
          facts,
        };
      }

      // Default: Daily Plan & Levels summary
      const bull = Number(intel?.bull_pct ?? intel?.bias_up_pct ?? 55);
      facts.push(`Spot อ้างอิง $${spot?.toLocaleString('en-US') ?? '—'}`);
      facts.push(`Pivot สมดุล $${desk?.levels_ref?.pivot?.toLocaleString('en-US') ?? '—'}`);
      facts.push(`น้ำหนักรอบนี้ ขึ้น ${bull}% / ลง ${100 - bull}%`);
      return {
        text: `สรุปแผนรอบล่าสุด (${intel?.generated_at_ict || desk?.updated_at_ict || 'ล่าสุด'}): ${sanitizeForMembers(intel?.daily_bias || intel?.headline_hook || 'ติดตามโซนรับ-ต้านสำคัญบนกราฟ')}\n\n• ฝั่ง BUY: ${sanitizeForMembers(intel?.buy_setup || 'รออัปเดต')}\n• ฝั่ง SELL: ${sanitizeForMembers(intel?.sell_setup || 'รออัปเดต')}\n\nหมายเหตุ: ข้อมูลเพื่อประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน`,
        facts,
      };
    };
  }, [desk, intel, newsImpact, results, spot, thaiGoldCtx]);

  const sendPrompt = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const ans = answerQuestion(clean);
    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: 'user', text: clean },
      { id: `a_${Date.now() + 1}`, role: 'assistant', text: ans.text, facts: ans.facts },
    ]);
    setInput('');
  };

  return (
    <div className="v12-page">
      <header className="v12-desk-header">
        <div className="v12-desk-head-top">
          <div>
            <div className="v12-eyebrow">TLAB AI INSIGHTS · ข่าวตลาดรายวัน &amp; สถิติทองหลังข่าวจริง</div>
            <h1 className="v12-h1">AI Insights · ทองหลังข่าว 15 นาที &amp; เรดาร์ข่าวเด่น</h1>
          </div>
          {onNavigate && (
            <button type="button" className="v12-btn-primary" onClick={() => onNavigate('today')}>
              เปิดหน้า Data-Driven Trade ↗
            </button>
          )}
        </div>
      </header>

      {/* Grounded TLaB AI Copilot Chat */}
      <section className="v12-card">
        <div className="v12-section-head">
          <div>
            <div className="v12-eyebrow">DATA-GROUNDED ASSISTANT · ตอบจากตัวเลขจริงในระบบเท่านั้น</div>
            <h2 className="v12-h2"><Sparkles size={17} style={{ verticalAlign: -3 }} /> ถามผู้ช่วยวิเคราะห์ทองคำ TLaB</h2>
          </div>
        </div>

        <div className="v12-quick-prompts">
          {QUICK_PROMPTS.map((p) => (
            <button key={p} type="button" className="v12-prompt-chip" onClick={() => sendPrompt(p)}>
              {p}
            </button>
          ))}
        </div>

        <div className="v12-chat-log">
          {messages.map((m) => (
            <div key={m.id} className={`v12-chat-msg ${m.role}`}>
              <div className="v12-chat-bubble">
                {m.text.split('\n').map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
                {m.facts && m.facts.length > 0 && (
                  <div className="v12-chat-facts">
                    {m.facts.map((f, i) => (
                      <span key={i} className="v12-badge gold mono">{f}</span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <form
          className="v12-chat-form"
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(input);
          }}
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="พิมพ์คำถาม เช่น แผนวันนี้ ทองไทยแพงไหม ข่าวเขย่าทองกี่เหรียญ หรือ CFTC COT..."
          />
          <button type="submit" className="v12-btn-primary">
            <Send size={14} /> ถามข้อมูลจริง
          </button>
        </form>
      </section>

      {/* Full Post-News 15m / 1h Real Impact Table */}
      <section className="v12-card">
        <div className="v12-section-head">
          <div>
            <div className="v12-eyebrow">POST-NEWS GOLD IMPACT · วัดจากแท่งราคา 15 นาทีจริง</div>
            <h2 className="v12-h2"><Clock size={17} style={{ verticalAlign: -3 }} /> ทองคำขยับจริงเท่าไหร่หลังประกาศข่าว (15 นาที / 1 ชม.)</h2>
          </div>
          {newsImpact && (
            <div className="v12-impact-kpis mono">
              <span>เฉลี่ย 15 นาที: <b>±${newsImpact.avg_abs_move_15m_usd ?? '—'}</b></span>
              <span>กรอบแกว่ง 1 ชม.: <b>${newsImpact.avg_range_1h_usd ?? '—'}</b></span>
            </div>
          )}
        </div>

        <div className="v12-table-wrap">
          <table className="v12-table">
            <thead>
              <tr>
                <th>วัน-เวลา (ICT)</th>
                <th>ข่าวเศรษฐกิจสหรัฐฯ</th>
                <th>ระดับ</th>
                <th className="num">ราคาเปิดข่าว</th>
                <th className="num">15 นาทีหลังข่าว</th>
                <th className="num">1 ชม. หลังข่าว</th>
                <th className="num">กรอบแกว่ง 1 ชม.</th>
              </tr>
            </thead>
            <tbody>
              {(newsImpact?.recent_events || []).map((ev) => (
                <tr key={ev.id}>
                  <td className="mono small">{ev.date_ict} {ev.time_ict}</td>
                  <td>
                    <b>{ev.title}</b>
                    {ev.actual && (
                      <div className="v12-muted tiny mono">
                        จริง: {ev.actual} · คาด: {ev.forecast || '—'} · ก่อนหน้า: {ev.previous || '—'}
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={`v12-badge ${ev.impact === 'High' ? 'bear' : 'gold'}`}>{ev.impact}</span>
                  </td>
                  <td className="num mono small">{ev.price_before ? `$${ev.price_before.toLocaleString('en-US')}` : '—'}</td>
                  <td className={`num mono ${(ev.move_15m_usd ?? 0) >= 0 ? 'bull' : 'bear'}`}>
                    {ev.move_15m_usd != null ? (
                      <>
                        {ev.move_15m_usd >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                        {ev.move_15m_usd >= 0 ? '+' : ''}${ev.move_15m_usd.toFixed(2)}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className={`num mono ${(ev.move_1h_usd ?? 0) >= 0 ? 'bull' : 'bear'}`}>
                    {ev.move_1h_usd != null ? `${ev.move_1h_usd >= 0 ? '+' : ''}$${ev.move_1h_usd.toFixed(2)}` : '—'}
                  </td>
                  <td className="num mono">
                    {ev.range_1h_usd != null ? `$${ev.range_1h_usd.toFixed(2)}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Curated News Radar + Live News Wire */}
      <CuratedNewsRadar termData={termData} onOpenFull={() => onNavigate?.('market')} />

      <section className="v12-card">
        <div className="v12-section-head">
          <div>
            <div className="v12-eyebrow">LIVE MACRO WIRE</div>
            <h2 className="v12-h2"><Newspaper size={17} style={{ verticalAlign: -3 }} /> ข่าวตลาดทองคำและมหภาคล่าสุด</h2>
          </div>
        </div>
        <NewsWire />
      </section>
    </div>
  );
};
