import uuid

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import store
from app.core.clerk_auth import is_rs256_token, verify_clerk_session_token
from app.core.config import settings
from app.core.security import decode_token
from app.db.session import get_db
from app.models import Category, User

bearer_scheme = HTTPBearer(auto_error=False)

_DEFAULT_STARTER_CATEGORIES = [
    ("Salary", "income", "#0052ff", "wallet"),
    ("Freelance", "income", "#2563eb", "briefcase"),
    ("Investment", "income", "#3b82f6", "trendUp"),
    ("Rent", "expense", "#0b0f17", "home"),
    ("Groceries", "expense", "#003db3", "shopping"),
    ("Dining", "expense", "#1e293b", "utensils"),
    ("Transport", "expense", "#00297a", "car"),
    ("Utilities", "expense", "#334155", "bolt"),
    ("Shopping", "expense", "#60a5fa", "tag"),
    ("Entertainment", "expense", "#0f172a", "film"),
    ("Healthcare", "expense", "#1d4ed8", "health"),
    ("Transfer", "transfer", "#475569", "arrowR"),
]


async def _resolve_or_provision_clerk_user(
    request: Request,
    claims: dict,
    db: AsyncSession,
) -> User:
    clerk_uid = str(claims["sub"])

    # 1. Primary lookup by stable Clerk subject ID
    user = await db.scalar(select(User).where(User.clerk_user_id == clerk_uid))
    if user:
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="User account is disabled",
            )
        # Keep display name synced if empty
        hinted_name = (request.headers.get("X-Clerk-User-Name") or "").strip()[:100]
        if hinted_name and not user.full_name:
            user.full_name = hinted_name
            await db.commit()
            await db.refresh(user)
        return user

    # 2. Link existing local user by email if matching, or JIT-provision a fresh user
    raw_email = (
        claims.get("email")
        or request.headers.get("X-Clerk-User-Email")
        or ""
    ).strip().lower()
    hinted_name = (
        claims.get("name")
        or request.headers.get("X-Clerk-User-Name")
        or ""
    ).strip()[:100]
    hinted_username = (
        claims.get("username")
        or request.headers.get("X-Clerk-User-Username")
        or ""
    ).strip()[:50]

    if raw_email and "@" in raw_email:
        existing_by_email = await db.scalar(select(User).where(User.email == raw_email))
        if existing_by_email:
            if existing_by_email.clerk_user_id != clerk_uid:
                existing_by_email.clerk_user_id = clerk_uid
            if hinted_name and not existing_by_email.full_name:
                existing_by_email.full_name = hinted_name
            try:
                await db.commit()
                await db.refresh(existing_by_email)
                return existing_by_email
            except IntegrityError:
                await db.rollback()
                refetched = await db.scalar(select(User).where(User.clerk_user_id == clerk_uid))
                if not refetched:
                    refetched = await db.scalar(select(User).where(User.email == raw_email))
                if refetched:
                    return refetched

    resolved_email = raw_email if ("@" in raw_email) else f"{clerk_uid}@clerk.financetrace.app"
    base_uname = (hinted_username or resolved_email.split("@")[0])[:40]
    candidate_uname = base_uname
    if await db.scalar(select(User).where(User.username == candidate_uname)):
        candidate_uname = f"{base_uname}_{uuid.uuid4().hex[:6]}"

    display_name = hinted_name or candidate_uname
    new_user = User(
        clerk_user_id=clerk_uid,
        email=resolved_email,
        username=candidate_uname,
        full_name=display_name,
        password_hash="clerk_managed",
        preferences={
            "theme": "light",
            "language": "en",
            "currency": "USD",
            "avatar_style": "notionists",
            "avatar_seed": display_name,
            "avatar_bg": "0352ff",
            "font_preset": "fintech",
            "card_wallpaper": "contour-blue",
            "header_pattern": "topography",
        },
    )
    try:
        db.add(new_user)
        await db.flush()

        for cname, ctype, color, icon in _DEFAULT_STARTER_CATEGORIES:
            db.add(
                Category(
                    user_id=new_user.id,
                    name=cname,
                    type=ctype,
                    color=color,
                    icon=icon,
                    is_system=True,
                )
            )

        await db.commit()
        await db.refresh(new_user)
        return new_user
    except IntegrityError:
        await db.rollback()
        raced_user = await db.scalar(select(User).where(User.clerk_user_id == clerk_uid))
        if not raced_user and "@" in resolved_email:
            raced_user = await db.scalar(select(User).where(User.email == resolved_email))
        if raced_user:
            return raced_user
        raise


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    token: str | None = None
    if credentials and credentials.credentials:
        token = credentials.credentials
    else:
        token = request.cookies.get(settings.COOKIE_NAME)

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )

    # Clerk RS256 session JWT path
    if is_rs256_token(token):
        clerk_claims = await verify_clerk_session_token(token)
        user = await _resolve_or_provision_clerk_user(request, clerk_claims, db)
        request.state.session_id = clerk_claims.get("sid")
        return user

    # Local HS256 fallback path (Demo Workspace & offline test suite continuity)
    payload = decode_token(token, expected_type="access")
    user_id_str = payload.get("sub")
    session_id = payload.get("sid")
    if not user_id_str or not session_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed token payload",
        )

    if not await store.is_session_active(user_id_str, session_id):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or logged out",
        )

    try:
        user_uuid = uuid.UUID(user_id_str)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid user identifier",
        ) from exc

    user = await db.scalar(select(User).where(User.id == user_uuid))
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account inactive or not found",
        )

    request.state.session_id = session_id
    return user
