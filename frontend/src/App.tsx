import { useEffect, useState } from 'react';
import { Moon, RefreshCw, Sun, TrendingUp } from 'lucide-react';
import { apiGet, connectLiveQuotes } from './api';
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
    apiGet(`/api/terminal?symbol=${sym}&timeframe=${tf}&expiry_mode=${exp}`)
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

      <main className="page-wrap">
        {page === 'oi' && (
          <OiWallPage
            market={termData?.market}
            oiGex={termData?.oi_gex}
            livePrice={quotes.XAUUSD?.price}
            theme={theme}
            timeframe={timeframe}
            expiryMode={expiryMode}
            onTimeframeChange={setTimeframe}
            onExpiryChange={setExpiryMode}
          />
        )}

        {page === 'analysis' && (
          <GoldAnalysisPage
            termData={termData}
            livePrice={quotes[symbol]?.price}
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
