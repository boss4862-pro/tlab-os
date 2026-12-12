export interface DeskLadderLevel {
  id: string;
  price: number;
  label_th: string;
  category: 'resistance' | 'pivot' | 'support' | 'volatility' | 'flow' | 'spot';
  stars: number;
  distance_usd: number;
  confluences_th: string[];
}

export interface DeskNewsBand {
  id: string;
  title: string;
  date_ict: string;
  time_ict: string;
  impact: string;
  start_ts: number;
  event_ts: number;
  end_ts: number;
}

export interface DeskCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface DeskLevelsFeed {
  schema: string;
  member_safe: boolean;
  date_ict: string;
  updated_at_ict: string;
  spot_live: number;
  spot_chg_24h_pct: number | null;
  today_high: number | null;
  today_low: number | null;
  thai_gold: {
    bar_buy: number | null;
    bar_sell: number | null;
    fair_value_baht: number | null;
    premium_baht: number | null;
    usd_thb: number | null;
    update_time: string;
    change: number | string | null;
  };
  basis: {
    futures_last: number | null;
    spot_ref: number | null;
    basis_usd: number | null;
    mean_20d: number | null;
    std_20d: number | null;
    z_score_20d: number | null;
    status_th: string;
  };
  volatility: {
    h1_atr14: number | null;
    h1_adx14: number | null;
    h1_rsi14: number | null;
    d1_atr14: number | null;
    daily_expected_move: number | null;
    weekly_1sd_move: number | null;
    weekly_1sd_high: number | null;
    weekly_1sd_low: number | null;
    position_in_weekly_1sd_pct: number | null;
    iv30: number | null;
    range_vs_atr_pct: number | null;
  };
  levels_ref: {
    pivot: number | null;
    session_vwap: number | null;
    weekly_vwap: number | null;
    pdh: number | null;
    pdl: number | null;
    pdc: number | null;
    pwh: number | null;
    pwl: number | null;
    asian_high: number | null;
    asian_low: number | null;
  };
  tpo: {
    poc: number | null;
    vah: number | null;
    val: number | null;
    prior_poc: number | null;
    migration_th: string;
  };
  orderbook: {
    bid_ask_ratio: number | null;
    top_bids: { price: number; usd_notional: number; stars: number }[];
    top_asks: { price: number; usd_notional: number; stars: number }[];
  };
  ladder: DeskLadderLevel[];
  cot: {
    date: string;
    source_th: string;
    managed_money_net: number | null;
    managed_money_tonnes: number | null;
    managed_money_wow: number | null;
    swap_dealer_net: number | null;
    swap_dealer_wow: number | null;
    index_52w: number | null;
    pct_from_peak: number | null;
    crowded_status_th: string;
    series: { date: string; managed_money_net: number | null; swap_dealer_net: number | null }[];
  };
  no_trade_windows: DeskNewsBand[];
  fallback_candles_h1: DeskCandle[];
  fallback_candles_m15: DeskCandle[];
  spdr?: {
    tonnes: number | null;
    chg_1d_tonnes: number | null;
    chg_5d_tonnes: number | null;
    date_th: string;
    freshness_th: string;
  };
}

export interface RoundPlanZone {
  low: number | null;
  high: number | null;
  mid: number | null;
  sl: number | null;
  tps: number[];
}

export interface RoundHistoryItem {
  id: string;
  date_ict: string;
  round: 'morning' | 'london' | 'postnews';
  round_label_th: string;
  updated_at_ict: string;
  spot_ref: number;
  bull_pct: number;
  bear_pct: number;
  market_regime: string;
  headline_hook: string;
  daily_bias: string;
  pivot: number | null;
  resistance_1: number | null;
  support_1: number | null;
  weekly_1sd_move: number | null;
  buy_zone: RoundPlanZone | null;
  sell_zone: RoundPlanZone | null;
  thai_gold_bar: string;
}

export interface RoundHistoryFeed {
  schema: string;
  member_safe: boolean;
  updated_at_ict: string;
  count: number;
  diff_from_prev: {
    current_round_id: string;
    current_label_th: string;
    prev_round_id: string;
    prev_label_th: string;
    spot_delta: number | null;
    pivot_delta: number | null;
    resistance_delta: number | null;
    support_delta: number | null;
    weekly_1sd_delta: number | null;
    bull_pct_delta: number | null;
    buy_zone_delta: number | null;
    sell_zone_delta: number | null;
  } | null;
  rounds: RoundHistoryItem[];
}

export interface PlanResultsFeed {
  schema: string;
  member_safe: boolean;
  updated_at_ict: string;
  summary: {
    executed_count: number;
    wins: number;
    bes: number;
    losses: number;
    win_rate_ex_be_pct: number;
    win_or_be_pct: number;
    total_net_usd: number;
    recent_window_n: number;
    recent_net_usd: number;
    recent_profit_factor: number;
    win_avg_mfe_usd: number;
    win_avg_mae_usd: number;
    loss_avg_mae_usd: number;
    be_avg_mfe_usd: number;
    risk_mode: string;
    risk_mode_mult: number;
    risk_insight_th: string;
  };
  by_session: {
    session: string;
    label_th: string;
    trades: number;
    wins: number;
    bes: number;
    losses: number;
    win_rate_pct: number;
    net_usd: number;
    avg_mae_usd: number;
    avg_mfe_usd: number;
  }[];
  by_regime: {
    regime: string;
    label_th: string;
    trades: number;
    wins: number;
    bes: number;
    losses: number;
    win_rate_pct: number;
    net_usd: number;
  }[];
  recent_trades: {
    id: string;
    date_time_ict: string;
    name: string;
    side: string;
    status: string;
    outcome: 'WIN' | 'BE' | 'LOSS';
    net_usd: number;
    mae_usd: number;
    mfe_usd: number;
    session: string;
    regime_th: string;
    strategy_th: string;
    exit_unix: number | null;
  }[];
  lessons_th: string[];
  methodology_th: string[];
}

export interface NewsImpactEvent {
  id: string;
  title: string;
  date_ict: string;
  time_ict: string;
  impact: string;
  actual: string;
  forecast: string;
  previous: string;
  gold_bias: string;
  gold_note_th: string;
  price_before: number | null;
  price_after_15m?: number | null;
  price_after_1h: number | null;
  move_15m_usd: number | null;
  range_15m_usd?: number | null;
  move_1h_usd: number | null;
  range_1h_usd: number | null;
  measured: boolean;
}

export interface NewsImpactFeed {
  schema: string;
  member_safe: boolean;
  updated_at_ict: string;
  source_th?: string;
  measured_count?: number;
  avg_abs_move_15m_usd?: number | null;
  avg_range_1h_usd?: number | null;
  net_gold_bias: string;
  summary_th: string;
  recent_events: NewsImpactEvent[];
  upcoming_events: {
    title: string;
    date_ict: string;
    time_ict: string;
    impact: string;
    forecast: string;
    previous: string;
  }[];
}

export interface DeskPriceAlert {
  id: string;
  target_price: number;
  direction: 'above' | 'below';
  label: string;
  channel: 'web' | 'telegram';
  is_active: boolean;
  triggered_at?: string | null;
  created_at: string;
  source: 'supabase' | 'local';
}