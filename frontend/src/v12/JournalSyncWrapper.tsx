import React, { useState } from 'react';
import { BookOpen, Check, Copy, Download, ShieldCheck } from 'lucide-react';
import { JournalPage } from '../components/JournalPage';

interface Props {
  livePrice?: number;
  onFirewallUpdated?: () => void;
}

const MT5_READONLY_SYNC_MQ5 = `//+------------------------------------------------------------------+
//| TLaB_Journal_ReadOnly_Sync.mq5                                   |
//| Trade Like a Boss (tlabgold.com) — Read-Only MT5 Trade Exporter  |
//| Exports closed deals to CSV for 1-click import into TLaB Journal |
//| Safety: ZERO order placement / ZERO account modification         |
//+------------------------------------------------------------------+
#property copyright "Trade Like a Boss"
#property link      "https://tlabgold.com"
#property version   "1.00"
#property script_show_inputs

input int InpDaysBack = 90; // Export closed deals from last N days

void OnStart()
{
   datetime toTime   = TimeCurrent();
   datetime fromTime = toTime - (InpDaysBack * 86400);
   if(!HistorySelect(fromTime, toTime))
   {
      Print("TLaB Journal Export: HistorySelect failed.");
      return;
   }

   string fname = "TLAB_MT5_Journal_" + IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)) + ".csv";
   int handle = FileOpen(fname, FILE_WRITE|FILE_CSV|FILE_ANSI, ',');
   if(handle == INVALID_HANDLE)
   {
      Print("TLaB Journal Export: Cannot open file ", fname);
      return;
   }

   FileWrite(handle, "ticket", "symbol", "side", "lots", "entry_price", "exit_price", "pnl", "closed_at");

   int total = HistoryDealsTotal();
   int count = 0;
   for(int i = 0; i < total; i++)
   {
      ulong ticket = HistoryDealGetTicket(i);
      if(ticket == 0) continue;
      long entry = HistoryDealGetInteger(ticket, DEAL_ENTRY);
      if(entry != DEAL_ENTRY_OUT && entry != DEAL_ENTRY_OUT_BY) continue;

      long type = HistoryDealGetInteger(ticket, DEAL_TYPE);
      string side = (type == DEAL_TYPE_SELL) ? "BUY" : "SELL"; // closing deal type is opposite
      string sym = HistoryDealGetString(ticket, DEAL_SYMBOL);
      double lots = HistoryDealGetDouble(ticket, DEAL_VOLUME);
      double price = HistoryDealGetDouble(ticket, DEAL_PRICE);
      double profit = HistoryDealGetDouble(ticket, DEAL_PROFIT)
                    + HistoryDealGetDouble(ticket, DEAL_SWAP)
                    + HistoryDealGetDouble(ticket, DEAL_COMMISSION);
      datetime tm = (datetime)HistoryDealGetInteger(ticket, DEAL_TIME);

      FileWrite(handle,
         IntegerToString(ticket),
         sym,
         side,
         DoubleToString(lots, 2),
         DoubleToString(price, 2),
         DoubleToString(price, 2),
         DoubleToString(profit, 2),
         TimeToString(tm, TIME_DATE|TIME_SECONDS)
      );
      count++;
   }
   FileClose(handle);
   Alert("TLaB Journal Exported ", count, " closed trades to MQL5/Files/", fname);
}
`;

export const JournalSyncWrapper: React.FC<Props> = ({ livePrice, onFirewallUpdated }) => {
  const [showMt5Guide, setShowMt5Guide] = useState(false);
  const [copied, setCopied] = useState(false);

  const downloadMq5 = () => {
    const blob = new Blob([MT5_READONLY_SYNC_MQ5], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'TLaB_Journal_ReadOnly_Sync.mq5';
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyMq5 = async () => {
    try {
      await navigator.clipboard.writeText(MT5_READONLY_SYNC_MQ5);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // ignore
    }
  };

  return (
    <div className="v12-page">
      <header className="v12-desk-header">
        <div className="v12-desk-head-top">
          <div>
            <div className="v12-eyebrow">TLAB TRADING JOURNAL · ฟรี 1 บัญชี ดึงเทรดจริงจาก MT5 &amp; วัดคะแนนวินัย</div>
            <h1 className="v12-h1"><BookOpen size={26} style={{ verticalAlign: -5 }} /> Trading Journal &amp; ระบบตรวจวินัยการเทรด</h1>
          </div>
          <div className="v12-head-actions">
            <button type="button" className="v12-btn-primary" onClick={downloadMq5}>
              <Download size={14} /> ดาวน์โหลด MT5 Read-Only Script (.mq5)
            </button>
            <button type="button" className="v12-btn-ghost" onClick={() => setShowMt5Guide((v) => !v)}>
              {showMt5Guide ? 'ซ่อนวิธีดึงจาก MT5' : 'วิธีเชื่อม MT5 (ปลอดภัยไม่ต้องให้รหัสผ่าน)'}
            </button>
          </div>
        </div>
        <div className="v12-inline-notice" style={{ marginTop: 10 }}>
          <ShieldCheck size={15} />
          <span>
            <b>ปลอดภัยกว่า 100%:</b> ไม่ต้องกรอกรหัสผ่านบัญชีบนเว็บ ใช้สคริปต์อ่านอย่างเดียว (`.mq5`) หรืออัปโหลดไฟล์รายงาน MT5 HTML/CSV ด้านล่าง ระบบบันทึกขึ้นบัญชี Supabase ส่วนตัวให้อัตโนมัติ
          </span>
        </div>
      </header>

      {showMt5Guide && (
        <section className="v12-card">
          <div className="v12-section-head">
            <div>
              <div className="v12-eyebrow">READ-ONLY MT5 SYNC GUIDE</div>
              <h2 className="v12-h2">ดึงประวัติเทรดจริงจาก MT5 ได้ 2 วิธี</h2>
            </div>
            <button type="button" className="v12-btn-ghost" onClick={copyMq5}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'คัดลอกโค้ด .mq5 แล้ว' : 'คัดลอกโค้ด .mq5'}</span>
            </button>
          </div>
          <div className="v12-steps-row">
            <div className="v12-step-box">
              <b>วิธีที่ 1 (เร็วสุด 10 วิ): MT5 Report HTML</b>
              <p className="v12-muted small">
                เปิด MT5 → แถบ History → คลิกขวาเลือก <b>Report → HTML</b> แล้วกดปุ่มนำเข้าไฟล์ด้านล่าง ระบบอ่านทุกไม้เข้า Journal ทันที
              </p>
            </div>
            <div className="v12-step-box">
              <b>วิธีที่ 2: สคริปต์ Read-Only (.mq5)</b>
              <p className="v12-muted small">
                วางไฟล์ <code>TLaB_Journal_ReadOnly_Sync.mq5</code> ใน <code>MQL5/Scripts</code> → ลากลงกราฟ จะได้ไฟล์ CSV สะอาดใน <code>MQL5/Files</code>
              </p>
            </div>
            <div className="v12-step-box">
              <b>วิเคราะห์จุดรั่วไหลอัตโนมัติ</b>
              <p className="v12-muted small">
                หลังนำเข้า ระบบสร้าง Equity Curve ($ / R / %), ปฏิทินกำไรขาดทุนรายวัน, แท็กความผิดพลาด และวัด <b>% ทำตามแผน</b> ให้อัตโนมัติ
              </p>
            </div>
          </div>
        </section>
      )}

      <JournalPage livePrice={livePrice} onFirewallUpdated={onFirewallUpdated} />
    </div>
  );
};
