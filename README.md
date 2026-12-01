# Trade Like a Boss (TLaB OS)

Member-ready **Gold & Macro Decision Terminal** with strictly isolated **Boss Admin Back-Office (Role-Based Login)**, live **FRED Official Yields**, **CME OI/GEX (Snapshot + Honest Estimated Model)**, **SMC/ICT**, **Deterministic Quant (`tlab-calc`)**, **Thai Gold 96.5% Live Converter**, and **Trading Bridge v3.08** integration.

---

## Live Cloud Deployments

### 1. Live Public Member Web App (GitHub Pages — Auto-Deployed)
- **https://boss4862-pro.github.io/tlab-os/**
- Default **Noir Dark Mode**, Member Login/Register modal, Thai Gold 96.5% Live Converter, and persistent TLAB Risk Disclaimer.
- **Boss Admin Back-Office** is hidden from Guests & Members and unlocks strictly via Admin Login.

### 2. Full-Stack Backend Deploy (FastAPI + Auth JWT + Live FRED + SQLite + Trading Bridge v3.08 Proxy)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/boss4862-pro/tlab-os)

- Configure environment variables from [`.env.example`](./.env.example) (`TLAB_ADMIN_PASSWORD`, `FRED_API_KEY`, `TLAB_ALLOWED_ORIGINS`, `TLAB_APPS_SCRIPT_V308_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`).
- Zero secrets or internal workspace links are committed in this repository.

---

## Architecture & Roles

| Layer | Visibility | Capabilities |
|---|---|---|
| **Guest / Member Terminal** | Public / Member Login | Gold Command HQ, Thai Gold 96.5% Converter, Spot & OI/GEX Chart (`LIVE` / `MODEL EST.` badges), 18 Candlesticks + 35 Patterns, v3.08 Educational Levels, Market & FRED Macro/News, Quant Lab, Personal Journal & Risk Firewall |
| **Boss Admin Back-Office** | **Boss Admin Only** (`role === 'admin'`, 403 for Members) | Private Workspace Links Vault, Compliance Content Studio, Synced Ops KPIs (Queue / YouTube / LINE / MT5 Read-Only), Single-Pipe Trading Bridge v3.08 Push, Real CME OI Snapshot Upload, Member Management (`Free` / `Pro` CRUD) |

## Repository Structure
- `backend/` — FastAPI Server, PBKDF2 + HS256 Auth (`auth.py`), Live FRED Connector (`connectors/fred_macro.py`), CME OI/GEX (`connectors/cme_oi_gex.py`), Deterministic Engines (`engines/`), SQLite (`database.py`)
- `frontend/` — React 19 + TypeScript + Vite + TradingView `lightweight-charts` v5 + Auth Context & Role-Gated Admin Studio
- `scripts/` — `check_compliance.mjs` (CI security/privacy/brand gate), `sync_tlab_feeds.py` (FRED snapshot updater), `push_local_tlab_sync.py` (sanitized local ops sync)
- `tests/` — Pytest suite (`tests/test_backend.py`) verifying Auth, Admin/Member isolation, CME Snapshot vs Model labelling, and deterministic Quant math
- `mcp_server/` — Official Model Context Protocol Server (`tlab_mcp_server.py`)
- `AGENTS.md` & `HANDOFF.md` — Shared collaboration rules & handoff log for Antigravity + OpenBot

## Verification Gates
```bash
node scripts/check_compliance.mjs
PYTHONPATH=. pytest -v tests/test_backend.py
cd frontend && npm ci && npm run build
```
