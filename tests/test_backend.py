import importlib
import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_tlab_os.db"
    monkeypatch.setenv("TLAB_DB_PATH", str(db_file))
    monkeypatch.delenv("TLAB_API_SECRET", raising=False)
    monkeypatch.delenv("TLAB_MT5_TOKEN", raising=False)
    monkeypatch.delenv("TLAB_ADMIN_PASSWORD", raising=False)
    monkeypatch.setenv("TLAB_SETUP_TOKEN", "test-setup-token")

    import backend.config as cfg_mod
    import backend.database as db_mod
    import backend.auth as auth_mod
    import backend.main as main_mod

    importlib.reload(cfg_mod)
    importlib.reload(db_mod)
    importlib.reload(auth_mod)
    importlib.reload(main_mod)

    with TestClient(main_mod.app) as c:
        yield c


def test_zero_hardcoded_default_secrets(client: TestClient):
    from backend.auth import get_jwt_secret, get_mt5_bridge_token

    jwt_sec = get_jwt_secret()
    mt5_tok = get_mt5_bridge_token()
    assert len(jwt_sec) >= 32
    assert len(mt5_tok) >= 24
    assert jwt_sec != "tlab_live_boss_key_2026"
    assert mt5_tok != "tlab_mt5_bridge_secret_2026"


def test_auth_admin_and_member_isolation(client: TestClient):
    # 1. Fresh DB requires initial admin setup
    st = client.get("/api/auth/status").json()
    assert st["backend_online"] is True
    assert st["needs_admin_setup"] is True
    assert st["authenticated"] is False

    # 2. Unauthenticated request to Admin API -> 401
    assert client.get("/api/admin/workspace").status_code == 401
    assert client.get("/api/admin/members").status_code == 401
    assert client.get("/api/integrations").status_code == 401

    # 3. Bootstrap Boss Admin once
    res_admin = client.post(
        "/api/auth/setup-admin",
        json={"username": "boss", "password": "SuperStrongBossPassword123!", "display_name": "Boss", "setup_token": "test-setup-token"},
    )
    assert res_admin.status_code == 200
    admin_token = res_admin.json()["access_token"]
    assert res_admin.json()["user"]["role"] == "admin"

    # Second setup attempt MUST fail with 409 Conflict
    res_dup = client.post(
        "/api/auth/setup-admin",
        json={"username": "hacker", "password": "AnotherPassword123!"},
    )
    assert res_dup.status_code == 409

    # 4. Member self-registration ALWAYS gets role='member', tier='free'
    res_mem = client.post(
        "/api/auth/register",
        json={"username": "member01", "password": "MemberPass123", "display_name": "Trader A"},
    )
    assert res_mem.status_code == 200
    mem_token = res_mem.json()["access_token"]
    assert res_mem.json()["user"]["role"] == "member"
    assert res_mem.json()["user"]["tier"] == "free"

    # 5. Member MUST be blocked (403) from all Boss Admin back-office routes
    mem_headers = {"Authorization": f"Bearer {mem_token}"}
    assert client.get("/api/admin/workspace", headers=mem_headers).status_code == 403
    assert client.get("/api/admin/members", headers=mem_headers).status_code == 403
    assert client.post("/api/admin/send-plan-v308", json={"pipe_line": "PLAN|test"}, headers=mem_headers).status_code == 403
    assert client.get("/api/integrations", headers=mem_headers).status_code == 403

    # 6. Boss Admin CAN access workspace, manage members, and save private links
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    ws = client.get("/api/admin/workspace", headers=admin_headers)
    assert ws.status_code == 200
    assert ws.json()["member_counts"]["total"] == 1

    # Admin upgrades member01 to Pro
    mem_id = res_mem.json()["user"]["id"]
    up = client.patch(f"/api/admin/members/{mem_id}", json={"tier": "pro"}, headers=admin_headers)
    assert up.status_code == 200
    members = client.get("/api/admin/members", headers=admin_headers).json()["members"]
    m_row = next(m for m in members if m["id"] == mem_id)
    assert m_row["tier"] == "pro"


def test_cme_honest_model_and_real_snapshot_upgrade(client: TestClient, monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    import backend.connectors.cme_oi_gex as cme_mod

    # 1. With real synced frontend/public/cme_snapshot.json -> MUST report REAL exchange OI
    live_default = cme_mod.build_cme_oi_gex(3625.0, 14.0, real_basis_override=25.0)
    assert live_default["is_estimated"] is False
    assert live_default["data_badge"] == "LIVE GLD OPTIONS OI"
    assert live_default["put_call_ratio"] is not None

    # 2. When snapshot file is absent -> MUST honestly declare MODEL EST.
    monkeypatch.setattr(cme_mod, "BASE_DIR", tmp_path)
    est = cme_mod.build_cme_oi_gex(3625.0, 14.0, real_basis_override=32.0)
    assert est["is_estimated"] is True
    assert est["data_badge"] == "MODEL EST."
    assert est["mode"] == "spot_anchored_estimated_model"

    # 3. Admin uploads direct CME strikes -> overrides to CME SNAPSHOT
    r = client.post("/api/auth/setup-admin", json={"username": "boss", "password": "SuperStrongBossPassword123!", "setup_token": "test-setup-token"})
    headers = {"Authorization": f"Bearer {r.json()['access_token']}"}
    snap_res = client.post(
        "/api/admin/cme-snapshot",
        headers=headers,
        json={
            "source": "CME Daily Bulletin",
            "as_of": "2026-12-01",
            "strikes": [
                {"futures_strike": 3600, "call_oi": 1500, "put_oi": 6800, "call_delta_oi": 120, "put_delta_oi": 450},
                {"futures_strike": 3650, "call_oi": 4200, "put_oi": 4100, "call_delta_oi": 300, "put_delta_oi": 200},
                {"futures_strike": 3700, "call_oi": 8400, "put_oi": 1200, "call_delta_oi": 700, "put_delta_oi": 50},
            ],
        },
    )
    assert snap_res.status_code == 200

    real = cme_mod.build_cme_oi_gex(3625.0, 14.0, real_basis_override=32.0)
    assert real["is_estimated"] is False
    assert real["data_badge"] == "CME SNAPSHOT"
    assert real["call_wall"]["futures_strike"] == 3700
    assert real["put_wall"]["futures_strike"] == 3600


def test_morning_intel_endpoint_sanitized(client: TestClient):
    res = client.get("/api/morning-intel")
    assert res.status_code == 200
    data = res.json()
    assert data.get("has_morning_brief") is True
    assert "[EA_DIRECTIVE]" not in (data.get("buy_setup") or "")
    assert "[EA_DIRECTIVE]" not in (data.get("sell_setup") or "")
    assert data.get("xaudaily", {}).get("attribution_url") == "https://xaudaily.com/"


def test_admin_ops_sync_strips_mt5_credentials(client: TestClient):
    r = client.post("/api/auth/setup-admin", json={"username": "boss", "password": "SuperStrongBossPassword123!", "setup_token": "test-setup-token"})
    headers = {"Authorization": f"Bearer {r.json()['access_token']}"}
    res = client.post(
        "/api/admin/ops-sync",
        headers=headers,
        json={
            "mt5_readonly": {"balance": 10160.13, "equity": 10160.13, "login": "SECRET_ID", "password": "SECRET_PW"},
            "content_queue": {"posted": 44, "ready": 9, "pending": 0, "failed": 0},
        },
    )
    assert res.status_code == 200
    ws = client.get("/api/admin/workspace", headers=headers).json()
    mt5 = ws["snapshots"]["mt5_readonly"]
    assert mt5["balance"] == 10160.13
    assert "login" not in mt5
    assert "password" not in mt5


def test_deterministic_calc_and_fred_snapshot(client: TestClient):
    from backend.engines.calc_engine import calculate_position_size

    calc = calculate_position_size(10000, 1.0, 150, "XAUUSD")
    assert calc["recommended_lots"] == 0.07
    assert len(calc["signature"]) == 16

    fred = client.get("/api/macro/fred")
    assert fred.status_code == 200
    data = fred.json()
    assert "central_banks" in data
    assert len(data["central_banks"]) == 8


def test_community_board_flow(client: TestClient):
    # Unauthenticated posting must be blocked (401)
    unauth = client.post("/api/community", json={"title": "Anon", "body": "Blocked"})
    assert unauth.status_code == 401

    # Registered member can post and like
    reg = client.post(
        "/api/auth/register",
        json={"username": "traderb", "password": "MemberPass123", "display_name": "Trader B"},
    )
    assert reg.status_code == 200
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    res_post = client.post(
        "/api/community",
        headers=headers,
        json={
            "author": "Trader B",
            "symbol": "XAUUSD",
            "style_tag": "OI + SMC",
            "bias": "BULLISH",
            "title": "Test Put Wall Reclaim",
            "body": "Waiting for H1 close above Put Wall before entering.",
            "entry_zone": "3580-3585",
            "invalidation": "3570",
            "target_zone": "3620",
        },
    )
    assert res_post.status_code == 200
    pid = res_post.json()["id"]

    res_like = client.post(f"/api/community/{pid}/like", headers=headers)
    assert res_like.status_code == 200

    res_list = client.get("/api/community?symbol=XAUUSD")
    assert res_list.status_code == 200
    posts = res_list.json()["posts"]
    found = next(p for p in posts if p["id"] == pid)
    assert found["title"] == "Test Put Wall Reclaim"
    assert found["likes"] >= 1



def test_setup_admin_requires_server_token(client: TestClient):
    r = client.post("/api/auth/setup-admin", json={"username": "x", "password": "Whatever12345"})
    assert r.status_code == 403
    r = client.post("/api/auth/setup-admin", json={"username": "x", "password": "Whatever12345", "setup_token": "wrong"})
    assert r.status_code == 403
    assert client.get("/api/auth/status").json()["needs_admin_setup"] is True


def test_spa_catch_all_blocks_files_outside_dist(client: TestClient):
    import backend.main as main_mod

    if not main_mod.DIST_DIR.exists():
        pytest.skip("frontend dist not built")
    secret = Path(__file__).resolve()
    r = client.get("/" + secret.as_posix())
    assert "def test_spa_catch_all_blocks_files_outside_dist" not in r.text


def test_firewall_config_is_admin_only(client: TestClient):
    client.post("/api/auth/register", json={"username": "member02", "password": "MemberPass123"})
    tok = client.post("/api/auth/login", json={"username": "member02", "password": "MemberPass123"}).json()["access_token"]
    r = client.post("/api/firewall/config", headers={"Authorization": f"Bearer {tok}"},
                    json={"preset": "ftmo_100k", "max_risk_per_trade_pct": 100})
    assert r.status_code == 403
