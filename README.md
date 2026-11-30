# Trade Like a Boss (TLaB OS)

Institutional Gold & Multi-Market Decision, **CME OI/GEX**, **SMC/ICT**, **Deterministic Quant (`tlab-calc`)**, **Visual Strategy Circuit Backtester**, **Closed-Loop MT5 EA Risk Firewall**, and **Official MCP Server**.

---

## Live Cloud Deployments

### 1. Live Public Web App (GitHub Pages — Auto-Deployed)
👉 **https://boss4862-pro.github.io/tlab-os/**

### 2. 1-Click Full-Stack Cloud Deploy (FastAPI + Live Swissquote/CFTC/ForexFactory + SQLite + MT5 EA Bridge + Telegram)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/boss4862-pro/tlab-os)

- **Render Blueprint:** ใช้ไฟล์ [`render.yaml`](./render.yaml) + [`Dockerfile`](./Dockerfile) อัตโนมัติ (Free Tier ได้เลย)
- **Railway:** เชื่อม Repo `boss4862-pro/tlab-os` ระบบจะอ่าน [`railway.json`](./railway.json) + [`Dockerfile`](./Dockerfile) อัตโนมัติ
- **Docker Self-Host / VPS:**
  ```bash
  docker build -t tlab-os .
  docker run -p 8000:8000 --env-file .env.example tlab-os
  ```

---

## โครงสร้างระบบทั้งหมด
- `backend/` — FastAPI Server + Live Connectors (`Swissquote Live5 BBO`, `OKX/Kraken OHLCV`, `Official CFTC COT`, `ForexFactory Calendar`, `Telegram Bot API`) + Deterministic Engines (`CME OI/GEX`, `SMC/ICT + 4-Step MSS + 25 EV Patterns`, `tlab-calc`, `Visual Strategy Circuit Backtester`, `MT5 Risk Firewall & Journal Tilt Forensics`, `11-Agent Boss War Room`)
- `frontend/` — React + TypeScript + TradingView `lightweight-charts` v5 + Installable Mobile PWA
- `mcp_server/` — Official Model Context Protocol Server (`tlab_mcp_server.py`) พร้อม `claude_desktop_config.json` รวม 8 เครื่องมือ across 4 domains (`tlab-intel`, `tlab-calc`, `tlab-backtest`, `tlab-guard`)
- `mt5_ea/` — Compilable MetaTrader 5 Expert Advisor (`TLaB_OS_Bridge_EA.mq5`) สำหรับเชื่อม Closed-Loop Heartbeat + Local Firewall + Auto-BreakEven

## การรันบนเครื่อง (Local Quick Start)
```bash
git clone https://github.com/boss4862-pro/tlab-os.git
cd tlab-os
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cd frontend && npm ci && npm run build && cd ..
cp .env.example .env
./start.sh
```

## การเชื่อมต่อ Connectors ทั้งหมด
1. **Live Market Feeds (ทำงานทันทีไม่ต้องใช้ API Key):** Swissquote Live5 BBO, OKX/Kraken OHLCV, Official CFTC COT Socrata API, ForexFactory Economic Calendar
2. **Telegram Bot (`tlab-cloud-automation`):** ใส่ `TELEGRAM_BOT_TOKEN` และ `TELEGRAM_CHAT_ID` ในแท็บ **Boss Desk & Connectors / MCP** หรือใน Environment Variables ของ Render/Railway
3. **MetaTrader 5 EA (`tlab-studio-kit`):** คัดลอก `mt5_ea/TLaB_OS_Bridge_EA.mq5` ไปใส่ `MQL5/Experts/` -> เพิ่ม URL เซิร์ฟเวอร์ใน `MT5 → Tools → Options → Expert Advisors → Allow WebRequest` -> ใส่ Bridge Token ให้ตรงกัน
4. **Claude Desktop / Cursor / OpenBot MCP:** คัดลอก JSON จาก `mcp_server/claude_desktop_config.json` ไปวางใน MCP config ของเครื่องมือ AI ที่ใช้งาน
