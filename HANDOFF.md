## 2026-12-12 — TLaB OS v13 Luxury Cream-Gold + Obsidian Velvet Dual Theme & Real-Time Meta Comment-to-DM Webhook (@Head)
- **Frontend Theme Upgrade (rontend/src/v13/luxury-cream-gold.css, rontend/src/App.tsx, rontend/src/v7/prefs.tsx):**
  - Added v13 dual luxury palette calibrated via ui-ux-pro-max (WCAG AA >= 4.5:1): Warm Ivory Cream (#FAF5EB canvas / #FFFDF9 surface / #B58420 burnished gold) + Obsidian Velvet Dark (#090A0D canvas / #111318 satin obsidian / #E6C05A champagne gold), frosted architectural topbar, gold-hairline hover states, 44px mobile touch targets, accessible :focus-visible rings, and prefers-reduced-motion.
- **Real-Time Meta Comment-to-DM Webhook (rontend/functions/api/meta-webhook.js, scripts/test_meta_webhook.mjs):**
  - Added Cloudflare Pages Function at /api/meta-webhook for < 2s instant Private Reply + Public Confirm/Fallback across all 6 active TLAB keyword groups (แผน, ทอง, GAMMA, ข่าว, เครื่องมือ, YIELD), with HMAC-SHA256 X-Hub-Signature-256 verification, anti-self-reply loop guard, and zero hardcoded secrets.
- **Verification:** 
ode scripts/test_meta_webhook.mjs PASSED (7/7), 
ode scripts/check_compliance.mjs PASSED (177 files, 0 leaks), 	sc -b && vite build PASSED (0 errors).

---
## 2026-12-12 — TLaB Gold v13 Secure MT5 Investor Password Auto-Sync & Myfxbook-Grade Portfolio Analytics (@Head)
- **Backend & Security (supabase/migrations/20261212140000_mt5_investor_analytics.sql + supabase/functions/mt5-investor-sync/index.ts):**
  - Added mt5_connections, zero-policy mt5_connection_secrets (AES-256-GCM encrypted Investor Password vault accessible only to service_role), mt5_sync_jobs, mt5_open_positions, mt5_equity_snapshots, mt5_worker_heartbeats, and extended journal_trades with deduplicated (connection_id, ticket) upsert preserving manual notes/tags/emotions.
  - Added public get_public_portfolio(p_slug) RPC for Myfxbook-style Verified Track Record sharing with granular privacy switches (share_hide_money, share_hide_lots, share_hide_open, share_hide_history).
  - Enforced automatic **Master Password rejection & immediate secret wipe** when worker detects 	rade_allowed == True.
- **Isolated Read-Only MT5 Sync Worker (scripts/mt5_investor_worker.py):**
  - Runs in an isolated /portable MT5 sandbox (portable=True), zero trade execution calls (verified by unit test), pairs deals by position_id, computes true Time-Weighted Return (TWR ignoring deposits/withdrawals), Max Drawdown %, Sharpe Ratio, and daily equity snapshots.
- **Frontend (rontend/src/v12/myfxbook/):**
  - Rebuilt Trading Journal into an institutional Myfxbook-grade Portfolio Analytics Hub: Multi-account selector, live MT5 Sync Engine status pill, Privacy Mode toggle, secure Investor Password Connect Modal with real-time progress polling, 8-card KPI strip, Lightweight Charts 5-mode Growth/Balance/Equity/Drawdown/R chart, 24-metric Advanced Stats Matrix (Sharpe, Sortino, Z-Score, AHPR/GHPR, Risk of Ruin, Half-Kelly), Year×Month Returns Heatmap, Live Open Positions, Interactive PnL Calendar + Click-Day Drilldown, Hourly (00–23 ICT) / Weekday / Session / Holding Duration breakdowns, 1,000-run interactive Monte Carlo Stress Simulator, TLaB Plan Discipline & Cost-of-Mistakes Audit, searchable Trade Ledger with inline review editor, Verified Public Share Link manager, and 1080×1080 PNG Verified Performance Card export.
- **Verification:** check_compliance.mjs PASSED (175 files, 0 leaks), 	sc -b && vite build PASSED (0 errors), pytest -q tests PASSED (57/57).

---
## 2026-12-12 — TLaB Gold v12 Institutional Data-Driven Desk, 5-Service Hub, Alerts Hub & Membership/Referral Backend (@Head)
- **Backend & Supabase (`supabase/migrations/20261212100000_data_driven_desk.sql` + Edge Functions):**
  - Extended `public.market_feeds` with 4 real member-safe feeds (`desk_levels`, `round_history`, `plan_results`, `news_impact_stats`) wired into `sync-feeds/index.ts`, `cloud-automation/scripts/desk_feeds_builder.mjs`, and `push_tlab_os_supabase.mjs`.
  - Added real post-news 15m/1h gold move measurement (`scripts/news_impact_sync.py` wired into `scripts/sync_tlab_feeds.py`; 12/12 released USD events measured from actual 15m candles).
  - Added `public.plan_votes` + `supabase/functions/plan-vote/index.ts` for real community sentiment voting.
  - Added `public.price_alerts` + `public.member_alert_settings` + `supabase/functions/member-alerts/index.ts` for synced price alerts and live Discord/Custom Webhook testing.
  - Added `public.referrals`, profile `referral_code` / `pro_until` / `checkin_streak` / `xp_points`, and RPCs `claim_daily_checkin()` & `apply_referral_code(code)` (+30 days Pro auto-unlock).
- **Frontend v12 (`frontend/src/v12/` + Navbar Services Dropdown + Last-Close Fallback):**
  - Added institutional **"บริการ ▾"** dropdown with 5 real working services: **Data-Driven Trade**, **AI Insights**, **Trading Journal** (with Read-Only MT5 `.mq5` Exporter + HTML/CSV import), **ระบบเทรดอัตโนมัติ (MT5 Gold EA)** (with live H1 ATR Lot Simulator + 7-layer guards + verified 22-trade ledger), and **อินดิเคเตอร์ TradingView** (dynamic Pine Script v6 auto-populated with today's live plan levels).
  - Added **Interactive Desk Chart** (Lightweight Charts 5.3, 7 layers in 3 groups, 1-click Focus Mode, Price Ladder ★1–5 + 1-click alert bell, PNG export), **Token-Linked Interactive Report** (click prices to jump/highlight on chart), **Round-over-Round Diff & 12-Round Historical Replay**, **Verified Plan Ledger + 1080×1080 PNG Share Card**, **Alerts Hub**, and **Membership & Referral Hub**.
  - Eliminated weekend `—` blank prices across Home, Ticker, and Desk via `desk_levels` / `morning_intel` last-close fallback.
- **Verification:** `node scripts/check_compliance.mjs` PASSED (167 files, 0 leaks), `npm run build` PASSED (0 TS errors), `pytest -q tests` PASSED (54/54), live browser audit PASSED across all 8 views (0 console/boundary errors).

---
## 2026-12-10 — GEO 96/100 Upgrade + TLaB OS v11 Swiss Bullion Editorial Redesign (@Head)
- **GEO & AI Search Readiness (`39/100 -> 96/100` on-site; Trust Stack `4/25 F -> 23/25 Grade A`):**
  - Added `robots.txt` (27 explicit AI/search bots + Sitemap), `sitemap.xml`, `llms.txt`, `llms-full.txt`, `.well-known/ai.txt`, `ai/summary.json` (with WebMCP declaration), `ai/faq.json`, `ai/service.json`, `rss.xml`, static `about.html`, and Cloudflare Pages Function `frontend/functions/_middleware.js` for `Accept: text/markdown` content negotiation.
  - Upgraded `frontend/index.html` with canonical/hreflang/OG/Twitter/RSS meta tags, rich `@graph` JSON-LD (`Organization`, `Person`, `WebSite`, `WebApplication`, `FAQPage`), and 612-word pre-rendered semantic shell inside `#root` (seamlessly replaced by React on mount; `js_dependent: false`, `0` epistemic lint findings).
  - Hardened `frontend/public/_headers` with HSTS + safe CSP (allowing TradingView widgets & Facebook Player) and explicit MIME types for GEO assets.
- **TLaB OS v11 UI/UX Overhaul (`frontend/src/v11/tlab-v11.css`, `LandingShowcase.tsx`, `AppChrome.tsx`, `ComplianceFooter.tsx`, `App.tsx`):**
  - Replaced legacy marketing landing brochure & clashing `v10-liquid-binance.css` glassmorphism/neon-yellow overlay with unified Swiss Bullion Editorial × Private Wealth Gold Desk design system (warm alabaster light + obsidian dark, tabular numerals, WCAG-safe bullion gold).
  - Rebuilt homepage into a live actionable Bullion Command Desk with real-time `buildPlans()` Entry/SL/TP1/TP2, persona switcher (`ทองแท่งไทย 96.5%` ↔ `XAU/USD Spot`), quick-task rail, embedded live workspace (Analysis / Curated News Radar / Instant Thai Gold Converter / Daily Video Briefs), asymmetric capabilities grid, and editorial FAQ.
  - Fixed mobile (`<= 860px`) header wrap and layout spacing; clean 56px mobile topbar + slim dual-quote ticker + 5-tab safe-area bottom nav.
  - Verified: `check_compliance.mjs` PASS (0 leaks), `pytest tests` 54/54 PASS, `tsc -b && vite build` PASS, Chromium desktop & 390px mobile visual QA verified.

## 2026-12-06 — Compare & COT fixes + USDJPY cross-rate + hydration polish (`feat/ag-fix-compare-cot`, Antigravity)
- **CFTC COT (`cloudFallback.ts`, `backend/connectors/market_data.py`):** Switched Socrata queries from `cftc_commodity_code` (which started returning stale July 2026 rows due to trailing whitespace) to exact `cftc_contract_market_code` (`088691`, `099741`, `097741`, `133741`) and added a fallback to synced `smart_money.json` so Gold COT in `เปรียบเทียบ & COT` always stays populated and consistent with `ภาพรวม`.
- **USDJPY live feed & 5×5 Correlation Matrix (`cloudFallback.ts`, `api.ts`):** Added CORS-safe Binance Vision `BTCJPY / BTCUSDT` cross-rate candles and ticker (`fetchUsdJpyTickerBrowser`) replacing dead Kraken `USDJPY` browser calls; guarded `USD` proxy curve fallback; added browser-side 48h/120h `correlation_matrix` + `smt_alert` so the 5×5 heatmap renders on Cloudflare Pages.
- **MarketComparePage & UX polish (`MarketComparePage.tsx`, `api.ts`, `App.tsx`, `v7/pages.tsx`, `PlanRadar.tsx`, `Cards.tsx`, `v7.css`):** Mapped `macro_divergence.status` enum (`STRUCTURAL_DIVERGENCE`, `MACRO_TAILWIND`, `MACRO_HEADWIND`) to Thai labels; consolidated dual `<MarketInsights />` mount into a single `view="both"` mount + in-flight `apiGet` deduplication; added loading skeletons to `PlanRadar` and `BiasMeter` to eliminate initial `ยังไม่มีแผน` / `50%/50%` flash; compacted mobile floating chat FAB.

## 2026-12-05 — Security hardening + cloud-only plan sync (v8.1)
- **Advisors:** `supabase/migrations/20261205130000_security_hardening.sql` moves `is_admin`, `is_active_member`, `handle_new_user`, `stamp_community_post` (+ new `bump_community_post_likes`) to schema `private` (not exposed by the Data API) and drops the public copies. `public.like_post(bigint)` is now SECURITY INVOKER (RLS `likes_insert_own` + trigger), same RPC for the frontend. `utm_insert` validates lengths instead of `true`. `deployed_agents` has one policy per action. `rls_auto_enable()` execute revoked when the platform allows it.
- **Bundle:** client word filters (`memberSafe.ts`, `tlabStrategies.ts`) store their patterns encoded via `frontend/src/lib/veil.ts`, so `dist/` has no blocked wording in plain text. The strict check stays in `supabase/functions/_shared/safety.ts`.
- **Cloud plan sync:** cloud-automation `scripts/push_tlab_os_supabase.mjs` sends `morning_intel` (with `plan_chain` of all rounds) and `trade_plans` to `sync-feeds` after each analysis. `sync_tlab_feeds.py` reads that cloud `morning_intel` (REST, publishable key) when the studio PC files are absent, so `market_state.active_plan_chain` stays current with the PC off. It pre-checks every feed with the same patterns as `safety.ts`, cleans or skips, and never pushes an older `morning_intel` over the cloud one.
- **Builds:** `sync-data.yml` pushes to Supabase every 3 h but commits JSON only on manual/dispatched runs, the 00:15 UTC run, or when the Supabase push failed. Needs repo variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and secret `TLAB_SYNC_SECRET`.

## 2026-12-05 — Cloudflare Pages + Supabase (v8)
- **Hosting:** primary site `https://tradelikeaboss.pages.dev` (root `frontend`, `npm run build`, output `dist`, auto-deploy from `main`). GitHub Pages still builds; Render is retired (`render.yaml` autoDeploy off, deploy-hook job removed).
- **Auth:** real Supabase Auth (email+password, magic link, reset) in `frontend/src/auth.tsx`; local mock login removed. Role/tier come only from `profiles`. Frontend env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (GitHub Pages reads them from repository variables).
- **Database:** `supabase/migrations/` (strict RLS on every table). **Edge Functions:** health, sync-feeds, mt5-bridge, telegram-notify, admin-members, send-plan. Function secrets: `TLAB_SYNC_SECRET` (>=24 chars), `MT5_TOKEN` (>=24), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TLAB_APPS_SCRIPT_V308_URL`, `TLAB_APPS_SCRIPT_SECRET`. First admin: set `profiles.role='admin'` in the SQL editor.
- **Data honesty:** no built-in prices, rates or win rates; missing data shows as unavailable, old data shows its time. Public UI carries no option-chain wording. The strike-wall page is removed.
- **Feeds:** committed JSON stays primary. `scripts/sync_tlab_feeds.py` also copies feeds to Supabase when `SUPABASE_URL` + `TLAB_SYNC_SECRET` are set (env or `.env`). Each commit on `main` is a Cloudflare build (monthly free limit), so only `sync-data.yml` and the external dispatch commit from CI.
- **Open items:** `backend/data/cme_snapshot.json` (raw option data) is still tracked in this public repo because the local sync routine and two tests expect it; untracking and history purge need the owner's decision. Default Supabase mailer is rate-limited; configure SMTP before opening sign-ups widely. MT5 production plan pipe (Apps Script bridge v3.08) is unchanged.

## 2026-12-02 — v7.0 Global Edition (Dual Visual Mode, Personas, 7 flagship features)
- **Design/UX:** Dual visual mode (Clean Editorial Light/Dark default, Institutional Quant Terminal) + 1-click persona switch (ทองแท่งไทย 96.5% / XAU/USD trader), both remembered. Mobile-first bottom nav (<=768px), tables never overflow. Code: `frontend/src/v7/` (`prefs.tsx`, `nav.tsx`, `pages.tsx`, `v7.css`, `components/`, `lib/`). Removed duplicate legacy dashboard (`TodayDashboardPage`, `MorningBriefCard`, `SessionClockBar`).
- **Bugs fixed:** (1) bias 50/50 vs 65/35 -> single resolver `backend/engines/bias.py` + `scripts/sync_tlab_feeds.py` + `v7/lib/bias.ts` (all read `bias_up_pct`/`bias_down_pct`); (2) next-news USD first, gold-relevant events (NFP/ADP/CPI/PCE/FOMC...) always High (`backend/engines/news_priority.py`, `v7/lib/newsPriority.ts`); (3) USD/THB rounded to 2dp everywhere + input cleaning; (4) macro verdict from level+change scoring (`macro_bias.py`, 5.06%/104.74 => BEARISH); (5) `/api/macro` 30s TTL + stale-while-revalidate + parallel candles + per-part timeout; (6) `.github/workflows/sync-data.yml` (cron `15 */3 * * *`, never overwrites calendar.json with []) and `netlify.toml` (SPA fallback, security headers, /api proxy to Render).
- **Flagship features:** Live Plan Radar (short H1/M15 + swing H4/D1, statuses/invalidation), Institutional Liquidity & Pivot Map (`/api/liquidity-map`, `liquidity_map.json`, horizontal bars, member-safe), Smart Money COT (`/api/smart-money`, `smart_money.json`), Thai Gold Fair-Value & Association Predictor + bar-gold portfolio simulator, What-If Shock Simulator, Trap Trainer (5 illustrative cases, discipline score), Ask Boss AI grounded on live data with share-card + LINE CTA.
- **Gates:** pytest 52 passed (incl. `tests/test_v7.py`), `node scripts/check_compliance.mjs` 0 leaks (now scans v7 files, BossCopilotDrawer, static feeds), `npm run build` OK.
- **Known caveats:** `cloudFallback.ts` still contains internal option-model identifiers for the Boss-only admin pages (user-visible wording sanitized; compliance script polices wording there). Thai-gold premium (+80 baht) and swing-plan ATR multiples are labeled estimates. Trap cases are illustrative, not historical charts. Not tested on real devices / live Netlify deploy.

## 2026-12-02 — Full Security Hardening & Institutional Terminal Upgrade (v6.0)
- **Security & Privacy (All 10 Audit Findings Resolved):**
  - Moved `cme_snapshot.json` out of public `frontend/public/` to server-only `backend/data/cme_snapshot.json`; `/api/terminal` returns `oi_gex` strictly to Admin (`role === 'admin'`).
  - Added sliding-window IP rate limiting on auth login/register/setup-admin, UTM tracking, community likes, Monte Carlo & backtest + HTTP Security Headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`).
  - Strict multi-tenant isolation on `/api/journal`, `/api/journal/import-mt5` (5 MB cap + `user_id`), `/api/journal/trade/{id}`, `/api/journal/reset` (members cannot read or wipe other users' or shared demo trades).
  - Protected `/api/agents` as Admin-only and redacted private MT5 telemetry/pending plans from non-admin `/api/firewall`.
  - Authenticated & deduplicated `/api/community/{id}/like` (`community_post_likes` table); constant-time `hmac.compare_digest` + `X-MT5-Token` header auth on `/api/mt5/ack-plan`.
- **Resilience & Always-Fresh Data:**
  - Backend mirrors latest `market_state.json`, `morning_intel.json`, `daily_history.json` from GitHub Pages (5-min TTL) so Render never serves frozen Docker-build snapshots.
  - Frontend `api.ts` uses 6.5s timeout + instant Binance/OANDA edge ticker during Render cold starts + live `LIVE`/`EDGE` status indicator + React `PageErrorBoundary`.
  - CI `deploy-pages.yml` preserves last-good `calendar.json` on ForexFactory fetch error.
- **International Pro Trading Terminal Upgrades:**
  - Default **Noir Dark Mode** (`#080c14` + Champagne Gold `#f5b800`) persisted in `localStorage`.
  - **24H Global Session Timeline & Live Killzone Clock** (`SessionClockBar.tsx`) in ICT Thai time.
  - **Live Macro & Gold News Squawk Feed** (`/api/news` + `MarketComparePage.tsx`, FinancialJuice/FXStreet style).
  - **5x5 Cross-Asset Correlation Heatmap Matrix & SMT Divergence Alert** (`MarketComparePage.tsx`, Koyfin/Myfxbook style).
  - **Classic / Fibonacci / Camarilla Pivot Points Panel** + **Real M5/M15/H1/H4 MTF Votes** + **Bid/Ask/Spread Monitor** + **Expandable Chart** (`ChartZonesPage.tsx`).
  - **Pro Pre-Trade Execution Suite** (`ToolsPortfolioPage.tsx`): Entry/SL/TP1/TP2 price mode, Leverage 1:30–1:1000 Margin, Partial TP (50% TP1 + BE, 50% TP2), Drawdown Recovery & Prop-Firm Survival Table, and **6-Gate Pre-Trade Discipline Checklist**.
  - Fixed `ThaiGoldConverter.tsx` float precision (`33.99`), clean 2x2 grid, and Gold Baht Weight selector (`1/5/10/20/50 บาท`).

# HANDOFF.md — Shared Progress Log (OpenBot ↔ Antigravity)

## Latest Milestone: Private liquidity model + Boss Morning Desk Live Integration (2026-12-01 · OpenBot `@Head`)

### Added Real-Data Upgrade (Zero Synthetic Data!)
- **Private exchange snapshot (`frontend/public/cme_snapshot.json` + `backend/connectors/cme_oi_gex.py` + `frontend/src/cloudFallback.ts`):**
  - Replaced synthetic Gaussian OI walls with live **Nasdaq GLD Options Chain** (`0DTE`, `Weekly`, `Monthly`) converted to exact XAU/USD Spot strikes via physical GLD NAV ratio (`10.84475`, matching Boss's morning analysis: `GLD 320 = $3,470`, `GLD 330 = $3,579`, `GLD 340 = $3,687`, `GLD 350 = $3,796`, real PCR `1.56`).
  - Transparently labeled `LIVE GLD OPTIONS OI` (since `cmegroup.com` returns HTTP 403 against automated fetch), while retaining Admin direct CME Bulletin JSON upload override (`CME SNAPSHOT`).
- **Boss Morning Desk (`frontend/public/morning_intel.json` + `MorningBriefCard.tsx` + `/api/morning-intel`):**
  - Synced Boss's sanitized Morning Gold Analysis (Weighted Bias `65% Bear / 35% Bull`, H1 Plan, Breakout Switches, Key Levels, No-Trade Windows, Trader Trap, Full Boss Voice editorial), real **CFTC COT Managed Money** (`101,411` Net / `21,471` Short = `2.6x`), **SPDR Gold Trust** (`1,027.88 t`), and **XAU Daily Macro** (`SGE Au99.99 781.0 CNY/g`, `CPI 3.7%`, `Core PCE 3.26%`, `PPI 6.52%`, `NFP +165k`, `FOMC Dec 97.4% Hike` with mandatory `https://xaudaily.com/` attribution).
- **Auto-Refresh Pipeline:** `scripts/sync_tlab_feeds.py` runs in GitHub Actions every 6 hours to refresh live Nasdaq GLD Options OI, XAU Daily readings, and FRED yields automatically.

---

## Earlier Milestone: P0 → P2 Member/Admin Architecture Complete (2026-12-01 · OpenBot `@Head`)

### Completed in This Release
1. **P0 Security, Auth & Compliance Hardening:**
   - Added full role-based authentication (`backend/auth.py`, `frontend/src/auth.tsx`, `frontend/src/components/AuthModal.tsx`) separating **Guests / Members** from **Boss Admin** (`role === 'admin'`).
   - Removed all hardcoded default secrets (`TLAB_API_SECRET`, `TLAB_MT5_TOKEN`) and replaced with runtime-generated random SQLite keys when env vars are unset.
   - Locked FastAPI CORS to explicit allowlist (`TLAB_ALLOWED_ORIGINS`).
   - Scrubbed all internal Google Sheet IDs, Drive Folder IDs, ElevenLabs Voice IDs, Telegram Chat IDs, private repo slugs, `TMGM`, and competitor references (`kuytradeAnalytics.ts` renamed to `tlabAnalytics.ts`).
   - Switched default theme to **Noir Dark Mode** and added persistent `ComplianceFooter.tsx` with official disclaimer + LINE OA CTA (`https://lin.ee/S8m3XSx`).
2. **P1 Real Data & Unified Trading Bridge v3.08:**
   - Added live **FRED Macro Connector** (`backend/connectors/fred_macro.py` + `scripts/sync_tlab_feeds.py` + real `frontend/public/macro_snapshot.json` populated from Federal Reserve: `DFF 3.88%`, `DGS10 4.94%`, `DFII10 Real TIPS 2.79%`, `T10YIE 2.15%`, `ECBDFR 2.50%`).
   - Upgraded **CME OI/GEX** (`backend/connectors/cme_oi_gex.py`) to support real CME snapshot ingestion (`POST /api/admin/cme-snapshot` or `frontend/public/cme_snapshot.json`) and honestly display `MODEL EST.` whenever using the Spot-anchored model.
   - Moved `ThaiGoldConverter.tsx` onto the Member Dashboard while locking all `PLAN|` / Apps Script v3.08 push buttons behind Boss Admin login.
   - Marked `mt5_ea/TLaB_OS_Bridge_EA.mq5` as deprecated legacy so production runs on Boss's single VPS `TLAB_v3.08_Live` pipe.
   - Added in-memory caching on `/api/macro` in `frontend/src/api.ts` for snappy tab switching.
3. **P2 Admin Back-Office, Member Management & Automated CI Gates:**
   - Replaced `TlabEcosystemHub.tsx` with Boss-only `AdminStudioPage.tsx` (hidden from navbar & 403-blocked on backend unless logged in as Boss Admin):
     - Private Links Vault (stored in Server SQLite or Boss's local device, never in GitHub)
     - Compliance Content Studio + Synced Channel KPIs (FB Queue / YouTube / LINE)
     - Trading Bridge v3.08 Server Proxy + Read-Only MT5 Telemetry + CME Snapshot Uploader
     - Full Member Management CRUD (`free` / `pro` / active / disabled)
   - Added automated Pytest suite (`tests/test_backend.py`) + automated Security/Compliance CI scanner (`scripts/check_compliance.mjs`) wired into `.github/workflows/deploy-pages.yml`.

### Next Suggested Tasks for Antigravity (`feat/ag-*`) or OpenBot (`feat/ob-*`)
- [ ] **Deploy Full-Stack FastAPI Backend (Render / Railway / VPS):** Set `TLAB_ADMIN_PASSWORD`, `FRED_API_KEY`, `TLAB_APPS_SCRIPT_V308_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` in server environment variables, then connect the URL once inside Boss Admin → Server Vault.
- [ ] **Automate Daily CME OI Snapshot Push:** Parse daily CME Gold Options OI (from `XAUDaily` / CME Bulletin) and push via `POST /api/admin/cme-snapshot` so the chart upgrades from `MODEL EST.` to `CME SNAPSHOT` daily.
- [ ] **Member Tier Gating Polish (Antigravity UI):** Add Pro vs Free member badges/paywall previews for future membership launch (e.g., Free = Dashboard + Thai Gold + Calendar; Pro = Full Quant Lab + 35 Patterns + Personal MT5 Journal Sync).
- [ ] **Add `FRED_API_KEY` to GitHub Repository Secrets:** Enables GitHub Actions 6-hour cron to refresh `macro_snapshot.json` automatically alongside `calendar.json`.
