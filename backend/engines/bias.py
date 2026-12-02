"""Single source of truth for the morning Up/Down bias (bull_pct / bear_pct).

The morning analysis hand-off sometimes carries the weights only as prose
("ให้น้ำหนักฝั่งลง 65% / ฝั่งขึ้น 35%") while the numeric fields are missing or
left at the 50/50 default. Every card (sync script, API, frontend) must show the
same split, so all of them go through ``resolve_bias_pct``.
"""
from __future__ import annotations

import re
from typing import Any

_NUM = r"(\d{1,3}(?:\.\d+)?)\s*%"
_UP_WORDS = r"(?:ฝั่งขึ้น|ขึ้น|bull(?:ish)?|up|buy|ซื้อ)"
_DOWN_WORDS = r"(?:ฝั่งลง|ลง|bear(?:ish)?|down|sell|ขาย)"

_UP_RE = re.compile(_UP_WORDS + r"\s*[:：]?\s*" + _NUM, re.IGNORECASE)
_DOWN_RE = re.compile(_DOWN_WORDS + r"\s*[:：]?\s*" + _NUM, re.IGNORECASE)


def _as_pct(value: Any) -> float | None:
    try:
        if value is None or value == "":
            return None
        v = float(value)
    except (TypeError, ValueError):
        return None
    if 0.0 <= v <= 1.0 and v not in (0.0, 1.0):
        v *= 100.0  # tolerate 0.65 style fractions
    if v < 0 or v > 100:
        return None
    return v


def parse_bias_from_text(text: str | None) -> tuple[int, int] | None:
    """Return (up_pct, down_pct) from prose such as 'ฝั่งลง 65% / ฝั่งขึ้น 35%'."""
    if not text:
        return None
    up_m = _UP_RE.search(text)
    down_m = _DOWN_RE.search(text)
    up = float(up_m.group(1)) if up_m else None
    down = float(down_m.group(1)) if down_m else None
    if up is None and down is None:
        return None
    if up is None:
        up = 100.0 - float(down)  # type: ignore[arg-type]
    if down is None:
        down = 100.0 - up
    total = up + down
    if total <= 0:
        return None
    if abs(total - 100.0) > 1.0:  # normalise odd inputs so the bar always sums to 100
        up = up / total * 100.0
        down = 100.0 - up
    up_i = int(round(up))
    return up_i, 100 - up_i


def resolve_bias_pct(
    bias_up_pct: Any = None,
    bias_down_pct: Any = None,
    bull_pct: Any = None,
    bear_pct: Any = None,
    daily_bias_text: str | None = None,
    post_content: str | None = None,
) -> tuple[int, int, str]:
    """Pick the best (up, down, source) split. Never invents a split.

    Priority: explicit bias_up_pct/bias_down_pct -> bull_pct/bear_pct when they are
    a real (non 50/50) split -> prose in daily_bias -> prose in post_content ->
    a genuine 50/50.
    """
    up = _as_pct(bias_up_pct)
    down = _as_pct(bias_down_pct)
    if up is not None or down is not None:
        if up is None:
            up = 100.0 - float(down)  # type: ignore[arg-type]
        up_i = int(round(up))
        return up_i, 100 - up_i, "bias_up_pct"

    bu, bd = _as_pct(bull_pct), _as_pct(bear_pct)
    numeric: tuple[int, int] | None = None
    if bu is not None or bd is not None:
        if bu is None:
            bu = 100.0 - float(bd)  # type: ignore[arg-type]
        numeric = (int(round(bu)), 100 - int(round(bu)))
        if numeric != (50, 50):
            return numeric[0], numeric[1], "bull_pct"

    for label, text in (("daily_bias", daily_bias_text), ("post_content", post_content)):
        parsed = parse_bias_from_text(text)
        if parsed:
            return parsed[0], parsed[1], label

    if numeric is not None:
        return numeric[0], numeric[1], "bull_pct"
    return 50, 50, "default"


def normalize_morning_bias(intel: dict[str, Any] | None) -> dict[str, Any] | None:
    """Return a copy of a morning_intel dict with consistent bias fields."""
    if not isinstance(intel, dict):
        return intel
    up, down, src = resolve_bias_pct(
        intel.get("bias_up_pct"),
        intel.get("bias_down_pct"),
        intel.get("bull_pct"),
        intel.get("bear_pct"),
        intel.get("daily_bias"),
        intel.get("post_content"),
    )
    out = dict(intel)
    out.update({"bias_up_pct": up, "bias_down_pct": down, "bull_pct": up, "bear_pct": down, "bias_source": src})
    return out
