# Trade Like a Boss (TLaB OS)

Member-ready **Gold & Macro Decision Terminal**: Thai Gold 96.5% converter, gold plans, member-safe liquidity zones, FRED macro, SMC/ICT, deterministic quant (`tlab-calc`) and a personal journal, with an isolated Boss Admin back-office.

---

## Live Deployment

- **Web app:** https://tradelikeaboss.pages.dev (Cloudflare Pages, auto-deploys from `main`, root `frontend`, output `dist`)
- **Data & auth:** Supabase (Postgres + Auth + Edge Functions). Schema lives in `supabase/migrations/`, functions in `supabase/functions/`; the Supabase GitHub integration applies them on push to `main`.
- **Static feeds:** `frontend/public/*.json` are refreshed 3x/day by `scripts/sync_tlab_feeds.py` and also pushed to the `sync-feeds` Edge Function when `SUPABASE_URL` + `TLAB_SYNC_SECRET` are set.
- The legacy FastAPI backend (`backend/`, `render.yaml`) is kept for rollback only; Render auto-deploy is off.
- Secrets live only in Cloudflare/Supabase/GitHub settings. The browser gets the Supabase publishable key only; Row Level Security limits each member to their own rows.

---

## Architecture & Roles

| Layer | Visibility | Capabilities |
|---|---|---|
| **Guest / Member Terminal** | Public / Supabase login | Gold plans, Thai Gold 96.5% converter, member-safe liquidity zones, 18 candlesticks + 35 patterns, macro & news, quant lab, personal journal & risk firewall |
| **Boss Admin Back-Office** | Admin role only (`profiles.role = 'admin'`) | Private links vault, content studio, ops KPIs, Trading Bridge v3.08 push, member management |

## Repository Structure
- `backend/` — FastAPI Server, PBKDF2 + HS256 Auth (`auth.py`), Live FRED Connector (`connectors/fred_macro.py`), Deterministic Engines (`engines/`), SQLite (`database.py`)
- `frontend/` — React 19 + TypeScript + Vite + TradingView `lightweight-charts` v5 + Auth Context & Role-Gated Admin Studio
- `scripts/` — `check_compliance.mjs` (CI security/privacy/brand gate), `sync_tlab_feeds.py` (FRED snapshot updater), `push_local_tlab_sync.py` (sanitized local ops sync)
- `tests/` — Pytest suite (`tests/test_backend.py`) verifying Auth, Admin/Member isolation, and deterministic Quant math
- `mcp_server/` — Official Model Context Protocol Server (`tlab_mcp_server.py`)
- `AGENTS.md` & `HANDOFF.md` — Shared collaboration rules & handoff log for Antigravity + OpenBot

## Verification Gates
```bash
node scripts/check_compliance.mjs
PYTHONPATH=. pytest -v tests/test_backend.py
cd frontend && npm ci && npm run build
```
