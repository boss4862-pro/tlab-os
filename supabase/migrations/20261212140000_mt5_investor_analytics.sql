-- TLaB Gold v13: Secure MT5 Investor Password Auto-Sync + Myfxbook-Grade Portfolio Analytics
-- Safe to run more than once (idempotent).

-- 1. Connected MT5 read-only accounts (RLS: owner-only)
create table if not exists public.mt5_connections (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_label         text not null default 'My MT5 Account' check (char_length(account_label) between 1 and 80),
  broker_name           text not null default '' check (char_length(broker_name) <= 100),
  server_name           text not null check (char_length(server_name) between 2 and 120),
  login_number          bigint not null check (login_number > 0),
  login_masked          text not null default '' check (char_length(login_masked) <= 32),
  account_type          text not null default 'unknown' check (account_type in ('real', 'demo', 'contest', 'unknown')),
  currency              text not null default 'USD' check (char_length(currency) between 2 and 12),
  leverage              integer not null default 100,
  balance               numeric not null default 0,
  equity                numeric not null default 0,
  floating_pnl          numeric not null default 0,
  margin                numeric not null default 0,
  margin_free           numeric not null default 0,
  margin_level          numeric not null default 0,
  initial_deposit       numeric not null default 0,
  total_deposits        numeric not null default 0,
  total_withdrawals     numeric not null default 0,
  net_profit            numeric not null default 0,
  gain_pct              numeric not null default 0,
  abs_gain_pct          numeric not null default 0,
  max_drawdown_pct      numeric not null default 0,
  profit_factor         numeric not null default 0,
  sharpe_ratio          numeric not null default 0,
  total_trades          integer not null default 0,
  win_rate              numeric not null default 0,
  is_readonly_verified  boolean not null default false,
  status                text not null default 'pending' check (status in ('pending', 'syncing', 'connected', 'error', 'disconnected')),
  status_message        text not null default '' check (char_length(status_message) <= 400),
  days_back             integer not null default 365 check (days_back between 7 and 3650),
  sync_interval_min     integer not null default 15 check (sync_interval_min between 5 and 1440),
  last_synced_at        timestamptz,
  share_slug            text unique,
  share_enabled         boolean not null default false,
  share_hide_money      boolean not null default true,
  share_hide_lots       boolean not null default false,
  share_hide_open       boolean not null default true,
  share_hide_history    boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (user_id, server_name, login_number)
);

create index if not exists mt5_connections_user_idx on public.mt5_connections (user_id, created_at desc);
create index if not exists mt5_connections_share_idx on public.mt5_connections (share_slug) where share_enabled = true;

alter table public.mt5_connections enable row level security;

drop policy if exists mt5_connections_owner_select on public.mt5_connections;
create policy mt5_connections_owner_select on public.mt5_connections
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists mt5_connections_owner_update on public.mt5_connections;
create policy mt5_connections_owner_update on public.mt5_connections
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists mt5_connections_owner_delete on public.mt5_connections;
create policy mt5_connections_owner_delete on public.mt5_connections
  for delete to authenticated using (user_id = (select auth.uid()));

drop trigger if exists mt5_connections_touch on public.mt5_connections;
create trigger mt5_connections_touch before update on public.mt5_connections
  for each row execute function public.touch_updated_at();

-- 2. Encrypted Investor Password Vault (ZERO client policies -> ONLY service_role Edge Function can touch)
create table if not exists public.mt5_connection_secrets (
  connection_id       uuid primary key references public.mt5_connections (id) on delete cascade,
  user_id             uuid not null references auth.users (id) on delete cascade,
  encrypted_password  text not null,
  iv                  text not null,
  key_version         integer not null default 1,
  updated_at          timestamptz not null default now()
);

alter table public.mt5_connection_secrets enable row level security;
-- Deliberately NO policies: anon & authenticated roles can never read or write secrets.

drop trigger if exists mt5_connection_secrets_touch on public.mt5_connection_secrets;
create trigger mt5_connection_secrets_touch before update on public.mt5_connection_secrets
  for each row execute function public.touch_updated_at();

-- 3. Sync job queue for real-time status & progress reporting
create table if not exists public.mt5_sync_jobs (
  id               bigint generated by default as identity primary key,
  connection_id    uuid not null references public.mt5_connections (id) on delete cascade,
  user_id          uuid not null references auth.users (id) on delete cascade,
  status           text not null default 'pending' check (status in ('pending', 'running', 'completed', 'failed')),
  stage            text not null default 'queued',
  progress_pct     integer not null default 0 check (progress_pct between 0 and 100),
  trades_synced    integer not null default 0,
  positions_synced integer not null default 0,
  error_message    text not null default '' check (char_length(error_message) <= 500),
  worker_id        text not null default '',
  created_at       timestamptz not null default now(),
  started_at       timestamptz,
  finished_at      timestamptz
);

create index if not exists mt5_sync_jobs_status_idx on public.mt5_sync_jobs (status, created_at asc);
create index if not exists mt5_sync_jobs_user_idx on public.mt5_sync_jobs (user_id, created_at desc);

alter table public.mt5_sync_jobs enable row level security;

drop policy if exists mt5_sync_jobs_owner_select on public.mt5_sync_jobs;
create policy mt5_sync_jobs_owner_select on public.mt5_sync_jobs
  for select to authenticated using (user_id = (select auth.uid()));

-- 4. Live open positions synced from MT5 (RLS: owner-only)
create table if not exists public.mt5_open_positions (
  id             bigint generated by default as identity primary key,
  connection_id  uuid not null references public.mt5_connections (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  ticket         text not null,
  symbol         text not null check (char_length(symbol) between 1 and 24),
  side           text not null check (side in ('BUY', 'SELL')),
  lots           numeric not null check (lots > 0),
  open_price     numeric not null default 0,
  current_price  numeric not null default 0,
  sl_price       numeric not null default 0,
  tp_price       numeric not null default 0,
  swap           numeric not null default 0,
  profit         numeric not null default 0,
  opened_at      timestamptz not null default now(),
  comment        text not null default '' check (char_length(comment) <= 200),
  magic          bigint not null default 0,
  updated_at     timestamptz not null default now(),
  unique (connection_id, ticket)
);

create index if not exists mt5_open_positions_user_idx on public.mt5_open_positions (user_id, connection_id);

alter table public.mt5_open_positions enable row level security;

drop policy if exists mt5_open_positions_owner_select on public.mt5_open_positions;
create policy mt5_open_positions_owner_select on public.mt5_open_positions
  for select to authenticated using (user_id = (select auth.uid()));

-- 5. Daily balance, equity & Time-Weighted Gain snapshots (Growth Curve)
create table if not exists public.mt5_equity_snapshots (
  id             bigint generated by default as identity primary key,
  connection_id  uuid not null references public.mt5_connections (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  snap_date      date not null,
  balance        numeric not null default 0,
  equity         numeric not null default 0,
  net_deposit    numeric not null default 0,
  daily_pnl      numeric not null default 0,
  cum_gain_pct   numeric not null default 0,
  drawdown_pct   numeric not null default 0,
  trades_count   integer not null default 0,
  unique (connection_id, snap_date)
);

create index if not exists mt5_equity_snapshots_conn_idx on public.mt5_equity_snapshots (connection_id, snap_date asc);

alter table public.mt5_equity_snapshots enable row level security;

drop policy if exists mt5_equity_snapshots_owner_select on public.mt5_equity_snapshots;
create policy mt5_equity_snapshots_owner_select on public.mt5_equity_snapshots
  for select to authenticated using (user_id = (select auth.uid()));

-- 6. Sync Worker health heartbeats (safe public read for status badge)
create table if not exists public.mt5_worker_heartbeats (
  worker_id       text primary key,
  status          text not null default 'online',
  version         text not null default '1.0.0',
  jobs_processed  integer not null default 0,
  last_seen_at    timestamptz not null default now()
);

alter table public.mt5_worker_heartbeats enable row level security;

drop policy if exists mt5_worker_heartbeats_read on public.mt5_worker_heartbeats;
create policy mt5_worker_heartbeats_read on public.mt5_worker_heartbeats
  for select to anon, authenticated using (true);

-- 7. Extend journal_trades for rich institutional analytics (backwards compatible)
alter table public.journal_trades
  add column if not exists connection_id uuid references public.mt5_connections (id) on delete set null,
  add column if not exists opened_at timestamptz,
  add column if not exists duration_sec integer not null default 0,
  add column if not exists commission numeric not null default 0,
  add column if not exists swap numeric not null default 0,
  add column if not exists pips numeric not null default 0,
  add column if not exists magic bigint not null default 0,
  add column if not exists comment text not null default '',
  add column if not exists emotion_pre text not null default '',
  add column if not exists emotion_post text not null default '',
  add column if not exists mistake_tag text not null default '';

-- Standard UNIQUE constraint allows unlimited manual rows (connection_id IS NULL)
-- while enabling native upsert on (connection_id, ticket) for synced MT5 rows.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'journal_trades_connection_ticket_key'
  ) then
    alter table public.journal_trades
      add constraint journal_trades_connection_ticket_key unique (connection_id, ticket);
  end if;
end $$;

create index if not exists journal_trades_conn_idx on public.journal_trades (connection_id, closed_at desc);

-- 8. Public Verified Portfolio Share RPC (respects owner's privacy switches; never leaks login or secrets)
create or replace function public.get_public_portfolio(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_conn public.mt5_connections%rowtype;
  v_snaps jsonb;
  v_trades jsonb;
  v_open jsonb;
begin
  select * into v_conn
  from public.mt5_connections
  where share_slug = trim(coalesce(p_slug, ''))
    and share_enabled = true
  limit 1;

  if v_conn.id is null then
    return jsonb_build_object('ok', false, 'error', 'ไม่พบพอร์ตที่แชร์หรือเจ้าของปิดการแชร์ไว้');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'snap_date', s.snap_date,
    'cum_gain_pct', s.cum_gain_pct,
    'drawdown_pct', s.drawdown_pct,
    'trades_count', s.trades_count,
    'balance', case when v_conn.share_hide_money then null else s.balance end,
    'equity', case when v_conn.share_hide_money then null else s.equity end,
    'daily_pnl', case when v_conn.share_hide_money then null else s.daily_pnl end
  ) order by s.snap_date asc), '[]'::jsonb)
  into v_snaps
  from public.mt5_equity_snapshots s
  where s.connection_id = v_conn.id;

  if v_conn.share_hide_history then
    v_trades := '[]'::jsonb;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'symbol', t.symbol,
      'side', t.side,
      'lots', case when v_conn.share_hide_lots then null else t.lots end,
      'entry_price', t.entry_price,
      'exit_price', t.exit_price,
      'pips', t.pips,
      'pnl', case when v_conn.share_hide_money then null else t.pnl end,
      'r_multiple', t.r_multiple,
      'duration_sec', t.duration_sec,
      'session', t.session,
      'setup_tag', t.setup_tag,
      'followed_plan', t.followed_plan,
      'opened_at', t.opened_at,
      'closed_at', t.closed_at
    ) order by t.closed_at desc), '[]'::jsonb)
    into v_trades
    from (
      select * from public.journal_trades
      where connection_id = v_conn.id
      order by closed_at desc
      limit 500
    ) t;
  end if;

  if v_conn.share_hide_open then
    v_open := '[]'::jsonb;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'symbol', p.symbol,
      'side', p.side,
      'lots', case when v_conn.share_hide_lots then null else p.lots end,
      'open_price', p.open_price,
      'current_price', p.current_price,
      'profit', case when v_conn.share_hide_money then null else p.profit end,
      'opened_at', p.opened_at
    ) order by p.opened_at desc), '[]'::jsonb)
    into v_open
    from public.mt5_open_positions p
    where p.connection_id = v_conn.id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'account', jsonb_build_object(
      'account_label', v_conn.account_label,
      'broker_name', v_conn.broker_name,
      'account_type', v_conn.account_type,
      'currency', v_conn.currency,
      'leverage', v_conn.leverage,
      'is_readonly_verified', v_conn.is_readonly_verified,
      'last_synced_at', v_conn.last_synced_at,
      'gain_pct', v_conn.gain_pct,
      'abs_gain_pct', v_conn.abs_gain_pct,
      'max_drawdown_pct', v_conn.max_drawdown_pct,
      'profit_factor', v_conn.profit_factor,
      'sharpe_ratio', v_conn.sharpe_ratio,
      'total_trades', v_conn.total_trades,
      'win_rate', v_conn.win_rate,
      'share_hide_money', v_conn.share_hide_money,
      'share_hide_lots', v_conn.share_hide_lots,
      'balance', case when v_conn.share_hide_money then null else v_conn.balance end,
      'equity', case when v_conn.share_hide_money then null else v_conn.equity end,
      'net_profit', case when v_conn.share_hide_money then null else v_conn.net_profit end,
      'total_deposits', case when v_conn.share_hide_money then null else v_conn.total_deposits end,
      'total_withdrawals', case when v_conn.share_hide_money then null else v_conn.total_withdrawals end
    ),
    'snapshots', v_snaps,
    'trades', v_trades,
    'open_positions', v_open
  );
end;
$$;

grant execute on function public.get_public_portfolio(text) to anon, authenticated;
