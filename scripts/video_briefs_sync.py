#!/usr/bin/env python3
"""Build 7-day view-only Daily News Video Briefs feed (`frontend/public/video_briefs.json`).

View-only policy:
  * ZERO direct MP4 links, ZERO Google Drive file IDs, ZERO download URLs.
  * Every item links exclusively to the official Trade Like a Boss Facebook Page video
    and provides a view-only Facebook Video Plugin embed URL.

Sources (merged newest-first by post_id, capped to latest 7 items):
  1. Optional env `TLAB_QUEUE_CSV_URL` (published CSV / Apps Script endpoint exporting Queue rows).
  2. Optional local JSON override `TLAB_VIDEO_BRIEFS_JSON` or `Shared/Data/video_briefs_latest.json`.
  3. Existing `frontend/public/video_briefs.json` (preserves daily updates across cloud runs).
  4. Verified real 7-day baseline from Trade Like a Boss Facebook Page posts.
"""
from __future__ import annotations

import csv
import io
import json
import os
import re
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

import httpx

THAI_TZ = timezone(timedelta(hours=7))
FB_PAGE_ID = "1456371810882461"
FB_PAGE_NAME = "Trade Like a Boss"

LOCAL_OVERRIDE_CANDIDATES = [
    Path(r"C:\Users\boss-\OpenBot\Shared\Data\video_briefs_latest.json"),
    Path(r"C:\Users\boss-\Projects\Trade-Like-a-Boss\cloud-automation\handoff\video_briefs_latest.json"),
]

# Verified real published Facebook videos from Trade Like a Boss Queue (view-only Post IDs, zero MP4/Drive links).
VERIFIED_REAL_VIDEOS: list[dict[str, Any]] = [
    {
        "post_id": "1840607923916305",
        "slug": "BOSS-BRIEF-2026-12-08",
        "date_ict": "2026-12-08",
        "published_at": "2026-12-08T09:42:00+07:00",
        "kind": "morning_brief",
        "kind_label_th": "เล่าข่าวเช้าประจำวัน",
        "title": "เฟดจ่อขึ้นดอก 98.3% แต่ทองโลกดีด $3,791 ทองไทยเปิดบวก +100 บ.",
        "summary_th": "เช้าอังคาร 8 ธ.ค. ตลาดให้โอกาส 98.3% ว่าเฟดขึ้นดอกเบี้ยคืนพฤหัสฯ และยีลด์ 10 ปีแตะ 5.0% แต่ทองโลกดีดจาก $3,761 มายืน $3,791 ทองแท่งไทยเปิดบวก +100 บ. ขายออก 60,700 บ. หลังธนาคารกลางจีน (PBOC) กวาดทองเพิ่มเดือนที่ 25 พร้อมแผนจับตาสองทาง",
        "duration_sec": 132,
        "direction": "up",
        "tags": ["ข่าวเช้า", "XAU/USD", "ทองไทย", "Fed", "PBOC"],
    },
    {
        "post_id": "2191700231448358",
        "slug": "BOSS-BRIEF-2026-12-07",
        "date_ict": "2026-12-07",
        "published_at": "2026-12-07T09:53:22+07:00",
        "kind": "morning_brief",
        "kind_label_th": "เล่าข่าวเช้าประจำวัน",
        "title": "พุ่ง $3,823 โดนตบร่วง -$69 ทองไทยร่วง -350 บ.",
        "summary_th": "เช้าจันทร์ 7 ธ.ค. ทองโลกพุ่งแตะ $3,823 แล้วโดนตบร่วงเกือบ $69 ลงมา $3,754 ทองแท่งไทยเปิดลบ -350 บ. ขายออก 60,600 บ. พร้อมแผนรับมือและเตือนคืนพฤหัสฯ มติเฟดชน CPI วันเดียว",
        "duration_sec": 181,
        "direction": "volatile",
        "tags": ["ข่าวเช้า", "XAU/USD", "ทองไทย", "Fed", "CPI"],
    },
    {
        "post_id": "1175558975189255",
        "slug": "BOSS-DEEP-EP3",
        "date_ict": "2026-12-05",
        "published_at": "2026-12-05T19:54:53+07:00",
        "kind": "deep_dive",
        "kind_label_th": "เจาะลึกวันเสาร์",
        "title": "เจาะลึก EP.3: เฟดจ่อขึ้นดอก 97% แต่ทำไมทองไทยพุ่ง +2,100 บ.",
        "summary_th": "เจาะลึกสาเหตุที่ทองไทยพุ่งแรง +2,100 บาท หลังตัวเลขนอนฟาร์มสหรัฐฯ ติดลบ -6,000 ตำแหน่ง แม้ตลาดยังให้น้ำหนักเฟดขึ้นดอกเบี้ย 97% พร้อมโครงสร้างรับมือสัปดาห์หน้า",
        "duration_sec": 243,
        "direction": "up",
        "tags": ["เจาะลึก EP.3", "Fed", "NFP", "ทองไทย"],
    },
    {
        "post_id": "1865826161101630",
        "slug": "BOSS-BRIEF-2026-12-04",
        "date_ict": "2026-12-04",
        "published_at": "2026-12-04T11:39:41+07:00",
        "kind": "morning_brief",
        "kind_label_th": "เล่าข่าวเช้าประจำวัน",
        "title": "ทองไทยปรับ 10 รอบ! หลุด $3,700 ก่อนนอนฟาร์มคืนนี้",
        "summary_th": "สรุปตลาดเช้าวันศุกร์ 4 ธ.ค. ทองไทยเหวี่ยงปรับราคา 10 รอบ ทองโลกย่อหลุด $3,700 จับตาตัวเลขจ้างงานนอกภาคเกษตร (NFP) คืนวันศุกร์และโซนสำคัญทั้งสองฝั่ง",
        "duration_sec": 166,
        "direction": "down",
        "tags": ["ข่าวเช้า", "NFP", "ทองไทย", "XAU/USD"],
    },
    {
        "post_id": "1146698748252664",
        "slug": "BOSS-BRIEF-2026-12-03",
        "date_ict": "2026-12-03",
        "published_at": "2026-12-03T10:52:24+07:00",
        "kind": "morning_brief",
        "kind_label_th": "เล่าข่าวเช้าประจำวัน",
        "title": "ดอลลาร์แข็ง ทองต้องลง? เช้านี้พุ่ง +550 แตะ 59,000!",
        "summary_th": "เจาะกลไกตลาดเช้า 3 ธ.ค. ทำไมดอลลาร์แข็งค่าแต่ทองไทยยังดีดขึ้น +550 บาทแตะ 59,000 บาท พร้อมเช็กโซนรับ-ต้านและแนวโน้มเงินบาท",
        "duration_sec": 156,
        "direction": "up",
        "tags": ["ข่าวเช้า", "DXY", "ทองไทย", "XAU/USD"],
    },
    {
        "post_id": "2158915108047705",
        "slug": "BOSS-BRIEF-2026-12-02",
        "date_ict": "2026-12-02",
        "published_at": "2026-12-02T10:54:52+07:00",
        "kind": "morning_brief",
        "kind_label_th": "เล่าข่าวเช้าประจำวัน",
        "title": "ทองไทยดิ่ง 900 บ. ทำไมจีนซื้อสวน? (ยีลด์ 5.07% ปะทะจีน +$17.5)",
        "summary_th": "ทองไทยร่วงแรง 900 บาทรับบอนด์ยีลด์สหรัฐฯ พุ่งแตะ 5.07% แต่ตลาดทองเซี่ยงไฮ้กลับซื้อสวนพรีเมียมบวก +$17.5/ออนซ์ สรุปจุดเฝ้าระวังสำหรับคนถือทองและคนเทรด",
        "duration_sec": 138,
        "direction": "down",
        "tags": ["ข่าวเช้า", "US10Y", "SGE จีน", "ทองไทย"],
    },
    {
        "post_id": "2284021495873863",
        "slug": "BOSS-BRIEF-2026-12-01",
        "date_ict": "2026-12-01",
        "published_at": "2026-12-01T10:37:34+07:00",
        "kind": "morning_brief",
        "kind_label_th": "เล่าข่าวเช้าประจำวัน",
        "title": "สรุปข่าวทอง 1 ธ.ค. 69 · เปิดเดือนใหม่จับตาแนวรับและทิศทางเฟด",
        "summary_th": "อัปเดตภาพรวมตลาดทองคำโลกและทองแท่งไทยเปิดต้นเดือนธันวาคม ปัจจัยบอนด์ยีลด์ ดอลลาร์ และตารางข่าวเศรษฐกิจสหรัฐฯ สำคัญตลอดสัปดาห์",
        "duration_sec": 148,
        "direction": "volatile",
        "tags": ["ข่าวเช้า", "ต้นเดือน", "Fed", "ทองไทย"],
    },
    {
        "post_id": "1719894666162788",
        "slug": "BOSS-BRIEF-2026-11-30",
        "date_ict": "2026-11-30",
        "published_at": "2026-11-30T11:07:47+07:00",
        "kind": "morning_brief",
        "kind_label_th": "เล่าข่าวเช้าประจำวัน",
        "title": "ทองโลกเปิดพุ่ง $3,720 ทองไทยจ่อ +550 บาท เช็ก 3 ตัวเลขสำคัญก่อนไล่",
        "summary_th": "ทองโลกเปิดสัปดาห์พุ่งขึ้นทดสอบ $3,720 ดันทองไทยจ่อบวก +550 บาท สรุป 3 ตัวเลขสำคัญที่ต้องเช็กก่อนไล่ราคาและโซนรอจังหวะ",
        "duration_sec": 98,
        "direction": "up",
        "tags": ["ข่าวเช้า", "XAU/USD", "ทองไทย"],
    },
]


def _make_fb_links(post_id: str) -> tuple[str, str]:
    pid = re.sub(r"[^0-9]", "", str(post_id or ""))
    fb_url = f"https://www.facebook.com/{FB_PAGE_ID}/videos/{pid}/"
    embed_url = (
        "https://www.facebook.com/plugins/video.php?"
        + urllib.parse.urlencode(
            {
                "href": fb_url,
                "show_text": "false",
                "width": "360",
                "t": "0",
            }
        )
    )
    return fb_url, embed_url


def _infer_direction(title: str, summary: str) -> str:
    blob = f"{title} {summary}"
    if re.search(r"ตบร่วง|เหวี่ยง|ปรับ\s*\d+\s*รอบ|ผันผวน|ชน", blob):
        return "volatile"
    if re.search(r"พุ่ง|บวก|\+\d|ดีด|นิวไฮ", blob):
        return "up"
    if re.search(r"ร่วง|ดิ่ง|หลุด|ลบ|-\d", blob):
        return "down"
    return "volatile"


def _normalize_video_entry(raw: dict[str, Any]) -> dict[str, Any] | None:
    pid = re.sub(r"[^0-9]", "", str(raw.get("post_id") or ""))
    if len(pid) < 8:
        return None
    fb_url, embed_url = _make_fb_links(pid)
    title = str(raw.get("title") or "").strip()
    if not title:
        return None
    summary = str(raw.get("summary_th") or "").strip()
    # Strip any accidental .mp4 filenames or raw download references
    title = re.sub(r"\.mp4\b", "", title, flags=re.IGNORECASE).strip()
    summary = re.sub(r"https?://drive\.google\.com\S+", "", summary, flags=re.IGNORECASE).strip()
    date_ict = str(raw.get("date_ict") or "").strip()[:10]
    pub = str(raw.get("published_at") or "").strip()
    if not date_ict and len(pub) >= 10:
        date_ict = pub[:10]
    if not pub and date_ict:
        pub = f"{date_ict}T09:50:00+07:00"

    kind = str(raw.get("kind") or "morning_brief").strip()
    if kind not in ("morning_brief", "deep_dive", "weekly_radar"):
        kind = "deep_dive" if "DEEP" in str(raw.get("slug") or "").upper() else ("weekly_radar" if "WEEKLY" in str(raw.get("slug") or "").upper() else "morning_brief")
    kind_labels = {
        "morning_brief": "เล่าข่าวเช้าประจำวัน",
        "deep_dive": "เจาะลึกวันเสาร์",
        "weekly_radar": "ตารางข่าววันอาทิตย์",
    }
    try:
        dur = max(30, int(round(float(raw.get("duration_sec") or 120))))
    except (TypeError, ValueError):
        dur = 120

    direction = str(raw.get("direction") or "").strip()
    if direction not in ("up", "down", "volatile"):
        direction = _infer_direction(title, summary)

    tags_raw = raw.get("tags") or []
    tags = [str(t).strip() for t in tags_raw if str(t).strip()][:5]
    if not tags:
        tags = ["ข่าวทอง", "XAU/USD", "ทองไทย"]

    return {
        "id": f"fb-{pid}",
        "post_id": pid,
        "slug": re.sub(r"\.mp4$", "", str(raw.get("slug") or f"BOSS-BRIEF-{date_ict}"), flags=re.IGNORECASE),
        "date_ict": date_ict,
        "published_at": pub,
        "kind": kind,
        "kind_label_th": str(raw.get("kind_label_th") or kind_labels[kind]),
        "title": title,
        "summary_th": summary,
        "duration_sec": dur,
        "direction": direction,
        "tags": tags,
        "fb_url": fb_url,
        "embed_url": embed_url,
        "view_only": True,
        "allow_download": False,
    }


def _fetch_from_csv_url(csv_url: str) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    if not csv_url or not csv_url.startswith("http"):
        return out
    try:
        r = httpx.get(csv_url, timeout=14.0, follow_redirects=True)
        r.raise_for_status()
        reader = csv.reader(io.StringIO(r.text))
        for row in reader:
            if len(row) < 8:
                continue
            fn = (row[1] or "").strip()
            status = (row[4] or "").strip()
            posted_at = (row[5] or "").strip()
            log_txt = (row[6] or "").strip()
            title = (row[7] or "").strip()
            dur = (row[9] or "").strip() if len(row) > 9 else ""
            if status.lower() != "posted":
                continue
            if not re.search(r"BOSS-BRIEF|BOSS-DEEP|BOSS-WEEKLY", fn, re.IGNORECASE):
                continue
            m_pid = re.search(r"Post ID:\s*(\d{8,})", log_txt)
            if not m_pid:
                continue
            caption = (row[2] or "").strip()
            lines = [ln.strip() for ln in caption.splitlines() if ln.strip() and not ln.strip().startswith("#") and not ln.strip().startswith("---")]
            summary = " ".join(lines[:2])[:260]
            date_ict = posted_at[:10] if re.match(r"^\d{4}-\d{2}-\d{2}", posted_at) else ""
            pub_iso = f"{posted_at.replace(' ', 'T')}+07:00" if len(posted_at) >= 19 else ""
            item = _normalize_video_entry(
                {
                    "post_id": m_pid.group(1),
                    "slug": fn,
                    "date_ict": date_ict,
                    "published_at": pub_iso,
                    "title": title or fn,
                    "summary_th": summary,
                    "duration_sec": dur or 120,
                }
            )
            if item:
                out.append(item)
    except Exception as exc:
        print(f"Warn: video_briefs CSV fetch skipped ({type(exc).__name__}: {exc})")
    return out


def _fetch_from_supabase() -> list[dict[str, Any]]:
    """Fetch latest cloud video_briefs from Supabase market_feeds (100% Cloud-Only, works when studio PC is off)."""
    base = (os.getenv("SUPABASE_URL") or os.getenv("VITE_SUPABASE_URL") or "").strip().rstrip("/")
    key = (os.getenv("SUPABASE_PUBLISHABLE_KEY") or os.getenv("VITE_SUPABASE_PUBLISHABLE_KEY") or "").strip()
    if not base or not key:
        return []
    try:
        r = httpx.get(
            f"{base}/rest/v1/market_feeds",
            params={"key": "eq.video_briefs", "select": "payload"},
            headers={"apikey": key, "Accept": "application/json"},
            timeout=14.0,
        )
        rows = r.json() if r.status_code == 200 else []
        payload = rows[0].get("payload") if isinstance(rows, list) and rows and isinstance(rows[0], dict) else None
        if isinstance(payload, dict) and isinstance(payload.get("items"), list):
            return payload["items"]
    except Exception as exc:
        print(f"Warn: video_briefs Supabase fetch skipped ({type(exc).__name__})")
    return []


def build_video_briefs(
    out_path: Path,
    scrub_fn: Callable[[Any], Any],
    find_blocked_fn: Callable[[Any], str | None],
    max_items: int = 7,
) -> dict[str, Any]:
    """Assemble latest 7 view-only daily news video briefs and write video_briefs.json."""
    by_post_id: dict[str, dict[str, Any]] = {}

    def ingest(entries: list[dict[str, Any]]) -> None:
        for raw in entries:
            if not isinstance(raw, dict):
                continue
            norm = _normalize_video_entry(raw)
            if not norm:
                continue
            cleaned = scrub_fn(norm)
            if find_blocked_fn(cleaned):
                continue
            by_post_id[cleaned["post_id"]] = cleaned

    # 1. Baseline real verified 7-day videos
    ingest(VERIFIED_REAL_VIDEOS)

    # 2. Existing committed video_briefs.json (preserves any newer entries added by previous sync runs)
    if out_path.exists():
        try:
            prev = json.loads(out_path.read_text(encoding="utf-8-sig"))
            ingest(prev.get("items") or [])
        except Exception:
            pass

    # 3. Optional local override file
    env_json = (os.getenv("TLAB_VIDEO_BRIEFS_JSON") or "").strip()
    candidates = ([Path(env_json)] if env_json else []) + LOCAL_OVERRIDE_CANDIDATES
    for cand in candidates:
        if cand.exists():
            try:
                doc = json.loads(cand.read_text(encoding="utf-8-sig"))
                entries = doc if isinstance(doc, list) else (doc.get("items") or [])
                ingest(entries)
            except Exception:
                pass

    # 3b. Cloud Supabase market_feeds.video_briefs (preserves cloud-pushed videos when PC is off)
    sb_items = _fetch_from_supabase()
    ingest(sb_items)

    # 4. Optional live Queue CSV URL (highest priority when configured in GitHub Secrets)
    csv_url = (os.getenv("TLAB_QUEUE_CSV_URL") or "").strip()
    csv_items = _fetch_from_csv_url(csv_url) if csv_url else []
    if csv_items:
        ingest(csv_items)

    # Track whether we actually merged a live external source (CSV / local override) vs only stale baseline.
    has_live_external = bool(csv_items) or any(c.exists() for c in candidates)
    has_supabase = bool(sb_items)

    items = sorted(
        by_post_id.values(),
        key=lambda x: (x.get("published_at") or x.get("date_ict") or "", x.get("post_id") or ""),
        reverse=True,
    )[:max_items]

    now_ict = datetime.now(THAI_TZ).isoformat(timespec="seconds")
    payload = {
        "schema": "tlab-video-briefs-v1",
        "_source_has_live": has_live_external,
        "_source_has_supabase": has_supabase,
        "updated_at_ict": now_ict,
        "member_safe": True,
        "view_only": True,
        "allow_download": False,
        "retention_days": 7,
        "page_name": FB_PAGE_NAME,
        "page_url": f"https://www.facebook.com/{FB_PAGE_ID}",
        "count": len(items),
        "items": items,
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    public_payload = {k: v for k, v in payload.items() if not k.startswith("_")}
    out_path.write_text(json.dumps(public_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {out_path.name}: {len(items)} view-only Facebook video briefs (latest={items[0]['date_ict'] if items else 'none'})")
    return payload
