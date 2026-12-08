-- Allow 'news_wire' and 'video_briefs' keys in public.market_feeds
-- Matches supabase/functions/sync-feeds/index.ts FEED_KEYS so 100% Cloud-Only
-- news wire and 7-day view-only Facebook video briefs sync cleanly via sync-feeds.
-- Safe to run more than once.

alter table public.market_feeds
  drop constraint if exists market_feeds_key_check;

alter table public.market_feeds
  add constraint market_feeds_key_check
  check (key in (
    'market_state',
    'morning_intel',
    'calendar',
    'macro_snapshot',
    'liquidity_map',
    'smart_money',
    'daily_history',
    'news_wire',
    'video_briefs'
  ));
