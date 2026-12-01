#!/usr/bin/env python3
"""
Sync live FRED Macro Snapshot (+ optional Backend Ops Sync) for TLaB OS.
- Reads FRED_API_KEY from environment variable (GitHub Actions / Render / local env).
- On Windows BOSSPC, optionally reads DPAPI-encrypted FRED key from %LOCALAPPDATA%\\TLAB\\secrets\\FRED_API_KEY.dpapi
  in memory only (never printed or committed).
- Writes frontend/public/macro_snapshot.json so static GitHub Pages & Backend both serve genuine FRED yields & Fed/ECB rates.
"""
import json
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
OUT_MACRO = ROOT / "frontend" / "public" / "macro_snapshot.json"
THAI_TZ = timezone(timedelta(hours=7))

FRED_SERIES = {
    "fed_rate": ("DFF", "Federal Funds Effective Rate", "%"),
    "us10y": ("DGS10", "US 10-Year Treasury Yield", "%"),
    "real_yield_10y": ("DFII10", "US 10-Year Real TIPS Yield", "%"),
    "breakeven_10y": ("T10YIE", "10-Year Breakeven Inflation", "%"),
    "dxy_broad": ("DTWEXBGS", "Nominal Broad US Dollar Index", "idx"),
    "ecb_rate": ("ECBDFR", "ECB Deposit Facility Rate", "%"),
}


def _resolve_fred_key() -> str:
    env_key = os.getenv("FRED_API_KEY", "").strip()
    if env_key:
        return env_key
    if sys.platform == "win32":
        dpapi_path = Path(os.getenv("LOCALAPPDATA", "")) / "TLAB" / "secrets" / "FRED_API_KEY.dpapi"
        if dpapi_path.exists():
            ps = (
                "Add-Type -AssemblyName System.Security; "
                f"$b = [System.IO.File]::ReadAllBytes('{dpapi_path}'); "
                "$u = [System.Security.Cryptography.ProtectedData]::Unprotect($b, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser); "
                "[System.Text.Encoding]::UTF8.GetString($u)"
            )
            try:
                res = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, timeout=10)
                if res.returncode == 0 and res.stdout.strip():
                    return res.stdout.strip()
            except Exception:
                pass
    return ""


def fetch_fred_snapshot() -> dict:
    api_key = _resolve_fred_key()
    series_out = {}
    if not api_key:
        print("FRED_API_KEY not found; skipping live FRED fetch.")
        return {}

    with httpx.Client(timeout=12.0) as client:
        for key, (sid, label, unit) in FRED_SERIES.items():
            try:
                r = client.get(
                    "https://api.stlouisfed.org/fred/series/observations",
                    params={
                        "series_id": sid,
                        "api_key": api_key,
                        "file_type": "json",
                        "sort_order": "desc",
                        "limit": 5,
                    },
                )
                if r.status_code == 200:
                    obs = r.json().get("observations", [])
                    valid = next((o for o in obs if o.get("value") not in (None, "", ".")), None)
                    if valid:
                        series_out[key] = {
                            "series_id": sid,
                            "label": label,
                            "unit": unit,
                            "value": round(float(valid["value"]), 3),
                            "date": valid["date"],
                            "is_live": True,
                        }
            except Exception as exc:
                print(f"Warn: FRED {sid} failed: {exc}")

    if not series_out:
        return {}

    payload = {
        "source": "FRED Official API Snapshot",
        "updated_at": datetime.now(THAI_TZ).strftime("%Y-%m-%d %H:%M น."),
        "series": series_out,
    }
    OUT_MACRO.parent.mkdir(parents=True, exist_ok=True)
    OUT_MACRO.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_MACRO.name} with {len(series_out)} live FRED series.")
    return payload


if __name__ == "__main__":
    fetch_fred_snapshot()
