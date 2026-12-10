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
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
            <ShieldAlert size={15} style={{ color: 'var(--v11-gold-text, var(--gold))' }} />
            <span>TRADE LIKE A BOSS (TLaB OS) — แพลตฟอร์มวิเคราะห์ทองคำและมหภาคสำหรับนักลงทุนไทย</span>
          </div>
          <div className="text-muted" style={{ fontSize: 12, lineHeight: 1.6 }}>
            บทวิเคราะห์นี้จัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน · ข้อมูลราคาสด ปฏิทินเศรษฐกิจ มหภาค FRED และรายงาน CFTC COT จากแหล่งข้อมูลสาธารณะ
          </div>
          <div className="v8-footer-links">
            <a className="v8-foot-link" href="/about.html">เกี่ยวกับทีมวิจัย</a>
            {onOpenEditorial && (
              <>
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
            <span className="v8-muted">·</span>
            <a className="v8-foot-link" href="https://www.facebook.com/1456371810882461" target="_blank" rel="noreferrer noopener">Facebook</a>
            <span className="v8-muted">·</span>
            <a className="v8-foot-link" href="https://www.tiktok.com/@bossmkbd" target="_blank" rel="noreferrer noopener">TikTok</a>
          </div>
        </div>
        <a
          className="v11-btn-secondary"
          href="https://lin.ee/S8m3XSx"
          target="_blank"
          rel="noreferrer noopener"
          style={{ whiteSpace: 'nowrap', height: 40, fontSize: 13 }}
        >
          <ExternalLink size={14} /> สอบถามเรื่องการดูแลบัญชีเทรด · LINE OA
        </a>
      </div>
    </footer>
  );
};
