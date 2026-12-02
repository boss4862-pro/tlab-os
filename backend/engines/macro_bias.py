"""Macro tailwind/headwind verdict for gold that cannot contradict its own inputs.

Old logic scored only the *day change* of DXY / US10Y, so a 5.06% US10Y with a
104.7 dollar index could still be labelled "macro supports gold". The score now
mixes LEVELS (what gold actually trades against) with CHANGES.
"""
from __future__ import annotations

from typing import Any


def _price(block: Any) -> float | None:
    try:
        if isinstance(block, dict):
            return float(block.get("price"))
        return float(block) if block is not None else None
    except (TypeError, ValueError):
        return None


def _chg(block: Any) -> float:
    try:
        return float(block.get("change_pct") or 0.0) if isinstance(block, dict) else 0.0
    except (TypeError, ValueError):
        return 0.0


def compute_macro_bias(dxy: Any = None, us10y: Any = None, vix: Any = None, silver: Any = None) -> dict[str, Any]:
    """Return {bias, verdict_th, score, reasons_th}. bias in BULLISH/BEARISH/NEUTRAL."""
    score = 0
    reasons: list[str] = []

    y = _price(us10y)
    if y is not None:
        if y >= 4.75:
            score -= 2
            reasons.append(f"ผลตอบแทนพันธบัตรสหรัฐฯ 10 ปี {y:.2f}% อยู่ระดับสูง กดดันทอง")
        elif y >= 4.4:
            score -= 1
            reasons.append(f"ผลตอบแทนพันธบัตร 10 ปี {y:.2f}% ค่อนข้างสูง")
        elif y <= 3.9:
            score += 2
            reasons.append(f"ผลตอบแทนพันธบัตร 10 ปี {y:.2f}% ต่ำ หนุนทอง")
        elif y <= 4.2:
            score += 1
            reasons.append(f"ผลตอบแทนพันธบัตร 10 ปี {y:.2f}% ลดลง หนุนทอง")
        yc = _chg(us10y)
        if yc <= -1.0:
            score += 1
            reasons.append("ยีลด์ลดลงในวันนี้")
        elif yc >= 1.0:
            score -= 1
            reasons.append("ยีลด์เพิ่มขึ้นในวันนี้")

    d = _price(dxy)
    if d is not None:
        if d >= 104.0:
            score -= 2
            reasons.append(f"ดัชนีดอลลาร์ {d:.2f} แข็งค่า กดดันทอง")
        elif d >= 102.5:
            score -= 1
            reasons.append(f"ดัชนีดอลลาร์ {d:.2f} ค่อนข้างแข็ง")
        elif d <= 99.0:
            score += 2
            reasons.append(f"ดัชนีดอลลาร์ {d:.2f} อ่อนค่า หนุนทอง")
        elif d <= 100.5:
            score += 1
            reasons.append(f"ดัชนีดอลลาร์ {d:.2f} ค่อนข้างอ่อน")
        dc = _chg(dxy)
        if dc <= -0.2:
            score += 1
            reasons.append("ดอลลาร์อ่อนลงในวันนี้")
        elif dc >= 0.2:
            score -= 1
            reasons.append("ดอลลาร์แข็งขึ้นในวันนี้")

    sc = _chg(silver)
    if sc >= 0.8:
        score += 1
        reasons.append("เงินนำตลาดโลหะมีค่าขึ้น")
    elif sc <= -0.8:
        score -= 1
        reasons.append("เงินร่วง ตลาดโลหะมีค่าอ่อนแรง")

    if _chg(vix) >= 8.0:
        score += 1
        reasons.append("ความกลัวตลาดพุ่ง (VIX) มีแรงซื้อที่หลบภัย")

    if score >= 2:
        bias, verdict = "BULLISH", "มหภาคหนุนทอง — ดอลลาร์และยีลด์เอื้อให้ทองขึ้น"
    elif score <= -2:
        bias, verdict = "BEARISH", "มหภาคกดดันทอง — ดอลลาร์และ/หรือยีลด์อยู่ระดับสูง"
    else:
        bias, verdict = "NEUTRAL", "มหภาคเป็นกลาง — ปัจจัยหนุนและกดดันหักล้างกัน"
    return {"bias": bias, "verdict_th": verdict, "score": score, "reasons_th": reasons}
