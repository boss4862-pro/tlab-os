import React from 'react';
import { ExternalLink, ShieldAlert } from 'lucide-react';

export const ComplianceFooter: React.FC = () => {
  return (
    <footer className="compliance-footer">
      <div className="compliance-footer-inner">
        <div className="stack-sm" style={{ gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5 }}>
            <ShieldAlert size={14} style={{ color: 'var(--gold)' }} />
            <span>TRADE LIKE A BOSS (TLaB OS) — แพลตฟอร์มวิเคราะห์ทองคำและมหภาคสำหรับสมาชิก</span>
          </div>
          <div className="text-muted" style={{ fontSize: 11.5 }}>
            บทวิเคราะห์นี้จัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน · ป้าย <code className="mono">LIVE</code> คือข้อมูลสดจากตลาด/FRED/CFTC และป้าย <code className="mono">MODEL EST.</code> คือโมเดลคณิตศาสตร์ประมาณการ
          </div>
        </div>
        <a
          className="pill active"
          href="https://lin.ee/S8m3XSx"
          target="_blank"
          rel="noreferrer"
          style={{ textDecoration: 'none', whiteSpace: 'nowrap' }}
        >
          <ExternalLink size={13} /> สอบถามเรื่องการดูแลบัญชีเทรด · LINE OA
        </a>
      </div>
    </footer>
  );
};
