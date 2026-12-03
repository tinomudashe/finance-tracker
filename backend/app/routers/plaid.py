import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import Account, PlaidItem, User
from app.schemas import (
    PlaidExchangeRequest,
    PlaidItemRead,
    PlaidLinkTokenRequest,
    PlaidLinkTokenResponse,
    PlaidSandboxConnectRequest,
    PlaidStatusResponse,
    PlaidSyncResponse,
)
from app.services.plaid_service import (
    create_plaid_link_token,
    create_sandbox_quick_connection,
    disconnect_plaid_item,
    exchange_public_token_and_sync,
    get_plaid_environment,
    is_plaid_configured,
    normalize_redirect_uri,
    parse_country_codes,
    sync_plaid_item,
)

router = APIRouter(prefix="/plaid", tags=["plaid"])


async def _serialize_plaid_item(db: AsyncSession, item: PlaidItem) -> PlaidItemRead:
    cnt = await db.scalar(
        select(func.count()).select_from(Account).where(Account.plaid_item_id == item.id)
    )
    return PlaidItemRead(
        id=item.id,
        item_id=item.item_id,
        institution_id=item.institution_id,
        institution_name=item.institution_name,
        institution_logo_url=item.institution_logo_url,
        country_codes=item.country_codes,
        status=item.status,
        account_count=int(cnt or 0),
        last_synced_at=item.last_synced_at,
        created_at=item.created_at,
    )


@router.get("/status", response_model=PlaidStatusResponse)
async def get_plaid_status(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PlaidStatusResponse:
    items = list(
        await db.scalars(
            select(PlaidItem)
            .where(PlaidItem.user_id == current_user.id)
            .order_by(PlaidItem.created_at.desc())
        )
    )
    serialized = [await _serialize_plaid_item(db, it) for it in items]
    return PlaidStatusResponse(
        configured=is_plaid_configured(),
        environment=get_plaid_environment(),
        country_codes=parse_country_codes(),
        redirect_uri_configured=bool(normalize_redirect_uri(settings.PLAID_REDIRECT_URI)),
        items=serialized,
    )


@router.post("/link-token", response_model=PlaidLinkTokenResponse)
@router.post("/create_link_token", response_model=PlaidLinkTokenResponse)
async def create_link_token_endpoint(
    payload: PlaidLinkTokenRequest = PlaidLinkTokenRequest(),
    current_user: User = Depends(get_current_user),
) -> PlaidLinkTokenResponse:
    res = await create_plaid_link_token(
        user=current_user,
        country_codes=payload.country_codes,
        language=payload.language,
    )
    return PlaidLinkTokenResponse(**res)


@router.post("/exchange-token", response_model=PlaidSyncResponse)
@router.post("/set_access_token", response_model=PlaidSyncResponse)
async def exchange_token_endpoint(
    payload: PlaidExchangeRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PlaidSyncResponse:
    res = await exchange_public_token_and_sync(
        db=db,
        user=current_user,
        public_token=payload.public_token,
        institution_id=payload.institution_id,
        institution_name=payload.institution_name,
        country_codes=payload.country_codes,
    )
    item_read = await _serialize_plaid_item(db, res["item"])
    return PlaidSyncResponse(
        item=item_read,
        accounts_linked=res["accounts_linked"],
        transactions_added=res["transactions_added"],
        transactions_modified=res["transactions_modified"],
        transactions_removed=res["transactions_removed"],
        status_note=res["status_note"],
    )


@router.post("/sandbox/quick-connect", response_model=PlaidSyncResponse)
async def sandbox_quick_connect_endpoint(
    payload: PlaidSandboxConnectRequest = PlaidSandboxConnectRequest(),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PlaidSyncResponse:
    res = await create_sandbox_quick_connection(
        db=db,
        user=current_user,
        institution_id=payload.institution_id,
        institution_name=payload.institution_name,
        dynamic_transactions=payload.dynamic_transactions,
    )
    item_read = await _serialize_plaid_item(db, res["item"])
    return PlaidSyncResponse(
        item=item_read,
        accounts_linked=res["accounts_linked"],
        transactions_added=res["transactions_added"],
        transactions_modified=res["transactions_modified"],
        transactions_removed=res["transactions_removed"],
        status_note=res["status_note"],
    )


@router.post("/items/{plaid_item_id}/sync", response_model=PlaidSyncResponse)
async def sync_single_item_endpoint(
    plaid_item_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PlaidSyncResponse:
    item = await db.scalar(
        select(PlaidItem).where(
            PlaidItem.id == plaid_item_id,
            PlaidItem.user_id == current_user.id,
        )
    )
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plaid item not found")

    res = await sync_plaid_item(db, item, current_user, trigger_refresh=True)
    item_read = await _serialize_plaid_item(db, res["item"])
    return PlaidSyncResponse(
        item=item_read,
        accounts_linked=res["accounts_linked"],
        transactions_added=res["transactions_added"],
        transactions_modified=res["transactions_modified"],
        transactions_removed=res["transactions_removed"],
        status_note=res["status_note"],
    )


@router.post("/sync-all")
async def sync_all_items_endpoint(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    items = list(
        await db.scalars(select(PlaidItem).where(PlaidItem.user_id == current_user.id))
    )
    added = 0
    modified = 0
    removed = 0
    for item in items:
        res = await sync_plaid_item(db, item, current_user, trigger_refresh=True)
        added += res["transactions_added"]
        modified += res["transactions_modified"]
        removed += res["transactions_removed"]
    return {
        "items_synced": len(items),
        "transactions_added": added,
        "transactions_modified": modified,
        "transactions_removed": removed,
    }


@router.delete("/items/{plaid_item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_plaid_item_endpoint(
    plaid_item_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    item = await db.scalar(
        select(PlaidItem).where(
            PlaidItem.id == plaid_item_id,
            PlaidItem.user_id == current_user.id,
        )
    )
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plaid item not found")
    await disconnect_plaid_item(db, item, current_user)


@router.post("/webhook")
async def plaid_webhook_receiver(
    payload: dict[str, Any],
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    webhook_type = str(payload.get("webhook_type") or "").upper()
    webhook_code = str(payload.get("webhook_code") or "").upper()
    plaid_item_str = str(payload.get("item_id") or "")

    if (
        webhook_type == "TRANSACTIONS"
        and webhook_code
        in ("SYNC_UPDATES_AVAILABLE", "DEFAULT_UPDATE", "INITIAL_UPDATE", "HISTORICAL_UPDATE")
        and plaid_item_str
    ):
        item = await db.scalar(select(PlaidItem).where(PlaidItem.item_id == plaid_item_str))
        if item:
            user = await db.scalar(select(User).where(User.id == item.user_id))
            if user and user.is_active:
                await sync_plaid_item(db, item, user)
                return {"status": "synced"}

    return {"status": "acknowledged"}
