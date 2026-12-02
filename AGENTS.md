# AGENTS.md — Antigravity & OpenBot Collaboration Rules (`boss4862-pro/tlab-os`)

This repository is a **public** web application for **Trade Like a Boss (TLaB OS)** designed for **Members** (public/authenticated trading terminal) with a strictly isolated **Boss Admin Back-Office** (protected by role-based login).

## 1. Security & Privacy Hard Rules (CI Enforced!)
`node scripts/check_compliance.mjs` runs on every push/PR and **blocks deployment** if violated:
- **NEVER commit internal URLs or IDs:** No Google Sheet IDs, Google Drive folder IDs, private GitHub repo names, Telegram Chat IDs, or ElevenLabs Voice IDs in source code. Boss manages private links exclusively inside Boss Admin Back-Office (stored in Server SQLite or Boss's local device vault).
- **NEVER commit hardcoded secrets or default tokens:** All secrets (`TLAB_API_SECRET`, `TLAB_MT5_TOKEN`, `TLAB_ADMIN_PASSWORD`, `FRED_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TLAB_APPS_SCRIPT_V308_URL`) come from environment variables or runtime-generated SQLite keys.
- **Role Isolation:** Any back-office feature (sending `PLAN|` to Trading Bridge v3.08, Content Studio, Private Links, Member Management, CME Snapshot upload) MUST live under `role === 'admin'` (`require_admin` on backend, `isAdmin` on frontend) and be completely hidden from Guests & Members.

## 2. Brand & Compliance Rules (Trade Like a Boss)
- Default UI is **Clean Editorial Finance (Light)**; users can switch in 1 click to Editorial Dark or the **Institutional Quant Terminal** (Obsidian `#050608` + gold `#f5b800`). Choice persists in `localStorage` (`tlab_v7_visual`, `tlab_v7_theme`). Persona switch (ทองแท่งไทย 96.5% / XAU/USD trader) persists in `tlab_v7_persona`.
- Raw option-market data (CME, Open Interest, OI, GEX, Call/Put Wall, Max Pain, strikes) must never reach member pages, static feeds or frontend code under `frontend/src/v7/`. Use only the member-safe zones from `/api/liquidity-map` (`backend/engines/liquidity_map.py`, guarded by `assert_member_safe`).
- **Zero competitor leaks:** Never reference third-party competitor names in filenames, comments, or UI.
- **Zero forbidden words in public UI/captions:** Never use `TMGM`, `ดูแลพอร์ต` (use `ดูแลบัญชี`), `@tradelikeaboss` (always use `https://lin.ee/S8m3XSx`), or guaranteed-profit claims.
- **Honest Data Badges:** Live exchange/FRED/CFTC data gets a `LIVE` / `FRED` badge; estimated Black-Scholes OI/GEX models MUST clearly show `MODEL EST.` until a real CME snapshot is loaded.
- **Required Risk Disclaimer:** Always keep `"บทวิเคราะห์นี้จัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน"` visible in `ComplianceFooter.tsx`.

## 3. Single Execution Pipe (No Duplicate MT5 EAs)
- Production trading runs on ONE pipe: **Apps Script Trading Bridge v3.08 → VPS `TLAB_v3.08_Live` EA**.
- `mt5_ea/TLaB_OS_Bridge_EA.mq5` is **deprecated legacy** — do not ask Boss to attach it on the same account as `TLAB_v3.08_Live`.

## 4. Antigravity ↔ OpenBot Division of Labor & Git Discipline
- **Antigravity (Cloud Devbox / UI & Frontend):** Use branch `feat/ag-<topic>`. Best for React UI/UX, chart components, layout polish, and rapid frontend prototyping.
- **OpenBot (`@Head` + 11 Agents on BOSSPC):** Use branch `feat/ob-<topic>`. Best for real TLAB data feeds (`FRED`, `XAUDaily`, `MT5ReadOnly`, `Google Sheets`, `YouTube`, `LINE`), security/compliance QA, backend auth/API, Pytest verification, and PR review/merge.
- **Always read and update `HANDOFF.md`** before starting and after finishing any feature branch.
- **Before merging to `main`:** Pass all 3 gates locally and in GitHub Actions:
  1. `pytest tests/test_backend.py`
  2. `node scripts/check_compliance.mjs`
  3. `cd frontend && npm ci && npm run build`
