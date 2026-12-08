import React from 'react';
import { ExternalLink } from 'lucide-react';
import { resolveBias } from '../lib/bias';
import { countdownTh, fmt2 } from '../lib/format';
import { sanitizeForMembers } from '../../memberSafe';

export const LINE_URL = 'https://lin.ee/S8m3XSx';

export const BiasMeter: React.FC<{ intel: any; plain?: boolean; loading?: boolean }> = ({ intel, plain, loading }) => {
  if (loading && !intel) {
    return (
      <section className="v7-card bias" aria-busy="true">
        <div className="eyebrow">{plain ? 'น้ำหนักทิศทางวันนี้' : 'Daily Bias'}</div>
        <div className="v8-skeleton" style={{ height: 28, borderRadius: 999, margin: '8px 0' }} />
        <div className="v8-skeleton" style={{ height: 16, width: '72%', marginBottom: 6 }} />
        <div className="basis">กำลังโหลดรอบวิเคราะห์ล่าสุด...</div>
      </section>
    );
  }
  const b = resolveBias(intel);
  const lean = b.down > b.up ? 'ลง' : b.up > b.down ? 'ขึ้น' : 'สูสี';
  return (
    <section className="v7-card bias">
      <div className="eyebrow">{plain ? 'น้ำหนักทิศทางวันนี้' : 'Daily Bias'}</div>
      <div className="bias-bar" role="img" aria-label={`ฝั่งขึ้น ${b.up}% ฝั่งลง ${b.down}%`}>
        <span className="bias-up" style={{ width: `${b.up}%` }}>{b.up >= 14 ? `ขึ้น ${b.up}%` : ''}</span>
        <span className="bias-down" style={{ width: `${b.down}%` }}>{b.down >= 14 ? `ลง ${b.down}%` : ''}</span>
      </div>
      <p className="plain strong">
        {lean === 'สูสี' ? 'น้ำหนักขึ้น-ลงสูสีกัน แนะนำรอจังหวะชัดๆ ก่อน' : `วันนี้ให้น้ำหนักฝั่ง${lean}มากกว่า (ขึ้น ${b.up}% / ลง ${b.down}%)`}
      </p>
      {intel?.daily_bias && !plain && <p className="plain">{sanitizeForMembers(String(intel.daily_bias))}</p>}
      <div className="basis">รอบวิเคราะห์ {intel?.generated_at_ict || intel?.updated_at || '—'}</div>
    </section>
  );
};

export const NextNews: React.FC<{ event: any; plain?: boolean }> = ({ event, plain }) => {
  if (!event) {
    return (
      <section className="v7-card">
        <div className="eyebrow">ข่าวแรงถัดไป</div>
        <p className="plain">ยังไม่มีข่าวแรงที่กระทบทองในช่วงนี้</p>
      </section>
    );
  }
  const playbook = sanitizeForMembers(String(event.gold_playbook?.playbook || ''));
  return (
    <section className="v7-card news">
      <div className="eyebrow">{plain ? 'ข่าวสำคัญถัดไปที่กระทบทอง' : 'Next High-Impact'}</div>
      <div className="news-head">
        <span className={`cc ${event.country === 'USD' ? 'usd' : ''}`}>{event.country}</span>
        <h4>{event.title}</h4>
      </div>
      <div className="news-meta mono">
        <b>{countdownTh(Number(event.minutes_until))}</b>
        <span>{event.thai_date} · {event.thai_time}</span>
        {event.gold_relevant && <span className="tag-gold-rel">กระทบทอง</span>}
      </div>
      <div className="news-nums mono">
        <span>คาด <b>{event.forecast}</b></span>
        <span>ก่อนหน้า <b>{event.previous}</b></span>
      </div>
      {playbook && <p className="plain">{playbook}</p>}
    </section>
  );
};

export const LineCta: React.FC<{ onTrack?: () => void }> = ({ onTrack }) => (
  <section className="v7-card cta">
    <div>
      <b>สงสัยเรื่องแผนทองหรือการเทรด สอบถามบอสได้โดยตรง</b>
      <p className="plain">ทักสอบถามส่วนตัวกับบอสผ่าน LINE OA ได้เลยครับ ใช้ได้ทั้งมือใหม่และสายเทรด</p>
    </div>
    <a className="btn-v7 primary" href={LINE_URL} target="_blank" rel="noreferrer" onClick={onTrack}>
      สอบถามทาง LINE OA <ExternalLink size={14} />
    </a>
  </section>
);

export const PriceHeadline: React.FC<{ price?: number; change?: number; label?: string; staleAsOf?: string }> = ({ price, change, label = 'ทองโลก XAU/USD', staleAsOf }) => (
  <div className="price-head">
    <span className="eyebrow">{label}</span>
    <b className="mono">{price ? `$${fmt2(price)}` : '—'}</b>
    {!price && <small>ไม่มีข้อมูลราคาล่าสุด ระบบจะลองใหม่อัตโนมัติ</small>}
    {price && staleAsOf ? <small className="warn-line">ข้อมูล ณ {staleAsOf} ไม่ใช่ราคาสด</small> : null}
    {typeof change === 'number' && <small className={change >= 0 ? 'pos' : 'neg'}>{change >= 0 ? '+' : ''}{change.toFixed(2)}% {staleAsOf ? 'ในรอบนั้น' : 'วันนี้'}</small>}
  </div>
);
