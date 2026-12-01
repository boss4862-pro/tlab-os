import asyncio
import json
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from backend.config import BASE_DIR, settings
from backend.database import get_setting

THAI_TZ = timezone(timedelta(hours=7))

FRED_SERIES = {
    "fed_rate": ("DFF", "Federal Funds Effective Rate", "%"),
    "us10y": ("DGS10", "US 10-Year Treasury Yield", "%"),
    "real_yield_10y": ("DFII10", "US 10-Year Real TIPS Yield", "%"),
    "breakeven_10y": ("T10YIE", "10-Year Breakeven Inflation", "%"),
    "yield_curve_10y2y": ("T10Y2Y", "US 10Y-2Y Yield Spread", "%"),
    "dxy_broad": ("DTWEXBGS", "Nominal Broad US Dollar Index", "idx"),
    "vix_close": ("VIXCLS", "CBOE Volatility Index (VIX)", "idx"),
    "fed_balance_sheet": ("WALCL", "Fed Total Assets (Balance Sheet)", "M$"),
    "ecb_rate": ("ECBDFR", "ECB Deposit Facility Rate", "%"),
}

_FRED_CACHE: dict[str, Any] = {"ts": 0.0, "data": None}
CACHE_TTL_SEC = 900.0  # 15 minutes


def _load_static_macro_snapshot() -> dict[str, Any] | None:
    path = BASE_DIR / "frontend" / "public" / "macro_snapshot.json"
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and data.get("series"):
            return data
    except Exception:
        pass
    return None


def _build_central_banks(series: dict[str, Any]) -> list[dict[str, Any]]:
    fed = series.get("fed_rate", {})
    ecb = series.get("ecb_rate", {})
    fed_val = f"{fed['value']:.2f}%" if fed.get("value") is not None else "3.75%"
    ecb_val = f"{ecb['value']:.2f}%" if ecb.get("value") is not None else "2.25%"
    fed_src = f"FRED ({fed['date']})" if fed.get("date") else "Reference"
    ecb_src = f"FRED ({ecb['date']})" if ecb.get("date") else "Reference"

    return [
        {
            "ccy": "USD",
            "bank": "Federal Reserve (Fed)",
            "rate": fed_val,
            "source": fed_src,
            "is_live": bool(fed.get("date")),
            "bias": "Data-Dependent",
            "goldImpact": "กดดันทองหากคงดอกเบี้ยสูง / หนุนทองแรงหากส่งสัญญาณลดดอกเบี้ย",
        },
        {
            "ccy": "EUR",
            "bank": "European Central Bank (ECB)",
            "rate": ecb_val,
            "source": ecb_src,
            "is_live": bool(ecb.get("date")),
            "bias": "Neutral-Dovish",
            "goldImpact": "ยูโรแข็ง = กด DXY ลง = หนุน XAUUSD ทางอ้อม",
        },
        {
            "ccy": "GBP",
            "bank": "Bank of England (BoE)",
            "rate": "3.75%",
            "source": "Reference",
            "is_live": False,
            "bias": "Cautious",
            "goldImpact": "เงินเฟ้อบริการอังกฤษสูง คอยคุมความผันผวนช่วงเปิดลอนดอน",
        },
        {
            "ccy": "JPY",
            "bank": "Bank of Japan (BoJ)",
            "rate": "0.75%",
            "source": "Reference",
            "is_live": False,
            "bias": "Gradual Normalization",
            "goldImpact": "เยนแข็งฉับพลัน + Unwind Carry Trade มักดึงแรงซื้อ Safe-Haven",
        },
        {
            "ccy": "CHF",
            "bank": "Swiss National Bank (SNB)",
            "rate": "0.25%",
            "source": "Reference",
            "is_live": False,
            "bias": "Safe-Haven Watch",
            "goldImpact": "ฟรังก์สวิสแข็งตัวพร้อมทองคำในภาวะ Risk-Off โลก",
        },
        {
            "ccy": "AUD",
            "bank": "Reserve Bank of Australia (RBA)",
            "rate": "3.60%",
            "source": "Reference",
            "is_live": False,
            "bias": "Neutral",
            "goldImpact": "สกุลเงินสินค้าโภคภัณฑ์ สัมพันธ์เชิงบวกกับโลหะมีค่า",
        },
        {
            "ccy": "CAD",
            "bank": "Bank of Canada (BoC)",
            "rate": "2.25%",
            "source": "Reference",
            "is_live": False,
            "bias": "Neutral",
            "goldImpact": "สะท้อนวัฏจักรดอกเบี้ยอเมริกาเหนือและราคาน้ำมันดิบ",
        },
        {
            "ccy": "CNY",
            "bank": "People’s Bank of China (PBoC)",
            "rate": "3.00% LPR",
            "source": "Reference",
            "is_live": False,
            "bias": "Stimulus + Reserve Gold",
            "goldImpact": "แรงซื้อทองคำสำรองธนาคารกลางจีนช่วยพยุงฐานราคาทองระยะยาว",
        },
    ]


async def fetch_fred_macro(force: bool = False) -> dict[str, Any]:
    now = time.time()
    if not force and _FRED_CACHE["data"] and (now - _FRED_CACHE["ts"]) < CACHE_TTL_SEC:
        return _FRED_CACHE["data"]

    api_key = get_setting("fred_api_key", "") or settings.fred_api_key
    series_out: dict[str, Any] = {}

    cosd = (datetime.now(timezone.utc) - timedelta(days=90)).strftime("%Y-%m-%d")
    async with httpx.AsyncClient(timeout=8.0) as client:
        for key, (sid, label, unit) in FRED_SERIES.items():
            fetched = False
            if api_key:
                try:
                    r = await client.get(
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
                            fetched = True
                except Exception:
                    pass
            if not fetched:
                try:
                    def _fetch_csv(series_code: str, start_date: str) -> str:
                        with urllib.request.urlopen(
                            f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_code}&cosd={start_date}",
                            timeout=8,
                        ) as resp:
                            return resp.read().decode("utf-8", errors="ignore")

                    csv_text = await asyncio.to_thread(_fetch_csv, sid, cosd)
                    if "," in csv_text:
                        valid_rows = [
                            (parts[0].strip(), float(parts[1].strip()))
                            for line in csv_text.strip().splitlines()[1:]
                            if len(parts := line.split(",")) >= 2 and parts[1].strip() not in ("", ".")
                        ]
                        if valid_rows:
                            cur_d, cur_v = valid_rows[-1]
                            series_out[key] = {
                                "series_id": sid,
                                "label": label,
                                "unit": unit,
                                "value": round(cur_v, 3),
                                "date": cur_d,
                                "is_live": True,
                            }
                except Exception:
                    continue

    if series_out:
        result = {
            "source": "FRED Live API" if api_key else "FRED Official Public CSV",
            "is_live": True,
            "updated_at": datetime.now(THAI_TZ).strftime("%Y-%m-%d %H:%M น."),
            "series": series_out,
            "central_banks": _build_central_banks(series_out),
        }
        _FRED_CACHE["ts"] = now
        _FRED_CACHE["data"] = result
        return result

    snap = _load_static_macro_snapshot()
    if snap:
        s = snap.get("series", {})
        result = {
            "source": snap.get("source", "FRED Daily Snapshot"),
            "is_live": bool(s),
            "updated_at": snap.get("updated_at", ""),
            "series": s,
            "central_banks": _build_central_banks(s),
        }
        _FRED_CACHE["ts"] = now
        _FRED_CACHE["data"] = result
        return result

    return {
        "source": "Reference Fallback (Add FRED_API_KEY for live yields)",
        "is_live": False,
        "updated_at": datetime.now(THAI_TZ).strftime("%Y-%m-%d %H:%M น."),
        "series": {},
        "central_banks": _build_central_banks({}),
    }
