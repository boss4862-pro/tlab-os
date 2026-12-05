-- Realtime for public market data: browsers subscribe to changes on market_feeds and trade_plans
-- (RLS still applies: both tables are readable by anyone, writable only by the service role).
-- Safe to run more than once.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'market_feeds'
  ) then
    alter publication supabase_realtime add table public.market_feeds;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trade_plans'
  ) then
    alter publication supabase_realtime add table public.trade_plans;
  end if;
end;
$$;
