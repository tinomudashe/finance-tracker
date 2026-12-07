from typing import Any

import httpx
import pytest
from httpx import AsyncClient

from app.core.config import settings


async def _register_headers(client: AsyncClient, email: str) -> dict[str, str]:
    reg = await client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "StrongPassword123!",
            "full_name": "Receipt Tester",
        },
    )
    assert reg.status_code == 201
    return {"Authorization": f"Bearer {reg.json()['access_token']}"}


@pytest.mark.asyncio
async def test_receipt_health_ok_warming_and_offline(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
):
    headers = await _register_headers(client, "receipt.health@financetrace.eu")
    monkeypatch.setattr(
        settings,
        "RECEIPT_API_URL",
        "https://mock-receipt-gpu.modal.run",
    )

    mode = {"state": "ok"}

    class FakeAsyncClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> "FakeAsyncClient":
            return self

        async def __aexit__(self, *args: Any) -> None:
            return None

        async def get(self, url: str) -> httpx.Response:
            req = httpx.Request("GET", url)
            if mode["state"] == "ok":
                return httpx.Response(
                    200,
                    request=req,
                    json={
                        "status": "ok",
                        "device": "cuda",
                        "models": {
                            "en": {
                                "model_type": "tiny_context_bigru",
                                "meta": {"val_macro_f1": 0.8811, "max_side": 1600},
                            },
                            "pl": {
                                "model_type": "tiny_context_bigru",
                                "meta": {
                                    "strategy": "Fresh-BiGRU",
                                    "polish_val_macro_f1": 0.9545,
                                    "max_side": 1600,
                                },
                            },
                        },
                    },
                )
            if mode["state"] == "timeout":
                raise httpx.ReadTimeout("Modal T4 container waking", request=req)
            if mode["state"] == "http_503":
                return httpx.Response(503, request=req, json={"detail": "Warming"})
            raise httpx.ConnectError("DNS/network unreachable", request=req)

    monkeypatch.setattr(
        "app.routers.receipts._make_receipt_http_client",
        lambda _timeout: FakeAsyncClient(),
    )

    ok_resp = await client.get("/api/receipts/health", headers=headers)
    assert ok_resp.status_code == 200
    ok_json = ok_resp.json()
    assert ok_json["status"] == "ok"
    assert ok_json["device"] == "cuda"
    assert "pl" in ok_json["models"] and "en" in ok_json["models"]

    mode["state"] = "timeout"
    warm_resp = await client.get("/api/receipts/health", headers=headers)
    assert warm_resp.status_code == 200
    assert warm_resp.json()["status"] == "warming"

    mode["state"] = "http_503"
    warm_503 = await client.get("/api/receipts/health", headers=headers)
    assert warm_503.status_code == 200
    assert warm_503.json()["status"] == "warming"

    mode["state"] = "offline"
    off_resp = await client.get("/api/receipts/health", headers=headers)
    assert off_resp.status_code == 200
    assert off_resp.json()["status"] == "offline"


@pytest.mark.asyncio
async def test_receipt_extract_success_validation_and_timeout(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
):
    headers = await _register_headers(client, "receipt.extract@financetrace.eu")
    monkeypatch.setattr(
        settings,
        "RECEIPT_API_URL",
        "https://mock-receipt-gpu.modal.run",
    )

    state: dict[str, Any] = {"mode": "ok", "captured_data": None, "timeout": None}

    class FakeExtractClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            state["timeout"] = kwargs.get("timeout")

        async def __aenter__(self) -> "FakeExtractClient":
            return self

        async def __aexit__(self, *args: Any) -> None:
            return None

        async def post(self, url: str, files: Any = None, data: Any = None) -> httpx.Response:
            req = httpx.Request("POST", url)
            state["captured_data"] = data
            if state["mode"] == "timeout":
                raise httpx.ReadTimeout("Cold start exceeded", request=req)
            if state["mode"] == "upstream_400":
                return httpx.Response(400, request=req, json={"detail": "Corrupt image file"})
            loc = (data or {}).get("locale", "pl")
            return httpx.Response(
                200,
                request=req,
                json={
                    "company": "Biedronka Supermarket" if loc == "pl" else "GROCERY",
                    "date": "15/03/2024",
                    "address": "18 JALAN MERDEKA 43000 KAJANG SELANGOR",
                    "total": "42,50" if loc == "pl" else "42.50",
                    "confidences": {
                        "company": 0.9997,
                        "date": 0.9814,
                        "address": 0.947,
                        "total": 0.9948,
                    },
                    "locale": loc,
                    "model_type": "tiny_context_bigru",
                    "image_size": [700, 900],
                    "boxes": [
                        {
                            "text": "42.50",
                            "bbox": [520.0, 590.0, 640.0, 622.0],
                            "ocr_conf": 0.98,
                            "pred_label": "TOTAL",
                            "pred_prob": 0.9948,
                            "probs": {
                                "OTHER": 0.001,
                                "COMPANY": 0.001,
                                "DATE": 0.001,
                                "ADDRESS": 0.002,
                                "TOTAL": 0.995,
                            },
                        }
                    ],
                },
            )

    monkeypatch.setattr(
        "app.routers.receipts._make_receipt_http_client",
        lambda timeout: FakeExtractClient(timeout=timeout),
    )

    # 1. Valid PL extraction with bounding boxes + TF-IDF Groceries category suggestion
    pl_resp = await client.post(
        "/api/receipts/extract",
        headers=headers,
        files={"file": ("biedronka.jpg", b"\xff\xd8\xff\xe0fake-jpeg-bytes", "image/jpeg")},
        data={
            "locale": "pl",
            "preprocess": "true",
            "tight_bounds": "true",
            "include_boxes": "true",
        },
    )
    assert pl_resp.status_code == 200
    pl_body = pl_resp.json()
    assert pl_body["company"] == "Biedronka Supermarket"
    assert pl_body["total"] == "42,50"
    assert pl_body["image_size"] == [700, 900]
    assert len(pl_body["boxes"]) == 1
    assert pl_body["boxes"][0]["pred_label"] == "TOTAL"
    assert pl_body["suggested_category_name"] == "Groceries"
    assert pl_body["suggested_category_id"] is not None
    assert state["captured_data"]["locale"] == "pl"
    assert state["timeout"] is not None and state["timeout"].read >= 70.0

    # 2. Valid EN extraction
    en_resp = await client.post(
        "/api/receipts/extract",
        headers=headers,
        files={"file": ("sroie.png", b"\x89PNG\r\n\x1a\nfake-png", "image/png")},
        data={"locale": "en", "include_boxes": "true"},
    )
    assert en_resp.status_code == 200
    assert en_resp.json()["locale"] == "en"
    assert en_resp.json()["company"] == "GROCERY"

    # 3. Empty file -> 400
    empty_resp = await client.post(
        "/api/receipts/extract",
        headers=headers,
        files={"file": ("empty.jpg", b"", "image/jpeg")},
        data={"locale": "pl"},
    )
    assert empty_resp.status_code == 400

    # 4. Invalid locale -> 400
    bad_locale = await client.post(
        "/api/receipts/extract",
        headers=headers,
        files={"file": ("receipt.jpg", b"\xff\xd8\xff\xe0abc", "image/jpeg")},
        data={"locale": "de"},
    )
    assert bad_locale.status_code == 400

    # 5. Upstream 400 propagates cleanly
    state["mode"] = "upstream_400"
    up_400 = await client.post(
        "/api/receipts/extract",
        headers=headers,
        files={"file": ("bad.jpg", b"not-an-image", "image/jpeg")},
        data={"locale": "en"},
    )
    assert up_400.status_code == 400
    assert "Corrupt image file" in up_400.json()["detail"]

    # 6. Upstream cold-start timeout -> 504
    state["mode"] = "timeout"
    up_504 = await client.post(
        "/api/receipts/extract",
        headers=headers,
        files={"file": ("slow.jpg", b"\xff\xd8\xff\xe0abc", "image/jpeg")},
        data={"locale": "pl"},
    )
    assert up_504.status_code == 504
