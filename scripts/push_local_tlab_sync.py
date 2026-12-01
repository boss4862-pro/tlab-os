#!/usr/bin/env python3
"""
Push local read-only operational telemetry (MT5 Read-Only summary, Content Queue stats,
YouTube/LINE summary, optional CME OI snapshot) to Boss's deployed TLaB OS Backend.
Requires env vars:
  TLAB_BACKEND_URL=https://your-tlab-api.onrender.com
  TLAB_ADMIN_USERNAME=boss
  TLAB_ADMIN_PASSWORD=...
Never pushes MT5 login IDs or credentials.
"""
import argparse
import json
import os
import sys
from pathlib import Path

import httpx


def main() -> int:
    parser = argparse.ArgumentParser(description="Push sanitized TLaB Ops snapshot to TLaB OS Admin API")
    parser.add_argument("--payload-file", required=True, help="Path to JSON file with mt5_readonly/content_queue/youtube_studio/line_oa")
    args = parser.parse_args()

    base = os.getenv("TLAB_BACKEND_URL", "").strip().rstrip("/")
    username = os.getenv("TLAB_ADMIN_USERNAME", "boss").strip()
    password = os.getenv("TLAB_ADMIN_PASSWORD", "").strip()
    if not base or not password:
        print("Error: set TLAB_BACKEND_URL and TLAB_ADMIN_PASSWORD env vars.", file=sys.stderr)
        return 2

    payload = json.loads(Path(args.payload_file).read_text(encoding="utf-8"))
    with httpx.Client(timeout=15.0) as client:
        login = client.post(f"{base}/api/auth/login", json={"username": username, "password": password})
        if login.status_code != 200:
            print(f"Login failed ({login.status_code}): {login.text}", file=sys.stderr)
            return 1
        token = login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        r = client.post(f"{base}/api/admin/ops-sync", json=payload, headers=headers)
        print(f"Ops sync HTTP {r.status_code}: {r.text}")
        return 0 if r.status_code == 200 else 1


if __name__ == "__main__":
    raise SystemExit(main())
