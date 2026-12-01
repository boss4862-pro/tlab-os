import { useEffect, useState } from 'react';
import { Moon, RefreshCw, Sun, TrendingUp } from 'lucide-react';
import { apiGet, connectLiveQuotes } from './api';
import { getBrokerOffset } from './cloudFallback';
import { OiWallPage } from './components/OiWallPage';
import { GoldAnalysisPage } from './components/GoldAnalysisPage';
import { MarketComparePage } from './components/MarketComparePage';
import { JournalPage } from './components/JournalPage';
import { McpQuantPage } from './components/McpQuantPage';
import { BossCopilotDrawer } from './components/BossCopilotDrawer';

type PageKey = 'analysis' | 'oi' | 'market' | 'journal' | 'mcp';

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [page, setPage] = useState<PageKey>('oi');
  const [analysisSubtab, setAnalysisSubtab] = useState('chart');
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

  const loadTerminal = (sym = symbol, tf = timeframe, exp = expiryMode) => {
    setLoading(true);
    const offset = getBrokerOffset();
    apiGet(`/api/terminal?symbol=${sym}&timeframe=${tf}&expiry_mode=${exp}&broker_offset=${offset}`)
      .then(setTermData)
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadTerminal(symbol, timeframe, expiryMode);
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
  const macroBias = xau?.macro_bias ?? gm?.macro_bias;
  const killzone = termData?.killzone;
  const adr = termData?.adr;

  return (
    <div>
      {/* Clean Zero-Bloat Professional Top Navbar */}
      <header className="navbar">
        <div className="navbar-inner">
          <button className="brand-btn" onClick={() => setPage('oi')}>
            <div className="brand-icon">
              <TrendingUp size={20} strokeWidth={2.5} />
            </div>
            <div className="brand-word">
              <div className="brand-title">
                <span>TRADE LIKE A BOSS</span> · TLaB OS
              </div>
              <svg viewBox="0 0 110 8" style={{ width: 96, height: 7 }}>
                <path d="M1 6 L28 4 L48 5 L76 2 L108 1" fill="none" stroke="#f5b800" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </div>
          </button>

          <nav className="nav-links" aria-label="TLaB OS Workspace">
            <button className={`nav-item ${page === 'oi' ? 'active' : ''}`} onClick={() => setPage('oi')}>
              ระบบ OI &amp; GEX
            </button>
            <button
              className={`nav-item ${page === 'analysis' && analysisSubtab !== 'patterns' ? 'active' : ''}`}
              onClick={() => { setPage('analysis'); setAnalysisSubtab('chart'); }}
            >
              กราฟ &amp; วิเคราะห์ทอง
            </button>
            <button
              className={`nav-item ${page === 'analysis' && analysisSubtab === 'patterns' ? 'active' : ''}`}
              onClick={() => { setPage('analysis'); setAnalysisSubtab('patterns'); }}
            >
              รูปแบบกราฟ 25 แบบ
            </button>
            <button className={`nav-item ${page === 'market' ? 'active' : ''}`} onClick={() => setPage('market')}>
              ตลาด &amp; ข่าวแรง
            </button>
            <button className={`nav-item ${page === 'journal' ? 'active' : ''}`} onClick={() => setPage('journal')}>
              บันทึกเทรด &amp; คุมพอร์ต
            </button>
            <button className={`nav-item ${page === 'mcp' ? 'active' : ''}`} onClick={() => setPage('mcp')}>
              Quant, Backtest &amp; ตัวเชื่อม
            </button>
          </nav>

          <div className="nav-right">
            <div
              className="pill mono"
              style={{
                cursor: 'default',
                color: 'var(--fg)',
                borderColor: xauDir === 'up' ? 'var(--green)' : xauDir === 'down' ? 'var(--red)' : 'var(--border)',
                background: xauDir === 'up' ? 'var(--green-soft)' : xauDir === 'down' ? 'var(--red-soft)' : 'var(--surface)',
                transition: 'all 0.15s ease',
              }}
              title={xau?.bid && xau?.ask ? `Bid ${xau.bid} / Ask ${xau.ask} (${xau.source || 'Spot'})` : 'Real-Time XAU/USD Spot'}
            >
              <span className="dot" style={{ background: xauDir === 'down' ? 'var(--red)' : 'var(--green)' }} />
              <span>XAU SPOT</span>
              <strong style={{ color: xauDir === 'up' ? 'var(--green)' : xauDir === 'down' ? 'var(--red)' : 'var(--fg)' }}>
                {xauPrice ? Number(xauPrice).toFixed(2) : '...'}
              </strong>
              {tickClock && <span className="text-muted" style={{ fontSize: 10.5 }}>{tickClock}</span>}
            </div>
            <button className="icon-circle" onClick={() => loadTerminal()} title="รีเฟรชข้อมูลตลาดสด">
              <RefreshCw size={15} className={loading ? 'spin' : ''} />
            </button>
            <button
              className="icon-circle"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              title="สลับโหมดสว่าง/มืด"
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>
          </div>
        </div>
      </header>

      {/* Institutional Gold Macro, Real Futures–Spot Basis & Killzone Strip */}
      <div className="macro-strip">
        <div className="macro-strip-inner mono">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {futuresGc && (
              <span className="macro-chip" title="COMEX Gold Futures หน้าปัจจุบันเทียบกับ XAU/USD Spot">
                <span className="text-muted">COMEX GC1!</span>
                <strong>{Number(futuresGc).toFixed(2)}</strong>
                {liveBasis !== undefined && liveBasis !== null && (
                  <span className="text-gold" style={{ fontWeight: 700 }}>
                    Basis {Number(liveBasis) >= 0 ? `+${Number(liveBasis).toFixed(2)}` : Number(liveBasis).toFixed(2)}
                  </span>
                )}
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
              <span className="macro-chip" title="US 10-Year Yield (บอนด์ยีลด์ลด = บวกต่อทองคำ)">
                <span className="text-muted">US10Y</span>
                <strong>{Number(us10y.price).toFixed(2)}%</strong>
                <span className={us10y.change_pct <= 0 ? 'text-green' : 'text-red'}>
                  {us10y.change_pct >= 0 ? '+' : ''}{us10y.change_pct}%
                </span>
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
                {macroBias === 'BULLISH' ? 'Macro หนุนทอง ↑' : macroBias === 'BEARISH' ? 'Macro กดดันทอง ↓' : 'Macro ทรงตัว'}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {killzone && (
              <span
                className={`macro-chip`}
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

        {page === 'analysis' && (
          <GoldAnalysisPage
            termData={termData}
            livePrice={quotes[symbol]?.price}
            liveQuote={quotes[symbol]}
            theme={theme}
            symbol={symbol}
            timeframe={timeframe}
            initialSubtab={analysisSubtab}
            onSymbolChange={setSymbol}
            onTimeframeChange={setTimeframe}
          />
        )}

        {page === 'market' && <MarketComparePage symbol={symbol} />}
        {page === 'journal' && <JournalPage />}
        {page === 'mcp' && <McpQuantPage symbol={symbol} timeframe={timeframe} />}
      </main>

      <BossCopilotDrawer termData={termData} symbol={symbol} livePrice={quotes[symbol]?.price} />
    </div>
  );
}

export default App;

