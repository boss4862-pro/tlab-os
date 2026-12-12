import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, LayoutGrid, LogIn, LogOut, Moon, RefreshCw, ShieldCheck, Sun, TrendingUp, User, X } from 'lucide-react';
import { usePrefs, type Persona } from '../prefs';
import { isNavActive, navFor, SERVICE_MENU_ITEMS, type NavDef, type PageKey } from '../nav';
import { useDeskLevels } from '../../v12/hooks';
import { fmt2 } from '../lib/format';
import { computeMacroBias } from '../lib/macroBias';
import { currentSession, goldMarketState, ictClock, ictHm, useNow } from '../../v8/lib/market';
import type { ThaiGoldCtx } from '../../v8/lib/thaiGold';
import type { ToolId } from '../../components/ToolsPortfolioPage';
import { MegaMenu, type MegaKey } from '../../v9/MegaMenu';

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
  /** Epoch ms of the last XAU/USD price change, for the honest "last price" label. */
  lastTickAt?: number | null;
  thaiGoldCtx?: ThaiGoldCtx;
  quote?: any;
  termData?: any;
  onSelectTool?: (t: ToolId) => void;
}

export const PersonaSwitch: React.FC = () => {
  const { persona, setPersona } = usePrefs();
  const opts: { id: Persona; label: string }[] = [
    { id: 'thai', label: 'ทองไทย' },
    { id: 'xau', label: 'XAU/USD' },
  ];
  return (
    <div className="persona-switch" role="tablist" aria-label="เลือกมุมมอง">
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

/** LIVE only while gold trades and the live feed is flowing; otherwise say plainly what is shown. */
export const LiveStatus: React.FC<{ connMode: TopBarProps['connMode']; lastTickAt?: number | null }> = ({ connMode, lastTickAt }) => {
  const now = useNow(15000);
  const state = goldMarketState(now);
  const last = lastTickAt ? ` · ราคาล่าสุด ${ictHm(lastTickAt)}` : '';
  if (state === 'weekend') {
    return <span className="v8-status closed" title={`ตลาดทองปิดเสาร์–อาทิตย์${last}`}><i />ตลาดปิด</span>;
  }
  if (state === 'daily-break') {
    return <span className="v8-status closed" title={`ตลาดทองพักวันละ 1 ชั่วโมง${last}`}><i />พักตลาด</span>;
  }
  if (connMode === 'live') return <span className="v8-status live" title="กำลังรับราคาสด"><i />LIVE</span>;
  if (connMode === 'connecting') return <span className="v8-status" title="กำลังเชื่อมต่อราคาสด"><i />เชื่อมต่อ…</span>;
  return <span className="v8-status stale" title={`ยังไม่ได้รับราคาสด${last || ' · แสดงข้อมูลล่าสุด'}`}><i />ข้อมูลล่าสุด</span>;
};

export const TopBar: React.FC<TopBarProps> = ({ page, onNavigate, isAdmin, user, onLogin, onLogout, onAccount, onRefresh, loading, connMode, lastTickAt, thaiGoldCtx, quote, termData, onSelectTool }) => {
  const { effectiveTheme, setTheme, persona } = usePrefs();
  const nav = navFor(persona, isAdmin);
  const [moreOpen, setMoreOpen] = useState(false);
  const [megaOpen, setMegaOpen] = useState<MegaKey | null>(null);
  const [servicesOpen, setServicesOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const closeTimer = useRef<number | null>(null);

  const scheduleClose = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setMegaOpen(null), 160);
  };
  const cancelClose = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  };

  useEffect(() => {
    if (!moreOpen && !megaOpen) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setMoreOpen(false);
      if (navRef.current && !navRef.current.contains(e.target as Node)) { setMegaOpen(null); setServicesOpen(false); }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        setMegaOpen(null);
      }
    };
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreOpen, megaOpen, servicesOpen]);

  const moreActive = nav.more.some((m) => m.id === page);

  return (
    <header className="v7-top">
      <div className="v7-top-inner">
        <button className="v7-brand" onClick={() => onNavigate('welcome')} aria-label="TLaB OS หน้าแรก Showcase">
          <span className="v7-logo"><TrendingUp size={16} strokeWidth={2.4} /></span>
          <span className="v7-brand-text">
            <b>TLAB<i>OS</i></b>
            <small>TRADE LIKE A BOSS</small>
          </span>
        </button>

        <nav className="v7-tabs" ref={navRef} aria-label="เมนูหลัก" onMouseLeave={scheduleClose} onMouseEnter={cancelClose}>
          {nav.primary.map((it) => {
            const isServices = it.id === 'today';
            const megaKind: MegaKey | null = it.id === 'tools' ? 'toolkit' : null;
            const isOpen = isServices ? servicesOpen : megaKind !== null && megaOpen === megaKind;
            return (
              <div
                key={it.id}
                className={isServices ? 'v10-nav-slot v12-nav-dd-wrap' : 'v10-nav-slot'}
                onMouseEnter={() => {
                  cancelClose();
                  if (isServices) {
                    setServicesOpen(true);
                    setMegaOpen(null);
                  } else if (megaKind) {
                    setMegaOpen(megaKind);
                    setServicesOpen(false);
                  } else {
                    setMegaOpen(null);
                    setServicesOpen(false);
                  }
                }}
              >
                <button
                  className={`v7-tab ${isNavActive(it, page) ? 'on' : ''} ${isOpen ? 'mega-open' : ''}`}
                  aria-expanded={isServices || megaKind ? isOpen : undefined}
                  aria-haspopup={isServices || megaKind ? 'menu' : undefined}
                  onClick={() => {
                    if (isServices) {
                      setServicesOpen((v) => !v);
                      setMegaOpen(null);
                    } else {
                      onNavigate(it.id);
                      setMegaOpen(null);
                      setServicesOpen(false);
                    }
                  }}
                >
                  {it.icon}
                  <span>{it.label}</span>
                  {(isServices || megaKind) && <ChevronDown size={13} className={`v10-chev ${isOpen ? 'rot' : ''}`} />}
                </button>
                {isServices && servicesOpen && (
                  <div className="v12-nav-dd-panel" role="menu" onMouseEnter={cancelClose} onMouseLeave={scheduleClose}>
                    {SERVICE_MENU_ITEMS.map((svc) => (
                      <button
                        key={svc.id}
                        type="button"
                        role="menuitem"
                        className={`v12-nav-dd-item ${page === svc.id ? 'on' : ''}`}
                        onClick={() => {
                          onNavigate(svc.id);
                          setServicesOpen(false);
                        }}
                      >
                        <span className="v12-nav-dd-icon">{svc.icon}</span>
                        <span className="v12-nav-dd-text">
                          <b>{svc.title}</b>
                          <small>{svc.desc}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {!isServices && isOpen && megaKind && (
                  <div className="v10-mega-anchor" onMouseEnter={cancelClose} onMouseLeave={scheduleClose}>
                    <MegaMenu
                      kind={megaKind}
                      quote={quote}
                      termData={termData}
                      thaiGoldCtx={thaiGoldCtx}
                      onNavigate={onNavigate}
                      onSelectTool={onSelectTool}
                      onClose={() => setMegaOpen(null)}
                    />
                  </div>
                )}
              </div>
            );
          })}
          {nav.more.length > 0 && (
            <div className="v7-more-wrap" ref={ref}>
              <button className={`v7-tab ${moreActive ? 'on' : ''}`} onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen}>
                <LayoutGrid size={17} />
                <span>ผู้ดูแล</span>
              </button>
              {moreOpen && <MoreMenu items={nav.more} page={page} onNavigate={onNavigate} onClose={() => setMoreOpen(false)} />}
            </div>
          )}
        </nav>

        <div className="v7-actions">
          <PersonaSwitch />
          <LiveStatus connMode={connMode} lastTickAt={lastTickAt} />
          <button className="icon-btn" onClick={() => setTheme(effectiveTheme === 'light' ? 'dark' : 'light')} aria-label="สลับโหมดสว่าง/มืด" title={effectiveTheme === 'light' ? 'โหมดมืด' : 'โหมดสว่าง'}>
            {effectiveTheme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
          <button className="icon-btn v7-refresh-btn" onClick={onRefresh} aria-label="รีเฟรชข้อมูล" title="รีเฟรชข้อมูลตลาด">
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
          </button>
          {user ? (
            <>
              <button className="v7-user" onClick={() => (isAdmin ? onNavigate('admin') : onAccount())} title={isAdmin ? user.display_name : `${user.display_name} (เปลี่ยนรหัสผ่าน)`}>
                {isAdmin ? <ShieldCheck size={15} /> : <User size={15} />}
                <span>{isAdmin ? 'Admin' : user.display_name}</span>
              </button>
              <button className="icon-btn" onClick={onLogout} aria-label="ออกจากระบบ" title="ออกจากระบบ"><LogOut size={15} /></button>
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
  showKillzone?: boolean;
  lastTickAt?: number | null;
  thaiGoldCtx?: ThaiGoldCtx;
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : Number(v);
  return Number.isFinite(n) && n !== 0 ? n : null;
};

const Chg: React.FC<{ v?: number | null }> = ({ v }) =>
  typeof v === 'number' && Number.isFinite(v) ? <small className={v >= 0 ? 'up' : 'down'}>{v >= 0 ? '+' : ''}{v.toFixed(2)}%</small> : null;

export const Ticker: React.FC<TickerProps> = ({ quote, termData, lastTickAt, thaiGoldCtx }) => {
  const now = useNow(1000);
  const gm = termData?.global_macro;
  const { data: deskFallback } = useDeskLevels();
  const price = num(quote?.price ?? termData?.market?.price ?? deskFallback?.spot_live ?? termData?.morning_intel?.spot_ref);
  const dxy = quote?.dxy ?? gm?.dxy;
  const us10y = quote?.us10y ?? gm?.us10y;
  const vix = quote?.vix ?? gm?.vix;
  const silver = quote?.silver ?? gm?.silver;
  const usdthb = num(quote?.usdthb ?? gm?.usdthb ?? deskFallback?.thai_gold?.usd_thb);
  const thaiSell = num(thaiGoldCtx?.anchorSell || (quote?.thai_gold ?? gm?.thai_gold)?.bar_sell || deskFallback?.thai_gold?.bar_sell);
  const thaiTip = thaiGoldCtx?.brokers?.length
    ? `ค่ากลางโบรคไทย (${thaiGoldCtx.brokers.map((b) => b.short).join(' · ')}): รับซื้อ ${thaiGoldCtx.anchorBuy.toLocaleString('en-US')} / ขายออก ${thaiGoldCtx.anchorSell.toLocaleString('en-US')} บาท`
    : 'ทองแท่งไทย 96.5%';
  const macro = dxy || us10y ? computeMacroBias(dxy, us10y, vix, silver) : null;
  const session = currentSession(now);

  // Soft flash on every price change.
  const prev = useRef<number | null>(null);
  const [flash, setFlash] = useState<'' | 'flash-up' | 'flash-down'>('');
  useEffect(() => {
    if (price === null) return;
    if (prev.current !== null && price !== prev.current) {
      setFlash(price > prev.current ? 'flash-up' : 'flash-down');
      const t = window.setTimeout(() => setFlash(''), 650);
      prev.current = price;
      return () => window.clearTimeout(t);
    }
    prev.current = price;
  }, [price]);

  return (
    <div className="v8-ticker" aria-label="ราคาตลาด">
      {/* Dedicated Mobile Dual-Quote Strip (2 core prices only — zero clutter on phones) */}
      <div className="v10-mob-ticker">
        <span className={`v10-mt-cell ${flash}`}>
          <em>XAU/USD</em>
          <b className="mono">{price !== null ? `${fmt2(price)}` : '—'}</b>
          <Chg v={quote?.change_24h_pct} />
        </span>
        <i className="v10-mt-sep" />
        <span className="v10-mt-cell">
          <em>ทองแท่ง 96.5%</em>
          <b className="mono">{thaiSell !== null ? `${thaiSell.toLocaleString('en-US')} ฿` : '—'}</b>
        </span>
      </div>
      <div className="v8-ticker-inner">
        <span className={`v8-tk v8-tk-xau ${flash}`} title={quote?.source}>
          <em>XAU/USD</em>
          <b>{price !== null ? fmt2(price) : '—'}</b>
          <Chg v={quote?.change_24h_pct} />
        </span>
        <span className="v8-tk-sep" />
        {usdthb !== null && <span className="v8-tk"><em>USD/THB</em><b>{usdthb.toFixed(2)}</b></span>}
        {thaiSell !== null && <span className="v8-tk" title={thaiTip}><em>ทองแท่ง 96.5%</em><b>{thaiSell.toLocaleString('en-US')}</b></span>}
        {dxy?.price != null && <span className="v8-tk"><em>DXY</em><b>{fmt2(dxy.price)}</b><Chg v={dxy.change_pct} /></span>}
        {us10y?.price != null && <span className="v8-tk"><em>US10Y</em><b>{fmt2(us10y.price)}%</b></span>}
        {vix?.price != null && <span className="v8-tk"><em>VIX</em><b>{fmt2(vix.price)}</b></span>}
        {macro && (
          <span className={`v8-badge ${macro.bias === 'BULLISH' ? 'green' : macro.bias === 'BEARISH' ? 'red' : ''}`} title={macro.reasons_th.join(' · ') || macro.verdict_th}>
            {macro.bias === 'BULLISH' ? 'มหภาคหนุนทอง' : macro.bias === 'BEARISH' ? 'มหภาคกดดันทอง' : 'มหภาคเป็นกลาง'}
          </span>
        )}
        <span className="v8-tk-clock">
          <span className={`v8-session ${session.hot ? 'hot' : session.open.length ? '' : 'closed'}`}>{!session.open.length && lastTickAt ? `${session.label} · ราคาล่าสุด ${ictHm(lastTickAt)}` : session.label}</span>
          <em className="v8-muted">เวลาไทย</em>
          <b>{ictClock(now)}</b>
        </span>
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
  const moreActive = nav.mobileMore.some((m) => m.id === page);
  return (
    <>
      {open && <div className="sheet-backdrop" onClick={() => setOpen(false)} />}
      {open && <MoreMenu sheet items={nav.mobileMore} page={page} onNavigate={onNavigate} onClose={() => setOpen(false)} />}
      <nav className="v7-bottom" aria-label="เมนูมือถือ">
        {nav.mobilePrimary.map((it) => (
          <button key={it.id} className={isNavActive(it, page) ? 'on' : ''} onClick={() => { onNavigate(it.id); setOpen(false); }}>
            {it.icon}
            <span>{it.short}</span>
          </button>
        ))}
        {nav.mobileMore.length > 0 && (
          <button className={moreActive || open ? 'on' : ''} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            <LayoutGrid size={18} />
            <span>เมนู</span>
          </button>
        )}
      </nav>
    </>
  );
};
