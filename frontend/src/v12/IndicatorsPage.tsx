import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, LineChart } from 'lucide-react';
import { useDeskLevels, useRoundHistory } from './hooks';

function buildDailyLevelsPineScript(params: {
  dateIct: string;
  pivot: number;
  sd1High: number;
  sd1Low: number;
  buyLow: number;
  buyHigh: number;
  buySl: number;
  buyTp1: number;
  sellLow: number;
  sellHigh: number;
  sellSl: number;
  sellTp1: number;
  tpoPoc: number;
}) {
  return `//@version=6
indicator("TLaB Institutional Gold Levels (${params.dateIct})", overlay=true, max_lines_count=40, max_labels_count=40)

// =========================================================================
// Trade Like a Boss (tlabgold.com) — Real Daily Levels & Session Structure
// Auto-generated from latest plan round (${params.dateIct})
// Note: Educational decision-support tool, not investment advice.
// =========================================================================

grpPlan = "1. Daily Plan Zones (${params.dateIct})"
showPlan   = input.bool(true,  "Show Daily Buy / Sell Zones", group=grpPlan)
pPivot     = input.float(${params.pivot}, "Pivot Balance", group=grpPlan)
pBuyLow    = input.float(${params.buyLow}, "Buy Zone Low", group=grpPlan)
pBuyHigh   = input.float(${params.buyHigh}, "Buy Zone High", group=grpPlan)
pBuySl     = input.float(${params.buySl}, "Buy SL", group=grpPlan)
pBuyTp1    = input.float(${params.buyTp1}, "Buy TP1", group=grpPlan)
pSellLow   = input.float(${params.sellLow}, "Sell Zone Low", group=grpPlan)
pSellHigh  = input.float(${params.sellHigh}, "Sell Zone High", group=grpPlan)
pSellSl    = input.float(${params.sellSl}, "Sell SL", group=grpPlan)
pSellTp1   = input.float(${params.sellTp1}, "Sell TP1", group=grpPlan)

grpVol = "2. Institutional Volatility & Structure"
showSd     = input.bool(true, "Show Weekly 1SD Envelope", group=grpVol)
pSdHigh    = input.float(${params.sd1High}, "Weekly 1SD Upper", group=grpVol)
pSdLow     = input.float(${params.sd1Low}, "Weekly 1SD Lower", group=grpVol)
pTpoPoc    = input.float(${params.tpoPoc}, "Session TPO POC", group=grpVol)
showVwap   = input.bool(true, "Show Session VWAP", group=grpVol)
showPdhPdl = input.bool(true, "Show PDH / PDL", group=grpVol)

// Live Daily & VWAP structure
[pdh, pdl] = request.security(syminfo.tickerid, "D", [high[1], low[1]], lookahead=barmerge.lookahead_on)
vwapVal = ta.vwap(hlc3)

plot(showVwap ? vwapVal : na, "Session VWAP", color=color.new(#d4a843, 15), linewidth=2)
plot(showPdhPdl ? pdh : na, "PDH", color=color.new(#c43131, 55), style=plot.style_linebr, linewidth=1)
plot(showPdhPdl ? pdl : na, "PDL", color=color.new(#0e855b, 55), style=plot.style_linebr, linewidth=1)

// Plan & institutional horizontal lines on latest bars
var line lPivot = na
var line lSdHi  = na
var line lSdLo  = na
var line lPoc   = na
var box  bBuy   = na
var box  bSell  = na

if barstate.islast
    line.delete(lPivot), line.delete(lSdHi), line.delete(lSdLo), line.delete(lPoc)
    box.delete(bBuy), box.delete(bSell)
    x1 = bar_index - 60
    x2 = bar_index + 12
    if pPivot > 0
        lPivot := line.new(x1, pPivot, x2, pPivot, color=color.new(#d4a843, 0), width=2)
    if showSd and pSdHigh > 0 and pSdLow > 0
        lSdHi := line.new(x1, pSdHigh, x2, pSdHigh, color=color.new(#6366f1, 25), style=line.style_dotted)
        lSdLo := line.new(x1, pSdLow,  x2, pSdLow,  color=color.new(#6366f1, 25), style=line.style_dotted)
    if pTpoPoc > 0
        lPoc := line.new(x1, pTpoPoc, x2, pTpoPoc, color=color.new(#0284c7, 20), style=line.style_dashed)
    if showPlan and pBuyLow > 0 and pBuyHigh > 0
        bBuy := box.new(x1, pBuyHigh, x2, pBuyLow, border_color=color.new(#0e855b, 20), bgcolor=color.new(#0e855b, 84), text="TLAB BUY ZONE", text_color=#0e855b, text_size=size.small)
    if showPlan and pSellLow > 0 and pSellHigh > 0
        bSell := box.new(x1, pSellHigh, x2, pSellLow, border_color=color.new(#c43131, 20), bgcolor=color.new(#c43131, 84), text="TLAB SELL ZONE", text_color=#c43131, text_size=size.small)

// Compact Institutional HUD Table
var table hud = table.new(position.top_right, 2, 5, bgcolor=color.new(#0e1219, 12), border_color=color.new(#d4a843, 55), border_width=1)
if barstate.islast
    atrH1 = request.security(syminfo.tickerid, "60", ta.atr(14))
    table.cell(hud, 0, 0, "TRADE LIKE A BOSS", text_color=#d4a843, text_size=size.small)
    table.cell(hud, 1, 0, "${params.dateIct}", text_color=#98a2b3, text_size=size.small)
    table.cell(hud, 0, 1, "Pivot Balance", text_color=#cbd5e1, text_size=size.tiny)
    table.cell(hud, 1, 1, str.tostring(pPivot, "#.##"), text_color=#d4a843, text_size=size.tiny)
    table.cell(hud, 0, 2, "Buy / Sell SL", text_color=#cbd5e1, text_size=size.tiny)
    table.cell(hud, 1, 2, str.tostring(pBuySl, "#.#") + " / " + str.tostring(pSellSl, "#.#"), text_color=#f8fafc, text_size=size.tiny)
    table.cell(hud, 0, 3, "TPO POC", text_color=#cbd5e1, text_size=size.tiny)
    table.cell(hud, 1, 3, str.tostring(pTpoPoc, "#.##"), text_color=#38bdf8, text_size=size.tiny)
    table.cell(hud, 0, 4, "H1 ATR(14)", text_color=#cbd5e1, text_size=size.tiny)
    table.cell(hud, 1, 4, "$" + str.tostring(atrH1, "#.##"), text_color=#f8fafc, text_size=size.tiny)
`;
}

const CONFIRM_GUARD_PINE = `//@version=6
indicator("TLaB M15 Confirmation & Anti-Chase Guard", overlay=true)

// =========================================================================
// Trade Like a Boss (tlabgold.com) — Discipline & Anti-Chase Filter
// Flags high-wick M15 reversal candles (>= 55% rejection wick) and warns
// when price stretches >= 1.7x H1 ATR away from Session VWAP.
// =========================================================================

wickThreshold = input.float(0.55, "Min Rejection Wick Ratio", minval=0.35, maxval=0.80, step=0.05)
atrStretch    = input.float(1.70, "Anti-Chase VWAP Stretch (x ATR)", minval=1.0, maxval=3.0, step=0.1)
rsiLen        = input.int(14, "RSI Length")

vwapVal = ta.vwap(hlc3)
atr14   = ta.atr(14)
rsiVal  = ta.rsi(close, rsiLen)

barRange   = math.max(high - low, syminfo.mintick)
lowerWick  = math.min(open, close) - low
upperWick  = high - math.max(open, close)

bullReject = (lowerWick / barRange) >= wickThreshold and close > open
bearReject = (upperWick / barRange) >= wickThreshold and close < open

overExtendedUp = (close - vwapVal) >= (atrStretch * atr14) and rsiVal >= 72
overExtendedDn = (vwapVal - close) >= (atrStretch * atr14) and rsiVal <= 28

plot(vwapVal, "Session VWAP", color=color.new(#d4a843, 15), linewidth=2)
plot(vwapVal + atrStretch * atr14, "Anti-Chase Upper", color=color.new(#c43131, 60), style=plot.style_circles)
plot(vwapVal - atrStretch * atr14, "Anti-Chase Lower", color=color.new(#0e855b, 60), style=plot.style_circles)

plotshape(bullReject, title="Bull Confirm Wick", location=location.belowbar, style=shape.triangleup, color=#0e855b, size=size.tiny, text="CFM")
plotshape(bearReject, title="Bear Confirm Wick", location=location.abovebar, style=shape.triangledown, color=#c43131, size=size.tiny, text="CFM")

bgcolor(overExtendedUp ? color.new(#c43131, 90) : overExtendedDn ? color.new(#0e855b, 90) : na, title="Anti-Chase Zone")

alertcondition(bullReject, title="TLaB Bullish Confirmation", message="TLaB M15 Bullish Rejection Confirmed on {{ticker}} at {{close}}")
alertcondition(bearReject, title="TLaB Bearish Confirmation", message="TLaB M15 Bearish Rejection Confirmed on {{ticker}} at {{close}}")
`;

export const IndicatorsPage: React.FC = () => {
  const { data: desk } = useDeskLevels();
  const { data: history } = useRoundHistory();
  const [selected, setSelected] = useState<'levels' | 'confirm'>('levels');
  const [copied, setCopied] = useState(false);

  const latestRound = history?.rounds?.[0];

  const pineLevels = useMemo(() => {
    const spot = desk?.spot_live ?? latestRound?.spot_ref ?? 3729;
    return buildDailyLevelsPineScript({
      dateIct: desk?.date_ict || latestRound?.date_ict || 'latest',
      pivot: desk?.levels_ref?.pivot ?? latestRound?.pivot ?? spot,
      sd1High: desk?.volatility?.weekly_1sd_high ?? +(spot + 120).toFixed(2),
      sd1Low: desk?.volatility?.weekly_1sd_low ?? +(spot - 120).toFixed(2),
      buyLow: latestRound?.buy_zone?.low ?? +(spot - 25).toFixed(2),
      buyHigh: latestRound?.buy_zone?.high ?? +(spot - 15).toFixed(2),
      buySl: latestRound?.buy_zone?.sl ?? +(spot - 40).toFixed(2),
      buyTp1: latestRound?.buy_zone?.tps?.[0] ?? +(spot + 25).toFixed(2),
      sellLow: latestRound?.sell_zone?.low ?? +(spot + 18).toFixed(2),
      sellHigh: latestRound?.sell_zone?.high ?? +(spot + 28).toFixed(2),
      sellSl: latestRound?.sell_zone?.sl ?? +(spot + 42).toFixed(2),
      sellTp1: latestRound?.sell_zone?.tps?.[0] ?? +(spot - 20).toFixed(2),
      tpoPoc: desk?.tpo?.poc ?? spot,
    });
  }, [desk, latestRound]);

  const activeCode = selected === 'levels' ? pineLevels : CONFIRM_GUARD_PINE;
  const activeFile = selected === 'levels' ? `tlab_daily_levels_${desk?.date_ict || 'latest'}.pine` : 'tlab_m15_confirm_guard.pine';

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // ignore
    }
  };

  const downloadPine = () => {
    const blob = new Blob([activeCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="v12-page">
      <header className="v12-desk-header">
        <div className="v12-desk-head-top">
          <div>
            <div className="v12-eyebrow">TRADINGVIEW PINE SCRIPT V6 · อินดิเคเตอร์ใช้ได้จริง 100%</div>
            <h1 className="v12-h1"><LineChart size={26} style={{ verticalAlign: -5 }} /> อินดิเคเตอร์สำหรับ TradingView</h1>
          </div>
          <div className="v12-head-actions">
            <button type="button" className="v12-btn-primary" onClick={copyCode}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'คัดลอกโค้ดแล้ว' : 'คัดลอก Pine Script'}</span>
            </button>
            <button type="button" className="v12-btn-ghost" onClick={downloadPine}>
              <Download size={14} /> ดาวน์โหลด .pine
            </button>
          </div>
        </div>
        <p className="v12-muted" style={{ marginTop: 8, maxWidth: 820 }}>
          สร้างสคริปต์ Pine Script v6 อัตโนมัติโดยฝังระดับราคาจริงจากแผนรอบล่าสุด ({desk?.date_ict || 'ล่าสุด'}) ทั้งโซน Buy/Sell, Pivot, กรอบ 1SD และ TPO POC ก๊อปปี้ไปวางใน TradingView Pine Editor ใช้งานได้ทันทีฟรี
        </p>
      </header>

      <div className="v12-ind-tabs">
        <button
          type="button"
          className={`v12-ind-card ${selected === 'levels' ? 'on' : ''}`}
          onClick={() => setSelected('levels')}
        >
          <div className="v12-eyebrow">PINE V6 · AUTO-SYNCED TO TODAY&apos;S PLAN</div>
          <b>1. TLaB Institutional Gold Levels</b>
          <p className="v12-muted small">
            วาดโซน Buy/Sell แผนวันนี้ + Pivot + 1SD สัปดาห์ + TPO POC + PDH/PDL + Session VWAP พร้อมตาราง HUD มุมขวาบน
          </p>
        </button>

        <button
          type="button"
          className={`v12-ind-card ${selected === 'confirm' ? 'on' : ''}`}
          onClick={() => setSelected('confirm')}
        >
          <div className="v12-eyebrow">PINE V6 · DISCIPLINE &amp; ENTRY FILTER</div>
          <b>2. TLaB M15 Confirmation &amp; Anti-Chase Guard</b>
          <p className="v12-muted small">
            ตรวจจับแท่งไส้ปฏิเสธราคา M15 (Wick ≥ 55%) พร้อมไฮไลต์โซนยืดตัวห้ามไล่ราคา (|VWAP| ≥ 1.7 ATR) และ Alert Conditions
          </p>
        </button>
      </div>

      <section className="v12-card">
        <div className="v12-section-head">
          <div className="mono small"><Code2 size={15} style={{ verticalAlign: -3 }} /> {activeFile}</div>
          <span className="v12-badge gold">พร้อมวางบน TradingView Pine Editor v6</span>
        </div>
        <pre className="v12-code-block mono">
          <code>{activeCode}</code>
        </pre>

        <div className="v12-steps-row" style={{ marginTop: 16 }}>
          <div className="v12-step-box">
            <b>ขั้นที่ 1: เปิด TradingView</b>
            <p className="v12-muted small">เปิดกราฟ XAUUSD แล้วกดแถบ <b>Pine Editor</b> ด้านล่างหน้าจอ</p>
          </div>
          <div className="v12-step-box">
            <b>ขั้นที่ 2: วางโค้ดแล้วกด Save</b>
            <p className="v12-muted small">ลบโค้ดตัวอย่างเดิมออก วางโค้ดที่คัดลอกจากหน้านี้ แล้วกด <b>Add to chart</b></p>
          </div>
          <div className="v12-step-box">
            <b>ขั้นที่ 3: ตั้ง TradingView Alert</b>
            <p className="v12-muted small">สามารถสร้างแจ้งเตือนจากเงื่อนไข <code>TLaB Bullish/Bearish Confirmation</code> ได้ทันที</p>
          </div>
        </div>
      </section>
    </div>
  );
};
