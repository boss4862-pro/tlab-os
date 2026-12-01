import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Compass,
  Globe2,
  LayoutDashboard,
  Moon,
  RefreshCw,
  Sliders,
  Sparkles,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { apiGet, connectLiveQuotes } from './api';
import { getActiveFirewallConfig, getBrokerOffset } from './cloudFallback';
import { GoldCommandDashboard } from './components/GoldCommandDashboard';
import { OiWallPage } from './components/OiWallPage';
import { PatternsSignalsPage } from './components/PatternsSignalsPage';
import { GoldAnalysisPage } from './components/GoldAnalysisPage';
import { MarketComparePage } from './components/MarketComparePage';
import { JournalPage } from './components/JournalPage';
import { McpQuantPage } from './components/McpQuantPage';
import { TlabEcosystemHub } from './components/TlabEcosystemHub';
import { BossCopilotDrawer } from './components/BossCopilotDrawer';

type PageKey = 'hq' | 'oi' | 'signals' | 'analysis' | 'market' | 'mcp' | 'journal' | 'studio';

const NAV_ITEMS: { id: PageKey; label: string; icon: React.ReactNode }[] = [
  { id: 'hq', label: 'แดชบอร์ดทอง', icon: <LayoutDashboard size={14} /> },
  { id: 'oi', label: 'กราฟ & OI', icon: <BarChart3 size={14} /> },
  { id: 'signals', label: 'สัญญาณ & แพตเทิร์น', icon: <Sparkles size={14} /> },
  { id: 'analysis', label: 'กลยุทธ์ v3.08', icon: <Compass size={14} /> },
  { id: 'market', label: 'ตลาด & ข่าว', icon: <Globe2 size={14} /> },
  { id: 'mcp', label: 'Quant Lab', icon: <Activity size={14} /> },
  { id: 'journal', label: 'พอร์ต & Firewall', icon: <BookOpen size={14} /> },
  { id: 'studio', label: 'TLaB Studio', icon: <Sliders size={14} /> },
];

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [page, setPage] = useState<PageKey>('hq');
  const [symbol, setSymbol] = useState('XAUUSD');
  const [timeframe, setTimeframe] = useState('M15');
  const [expiryMode, setExpiryMode] = useState('all');

  const [quotes, setQuotes] = useState<Record<string, any>>({});
  const [termData, setTermData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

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
      .finally(() => { if (!silent) setLoading(false); });
  };

  useEffect(() => {
    loadTerminal(symbol, timeframe, expiryMode, false);
    // Keep OI Walls, ADR, Killzone & SMC fresh automatically every 60s without UI flicker
    const autoTimer = setInterval(() => loadTerminal(symbol, timeframe, expiryMode, true), 60000);
    return () => clearInterval(autoTimer);
  }, [symbol, timeframe, expiryMode]);

  const xau = quotes.XAUUSD;
  const xauPrice = xau?.price ?? termData?.market?.price;
  const xauDir = xau?.dir;
  const tickClock = xau?.ts ? new Date(xau.ts).toLocaleTimeString('th-TH', { hour12: false }) : '';

  const gm = termData?.global_macro;
  const futuresGc = xau?.futures_gc ?? gm?.futures_gc;
  const liveBasis =
    futuresGc && xauPrice
      ? +(futuresGc - Number(xauPrice)).toFixed(2)
      : (xau?.real_basis ?? gm?.real_basis ?? termData?.oi_gex?.basis_offset);
  const dxy = xau?.dxy ?? gm?.dxy;
  const us10y = xau?.us10y ?? gm?.us10y;
  const vix = xau?.vix ?? gm?.vix;
  const silver = xau?.silver ?? gm?.silver;
  const gsr = xau?.gold_silver_ratio ?? gm?.gold_silver_ratio;
  const thaiGold = xau?.thai_gold ?? gm?.thai_gold;
  const macroBias = xau?.macro_bias ?? gm?.macro_bias;
  const killzone = termData?.killzone;
  const adr = termData?.adr;

  return (
    <div>
      {/* Clean Executive Institutional Top Navbar */}
      <header className="navbar">
        <div className="navbar-inner">
          <button className="brand-btn" onClick={() => setPage('hq')}>
            <div className="brand-icon">
              <TrendingUp size={20} strokeWidth={2.5} />
            </div>
            <div className="brand-word">
              <div className="brand-title">
                <span>TLAB</span> OS
              </div>
              <span className="text-muted mono" style={{ fontSize: 9.5, letterSpacing: '0.04em' }}>GOLD DESK v4</span>
            </div>
          </button>

          <nav className="nav-links" aria-label="TLaB OS Workspace">
            {NAV_ITEMS.map((item) => (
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
              onClick={() => setPage('oi')}
              title={xau?.bid && xau?.ask ? `Bid ${xau.bid} / Ask ${xau.ask} (${xau.source || 'OANDA:XAUUSD Spot'})` : 'Real-Time XAU/USD Spot'}
            >
              <span className="dot" style={{ background: xauDir === 'down' ? 'var(--red)' : 'var(--green)' }} />
              <span>XAU</span>
              <strong style={{ color: xauDir === 'up' ? 'var(--green)' : xauDir === 'down' ? 'var(--red)' : 'var(--fg)' }}>
                {xauPrice ? Number(xauPrice).toFixed(2) : '...'}
              </strong>
              {tickClock && <span className="text-muted" style={{ fontSize: 10 }}>{tickClock}</span>}
            </div>
            <button className="icon-circle" onClick={() => loadTerminal()} title="รีเฟรชข้อมูลตลาดสด">
              <RefreshCw size={15} className={loading ? 'spin' : ''} />
            </button>
            <button
              className="icon-circle"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              title="สลับโหมดสว่าง / Noir Dark"
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>
          </div>
        </div>
      </header>

      {/* Institutional Gold Macro, Real Futures–Spot Basis, Thai Gold & Killzone Strip */}
      <div className="macro-strip">
        <div className="macro-strip-inner mono">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {futuresGc && (
              <span className="macro-chip" title="COMEX Gold Futures หน้าปัจจุบันเทียบกับ XAU/USD Spot">
                <span className="text-muted">GC1!</span>
                <strong>{Number(futuresGc).toFixed(2)}</strong>
                {liveBasis !== undefined && liveBasis !== null && (
                  <span className="text-gold" style={{ fontWeight: 700 }}>
                    Basis {Number(liveBasis) >= 0 ? `+${Number(liveBasis).toFixed(2)}` : Number(liveBasis).toFixed(2)}
                  </span>
                )}
              </span>
            )}
            {thaiGold && (
              <span className="macro-chip" title={`ทองคำแท่งไทย 96.5% สมาคมค้าทองคำ (${thaiGold.update_time}) · ทุก $10 ≈ ${thaiGold.baht_per_10usd} บ.`}>
                <span className="text-muted">ทองไทย</span>
                <strong style={{ color: 'var(--gold)' }}>{thaiGold.bar_sell}</strong>
                <span className="text-muted">บ.</span>
              </span>
            )}
            {dxy && (
              <span className="macro-chip" title="US Dollar Index (DXY อ่อน = หนุนทองคำขึ้น)">
                <span className="text-muted">DXY</span>
                <strong>{Number(dxy.price).toFixed(2)}</strong>
                <span className={dxy.change_pct <= 0 ? 'text-green' : 'text-red'}>
                  {dxy.change_pct >= 0 ? '+' : ''}{dxy.change_pct}%
                </span>
              </span>
            )}
            {us10y && (
              <span className="macro-chip" title="US 10-Year Yield">
                <span className="text-muted">US10Y</span>
                <strong>{Number(us10y.price).toFixed(2)}%</strong>
              </span>
            )}
            {vix && (
              <span className="macro-chip" title="CBOE VIX Fear Index">
                <span className="text-muted">VIX</span>
                <strong>{Number(vix.price).toFixed(2)}</strong>
              </span>
            )}
            {silver && (
              <span className="macro-chip" title="XAG/USD Silver & Gold/Silver Ratio">
                <span className="text-muted">XAG</span>
                <strong>{Number(silver.price).toFixed(2)}</strong>
                {gsr && <span className="text-muted">GSR {gsr}</span>}
              </span>
            )}
            {macroBias && (
              <span className={`tag ${macroBias === 'BULLISH' ? 'tag-green' : macroBias === 'BEARISH' ? 'tag-red' : 'tag-muted'}`} style={{ fontSize: 10.5 }}>
                {macroBias === 'BULLISH' ? 'Macro หนุน ↑' : macroBias === 'BEARISH' ? 'Macro กด ↓' : 'Macro กลาง'}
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
                <span className="text-muted">ADR</span>
                <strong className={adr.exhausted ? 'text-red' : 'text-green'}>{adr.used_pct}%</strong>
                <span className="text-muted">(${adr.today_range_usd}/${adr.adr_usd})</span>
              </span>
            )}
          </div>
        </div>
      </div>

      <main className="page-wrap">
        {page === 'hq' && (
          <GoldCommandDashboard
            termData={termData}
            livePrice={quotes.XAUUSD?.price}
            liveQuote={quotes.XAUUSD}
            theme={theme}
            timeframe={timeframe}
            onNavigate={(p) => setPage(p as PageKey)}
          />
        )}

        {page === 'oi' && (
          <OiWallPage
            market={termData?.market}
            oiGex={termData?.oi_gex}
            livePrice={quotes.XAUUSD?.price}
            liveQuote={quotes.XAUUSD}
            globalMacro={termData?.global_macro}
            asiaRange={termData?.asia_range}
            theme={theme}
            timeframe={timeframe}
            expiryMode={expiryMode}
            onTimeframeChange={setTimeframe}
            onExpiryChange={setExpiryMode}
            onRefreshTerminal={() => loadTerminal()}
          />
        )}

        {page === 'signals' && (
          <PatternsSignalsPage
            termData={termData}
            livePrice={quotes[symbol]?.price}
            symbol={symbol}
            timeframe={timeframe}
            onTimeframeChange={setTimeframe}
          />
        )}

        {page === 'analysis' && (
          <GoldAnalysisPage
            termData={termData}
            livePrice={quotes[symbol]?.price}
            liveQuote={quotes[symbol]}
            theme={theme}
            symbol={symbol}
            timeframe={timeframe}
            initialSubtab="v308"
            onSymbolChange={setSymbol}
            onTimeframeChange={setTimeframe}
          />
        )}

        {page === 'market' && (
          <MarketComparePage
            symbol={symbol}
            termData={termData}
            livePrice={quotes[symbol]?.price}
            liveQuote={quotes[symbol]}
            theme={theme}
          />
        )}

        {page === 'mcp' && (
          <McpQuantPage
            symbol={symbol}
            timeframe={timeframe}
            termData={termData}
            livePrice={quotes[symbol]?.price}
          />
        )}

        {page === 'journal' && (
          <JournalPage
            livePrice={quotes.XAUUSD?.price}
            onFirewallUpdated={() => loadTerminal(symbol, timeframe, expiryMode, true)}
          />
        )}

        {page === 'studio' && <TlabEcosystemHub termData={termData} livePrice={quotes.XAUUSD?.price} liveQuote={quotes.XAUUSD} />}
      </main>

      <BossCopilotDrawer termData={termData} symbol={symbol} livePrice={quotes[symbol]?.price} liveQuote={quotes[symbol]} />
    </div>
  );
}

export default App;

