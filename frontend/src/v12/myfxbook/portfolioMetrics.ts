// Pure Institutional Portfolio & Myfxbook-Grade Analytics Engine
// 100% deterministic math from real synced MT5 trades, snapshots, or imported journal trades.

export interface Mt5Connection {
  id: string;
  user_id?: string;
  account_label: string;
  broker_name: string;
  server_name: string;
  login_number?: number;
  login_masked: string;
  account_type: 'real' | 'demo' | 'contest' | 'unknown';
  currency: string;
  leverage: number;
  balance: number;
  equity: number;
  floating_pnl: number;
  margin: number;
  margin_free: number;
  margin_level: number;
  initial_deposit: number;
  total_deposits: number;
  total_withdrawals: number;
  net_profit: number;
  gain_pct: number;
  abs_gain_pct: number;
  max_drawdown_pct: number;
  profit_factor: number;
  sharpe_ratio: number;
  total_trades: number;
  win_rate: number;
  is_readonly_verified: boolean;
  status: 'pending' | 'syncing' | 'connected' | 'error' | 'disconnected';
  status_message: string;
  days_back: number;
  sync_interval_min: number;
  last_synced_at: string | null;
  share_slug: string | null;
  share_enabled: boolean;
  share_hide_money: boolean;
  share_hide_lots: boolean;
  share_hide_open: boolean;
  share_hide_history: boolean;
}

export interface Mt5SyncJob {
  id: number;
  connection_id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  stage: string;
  progress_pct: number;
  trades_synced: number;
  positions_synced: number;
  error_message: string;
  created_at: string;
  finished_at: string | null;
}

export interface Mt5OpenPosition {
  id?: number;
  connection_id?: string;
  ticket: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  lots: number | null;
  open_price: number;
  current_price: number;
  sl_price?: number;
  tp_price?: number;
  swap?: number;
  profit: number | null;
  opened_at: string;
  comment?: string;
  magic?: number;
}

export interface Mt5EquitySnapshot {
  connection_id?: string;
  snap_date: string;
  balance: number | null;
  equity: number | null;
  net_deposit?: number;
  daily_pnl: number | null;
  cum_gain_pct: number;
  drawdown_pct: number;
  trades_count: number;
}

export interface JournalTradeRow {
  id?: number;
  connection_id?: string | null;
  ticket?: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  lots: number;
  entry_price: number;
  exit_price: number;
  sl_price?: number;
  tp_price?: number;
  pnl: number;
  commission?: number;
  swap?: number;
  pips?: number;
  r_multiple: number;
  risk_usd: number;
  duration_sec?: number;
  magic?: number;
  comment?: string;
  session: string;
  setup_tag: string;
  followed_plan: boolean | number;
  notes: string;
  emotion_pre?: string;
  emotion_post?: string;
  mistake_tag?: string;
  source?: string;
  opened_at?: string | null;
  closed_at: string;
}

export interface MonthlyReturnCell {
  month: number; // 0-11
  pnl: number;
  gainPct: number;
  trades: number;
  wins: number;
}

export interface MonthlyReturnYear {
  year: number;
  months: (MonthlyReturnCell | null)[]; // 12 slots
  ytdPnl: number;
  ytdGainPct: number;
  ytdTrades: number;
}

export interface BucketStat {
  key: string;
  label: string;
  trades: number;
  wins: number;
  winRate: number;
  pnl: number;
  pips: number;
  profitFactor: number;
  avgDurationSec: number;
}

export interface SymbolStat extends BucketStat {
  longs: number;
  longWins: number;
  shorts: number;
  shortWins: number;
  lots: number;
  commission: number;
  swap: number;
}

export interface EquityPoint {
  date: string;
  timeSec: number;
  balance: number;
  equity: number;
  profit: number;
  gainPct: number;
  drawdownPct: number;
  cumR: number;
  dailyPnl: number;
  trades: number;
}

export interface MyfxbookMetrics {
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number;
  longs: number;
  longWins: number;
  longWinRate: number;
  shorts: number;
  shortWins: number;
  shortWinRate: number;
  netProfit: number;
  grossProfit: number;
  grossLoss: number;
  totalCommission: number;
  totalSwap: number;
  totalPips: number;
  totalLots: number;
  avgWin: number;
  avgLoss: number;
  avgWinPips: number;
  avgLossPips: number;
  payoffRatio: number;
  profitFactor: number;
  expectancyUsd: number;
  expectancyPips: number;
  expectancyR: number;
  bestTradeUsd: number;
  bestTradePips: number;
  bestTradeDate: string;
  worstTradeUsd: number;
  worstTradePips: number;
  worstTradeDate: string;
  maxConsecWins: number;
  maxConsecWinsUsd: number;
  maxConsecLosses: number;
  maxConsecLossesUsd: number;
  avgDurationSec: number;
  avgWinDurationSec: number;
  avgLossDurationSec: number;
  startingBalance: number;
  currentBalance: number;
  currentEquity: number;
  floatingPnl: number;
  totalDeposits: number;
  totalWithdrawals: number;
  gainPct: number;
  absGainPct: number;
  dailyAvgPct: number;
  monthlyAvgPct: number;
  maxDrawdownUsd: number;
  maxDrawdownPct: number;
  currentDrawdownPct: number;
  recoveryFactor: number;
  stdDevUsd: number;
  sharpeRatio: number;
  sortinoRatio: number;
  ahprPct: number;
  ghprPct: number;
  zScore: number;
  zScoreConfidencePct: number;
  zScoreLabel: string;
  riskOfRuin20Pct: number;
  kellyHalfPct: number;
  planFollowedCount: number;
  planCompliancePct: number;
  onPlanPnl: number;
  offPlanPnl: number;
  equitySeries: EquityPoint[];
  monthlyMatrix: MonthlyReturnYear[];
  dailyCalendar: Record<string, { pnl: number; trades: number; wins: number }>;
  bySymbol: SymbolStat[];
  byHourIct: BucketStat[];
  byWeekday: BucketStat[];
  bySession: BucketStat[];
  byDuration: BucketStat[];
  byMistake: { tag: string; count: number; cost: number }[];
  byEmotion: { tag: string; count: number; wins: number; winRate: number; pnl: number }[];
}

export interface MonteCarloResult {
  runs: number;
  horizon: number;
  p10: number[];
  p25: number[];
  median: number[];
  p75: number[];
  p90: number[];
  probProfitPct: number;
  probHitDd5Pct: number;
  probHitDd10Pct: number;
  medianEndBalance: number;
  medianMaxDdPct: number;
  worstMaxDdPct: number;
}

const num = (v: unknown, fb = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
};

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s} วิ`;
  if (s < 3600) return `${Math.floor(s / 60)} น.`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h < 24) return m > 0 ? `${h} ชม. ${m} น.` : `${h} ชม.`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh > 0 ? `${d} วัน ${rh} ชม.` : `${d} วัน`;
}

export function estimatePips(symbol: string, side: string, entry: number, exitP: number): number {
  if (entry <= 0 || exitP <= 0) return 0;
  const sym = symbol.toUpperCase();
  const diff = side === 'BUY' ? exitP - entry : entry - exitP;
  if (sym.includes('XAU') || sym.includes('GOLD')) return +(diff * 10).toFixed(1);
  if (sym.includes('XAG') || sym.includes('SILVER')) return +(diff * 100).toFixed(1);
  if (sym.includes('JPY')) return +(diff * 100).toFixed(1);
  if (/(US30|NAS|SPX|US500|USTEC|GER|BTC|ETH)/.test(sym)) return +diff.toFixed(1);
  return +(diff * 10000).toFixed(1);
}

function normalCdfConfidence(zAbs: number): number {
  if (zAbs >= 2.576) return 99;
  if (zAbs >= 1.96) return 95;
  if (zAbs >= 1.645) return 90;
  if (zAbs >= 1.28) return 80;
  if (zAbs >= 0.84) return 60;
  return Math.min(55, Math.round(zAbs * 60));
}

function parseMistake(t: JournalTradeRow): string {
  if (t.mistake_tag && t.mistake_tag.trim()) return t.mistake_tag.trim();
  const m = String(t.notes || '').match(/Mistake:([^\]|]+)/);
  if (m) return m[1].trim();
  return t.followed_plan ? 'ไม่มี (ตามแผน)' : 'นอกแผน / ไล่ราคา';
}

function parseEmotion(t: JournalTradeRow): string {
  if (t.emotion_pre && t.emotion_pre.trim()) return t.emotion_pre.trim();
  const m = String(t.notes || '').match(/Pre:([^\]|]+)/);
  if (m) return m[1].trim();
  return '';
}

export function computeMyfxbookMetrics(
  rawTrades: JournalTradeRow[],
  options: {
    activeConnection?: Mt5Connection | null;
    allConnections?: Mt5Connection[];
    snapshots?: Mt5EquitySnapshot[];
    fallbackBalance?: number;
  } = {},
): MyfxbookMetrics {
  const trades = [...rawTrades]
    .map((t) => {
      const pips = t.pips !== undefined && t.pips !== 0 ? num(t.pips) : estimatePips(t.symbol, t.side, num(t.entry_price), num(t.exit_price));
      const dur =
        num(t.duration_sec) > 0
          ? num(t.duration_sec)
          : t.opened_at && t.closed_at
            ? Math.max(0, Math.round((Date.parse(t.closed_at) - Date.parse(t.opened_at)) / 1000))
            : 0;
      return {
        ...t,
        pnl: num(t.pnl),
        lots: num(t.lots, 0.01),
        commission: num(t.commission),
        swap: num(t.swap),
        pips,
        duration_sec: dur,
        r_multiple: num(t.r_multiple),
        risk_usd: num(t.risk_usd),
        followed_plan: Boolean(t.followed_plan),
      };
    })
    .sort((a, b) => Date.parse(a.closed_at) - Date.parse(b.closed_at));

  const conn = options.activeConnection ?? null;
  const conns = options.allConnections ?? [];
  const snapshots = [...(options.snapshots ?? [])].sort((a, b) => a.snap_date.localeCompare(b.snap_date));

  const totalTrades = trades.length;
  const winTrades = trades.filter((t) => t.pnl > 0);
  const lossTrades = trades.filter((t) => t.pnl < 0);
  const breakeven = totalTrades - winTrades.length - lossTrades.length;

  const wins = winTrades.length;
  const losses = lossTrades.length;
  const winRate = totalTrades > 0 ? +((wins / totalTrades) * 100).toFixed(2) : 0;

  const longTrades = trades.filter((t) => t.side === 'BUY');
  const shortTrades = trades.filter((t) => t.side === 'SELL');
  const longWins = longTrades.filter((t) => t.pnl > 0).length;
  const shortWins = shortTrades.filter((t) => t.pnl > 0).length;
  const longWinRate = longTrades.length > 0 ? +((longWins / longTrades.length) * 100).toFixed(1) : 0;
  const shortWinRate = shortTrades.length > 0 ? +((shortWins / shortTrades.length) * 100).toFixed(1) : 0;

  const grossProfit = +winTrades.reduce((s, t) => s + t.pnl, 0).toFixed(2);
  const grossLoss = +Math.abs(lossTrades.reduce((s, t) => s + t.pnl, 0)).toFixed(2);
  const netProfit = +(grossProfit - grossLoss).toFixed(2);
  const totalCommission = +trades.reduce((s, t) => s + num(t.commission), 0).toFixed(2);
  const totalSwap = +trades.reduce((s, t) => s + num(t.swap), 0).toFixed(2);
  const totalPips = +trades.reduce((s, t) => s + num(t.pips), 0).toFixed(1);
  const totalLots = +trades.reduce((s, t) => s + num(t.lots), 0).toFixed(2);

  const avgWin = wins > 0 ? +(grossProfit / wins).toFixed(2) : 0;
  const avgLoss = losses > 0 ? +(grossLoss / losses).toFixed(2) : 0;
  const avgWinPips = wins > 0 ? +(winTrades.reduce((s, t) => s + num(t.pips), 0) / wins).toFixed(1) : 0;
  const avgLossPips = losses > 0 ? +(Math.abs(lossTrades.reduce((s, t) => s + num(t.pips), 0)) / losses).toFixed(1) : 0;
  const payoffRatio = avgLoss > 0 ? +(avgWin / avgLoss).toFixed(2) : avgWin > 0 ? 9.99 : 0;
  const profitFactor = grossLoss > 0 ? +(grossProfit / grossLoss).toFixed(2) : grossProfit > 0 ? 99.0 : 0;
  const expectancyUsd = totalTrades > 0 ? +(netProfit / totalTrades).toFixed(2) : 0;
  const expectancyPips = totalTrades > 0 ? +(totalPips / totalTrades).toFixed(1) : 0;
  const rKnown = trades.filter((t) => t.r_multiple !== 0);
  const expectancyR = rKnown.length > 0 ? +(rKnown.reduce((s, t) => s + t.r_multiple, 0) / rKnown.length).toFixed(2) : 0;

  let bestTradeUsd = 0;
  let bestTradePips = 0;
  let bestTradeDate = '';
  let worstTradeUsd = 0;
  let worstTradePips = 0;
  let worstTradeDate = '';
  for (const t of trades) {
    if (t.pnl > bestTradeUsd || !bestTradeDate) {
      bestTradeUsd = t.pnl;
      bestTradePips = num(t.pips);
      bestTradeDate = String(t.closed_at).slice(0, 10);
    }
    if (t.pnl < worstTradeUsd || !worstTradeDate) {
      worstTradeUsd = t.pnl;
      worstTradePips = num(t.pips);
      worstTradeDate = String(t.closed_at).slice(0, 10);
    }
  }

  // Consecutive wins/losses & Wald-Wolfowitz Z-Score
  let curW = 0;
  let curWUsd = 0;
  let maxConsecWins = 0;
  let maxConsecWinsUsd = 0;
  let curL = 0;
  let curLUsd = 0;
  let maxConsecLosses = 0;
  let maxConsecLossesUsd = 0;
  let runs = 0;
  let prevSign = 0;

  for (const t of trades) {
    const sign = t.pnl > 0 ? 1 : t.pnl < 0 ? -1 : 0;
    if (sign !== 0) {
      if (sign !== prevSign) runs++;
      prevSign = sign;
    }
    if (t.pnl > 0) {
      curW++;
      curWUsd += t.pnl;
      curL = 0;
      curLUsd = 0;
      if (curW > maxConsecWins || (curW === maxConsecWins && curWUsd > maxConsecWinsUsd)) {
        maxConsecWins = curW;
        maxConsecWinsUsd = +curWUsd.toFixed(2);
      }
    } else if (t.pnl < 0) {
      curL++;
      curLUsd += t.pnl;
      curW = 0;
      curWUsd = 0;
      if (curL > maxConsecLosses || (curL === maxConsecLosses && curLUsd < maxConsecLossesUsd)) {
        maxConsecLosses = curL;
        maxConsecLossesUsd = +curLUsd.toFixed(2);
      }
    }
  }

  let zScore = 0;
  const nWL = wins + losses;
  if (nWL >= 6 && wins > 0 && losses > 0) {
    const P = 2 * wins * losses;
    const expectedRuns = P / nWL + 1;
    const variance = (P * (P - nWL)) / (nWL * nWL * (nWL - 1));
    if (variance > 1e-9) {
      zScore = +((runs - expectedRuns) / Math.sqrt(variance)).toFixed(2);
    }
  }
  const zScoreConfidencePct = normalCdfConfidence(Math.abs(zScore));
  const zScoreLabel =
    nWL < 6
      ? 'ข้อมูลยังไม่พอ (< 6 ไม้)'
      : zScore <= -1.65
        ? 'ชนะ/แพ้มีแนวโน้มมาเป็นชุด (Streak)'
        : zScore >= 1.65
          ? 'ชนะสลับแพ้ (Mean-Reverting)'
          : 'การกระจายตัวเป็นอิสระปกติ';

  // Durations
  const durAll = trades.filter((t) => num(t.duration_sec) > 0);
  const durW = winTrades.filter((t) => num(t.duration_sec) > 0);
  const durL = lossTrades.filter((t) => num(t.duration_sec) > 0);
  const avgDurationSec = durAll.length > 0 ? Math.round(durAll.reduce((s, t) => s + num(t.duration_sec), 0) / durAll.length) : 0;
  const avgWinDurationSec = durW.length > 0 ? Math.round(durW.reduce((s, t) => s + num(t.duration_sec), 0) / durW.length) : 0;
  const avgLossDurationSec = durL.length > 0 ? Math.round(durL.reduce((s, t) => s + num(t.duration_sec), 0) / durL.length) : 0;

  // Capital / Deposits / Balance
  const totalDeposits = conn
    ? num(conn.total_deposits)
    : conns.length > 0
      ? +conns.reduce((s, c) => s + num(c.total_deposits), 0).toFixed(2)
      : num(options.fallbackBalance, 10000);
  const totalWithdrawals = conn
    ? num(conn.total_withdrawals)
    : +conns.reduce((s, c) => s + num(c.total_withdrawals), 0).toFixed(2);
  const startingBalance = Math.max(
    1,
    conn && num(conn.initial_deposit) > 0
      ? num(conn.initial_deposit)
      : totalDeposits > 0
        ? totalDeposits
        : num(options.fallbackBalance, 10000),
  );
  const currentBalance = conn
    ? num(conn.balance)
    : conns.length > 0
      ? +conns.reduce((s, c) => s + num(c.balance), 0).toFixed(2)
      : +(startingBalance + netProfit).toFixed(2);
  const currentEquity = conn
    ? num(conn.equity)
    : conns.length > 0
      ? +conns.reduce((s, c) => s + num(c.equity), 0).toFixed(2)
      : currentBalance;
  const floatingPnl = conn
    ? num(conn.floating_pnl)
    : +(currentEquity - currentBalance).toFixed(2);

  // Build daily equity series (from MT5 snapshots when single account has snapshots, else from trades)
  const equitySeries: EquityPoint[] = [];
  const dailyCalendar: Record<string, { pnl: number; trades: number; wins: number }> = {};

  for (const t of trades) {
    const d = String(t.closed_at).slice(0, 10);
    if (!dailyCalendar[d]) dailyCalendar[d] = { pnl: 0, trades: 0, wins: 0 };
    dailyCalendar[d].pnl = +(dailyCalendar[d].pnl + t.pnl).toFixed(2);
    dailyCalendar[d].trades += 1;
    if (t.pnl > 0) dailyCalendar[d].wins += 1;
  }

  let maxDrawdownUsd = 0;
  let maxDrawdownPct = 0;
  let currentDrawdownPct = 0;
  let gainPct = 0;
  const dailyReturns: number[] = [];

  if (conn && snapshots.length >= 2) {
    let cumProfit = 0;
    let peakBal = startingBalance;
    let cumR = 0;
    const rByDay: Record<string, number> = {};
    for (const t of trades) {
      const d = String(t.closed_at).slice(0, 10);
      rByDay[d] = (rByDay[d] || 0) + t.r_multiple;
    }
    let prevBal = startingBalance;
    for (const s of snapshots) {
      const dp = num(s.daily_pnl);
      cumProfit += dp;
      cumR += rByDay[s.snap_date] || 0;
      const bal = s.balance !== null ? num(s.balance) : +(startingBalance + cumProfit).toFixed(2);
      const eq = s.equity !== null ? num(s.equity) : bal;
      if (bal > peakBal) peakBal = bal;
      const ddUsd = Math.max(0, peakBal - bal);
      if (ddUsd > maxDrawdownUsd) maxDrawdownUsd = +ddUsd.toFixed(2);
      const ddPct = Math.abs(num(s.drawdown_pct));
      if (ddPct > maxDrawdownPct) maxDrawdownPct = +ddPct.toFixed(2);
      if (prevBal > 0 && dp !== 0) dailyReturns.push(dp / prevBal);
      prevBal = bal > 0 ? bal : prevBal;

      equitySeries.push({
        date: s.snap_date,
        timeSec: Math.floor(Date.parse(`${s.snap_date}T00:00:00Z`) / 1000),
        balance: +bal.toFixed(2),
        equity: +eq.toFixed(2),
        profit: +cumProfit.toFixed(2),
        gainPct: +num(s.cum_gain_pct).toFixed(2),
        drawdownPct: -ddPct,
        cumR: +cumR.toFixed(2),
        dailyPnl: +dp.toFixed(2),
        trades: num(s.trades_count),
      });
    }
    gainPct = +num(conn.gain_pct, equitySeries[equitySeries.length - 1]?.gainPct ?? 0).toFixed(2);
    maxDrawdownPct = Math.max(maxDrawdownPct, num(conn.max_drawdown_pct));
    currentDrawdownPct = Math.abs(equitySeries[equitySeries.length - 1]?.drawdownPct ?? 0);
  } else {
    const dates = Object.keys(dailyCalendar).sort();
    let runBal = startingBalance;
    let cumProfit = 0;
    let peakBal = startingBalance;
    let twr = 1;
    let peakTwr = 1;
    let cumR = 0;
    const rByDay: Record<string, number> = {};
    for (const t of trades) {
      const d = String(t.closed_at).slice(0, 10);
      rByDay[d] = (rByDay[d] || 0) + t.r_multiple;
    }

    for (const d of dates) {
      const day = dailyCalendar[d];
      const dayRet = runBal > 0 ? Math.max(-0.99, day.pnl / runBal) : 0;
      if (day.pnl !== 0) dailyReturns.push(dayRet);
      twr *= 1 + dayRet;
      runBal += day.pnl;
      cumProfit += day.pnl;
      cumR += rByDay[d] || 0;
      if (runBal > peakBal) peakBal = runBal;
      if (twr > peakTwr) peakTwr = twr;
      const ddUsd = Math.max(0, peakBal - runBal);
      const ddPct = peakTwr > 0 ? ((peakTwr - twr) / peakTwr) * 100 : 0;
      if (ddUsd > maxDrawdownUsd) maxDrawdownUsd = +ddUsd.toFixed(2);
      if (ddPct > maxDrawdownPct) maxDrawdownPct = +ddPct.toFixed(2);

      equitySeries.push({
        date: d,
        timeSec: Math.floor(Date.parse(`${d}T00:00:00Z`) / 1000),
        balance: +runBal.toFixed(2),
        equity: +runBal.toFixed(2),
        profit: +cumProfit.toFixed(2),
        gainPct: +((twr - 1) * 100).toFixed(2),
        drawdownPct: +(-ddPct).toFixed(2),
        cumR: +cumR.toFixed(2),
        dailyPnl: +day.pnl.toFixed(2),
        trades: day.trades,
      });
    }
    gainPct = equitySeries.length > 0 ? equitySeries[equitySeries.length - 1].gainPct : 0;
    currentDrawdownPct = equitySeries.length > 0 ? Math.abs(equitySeries[equitySeries.length - 1].drawdownPct) : 0;
  }

  const absGainPct = totalDeposits > 0 ? +((netProfit / totalDeposits) * 100).toFixed(2) : gainPct;
  const recoveryFactor = maxDrawdownUsd > 0 ? +(netProfit / maxDrawdownUsd).toFixed(2) : netProfit > 0 ? 9.99 : 0;

  // Daily & Monthly average gain %
  let spanDays = 1;
  if (equitySeries.length >= 2) {
    spanDays = Math.max(1, (equitySeries[equitySeries.length - 1].timeSec - equitySeries[0].timeSec) / 86400);
  }
  const dailyAvgPct = +(gainPct / Math.max(1, spanDays)).toFixed(2);
  const monthlyAvgPct = +(dailyAvgPct * 30.4375).toFixed(2);

  // StdDev, Sharpe, Sortino, AHPR, GHPR
  let stdDevUsd = 0;
  if (totalTrades >= 2) {
    const mean = netProfit / totalTrades;
    const variance = trades.reduce((s, t) => s + (t.pnl - mean) ** 2, 0) / (totalTrades - 1);
    stdDevUsd = +Math.sqrt(variance).toFixed(2);
  }

  let sharpeRatio = 0;
  let sortinoRatio = 0;
  if (dailyReturns.length >= 2) {
    const meanR = dailyReturns.reduce((s, r) => s + r, 0) / dailyReturns.length;
    const varR = dailyReturns.reduce((s, r) => s + (r - meanR) ** 2, 0) / (dailyReturns.length - 1);
    const stdR = Math.sqrt(varR);
    if (stdR > 1e-9) sharpeRatio = +((meanR / stdR) * Math.sqrt(252)).toFixed(2);
    const negR = dailyReturns.filter((r) => r < 0);
    if (negR.length >= 1) {
      const downDev = Math.sqrt(negR.reduce((s, r) => s + r * r, 0) / dailyReturns.length);
      if (downDev > 1e-9) sortinoRatio = +((meanR / downDev) * Math.sqrt(252)).toFixed(2);
    } else if (meanR > 0) {
      sortinoRatio = 9.99;
    }
  }

  let ahprPct = 0;
  let ghprPct = 0;
  if (totalTrades > 0 && startingBalance > 0) {
    let bal = startingBalance;
    let sumHpr = 0;
    let prodHpr = 1;
    for (const t of trades) {
      const hpr = bal > 0 ? Math.max(0.01, 1 + t.pnl / bal) : 1;
      sumHpr += hpr;
      prodHpr *= hpr;
      bal += t.pnl;
    }
    ahprPct = +(((sumHpr / totalTrades) - 1) * 100).toFixed(3);
    ghprPct = +(((Math.pow(Math.max(1e-6, prodHpr), 1 / totalTrades)) - 1) * 100).toFixed(3);
  }

  // Kelly Half % & Analytical Risk of Ruin (20% DD threshold)
  const p = totalTrades > 0 ? wins / totalTrades : 0;
  const q = 1 - p;
  const b = avgLoss > 0 ? avgWin / avgLoss : 0;
  const kellyRaw = b > 0 ? p - q / b : 0;
  const kellyHalfPct = +Math.max(0, Math.min(5, kellyRaw * 50)).toFixed(2);
  let riskOfRuin20Pct = 0;
  if (totalTrades >= 5) {
    const avgRiskPct = startingBalance > 0 && avgLoss > 0 ? Math.max(0.2, (avgLoss / startingBalance) * 100) : 1;
    const units = Math.max(1, Math.round(20 / avgRiskPct));
    const edge = p * b - q;
    if (edge <= 0) {
      riskOfRuin20Pct = 100;
    } else {
      const ratio = Math.max(0, Math.min(0.999, (1 - edge / Math.max(1, b)) / (1 + edge / Math.max(1, b))));
      riskOfRuin20Pct = +(Math.pow(ratio, units) * 100).toFixed(2);
    }
  }

  // Monthly Returns Matrix (Year x Jan..Dec)
  const monthMap: Record<number, Record<number, { pnl: number; trades: number; wins: number; startBal: number }>> = {};
  let runningMonthBal = startingBalance;
  for (const t of trades) {
    const dt = new Date(t.closed_at);
    if (Number.isNaN(dt.getTime())) continue;
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    if (!monthMap[y]) monthMap[y] = {};
    if (!monthMap[y][m]) monthMap[y][m] = { pnl: 0, trades: 0, wins: 0, startBal: Math.max(1, runningMonthBal) };
    monthMap[y][m].pnl += t.pnl;
    monthMap[y][m].trades += 1;
    if (t.pnl > 0) monthMap[y][m].wins += 1;
    runningMonthBal += t.pnl;
  }
  const monthlyMatrix: MonthlyReturnYear[] = Object.keys(monthMap)
    .map(Number)
    .sort((a, b) => b - a)
    .map((year) => {
      let ytdPnl = 0;
      let ytdTrades = 0;
      let ytdFactor = 1;
      const months: (MonthlyReturnCell | null)[] = Array.from({ length: 12 }, (_, m) => {
        const cell = monthMap[year][m];
        if (!cell) return null;
        const gPct = +((cell.pnl / Math.max(1, cell.startBal)) * 100).toFixed(2);
        ytdPnl += cell.pnl;
        ytdTrades += cell.trades;
        ytdFactor *= Math.max(0.01, 1 + gPct / 100);
        return {
          month: m,
          pnl: +cell.pnl.toFixed(2),
          gainPct: gPct,
          trades: cell.trades,
          wins: cell.wins,
        };
      });
      return {
        year,
        months,
        ytdPnl: +ytdPnl.toFixed(2),
        ytdGainPct: +((ytdFactor - 1) * 100).toFixed(2),
        ytdTrades,
      };
    });

  // Breakdowns: Symbol, Hour (ICT UTC+7), Weekday, Session, Duration, Mistakes, Emotions
  const buildBuckets = (items: { key: string; label: string; trade: (typeof trades)[number] }[]): BucketStat[] => {
    const map = new Map<string, { label: string; trades: number; wins: number; gw: number; gl: number; pnl: number; pips: number; dur: number; durCnt: number }>();
    for (const { key, label, trade } of items) {
      const cur = map.get(key) || { label, trades: 0, wins: 0, gw: 0, gl: 0, pnl: 0, pips: 0, dur: 0, durCnt: 0 };
      cur.trades++;
      if (trade.pnl > 0) {
        cur.wins++;
        cur.gw += trade.pnl;
      } else if (trade.pnl < 0) {
        cur.gl += Math.abs(trade.pnl);
      }
      cur.pnl += trade.pnl;
      cur.pips += num(trade.pips);
      if (num(trade.duration_sec) > 0) {
        cur.dur += num(trade.duration_sec);
        cur.durCnt++;
      }
      map.set(key, cur);
    }
    return Array.from(map.entries()).map(([key, v]) => ({
      key,
      label: v.label,
      trades: v.trades,
      wins: v.wins,
      winRate: v.trades > 0 ? +((v.wins / v.trades) * 100).toFixed(1) : 0,
      pnl: +v.pnl.toFixed(2),
      pips: +v.pips.toFixed(1),
      profitFactor: v.gl > 0 ? +(v.gw / v.gl).toFixed(2) : v.gw > 0 ? 99 : 0,
      avgDurationSec: v.durCnt > 0 ? Math.round(v.dur / v.durCnt) : 0,
    }));
  };

  // Per-Symbol rich breakdown
  const symMap = new Map<string, SymbolStat & { gw: number; gl: number; durSum: number; durCnt: number }>();
  for (const t of trades) {
    const s = t.symbol || 'XAUUSD';
    const cur = symMap.get(s) || {
      key: s,
      label: s,
      trades: 0,
      wins: 0,
      winRate: 0,
      pnl: 0,
      pips: 0,
      profitFactor: 0,
      avgDurationSec: 0,
      longs: 0,
      longWins: 0,
      shorts: 0,
      shortWins: 0,
      lots: 0,
      commission: 0,
      swap: 0,
      gw: 0,
      gl: 0,
      durSum: 0,
      durCnt: 0,
    };
    cur.trades++;
    if (t.pnl > 0) {
      cur.wins++;
      cur.gw += t.pnl;
    } else if (t.pnl < 0) {
      cur.gl += Math.abs(t.pnl);
    }
    if (t.side === 'BUY') {
      cur.longs++;
      if (t.pnl > 0) cur.longWins++;
    } else {
      cur.shorts++;
      if (t.pnl > 0) cur.shortWins++;
    }
    cur.pnl += t.pnl;
    cur.pips += num(t.pips);
    cur.lots += num(t.lots);
    cur.commission += num(t.commission);
    cur.swap += num(t.swap);
    if (num(t.duration_sec) > 0) {
      cur.durSum += num(t.duration_sec);
      cur.durCnt++;
    }
    symMap.set(s, cur);
  }
  const bySymbol: SymbolStat[] = Array.from(symMap.values())
    .map((v) => ({
      key: v.key,
      label: v.label,
      trades: v.trades,
      wins: v.wins,
      winRate: v.trades > 0 ? +((v.wins / v.trades) * 100).toFixed(1) : 0,
      pnl: +v.pnl.toFixed(2),
      pips: +v.pips.toFixed(1),
      profitFactor: v.gl > 0 ? +(v.gw / v.gl).toFixed(2) : v.gw > 0 ? 99 : 0,
      avgDurationSec: v.durCnt > 0 ? Math.round(v.durSum / v.durCnt) : 0,
      longs: v.longs,
      longWins: v.longWins,
      shorts: v.shorts,
      shortWins: v.shortWins,
      lots: +v.lots.toFixed(2),
      commission: +v.commission.toFixed(2),
      swap: +v.swap.toFixed(2),
    }))
    .sort((a, b) => b.trades - a.trades);

  // Hourly ICT (00..23)
  const hourBucketsRaw = buildBuckets(
    trades.map((t) => {
      const ms = Date.parse(t.closed_at);
      const ictHour = Number.isNaN(ms) ? 0 : new Date(ms + 7 * 3600_000).getUTCHours();
      const k = String(ictHour).padStart(2, '0');
      return { key: k, label: `${k}:00`, trade: t };
    }),
  );
  const hourLookup = new Map(hourBucketsRaw.map((b) => [b.key, b]));
  const byHourIct: BucketStat[] = Array.from({ length: 24 }, (_, h) => {
    const k = String(h).padStart(2, '0');
    return hourLookup.get(k) || { key: k, label: `${k}:00`, trades: 0, wins: 0, winRate: 0, pnl: 0, pips: 0, profitFactor: 0, avgDurationSec: 0 };
  });

  // Weekday (Mon..Sun in ICT)
  const WD_LABELS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสฯ', 'ศุกร์', 'เสาร์'];
  const wdRaw = buildBuckets(
    trades.map((t) => {
      const ms = Date.parse(t.closed_at);
      const wd = Number.isNaN(ms) ? 1 : new Date(ms + 7 * 3600_000).getUTCDay();
      return { key: String(wd), label: WD_LABELS[wd], trade: t };
    }),
  );
  const wdLookup = new Map(wdRaw.map((b) => [b.key, b]));
  const byWeekday: BucketStat[] = [1, 2, 3, 4, 5, 6, 0]
    .map((wd) => wdLookup.get(String(wd)) || { key: String(wd), label: WD_LABELS[wd], trades: 0, wins: 0, winRate: 0, pnl: 0, pips: 0, profitFactor: 0, avgDurationSec: 0 })
    .filter((b) => b.trades > 0 || ['1', '2', '3', '4', '5'].includes(b.key));

  // Sessions
  const bySession = buildBuckets(trades.map((t) => ({ key: t.session || 'NY', label: t.session || 'NY', trade: t }))).sort((a, b) => b.trades - a.trades);

  // Duration buckets
  const DUR_ORDER = [
    { key: 'scalp', label: '< 15 นาที' },
    { key: 'short', label: '15 น. – 1 ชม.' },
    { key: 'intraday', label: '1 – 4 ชม.' },
    { key: 'day', label: '4 – 24 ชม.' },
    { key: 'swing', label: '> 1 วัน' },
  ];
  const durRaw = buildBuckets(
    trades
      .filter((t) => num(t.duration_sec) > 0)
      .map((t) => {
        const s = num(t.duration_sec);
        const key = s < 900 ? 'scalp' : s < 3600 ? 'short' : s < 14400 ? 'intraday' : s < 86400 ? 'day' : 'swing';
        const label = DUR_ORDER.find((d) => d.key === key)!.label;
        return { key, label, trade: t };
      }),
  );
  const durLookup = new Map(durRaw.map((b) => [b.key, b]));
  const byDuration = DUR_ORDER.map((d) => durLookup.get(d.key) || { ...d, trades: 0, wins: 0, winRate: 0, pnl: 0, pips: 0, profitFactor: 0, avgDurationSec: 0 });

  // TLaB Discipline & Mistakes & Emotions
  const planFollowedCount = trades.filter((t) => t.followed_plan).length;
  const planCompliancePct = totalTrades > 0 ? +((planFollowedCount / totalTrades) * 100).toFixed(1) : 100;
  const onPlanPnl = +trades.filter((t) => t.followed_plan).reduce((s, t) => s + t.pnl, 0).toFixed(2);
  const offPlanPnl = +trades.filter((t) => !t.followed_plan).reduce((s, t) => s + t.pnl, 0).toFixed(2);

  const mistakeMap = new Map<string, { count: number; cost: number }>();
  const emotionMap = new Map<string, { count: number; wins: number; pnl: number }>();
  for (const t of trades) {
    const mk = parseMistake(t);
    if (mk && mk !== 'ไม่มี (ตามแผน)') {
      const cur = mistakeMap.get(mk) || { count: 0, cost: 0 };
      cur.count++;
      cur.cost += t.pnl;
      mistakeMap.set(mk, cur);
    }
    const em = parseEmotion(t);
    if (em) {
      const cur = emotionMap.get(em) || { count: 0, wins: 0, pnl: 0 };
      cur.count++;
      if (t.pnl > 0) cur.wins++;
      cur.pnl += t.pnl;
      emotionMap.set(em, cur);
    }
  }
  const byMistake = Array.from(mistakeMap.entries())
    .map(([tag, v]) => ({ tag, count: v.count, cost: +v.cost.toFixed(2) }))
    .sort((a, b) => a.cost - b.cost);
  const byEmotion = Array.from(emotionMap.entries())
    .map(([tag, v]) => ({ tag, count: v.count, wins: v.wins, winRate: +((v.wins / v.count) * 100).toFixed(1), pnl: +v.pnl.toFixed(2) }))
    .sort((a, b) => b.count - a.count);

  return {
    totalTrades,
    wins,
    losses,
    breakeven,
    winRate,
    longs: longTrades.length,
    longWins,
    longWinRate,
    shorts: shortTrades.length,
    shortWins,
    shortWinRate,
    netProfit,
    grossProfit,
    grossLoss,
    totalCommission,
    totalSwap,
    totalPips,
    totalLots,
    avgWin,
    avgLoss,
    avgWinPips,
    avgLossPips,
    payoffRatio,
    profitFactor,
    expectancyUsd,
    expectancyPips,
    expectancyR,
    bestTradeUsd,
    bestTradePips,
    bestTradeDate,
    worstTradeUsd,
    worstTradePips,
    worstTradeDate,
    maxConsecWins,
    maxConsecWinsUsd,
    maxConsecLosses,
    maxConsecLossesUsd,
    avgDurationSec,
    avgWinDurationSec,
    avgLossDurationSec,
    startingBalance,
    currentBalance,
    currentEquity,
    floatingPnl,
    totalDeposits,
    totalWithdrawals,
    gainPct,
    absGainPct,
    dailyAvgPct,
    monthlyAvgPct,
    maxDrawdownUsd,
    maxDrawdownPct,
    currentDrawdownPct,
    recoveryFactor,
    stdDevUsd,
    sharpeRatio,
    sortinoRatio,
    ahprPct,
    ghprPct,
    zScore,
    zScoreConfidencePct,
    zScoreLabel,
    riskOfRuin20Pct,
    kellyHalfPct,
    planFollowedCount,
    planCompliancePct,
    onPlanPnl,
    offPlanPnl,
    equitySeries,
    monthlyMatrix,
    dailyCalendar,
    bySymbol,
    byHourIct,
    byWeekday,
    bySession,
    byDuration,
    byMistake,
    byEmotion,
  };
}

/** Deterministic-seed bootstrap Monte Carlo simulation (1,000 runs) from the trader's actual trade PnL distribution. */
export function runMonteCarloSimulation(
  trades: JournalTradeRow[],
  startingBalance: number,
  riskMultiplier = 1.0,
  horizon = 100,
  runs = 1000,
): MonteCarloResult | null {
  if (trades.length < 5 || startingBalance <= 0) return null;
  const pnls = trades.map((t) => num(t.pnl) * riskMultiplier);
  const n = pnls.length;
  // Fast deterministic PRNG (Mulberry32) so slider tweaks feel smooth & reproducible
  let seed = 20261212 ^ Math.round(riskMultiplier * 1000) ^ (horizon * 31) ^ n;
  const rand = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const stepCols: number[][] = Array.from({ length: horizon + 1 }, () => new Array<number>(runs));
  let hitDd5 = 0;
  let hitDd10 = 0;
  let profitable = 0;
  const maxDds: number[] = new Array<number>(runs);

  for (let r = 0; r < runs; r++) {
    let bal = startingBalance;
    let peak = startingBalance;
    let maxDd = 0;
    stepCols[0][r] = bal;
    for (let step = 1; step <= horizon; step++) {
      const idx = Math.floor(rand() * n);
      bal = Math.max(0, bal + pnls[idx]);
      if (bal > peak) peak = bal;
      const dd = peak > 0 ? ((peak - bal) / peak) * 100 : 100;
      if (dd > maxDd) maxDd = dd;
      stepCols[step][r] = bal;
    }
    maxDds[r] = maxDd;
    if (maxDd >= 5) hitDd5++;
    if (maxDd >= 10) hitDd10++;
    if (bal > startingBalance) profitable++;
  }

  const pct = (arr: number[], q: number) => {
    const s = [...arr].sort((a, b) => a - b);
    const i = Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))));
    return +s[i].toFixed(2);
  };

  const p10: number[] = [];
  const p25: number[] = [];
  const median: number[] = [];
  const p75: number[] = [];
  const p90: number[] = [];
  for (let step = 0; step <= horizon; step++) {
    const col = [...stepCols[step]].sort((a, b) => a - b);
    p10.push(+col[Math.floor(0.1 * (runs - 1))].toFixed(2));
    p25.push(+col[Math.floor(0.25 * (runs - 1))].toFixed(2));
    median.push(+col[Math.floor(0.5 * (runs - 1))].toFixed(2));
    p75.push(+col[Math.floor(0.75 * (runs - 1))].toFixed(2));
    p90.push(+col[Math.floor(0.9 * (runs - 1))].toFixed(2));
  }

  return {
    runs,
    horizon,
    p10,
    p25,
    median,
    p75,
    p90,
    probProfitPct: +((profitable / runs) * 100).toFixed(1),
    probHitDd5Pct: +((hitDd5 / runs) * 100).toFixed(1),
    probHitDd10Pct: +((hitDd10 / runs) * 100).toFixed(1),
    medianEndBalance: median[horizon],
    medianMaxDdPct: pct(maxDds, 0.5),
    worstMaxDdPct: pct(maxDds, 0.95),
  };
}
