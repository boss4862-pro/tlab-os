"""Gold-relevance + USD-first ordering for the economic calendar.

Fixes two real bugs:
  * "next big news" showed CAD Employment Change instead of US NFP when both fire
    at the same minute (sorted by date string only, so alphabetical CAD < USD).
  * ForexFactory tags the US ADP print as Low, so it was dropped before ranking.
"""
from __future__ import annotations

import re
from typing import Any

# US releases/speakers that reliably move XAU/USD. Matched on USD events only,
# except central-bank speakers which are matched regardless of the country tag.
_USD_GOLD_TITLES = re.compile(
    r"non[-\s]?farm|\bNFP\b|\bADP\b|\bCPI\b|core\s+PCE|\bPCE\b|\bPPI\b|\bFOMC\b|federal\s+funds|"
    r"\bISM\b|retail\s+sales|\bJOLTS\b|\bGDP\b|unemployment\s+(?:claims|rate)|"
    r"fed\s+chair|\bpowell\b|\bwarsh\b",
    re.IGNORECASE,
)
_SPEAKER_ANY = re.compile(r"\bpowell\b|\bwarsh\b|fed\s+chair", re.IGNORECASE)

_IMPACT_RANK = {"High": 0, "Medium": 1, "Low": 2}


def is_gold_relevant(title: str, country: str) -> bool:
    title = title or ""
    if _SPEAKER_ANY.search(title):
        return True
    return (country or "").upper() == "USD" and bool(_USD_GOLD_TITLES.search(title))


def effective_impact(title: str, country: str, impact: str) -> str:
    """Upgrade gold-relevant US events to High, whatever the feed says."""
    if is_gold_relevant(title, country):
        return "High"
    return impact if impact in _IMPACT_RANK else "Low"


def priority_key(event: dict[str, Any]) -> tuple:
    """Sort key: time first, then USD before other currencies, then gold-relevant, then impact."""
    return (
        event.get("date_iso", ""),
        0 if (event.get("country") or "").upper() == "USD" else 1,
        0 if event.get("gold_relevant") else 1,
        _IMPACT_RANK.get(event.get("impact", "Low"), 3),
        event.get("title", ""),
    )


def pick_next_high(events: list[dict[str, Any]], grace_min: int = -10) -> dict[str, Any] | None:
    """Earliest upcoming High event; USD wins ties; falls back to earliest upcoming."""
    upcoming = sorted((e for e in events if e.get("minutes_until", -9999) >= grace_min), key=priority_key)
    high = [e for e in upcoming if e.get("impact") == "High"]
    if high:
        return high[0]
    return upcoming[0] if upcoming else None
