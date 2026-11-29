from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.services import plaid_service
from app.services.plaid_service import decrypt_plaid_token, encrypt_plaid_token


def test_plaid_token_encryption_roundtrip():
    raw = "access-sandbox-8f42b7c1-eu-psd2-token"
    encrypted = encrypt_plaid_token(raw)
    assert raw not in encrypted
    assert decrypt_plaid_token(encrypted) == raw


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
        json={"country_codes": ["PL", "FR", "DE"], "language": "pl"},
        headers=auth_headers,
    )
    assert lt_resp.status_code == 200
    assert lt_resp.json()["link_token"] == "link-sandbox-eu-token-123"
    _, lt_payload = captured_calls[-1]
    assert lt_payload["country_codes"] == ["PL", "FR", "DE"]
    assert lt_payload["language"] == "pl"
    assert lt_payload["redirect_uri"] == "http://localhost:3000/"
    assert lt_payload["transactions"]["days_requested"] == 90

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
        "/api/plaid/link-token",
        json={"country_codes": ["PL", "FR"]},
        headers=auth_headers,
    )
    assert lt_fallback.status_code == 200
    assert lt_fallback.json()["link_token"] == "link-sandbox-fallback-ok"
