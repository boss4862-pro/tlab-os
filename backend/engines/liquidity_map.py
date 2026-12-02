"""Member-Safe Institutional Liquidity & Pivot Map.

Turns the private exchange snapshot (kept server-side) plus the recent Volume
Profile into *generic* price zones that are safe to publish:

  * NO source names, NO raw contract tables, NO per-strike counts.
  * Only price levels, a 0-100 relative intensity and a short Thai explanation.

The public payload is verified by ``assert_member_safe`` (also used by pytest and
by scripts/check_compliance.mjs on the generated static JSON).
"""
from __future__ import annotations

import json
import math
import re
from datetime import datetime, timedelta, timezone
from typing import Any

THAI_TZ = timezone(timedelta(hours=7))

# Words/patterns that must never reach a public page or public JSON.
FORBIDDEN_PUBLIC = re.compile(
    r"\bCME\b|call[\s_-]*wall|put[\s_-]*wall|max[\s_-]*pain|open[\s_-]*interest|"
    r"(?<![A-Za-z])OI(?![A-Za-z])|(?<![A-Za-z])oi_|_oi(?![A-Za-z])|\bGEX\b|gex_|gamma|"
    r"strike|contracts?|put\s*/\s*call|\bPCR\b|GLD|last\s+trade",
    re.IGNORECASE,
)


def assert_member_safe(payload: Any) -> None:
    """Raise ValueError when the serialised payload leaks a forbidden term."""
    text = json.dumps(payload, ensure_ascii=False)
    m = FORBIDDEN_PUBLIC.search(text)
    if m:
        raise ValueError(f"liquidity payload leaks forbidden term: {m.group(0)!r}")


def _gauss(x: float, mu: float, sigma: float) -> float:
    return math.exp(-0.5 * ((x - mu) / sigma) ** 2)


def _volume_profile(candles: list[dict[str, Any]], lo: float, hi: float, step: float) -> dict[int, float]:
    """Range-spread volume profile (falls back to range weight when volume is missing)."""
    bins: dict[int, float] = {}
    n = int(round((hi - lo) / step)) + 1
    for i in range(n):
        bins[i] = 0.0
    for c in candles:
        try:
            ch, cl = float(c["high"]), float(c["low"])
        except (KeyError, TypeError, ValueError):
            continue
        vol = float(c.get("volume") or 0.0) or max(ch - cl, 0.01)
        a = max(0, int((cl - lo) // step))
        b = min(n - 1, int((ch - lo) // step))
        if b < a:
            continue
        share = vol / (b - a + 1)
        for i in range(a, b + 1):
            bins[i] += share
    return bins


def _round_price(v: float) -> float:
    return round(float(v), 2)


def build_liquidity_map(
    spot: float,
    atr_h1: float,
    candles: list[dict[str, Any]] | None,
    snapshot_levels: list[tuple[float, float, float]] | None,
    max_pain_price: float | None = None,
    pivot_price: float | None = None,
    is_estimated: bool = True,
    as_of: str | None = None,
) -> dict[str, Any]:
    """Build the public payload.

    ``snapshot_levels`` is a list of (price, upper_weight, lower_weight) tuples taken
    from the private snapshot; the weights are only used to rank levels and are never
    emitted.
    """
    candles = candles or []
    atr = max(float(atr_h1 or 0.0), 3.0)
    step = max(5.0, round(atr * 0.5 / 5.0) * 5.0)
    half_span = step * 12
    lo = math.floor((spot - half_span) / step) * step
    hi = math.ceil((spot + half_span) / step) * step
    grid = [lo + i * step for i in range(int(round((hi - lo) / step)) + 1)]

    vp = _volume_profile(candles[-160:], lo, hi, step)
    vp_max = max(vp.values()) or 1.0
    levels = snapshot_levels or []
    wmax = max((u + d for _, u, d in levels), default=0.0) or 1.0
    sigma = max(step * 1.4, atr * 0.9)

    raw_bars: list[float] = []
    for i, price in enumerate(grid):
        snap = sum(((u + d) / wmax) * _gauss(price, p, sigma) for p, u, d in levels)
        raw_bars.append(0.6 * snap + 0.4 * (vp.get(i, 0.0) / vp_max))
    bmax = max(raw_bars) or 1.0

    profile = []
    for price, v in zip(grid, raw_bars):
        side = "at" if abs(price - spot) <= step / 2 else ("above" if price > spot else "below")
        profile.append({"price": _round_price(price), "intensity": int(round(v / bmax * 100)), "side": side})
    profile.sort(key=lambda b: -b["price"])

    # Volume-profile control price (POC) from the recent candles
    poc_i = max(vp, key=lambda k: vp[k]) if vp else None
    poc_price = lo + poc_i * step + step / 2 if poc_i is not None and vp[poc_i] > 0 else None

    recent = candles[-24:]
    swing_hi = max((float(c["high"]) for c in recent), default=spot + atr)
    swing_lo = min((float(c["low"]) for c in recent), default=spot - atr)
    if swing_hi <= spot:
        swing_hi = spot + atr * 0.8
    if swing_lo >= spot:
        swing_lo = spot - atr * 0.8

    def _weight_at(price: float) -> float:
        return sum(((u + d) / wmax) * _gauss(price, p, sigma) for p, u, d in levels)

    def _strongest(side: str) -> float | None:
        cands = [p for p in grid if (p > spot + step * 0.5 if side == "above" else p < spot - step * 0.5)]
        if not cands:
            return None
        if levels:
            return max(cands, key=lambda p: (_weight_at(p), -abs(p - spot)))
        return max(cands, key=lambda p: (vp.get(int(round((p - lo) / step)), 0.0), -abs(p - spot)))

    zones: list[dict[str, Any]] = []

    def add(kind: str, kind_th: str, low: float, high: float, strength: float, headline: str, explain: str) -> None:
        mid = (low + high) / 2.0
        zones.append({
            "id": f"{kind}-{int(round(mid))}",
            "kind": kind,
            "kind_th": kind_th,
            "low": _round_price(low),
            "high": _round_price(high),
            "mid": _round_price(mid),
            "side": "above" if mid > spot + step / 2 else ("below" if mid < spot - step / 2 else "at"),
            "distance": _round_price(mid - spot),
            "strength": int(max(5, min(100, round(strength)))),
            "headline_th": headline,
            "explain_th": explain,
        })

    up = _strongest("above")
    dn = _strongest("below")
    if up is not None:
        add(
            "reversal", "จุดกลับตัวสถาบัน (Reversal Zone)", up - step / 2, up + step / 2,
            100 * _weight_at(up) / max(1e-9, max(_weight_at(p) for p in grid)) if levels else 60,
            "แนวต้านสำคัญด้านบน",
            "ราคามักชะลอและกลับตัวแถวนี้ เพราะมีออเดอร์ฝั่งขายสะสมหนาแน่น — ถ้าราคาปิดทะลุยืนได้ ค่อยเปลี่ยนมุมมอง",
        )
    if dn is not None:
        add(
            "reversal", "จุดกลับตัวสถาบัน (Reversal Zone)", dn - step / 2, dn + step / 2,
            100 * _weight_at(dn) / max(1e-9, max(_weight_at(p) for p in grid)) if levels else 60,
            "แนวรับสำคัญด้านล่าง",
            "ราคามักเด้งแถวนี้ เพราะมีแรงซื้อสะสมหนาแน่น — ถ้าหลุดแล้วปิดใต้โซน ให้ระวังไหลต่อ",
        )
    pad = max(atr * 0.35, step * 0.4)
    add(
        "stop_hunt", "โซนดักสภาพคล่อง (Stop Hunt)", swing_hi, swing_hi + pad, 70,
        "หลังจุดสูงล่าสุด",
        "จุดตัดขาดทุนของคนเล่นสวนทางกองอยู่เหนือจุดสูงล่าสุด ราคามักกวาดขึ้นมาแตะแล้วกลับลง — อย่าไล่ตามแท่งแรกที่ทะลุ",
    )
    add(
        "stop_hunt", "โซนดักสภาพคล่อง (Stop Hunt)", swing_lo - pad, swing_lo, 70,
        "ใต้จุดต่ำล่าสุด",
        "จุดตัดขาดทุนของคนซื้อกองอยู่ใต้จุดต่ำล่าสุด ราคามักกวาดลงไปแตะแล้วเด้งกลับ — รอแท่งปิดยืนยันก่อนตัดสินใจ",
    )

    anchors = [p for p in (max_pain_price, poc_price) if p is not None]
    magnet_price: float | None = None
    if anchors:
        magnet_price = sum(anchors) / len(anchors)
        add(
            "magnet", "จุดสมดุลแม่เหล็ก (Price Magnet)", magnet_price - atr * 0.2, magnet_price + atr * 0.2, 80,
            "จุดที่ราคามักกลับมาเฉลี่ย",
            "ราคามักถูกดึงกลับมาแถวนี้เมื่อวิ่งออกไปไกล เหมาะใช้ประเมินว่าราคาตึงเกินไปหรือยัง",
        )
    pivot_note = None
    if pivot_price is not None:
        add(
            "pivot", "จุดเปลี่ยนเกม (Pivot)", pivot_price - atr * 0.15, pivot_price + atr * 0.15, 75,
            "เส้นแบ่งอารมณ์ตลาด",
            "เหนือเส้นนี้ตลาดมักแกว่งในกรอบและเด้งกลับ ใต้เส้นนี้ราคามีโอกาสวิ่งแรงต่อเนื่อง",
        )
        pivot_note = (
            "ราคาอยู่เหนือจุดเปลี่ยนเกม ตลาดมักแกว่งในกรอบ" if spot >= pivot_price
            else "ราคาอยู่ใต้จุดเปลี่ยนเกม ระวังการวิ่งแรงต่อเนื่อง"
        )

    zones.sort(key=lambda z: abs(z["distance"]))
    zones = zones[:7]

    nearest_up = next((z for z in sorted(zones, key=lambda z: z["distance"]) if z["distance"] > 0), None)
    nearest_dn = next((z for z in sorted(zones, key=lambda z: -z["distance"]) if z["distance"] < 0), None)
    reading = "ราคาปัจจุบัน {s:.2f}".format(s=spot)
    if nearest_up:
        reading += f" · ด้านบนใกล้สุด {nearest_up['mid']:.0f} ({nearest_up['kind_th'].split(' (')[0]})"
    if nearest_dn:
        reading += f" · ด้านล่างใกล้สุด {nearest_dn['mid']:.0f} ({nearest_dn['kind_th'].split(' (')[0]})"

    payload = {
        "schema": "tlab-liquidity-map-v1",
        "member_safe": True,
        "spot": _round_price(spot),
        "step": step,
        "as_of": as_of or datetime.now(THAI_TZ).strftime("%Y-%m-%d %H:%M น."),
        "badge": "MODEL EST." if is_estimated else "SNAPSHOT",
        "badge_note_th": (
            "ประมาณการจากโครงสร้างราคาและปริมาณซื้อขายล่าสุด" if is_estimated
            else "ประมวลจากข้อมูลสถาบันล่าสุดร่วมกับโครงสร้างราคา (ไม่ใช่ข้อมูลเรียลไทม์)"
        ),
        "zones": zones,
        "profile": profile,
        "magnet": (
            {"price": _round_price(magnet_price), "distance": _round_price(magnet_price - spot)}
            if magnet_price is not None else None
        ),
        "pivot_note_th": pivot_note,
        "reading_th": reading,
        "disclaimer_th": "บทวิเคราะห์นี้จัดทำขึ้นเพื่อเป็นข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน",
    }
    assert_member_safe(payload)
    return payload


def levels_from_oi_model(oi_gex: dict[str, Any] | None) -> tuple[list[tuple[float, float, float]], float | None, float | None]:
    """Extract (levels, max_pain_price, pivot_price) from the private model dict."""
    if not oi_gex:
        return [], None, None
    levels = [
        (float(s["cfd_price"]), float(s.get("call_oi", 0)), float(s.get("put_oi", 0)))
        for s in (oi_gex.get("strikes") or [])
        if s.get("cfd_price") is not None
    ]
    mp = (oi_gex.get("max_pain") or {}).get("cfd_price")
    pv = oi_gex.get("gamma_flip_cfd")
    return levels, (float(mp) if mp is not None else None), (float(pv) if pv is not None else None)
