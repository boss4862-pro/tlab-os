import React from 'react';
import { ExternalLink, ShieldAlert } from 'lucide-react';

interface Props {
  onOpenEditorial?: () => void;
  onOpenAcademy?: () => void;
}

export const ComplianceFooter: React.FC<Props> = ({ onOpenEditorial, onOpenAcademy }) => {
  return (
    <footer className="compliance-footer">
      <div className="compliance-footer-inner">
        <div className="stack-sm" style={{ gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12.5 }}>
            <ShieldAlert size={14} style={{ color: 'var(--gold)' }} />
            <span>TRADE LIKE A BOSS (TLaB OS) — แพลตฟอร์มวิเคราะห์ทองคำและมหภาคสำหรับสมาชิก</span>
          </div>
          <div className="text-muted" style={{ fontSize: 11.5, lineHeight: 1.55 }}>
            บทวิเคราะห์นี้จัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน · ข้อมูลราคาสด, ปฏิทินเศรษฐกิจ, ข่าวตลาดโลก และ CFTC COT จากแหล่งข้อมูลสาธารณะ
          </div>
          <div className="v8-footer-links">
            {onOpenEditorial && (
              <>
                <button type="button" className="v8-foot-link" onClick={onOpenEditorial}>เกี่ยวกับทีมวิจัย</button>
                <span className="v8-muted">·</span>
                <button type="button" className="v8-foot-link" onClick={onOpenEditorial}>แนวทางการบรรณาธิการ</button>
              </>
            )}
            {onOpenAcademy && (
              <>
                <span className="v8-muted">·</span>
                <button type="button" className="v8-foot-link" onClick={onOpenAcademy}>สถาบัน TLaB Academy</button>
              </>
            )}
          </div>
        </div>
        <a
          className="pill active"
          href="https://lin.ee/S8m3XSx"
          target="_blank"
          rel="noreferrer noopener"
          style={{ textDecoration: 'none', whiteSpace: 'nowrap' }}
        >
          <ExternalLink size={13} /> สอบถามเรื่องการดูแลบัญชีเทรด · LINE OA
        </a>
      </div>
    </footer>
  );
};
