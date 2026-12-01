import { useEffect, useState } from 'react';
import { Bell, Crown, Globe, Moon, Sun, TrendingUp, User } from 'lucide-react';
import { apiGet, connectLiveQuotes } from './api';
import { LandingPage } from './components/LandingPage';
import { OiWallPage } from './components/OiWallPage';
import { GoldAnalysisPage } from './components/GoldAnalysisPage';
import { MarketComparePage } from './components/MarketComparePage';
import { JournalPage } from './components/JournalPage';
import { StrategyBoardPage } from './components/StrategyBoardPage';
import { McpQuantPage } from './components/McpQuantPage';
import { BossCopilotDrawer } from './components/BossCopilotDrawer';

type PageKey = 'home' | 'analysis' | 'oi' | 'market' | 'journal' | 'board' | 'mcp';

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [page, setPage] = useState<PageKey>('home');
  const [analysisSubtab, setAnalysisSubtab] = useState('overview');
  const [marketSubtab, setMarketSubtab] = useState<'compare' | 'calendar' | 'postnews'>('compare');
  const [symbol, setSymbol] = useState('XAUUSD');
  const [timeframe, setTimeframe] = useState('M15');
  const [expiryMode, setExpiryMode] = useState('all');

  const [quotes, setQuotes] = useState<Record<string, any>>({});
  const [termData, setTermData] = useState<any>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    apiGet('/api/quotes').then(setQuotes).catch(() => {});
    const stop = connectLiveQuotes(setQuotes);
    return stop;
  }, []);

  useEffect(() => {
    apiGet(`/api/terminal?symbol=${symbol}&timeframe=${timeframe}&expiry_mode=${expiryMode}`)
      .then(setTermData)
      .catch(() => {});
  }, [symbol, timeframe, expiryMode]);

  const navigate = (target: string, sub?: string) => {
    if (target === 'analysis') {
      setPage('analysis');
      if (sub) setAnalysisSubtab(sub);
    } else if (target === 'market') {
      setPage('market');
      if (sub === 'calendar' || sub === 'compare' || sub === 'postnews') setMarketSubtab(sub);
    } else {
      setPage(target as PageKey);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div>
      {/* Exact Top Navbar matching original screenshots (image.png–image_10.png) */}
      <header className="navbar">
        <div className="navbar-inner">
          <button className="brand-btn" onClick={() => navigate('home')}>
            <div className="brand-icon">
              <TrendingUp size={20} strokeWidth={2.5} />
            </div>
            <div className="brand-word">
              <div className="brand-title">
                <span>TLaB</span> AI SIGNAL
              </div>
              <svg viewBox="0 0 110 8" style={{ width: 96, height: 7 }}>
                <path d="M1 6 L28 4 L48 5 L76 2 L108 1" fill="none" stroke="#f5b800" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </div>
          </button>

          <nav className="nav-links" aria-label="Main navigation">
            <button
              className={`nav-item ${page === 'analysis' && analysisSubtab !== 'patterns' ? 'active' : ''}`}
              onClick={() => navigate('analysis', 'overview')}
            >
              ฟีเจอร์ &amp; วิเคราะห์ทอง
            </button>
            <button
              className={`nav-item ${page === 'oi' ? 'active' : ''}`}
              onClick={() => navigate('oi')}
            >
              ระบบ OI &amp; GEX <span className="badge-new">ใหม่</span>
            </button>
            <button
              className={`nav-item ${page === 'analysis' && analysisSubtab === 'patterns' ? 'active' : ''}`}
              onClick={() => navigate('analysis', 'patterns')}
            >
              รูปแบบกราฟ 25 แบบ
            </button>
            <button
              className={`nav-item ${page === 'market' ? 'active' : ''}`}
              onClick={() => navigate('market', 'compare')}
            >
              ตลาด &amp; ข่าวแรง
            </button>
            <button
              className={`nav-item ${page === 'journal' ? 'active' : ''}`}
              onClick={() => navigate('journal')}
            >
              บันทึกการเทรด
            </button>
            <button
              className={`nav-item ${page === 'board' ? 'active' : ''}`}
              onClick={() => navigate('board')}
            >
              แดชบอร์ดกลยุทธ์
            </button>
            <button
              className={`nav-item ${page === 'mcp' ? 'active' : ''}`}
              onClick={() => navigate('mcp')}
            >
              MCP &amp; Quant <span className="badge-hot">PRO</span>
            </button>
          </nav>

          <div className="nav-right">
            <button className="icon-circle" onClick={() => navigate('mcp')} title="MCP & Pro Tools">
              <Crown size={15} color="#eab308" />
            </button>
            <button className="icon-circle" onClick={() => navigate('market', 'calendar')} title="ข่าวแรงวันนี้">
              <Bell size={15} />
            </button>
            <button
              className="icon-circle"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              title="สลับโหมดสว่าง/มืด"
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>
            <span className="pill" style={{ cursor: 'default' }}>
              <Globe size={13} /> TH
            </span>
            <button className="btn btn-gold btn-sm" onClick={() => navigate('analysis', 'overview')}>
              <User size={14} /> เข้าแดชบอร์ด
            </button>
          </div>
        </div>
      </header>

      {/* Page Body */}
      <main className="page-wrap">
        {page === 'home' && (
          <LandingPage
            xauQuote={quotes.XAUUSD}
            confluenceScore={termData?.smc?.confluence?.score ?? 82}
            confluenceGate={termData?.smc?.confluence?.gate ?? 'GO'}
            onNavigate={navigate}
          />
        )}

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

        {page === 'market' && (
          <MarketComparePage symbol={symbol} initialSubtab={marketSubtab} />
        )}

        {page === 'journal' && <JournalPage />}

        {page === 'board' && <StrategyBoardPage />}

        {page === 'mcp' && <McpQuantPage symbol={symbol} timeframe={timeframe} />}
      </main>

      {/* Signature Floating Bottom-Right Yellow AI Copilot Bubble */}
      <BossCopilotDrawer termData={termData} symbol={symbol} />
    </div>
  );
}

export default App;
