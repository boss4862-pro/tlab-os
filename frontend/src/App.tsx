import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, connectLiveQuotes, subscribeConnectionMode, type ConnectionMode } from './api';
import { subscribeFeedChanges } from './lib/feeds';
import { useThaiGoldBenchmark } from './v8/lib/thaiGold';
import { useGoldOrderFlow } from './v8/lib/goldFlow';
import { useAuth } from './auth';
import { getActiveFirewallConfig, getBrokerOffset } from './cloudFallback';
import { ChartZonesPage } from './components/ChartZonesPage';
import { MarketComparePage, type MarketTab } from './components/MarketComparePage';
import { AcademyPage } from './v8/academy/AcademyPage';
import { ToolsPortfolioPage, type ToolId } from './components/ToolsPortfolioPage';
import { AdminStudioPage } from './components/AdminStudioPage';
import { BossCopilotDrawer } from './components/BossCopilotDrawer';
import { AuthModal } from './components/AuthModal';
import { ComplianceFooter } from './components/ComplianceFooter';
import { PrefsProvider, usePrefs } from './v7/prefs';
import { hubGroupFor, type PageKey } from './v7/nav';
import { BottomNav, Ticker, TopBar } from './v7/components/AppChrome';
import { LabPage, MapPage, PlanPage, ThaiPage } from './v7/pages';
import { LandingShowcase } from './v9/LandingShowcase';
import { SubHubBar } from './v9/SubHubBar';
import './v7/v7.css';
import './v8/v8.css';
import './v9/v9-luxury.css';
import './v9/v9-modules.css';
import './v11/tlab-v11.css';
import './v12/desk.css';
import './v13/luxury-cream-gold.css';
import './v14/editorial-gold-os.css';
import { DataDrivenDeskPage } from './v12/DataDrivenDeskPage';
import { AiInsightsPage } from './v12/AiInsightsPage';
import { AutoTradeEaPage } from './v12/AutoTradeEaPage';
import { IndicatorsPage } from './v12/IndicatorsPage';
import { AlertsHubPage } from './v12/AlertsHubPage';
import { MembershipPage } from './v12/MembershipPage';
import { JournalSyncWrapper } from './v12/JournalSyncWrapper';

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
        <div className="v7-card stack" style={{ textAlign: 'center' }}>
          <b>หน้านี้แสดงผลไม่สำเร็จ ระบบป้องกันหน้าค้างทำงานแล้ว</b>
          <div className="muted mono small">{this.state.message}</div>
          <div>
            <button
              className="btn-v7 primary"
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

const PUBLIC_PAGES: PageKey[] = ['welcome', 'today', 'plan', 'thai', 'map', 'lab', 'market', 'academy', 'chart', 'tools', 'journal', 'autotrade', 'indicators', 'ai_insights', 'alerts', 'membership'];
const MARKET_TABS: MarketTab[] = ['overview', 'news', 'insights', 'videos', 'calendar', 'compare', 'editorial'];
const TOOL_IDS: ToolId[] = ['lot', 'atr', 'clock', 'prop', 'units', 'pivot', 'check', 'gamma', 'pwa'];

function readUrlRoute(): { page: PageKey; marketTab?: MarketTab; toolId?: ToolId } {
  if (typeof window === 'undefined') return { page: 'welcome' };
  try {
    const sp = new URLSearchParams(window.location.search);
    const rawPage = (sp.get('p') || sp.get('page') || window.location.hash.replace(/^#\/?/, '')).trim().toLowerCase();
    const rawTab = (sp.get('tab') || '').trim().toLowerCase();
    const rawTool = (sp.get('tool') || '').trim().toLowerCase();
    if (rawPage === 'gamma') {
      return { page: 'tools', marketTab: undefined, toolId: 'gamma' };
    }
    const page = (PUBLIC_PAGES as string[]).includes(rawPage) ? (rawPage as PageKey) : 'welcome';
    const marketTab = (MARKET_TABS as string[]).includes(rawTab) ? (rawTab as MarketTab) : undefined;
    const toolId = (TOOL_IDS as string[]).includes(rawTool) ? (rawTool as ToolId) : undefined;
    return { page, marketTab, toolId };
  } catch {
    return { page: 'welcome' };
  }
}

function writeUrlRoute(page: PageKey, marketTab?: MarketTab, toolId?: ToolId) {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('page');
    if (page === 'welcome') {
      url.searchParams.delete('p');
      url.searchParams.delete('tab');
      url.searchParams.delete('tool');
    } else if (page === 'tools' && toolId === 'gamma') {
      url.searchParams.set('p', 'gamma');
      url.searchParams.delete('tab');
      url.searchParams.delete('tool');
    } else {
      url.searchParams.set('p', page);
      if (page === 'market' && marketTab) url.searchParams.set('tab', marketTab);
      else url.searchParams.delete('tab');
      if (page === 'tools' && toolId) url.searchParams.set('tool', toolId);
      else url.searchParams.delete('tool');
    }
    if (url.hash) url.hash = '';
    const next = `${url.pathname}${url.search}`;
    if (`${window.location.pathname}${window.location.search}` !== next) {
      window.history.replaceState(null, '', next);
    }
  } catch {
    /* ignore */
  }
}

function Shell() {
  const { user, isAdmin, openAuthModal, logout } = useAuth();
  const { persona, effectiveTheme } = usePrefs();
  const initialRoute = useRef(readUrlRoute()).current;
  const [connMode, setConnMode] = useState<ConnectionMode>('connecting');
  const [page, setPage] = useState<PageKey>(initialRoute.page);
  const [marketTab, setMarketTab] = useState<MarketTab | undefined>(initialRoute.marketTab);
  const [toolId, setToolId] = useState<ToolId | undefined>(initialRoute.toolId);
  const [voiceOpenSignal, setVoiceOpenSignal] = useState<number>(0);
  const [symbol, setSymbol] = useState('XAUUSD');
  const [timeframe, setTimeframe] = useState('M15');

  const [quotes, setQuotes] = useState<Record<string, any>>({});
  const [termData, setTermData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => subscribeConnectionMode(setConnMode), []);

  useEffect(() => {
    if (page === 'admin' && !isAdmin) setPage('today');
  }, [page, isAdmin]);

  useEffect(() => {
    apiGet('/api/quotes').then(setQuotes).catch(() => {});
    const stop = connectLiveQuotes(setQuotes);
    return stop;
  }, []);

  // Time of the last real XAU/USD price change (shown when the market is closed or the feed is not live).
  const lastPx = useRef<number | null>(null);
  const [lastTickAt, setLastTickAt] = useState<number | null>(null);
  const xauPrice = quotes.XAUUSD?.price;
  useEffect(() => {
    if (typeof xauPrice !== 'number' || !Number.isFinite(xauPrice)) return;
    if (lastPx.current !== xauPrice) {
      lastPx.current = xauPrice;
      setLastTickAt(Date.now());
    }
  }, [xauPrice]);

  const loadTerminal = (sym = symbol, tf = timeframe, silent = false) => {
    if (!silent) setLoading(true);
    const offset = getBrokerOffset();
    const fw = getActiveFirewallConfig();
    const bal = Number(fw.account_balance || 10000);
    const rPct = Number(fw.max_risk_per_trade_pct || 1.0);
    apiGet(`/api/terminal?symbol=${sym}&timeframe=${tf}&broker_offset=${offset}&balance=${bal}&risk_pct=${rPct}`)
      .then(setTermData)
      .catch(() => {})
      .finally(() => {
        if (!silent) setLoading(false);
      });
  };

  useEffect(() => {
    loadTerminal(symbol, timeframe, false);
    const autoTimer = setInterval(() => loadTerminal(symbol, timeframe, true), 60000);
    // A new plan round or feed in Supabase refreshes the page data at once (Realtime).
    let pending: number | undefined;
    const off = subscribeFeedChanges(() => {
      window.clearTimeout(pending);
      pending = window.setTimeout(() => loadTerminal(symbol, timeframe, true), 800);
    });
    return () => {
      clearInterval(autoTimer);
      window.clearTimeout(pending);
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, timeframe]);

  const navigate = (p: PageKey) => {
    const nextPage = p === 'admin' && !isAdmin ? 'today' : p;
    if (nextPage !== 'market') setMarketTab(undefined);
    if (nextPage !== 'tools') setToolId(undefined);
    setPage(nextPage);
    writeUrlRoute(nextPage, nextPage === 'market' ? marketTab : undefined, nextPage === 'tools' ? toolId : undefined);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const openMarketTab = (tab: MarketTab) => {
    setMarketTab(tab);
    setPage('market');
    writeUrlRoute('market', tab, undefined);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openGammaChecklist = useCallback(() => {
    setMarketTab(undefined);
    setToolId('gamma');
    setPage('tools');
    writeUrlRoute('tools', undefined, 'gamma');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleMarketTabChange = useCallback((t: MarketTab) => {
    setMarketTab(t);
    writeUrlRoute('market', t, undefined);
  }, []);

  const handleToolChange = useCallback((t: ToolId) => {
    setToolId(t);
    writeUrlRoute('tools', undefined, t);
  }, []);

  useEffect(() => {
    const onPop = () => {
      const r = readUrlRoute();
      setPage(r.page);
      setMarketTab(r.marketTab);
      setToolId(r.toolId);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const xau = quotes.XAUUSD;
  const thaiGoldCtx = useThaiGoldBenchmark(termData, xau?.price, xau?.usdthb ?? termData?.global_macro?.usdthb);
  const goldFlow = useGoldOrderFlow(termData, xau?.price ?? termData?.market?.price, thaiGoldCtx);
  const pageProps = { persona, termData, loading: loading && !termData, quote: xau, onNavigate: navigate, onOpenGamma: openGammaChecklist, thaiGoldCtx, goldFlow };

  return (
    <div className="v7-shell">
      <TopBar
        page={page}
        onNavigate={navigate}
        isAdmin={isAdmin}
        user={user}
        onLogin={() => openAuthModal('login')}
        onLogout={logout}
        onAccount={() => openAuthModal('password')}
        onRefresh={() => loadTerminal()}
        loading={loading}
        connMode={connMode}
        lastTickAt={lastTickAt}
        quote={xau}
        termData={termData}
        thaiGoldCtx={thaiGoldCtx}
        onSelectTool={(t) => {
          setToolId(t);
          setPage('tools');
          writeUrlRoute('tools', undefined, t);
          if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
      {page !== 'welcome' && <Ticker quote={xau} termData={termData} lastTickAt={lastTickAt} thaiGoldCtx={thaiGoldCtx} />}

      <main className={`v7-main ${page === 'welcome' ? 'v9-main-wide' : ''}`}>
        <SubHubBar group={hubGroupFor(page)} page={page} onNavigate={navigate} />
        <PageErrorBoundary key={`${page}-${persona}`} onReset={() => loadTerminal()}>
          {page === 'welcome' && (
            <LandingShowcase
              termData={termData}
              quote={xau}
              thaiGoldCtx={thaiGoldCtx}
              goldFlow={goldFlow}
              user={user}
              onNavigate={navigate}
              onLogin={() => openAuthModal('login')}
            />
          )}
          {page === 'today' && <DataDrivenDeskPage termData={termData} quote={xau} thaiGoldCtx={thaiGoldCtx} onNavigate={navigate} />}
          {page === 'ai_insights' && <AiInsightsPage termData={termData} quote={xau} thaiGoldCtx={thaiGoldCtx} onNavigate={navigate} />}
          {page === 'autotrade' && <AutoTradeEaPage />}
          {page === 'indicators' && <IndicatorsPage />}
          {page === 'alerts' && <AlertsHubPage livePrice={xau?.price ?? termData?.market?.price} onLogin={() => openAuthModal('login')} />}
          {page === 'membership' && <MembershipPage onLogin={() => openAuthModal('login')} onNavigate={navigate} />}
          {page === 'journal' && <JournalSyncWrapper livePrice={xau?.price ?? termData?.market?.price} onFirewallUpdated={() => loadTerminal(symbol, timeframe, true)} />}
          {page === 'plan' && <PlanPage {...pageProps} />}
          {page === 'thai' && <ThaiPage {...pageProps} />}
          {page === 'map' && <MapPage {...pageProps} />}
          {page === 'lab' && <LabPage {...pageProps} />}

          {page === 'chart' && (
            <div className="legacy-page">
              <ChartZonesPage
                termData={termData}
                livePrice={quotes[symbol]?.price}
                liveQuote={quotes[symbol]}
                theme={effectiveTheme}
                symbol={symbol}
                timeframe={timeframe}
                onSymbolChange={setSymbol}
                onTimeframeChange={setTimeframe}
              />
            </div>
          )}

          {page === 'market' && (
            <div className="legacy-page">
              <MarketComparePage
                symbol={symbol}
                termData={termData}
                isAdmin={isAdmin}
                initialTab={marketTab}
                onTabChange={handleMarketTabChange}
                persona={persona}
                thaiGoldCtx={thaiGoldCtx}
                goldFlow={goldFlow}
              />
            </div>
          )}

          {page === 'academy' && <AcademyPage onNavigate={navigate} />}

          {page === 'tools' && (
            <div className="legacy-page">
              <ToolsPortfolioPage
                symbol={symbol}
                livePrice={quotes[symbol]?.price ?? quotes.XAUUSD?.price}
                liveQuote={quotes.XAUUSD}
                termData={termData}
                onFirewallUpdated={() => loadTerminal(symbol, timeframe, true)}
                onOpenVoice={() => setVoiceOpenSignal((v) => v + 1)}
                persona={persona}
                thaiGoldCtx={thaiGoldCtx}
                initialTool={toolId}
                onToolChange={handleToolChange}
                onNavigate={(p) => navigate(p)}
              />
            </div>
          )}

          {page === 'admin' && isAdmin && (
            <div className="legacy-page">
              <AdminStudioPage
                termData={termData}
                livePrice={quotes.XAUUSD?.price}
                liveQuote={quotes.XAUUSD}
                symbol={symbol}
                timeframe={timeframe}
              />
            </div>
          )}
        </PageErrorBoundary>
      </main>

      <ComplianceFooter onOpenEditorial={() => openMarketTab('editorial')} onOpenAcademy={() => navigate('academy')} />
      <BottomNav page={page} onNavigate={navigate} isAdmin={isAdmin} />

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

export function App() {
  return (
    <PrefsProvider>
      <Shell />
    </PrefsProvider>
  );
}

export default App;
