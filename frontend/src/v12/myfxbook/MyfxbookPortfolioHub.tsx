import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileUp,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost, apiUploadFile } from '../../api';
import { useAuth } from '../../auth';
import { callFunction, supabase } from '../../lib/supabase';
import { Mt5ConnectModal } from './Mt5ConnectModal';
import { PortfolioGrowthChart } from './PortfolioGrowthChart';
import { exportPortfolioCardPng } from './PortfolioShareCard';
import {
  computeMyfxbookMetrics,
  formatDuration,
  runMonteCarloSimulation,
  type JournalTradeRow,
  type Mt5Connection,
  type Mt5EquitySnapshot,
  type Mt5OpenPosition,
  type Mt5SyncJob,
} from './portfolioMetrics';
import './myfxbook.css';

interface Props {
  livePrice?: number;
  onFirewallUpdated?: () => void;
}

type SubTab = 'overview' | 'positions' | 'calendar' | 'symbols' | 'discipline' | 'history' | 'accounts';

const TH_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_MONTHS_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const EMOTIONS = ['สงบตามแผน', 'มั่นใจมีระบบ', 'FOMO / รีบเข้า', 'กลัวตกรถ / ลังเล', 'หัวร้อน / เอาคืน'];
const MISTAKES = ['ไม่มี (ตามแผน)', 'Over-lot / เสี่ยงเกิน', 'ไล่ราคา / เข้าก่อนปิดแท่ง', 'เลื่อน SL / ไม่ยอมคัต', 'เทรดชนข่าวแรง'];
const SETUPS = ['PB_TREND', 'BREAKOUT', 'SNIPER_ZONE', 'SCALP_SESSION', 'LIQ_SWEEP', 'MT5_AUTO', 'General'];

const MT5_READONLY_SYNC_MQ5 = `//+------------------------------------------------------------------+
//| TLaB_Journal_ReadOnly_Sync.mq5                                   |
//| Trade Like a Boss (tlabgold.com) — Read-Only MT5 Trade Exporter  |
//| Exports closed deals to CSV for 1-click import into TLaB Journal |
//| Safety: ZERO order placement / ZERO account modification         |
//+------------------------------------------------------------------+
#property copyright "Trade Like a Boss"
#property link      "https://tlabgold.com"
#property version   "1.10"
#property script_show_inputs

input int InpDaysBack = 365; // Export closed deals from last N days

void OnStart()
{
   datetime toTime   = TimeCurrent();
   datetime fromTime = toTime - (InpDaysBack * 86400);
   if(!HistorySelect(fromTime, toTime)) { Print("HistorySelect failed."); return; }

   string fname = "TLAB_MT5_Journal_" + IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)) + ".csv";
   int handle = FileOpen(fname, FILE_WRITE|FILE_CSV|FILE_ANSI, ',');
   if(handle == INVALID_HANDLE) { Print("Cannot open ", fname); return; }

   FileWrite(handle, "ticket", "symbol", "side", "lots", "entry_price", "exit_price", "pnl", "closed_at");
   int total = HistoryDealsTotal();
   int count = 0;
   for(int i = 0; i < total; i++)
   {
      ulong ticket = HistoryDealGetTicket(i);
      if(ticket == 0) continue;
      long entry = HistoryDealGetInteger(ticket, DEAL_ENTRY);
      if(entry != DEAL_ENTRY_OUT && entry != DEAL_ENTRY_OUT_BY) continue;
      long type = HistoryDealGetInteger(ticket, DEAL_TYPE);
      string side = (type == DEAL_TYPE_SELL) ? "BUY" : "SELL";
      string sym = HistoryDealGetString(ticket, DEAL_SYMBOL);
      double lots = HistoryDealGetDouble(ticket, DEAL_VOLUME);
      double price = HistoryDealGetDouble(ticket, DEAL_PRICE);
      double profit = HistoryDealGetDouble(ticket, DEAL_PROFIT)
                    + HistoryDealGetDouble(ticket, DEAL_SWAP)
                    + HistoryDealGetDouble(ticket, DEAL_COMMISSION);
      datetime tm = (datetime)HistoryDealGetInteger(ticket, DEAL_TIME);
      FileWrite(handle, IntegerToString(ticket), sym, side, DoubleToString(lots, 2),
                DoubleToString(price, 2), DoubleToString(price, 2),
                DoubleToString(profit, 2), TimeToString(tm, TIME_DATE|TIME_SECONDS));
      count++;
   }
   FileClose(handle);
   Alert("TLaB Journal Exported ", count, " trades to MQL5/Files/", fname);
}
`;

function fmtMoney(v: number | null | undefined, currency = 'USD', hide = false, signed = false): string {
  if (hide || v === null || v === undefined || !Number.isFinite(v)) return '••••';
  const sym = currency === 'USD' ? '$' : `${currency} `;
  const sign = signed ? (v > 0 ? '+' : v < 0 ? '-' : '') : v < 0 ? '-' : '';
  return `${sign}${sym}${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtPct(v: number, signed = true): string {
  if (!Number.isFinite(v)) return '0.00%';
  const s = signed && v > 0 ? '+' : '';
  return `${s}${v.toFixed(2)}%`;
}

function relTimeTh(iso: string | null | undefined): string {
  if (!iso) return 'ยังไม่เคยซิงก์';
  const diffMin = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (diffMin < 1) return 'เมื่อสักครู่';
  if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h} ชม. ที่แล้ว`;
  return `${Math.floor(h / 24)} วันที่แล้ว`;
}

export const MyfxbookPortfolioHub: React.FC<Props> = ({ livePrice, onFirewallUpdated }) => {
  const { user, openAuthModal } = useAuth();
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Check if viewing a Public Verified Share Link: /?p=journal&share=tlab-xxxxx
  const shareSlugParam = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('share')?.trim() || '';
    } catch {
      return '';
    }
  }, []);

  const [publicPortfolio, setPublicPortfolio] = useState<any>(null);
  const [publicLoading, setPublicLoading] = useState(Boolean(shareSlugParam));
  const [publicError, setPublicError] = useState('');

  // Core data state
  const [trades, setTrades] = useState<JournalTradeRow[]>([]);
  const [connections, setConnections] = useState<Mt5Connection[]>([]);
  const [jobs, setJobs] = useState<Mt5SyncJob[]>([]);
  const [openPositions, setOpenPositions] = useState<Mt5OpenPosition[]>([]);
  const [snapshots, setSnapshots] = useState<Mt5EquitySnapshot[]>([]);
  const [workerOnline, setWorkerOnline] = useState(false);
  const [fw, setFw] = useState<any>(null);

  // UI Controls
  const [selectedConnId, setSelectedConnId] = useState<string>('ALL');
  const [subTab, setSubTab] = useState<SubTab>('overview');
  const [hideMoney, setHideMoney] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tlab_mfb_hide_money') === '1';
    } catch {
      return false;
    }
  });
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [showAddTrade, setShowAddTrade] = useState(false);
  const [editingTrade, setEditingTrade] = useState<JournalTradeRow | null>(null);
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Calendar state
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  // Monte Carlo interactive sliders
  const [mcRiskMult, setMcRiskMult] = useState(1.0);
  const [mcHorizon, setMcHorizon] = useState(100);

  // Ledger search & filters
  const [searchQ, setSearchQ] = useState('');
  const [filterSym, setFilterSym] = useState('ALL');
  const [filterSide, setFilterSide] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [filterOutcome, setFilterOutcome] = useState<'ALL' | 'WIN' | 'LOSS'>('ALL');

  // Firewall editor
  const [customBal, setCustomBal] = useState('10000');
  const [customRisk, setCustomRisk] = useState('1.0');

  // Manual trade form
  const [form, setForm] = useState({
    symbol: 'XAUUSD',
    side: 'BUY' as 'BUY' | 'SELL',
    lots: 0.1,
    entry_price: livePrice ? +livePrice.toFixed(2) : 0,
    exit_price: 0,
    pnl: 0,
    risk_usd: 100,
    session: 'NY',
    setup_tag: 'PB_TREND',
    emotion_pre: 'สงบตามแผน',
    emotion_post: 'สงบตามแผน',
    mistake_tag: 'ไม่มี (ตามแผน)',
    followed_plan: true,
    notes: '',
  });

  // Load public verified portfolio if ?share=... is present
  useEffect(() => {
    if (!shareSlugParam || !supabase) return;
    let alive = true;
    setPublicLoading(true);
    supabase
      .rpc('get_public_portfolio', { p_slug: shareSlugParam })
      .then(({ data, error }) => {
        if (!alive) return;
        setPublicLoading(false);
        if (error || !data?.ok) {
          setPublicError(data?.error || error?.message || 'ไม่พบลิงก์พอร์ตนี้');
        } else {
          setPublicPortfolio(data);
        }
      });
    return () => {
      alive = false;
    };
  }, [shareSlugParam]);

  const loadAll = useCallback(async () => {
    if (shareSlugParam) return;
    try {
      const [jRes, fwRes] = await Promise.all([
        apiGet('/api/journal?symbol=ALL&days=3650'),
        apiGet('/api/firewall'),
      ]);
      setTrades(Array.isArray(jRes?.trades) ? jRes.trades : []);
      setFw(fwRes);
      if (fwRes?.config) {
        setCustomBal(String(fwRes.config.account_balance || 10000));
        setCustomRisk(String(fwRes.config.max_risk_per_trade_pct || 1.0));
      }
      setLoadError('');

      if (user && supabase) {
        try {
          const st = await callFunction('mt5-investor-sync', { action: 'status' });
          if (st?.ok) {
            setConnections(st.connections || []);
            setJobs(st.jobs || []);
            setOpenPositions(st.open_positions || []);
            setSnapshots(st.equity_snapshots || []);
            setWorkerOnline(Boolean(st.worker_online));
          }
        } catch {
          // Edge function may not yet have secrets or user has no connections
        }
      } else {
        setConnections([]);
        setJobs([]);
        setOpenPositions([]);
        setSnapshots([]);
        if (supabase) {
          try {
            const cutoff = new Date(Date.now() - 2 * 60_000).toISOString();
            const { data: hb } = await supabase
              .from('mt5_worker_heartbeats')
              .select('worker_id, last_seen_at')
              .gte('last_seen_at', cutoff)
              .limit(1);
            setWorkerOnline(Boolean(hb && hb.length > 0));
          } catch {
            // Keep standby badge if heartbeat table is unavailable
          }
        }
      }
    } catch (err: any) {
      setLoadError(err?.message || 'โหลดข้อมูลพอร์ตไม่สำเร็จ');
    }
  }, [user, shareSlugParam]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const toggleHideMoney = () => {
    setHideMoney((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('tlab_mfb_hide_money', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Resolve active dataset (either Public Shared Portfolio OR Member's filtered account)
  const isPublicMode = Boolean(shareSlugParam && publicPortfolio?.ok);
  const effectiveHideMoney = isPublicMode ? Boolean(publicPortfolio.account?.share_hide_money) : hideMoney;
  const activeConnection: Mt5Connection | null = useMemo(() => {
    if (isPublicMode) return publicPortfolio.account as Mt5Connection;
    if (selectedConnId === 'ALL') return connections.length === 1 ? connections[0] : null;
    return connections.find((c) => c.id === selectedConnId) || null;
  }, [isPublicMode, publicPortfolio, selectedConnId, connections]);

  const activeTrades: JournalTradeRow[] = useMemo(() => {
    if (isPublicMode) return publicPortfolio.trades || [];
    if (selectedConnId === 'ALL') return trades;
    return trades.filter((t) => t.connection_id === selectedConnId);
  }, [isPublicMode, publicPortfolio, selectedConnId, trades]);

  const activePositions: Mt5OpenPosition[] = useMemo(() => {
    if (isPublicMode) return publicPortfolio.open_positions || [];
    if (selectedConnId === 'ALL') return openPositions;
    return openPositions.filter((p) => p.connection_id === selectedConnId);
  }, [isPublicMode, publicPortfolio, selectedConnId, openPositions]);

  const activeSnapshots: Mt5EquitySnapshot[] = useMemo(() => {
    if (isPublicMode) return publicPortfolio.snapshots || [];
    if (activeConnection) return snapshots.filter((s) => s.connection_id === activeConnection.id);
    return [];
  }, [isPublicMode, publicPortfolio, activeConnection, snapshots]);

  const metrics = useMemo(
    () =>
      computeMyfxbookMetrics(activeTrades, {
        activeConnection,
        allConnections: connections,
        snapshots: activeSnapshots,
        fallbackBalance: Number(fw?.config?.account_balance || 10000),
      }),
    [activeTrades, activeConnection, connections, activeSnapshots, fw],
  );

  const monteCarlo = useMemo(
    () => runMonteCarloSimulation(activeTrades, metrics.currentBalance || metrics.startingBalance, mcRiskMult, mcHorizon, 1000),
    [activeTrades, metrics.currentBalance, metrics.startingBalance, mcRiskMult, mcHorizon],
  );

  const currency = activeConnection?.currency || 'USD';

  // Actions
  const handleSyncNow = async (connId: string) => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    setSyncingId(connId);
    setNotice('');
    try {
      const res = await callFunction('mt5-investor-sync', { action: 'sync-now', connection_id: connId });
      setNotice('ส่งคำสั่งซิงก์ MT5 แล้ว กำลังดึงข้อมูลล่าสุด...');
      const jobId = res?.job?.id;
      const start = Date.now();
      const timer = window.setInterval(async () => {
        try {
          const st = await callFunction('mt5-investor-sync', { action: 'status' });
          const j = (st?.jobs || []).find((x: Mt5SyncJob) => x.id === jobId);
          if (j?.status === 'completed' || j?.status === 'failed' || Date.now() - start > 60_000) {
            window.clearInterval(timer);
            setSyncingId(null);
            await loadAll();
            setNotice(
              j?.status === 'completed'
                ? `ซิงก์ MT5 สำเร็จ (${j.trades_synced} ออเดอร์ · ${j.positions_synced} ไม้เปิดอยู่)`
                : j?.status === 'failed'
                  ? j.error_message || 'ซิงก์ไม่สำเร็จ'
                  : 'อัปเดตสถานะล่าสุดแล้ว',
            );
          }
        } catch {
          window.clearInterval(timer);
          setSyncingId(null);
        }
      }, 2500);
    } catch (err: any) {
      setSyncingId(null);
      setNotice(err?.message || 'สั่งซิงก์ไม่สำเร็จ');
    }
  };

  const handleDisconnect = async (conn: Mt5Connection, deleteTrades: boolean) => {
    const confirmMsg = deleteTrades
      ? `ยืนยันยกเลิกการเชื่อมต่อ "${conn.account_label}" ลบรหัส Investor Password ถาวร และลบออเดอร์ทั้งหมดของบัญชีนี้?`
      : `ยืนยันยกเลิกการเชื่อมต่อ "${conn.account_label}" และลบรหัส Investor Password ถาวร (เก็บประวัติออเดอร์ไว้)?`;
    if (!window.confirm(confirmMsg)) return;
    try {
      await callFunction('mt5-investor-sync', {
        action: 'disconnect',
        connection_id: conn.id,
        delete_trades: deleteTrades,
      });
      if (selectedConnId === conn.id) setSelectedConnId('ALL');
      setNotice('ยกเลิกการเชื่อมต่อและลบรหัส Investor Password ออกจากเซิร์ฟเวอร์ถาวรแล้ว');
      await loadAll();
    } catch (err: any) {
      setNotice(err?.message || 'ยกเลิกการเชื่อมต่อไม่สำเร็จ');
    }
  };

  const handleUpdateConnSetting = async (connId: string, patch: Record<string, unknown>) => {
    try {
      await callFunction('mt5-investor-sync', { action: 'update-settings', connection_id: connId, ...patch });
      await loadAll();
      setNotice('บันทึกการตั้งค่าบัญชีเรียบร้อย');
    } catch (err: any) {
      setNotice(err?.message || 'บันทึกการตั้งค่าไม่สำเร็จ');
    }
  };

  const handleSaveTradeMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrade?.id) return;
    try {
      await callFunction('mt5-investor-sync', {
        action: 'update-trade-meta',
        trade_id: editingTrade.id,
        setup_tag: editingTrade.setup_tag,
        followed_plan: Boolean(editingTrade.followed_plan),
        risk_usd: Number(editingTrade.risk_usd || 0),
        emotion_pre: editingTrade.emotion_pre || '',
        emotion_post: editingTrade.emotion_post || '',
        mistake_tag: editingTrade.mistake_tag || '',
        notes: editingTrade.notes || '',
      });
      setEditingTrade(null);
      setNotice('บันทึกแท็กวินัยและโน้ตการเทรดแล้ว (จะไม่ถูกเขียนทับเมื่อ MT5 ซิงก์รอบใหม่)');
      await loadAll();
    } catch (err: any) {
      setNotice(err?.message || 'บันทึกไม่สำเร็จ');
    }
  };

  const handleAddManualTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    const packedNotes = `[Pre:${form.emotion_pre}|Post:${form.emotion_post}|Mistake:${form.mistake_tag}] ${form.notes}`.trim();
    try {
      await apiPost('/api/journal/trade', { ...form, notes: packedNotes });
      setShowAddTrade(false);
      setNotice('บันทึกออเดอร์เข้าสมุดเทรดเรียบร้อย');
      await loadAll();
    } catch (err: any) {
      setNotice(err?.message || 'บันทึกออเดอร์ไม่สำเร็จ');
    }
  };

  const handleDeleteTrade = async (id: number) => {
    if (!window.confirm('ต้องการลบรายการเทรดนี้ใช่ไหม?')) return;
    try {
      await apiDelete(`/api/journal/trade/${id}`);
      setNotice('ลบรายการเรียบร้อย');
      await loadAll();
    } catch (err: any) {
      setNotice(err?.message || 'ลบไม่สำเร็จ');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const res = await apiUploadFile('/api/journal/import-mt5', file);
      setNotice(res?.message || 'นำเข้าไฟล์ MT5 สำเร็จ');
      await loadAll();
    } catch (err: any) {
      setNotice(err?.message || 'นำเข้าไฟล์ไม่สำเร็จ');
    }
  };

  const downloadMq5 = () => {
    const blob = new Blob([MT5_READONLY_SYNC_MQ5], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'TLaB_Journal_ReadOnly_Sync.mq5';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCsv = () => {
    if (!activeTrades.length) return;
    const headers = ['Ticket', 'Symbol', 'Side', 'Lots', 'Entry', 'Exit', 'Pips', 'Commission', 'Swap', 'NetPnL', 'R', 'DurationSec', 'Session', 'Setup', 'FollowedPlan', 'Notes', 'ClosedAt'];
    const rows = activeTrades.map((t) =>
      [
        t.ticket || '',
        t.symbol,
        t.side,
        t.lots,
        t.entry_price,
        t.exit_price,
        t.pips || 0,
        t.commission || 0,
        t.swap || 0,
        t.pnl,
        t.r_multiple,
        t.duration_sec || 0,
        t.session,
        t.setup_tag,
        t.followed_plan ? 'YES' : 'NO',
        `"${String(t.notes || '').replace(/"/g, "'")}"`,
        t.closed_at,
      ].join(','),
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tlab_portfolio_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const saveCustomFirewall = async () => {
    const bal = Math.max(100, parseFloat(customBal) || 10000);
    const rPct = Math.max(0.1, Math.min(10, parseFloat(customRisk) || 1.0));
    const updated = await apiPost('/api/firewall/config', {
      preset: fw?.config?.preset || 'tlab_v308_live',
      account_balance: bal,
      max_risk_per_trade_pct: rPct,
    });
    setFw(updated);
    setNotice(`บันทึกทุนพอร์ต $${bal.toLocaleString()} · เสี่ยง ${rPct}%/ไม้ และซิงก์เข้าเครื่องคำนวณ Lot แล้ว`);
    onFirewallUpdated?.();
  };

  // Filtered trade ledger
  const filteredLedger = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return [...activeTrades]
      .filter((t) => {
        if (filterSym !== 'ALL' && t.symbol !== filterSym) return false;
        if (filterSide !== 'ALL' && t.side !== filterSide) return false;
        if (filterOutcome === 'WIN' && t.pnl <= 0) return false;
        if (filterOutcome === 'LOSS' && t.pnl >= 0) return false;
        if (q) {
          const hay = `${t.ticket || ''} ${t.symbol} ${t.setup_tag} ${t.notes || ''} ${t.comment || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .reverse();
  }, [activeTrades, searchQ, filterSym, filterSide, filterOutcome]);

  // Calendar grid for (calYear, calMonth)
  const firstDow = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
  let monthNetPnl = 0;
  let monthTradeCount = 0;
  const calDayData: Record<number, { pnl: number; trades: number; wins: number }> = {};
  Object.entries(metrics.dailyCalendar).forEach(([dateStr, val]) => {
    if (dateStr.startsWith(monthPrefix)) {
      const dNum = parseInt(dateStr.slice(8, 10), 10);
      calDayData[dNum] = val;
      monthNetPnl += val.pnl;
      monthTradeCount += val.trades;
    }
  });
  const selectedDayTrades = selectedDay ? activeTrades.filter((t) => String(t.closed_at).slice(0, 10) === selectedDay) : [];

  if (shareSlugParam && publicLoading) {
    return (
      <div className="v12-page">
        <div className="mfb-card" style={{ padding: 36, textAlign: 'center' }}>
          กำลังโหลดพอร์ต Verified...
        </div>
      </div>
    );
  }

  if (shareSlugParam && publicError) {
    return (
      <div className="v12-page">
        <div className="mfb-card" style={{ padding: 36, textAlign: 'center' }}>
          <h2>ไม่พบพอร์ตที่แชร์</h2>
          <p className="mfb-muted">{publicError}</p>
        </div>
      </div>
    );
  }

  const maxAbsHour = Math.max(1, ...metrics.byHourIct.map((h) => Math.abs(h.pnl)));
  const maxAbsWd = Math.max(1, ...metrics.byWeekday.map((d) => Math.abs(d.pnl)));

  return (
    <div className="v12-page mfb-root">
      {/* Hidden MT5 HTML/CSV file input */}
      <input ref={fileRef} type="file" accept=".html,.htm,.csv,.txt" style={{ display: 'none' }} onChange={handleImportFile} />

      {/* Top Executive Command Bar */}
      <header className="mfb-header">
        <div className="mfb-header-top">
          <div>
            <div className="v12-eyebrow">
              {isPublicMode
                ? 'TLAB VERIFIED TRACK RECORD · PUBLIC READ-ONLY VIEW'
                : 'TLAB PORTFOLIO ANALYTICS & TRADING JOURNAL · MT5 INVESTOR AUTO-SYNC'}
            </div>
            <h1 className="v12-h1">
              <BookOpen size={25} style={{ verticalAlign: -4 }} />{' '}
              {isPublicMode ? activeConnection?.account_label || 'Verified Portfolio' : 'แดชบอร์ดวิเคราะห์พอร์ต MT5 & Trading Journal'}
            </h1>
          </div>

          <div className="mfb-header-controls">
            {!isPublicMode && (
              <span className={`mfb-engine-pill ${workerOnline ? 'online' : 'standby'}`} title="สถานะเซิร์ฟเวอร์ดึงข้อมูล MT5 Read-Only">
                <span className="mfb-dot" />
                MT5 Sync Engine: {workerOnline ? 'ONLINE' : 'STANDBY'}
              </span>
            )}

            <button type="button" className="v12-btn-ghost" onClick={toggleHideMoney} disabled={isPublicMode}>
              {effectiveHideMoney ? <Eye size={14} /> : <EyeOff size={14} />}
              {effectiveHideMoney ? 'แสดงยอดเงิน' : 'ซ่อนยอดเงิน'}
            </button>

            <button
              type="button"
              className="v12-btn-ghost"
              onClick={() => exportPortfolioCardPng(metrics, activeConnection, effectiveHideMoney)}
            >
              <Share2 size={14} /> การ์ดแชร์ PNG
            </button>

            {!isPublicMode && (
              <button
                type="button"
                className="v12-btn-primary"
                onClick={() => (user ? setShowConnectModal(true) : openAuthModal('login'))}
              >
                <KeyRound size={14} /> + เชื่อมต่อ MT5 (Investor Password)
              </button>
            )}
          </div>
        </div>

        {/* Account Selector + Quick Action Rail */}
        {!isPublicMode && (
          <div className="mfb-account-rail">
            <div className="mfb-account-picker">
              <label htmlFor="mfb-acct-select" className="mfb-muted" style={{ fontSize: 12 }}>
                บัญชีที่ดูอยู่:
              </label>
              <select
                id="mfb-acct-select"
                value={selectedConnId}
                onChange={(e) => setSelectedConnId(e.target.value)}
                className="mfb-select"
              >
                <option value="ALL">ทุกบัญชีรวมกัน ({trades.length} ออเดอร์)</option>
                {connections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.account_label} ({c.login_masked} · {c.server_name})
                  </option>
                ))}
              </select>

              {activeConnection && (
                <div className="mfb-acct-badges">
                  <span className={`mfb-badge ${activeConnection.account_type === 'real' ? 'real' : 'demo'}`}>
                    {activeConnection.account_type.toUpperCase()}
                  </span>
                  {activeConnection.is_readonly_verified && (
                    <span className="mfb-badge verified">
                      <ShieldCheck size={12} /> Read-Only Verified
                    </span>
                  )}
                  <span className="mfb-muted" style={{ fontSize: 12 }}>
                    อัปเดตล่าสุด: {relTimeTh(activeConnection.last_synced_at)}
                  </span>
                </div>
              )}
            </div>

            <div className="mfb-quick-btns">
              {activeConnection && (
                <button
                  type="button"
                  className="v12-btn-ghost"
                  disabled={syncingId === activeConnection.id}
                  onClick={() => handleSyncNow(activeConnection.id)}
                >
                  <RefreshCw size={13} className={syncingId === activeConnection.id ? 'mfb-spin' : ''} /> ซิงก์ตอนนี้
                </button>
              )}
              <button type="button" className="v12-btn-ghost" onClick={() => fileRef.current?.click()}>
                <FileUp size={13} /> นำเข้า HTML/CSV
              </button>
              <button type="button" className="v12-btn-ghost" onClick={downloadMq5}>
                <Download size={13} /> โหลด .mq5
              </button>
              <button type="button" className="v12-btn-ghost" onClick={() => setShowAddTrade((v) => !v)}>
                <Plus size={13} /> จดเทรดเอง
              </button>
            </div>
          </div>
        )}

        {!user && !isPublicMode && (
          <div className="mfb-auth-strip">
            <div>
              <strong>โหมดผู้เยี่ยมชม:</strong> สามารถนำเข้าไฟล์รายงาน MT5 HTML/CSV เพื่อลองวิเคราะห์พอร์ตระดับ Myfxbook ได้ทันที หรือเข้าสู่ระบบฟรีเพื่อเชื่อมต่อ <strong>MT5 Investor Password อัตโนมัติ</strong> และซิงก์ข้อมูลทุกอุปกรณ์
            </div>
            <button type="button" className="v12-btn-primary" onClick={() => openAuthModal('login')}>
              เข้าสู่ระบบ / สมัครฟรี
            </button>
          </div>
        )}

        {loadError && <div className="mfb-err-box">{loadError}</div>}
        {notice && <div className="mfb-notice-box">{notice}</div>}
      </header>

      {/* Manual Trade Quick Entry Drawer */}
      {showAddTrade && !isPublicMode && (
        <form onSubmit={handleAddManualTrade} className="mfb-card mfb-manual-form">
          <div className="mfb-section-head">
            <h3>+ บันทึกออเดอร์ด้วยตนเอง (พร้อมแท็กอารมณ์ & วินัย)</h3>
            <button type="button" className="mfb-icon-btn" onClick={() => setShowAddTrade(false)}>
              <X size={16} />
            </button>
          </div>
          <div className="mfb-form-grid-4">
            <label className="mfb-field">
              <span>คู่เทรด</span>
              <input value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value.toUpperCase() })} required />
            </label>
            <label className="mfb-field">
              <span>ฝั่ง</span>
              <select value={form.side} onChange={(e) => setForm({ ...form, side: e.target.value as 'BUY' | 'SELL' })}>
                <option value="BUY">BUY</option>
                <option value="SELL">SELL</option>
              </select>
            </label>
            <label className="mfb-field">
              <span>Lots</span>
              <input type="number" step="0.01" min="0.01" value={form.lots} onChange={(e) => setForm({ ...form, lots: Number(e.target.value) })} required />
            </label>
            <label className="mfb-field">
              <span>กำไร/ขาดทุนสุทธิ ($)</span>
              <input type="number" step="0.01" value={form.pnl} onChange={(e) => setForm({ ...form, pnl: Number(e.target.value) })} required />
            </label>
            <label className="mfb-field">
              <span>ราคาเข้า</span>
              <input type="number" step="0.01" value={form.entry_price} onChange={(e) => setForm({ ...form, entry_price: Number(e.target.value) })} />
            </label>
            <label className="mfb-field">
              <span>ราคาออก</span>
              <input type="number" step="0.01" value={form.exit_price} onChange={(e) => setForm({ ...form, exit_price: Number(e.target.value) })} />
            </label>
            <label className="mfb-field">
              <span>Risk ($)</span>
              <input type="number" step="1" min="0" value={form.risk_usd} onChange={(e) => setForm({ ...form, risk_usd: Number(e.target.value) })} />
            </label>
            <label className="mfb-field">
              <span>Setup</span>
              <select value={form.setup_tag} onChange={(e) => setForm({ ...form, setup_tag: e.target.value })}>
                {SETUPS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="mfb-field">
              <span>อารมณ์ก่อนเข้า</span>
              <select value={form.emotion_pre} onChange={(e) => setForm({ ...form, emotion_pre: e.target.value })}>
                {EMOTIONS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="mfb-field">
              <span>จุดพลาด</span>
              <select value={form.mistake_tag} onChange={(e) => setForm({ ...form, mistake_tag: e.target.value })}>
                {MISTAKES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="mfb-field">
              <span>เซสชัน</span>
              <select value={form.session} onChange={(e) => setForm({ ...form, session: e.target.value })}>
                <option value="Asia">Asia</option>
                <option value="London">London</option>
                <option value="NY Overlap">NY Overlap</option>
                <option value="NY">NY</option>
              </select>
            </label>
            <label className="mfb-field mfb-check-field">
              <span>วินัยตามแผน</span>
              <label className="mfb-toggle-inline">
                <input type="checkbox" checked={form.followed_plan} onChange={(e) => setForm({ ...form, followed_plan: e.target.checked })} />
                <span>เข้าตามแผน TLaB 100%</span>
              </label>
            </label>
          </div>
          <label className="mfb-field" style={{ marginTop: 10 }}>
            <span>โน้ตสรุปบทเรียน</span>
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="เช่น รอแท่ง M15 ปิดยืนยันสวยที่โซนรับ..." />
          </label>
          <div className="mfb-modal-actions" style={{ marginTop: 12 }}>
            <button type="button" className="v12-btn-ghost" onClick={() => setShowAddTrade(false)}>ยกเลิก</button>
            <button type="submit" className="v12-btn-primary">บันทึกออเดอร์</button>
          </div>
        </form>
      )}

      {/* 8-Card Executive Myfxbook KPI Strip */}
      <section className="mfb-kpi-grid" aria-label="ตัวเลขหลักของพอร์ต">
        <div className="mfb-kpi-card accent">
          <div className="mfb-kpi-label">GAIN (TIME-WEIGHTED)</div>
          <div className={`mfb-kpi-val ${metrics.gainPct >= 0 ? 'pos' : 'neg'}`}>{fmtPct(metrics.gainPct)}</div>
          <div className="mfb-kpi-sub">Abs. Gain {fmtPct(metrics.absGainPct)} · เฉลี่ย {fmtPct(metrics.monthlyAvgPct)}/เดือน</div>
        </div>

        <div className="mfb-kpi-card">
          <div className="mfb-kpi-label">MAX DRAWDOWN</div>
          <div className="mfb-kpi-val neg">-{metrics.maxDrawdownPct.toFixed(2)}%</div>
          <div className="mfb-kpi-sub">
            {effectiveHideMoney ? 'ปัจจุบัน ' : `${fmtMoney(-metrics.maxDrawdownUsd, currency, false)} · ปัจจุบัน `}-{metrics.currentDrawdownPct.toFixed(2)}%
          </div>
        </div>

        <div className="mfb-kpi-card">
          <div className="mfb-kpi-label">BALANCE / EQUITY</div>
          <div className="mfb-kpi-val">{fmtMoney(metrics.currentBalance, currency, effectiveHideMoney)}</div>
          <div className="mfb-kpi-sub">
            Equity {fmtMoney(metrics.currentEquity, currency, effectiveHideMoney)} · ลอย{' '}
            <span className={metrics.floatingPnl >= 0 ? 'pos' : 'neg'}>
              {fmtMoney(metrics.floatingPnl, currency, effectiveHideMoney, true)}
            </span>
          </div>
        </div>

        <div className="mfb-kpi-card">
          <div className="mfb-kpi-label">NET PROFIT ({metrics.totalTrades} ไม้)</div>
          <div className={`mfb-kpi-val ${metrics.netProfit >= 0 ? 'pos' : 'neg'}`}>
            {effectiveHideMoney ? `${metrics.totalPips >= 0 ? '+' : ''}${metrics.totalPips.toFixed(1)} pips` : fmtMoney(metrics.netProfit, currency, false, true)}
          </div>
          <div className="mfb-kpi-sub">
            ฝาก {fmtMoney(metrics.totalDeposits, currency, effectiveHideMoney)} · ถอน {fmtMoney(metrics.totalWithdrawals, currency, effectiveHideMoney)}
          </div>
        </div>

        <div className="mfb-kpi-card">
          <div className="mfb-kpi-label">WIN RATE (LONG / SHORT)</div>
          <div className="mfb-kpi-val">{metrics.winRate.toFixed(1)}%</div>
          <div className="mfb-kpi-sub">
            Buy {metrics.longWinRate}% ({metrics.longWins}/{metrics.longs}) · Sell {metrics.shortWinRate}% ({metrics.shortWins}/{metrics.shorts})
          </div>
        </div>

        <div className="mfb-kpi-card">
          <div className="mfb-kpi-label">PROFIT FACTOR &amp; EXPECTANCY</div>
          <div className="mfb-kpi-val">{metrics.profitFactor.toFixed(2)}</div>
          <div className="mfb-kpi-sub">
            Payoff {metrics.payoffRatio.toFixed(2)}x · คาดหวัง {effectiveHideMoney ? `${metrics.expectancyPips} pips` : `${fmtMoney(metrics.expectancyUsd, currency, false, true)}/ไม้`}
          </div>
        </div>

        <div className="mfb-kpi-card">
          <div className="mfb-kpi-label">SHARPE · SORTINO · Z-SCORE</div>
          <div className="mfb-kpi-val">{metrics.sharpeRatio.toFixed(2)}</div>
          <div className="mfb-kpi-sub">Sortino {metrics.sortinoRatio.toFixed(2)} · Z {metrics.zScore.toFixed(2)} ({metrics.zScoreConfidencePct}%)</div>
        </div>

        <div className="mfb-kpi-card">
          <div className="mfb-kpi-label">TLAB PLAN DISCIPLINE</div>
          <div className={`mfb-kpi-val ${metrics.planCompliancePct >= 80 ? 'pos' : metrics.planCompliancePct >= 60 ? '' : 'neg'}`}>
            {metrics.planCompliancePct.toFixed(0)}%
          </div>
          <div className="mfb-kpi-sub">
            ตามแผน {metrics.planFollowedCount}/{metrics.totalTrades} · นอกแผน{' '}
            <span className={metrics.offPlanPnl >= 0 ? 'pos' : 'neg'}>
              {fmtMoney(metrics.offPlanPnl, currency, effectiveHideMoney, true)}
            </span>
          </div>
        </div>
      </section>

      {/* 7-Module Institutional Navigation Tabs */}
      <nav className="mfb-tabs" aria-label="หมวดวิเคราะห์พอร์ต">
        {[
          { id: 'overview', label: 'ภาพรวม & กราฟเติบโต', icon: BarChart3 },
          { id: 'positions', label: `ออเดอร์เปิดอยู่ (${activePositions.length})`, icon: Activity },
          { id: 'calendar', label: 'ปฏิทิน & ช่วงเวลา', icon: Calendar },
          { id: 'symbols', label: 'คู่เทรด & Monte Carlo', icon: Layers },
          { id: 'discipline', label: 'วินัย & จิตวิทยา', icon: ShieldCheck },
          { id: 'history', label: `ประวัติออเดอร์ (${activeTrades.length})`, icon: BookOpen },
          ...(!isPublicMode ? [{ id: 'accounts', label: `บัญชี MT5 & แชร์ (${connections.length})`, icon: Globe }] : []),
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={`mfb-tab ${subTab === tab.id ? 'on' : ''}`}
              onClick={() => setSubTab(tab.id as SubTab)}
            >
              <Icon size={14} /> {tab.label}
            </button>
          );
        })}
      </nav>

      {/* ====================================================================
          TAB 1: OVERVIEW (Growth Chart + 24 Myfxbook Stats + Monthly Returns)
         ==================================================================== */}
      {subTab === 'overview' && (
        <div className="mfb-stack">
          <PortfolioGrowthChart series={metrics.equitySeries} currency={currency} hideMoney={effectiveHideMoney} />

          {/* Myfxbook 24-Metric Institutional Statistics Matrix */}
          <div className="mfb-card">
            <div className="mfb-section-head">
              <div>
                <h3>ตารางสถิติพอร์ตเชิงลึก (Myfxbook Institutional Matrix)</h3>
                <p className="mfb-muted">คำนวณจริงจากประวัติออเดอร์ทั้งหมดแบบเรียลไทม์ รวม Commission, Swap, Z-Score และ Risk of Ruin</p>
              </div>
            </div>
            <div className="mfb-stats-3col">
              <div className="mfb-stat-group">
                <div className="mfb-stat-group-title">ผลตอบแทน &amp; ความแม่นยำ</div>
                <div className="mfb-kv"><span>จำนวนไม้ทั้งหมด</span><strong>{metrics.totalTrades}</strong></div>
                <div className="mfb-kv"><span>ชนะ / แพ้ / เท่าทุน</span><strong>{metrics.wins}W / {metrics.losses}L / {metrics.breakeven}BE</strong></div>
                <div className="mfb-kv"><span>Profitability</span><strong>{metrics.winRate.toFixed(2)}%</strong></div>
                <div className="mfb-kv"><span>Longs Won</span><strong>{metrics.longWins}/{metrics.longs} ({metrics.longWinRate}%)</strong></div>
                <div className="mfb-kv"><span>Shorts Won</span><strong>{metrics.shortWins}/{metrics.shorts} ({metrics.shortWinRate}%)</strong></div>
                <div className="mfb-kv"><span>Net Pips รวม</span><strong className={metrics.totalPips >= 0 ? 'pos' : 'neg'}>{metrics.totalPips >= 0 ? '+' : ''}{metrics.totalPips.toFixed(1)} pips</strong></div>
                <div className="mfb-kv"><span>ปริมาณ Lot รวม</span><strong>{metrics.totalLots.toFixed(2)} lots</strong></div>
                <div className="mfb-kv"><span>ค่าคอมมิชชัน / Swap</span><strong>{fmtMoney(metrics.totalCommission, currency, effectiveHideMoney)} / {fmtMoney(metrics.totalSwap, currency, effectiveHideMoney)}</strong></div>
              </div>

              <div className="mfb-stat-group">
                <div className="mfb-stat-group-title">ขนาดกำไรขาดทุน &amp; จังหวะถือไม้</div>
                <div className="mfb-kv"><span>เฉลี่ยไม้ชนะ (Avg Win)</span><strong className="pos">{fmtMoney(metrics.avgWin, currency, effectiveHideMoney)} ({metrics.avgWinPips} pips)</strong></div>
                <div className="mfb-kv"><span>เฉลี่ยไม้แพ้ (Avg Loss)</span><strong className="neg">-{fmtMoney(metrics.avgLoss, currency, effectiveHideMoney)} (-{metrics.avgLossPips} pips)</strong></div>
                <div className="mfb-kv"><span>ไม้ดีที่สุด (Best Trade)</span><strong className="pos">{fmtMoney(metrics.bestTradeUsd, currency, effectiveHideMoney, true)} ({metrics.bestTradeDate || '—'})</strong></div>
                <div className="mfb-kv"><span>ไม้แย่ที่สุด (Worst Trade)</span><strong className="neg">{fmtMoney(metrics.worstTradeUsd, currency, effectiveHideMoney, true)} ({metrics.worstTradeDate || '—'})</strong></div>
                <div className="mfb-kv"><span>ชนะติดกันสูงสุด</span><strong className="pos">{metrics.maxConsecWins} ไม้ ({fmtMoney(metrics.maxConsecWinsUsd, currency, effectiveHideMoney, true)})</strong></div>
                <div className="mfb-kv"><span>แพ้ติดกันสูงสุด</span><strong className="neg">{metrics.maxConsecLosses} ไม้ ({fmtMoney(metrics.maxConsecLossesUsd, currency, effectiveHideMoney, true)})</strong></div>
                <div className="mfb-kv"><span>เวลาถือไม้เฉลี่ย (ทั้งหมด)</span><strong>{formatDuration(metrics.avgDurationSec)}</strong></div>
                <div className="mfb-kv"><span>ถือไม้ชนะ vs ถือไม้แพ้</span><strong>{formatDuration(metrics.avgWinDurationSec)} vs {formatDuration(metrics.avgLossDurationSec)}</strong></div>
              </div>

              <div className="mfb-stat-group">
                <div className="mfb-stat-group-title">ความเสี่ยงเชิงปริมาณ (Quant Risk)</div>
                <div className="mfb-kv"><span>Profit Factor</span><strong>{metrics.profitFactor.toFixed(2)}</strong></div>
                <div className="mfb-kv"><span>Recovery Factor</span><strong>{metrics.recoveryFactor.toFixed(2)}</strong></div>
                <div className="mfb-kv"><span>Sharpe / Sortino Ratio</span><strong>{metrics.sharpeRatio.toFixed(2)} / {metrics.sortinoRatio.toFixed(2)}</strong></div>
                <div className="mfb-kv"><span>Standard Deviation</span><strong>{fmtMoney(metrics.stdDevUsd, currency, effectiveHideMoney)}</strong></div>
                <div className="mfb-kv"><span>AHPR / GHPR</span><strong>{metrics.ahprPct.toFixed(2)}% / {metrics.ghprPct.toFixed(2)}%</strong></div>
                <div className="mfb-kv"><span>Z-Score (Streak Test)</span><strong>{metrics.zScore.toFixed(2)} ({metrics.zScoreConfidencePct}%)</strong></div>
                <div className="mfb-kv"><span>การตีความ Z-Score</span><strong style={{ fontSize: 12 }}>{metrics.zScoreLabel}</strong></div>
                <div className="mfb-kv"><span>Risk of Ruin (DD 20%) / Half-Kelly</span><strong>{metrics.riskOfRuin20Pct.toFixed(1)}% · {metrics.kellyHalfPct.toFixed(2)}%/ไม้</strong></div>
              </div>
            </div>
          </div>

          {/* Monthly Returns Matrix (Year x Jan..Dec + YTD) */}
          <div className="mfb-card">
            <div className="mfb-section-head">
              <div>
                <h3>ตารางผลตอบแทนรายเดือน (Monthly Returns Matrix)</h3>
                <p className="mfb-muted">สรุปเปอร์เซ็นต์ผลตอบแทนและจำนวนออเดอร์แยกตามปีและเดือนแบบมาตรฐาน Myfxbook</p>
              </div>
            </div>
            {metrics.monthlyMatrix.length > 0 ? (
              <div className="mfb-table-wrap">
                <table className="mfb-table mfb-monthly-table">
                  <thead>
                    <tr>
                      <th>ปี</th>
                      {TH_MONTHS_SHORT.map((m) => (
                        <th key={m}>{m}</th>
                      ))}
                      <th>รวมปี (YTD)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.monthlyMatrix.map((row) => (
                      <tr key={row.year}>
                        <td><strong>{row.year}</strong></td>
                        {row.months.map((cell, idx) => {
                          if (!cell) return <td key={idx} className="mfb-cell-empty">—</td>;
                          const intensity = Math.min(0.42, 0.08 + Math.abs(cell.gainPct) * 0.03);
                          const bg = cell.gainPct >= 0 ? `rgba(14, 133, 91, ${intensity})` : `rgba(196, 49, 49, ${intensity})`;
                          return (
                            <td key={idx} style={{ background: bg }} title={`${cell.trades} ไม้ (${cell.wins}W) · ${fmtMoney(cell.pnl, currency, effectiveHideMoney, true)}`}>
                              <div className={`mfb-mcell-pct ${cell.gainPct >= 0 ? 'pos' : 'neg'}`}>
                                {cell.gainPct >= 0 ? '+' : ''}
                                {cell.gainPct.toFixed(1)}%
                              </div>
                              <div className="mfb-mcell-sub">{cell.trades} ไม้</div>
                            </td>
                          );
                        })}
                        <td className="mfb-ytd-cell">
                          <div className={row.ytdGainPct >= 0 ? 'pos' : 'neg'}>
                            <strong>{fmtPct(row.ytdGainPct)}</strong>
                          </div>
                          <div className="mfb-mcell-sub">{row.ytdTrades} ไม้</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mfb-empty">ยังไม่มีข้อมูลรายเดือน — เชื่อมต่อบัญชี MT5 หรือนำเข้าประวัติเทรดเพื่อสร้างตารางรายเดือนอัตโนมัติ</div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 2: LIVE OPEN POSITIONS & MARGIN EXPOSURE
         ==================================================================== */}
      {subTab === 'positions' && (
        <div className="mfb-stack">
          {activeConnection && (
            <div className="mfb-kpi-grid-4">
              <div className="mfb-kpi-card">
                <div className="mfb-kpi-label">FLOATING PNL</div>
                <div className={`mfb-kpi-val ${activeConnection.floating_pnl >= 0 ? 'pos' : 'neg'}`}>
                  {fmtMoney(activeConnection.floating_pnl, currency, effectiveHideMoney, true)}
                </div>
              </div>
              <div className="mfb-kpi-card">
                <div className="mfb-kpi-label">USED MARGIN</div>
                <div className="mfb-kpi-val">{fmtMoney(activeConnection.margin, currency, effectiveHideMoney)}</div>
              </div>
              <div className="mfb-kpi-card">
                <div className="mfb-kpi-label">FREE MARGIN</div>
                <div className="mfb-kpi-val">{fmtMoney(activeConnection.margin_free, currency, effectiveHideMoney)}</div>
              </div>
              <div className="mfb-kpi-card">
                <div className="mfb-kpi-label">MARGIN LEVEL · LEVERAGE</div>
                <div className="mfb-kpi-val">
                  {activeConnection.margin_level > 0 ? `${activeConnection.margin_level.toFixed(0)}%` : '∞'}
                </div>
                <div className="mfb-kpi-sub">Leverage 1:{activeConnection.leverage}</div>
              </div>
            </div>
          )}

          <div className="mfb-card">
            <div className="mfb-section-head">
              <h3>สถานะออเดอร์ที่เปิดอยู่จริงบน MT5 ({activePositions.length} รายการ)</h3>
            </div>
            {activePositions.length > 0 ? (
              <div className="mfb-table-wrap">
                <table className="mfb-table">
                  <thead>
                    <tr>
                      <th>Ticket</th>
                      <th>Symbol</th>
                      <th>Side</th>
                      <th>Lots</th>
                      <th>Open Price</th>
                      <th>Current</th>
                      <th>SL / TP</th>
                      <th>Swap</th>
                      <th>Floating PnL</th>
                      <th>เวลาเปิด</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activePositions.map((p) => (
                      <tr key={`${p.connection_id || ''}-${p.ticket}`}>
                        <td className="mono">{p.ticket}</td>
                        <td><strong>{p.symbol}</strong></td>
                        <td><span className={`mfb-side ${p.side === 'BUY' ? 'buy' : 'sell'}`}>{p.side}</span></td>
                        <td className="mono">{p.lots === null ? '••••' : p.lots.toFixed(2)}</td>
                        <td className="mono">{p.open_price}</td>
                        <td className="mono">{p.current_price}</td>
                        <td className="mono">{p.sl_price || '—'} / {p.tp_price || '—'}</td>
                        <td className="mono">{fmtMoney(p.swap ?? 0, currency, effectiveHideMoney)}</td>
                        <td className={`mono ${(p.profit ?? 0) >= 0 ? 'pos' : 'neg'}`}>
                          <strong>{fmtMoney(p.profit, currency, effectiveHideMoney, true)}</strong>
                        </td>
                        <td className="mono">{String(p.opened_at).slice(0, 16).replace('T', ' ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mfb-empty">ขณะนี้ไม่มีออเดอร์ที่เปิดค้างอยู่ (Flat Position · ปลอดภัยไร้ความเสี่ยงค้างพอร์ต)</div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 3: PNL CALENDAR & TIME-OF-DAY / DURATION HEATMAPS
         ==================================================================== */}
      {subTab === 'calendar' && (
        <div className="mfb-stack">
          <div className="mfb-card">
            <div className="mfb-section-head">
              <div>
                <h3>ปฏิทินกำไรขาดทุนรายวัน — {TH_MONTHS_FULL[calMonth]} {calYear + 543}</h3>
                <p className="mfb-muted">
                  สุทธิเดือนนี้{' '}
                  <strong className={monthNetPnl >= 0 ? 'pos' : 'neg'}>
                    {fmtMoney(monthNetPnl, currency, effectiveHideMoney, true)}
                  </strong>{' '}
                  ({monthTradeCount} ออเดอร์) · คลิกวันที่เพื่อเจาะดูทุกไม้ในวันนั้น
                </p>
              </div>
              <div className="mfb-quick-btns">
                <button
                  type="button"
                  className="v12-btn-ghost"
                  onClick={() => {
                    const d = new Date(calYear, calMonth - 1, 1);
                    setCalYear(d.getFullYear());
                    setCalMonth(d.getMonth());
                    setSelectedDay(null);
                  }}
                >
                  ‹ เดือนก่อน
                </button>
                <button
                  type="button"
                  className="v12-btn-ghost"
                  onClick={() => {
                    const d = new Date(calYear, calMonth + 1, 1);
                    setCalYear(d.getFullYear());
                    setCalMonth(d.getMonth());
                    setSelectedDay(null);
                  }}
                >
                  เดือนถัดไป ›
                </button>
              </div>
            </div>

            <div className="mfb-cal-grid">
              {['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map((w) => (
                <div key={w} className="mfb-cal-dow">{w}</div>
              ))}
              {Array.from({ length: firstDow }, (_, i) => (
                <div key={`pad-${i}`} className="mfb-cal-pad" />
              ))}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const day = i + 1;
                const dKey = `${monthPrefix}-${String(day).padStart(2, '0')}`;
                const info = calDayData[day];
                const isSel = selectedDay === dKey;
                return (
                  <button
                    key={day}
                    type="button"
                    className={`mfb-cal-day ${info ? (info.pnl >= 0 ? 'win' : 'loss') : ''} ${isSel ? 'sel' : ''}`}
                    onClick={() => setSelectedDay(info ? dKey : null)}
                  >
                    <span className="mfb-cal-num">{day}</span>
                    {info && (
                      <>
                        <strong className={info.pnl >= 0 ? 'pos' : 'neg'}>
                          {effectiveHideMoney ? `${info.wins}/${info.trades}W` : fmtMoney(info.pnl, currency, false, true)}
                        </strong>
                        <small>{info.trades} ไม้</small>
                      </>
                    )}
                  </button>
                );
              })}
            </div>

            {selectedDay && selectedDayTrades.length > 0 && (
              <div className="mfb-day-drill">
                <div className="mfb-section-head">
                  <strong>รายละเอียดออเดอร์วันที่ {selectedDay} ({selectedDayTrades.length} รายการ)</strong>
                  <button type="button" className="mfb-icon-btn" onClick={() => setSelectedDay(null)}><X size={15} /></button>
                </div>
                <div className="mfb-table-wrap">
                  <table className="mfb-table">
                    <thead>
                      <tr><th>เวลาปิด</th><th>คู่</th><th>ฝั่ง</th><th>Lots</th><th>เข้า → ออก</th><th>Pips</th><th>Net PnL</th><th>Setup</th></tr>
                    </thead>
                    <tbody>
                      {selectedDayTrades.map((t, idx) => (
                        <tr key={t.id || idx}>
                          <td className="mono">{String(t.closed_at).slice(11, 19)}</td>
                          <td><strong>{t.symbol}</strong></td>
                          <td><span className={`mfb-side ${t.side === 'BUY' ? 'buy' : 'sell'}`}>{t.side}</span></td>
                          <td className="mono">{t.lots}</td>
                          <td className="mono">{t.entry_price} → {t.exit_price}</td>
                          <td className="mono">{t.pips || 0}</td>
                          <td className={`mono ${t.pnl >= 0 ? 'pos' : 'neg'}`}><strong>{fmtMoney(t.pnl, currency, effectiveHideMoney, true)}</strong></td>
                          <td>{t.setup_tag}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Hourly (ICT) + Weekday + Duration Analytics */}
          <div className="mfb-2col">
            <div className="mfb-card">
              <h3>ผลลัพธ์ตามชั่วโมงเทรด (เวลาไทย 00:00–23:00 น.)</h3>
              <p className="mfb-muted" style={{ marginBottom: 12 }}>ตรวจหาชั่วโมงทำเงินและชั่วโมงที่มักโดนหลอก (Stop Hunt)</p>
              <div className="mfb-bars-24">
                {metrics.byHourIct.map((h) => {
                  const pct = Math.min(100, (Math.abs(h.pnl) / maxAbsHour) * 100);
                  return (
                    <div key={h.key} className="mfb-bar-col" title={`${h.label} น. · ${h.trades} ไม้ · Win ${h.winRate}% · ${fmtMoney(h.pnl, currency, effectiveHideMoney, true)}`}>
                      <div className="mfb-bar-track">
                        <div
                          className={`mfb-bar-fill ${h.pnl >= 0 ? 'pos' : 'neg'}`}
                          style={{ height: `${h.trades > 0 ? Math.max(8, pct) : 0}%` }}
                        />
                      </div>
                      <span>{h.key}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mfb-card">
              <h3>ผลลัพธ์ตามวันในสัปดาห์ &amp; เซสชันตลาด</h3>
              <div className="mfb-wd-list">
                {metrics.byWeekday.map((d) => (
                  <div key={d.key} className="mfb-wd-row">
                    <span className="mfb-wd-name">{d.label}</span>
                    <div className="mfb-wd-bar-bg">
                      <div
                        className={`mfb-wd-bar ${d.pnl >= 0 ? 'pos' : 'neg'}`}
                        style={{ width: `${d.trades > 0 ? Math.max(4, (Math.abs(d.pnl) / maxAbsWd) * 100) : 0}%` }}
                      />
                    </div>
                    <span className="mfb-wd-meta">{d.trades} ไม้ ({d.winRate}%)</span>
                    <strong className={`mono ${d.pnl >= 0 ? 'pos' : 'neg'}`}>
                      {effectiveHideMoney ? `${d.pips >= 0 ? '+' : ''}${d.pips}p` : fmtMoney(d.pnl, currency, false, true)}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mfb-2col">
            <div className="mfb-card">
              <h3>วิเคราะห์ตามระยะเวลาถือออเดอร์ (Holding Duration)</h3>
              <p className="mfb-muted" style={{ marginBottom: 10 }}>เช็กว่าคุณปิดไม้กำไรเร็วเกินไปแต่ทนถือไม้ขาดทุนนานเกินไปหรือไม่</p>
              <div className="mfb-table-wrap">
                <table className="mfb-table">
                  <thead>
                    <tr><th>ช่วงเวลาถือ</th><th>จำนวนไม้</th><th>Win Rate</th><th>Profit Factor</th><th>Net PnL</th></tr>
                  </thead>
                  <tbody>
                    {metrics.byDuration.map((b) => (
                      <tr key={b.key}>
                        <td><strong>{b.label}</strong></td>
                        <td className="mono">{b.trades}</td>
                        <td className="mono">{b.winRate}%</td>
                        <td className="mono">{b.profitFactor.toFixed(2)}</td>
                        <td className={`mono ${b.pnl >= 0 ? 'pos' : 'neg'}`}>
                          <strong>{effectiveHideMoney ? `${b.pips} pips` : fmtMoney(b.pnl, currency, false, true)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mfb-card">
              <h3>แยกตามเซสชันตลาด (Asia / London / NY)</h3>
              <div className="mfb-table-wrap">
                <table className="mfb-table">
                  <thead>
                    <tr><th>เซสชัน</th><th>จำนวนไม้</th><th>Win Rate</th><th>Pips</th><th>Net PnL</th></tr>
                  </thead>
                  <tbody>
                    {metrics.bySession.length > 0 ? (
                      metrics.bySession.map((s) => (
                        <tr key={s.key}>
                          <td><strong>{s.label}</strong></td>
                          <td className="mono">{s.trades}</td>
                          <td className="mono">{s.winRate}%</td>
                          <td className="mono">{s.pips >= 0 ? '+' : ''}{s.pips}</td>
                          <td className={`mono ${s.pnl >= 0 ? 'pos' : 'neg'}`}>
                            <strong>{fmtMoney(s.pnl, currency, effectiveHideMoney, true)}</strong>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr><td colSpan={5} className="mfb-empty">ยังไม่มีข้อมูลเซสชัน</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 4: SYMBOL BREAKDOWN + 1,000-RUN MONTE CARLO STRESS TEST
         ==================================================================== */}
      {subTab === 'symbols' && (
        <div className="mfb-stack">
          <div className="mfb-card">
            <h3>เจาะลึกผลงานรายคู่เทรด (Per-Symbol Breakdown)</h3>
            <div className="mfb-table-wrap" style={{ marginTop: 10 }}>
              <table className="mfb-table">
                <thead>
                  <tr>
                    <th>Symbol</th>
                    <th>ไม้ทั้งหมด</th>
                    <th>Win Rate</th>
                    <th>Long (W/T)</th>
                    <th>Short (W/T)</th>
                    <th>Lots รวม</th>
                    <th>Pips</th>
                    <th>PF</th>
                    <th>ถือเฉลี่ย</th>
                    <th>Comm+Swap</th>
                    <th>Net PnL</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.bySymbol.length > 0 ? (
                    metrics.bySymbol.map((s) => (
                      <tr key={s.key}>
                        <td><strong>{s.label}</strong></td>
                        <td className="mono">{s.trades}</td>
                        <td className="mono">{s.winRate}%</td>
                        <td className="mono">{s.longWins}/{s.longs}</td>
                        <td className="mono">{s.shortWins}/{s.shorts}</td>
                        <td className="mono">{s.lots.toFixed(2)}</td>
                        <td className={`mono ${s.pips >= 0 ? 'pos' : 'neg'}`}>{s.pips >= 0 ? '+' : ''}{s.pips}</td>
                        <td className="mono">{s.profitFactor.toFixed(2)}</td>
                        <td className="mono">{formatDuration(s.avgDurationSec)}</td>
                        <td className="mono">{fmtMoney(s.commission + s.swap, currency, effectiveHideMoney)}</td>
                        <td className={`mono ${s.pnl >= 0 ? 'pos' : 'neg'}`}>
                          <strong>{fmtMoney(s.pnl, currency, effectiveHideMoney, true)}</strong>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr><td colSpan={11} className="mfb-empty">ยังไม่มีข้อมูลคู่เทรด</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 1,000-Run Bootstrap Monte Carlo Stress Simulator */}
          <div className="mfb-card">
            <div className="mfb-section-head">
              <div>
                <h3><Sparkles size={16} style={{ verticalAlign: -3 }} /> Monte Carlo Stress Test (จำลอง 1,000 เส้นทางอนาคตจากฝีมือจริงของคุณ)</h3>
                <p className="mfb-muted">สุ่มเรียงลำดับผลเทรดจริงของคุณใหม่ 1,000 รอบ เพื่อประเมินความเสี่ยงแตกพอร์ตและโอกาสผ่านกฎ Drawdown กองทุน</p>
              </div>
              <div className="mfb-mc-controls">
                <label>
                  ตัวคูณขนาด Lot: <strong>{mcRiskMult.toFixed(1)}x</strong>
                  <input type="range" min="0.5" max="2.5" step="0.1" value={mcRiskMult} onChange={(e) => setMcRiskMult(Number(e.target.value))} />
                </label>
                <label>
                  จำลองล่วงหน้า: <strong>{mcHorizon} ไม้</strong>
                  <input type="range" min="30" max="250" step="10" value={mcHorizon} onChange={(e) => setMcHorizon(Number(e.target.value))} />
                </label>
              </div>
            </div>

            {monteCarlo ? (
              <>
                <div className="mfb-kpi-grid-4" style={{ marginTop: 12 }}>
                  <div className="mfb-kpi-card">
                    <div className="mfb-kpi-label">โอกาสจบกำไร ({mcHorizon} ไม้)</div>
                    <div className={`mfb-kpi-val ${monteCarlo.probProfitPct >= 60 ? 'pos' : 'neg'}`}>{monteCarlo.probProfitPct}%</div>
                    <div className="mfb-kpi-sub">จาก 1,000 เส้นทางจำลอง</div>
                  </div>
                  <div className="mfb-kpi-card">
                    <div className="mfb-kpi-label">พอร์ตคาดการณ์ (MEDIAN)</div>
                    <div className="mfb-kpi-val">{fmtMoney(monteCarlo.medianEndBalance, currency, effectiveHideMoney)}</div>
                    <div className="mfb-kpi-sub">P10–P90: {fmtMoney(monteCarlo.p10[mcHorizon], currency, effectiveHideMoney)} – {fmtMoney(monteCarlo.p90[mcHorizon], currency, effectiveHideMoney)}</div>
                  </div>
                  <div className="mfb-kpi-card">
                    <div className="mfb-kpi-label">โอกาสชน DD 5% / 10%</div>
                    <div className={`mfb-kpi-val ${monteCarlo.probHitDd10Pct > 25 ? 'neg' : ''}`}>
                      {monteCarlo.probHitDd5Pct}% / {monteCarlo.probHitDd10Pct}%
                    </div>
                    <div className="mfb-kpi-sub">เกณฑ์มาตรฐาน Prop Firm</div>
                  </div>
                  <div className="mfb-kpi-card">
                    <div className="mfb-kpi-label">MAX DD เฉลี่ย / กรณีเลวร้าย (95%)</div>
                    <div className="mfb-kpi-val neg">-{monteCarlo.medianMaxDdPct.toFixed(1)}% / -{monteCarlo.worstMaxDdPct.toFixed(1)}%</div>
                    <div className="mfb-kpi-sub">แนะนำ Half-Kelly: {metrics.kellyHalfPct.toFixed(2)}%/ไม้</div>
                  </div>
                </div>

                {/* SVG Fan Chart (P10 / P25 / Median / P75 / P90) */}
                <div className="mfb-mc-svg-wrap">
                  {(() => {
                    const allV = [...monteCarlo.p10, ...monteCarlo.p90];
                    const minV = Math.min(...allV) * 0.98;
                    const maxV = Math.max(...allV) * 1.02;
                    const span = Math.max(1, maxV - minV);
                    const toPts = (arr: number[]) =>
                      arr
                        .map((v, i) => {
                          const x = 24 + (i / mcHorizon) * 752;
                          const y = 210 - ((v - minV) / span) * 185;
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ');
                    const area90 = `${toPts(monteCarlo.p90)} ${[...monteCarlo.p10]
                      .reverse()
                      .map((v, i) => {
                        const x = 24 + ((mcHorizon - i) / mcHorizon) * 752;
                        const y = 210 - ((v - minV) / span) * 185;
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ')}`;
                    return (
                      <svg viewBox="0 0 800 230" className="mfb-mc-svg" role="img" aria-label="กราฟจำลอง Monte Carlo">
                        <polygon points={area90} fill="rgba(154,111,16,0.12)" />
                        <polyline points={toPts(monteCarlo.p90)} fill="none" stroke="#16a374" strokeWidth="1.5" strokeDasharray="4 4" />
                        <polyline points={toPts(monteCarlo.median)} fill="none" stroke="#d4a843" strokeWidth="3" />
                        <polyline points={toPts(monteCarlo.p10)} fill="none" stroke="#e05252" strokeWidth="1.5" strokeDasharray="4 4" />
                      </svg>
                    );
                  })()}
                  <div className="mfb-mc-legend">
                    <span><i style={{ background: '#16a374' }} /> P90 (กรณีตลาดเข้าทาง)</span>
                    <span><i style={{ background: '#d4a843' }} /> Median (ค่ากลางคาดหวัง)</span>
                    <span><i style={{ background: '#e05252' }} /> P10 (กรณีเจอชุดแพ้ติดกัน)</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="mfb-empty">ต้องมีประวัติอย่างน้อย 5 ออเดอร์เพื่อรันการจำลอง Monte Carlo Stress Test</div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 5: TLAB DISCIPLINE, COST OF MISTAKES & RISK FIREWALL
         ==================================================================== */}
      {subTab === 'discipline' && (
        <div className="mfb-stack">
          <div className="mfb-2col">
            <div className="mfb-card">
              <h3>วินัยตามแผน vs ออเดอร์นอกแผน (TLaB Edge Audit)</h3>
              <p className="mfb-muted" style={{ marginBottom: 14 }}>แยกให้เห็นชัดว่าเงินหายไปเพราะระบบ หรือเพราะหลุดวินัย</p>
              <div className="mfb-discipline-compare">
                <div className="mfb-disc-box good">
                  <div className="mfb-kpi-label"><TrendingUp size={13} /> ทำตามแผน ({metrics.planFollowedCount} ไม้)</div>
                  <div className={`mfb-kpi-val ${metrics.onPlanPnl >= 0 ? 'pos' : 'neg'}`}>
                    {fmtMoney(metrics.onPlanPnl, currency, effectiveHideMoney, true)}
                  </div>
                </div>
                <div className="mfb-disc-box bad">
                  <div className="mfb-kpi-label"><TrendingDown size={13} /> นอกแผน ({metrics.totalTrades - metrics.planFollowedCount} ไม้)</div>
                  <div className={`mfb-kpi-val ${metrics.offPlanPnl >= 0 ? 'pos' : 'neg'}`}>
                    {fmtMoney(metrics.offPlanPnl, currency, effectiveHideMoney, true)}
                  </div>
                </div>
              </div>

              <h4 style={{ marginTop: 18, marginBottom: 8 }}>ต้นทุนความผิดพลาด (Cost of Mistakes)</h4>
              {metrics.byMistake.length > 0 ? (
                <div className="mfb-table-wrap">
                  <table className="mfb-table">
                    <thead><tr><th>พฤติกรรมที่พลาด</th><th>จำนวนครั้ง</th><th>ผลกระทบสุทธิ</th></tr></thead>
                    <tbody>
                      {metrics.byMistake.map((m) => (
                        <tr key={m.tag}>
                          <td>{m.tag}</td>
                          <td className="mono">{m.count}</td>
                          <td className={`mono ${m.cost >= 0 ? 'pos' : 'neg'}`}><strong>{fmtMoney(m.cost, currency, effectiveHideMoney, true)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mfb-empty">ยอดเยี่ยม! ยังไม่พบรายการหลุดวินัย (คุณสามารถคลิกแท็กโน้ต/ข้อผิดพลาดในแท็บ "ประวัติออเดอร์" ได้ทุกไม้)</div>
              )}
            </div>

            <div className="mfb-card">
              <h3>อารมณ์ก่อนเข้าเทรด &amp; Risk Firewall</h3>
              {metrics.byEmotion.length > 0 ? (
                <div className="mfb-table-wrap" style={{ marginBottom: 18 }}>
                  <table className="mfb-table">
                    <thead><tr><th>สภาวะอารมณ์</th><th>จำนวนไม้</th><th>Win Rate</th><th>Net PnL</th></tr></thead>
                    <tbody>
                      {metrics.byEmotion.map((em) => (
                        <tr key={em.tag}>
                          <td>{em.tag}</td>
                          <td className="mono">{em.count}</td>
                          <td className="mono">{em.winRate}%</td>
                          <td className={`mono ${em.pnl >= 0 ? 'pos' : 'neg'}`}><strong>{fmtMoney(em.pnl, currency, effectiveHideMoney, true)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mfb-empty" style={{ marginBottom: 18 }}>ยังไม่มีการติดแท็กอารมณ์ — กดปุ่มแก้ไขท้ายแถวใน "ประวัติออเดอร์" เพื่อติดแท็กอารมณ์รายไม้</div>
              )}

              {!isPublicMode && (
                <div className="mfb-fw-box">
                  <h4>ตั้งค่า Risk Firewall (เชื่อมเครื่องคำนวณ Lot อัตโนมัติ)</h4>
                  <div className="mfb-form-grid" style={{ marginTop: 10 }}>
                    <label className="mfb-field">
                      <span>ทุนพอร์ตอ้างอิง ($)</span>
                      <input type="number" min="100" step="100" value={customBal} onChange={(e) => setCustomBal(e.target.value)} />
                    </label>
                    <label className="mfb-field">
                      <span>ความเสี่ยงสูงสุดต่อไม้ (%)</span>
                      <input type="number" min="0.1" max="10" step="0.1" value={customRisk} onChange={(e) => setCustomRisk(e.target.value)} />
                    </label>
                  </div>
                  <button type="button" className="v12-btn-primary" style={{ marginTop: 10 }} onClick={saveCustomFirewall}>
                    บันทึก Risk Firewall
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 6: FULL SEARCHABLE TRADE LEDGER + INLINE JOURNAL META EDITOR
         ==================================================================== */}
      {subTab === 'history' && (
        <div className="mfb-card">
          <div className="mfb-section-head">
            <h3>ประวัติออเดอร์ทั้งหมด ({filteredLedger.length} จาก {activeTrades.length})</h3>
            <div className="mfb-filter-bar">
              <input
                type="search"
                className="mfb-search"
                placeholder="ค้นหา Ticket, Symbol, Setup, โน้ต..."
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
              />
              <select className="mfb-select" value={filterSym} onChange={(e) => setFilterSym(e.target.value)}>
                <option value="ALL">ทุกคู่เทรด</option>
                {metrics.bySymbol.map((s) => (
                  <option key={s.key} value={s.key}>{s.label}</option>
                ))}
              </select>
              <select className="mfb-select" value={filterSide} onChange={(e) => setFilterSide(e.target.value as any)}>
                <option value="ALL">BUY + SELL</option>
                <option value="BUY">BUY</option>
                <option value="SELL">SELL</option>
              </select>
              <select className="mfb-select" value={filterOutcome} onChange={(e) => setFilterOutcome(e.target.value as any)}>
                <option value="ALL">ทุกผลลัพธ์</option>
                <option value="WIN">เฉพาะไม้ชนะ</option>
                <option value="LOSS">เฉพาะไม้แพ้</option>
              </select>
              <button type="button" className="v12-btn-ghost" onClick={exportCsv}>
                <Download size={13} /> CSV
              </button>
            </div>
          </div>

          <div className="mfb-table-wrap" style={{ marginTop: 12 }}>
            <table className="mfb-table">
              <thead>
                <tr>
                  <th>เวลาปิด</th>
                  <th>คู่เทรด</th>
                  <th>ฝั่ง</th>
                  <th>Lots</th>
                  <th>เข้า → ออก</th>
                  <th>Pips</th>
                  <th>ถือครอง</th>
                  <th>Net PnL</th>
                  <th>R</th>
                  <th>วินัย / Setup</th>
                  {!isPublicMode && <th>จัดการ</th>}
                </tr>
              </thead>
              <tbody>
                {filteredLedger.length > 0 ? (
                  filteredLedger.slice(0, 300).map((t, idx) => (
                    <tr key={t.id || `${t.ticket}-${idx}`}>
                      <td className="mono">{String(t.closed_at).slice(0, 16).replace('T', ' ')}</td>
                      <td><strong>{t.symbol}</strong></td>
                      <td><span className={`mfb-side ${t.side === 'BUY' ? 'buy' : 'sell'}`}>{t.side}</span></td>
                      <td className="mono">{t.lots}</td>
                      <td className="mono">{t.entry_price} → {t.exit_price}</td>
                      <td className={`mono ${(t.pips || 0) >= 0 ? 'pos' : 'neg'}`}>{(t.pips || 0) >= 0 ? '+' : ''}{t.pips || 0}</td>
                      <td className="mono">{t.duration_sec ? formatDuration(t.duration_sec) : '—'}</td>
                      <td className={`mono ${t.pnl >= 0 ? 'pos' : 'neg'}`}>
                        <strong>{fmtMoney(t.pnl, currency, effectiveHideMoney, true)}</strong>
                      </td>
                      <td className="mono">{t.r_multiple ? `${t.r_multiple > 0 ? '+' : ''}${t.r_multiple}R` : '—'}</td>
                      <td>
                        <span className={`mfb-plan-pill ${t.followed_plan ? 'ok' : 'off'}`}>
                          {t.followed_plan ? 'ตามแผน' : 'นอกแผน'}
                        </span>{' '}
                        <span className="mfb-muted" style={{ fontSize: 11.5 }}>{t.setup_tag}</span>
                      </td>
                      {!isPublicMode && (
                        <td>
                          <div className="mfb-row-acts">
                            {t.id && user && (
                              <button type="button" className="mfb-icon-btn" title="รีวิว / ติดแท็กวินัยและโน้ต" onClick={() => setEditingTrade({ ...t })}>
                                <Edit3 size={13} />
                              </button>
                            )}
                            {t.id && t.source !== 'mt5_investor' && (
                              <button type="button" className="mfb-icon-btn danger" title="ลบรายการ" onClick={() => handleDeleteTrade(t.id!)}>
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={11} className="mfb-empty">ไม่พบประวัติออเดอร์ตามเงื่อนไขที่เลือก</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 7: CONNECTED MT5 ACCOUNTS & VERIFIED PUBLIC SHARE LINK
         ==================================================================== */}
      {subTab === 'accounts' && !isPublicMode && (
        <div className="mfb-stack">
          <div className="mfb-card">
            <div className="mfb-section-head">
              <div>
                <h3>บัญชี MT5 ที่เชื่อมต่อไว้ ({connections.length}/5 บัญชี)</h3>
                <p className="mfb-muted">รหัส Investor Password ถูกเข้ารหัส AES-256-GCM และตรวจสอบสิทธิ์ Read-Only ทุกครั้งที่ซิงก์</p>
              </div>
              <button
                type="button"
                className="v12-btn-primary"
                onClick={() => (user ? setShowConnectModal(true) : openAuthModal('login'))}
              >
                <KeyRound size={14} /> + เพิ่มบัญชี MT5
              </button>
            </div>

            {connections.length > 0 ? (
              <div className="mfb-conn-list">
                {connections.map((c) => {
                  const shareUrl = c.share_slug ? `${window.location.origin}/?p=journal&share=${c.share_slug}` : '';
                  const latestJob = jobs.find((j) => j.connection_id === c.id);
                  return (
                    <div key={c.id} className="mfb-conn-card">
                      <div className="mfb-conn-top">
                        <div>
                          <div className="mfb-conn-title">
                            <strong>{c.account_label}</strong>
                            <span className={`mfb-badge ${c.account_type === 'real' ? 'real' : 'demo'}`}>{c.account_type.toUpperCase()}</span>
                            {c.is_readonly_verified && (
                              <span className="mfb-badge verified"><ShieldCheck size={12} /> Read-Only Verified</span>
                            )}
                            <span className={`mfb-status-pill ${c.status}`}>{c.status}</span>
                          </div>
                          <div className="mfb-muted" style={{ fontSize: 12.5, marginTop: 4 }}>
                            {c.broker_name || 'MT5 Broker'} · Server: <code>{c.server_name}</code> · Login: <code>{c.login_masked}</code> · อัปเดต: {relTimeTh(c.last_synced_at)}
                          </div>
                          {c.status_message && <div className="mfb-conn-msg">{c.status_message}</div>}
                          {latestJob && latestJob.status === 'running' && (
                            <div className="mfb-conn-msg">กำลังซิงก์ ({latestJob.progress_pct}%)...</div>
                          )}
                        </div>

                        <div className="mfb-quick-btns">
                          <select
                            className="mfb-select"
                            value={c.sync_interval_min}
                            onChange={(e) => handleUpdateConnSetting(c.id, { sync_interval_min: Number(e.target.value) })}
                            title="ความถี่ซิงก์อัตโนมัติ"
                          >
                            <option value={5}>ซิงก์ทุก 5 น.</option>
                            <option value={15}>ซิงก์ทุก 15 น.</option>
                            <option value={60}>ซิงก์ทุก 1 ชม.</option>
                            <option value={240}>ซิงก์ทุก 4 ชม.</option>
                          </select>
                          <button type="button" className="v12-btn-ghost" disabled={syncingId === c.id} onClick={() => handleSyncNow(c.id)}>
                            <RefreshCw size={13} className={syncingId === c.id ? 'mfb-spin' : ''} /> ซิงก์ทันที
                          </button>
                          <button type="button" className="v12-btn-ghost danger-btn" onClick={() => handleDisconnect(c, false)}>
                            <Trash2 size={13} /> ลบรหัสผ่าน &amp; ตัดการเชื่อมต่อ
                          </button>
                        </div>
                      </div>

                      {/* Myfxbook-Style Verified Public Share Settings */}
                      <div className="mfb-share-panel">
                        <div className="mfb-share-head">
                          <label className="mfb-toggle-inline">
                            <input
                              type="checkbox"
                              checked={c.share_enabled}
                              onChange={(e) => handleUpdateConnSetting(c.id, { share_enabled: e.target.checked })}
                            />
                            <strong><Globe size={14} style={{ verticalAlign: -2 }} /> เปิดลิงก์แชร์พอร์ต Verified (แบบ Myfxbook)</strong>
                          </label>
                          {c.share_enabled && shareUrl && (
                            <button
                              type="button"
                              className="v12-btn-ghost"
                              onClick={() => {
                                navigator.clipboard.writeText(shareUrl);
                                setCopiedSlug(c.id);
                                window.setTimeout(() => setCopiedSlug(null), 2200);
                              }}
                            >
                              {copiedSlug === c.id ? <Check size={13} /> : <Copy size={13} />}
                              {copiedSlug === c.id ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์แชร์'}
                            </button>
                          )}
                        </div>

                        {c.share_enabled && (
                          <div className="mfb-share-opts">
                            <div className="mfb-share-url"><code>{shareUrl}</code></div>
                            <div className="mfb-privacy-checks">
                              <label>
                                <input type="checkbox" checked={c.share_hide_money} onChange={(e) => handleUpdateConnSetting(c.id, { share_hide_money: e.target.checked })} />
                                ซ่อนยอดเงิน ($) แสดงเฉพาะ % และ Pips
                              </label>
                              <label>
                                <input type="checkbox" checked={c.share_hide_lots} onChange={(e) => handleUpdateConnSetting(c.id, { share_hide_lots: e.target.checked })} />
                                ซ่อนขนาด Lot
                              </label>
                              <label>
                                <input type="checkbox" checked={c.share_hide_open} onChange={(e) => handleUpdateConnSetting(c.id, { share_hide_open: e.target.checked })} />
                                ซ่อนออเดอร์ที่เปิดอยู่
                              </label>
                              <label>
                                <input type="checkbox" checked={c.share_hide_history} onChange={(e) => handleUpdateConnSetting(c.id, { share_hide_history: e.target.checked })} />
                                ซ่อนตารางประวัติรายไม้
                              </label>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mfb-empty" style={{ marginTop: 14 }}>
                <Lock size={18} style={{ marginBottom: 6, opacity: 0.7 }} />
                <div>ยังไม่ได้เชื่อมต่อบัญชี MT5 — กดปุ่ม <strong>"+ เพิ่มบัญชี MT5"</strong> แล้วกรอกเลขบัญชี + Investor Password เพื่อดึงพอร์ตอัตโนมัติได้เลยครับ</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Inline Trade Meta / Discipline Editor Modal */}
      {editingTrade && (
        <div className="mfb-modal-backdrop" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveTradeMeta} className="mfb-modal" style={{ maxWidth: 540 }}>
            <div className="mfb-modal-head">
              <div>
                <div className="v12-eyebrow">TRADE REVIEW · #{editingTrade.ticket || editingTrade.id}</div>
                <h2>รีวิววินัยและบันทึกบทเรียน ({editingTrade.symbol} {editingTrade.side})</h2>
              </div>
              <button type="button" className="mfb-icon-btn" onClick={() => setEditingTrade(null)}><X size={18} /></button>
            </div>
            <div className="mfb-form" style={{ marginTop: 12 }}>
              <div className="mfb-form-grid">
                <label className="mfb-field">
                  <span>Setup / กลยุทธ์</span>
                  <select value={editingTrade.setup_tag} onChange={(e) => setEditingTrade({ ...editingTrade, setup_tag: e.target.value })}>
                    {SETUPS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
                <label className="mfb-field">
                  <span>Risk ตั้งต้นของไม้นี้ ($)</span>
                  <input type="number" step="1" min="0" value={editingTrade.risk_usd || 0} onChange={(e) => setEditingTrade({ ...editingTrade, risk_usd: Number(e.target.value) })} />
                </label>
                <label className="mfb-field">
                  <span>อารมณ์ก่อนเข้า</span>
                  <select value={editingTrade.emotion_pre || ''} onChange={(e) => setEditingTrade({ ...editingTrade, emotion_pre: e.target.value })}>
                    <option value="">— ไม่ระบุ —</option>
                    {EMOTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
                <label className="mfb-field">
                  <span>ข้อผิดพลาด (ถ้ามี)</span>
                  <select value={editingTrade.mistake_tag || ''} onChange={(e) => setEditingTrade({ ...editingTrade, mistake_tag: e.target.value })}>
                    {MISTAKES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
              </div>
              <label className="mfb-toggle-inline" style={{ margin: '6px 0' }}>
                <input
                  type="checkbox"
                  checked={Boolean(editingTrade.followed_plan)}
                  onChange={(e) => setEditingTrade({ ...editingTrade, followed_plan: e.target.checked })}
                />
                <span>ไม้นี้เข้าและออกตามแผนที่วางไว้ 100%</span>
              </label>
              <label className="mfb-field">
                <span>บันทึกบทเรียน</span>
                <textarea rows={3} value={editingTrade.notes || ''} onChange={(e) => setEditingTrade({ ...editingTrade, notes: e.target.value })} placeholder="จดจุดที่ทำได้ดีหรือจุดที่ต้องปรับในรอบหน้า..." />
              </label>
              <div className="mfb-modal-actions">
                <button type="button" className="v12-btn-ghost" onClick={() => setEditingTrade(null)}>ยกเลิก</button>
                <button type="submit" className="v12-btn-primary"><CheckCircle2 size={14} /> บันทึกรีวิว</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Secure MT5 Investor Password Connect Modal */}
      <Mt5ConnectModal
        open={showConnectModal}
        workerOnline={workerOnline}
        onClose={() => setShowConnectModal(false)}
        onSynced={loadAll}
      />
    </div>
  );
};
