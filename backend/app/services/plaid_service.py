import asyncio
import base64
import hashlib
import hmac
import os
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

import httpx
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import store
from app.core.config import settings
from app.models import Account, Category, PlaidItem, Transaction, User

try:
    from cryptography.fernet import Fernet

    _HAS_FERNET = True
except Exception:  # pragma: no cover
    _HAS_FERNET = False

TWO_PLACES = Decimal("0.01")
DYNAMIC_POLL_DELAY_SECONDS = 1.1

PLAID_ENVIRONMENTS: dict[str, str] = {
    "sandbox": "https://sandbox.plaid.com",
    "development": "https://development.plaid.com",
    "production": "https://production.plaid.com",
}

SUPPORTED_PLAID_LANGUAGES = {
    "en",
    "fr",
    "es",
    "nl",
    "de",
    "it",
    "pl",
    "da",
    "no",
    "sv",
    "et",
    "lt",
    "lv",
    "pt",
    "ro",
}


class PlaidApiException(Exception):
    def __init__(self, status_code: int, error_code: str, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.error_code = error_code
        self.message = message


def is_plaid_configured() -> bool:
    return bool(settings.PLAID_CLIENT_ID.strip() and settings.PLAID_SECRET.strip())


def get_plaid_environment() -> str:
    env = settings.PLAID_ENV.strip().lower() or "sandbox"
    return env if env in PLAID_ENVIRONMENTS else "sandbox"


def get_plaid_base_url() -> str:
    return PLAID_ENVIRONMENTS[get_plaid_environment()]


NON_OAUTH_COUNTRIES = {"US", "CA"}


def normalize_redirect_uri(raw: str | None) -> str:
    """Normalize malformed scheme-relative or bare localhost redirect URIs."""
    val = (raw or "").strip()
    if not val:
        return ""
    if val.startswith("//"):
        scheme = "http:" if ("localhost" in val or "127.0.0.1" in val) else "https:"
        return f"{scheme}{val}"
    if val.startswith(("localhost:", "127.0.0.1:")):
        return f"http://{val}"
    return val


def parse_plaid_products(raw: str | list[str] | None = None) -> list[str]:
    if isinstance(raw, list):
        prods = [p.strip().lower() for p in raw if p and p.strip()]
    elif isinstance(raw, str) and raw.strip():
        prods = [p.strip().lower() for p in raw.split(",") if p.strip()]
    else:
        prods = [p.strip().lower() for p in settings.PLAID_PRODUCTS.split(",") if p.strip()]
    return prods or ["transactions"]


def parse_country_codes(raw: str | list[str] | None = None) -> list[str]:
    if isinstance(raw, list):
        codes = [c.strip().upper() for c in raw if c and len(c.strip()) == 2]
    elif isinstance(raw, str) and raw.strip():
        codes = [c.strip().upper() for c in raw.split(",") if len(c.strip()) == 2]
    else:
        codes = [
            c.strip().upper()
            for c in settings.PLAID_COUNTRY_CODES.split(",")
            if len(c.strip()) == 2
        ]
    filtered = [c for c in codes if c != "PL"]
    return filtered or ["US", "IE", "GB", "FR", "DE", "ES", "NL"]


def _derive_key_bytes() -> bytes:
    return hashlib.sha256(settings.SECRET_KEY.encode("utf-8")).digest()


def encrypt_plaid_token(plain_token: str) -> str:
    """Encrypt Plaid access_token at rest before persisting to PostgreSQL."""
    key_bytes = _derive_key_bytes()
    if _HAS_FERNET:
        fernet = Fernet(base64.urlsafe_b64encode(key_bytes))
        return "fernet:" + fernet.encrypt(plain_token.encode("utf-8")).decode("ascii")

    nonce = os.urandom(16)
    pt = plain_token.encode("utf-8")
    stream = b"".join(
        hashlib.sha256(key_bytes + nonce + idx.to_bytes(4, "big")).digest()
        for idx in range((len(pt) // 32) + 1)
    )[: len(pt)]
    cipher = bytes(a ^ b for a, b in zip(pt, stream))
    mac = hmac.new(key_bytes, nonce + cipher, hashlib.sha256).digest()
    blob = base64.urlsafe_b64encode(nonce + mac + cipher).decode("ascii")
    return f"hmac:{blob}"


def decrypt_plaid_token(stored: str) -> str:
    key_bytes = _derive_key_bytes()
    if stored.startswith("fernet:") and _HAS_FERNET:
        fernet = Fernet(base64.urlsafe_b64encode(key_bytes))
        return fernet.decrypt(stored[len("fernet:") :].encode("ascii")).decode("utf-8")
    if stored.startswith("hmac:"):
        raw = base64.urlsafe_b64decode(stored[len("hmac:") :].encode("ascii"))
        nonce, mac, cipher = raw[:16], raw[16:48], raw[48:]
        expected = hmac.new(key_bytes, nonce + cipher, hashlib.sha256).digest()
        if not hmac.compare_digest(mac, expected):
            raise ValueError("Encrypted Plaid token integrity check failed")
        stream = b"".join(
            hashlib.sha256(key_bytes + nonce + idx.to_bytes(4, "big")).digest()
            for idx in range((len(cipher) // 32) + 1)
        )[: len(cipher)]
        return bytes(a ^ b for a, b in zip(cipher, stream)).decode("utf-8")
    raise ValueError("Unsupported encrypted Plaid token format")


async def _plaid_post(endpoint: str, payload: dict[str, Any]) -> dict[str, Any]:
    if not is_plaid_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Plaid API keys are not configured yet. Set PLAID_CLIENT_ID and PLAID_SECRET "
                "in your environment and restart or reload FastAPI."
            ),
        )

    url = f"{get_plaid_base_url()}{endpoint}"
    body = {
        "client_id": settings.PLAID_CLIENT_ID.strip(),
        "secret": settings.PLAID_SECRET.strip(),
        **payload,
    }
    headers = {
        "Content-Type": "application/json",
        "Plaid-Version": "2020-09-14",
    }

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(url, json=body, headers=headers)
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to reach Plaid ({get_plaid_environment()}): {exc}",
        ) from exc

    data = resp.json() if resp.content else {}
    if resp.status_code >= 400:
        err_code = str(data.get("error_code") or "PLAID_ERROR")
        err_msg = str(
            data.get("display_message")
            or data.get("error_message")
            or f"Plaid request failed ({resp.status_code})"
        )
        raise PlaidApiException(resp.status_code, err_code, err_msg)

    return data


async def create_plaid_link_token(
    user: User,
    country_codes: list[str] | None = None,
    language: str | None = None,
) -> dict[str, Any]:
    """
    Create a Plaid Link token following the official Plaid Quickstart specification
    (https://plaid.com/docs/quickstart/):
      - `products`: parsed from `PLAID_PRODUCTS` (default `["transactions"]`)
      - `country_codes`: parsed from request or `PLAID_COUNTRY_CODES`
      - `redirect_uri`: omitted when blank (standard Quickstart Sandbox flow uses popup OAuth
        without requiring redirect URI registration); if set and not yet allowlisted in Plaid
        Dashboard, falls back cleanly without `redirect_uri` in Sandbox while preserving `codes`.
    """
    codes = parse_country_codes(country_codes)
    products = parse_plaid_products()
    pref_lang = (language or (user.preferences or {}).get("language") or "en").lower()
    resolved_lang = pref_lang if pref_lang in SUPPORTED_PLAID_LANGUAGES else "en"
    env = get_plaid_environment()

    payload: dict[str, Any] = {
        "user": {"client_user_id": str(user.id)},
        "client_name": "FinanceTrace",
        "products": products,
        "country_codes": codes,
        "language": resolved_lang,
    }
    norm_redirect = normalize_redirect_uri(settings.PLAID_REDIRECT_URI)
    if norm_redirect:
        payload["redirect_uri"] = norm_redirect
    if settings.PLAID_WEBHOOK_URL.strip():
        payload["webhook"] = settings.PLAID_WEBHOOK_URL.strip()

    oauth_redirect_missing = False

    try:
        out = await _plaid_post("/link/token/create", payload)
    except PlaidApiException as exc:
        is_redirect_err = "redirect_uri" in payload and (
            "redirect" in exc.message.lower()
            or exc.error_code in ("INVALID_FIELD", "INVALID_CONFIGURATION")
        )
        if not is_redirect_err:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail=exc.message
            ) from exc

        # Try alternate trailing-slash variant first (`http://localhost:3000/` <-> `http://localhost:3000`)
        cur_uri = str(payload["redirect_uri"])
        alt_uri = cur_uri.rstrip("/") if cur_uri.endswith("/") else f"{cur_uri}/"
        alt_payload = {**payload, "redirect_uri": alt_uri}
        try:
            out = await _plaid_post("/link/token/create", alt_payload)
        except PlaidApiException:
            has_non_oauth = any(c in NON_OAUTH_COUNTRIES for c in codes)
            if not has_non_oauth and env != "sandbox":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"European bank sign-in in {env} requires '{norm_redirect}' to be added "
                        "under Allowed Redirect URIs in your Plaid Dashboard (Developers -> API)."
                    ),
                ) from exc

            # In Sandbox, Plaid Quickstart runs without `redirect_uri` (simulating OAuth via popup)
            oauth_redirect_missing = True
            fallback_payload = {k: v for k, v in payload.items() if k != "redirect_uri"}
            try:
                out = await _plaid_post("/link/token/create", fallback_payload)
            except PlaidApiException as retry_exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST, detail=retry_exc.message
                ) from retry_exc

    return {
        "link_token": out["link_token"],
        "expiration": out.get("expiration"),
        "environment": env,
        "country_codes": codes,
        "oauth_redirect_missing": oauth_redirect_missing,
    }


def _map_plaid_account_type(plaid_type: str | None, plaid_subtype: str | None) -> str:
    t = (plaid_type or "").lower()
    sub = (plaid_subtype or "").lower()
    if t == "credit" or "credit" in sub:
        return "credit"
    if t in ("investment", "brokerage"):
        return "investment"
    if sub in ("savings", "isa", "cash isa", "money market", "cd", "hsa"):
        return "savings"
    if sub in ("paypal", "prepaid", "cash management", "ebt"):
        return "cash"
    return "checking"


def _compute_plaid_live_balance(balances: dict[str, Any], mapped_type: str) -> Decimal:
    raw = balances.get("current")
    if raw is None:
        raw = balances.get("available") or 0
    dec = Decimal(str(raw)).quantize(TWO_PLACES)
    # Plaid reports credit card debt as a positive `current` balance
    if mapped_type == "credit" and dec > 0:
        return -dec
    return dec


def _resolve_category_for_plaid_tx(
    plaid_tx: dict[str, Any],
    tx_type: str,
    categories_by_lower: dict[str, Category],
    fallback_income: Category,
    fallback_expense: Category,
    fallback_transfer: Category,
) -> Category:
    pfc = (plaid_tx.get("personal_finance_category") or {}).get("primary") or ""
    pfc_detailed = (plaid_tx.get("personal_finance_category") or {}).get("detailed") or ""
    merchant_blob = (
        f"{plaid_tx.get('merchant_name') or ''} {plaid_tx.get('name') or ''}".lower()
    )

    if tx_type == "transfer" or pfc.startswith("TRANSFER_"):
        return categories_by_lower.get("transfer") or fallback_transfer

    if tx_type == "credit" or pfc == "INCOME":
        if "DIVIDEND" in pfc_detailed or "INTEREST" in pfc_detailed:
            return categories_by_lower.get("investment") or fallback_income
        if "FREELANCE" in merchant_blob or "STRIPE" in merchant_blob.upper():
            return categories_by_lower.get("freelance") or fallback_income
        return categories_by_lower.get("salary") or fallback_income

    # Expense mapping
    if pfc == "FOOD_AND_DRINK":
        if "GROCERIES" in pfc_detailed or any(
            kw in merchant_blob for kw in ("market", "supermarket", "biedronka", "carrefour", "lidl", "aldi", "tesco")
        ):
            return categories_by_lower.get("groceries") or fallback_expense
        return categories_by_lower.get("dining") or fallback_expense

    mapping: dict[str, str] = {
        "RENT_AND_UTILITIES": "utilities" if "UTILITIES" in pfc_detailed else "rent",
        "TRANSPORTATION": "transport",
        "TRAVEL": "transport",
        "GENERAL_MERCHANDISE": "shopping",
        "ENTERTAINMENT": "entertainment",
        "MEDICAL": "healthcare",
        "PERSONAL_CARE": "healthcare",
        "HOME_IMPROVEMENT": "rent",
    }
    target_name = mapping.get(pfc)
    if target_name and target_name in categories_by_lower:
        return categories_by_lower[target_name]

    return categories_by_lower.get("shopping") or fallback_expense


async def _ensure_user_fallback_categories(
    db: AsyncSession,
    user_id: Any,
) -> tuple[dict[str, Category], Category, Category, Category]:
    cats = list(await db.scalars(select(Category).where(Category.user_id == user_id)))
    by_lower = {c.name.lower(): c for c in cats}

    async def get_or_make(name: str, ctype: str, color: str, icon: str) -> Category:
        existing = by_lower.get(name.lower())
        if existing:
            return existing
        created = Category(
            user_id=user_id,
            name=name,
            type=ctype,
            color=color,
            icon=icon,
            is_system=True,
        )
        db.add(created)
        await db.flush()
        by_lower[name.lower()] = created
        return created

    inc = next((c for c in cats if c.type == "income"), None) or await get_or_make(
        "Salary", "income", "#0352ff", "wallet"
    )
    exp = next((c for c in cats if c.type == "expense"), None) or await get_or_make(
        "Shopping", "expense", "#0b0f17", "shopping"
    )
    trf = next((c for c in cats if c.type == "transfer"), None) or await get_or_make(
        "Transfer", "transfer", "#334155", "arrowR"
    )
    return by_lower, inc, exp, trf


async def sync_plaid_item(
    db: AsyncSession,
    item: PlaidItem,
    user: User,
    *,
    trigger_refresh: bool = False,
    wait_for_initial: bool = False,
) -> dict[str, Any]:
    access_token = decrypt_plaid_token(item.access_token_encrypted)

    # 0. When refreshing on demand (e.g. Dynamic Transactions `user_transactions_dynamic`),
    #    ask Plaid to mint fresh simulated transactions & updated balances before pulling deltas.
    if trigger_refresh:
        try:
            await _plaid_post("/transactions/refresh", {"access_token": access_token})
            if DYNAMIC_POLL_DELAY_SECONDS > 0:
                await asyncio.sleep(DYNAMIC_POLL_DELAY_SECONDS)
        except Exception:
            pass

    # 1. Fetch latest accounts & live balances from Plaid
    try:
        accts_resp = await _plaid_post("/accounts/get", {"access_token": access_token})
    except PlaidApiException as exc:
        item.status = exc.error_code.lower()[:24]
        await db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=exc.message) from exc

    plaid_accounts = accts_resp.get("accounts", [])
    default_cur = ((user.preferences or {}).get("currency") or "EUR")[:3].upper()

    existing_accounts = {
        a.plaid_account_id: a
        for a in await db.scalars(
            select(Account).where(
                Account.user_id == user.id,
                Account.plaid_account_id.is_not(None),
            )
        )
        if a.plaid_account_id
    }

    acct_by_plaid_id: dict[str, Account] = {}
    live_balances_by_acct_id: dict[Any, Decimal] = {}

    for pa in plaid_accounts:
        paid = str(pa["account_id"])
        mapped_type = _map_plaid_account_type(pa.get("type"), pa.get("subtype"))
        balances = pa.get("balances") or {}
        iso_cur = (
            balances.get("iso_currency_code")
            or balances.get("unofficial_currency_code")
            or default_cur
        )[:3].upper()
        live_bal = _compute_plaid_live_balance(balances, mapped_type)
        mask = str(pa.get("mask") or "")[:16] or None
        raw_name = (pa.get("name") or pa.get("official_name") or "Linked Account").strip()
        inst_prefix = item.institution_name.strip() if item.institution_name else ""
        display_name = (
            f"{inst_prefix} · {raw_name}"[:100]
            if inst_prefix and not raw_name.lower().startswith(inst_prefix.lower())
            else raw_name[:100]
        )

        acct = existing_accounts.get(paid)
        if not acct:
            acct = Account(
                user_id=user.id,
                plaid_item_id=item.id,
                plaid_account_id=paid,
                institution_name=item.institution_name,
                institution_logo_url=item.institution_logo_url,
                mask=mask,
                name=display_name,
                account_type=mapped_type,
                currency=iso_cur,
                opening_balance=live_bal,
                is_active=True,
            )
            db.add(acct)
            await db.flush()
            existing_accounts[paid] = acct
        else:
            acct.plaid_item_id = item.id
            acct.institution_name = item.institution_name
            if item.institution_logo_url:
                acct.institution_logo_url = item.institution_logo_url
            acct.mask = mask
            acct.currency = iso_cur

        acct_by_plaid_id[paid] = acct
        live_balances_by_acct_id[acct.id] = live_bal

    # 2. Incremental `/transactions/sync` cursor loop (with brief poll if Plaid is still minting
    #    initial or dynamic refresh transactions)
    cursor = item.sync_cursor or ""
    added_count = 0
    modified_count = 0
    removed_count = 0
    status_note: str | None = None
    newly_added_events: list[dict[str, Any]] = []
    cur_sym_map = {"USD": "$", "EUR": "€", "GBP": "£"}

    by_lower, fb_inc, fb_exp, fb_trf = await _ensure_user_fallback_categories(db, user.id)

    max_polls = 2 if (trigger_refresh or wait_for_initial) else 1
    for attempt in range(max_polls):
        has_more = True
        status_note = None
        while has_more:
            sync_req: dict[str, Any] = {"access_token": access_token, "count": 250}
            if cursor:
                sync_req["cursor"] = cursor

            try:
                sync_resp = await _plaid_post("/transactions/sync", sync_req)
            except PlaidApiException as exc:
                if exc.error_code == "PRODUCT_NOT_READY":
                    item.status = "initializing"
                    status_note = (
                        "Accounts linked! Preparing initial transaction history — "
                        "click Sync Banks in a moment."
                    )
                    break
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST, detail=exc.message
                ) from exc

            for ptx in sync_resp.get("added", []):
                acct = acct_by_plaid_id.get(str(ptx.get("account_id") or ""))
                if not acct:
                    continue
                raw_amt = Decimal(str(ptx.get("amount") or 0)).quantize(TWO_PLACES)
                if raw_amt == 0:
                    continue

                pfc_primary = (
                    (ptx.get("personal_finance_category") or {}).get("primary") or ""
                ).upper()
                if raw_amt < 0:
                    tx_type = "credit"
                elif pfc_primary.startswith("TRANSFER_OUT"):
                    tx_type = "transfer"
                else:
                    tx_type = "debit"

                abs_amt = abs(raw_amt)
                cat = _resolve_category_for_plaid_tx(ptx, tx_type, by_lower, fb_inc, fb_exp, fb_trf)
                tx_date_str = ptx.get("authorized_date") or ptx.get("date")
                tx_date = date.fromisoformat(tx_date_str) if tx_date_str else date.today()
                m_name = (ptx.get("merchant_name") or "").strip()[:120] or None
                m_logo = (ptx.get("logo_url") or "").strip() or None
                desc = (m_name or ptx.get("name") or "Bank transaction").strip()
                ptx_id = str(ptx["transaction_id"])
                is_pending = bool(ptx.get("pending", False))

                existing_tx = await db.scalar(
                    select(Transaction).where(Transaction.plaid_transaction_id == ptx_id)
                )
                if existing_tx:
                    existing_tx.account_id = acct.id
                    existing_tx.category_id = cat.id
                    existing_tx.amount = abs_amt
                    existing_tx.transaction_date = tx_date
                    existing_tx.type = tx_type
                    existing_tx.description = desc
                    existing_tx.merchant_name = m_name
                    if m_logo:
                        existing_tx.merchant_logo_url = m_logo
                    existing_tx.is_reconciled = not is_pending
                else:
                    db.add(
                        Transaction(
                            user_id=user.id,
                            account_id=acct.id,
                            category_id=cat.id,
                            amount=abs_amt,
                            transaction_date=tx_date,
                            type=tx_type,
                            description=desc,
                            merchant_name=m_name,
                            merchant_logo_url=m_logo,
                            reference_no=ptx_id[:100],
                            plaid_transaction_id=ptx_id,
                            is_reconciled=not is_pending,
                        )
                    )
                    added_count += 1
                    sym = cur_sym_map.get(acct.currency.upper(), "$")
                    newly_added_events.append(
                        {
                            "ptx_id": ptx_id,
                            "label": m_name or desc,
                            "amount": abs_amt,
                            "sym": sym,
                            "tx_type": tx_type,
                            "acct_name": acct.name,
                            "tx_date": tx_date,
                            "pending": is_pending,
                        }
                    )

            for ptx in sync_resp.get("modified", []):
                ptx_id = str(ptx.get("transaction_id") or "")
                existing_tx = await db.scalar(
                    select(Transaction).where(
                        Transaction.plaid_transaction_id == ptx_id,
                        Transaction.user_id == user.id,
                    )
                )
                if not existing_tx:
                    continue
                raw_amt = Decimal(str(ptx.get("amount") or 0)).quantize(TWO_PLACES)
                if raw_amt == 0:
                    continue
                pfc_primary = (
                    (ptx.get("personal_finance_category") or {}).get("primary") or ""
                ).upper()
                tx_type = (
                    "credit"
                    if raw_amt < 0
                    else ("transfer" if pfc_primary.startswith("TRANSFER_OUT") else "debit")
                )
                cat = _resolve_category_for_plaid_tx(ptx, tx_type, by_lower, fb_inc, fb_exp, fb_trf)
                tx_date_str = ptx.get("authorized_date") or ptx.get("date")
                if tx_date_str:
                    existing_tx.transaction_date = date.fromisoformat(tx_date_str)
                existing_tx.amount = abs(raw_amt)
                existing_tx.type = tx_type
                existing_tx.category_id = cat.id
                existing_tx.description = (
                    ptx.get("merchant_name") or ptx.get("name") or existing_tx.description
                )
                existing_tx.is_reconciled = not bool(ptx.get("pending", False))
                modified_count += 1

            for rem in sync_resp.get("removed", []):
                rem_id = str(rem.get("transaction_id") or "")
                if not rem_id:
                    continue
                existing_tx = await db.scalar(
                    select(Transaction).where(
                        Transaction.plaid_transaction_id == rem_id,
                        Transaction.user_id == user.id,
                    )
                )
                if existing_tx:
                    await db.delete(existing_tx)
                    removed_count += 1

            cursor = sync_resp.get("next_cursor") or cursor
            has_more = bool(sync_resp.get("has_more"))
            if not sync_resp.get("next_cursor"):
                break

        if added_count > 0 or modified_count > 0 or removed_count > 0:
            break
        if attempt + 1 < max_polls and DYNAMIC_POLL_DELAY_SECONDS > 0:
            await asyncio.sleep(DYNAMIC_POLL_DELAY_SECONDS)

    await db.flush()

    # 3. Calibrate each linked account's opening_balance so
    #    `opening_balance + money_in - money_out == plaid_live_balance` to the exact cent!
    for acct_id, live_bal in live_balances_by_acct_id.items():
        acct_obj = next((a for a in acct_by_plaid_id.values() if a.id == acct_id), None)
        if not acct_obj:
            continue
        acct_txns = list(
            await db.scalars(select(Transaction).where(Transaction.account_id == acct_id))
        )
        m_in = sum((t.amount for t in acct_txns if t.type == "credit"), Decimal("0.00"))
        m_out = sum(
            (t.amount for t in acct_txns if t.type in ("debit", "transfer")),
            Decimal("0.00"),
        )
        acct_obj.opening_balance = (live_bal - (m_in - m_out)).quantize(TWO_PLACES)

    now_utc = datetime.now(timezone.utc)
    if status_note is None:
        item.status = "active"
    if cursor:
        item.sync_cursor = cursor
    item.last_synced_at = now_utc

    await db.commit()
    await db.refresh(item)
    await store.invalidate_user_cache(str(user.id))

    # 4. Emit Dynamic Transactions & Bank Activity Notifications to the user's feed
    notif_batch: list[dict[str, Any]] = []
    inst_title = item.institution_name or "Connected Bank"
    time_label = now_utc.strftime("%H:%M")

    if added_count > 0 or modified_count > 0 or removed_count > 0:
        parts: list[str] = []
        if added_count > 0:
            parts.append(f"+{added_count} new")
        if modified_count > 0:
            parts.append(f"{modified_count} updated")
        if removed_count > 0:
            parts.append(f"{removed_count} reversed")
        sample_names = ", ".join(ev["label"] for ev in newly_added_events[:3])
        suffix = f" ({sample_names})" if sample_names else ""
        notif_batch.append(
            {
                "id": f"plaid-sync-{item.id}-{int(now_utc.timestamp() * 1000)}",
                "title": f"Dynamic transactions synced · {inst_title}",
                "body": f"{', '.join(parts)}{suffix} — live balances updated.",
                "time": time_label,
                "kind": "pos" if added_count > 0 else "info",
            }
        )

    for ev in newly_added_events[:3]:
        if ev["tx_type"] == "credit":
            notif_batch.append(
                {
                    "id": f"plaid-event-{ev['ptx_id']}",
                    "title": f"Deposit received · {ev['label']}",
                    "body": f"+{ev['sym']}{ev['amount']:,.2f} credited to {ev['acct_name']}.",
                    "time": ev["tx_date"].strftime("%b %d"),
                    "kind": "pos",
                }
            )
        else:
            prefix = "Pending charge" if ev["pending"] else "New card activity"
            notif_batch.append(
                {
                    "id": f"plaid-event-{ev['ptx_id']}",
                    "title": f"{prefix} · {ev['label']}",
                    "body": f"{ev['sym']}{ev['amount']:,.2f} on {ev['acct_name']}.",
                    "time": ev["tx_date"].strftime("%b %d"),
                    "kind": "warn" if ev["amount"] >= Decimal("250.00") else "info",
                }
            )

    if notif_batch:
        await store.push_user_notifications(str(user.id), notif_batch)

    return {
        "item": item,
        "accounts_linked": len(acct_by_plaid_id),
        "transactions_added": added_count,
        "transactions_modified": modified_count,
        "transactions_removed": removed_count,
        "status_note": status_note,
    }


async def exchange_public_token_and_sync(
    db: AsyncSession,
    user: User,
    public_token: str,
    institution_id: str | None = None,
    institution_name: str | None = None,
    country_codes: list[str] | None = None,
    *,
    wait_for_initial: bool = True,
) -> dict[str, Any]:
    try:
        ex_resp = await _plaid_post(
            "/item/public_token/exchange",
            {"public_token": public_token},
        )
    except PlaidApiException as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=exc.message) from exc

    access_token = str(ex_resp["access_token"])
    item_id = str(ex_resp["item_id"])
    codes = parse_country_codes(country_codes)

    resolved_inst_name = (institution_name or "").strip() or None
    resolved_inst_logo: str | None = None
    if institution_id:
        try:
            inst_resp = await _plaid_post(
                "/institutions/get_by_id",
                {
                    "institution_id": institution_id,
                    "country_codes": codes,
                    "options": {"include_optional_metadata": True},
                },
            )
            inst_obj = inst_resp.get("institution") or {}
            if not resolved_inst_name and inst_obj.get("name"):
                resolved_inst_name = str(inst_obj["name"])
            raw_b64_logo = inst_obj.get("logo")
            if raw_b64_logo and isinstance(raw_b64_logo, str):
                resolved_inst_logo = (
                    raw_b64_logo
                    if raw_b64_logo.startswith("data:")
                    else f"data:image/png;base64,{raw_b64_logo}"
                )
        except Exception:
            pass

    existing_item = await db.scalar(select(PlaidItem).where(PlaidItem.item_id == item_id))
    if existing_item:
        existing_item.access_token_encrypted = encrypt_plaid_token(access_token)
        existing_item.institution_id = institution_id or existing_item.institution_id
        existing_item.institution_name = resolved_inst_name or existing_item.institution_name
        if resolved_inst_logo:
            existing_item.institution_logo_url = resolved_inst_logo
        plaid_item = existing_item
    else:
        plaid_item = PlaidItem(
            user_id=user.id,
            item_id=item_id,
            access_token_encrypted=encrypt_plaid_token(access_token),
            institution_id=institution_id,
            institution_name=resolved_inst_name or "Connected Bank",
            institution_logo_url=resolved_inst_logo,
            country_codes=",".join(codes),
            status="active",
        )
        db.add(plaid_item)
        await db.flush()

    return await sync_plaid_item(db, plaid_item, user, wait_for_initial=wait_for_initial)


async def create_sandbox_quick_connection(
    db: AsyncSession,
    user: User,
    institution_id: str = "ins_109508",
    institution_name: str = "First Platypus Bank",
    dynamic_transactions: bool = True,
) -> dict[str, Any]:
    if get_plaid_environment() != "sandbox":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sample dynamic bank connection is only available in Sandbox mode.",
        )

    sb_payload: dict[str, Any] = {
        "institution_id": institution_id,
        "initial_products": ["transactions"],
    }
    if dynamic_transactions:
        sb_payload["options"] = {
            "override_username": "user_transactions_dynamic",
            "override_password": "pass_good",
        }

    try:
        sb_resp = await _plaid_post("/sandbox/public_token/create", sb_payload)
    except PlaidApiException as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=exc.message) from exc

    return await exchange_public_token_and_sync(
        db=db,
        user=user,
        public_token=str(sb_resp["public_token"]),
        institution_id=institution_id,
        institution_name=institution_name,
        country_codes=["US"],
        wait_for_initial=True,
    )


async def disconnect_plaid_item(db: AsyncSession, item: PlaidItem, user: User) -> None:
    try:
        access_token = decrypt_plaid_token(item.access_token_encrypted)
        await _plaid_post("/item/remove", {"access_token": access_token})
    except Exception:
        # Proceed with local unlink even if remote item was already revoked
        pass

    linked_accts = list(
        await db.scalars(
            select(Account).where(
                Account.plaid_item_id == item.id,
                Account.user_id == user.id,
            )
        )
    )
    for acct in linked_accts:
        acct.plaid_item_id = None
        acct.plaid_account_id = None

    await db.delete(item)
    await db.commit()
    await store.invalidate_user_cache(str(user.id))
