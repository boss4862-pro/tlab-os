import React, { useMemo, useState } from 'react';
import {
  Bot,
  Calculator,
  CheckCircle2,
  ExternalLink,
  Layers,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { useDeskLevels, usePlanResults } from './hooks';
import { PlanResultsLedger } from './PlanResultsLedger';

const SEVEN_GUARDS = [
  {
    no: '01',
    title: 'ATR Dynamic SL Floor',
    desc: 'กำหนดระยะ Stop Loss ตามความผันผวนจริง (H1 ATR) ไม่ตั้งสั้นเกินจนโดนกวาดไส้ และไม่ถ่างเกินงบความเสี่ยง',
  },
  {
    no: '02',
    title: 'Breakout Trigger Guard',
    desc: 'บล็อกจุดเบรกเอาต์ที่อยู่ติดแนวต้าน/รับสถาบันหรือฐานวอลุ่มหลัก (ห่าง < 0.7× H1 ATR) เพื่อลดสัญญาณหลอก',
  },
  {
    no: '03',
    title: 'Overnight News Blackout',
    desc: 'ปิดการเปิดออเดอร์ใหม่อัตโนมัติช่วงประกาศข่าวแรงสหรัฐฯ รวมถึงหน้าต่างข่าวที่ข้ามเที่ยงคืนเวลาไทย',
  },
  {
    no: '04',
    title: 'M15 Rejection Confirmation',
    desc: 'รอแท่งเทียน M15 ปิดยืนยันทิศทางหรือเกิดไส้ปฏิเสธราคาชัดเจนก่อนเข้า ไม่เปิดไม้สวนแรงเทขายแบบหลับตา',
  },
  {
    no: '05',
    title: 'BE Partial Lock (40%)',
    desc: 'เมื่อราคาวิ่งถึงระยะเป้าหมายแรก ระบบแบ่งปิดล็อกกำไรและเลื่อน Stop Loss บังหน้าทุนอัตโนมัติ',
  },
  {
    no: '06',
    title: 'Anti-Squeeze & Adaptive Defensive Mode',
    desc: 'หากตลาดผันผวนผิดปกติหรือขาดทุนติดกัน ระบบลดขนาดความเสี่ยงลง 50% (0.5x) และเพิ่มความเข้มแท่งยืนยันทันที',
  },
  {
    no: '07',
    title: 'Auto Opposite Close on Switch',
    desc: 'เมื่อโครงสร้างราคาเปลี่ยนหน้า (Switch) ระบบปิดไม้ฝั่งเดิมที่แผนเป็นโมฆะทันที ไม่ถือสวนเทรนด์',
  },
];

export const AutoTradeEaPage: React.FC = () => {
  const { data: desk } = useDeskLevels();
  const { data: results } = usePlanResults();

  const [balance, setBalance] = useState(5000);
  const [riskPct, setRiskPct] = useState(1.0);
  const [slMultiplier, setSlMultiplier] = useState(1.2);
  const [defensiveMode, setDefensiveMode] = useState(results?.summary?.risk_mode === 'DEFENSIVE');

  const h1Atr = desk?.volatility?.h1_atr14 ?? 12.5;

  const sim = useMemo(() => {
    const mult = defensiveMode ? 0.5 : 1.0;
    const effectiveRiskPct = riskPct * mult;
    const riskUsd = (balance * effectiveRiskPct) / 100;
    const slDistUsd = Math.max(6, +(h1Atr * slMultiplier).toFixed(1));
    // XAUUSD standard contract: 1.00 lot = $100 per $1 move
    const rawLot = riskUsd / (slDistUsd * 100);
    const lot = Math.max(0.01, Math.floor(rawLot * 100) / 100);
    const actualRiskUsd = +(lot * slDistUsd * 100).toFixed(2);
    const maxDailyLossUsd = +(balance * 0.03).toFixed(2);
    return { effectiveRiskPct, riskUsd, slDistUsd, lot, actualRiskUsd, maxDailyLossUsd };
  }, [balance, riskPct, slMultiplier, defensiveMode, h1Atr]);

  return (
    <div className="v12-page">
      <header className="v12-desk-header">
        <div className="v12-desk-head-top">
          <div>
            <div className="v12-eyebrow">TLAB AUTO-EXECUTION SYSTEM · บอททองคำ XAUUSD สำหรับ MT5</div>
            <h1 className="v12-h1"><Bot size={26} style={{ verticalAlign: -5 }} /> ระบบเทรดอัตโนมัติ (MT5 Gold EA)</h1>
          </div>
          <a
            href="https://lin.ee/S8m3XSx"
            target="_blank"
            rel="noopener noreferrer"
            className="v12-btn-primary"
          >
            สอบถามรายละเอียดผ่าน LINE OA <ExternalLink size={14} />
          </a>
        </div>
        <p className="v12-muted" style={{ marginTop: 8, maxWidth: 820 }}>
          ระบบส่งคำสั่งตามแผนวิเคราะห์ทองคำ 3 รอบต่อวัน (เช้า · ลอนดอน · หลังข่าว) พร้อมกลไกคัดกรองแท่งยืนยันและคุมความเสี่ยง 7 ชั้น
          แสดงผลลัพธ์จริงทุกไม้แบบโปร่งใสทั้งไม้ชนะ เท่าทุน และแพ้ ไม่มีการันตีกำไร
        </p>
      </header>

      {/* Interactive EA Lot & Risk Budget Simulator (uses real live H1 ATR) */}
      <section className="v12-card">
        <div className="v12-section-head">
          <div>
            <div className="v12-eyebrow">LIVE RISK &amp; LOT SIMULATOR · คำนวณจาก H1 ATR ตลาดจริง (${h1Atr})</div>
            <h2 className="v12-h2"><Calculator size={17} style={{ verticalAlign: -3 }} /> จำลองขนาด Lot และงบความเสี่ยงของระบบ EA</h2>
          </div>
          <label className="v12-toggle-pill">
            <input
              type="checkbox"
              checked={defensiveMode}
              onChange={(e) => setDefensiveMode(e.target.checked)}
            />
            <Sliders size={14} />
            <span>โหมดตั้งรับ (Defensive 0.5x)</span>
          </label>
        </div>

        <div className="v12-sim-grid">
          <div className="v12-sim-inputs">
            <label className="v12-field">
              <span>ขนาดเงินทุนในบัญชี (USD)</span>
              <input
                type="number"
                min={100}
                step={100}
                value={balance}
                onChange={(e) => setBalance(Math.max(100, Number(e.target.value) || 0))}
              />
            </label>
            <label className="v12-field">
              <span>ความเสี่ยงต่อไม้ (% ต่อ Balance)</span>
              <input
                type="number"
                min={0.2}
                max={3}
                step={0.1}
                value={riskPct}
                onChange={(e) => setRiskPct(Math.max(0.1, Math.min(5, Number(e.target.value) || 0.5)))}
              />
            </label>
            <label className="v12-field">
              <span>ระยะ Stop Loss เทียบ H1 ATR ({h1Atr} USD)</span>
              <input
                type="number"
                min={0.6}
                max={2.5}
                step={0.1}
                value={slMultiplier}
                onChange={(e) => setSlMultiplier(Math.max(0.5, Math.min(3, Number(e.target.value) || 1.2)))}
              />
            </label>
          </div>

          <div className="v12-sim-outputs">
            <div className="v12-kpi-box">
              <span className="v12-muted tiny">ขนาด Lot ที่ระบบคำนวณ</span>
              <b className="mono v12-kpi-val gold">{sim.lot.toFixed(2)} Lots</b>
              <span className="v12-muted tiny">เสี่ยงจริง {sim.effectiveRiskPct.toFixed(2)}% ต่อไม้</span>
            </div>
            <div className="v12-kpi-box">
              <span className="v12-muted tiny">ระยะ SL อิงความผันผวนจริง</span>
              <b className="mono v12-kpi-val">${sim.slDistUsd}</b>
              <span className="v12-muted tiny">({slMultiplier.toFixed(1)}× H1 ATR ${h1Atr})</span>
            </div>
            <div className="v12-kpi-box">
              <span className="v12-muted tiny">ความเสี่ยงสูงสุดต่อไม้</span>
              <b className="mono v12-kpi-val bear">-${sim.actualRiskUsd.toFixed(2)}</b>
              <span className="v12-muted tiny">เพดานหยุดพักรายวัน (3%): -${sim.maxDailyLossUsd.toFixed(0)}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 7-Layer Institutional Protection Architecture */}
      <section className="v12-card">
        <div className="v12-section-head">
          <div>
            <div className="v12-eyebrow">7-LAYER PROTECTION ARCHITECTURE</div>
            <h2 className="v12-h2"><ShieldCheck size={17} style={{ verticalAlign: -3 }} /> โครงสร้างระบบป้องกันความเสี่ยง 7 ชั้น</h2>
          </div>
        </div>
        <div className="v12-guards-grid">
          {SEVEN_GUARDS.map((g) => (
            <div key={g.no} className="v12-guard-card">
              <div className="v12-guard-no mono">{g.no}</div>
              <div>
                <b>{g.title}</b>
                <p className="v12-muted small">{g.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Verified Real Results Ledger */}
      <PlanResultsLedger results={results} />

      {/* Setup Steps */}
      <section className="v12-card">
        <div className="v12-section-head">
          <div>
            <div className="v12-eyebrow">DEPLOYMENT WORKFLOW</div>
            <h2 className="v12-h2"><Layers size={17} style={{ verticalAlign: -3 }} /> ขั้นตอนเริ่มใช้งานบนบัญชี MT5 ของคุณ</h2>
          </div>
        </div>
        <div className="v12-steps-row">
          <div className="v12-step-box">
            <CheckCircle2 size={18} className="gold" />
            <b>1. ตรวจบัญชีและตั้งงบเสี่ยง</b>
            <p className="v12-muted small">กำหนดความเสี่ยงต่อไม้ (แนะนำ 0.5%–1%) และตรวจสอบประเภทบัญชี XAUUSD บน MT5</p>
          </div>
          <div className="v12-step-box">
            <CheckCircle2 size={18} className="gold" />
            <b>2. ติดตั้งไฟล์ EA บน VPS / MT5</b>
            <p className="v12-muted small">เปิดสิทธิ์ WebRequest สำหรับรับแผนรายวัน 3 รอบและกติกาป้องกันข่าวแรงอัตโนมัติ</p>
          </div>
          <div className="v12-step-box">
            <CheckCircle2 size={18} className="gold" />
            <b>3. ติดตามผลผ่าน Journal &amp; Telegram</b>
            <p className="v12-muted small">ตรวจสอบทุกไม้ที่เข้าและคะแนนวินัยแบบเรียลไทม์ผ่านหน้า Trading Journal บนเว็บนี้</p>
          </div>
        </div>
      </section>
    </div>
  );
};
