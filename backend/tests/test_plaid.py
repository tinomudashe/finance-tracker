from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.services import plaid_service
from app.services.plaid_service import (
    decrypt_plaid_token,
    encrypt_plaid_token,
    normalize_redirect_uri,
)


def test_plaid_token_encryption_roundtrip():
    raw = "access-sandbox-8f42b7c1-eu-psd2-token"
    encrypted = encrypt_plaid_token(raw)
    assert raw not in encrypted
    assert decrypt_plaid_token(encrypted) == raw


def test_normalize_redirect_uri():
    assert normalize_redirect_uri("//localhost:3000/") == "http://localhost:3000/"
    assert normalize_redirect_uri("localhost:3000") == "http://localhost:3000"
    assert normalize_redirect_uri("//app.financetrace.eu/oauth") == "https://app.financetrace.eu/oauth"
    assert normalize_redirect_uri("http://localhost:3000/") == "http://localhost:3000/"
    assert normalize_redirect_uri("") == ""


@pytest.mark.asyncio
async def test_plaid_eu_link_exchange_incremental_sync_and_balance_calibration(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
):
    # Register a test user with Polish language & EUR currency
    reg = await client.post(
        "/api/auth/register",
        json={
            "email": "marek.kowalski@financetrace.eu",
            "password": "StrongPassword123!",
            "full_name": "Marek Kowalski",
        },
    )
    assert reg.status_code == 201
    auth_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Unconfigured status check first
    monkeypatch.setattr(settings, "PLAID_CLIENT_ID", "")
    monkeypatch.setattr(settings, "PLAID_SECRET", "")
    st0 = await client.get("/api/plaid/status", headers=auth_headers)
    assert st0.status_code == 200
    assert st0.json()["configured"] is False

    # Enable Sandbox keys & EU country defaults
    monkeypatch.setattr(settings, "PLAID_CLIENT_ID", "test_plaid_client_id")
    monkeypatch.setattr(settings, "PLAID_SECRET", "test_plaid_sandbox_secret")
    monkeypatch.setattr(settings, "PLAID_ENV", "sandbox")
    monkeypatch.setattr(settings, "PLAID_COUNTRY_CODES", "PL,FR,DE,ES,NL,IE")
    monkeypatch.setattr(settings, "PLAID_REDIRECT_URI", "http://localhost:3000/")

    captured_calls: list[tuple[str, dict[str, Any]]] = []
    sync_round = {"count": 0}

    async def fake_plaid_post(endpoint: str, payload: dict[str, Any]) -> dict[str, Any]:
        captured_calls.append((endpoint, payload))
        if endpoint == "/link/token/create":
            return {
                "link_token": "link-sandbox-eu-token-123",
                "expiration": "2026-11-27T18:00:00Z",
            }
        if endpoint == "/item/public_token/exchange":
            return {
                "access_token": "access-sandbox-eu-item-xyz",
                "item_id": "item_eu_ing_001",
            }
        if endpoint == "/institutions/get_by_id":
            return {
                "institution": {
                    "institution_id": "ins_ing_pl",
                    "name": "ING Bank",
                    "logo": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
                }
            }
        if endpoint == "/accounts/get":
            return {
                "accounts": [
                    {
                        "account_id": "plaid_acct_checking_1",
                        "name": "Konto Direct EUR",
                        "type": "depository",
                        "subtype": "checking",
                        "mask": "4821",
                        "balances": {
                            "current": 4250.75,
                            "available": 4200.00,
                            "iso_currency_code": "EUR",
                        },
                    }
                ]
            }
        if endpoint == "/transactions/sync":
            sync_round["count"] += 1
            if sync_round["count"] == 1:
                return {
                    "added": [
                        {
                            "transaction_id": "ptx_salary_1",
                            "account_id": "plaid_acct_checking_1",
                            "amount": -3500.00,  # Negative in Plaid = money in (credit)
                            "date": "2026-05-20",
                            "merchant_name": "TechCorp Warsaw Payroll",
                            "name": "Payroll Transfer",
                            "pending": False,
                            "personal_finance_category": {
                                "primary": "INCOME",
                                "detailed": "INCOME_WAGES",
                            },
                        },
                        {
                            "transaction_id": "ptx_grocery_1",
                            "account_id": "plaid_acct_checking_1",
                            "amount": 94.25,  # Positive in Plaid = money out (debit)
                            "date": "2026-05-22",
                            "merchant_name": "Biedronka Supermarket",
                            "logo_url": "https://plaid-merchant-logos.plaid.com/biedronka.png",
                            "name": "Biedronka",
                            "pending": False,
                            "personal_finance_category": {
                                "primary": "FOOD_AND_DRINK",
                                "detailed": "FOOD_AND_DRINK_GROCERIES",
                            },
                        },
                        {
                            "transaction_id": "ptx_temp_hold",
                            "account_id": "plaid_acct_checking_1",
                            "amount": 25.00,
                            "date": "2026-05-23",
                            "merchant_name": "Cafe Bistro",
                            "name": "Cafe Bistro",
                            "pending": True,
                            "personal_finance_category": {
                                "primary": "FOOD_AND_DRINK",
                                "detailed": "FOOD_AND_DRINK_COFFEE",
                            },
                        },
                    ],
                    "modified": [],
                    "removed": [],
                    "next_cursor": "cursor_round_1",
                    "has_more": False,
                }
            return {
                "added": [],
                "modified": [
                    {
                        "transaction_id": "ptx_grocery_1",
                        "account_id": "plaid_acct_checking_1",
                        "amount": 100.00,
                        "date": "2026-05-22",
                        "merchant_name": "Biedronka Supermarket",
                        "name": "Biedronka",
                        "pending": False,
                        "personal_finance_category": {
                            "primary": "FOOD_AND_DRINK",
                            "detailed": "FOOD_AND_DRINK_GROCERIES",
                        },
                    }
                ],
                "removed": [{"transaction_id": "ptx_temp_hold"}],
                "next_cursor": "cursor_round_2",
                "has_more": False,
            }
        if endpoint == "/item/remove":
            return {"request_id": "req_remove_1"}
        raise AssertionError(f"Unexpected Plaid endpoint: {endpoint}")

    monkeypatch.setattr(plaid_service, "_plaid_post", fake_plaid_post)

    # 1. Create EU PSD2 Link Token
    lt_resp = await client.post(
        "/api/plaid/link-token",
        json={"country_codes": ["IE", "FR", "DE"], "language": "pl"},
        headers=auth_headers,
    )
    assert lt_resp.status_code == 200
    assert lt_resp.json()["link_token"] == "link-sandbox-eu-token-123"
    _, lt_payload = captured_calls[-1]
    assert lt_payload["country_codes"] == ["IE", "FR", "DE"]
    assert lt_payload["language"] == "pl"
    assert lt_payload["products"] == ["transactions"]
    assert lt_payload["redirect_uri"] == "http://localhost:3000/"

    # 2. Exchange public_token & run initial sync
    ex_resp = await client.post(
        "/api/plaid/exchange-token",
        json={
            "public_token": "public-sandbox-abc123",
            "institution_id": "ins_ing_pl",
            "institution_name": "ING Bank",
            "country_codes": ["PL"],
        },
        headers=auth_headers,
    )
    assert ex_resp.status_code == 200
    ex_data = ex_resp.json()
    assert ex_data["accounts_linked"] == 1
    assert ex_data["transactions_added"] == 3
    plaid_item_uuid = ex_data["item"]["id"]

    # Verify live balance calibration matches Plaid's 4250.75 EUR to the exact cent
    accts_resp = await client.get("/api/accounts", headers=auth_headers)
    assert accts_resp.status_code == 200
    accts = accts_resp.json()
    assert len(accts) == 1
    assert Decimal(str(accts[0]["current_balance"])) == Decimal("4250.75")
    assert accts[0]["is_plaid_linked"] is True
    assert accts[0]["mask"] == "4821"
    assert accts[0]["institution_name"] == "ING Bank"
    assert str(accts[0]["institution_logo_url"]).startswith("data:image/png;base64,")

    # 3. Incremental delta sync (1 modified, 1 removed) re-calibrates balance to 4250.75
    sync2 = await client.post(f"/api/plaid/items/{plaid_item_uuid}/sync", headers=auth_headers)
    assert sync2.status_code == 200
    s2 = sync2.json()
    assert s2["transactions_modified"] == 1
    assert s2["transactions_removed"] == 1

    tx_list = (await client.get("/api/transactions", headers=auth_headers)).json()["transactions"]
    assert len(tx_list) == 2
    accts_after = (await client.get("/api/accounts", headers=auth_headers)).json()
    assert Decimal(str(accts_after[0]["current_balance"])) == Decimal("4250.75")

    # 4. Disconnect Plaid item while preserving historical ledger transactions
    del_resp = await client.delete(f"/api/plaid/items/{plaid_item_uuid}", headers=auth_headers)
    assert del_resp.status_code == 204
    accts_unlinked = (await client.get("/api/accounts", headers=auth_headers)).json()
    assert accts_unlinked[0]["is_plaid_linked"] is False
    tx_preserved = (await client.get("/api/transactions", headers=auth_headers)).json()[
        "transactions"
    ]
    assert len(tx_preserved) == 2

    # 5. Verify graceful fallback when redirect_uri is not yet allowlisted in Plaid Dashboard
    async def fake_plaid_redirect_not_allowlisted(
        endpoint: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        if endpoint == "/link/token/create" and "redirect_uri" in payload:
            raise plaid_service.PlaidApiException(
                400,
                "INVALID_FIELD",
                "OAuth redirect URI must be configured in the developer dashboard.",
            )
        return {"link_token": "link-sandbox-fallback-ok", "expiration": "2026-11-27T19:00:00Z"}

    monkeypatch.setattr(plaid_service, "_plaid_post", fake_plaid_redirect_not_allowlisted)
    lt_fallback = await client.post(
        "/api/plaid/create_link_token",
        json={"country_codes": ["IE", "FR"]},
        headers=auth_headers,
    )
    assert lt_fallback.status_code == 200
    assert lt_fallback.json()["link_token"] == "link-sandbox-fallback-ok"
    assert lt_fallback.json()["country_codes"] == ["IE", "FR"]
    assert lt_fallback.json()["oauth_redirect_missing"] is True


@pytest.mark.asyncio
async def test_dynamic_transactions_notifications_webhook_and_serverless_helpers(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
):
    from app.core.cache import store
    from app.db.session import build_async_engine_config

    # Verify Neon pooled vs direct URL normalization & psql/libpq parameter stripping
    pooled_url, pooled_kw = build_async_engine_config(
        "psql 'postgresql://u:p@ep-demo-pooler.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require&pgbouncer=true&connect_timeout=15'"
    )
    assert pooled_url.startswith("postgresql+asyncpg://")
    assert "channel_binding" not in pooled_url and "sslmode" not in pooled_url
    assert "pgbouncer" not in pooled_url and "connect_timeout" not in pooled_url
    assert pooled_kw["connect_args"]["ssl"] == "require"
    assert pooled_kw["connect_args"]["statement_cache_size"] == 0

    # Verify pyproject.toml declares production dependencies so Vercel uv builder installs them
    import tomllib
    from pathlib import Path

    pyproject_data = tomllib.loads(
        (Path(__file__).resolve().parents[1] / "pyproject.toml").read_text()
    )
    declared_deps = " ".join(pyproject_data["project"]["dependencies"]).lower()
    for required_pkg in ("fastapi", "sqlalchemy", "asyncpg", "pydantic-settings", "pyjwt", "httpx"):
        assert required_pkg in declared_deps

    # Verify Upstash REST client execution path
    monkeypatch.setattr(settings, "UPSTASH_REDIS_REST_URL", "https://demo.upstash.io")
    monkeypatch.setattr(settings, "UPSTASH_REDIS_REST_TOKEN", "test_rest_token")
    upstash_kv: dict[str, str] = {}

    async def fake_upstash_exec(command: list[Any]) -> Any:
        op = command[0]
        if op == "SET":
            upstash_kv[str(command[1])] = str(command[2])
            return "OK"
        if op == "GET":
            return upstash_kv.get(str(command[1]))
        if op == "DEL":
            for k in command[1:]:
                upstash_kv.pop(str(k), None)
            return 1
        if op == "SCAN":
            prefix = str(command[3]).rstrip("*")
            matched = [k for k in upstash_kv if k.startswith(prefix)]
            return ["0", matched]
        return None

    monkeypatch.setattr(store, "_upstash_exec", fake_upstash_exec)
    await store.cache_set("cache:dash:u1:latest", {"ready": True}, ttl=30)
    assert (await store.cache_get("cache:dash:u1:latest")) == {"ready": True}
    await store.invalidate_user_cache("u1")
    assert (await store.cache_get("cache:dash:u1:latest")) is None

    # Register user & run Dynamic Transactions quick-connect + sync-all + notifications + webhook
    monkeypatch.setattr(settings, "PLAID_CLIENT_ID", "test_plaid_client_id")
    monkeypatch.setattr(settings, "PLAID_SECRET", "test_plaid_sandbox_secret")
    monkeypatch.setattr(settings, "PLAID_ENV", "sandbox")
    monkeypatch.setattr(plaid_service, "DYNAMIC_POLL_DELAY_SECONDS", 0.0)

    reg = await client.post(
        "/api/auth/register",
        json={
            "email": "claire.dubois@financetrace.eu",
            "password": "StrongPassword123!",
            "full_name": "Claire Dubois",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    calls: list[tuple[str, dict[str, Any]]] = []
    round_num = {"n": 0}

    async def fake_dynamic_plaid(endpoint: str, payload: dict[str, Any]) -> dict[str, Any]:
        calls.append((endpoint, payload))
        if endpoint == "/sandbox/public_token/create":
            assert payload["options"]["override_username"] == "user_transactions_dynamic"
            return {"public_token": "public-sandbox-dynamic-1"}
        if endpoint == "/item/public_token/exchange":
            return {"access_token": "access-sandbox-dynamic-1", "item_id": "item_dyn_001"}
        if endpoint == "/institutions/get_by_id":
            return {"institution": {"institution_id": "ins_109508", "name": "First Platypus Bank"}}
        if endpoint == "/transactions/refresh":
            return {"request_id": "req_refresh_ok"}
        if endpoint == "/accounts/get":
            return {
                "accounts": [
                    {
                        "account_id": "dyn_acct_1",
                        "name": "Dynamic Checking",
                        "type": "depository",
                        "subtype": "checking",
                        "mask": "9912",
                        "balances": {"current": 3100.00, "iso_currency_code": "USD"},
                    }
                ]
            }
        if endpoint == "/transactions/sync":
            round_num["n"] += 1
            if round_num["n"] == 1:
                return {
                    "added": [
                        {
                            "transaction_id": "dyn_tx_1",
                            "account_id": "dyn_acct_1",
                            "amount": 18.50,
                            "date": "2026-05-25",
                            "merchant_name": "Uber",
                            "name": "Uber Trip",
                            "pending": True,
                            "personal_finance_category": {
                                "primary": "TRANSPORTATION",
                                "detailed": "TRANSPORTATION_TAXIS_AND_RIDE_SHARES",
                            },
                        }
                    ],
                    "modified": [],
                    "removed": [],
                    "next_cursor": "dyn_cur_1",
                    "has_more": False,
                }
            return {
                "added": [
                    {
                        "transaction_id": f"dyn_tx_{round_num['n']}",
                        "account_id": "dyn_acct_1",
                        "amount": -1250.00,
                        "date": "2026-05-26",
                        "merchant_name": "Stripe Freelance",
                        "name": "Stripe Payout",
                        "pending": False,
                        "personal_finance_category": {
                            "primary": "INCOME",
                            "detailed": "INCOME_OTHER_INCOME",
                        },
                    }
                ],
                "modified": [],
                "removed": [],
                "next_cursor": f"dyn_cur_{round_num['n']}",
                "has_more": False,
            }
        raise AssertionError(f"Unexpected endpoint: {endpoint}")

    monkeypatch.setattr(plaid_service, "_plaid_post", fake_dynamic_plaid)

    qc = await client.post("/api/plaid/sandbox/quick-connect", json={}, headers=headers)
    assert qc.status_code == 200
    assert qc.json()["transactions_added"] == 1

    sa = await client.post("/api/plaid/sync-all", headers=headers)
    assert sa.status_code == 200
    assert sa.json()["items_synced"] == 1
    assert sa.json()["transactions_added"] == 1
    assert any(ep == "/transactions/refresh" for ep, _ in calls)

    # Verify Dynamic Transactions notifications appear in /api/notifications
    notifs = await client.get("/api/notifications", headers=headers)
    assert notifs.status_code == 200
    titles = [n["title"] for n in notifs.json()]
    assert any("Dynamic transactions synced" in t for t in titles)

    # Verify Plaid webhook triggers background sync
    wh = await client.post(
        "/api/plaid/webhook",
        json={
            "webhook_type": "TRANSACTIONS",
            "webhook_code": "SYNC_UPDATES_AVAILABLE",
            "item_id": "item_dyn_001",
        },
    )
    assert wh.status_code == 200
    assert wh.json()["status"] == "synced"
