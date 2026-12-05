import React, { useEffect, useRef, useState } from 'react';
import { LayoutGrid, LogIn, LogOut, Moon, RefreshCw, ShieldCheck, Sun, TrendingUp, User, X } from 'lucide-react';
import { usePrefs, type Persona } from '../prefs';
import { navFor, type NavDef, type PageKey } from '../nav';
import { fmt2 } from '../lib/format';
import { computeMacroBias } from '../lib/macroBias';

interface TopBarProps {
  page: PageKey;
  onNavigate: (p: PageKey) => void;
  isAdmin: boolean;
  user: { display_name: string } | null;
  onLogin: () => void;
  onLogout: () => void;
  onAccount: () => void;
  onRefresh: () => void;
  loading: boolean;
  connMode: 'live' | 'edge' | 'connecting';
}

export const PersonaSwitch: React.FC = () => {
  const { persona, setPersona } = usePrefs();
  const opts: { id: Persona; label: string; sub: string }[] = [
    { id: 'thai', label: 'ทองแท่งไทย 96.5%', sub: 'ภาษาคน' },
    { id: 'xau', label: 'เทรดเดอร์ XAU/USD', sub: 'Pro' },
  ];
  return (
    <div className="persona-switch" role="tablist" aria-label="เลือกโหมดการใช้งาน">
      {opts.map((o) => (
        <button key={o.id} role="tab" aria-selected={persona === o.id} className={persona === o.id ? 'on' : ''} onClick={() => setPersona(o.id)}>
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
};

const MoreMenu: React.FC<{ items: NavDef[]; page: PageKey; onNavigate: (p: PageKey) => void; onClose: () => void; sheet?: boolean }> = ({ items, page, onNavigate, onClose, sheet }) => (
  <div className={sheet ? 'more-sheet' : 'more-pop'} role="menu">
    {sheet && (
      <div className="more-sheet-head">
        <b>เมนูทั้งหมด</b>
        <button className="icon-btn" onClick={onClose} aria-label="ปิดเมนู"><X size={18} /></button>
      </div>
    )}
    {items.map((it) => (
      <button key={it.id} role="menuitem" className={`more-item ${page === it.id ? 'on' : ''}`} onClick={() => { onNavigate(it.id); onClose(); }}>
        {it.icon}
        <span>{it.label}</span>
      </button>
    ))}
  </div>
);

export const TopBar: React.FC<TopBarProps> = ({ page, onNavigate, isAdmin, user, onLogin, onLogout, onAccount, onRefresh, loading, connMode }) => {
  const { visual, toggleVisual, effectiveTheme, setTheme, persona } = usePrefs();
  const nav = navFor(persona, isAdmin);
  const [moreOpen, setMoreOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setMoreOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [moreOpen]);

  const moreActive = nav.more.some((m) => m.id === page);

  return (
    <header className="v7-top">
      <div className="v7-top-inner">
        <button className="v7-brand" onClick={() => onNavigate('today')} aria-label="TLaB OS หน้าแรก">
          <span className="v7-logo"><TrendingUp size={18} strokeWidth={2.6} /></span>
          <span className="v7-brand-text">
            <b>TLAB<i>OS</i></b>
            <small>TRADE LIKE A BOSS</small>
          </span>
        </button>

        <nav className="v7-tabs" aria-label="เมนูหลัก">
          {nav.primary.map((it) => (
            <button key={it.id} className={`v7-tab ${page === it.id ? 'on' : ''}`} onClick={() => onNavigate(it.id)}>
              {it.icon}
              <span>{it.label}</span>
            </button>
          ))}
          <div className="v7-more-wrap" ref={ref}>
            <button className={`v7-tab ${moreActive ? 'on' : ''}`} onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen}>
              <LayoutGrid size={18} />
              <span>เพิ่มเติม</span>
            </button>
            {moreOpen && <MoreMenu items={nav.more} page={page} onNavigate={onNavigate} onClose={() => setMoreOpen(false)} />}
          </div>
        </nav>

        <div className="v7-actions">
          <PersonaSwitch />
          <button className="icon-btn" onClick={toggleVisual} title={visual === 'editorial' ? 'สลับเป็น Institutional Terminal' : 'สลับเป็น Clean Editorial'} aria-label="สลับโหมดหน้าตา">
            <span className="visual-glyph">{visual === 'editorial' ? 'Aa' : '▦'}</span>
          </button>
          {visual === 'editorial' && (
            <button className="icon-btn" onClick={() => setTheme(effectiveTheme === 'light' ? 'dark' : 'light')} aria-label="สลับสว่าง/มืด" title="สลับสว่าง/มืด">
              {effectiveTheme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          )}
          <button className="icon-btn" onClick={onRefresh} aria-label="รีเฟรชข้อมูล" title="รีเฟรชข้อมูลตลาด">
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
          </button>
          <span className={`live-dot ${connMode}`} title={connMode === 'live' ? 'กำลังรับราคาสด' : 'ยังไม่ได้รับราคาสด แสดงข้อมูลล่าสุดที่มีพร้อมเวลา'}>
            <i />{connMode === 'live' ? 'LIVE' : connMode === 'edge' ? 'ไม่สด' : '…'}
          </span>
          {user ? (
            <>
              <button className="v7-user" onClick={() => (isAdmin ? onNavigate('admin') : onAccount())} title={isAdmin ? user.display_name : `${user.display_name} (เปลี่ยนรหัสผ่าน)`}>
                {isAdmin ? <ShieldCheck size={15} /> : <User size={15} />}
                <span>{isAdmin ? 'Admin' : user.display_name}</span>
              </button>
              <button className="icon-btn" onClick={onLogout} aria-label="ออกจากระบบ"><LogOut size={15} /></button>
            </>
          ) : (
            <button className="v7-user" onClick={onLogin}><LogIn size={15} /><span>เข้าสู่ระบบ</span></button>
          )}
        </div>
      </div>
    </header>
  );
};

interface TickerProps {
  quote?: any;
  termData?: any;
  showKillzone: boolean;
}

export const Ticker: React.FC<TickerProps> = ({ quote, termData, showKillzone }) => {
  const gm = termData?.global_macro;
  const price = quote?.price ?? termData?.market?.price;
  const dxy = quote?.dxy ?? gm?.dxy;
  const us10y = quote?.us10y ?? gm?.us10y;
  const vix = quote?.vix ?? gm?.vix;
  const silver = quote?.silver ?? gm?.silver;
  const usdthb = quote?.usdthb ?? gm?.usdthb;
  // Always recompute from the visible numbers so the label can never contradict DXY / US10Y.
  const macro = dxy || us10y ? computeMacroBias(dxy, us10y, vix, silver) : null;
  const kz = termData?.killzone;
  const dir = quote?.dir;
  return (
    <div className="v7-ticker" aria-label="ราคาตลาดสด">
      <div className="v7-ticker-inner mono">
        <span className={`tk tk-xau ${dir === 'up' ? 'up' : dir === 'down' ? 'down' : ''}`} title={quote?.source}>
          <em>XAU/USD</em><b>{price ? fmt2(price) : 'ไม่มีข้อมูลล่าสุด'}</b>
          {price && quote?.stale ? <em>ณ {quote.as_of}</em> : null}
        </span>
        {usdthb && <span className="tk"><em>USD/THB</em><b>{fmt2(usdthb)}</b></span>}
        {dxy && <span className="tk"><em>DXY</em><b>{fmt2(dxy.price)}</b></span>}
        {us10y && <span className="tk"><em>US10Y</em><b>{fmt2(us10y.price)}%</b></span>}
        {vix && <span className="tk"><em>VIX</em><b>{fmt2(vix.price)}</b></span>}
        {macro && (
          <span className={`tk tk-macro ${macro.bias.toLowerCase()}`} title={macro.reasons_th.join(' · ') || macro.verdict_th}>
            {macro.bias === 'BULLISH' ? 'มหภาคหนุนทอง' : macro.bias === 'BEARISH' ? 'มหภาคกดดันทอง' : 'มหภาคเป็นกลาง'}
          </span>
        )}
        {showKillzone && kz && (
          <span className={`tk tk-kz ${kz.active ? 'active' : ''}`} title={kz.advice_th}><em>ช่วงเวลา</em><b>{kz.name}</b></span>
        )}
      </div>
    </div>
  );
};

interface BottomNavProps {
  page: PageKey;
  onNavigate: (p: PageKey) => void;
  isAdmin: boolean;
}

export const BottomNav: React.FC<BottomNavProps> = ({ page, onNavigate, isAdmin }) => {
  const { persona } = usePrefs();
  const nav = navFor(persona, isAdmin);
  const [open, setOpen] = useState(false);
  const moreActive = nav.more.some((m) => m.id === page);
  return (
    <>
      {open && <div className="sheet-backdrop" onClick={() => setOpen(false)} />}
      {open && <MoreMenu sheet items={nav.more} page={page} onNavigate={onNavigate} onClose={() => setOpen(false)} />}
      <nav className="v7-bottom" aria-label="เมนูมือถือ">
        {nav.primary.map((it) => (
          <button key={it.id} className={page === it.id ? 'on' : ''} onClick={() => { onNavigate(it.id); setOpen(false); }}>
            {it.icon}
            <span>{it.short}</span>
          </button>
        ))}
        <button className={moreActive || open ? 'on' : ''} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <LayoutGrid size={18} />
          <span>เมนู</span>
        </button>
      </nav>
    </>
  );
};
