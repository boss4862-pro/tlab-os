import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, ExternalLink, Share } from 'lucide-react';

const APP_URL = 'https://tradelikeaboss.pages.dev';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const isIos = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true);

export function PwaTool() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [note, setNote] = useState('');
  const [svg, setSvg] = useState('');
  const [installed, setInstalled] = useState(isStandalone);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // QR is drawn locally by the bundled encoder (no network call). Black on white, ECC level M.
  useEffect(() => {
    let alive = true;
    QRCode.toString(APP_URL, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#000000', light: '#ffffff' } })
      .then((s) => alive && setSvg(s))
      .catch(() => alive && setSvg(''));
    return () => {
      alive = false;
    };
  }, []);

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice.catch(() => null);
    setNote(choice?.outcome === 'accepted' ? 'ติดตั้งแล้ว เปิดแอปจากหน้าจอโฮมได้เลย' : 'ยกเลิกการติดตั้ง กดใหม่ได้ทุกเมื่อ');
    setPrompt(null);
  };

  return (
    <div className="tl-split even">
      <section className="v8-card">
        <div className="v8-card-head">
          <div>
            <h3>ติดตั้งแอปบนมือถือ</h3>
            <p>ใช้งานเหมือนแอป ไม่ต้องโหลดผ่านสโตร์ เปิดเร็วจากหน้าจอโฮม</p>
          </div>
          {installed && <span className="v8-badge green">ติดตั้งแล้ว</span>}
        </div>
        <div className="v8-row">
          <button type="button" className="v8-btn primary" onClick={install} disabled={!prompt}>
            <Download size={15} /> ติดตั้งแอป
          </button>
          <a className="v8-btn" href={APP_URL} target="_blank" rel="noreferrer">
            เปิดเว็บแอป <ExternalLink size={13} />
          </a>
        </div>
        <p className="tl-hint tl-mt">
          {prompt ? 'เบราว์เซอร์นี้รองรับการติดตั้ง กดปุ่มด้านบนได้เลย' : installed ? 'กำลังใช้งานในโหมดแอป' : 'ถ้าปุ่มกดไม่ได้ ให้ติดตั้งจากเมนูเบราว์เซอร์ตามขั้นตอนด้านล่าง'}
        </p>
        {note && <p className="tl-warn tl-mt">{note}</p>}
        <hr className="v8-divider" />
        <ol className="tl-steps">
          <li className={isIos() ? 'on' : ''}>
            <b>iPhone / iPad (Safari)</b>
            <span>
              กดปุ่มแชร์ <Share size={13} /> ด้านล่าง → เลือก "เพิ่มไปยังหน้าจอโฮม" → กด "เพิ่ม"
            </span>
          </li>
          <li className={!isIos() ? 'on' : ''}>
            <b>Android (Chrome)</b>
            <span>กดเมนู ⋮ มุมขวาบน → "ติดตั้งแอป" หรือ "เพิ่มลงในหน้าจอหลัก"</span>
          </li>
          <li>
            <b>คอมพิวเตอร์ (Chrome / Edge)</b>
            <span>กดไอคอนติดตั้งในแถบที่อยู่เว็บ หรือใช้ปุ่ม "ติดตั้งแอป" ด้านบน</span>
          </li>
        </ol>
      </section>

      <section className="v8-card tl-qr-card">
        <div className="v8-card-head">
          <div>
            <h3>สแกนเปิดบนมือถือ</h3>
            <p>เปิดกล้องมือถือแล้วสแกน QR นี้</p>
          </div>
        </div>
        <div className="tl-qr" aria-label={`QR code ${APP_URL}`} role="img" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="tl-qr-url v8-num">{APP_URL.replace('https://', '')}</div>
      </section>
    </div>
  );
}
