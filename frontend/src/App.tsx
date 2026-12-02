import React, { useEffect, useState } from 'react';
import {
  Calculator,
  CandlestickChart,
  Globe2,
  Home,
  Lock,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  TrendingUp,
  User,
} from 'lucide-react';
import { apiGet, connectLiveQuotes, subscribeConnectionMode, type ConnectionMode } from './api';
import { useAuth } from './auth';
import { getActiveFirewallConfig, getBrokerOffset } from './cloudFallback';
import { TodayDashboardPage } from './components/TodayDashboardPage';
import { ChartZonesPage } from './components/ChartZonesPage';
import { MarketComparePage } from './components/MarketComparePage';
import { ToolsPortfolioPage } from './components/ToolsPortfolioPage';
import { AdminStudioPage } from './components/AdminStudioPage';
import { BossCopilotDrawer } from './components/BossCopilotDrawer';
import { AuthModal } from './components/AuthModal';
import { ComplianceFooter } from './components/ComplianceFooter';

type PageKey = 'today' | 'chart' | 'market' | 'tools' | 'admin';

const MEMBER_NAV_ITEMS: { id: PageKey; label: string; shortLabel: string; icon: React.ReactNode }[] = [
  { id: 'today', label: 'วันนี้', shortLabel: 'วันนี้', icon: <Home size={15} /> },
  { id: 'chart', label: 'กราฟ & โซนราคา', shortLabel: 'กราฟ', icon: <CandlestickChart size={15} /> },
  { id: 'market', label: 'ข่าว & ตลาด', shortLabel: 'ข่าวตลาด', icon: <Globe2 size={15} /> },
  { id: 'tools', label: 'คำนวณ Lot & พอร์ต', shortLabel: 'พอร์ต/Lot', icon: <Calculator size={15} /> },
];


class PageErrorBoundary extends React.Component<
  { children: React.ReactNode; onReset: () => void },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode; onReset: () => void }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'เกิดข้อผิดพลาดในการแสดงผล' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="card stack-sm" style={{ padding: 28, textAlign: 'center', borderColor: 'var(--red)' }}>
          <strong style={{ fontSize: 16 }}>ระบบป้องกันหน้าค้างทำงาน (Auto-Recovery)</strong>
          <div className="text-muted mono" style={{ fontSize: 12 }}>{this.state.message}</div>
          <div>
            <button
              className="btn btn-gold btn-sm"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                this.props.onReset();
              }}
            >
              รีโหลดหน้านี้อีกครั้ง
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const { user, isAdmin, openAuthModal, logout } = useAuth();
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('tlab_theme_v2');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });
  const [connMode, setConnMode] = useState<ConnectionMode>('connecting');
  const [page, setPage] = useState<PageKey>('today');
  const [voiceOpenSignal, setVoiceOpenSignal] = useState<number>(0);
  const [symbol, setSymbol] = useState('XAUUSD');
  const [timeframe, setTimeframe] = useState('M15');
  const [expiryMode, setExpiryMode] = useState('all');

  const [quotes, setQuotes] = useState<Record<string, any>>({});
  const [termData, setTermData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('tlab_theme_v2', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => subscribeConnectionMode(setConnMode), []);

  useEffect(() => {
    if (page === 'admin' && !isAdmin) {
      setPage('today');
    }
  }, [page, isAdmin]);

  useEffect(() => {
    apiGet('/api/quotes').then(setQuotes).catch(() => {});
    const stop = connectLiveQuotes(setQuotes);
    return stop;
  }, []);

  const loadTerminal = (sym = symbol, tf = timeframe, exp = expiryMode, silent = false) => {
    if (!silent) setLoading(true);
    const offset = getBrokerOffset();
    const fw = getActiveFirewallConfig();
    const bal = Number(fw.account_balance || 10000);
    const rPct = Number(fw.max_risk_per_trade_pct || 1.0);
    apiGet(`/api/terminal?symbol=${sym}&timeframe=${tf}&expiry_mode=${exp}&broker_offset=${offset}&balance=${bal}&risk_pct=${rPct}`)
      .then(setTermData)
      .catch(() => {})
      .finally(() => {
        if (!silent) setLoading(false);
      });
  };

  useEffect(() => {
    loadTerminal(symbol, timeframe, expiryMode, false);
    const autoTimer = setInterval(() => loadTerminal(symbol, timeframe, expiryMode, true), 60000);
    return () => clearInterval(autoTimer);
  }, [symbol, timeframe, expiryMode]);

  const navItems = isAdmin
    ? [...MEMBER_NAV_ITEMS, { id: 'admin' as PageKey, label: 'Boss Admin', shortLabel: 'Admin', icon: <Lock size={15} /> }]
    : MEMBER_NAV_ITEMS;

  const xau = quotes.XAUUSD;
  const xauPrice = xau?.price ?? termData?.market?.price;
  const xauDir = xau?.dir;
  const tickClock = xau?.ts ? new Date(xau.ts).toLocaleTimeString('th-TH', { hour12: false }) : '';

  const gm = termData?.global_macro;
  const futuresGc = xau?.futures_gc ?? gm?.futures_gc;
  const liveBasis =
    futuresGc && xauPrice
      ? +(futuresGc - Number(xauPrice)).toFixed(2)
      : (xau?.real_basis ?? gm?.real_basis);
  const dxy = xau?.dxy ?? gm?.dxy;
  const us10y = xau?.us10y ?? gm?.us10y;
  const vix = xau?.vix ?? gm?.vix;
  const silver = xau?.silver ?? gm?.silver;
  const thaiGold = xau?.thai_gold ?? gm?.thai_gold;
  const macroBias = xau?.macro_bias ?? gm?.macro_bias;
  const killzone = termData?.killzone;
  const adr = termData?.adr;

  return (
    <div>
      <header className="navbar">
        <div className="navbar-inner">
          <button className="brand-btn" onClick={() => setPage('today')}>
            <div className="brand-icon">
              <TrendingUp size={20} strokeWidth={2.5} />
            </div>
            <div className="brand-word">
              <div className="brand-title">
                <span>TLAB</span> OS
              </div>
              <span className="text-muted mono" style={{ fontSize: 9.5, letterSpacing: '0.04em' }}>
                TRADE LIKE A BOSS
              </span>
            </div>
          </button>

          <nav className="nav-links" aria-label="เมนูหลัก TLaB OS">
            {navItems.map((item) => (
              <button
                key={item.id}
                className={`nav-item ${page === item.id ? 'active' : ''}`}
                onClick={() => setPage(item.id)}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="nav-right">
            <div
              className="pill mono"
              style={{
                cursor: 'pointer',
                color: 'var(--fg)',
                borderColor: xauDir === 'up' ? 'var(--green)' : xauDir === 'down' ? 'var(--red)' : 'var(--border)',
                background: xauDir === 'up' ? 'var(--green-soft)' : xauDir === 'down' ? 'var(--red-soft)' : 'var(--surface)',
                transition: 'all 0.15s ease',
              }}
              onClick={() => setPage('chart')}
              title={xau?.bid && xau?.ask ? `Bid ${xau.bid} / Ask ${xau.ask}` : 'ราคาทองโลก XAU/USD สด'}
            >
              <span className="dot" style={{ background: xauDir === 'down' ? 'var(--red)' : 'var(--green)' }} />
              <span>XAU</span>
              <strong style={{ color: xauDir === 'up' ? 'var(--green)' : xauDir === 'down' ? 'var(--red)' : 'var(--fg)' }}>
                {xauPrice ? Number(xauPrice).toFixed(2) : '...'}
              </strong>
              {tickClock && <span className="text-muted" style={{ fontSize: 10 }}>{tickClock}</span>}
            </div>
            <span
              className="pill mono"
              style={{
                fontSize: 10,
                padding: '3px 8px',
                cursor: 'default',
                borderColor: connMode === 'live' ? 'rgba(22,199,132,0.4)' : 'rgba(245,184,0,0.35)',
                color: connMode === 'live' ? 'var(--green)' : 'var(--gold)',
              }}
              title={connMode === 'live' ? 'เชื่อมต่อเซิร์ฟเวอร์ TLaB Live API + WebSocket สด' : 'โหมด Edge สดความเร็วสูง (กำลังซิงก์เซิร์ฟเวอร์หลักเบื้องหลัง)'}
            >
              <span className="dot" style={{ width: 6, height: 6, background: connMode === 'live' ? 'var(--green)' : 'var(--gold)' }} />
              {connMode === 'live' ? 'LIVE' : 'EDGE'}
            </span>

            {user ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <button
                  className={`pill ${isAdmin ? 'active' : ''}`}
                  style={{ fontSize: 11.5 }}
                  onClick={() => (isAdmin ? setPage('admin') : openAuthModal('login'))}
                  title={`เข้าสู่ระบบในชื่อ ${user.display_name}`}
                >
                  {isAdmin ? <ShieldCheck size={13} /> : <User size={13} />}
                  <span>{isAdmin ? 'Boss Admin' : user.display_name}</span>
                </button>
                <button className="icon-circle" onClick={logout} title="ออกจากระบบ">
                  <LogOut size={14} />
                </button>
              </div>
            ) : (
              <button className="pill" style={{ fontSize: 11.5 }} onClick={() => openAuthModal('login')}>
                <LogIn size={13} /> เข้าสู่ระบบ
              </button>
            )}

            <button className="icon-circle" onClick={() => loadTerminal()} title="รีเฟรชข้อมูลตลาดสด">
              <RefreshCw size={15} className={loading ? 'spin' : ''} />
            </button>
            <button
              className="icon-circle"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              title={theme === 'light' ? 'สลับเป็นโหมดมืด (Dark Mode)' : 'สลับเป็นโหมดสว่าง (Light Mode)'}
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>
          </div>
        </div>
      </header>

      <div className="macro-strip">
        <div className="macro-strip-inner mono">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {thaiGold && (
              <span className="macro-chip" title={`ทองคำแท่งไทย 96.5% สมาคมค้าทองคำ (${thaiGold.update_time})`}>
                <span className="text-muted">ทองไทย 96.5%</span>
                <strong style={{ color: 'var(--gold)' }}>{thaiGold.bar_sell}</strong>
                <span className="text-muted">บ.</span>
              </span>
            )}
            {dxy && (
              <span className="macro-chip" title="ดัชนีดอลลาร์ (DXY อ่อน = หนุนทองขึ้น)">
                <span className="text-muted">DXY</span>
                <strong>{Number(dxy.price).toFixed(2)}</strong>
                <span className={dxy.change_pct <= 0 ? 'text-green' : 'text-red'}>
                  {dxy.change_pct >= 0 ? '+' : ''}{dxy.change_pct}%
                </span>
              </span>
            )}
            {us10y && (
              <span className="macro-chip" title="ผลตอบแทนพันธบัตรสหรัฐฯ 10 ปี">
                <span className="text-muted">US10Y</span>
                <strong>{Number(us10y.price).toFixed(2)}%</strong>
              </span>
            )}
            {vix && (
              <span className="macro-chip" title="ดัชนีความกลัวตลาดหุ้นสหรัฐฯ (VIX)">
                <span className="text-muted">VIX</span>
                <strong>{Number(vix.price).toFixed(2)}</strong>
              </span>
            )}
            {silver && (
              <span className="macro-chip" title="ราคาแร่เงินโลก XAG/USD">
                <span className="text-muted">XAG</span>
                <strong>{Number(silver.price).toFixed(2)}</strong>
              </span>
            )}
            {isAdmin && futuresGc && (
              <span className="macro-chip" title="เฉพาะ Boss Admin: Gold Futures เทียบ Spot">
                <span className="text-muted">GC1!</span>
                <strong>{Number(futuresGc).toFixed(2)}</strong>
                {liveBasis !== undefined && liveBasis !== null && (
                  <span className="text-gold" style={{ fontWeight: 700 }}>
                    {Number(liveBasis) >= 0 ? `+${Number(liveBasis).toFixed(2)}` : Number(liveBasis).toFixed(2)}
                  </span>
                )}
              </span>
            )}
            {macroBias && (
              <span className={`tag ${macroBias === 'BULLISH' ? 'tag-green' : macroBias === 'BEARISH' ? 'tag-red' : 'tag-muted'}`} style={{ fontSize: 10.5 }}>
                {macroBias === 'BULLISH' ? 'มหภาคหนุนทอง ↑' : macroBias === 'BEARISH' ? 'มหภาคกดดันทอง ↓' : 'มหภาคเป็นกลาง'}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {killzone && (
              <span
                className="macro-chip"
                style={{
                  borderColor: killzone.active ? 'var(--gold)' : 'var(--border)',
                  background: killzone.active ? 'var(--gold-soft)' : 'var(--surface)',
                }}
                title={killzone.advice_th}
              >
                <span className="dot" style={{ background: killzone.active ? 'var(--green)' : 'var(--muted)' }} />
                <strong>{killzone.name}</strong>
                <span className="text-muted">{killzone.thai_time_now}</span>
              </span>
            )}
            {adr && (
              <span
                className="macro-chip"
                style={{
                  borderColor: adr.exhausted ? 'var(--red)' : 'var(--border)',
                  background: adr.exhausted ? 'var(--red-soft)' : 'var(--surface)',
                }}
                title={adr.status_th}
              >
                <span className="text-muted">วิ่งแล้ว</span>
                <strong className={adr.exhausted ? 'text-red' : 'text-green'}>{adr.used_pct}%</strong>
                <span className="text-muted">ADR</span>
              </span>
            )}
          </div>
        </div>
      </div>

      <main className="page-wrap">
        <PageErrorBoundary key={page} onReset={() => loadTerminal()}>
        {page === 'today' && (
          <TodayDashboardPage
            termData={termData}
            livePrice={quotes.XAUUSD?.price}
            liveQuote={quotes.XAUUSD}
            onNavigate={(p) => setPage((p === 'admin' && !isAdmin ? 'today' : p) as PageKey)}
          />
        )}

        {page === 'chart' && (
          <ChartZonesPage
            termData={termData}
            livePrice={quotes[symbol]?.price}
            liveQuote={quotes[symbol]}
            theme={theme}
            symbol={symbol}
            timeframe={timeframe}
            onSymbolChange={setSymbol}
            onTimeframeChange={setTimeframe}
          />
        )}

        {page === 'market' && (
          <MarketComparePage
            symbol={symbol}
            termData={termData}
            isAdmin={isAdmin}
          />
        )}

        {page === 'tools' && (
          <ToolsPortfolioPage
            symbol={symbol}
            livePrice={quotes[symbol]?.price ?? quotes.XAUUSD?.price}
            termData={termData}
            onFirewallUpdated={() => loadTerminal(symbol, timeframe, expiryMode, true)}
            onOpenVoice={() => setVoiceOpenSignal((v) => v + 1)}
          />
        )}

        {page === 'admin' && isAdmin && (
          <AdminStudioPage
            termData={termData}
            livePrice={quotes.XAUUSD?.price}
            liveQuote={quotes.XAUUSD}
            theme={theme}
            symbol={symbol}
            timeframe={timeframe}
            expiryMode={expiryMode}
            onTimeframeChange={setTimeframe}
            onExpiryChange={setExpiryMode}
            onRefreshTerminal={() => loadTerminal()}
          />
        )}
        </PageErrorBoundary>
      </main>

      <ComplianceFooter />

      <nav className="mobile-bottom-nav" aria-label="เมนูมือถือ">
        {navItems.map((item) => (
          <button
            key={item.id}
            className={`mobile-nav-btn ${page === item.id ? 'active' : ''}`}
            onClick={() => setPage(item.id)}
          >
            {item.icon}
            <span>{item.shortLabel}</span>
          </button>
        ))}
      </nav>

      <BossCopilotDrawer
        termData={termData}
        symbol={symbol}
        livePrice={quotes[symbol]?.price}
        liveQuote={quotes[symbol]}
        voiceOpenSignal={voiceOpenSignal}
      />
      <AuthModal />
    </div>
  );
}

export default App;
