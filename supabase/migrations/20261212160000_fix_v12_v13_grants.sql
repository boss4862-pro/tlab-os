-- TLaB Gold v13.1: Explicit Least-Privilege Table & Sequence Grants for v12/v13 Tables
-- Safe to run more than once (idempotent).
-- Ensures Edge Functions (service_role) have full access while locking down mt5_connection_secrets
-- completely from anon/authenticated and granting only the minimum required table privileges.

revoke all on
  public.mt5_connection_secrets,
  public.mt5_connections,
  public.mt5_sync_jobs,
  public.mt5_open_positions,
  public.mt5_equity_snapshots,
  public.mt5_worker_heartbeats,
  public.plan_votes,
  public.price_alerts,
  public.member_alert_settings,
  public.referrals
from public, anon, authenticated;

grant all on
  public.mt5_connection_secrets,
  public.mt5_connections,
  public.mt5_sync_jobs,
  public.mt5_open_positions,
  public.mt5_equity_snapshots,
  public.mt5_worker_heartbeats,
  public.plan_votes,
  public.price_alerts,
  public.member_alert_settings,
  public.referrals
to service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;

-- Public read-only status & community vote tally
grant select on public.mt5_worker_heartbeats, public.plan_votes to anon, authenticated;

-- Authenticated member owner-scoped tables (enforced by RLS policies)
grant select, update, delete on public.mt5_connections to authenticated;
grant select on public.mt5_sync_jobs, public.mt5_open_positions, public.mt5_equity_snapshots, public.referrals to authenticated;
grant select, insert, update, delete on public.price_alerts to authenticated;
grant select, insert, update on public.member_alert_settings to authenticated;
