"""FastAPI proxy router for the Modal T4 GPU Receipt Extraction API (EasyOCR + TinyContextBiGRU)."""
import time
from pathlib import Path
from typing import Any

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.schemas import ReceiptExtractResponse, ReceiptHealthResponse
from app.services.categorizer import suggest_category_for_text

router = APIRouter(prefix="/receipts", tags=["receipts"])

_ALLOWED_LOCALES = {"pl", "en"}
_ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
_MAX_FILE_BYTES = 12 * 1024 * 1024


def _receipt_base_url() -> str:
    return settings.RECEIPT_API_URL.strip().rstrip("/")


def _make_receipt_http_client(timeout: httpx.Timeout) -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=timeout)


def _extract_error_detail(resp: httpx.Response, fallback: str) -> str:
    try:
        payload = resp.json()
        if isinstance(payload, dict) and payload.get("detail"):
            return str(payload["detail"])
    except Exception:
        pass
    text = resp.text.strip()
    return text[:300] if text else fallback


@router.get("/health", response_model=ReceiptHealthResponse)
async def receipt_service_health(
    _current_user: User = Depends(get_current_user),
) -> ReceiptHealthResponse:
    base_url = _receipt_base_url()
    if not base_url:
        return ReceiptHealthResponse(
            status="offline",
            detail="RECEIPT_API_URL is not configured.",
        )

    started = time.monotonic()
    try:
        async with _make_receipt_http_client(httpx.Timeout(8.0, connect=5.0)) as client:
            resp = await client.get(f"{base_url}/health")
        latency_ms = int((time.monotonic() - started) * 1000)

        if resp.status_code == 200:
            data: dict[str, Any] = resp.json()
            return ReceiptHealthResponse(
                status="ok" if str(data.get("status", "")).lower() == "ok" else "warming",
                device=data.get("device"),
                models=data.get("models") or {},
                latency_ms=latency_ms,
            )

        if resp.status_code in (502, 503, 504):
            return ReceiptHealthResponse(
                status="warming",
                latency_ms=latency_ms,
                detail="Modal T4 GPU container is waking up.",
            )

        return ReceiptHealthResponse(
            status="offline",
            latency_ms=latency_ms,
            detail=f"Upstream returned HTTP {resp.status_code}",
        )
    except httpx.TimeoutException:
        return ReceiptHealthResponse(
            status="warming",
            detail="Modal T4 GPU container is cold-starting (takes ~15–25s on first request).",
        )
    except (httpx.HTTPError, OSError) as exc:
        return ReceiptHealthResponse(
            status="offline",
            detail=f"Unable to reach receipt service: {type(exc).__name__}",
        )


@router.post("/extract", response_model=ReceiptExtractResponse)
async def extract_receipt(
    file: UploadFile = File(...),
    locale: str = Form(default="pl"),
    preprocess: bool = Form(default=True),
    tight_bounds: bool = Form(default=True),
    include_boxes: bool = Form(default=True),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ReceiptExtractResponse:
    norm_locale = (locale or "").strip().lower()
    if norm_locale not in _ALLOWED_LOCALES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported receipt locale. Choose 'pl' or 'en'.",
        )

    filename = file.filename or "receipt.jpg"
    ext = Path(filename).suffix.lower()
    content_type = (file.content_type or "").lower()
    if ext and ext not in _ALLOWED_EXTENSIONS and not content_type.startswith("image/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file format. Upload a .jpg, .jpeg, .png, or .webp image.",
        )

    content = await file.read()
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded receipt image is empty.",
        )
    if len(content) > _MAX_FILE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Receipt image exceeds the 12 MB size limit.",
        )

    base_url = _receipt_base_url()
    if not base_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="RECEIPT_API_URL is not configured.",
        )

    upload_mime = content_type if content_type.startswith("image/") else "image/jpeg"
    form_data = {
        "locale": norm_locale,
        "preprocess": "true" if preprocess else "false",
        "tight_bounds": "true" if tight_bounds else "false",
        "include_boxes": "true" if include_boxes else "false",
    }

    try:
        timeout = httpx.Timeout(connect=15.0, read=75.0, write=20.0, pool=10.0)
        async with _make_receipt_http_client(timeout) as client:
            resp = await client.post(
                f"{base_url}/extract",
                files={"file": (filename, content, upload_mime)},
                data=form_data,
            )
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="GPU cold-start timed out while processing the receipt. Please retry now that the container is warm.",
        ) from exc
    except (httpx.HTTPError, OSError) as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to reach Receipt Extraction API: {type(exc).__name__}",
        ) from exc

    if resp.status_code == 400:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=_extract_error_detail(resp, "Receipt image could not be processed."),
        )
    if resp.status_code >= 500:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=_extract_error_detail(resp, "Receipt Extraction GPU service returned an error."),
        )
    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=_extract_error_detail(
                resp, f"Unexpected upstream status ({resp.status_code})."
            ),
        )

    payload: dict[str, Any] = resp.json()
    company_text = str(payload.get("company") or "").strip()
    suggested_cat_id = None
    suggested_cat_name = None
    if company_text:
        suggested_cat_id, suggested_cat_name, _ = await suggest_category_for_text(
            db, current_user.id, company_text, "debit"
        )

    return ReceiptExtractResponse(
        company=payload.get("company"),
        date=payload.get("date"),
        address=payload.get("address"),
        total=payload.get("total"),
        confidences=payload.get("confidences") or {},
        locale=payload.get("locale") or norm_locale,
        model_type=payload.get("model_type"),
        image_size=payload.get("image_size") or [],
        boxes=payload.get("boxes") or [],
        suggested_category_id=suggested_cat_id,
        suggested_category_name=suggested_cat_name,
    )
