import sys
import uuid
from pathlib import Path

_BACKEND_ROOT = str(Path(__file__).resolve().parents[2])
if _BACKEND_ROOT not in sys.path:
    sys.path.insert(0, _BACKEND_ROOT)

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.core.cache import store  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.core.deps import get_current_user  # noqa: E402
from app.core.security import create_token, decode_token, hash_password, verify_password  # noqa: E402
from app.db.session import get_db  # noqa: E402
from app.models import Category, User  # noqa: E402
from app.schemas import AuthResponse, LoginRequest, RegisterRequest, UserRead  # noqa: E402
from scripts.seed import seed_demo_data  # noqa: E402

router = APIRouter(prefix="/auth", tags=["auth"])

STARTER_CATEGORIES = [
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


def _set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    response.set_cookie(
        key=settings.COOKIE_NAME,
        value=access_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path="/api/auth",
    )


async def _issue_session_tokens(response: Response, user: User) -> AuthResponse:
    session_id = str(uuid.uuid4())
    await store.store_session(str(user.id), session_id)
    access_token = create_token(str(user.id), session_id, token_type="access")
    refresh_token = create_token(str(user.id), session_id, token_type="refresh")
    _set_auth_cookies(response, access_token, refresh_token)
    return AuthResponse(access_token=access_token, user=UserRead.model_validate(user))


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    email_norm = payload.email.lower().strip()
    existing_email = await db.scalar(select(User).where(User.email == email_norm))
    if existing_email:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    username = (payload.username or email_norm.split("@")[0])[:50]
    existing_uname = await db.scalar(select(User).where(User.username == username))
    if existing_uname:
        if payload.username:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Username is already taken",
            )
        username = f"{username[:40]}_{uuid.uuid4().hex[:6]}"

    user = User(
        email=email_norm,
        username=username,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        preferences={
            "theme": "light",
            "language": "en",
            "currency": "USD",
            "avatar_style": payload.avatar_style or "notionists",
            "avatar_seed": payload.avatar_seed or payload.full_name.strip(),
            "avatar_bg": "0352ff",
            "font_preset": "fintech",
            "card_wallpaper": "contour-blue",
            "header_pattern": "topography",
            "icon_style": "line",
        },
    )
    db.add(user)
    await db.flush()

    if payload.seed_starter_categories:
        for cname, ctype, color, icon in STARTER_CATEGORIES:
            db.add(
                Category(
                    user_id=user.id,
                    name=cname,
                    type=ctype,
                    color=color,
                    icon=icon,
                    is_system=True,
                )
            )

    await db.commit()
    await db.refresh(user)
    return await _issue_session_tokens(response, user)


@router.post("/login", response_model=AuthResponse)
async def login(
    payload: LoginRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    email_norm = payload.email.lower().strip()
    user = await db.scalar(select(User).where(User.email == email_norm))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is disabled",
        )
    return await _issue_session_tokens(response, user)


@router.post("/demo", response_model=AuthResponse)
async def demo_login(
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    """Ensure the Daniel Brooks demo dataset exists and sign in immediately."""
    user = await seed_demo_data(db)
    return await _issue_session_tokens(response, user)


@router.post("/refresh", response_model=AuthResponse)
async def refresh_access_token(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    refresh_tok = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if not refresh_tok:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing refresh token",
        )
    claims = decode_token(refresh_tok, expected_type="refresh")
    uid = claims["sub"]
    sid = claims["sid"]
    if not await store.is_session_active(uid, sid):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or revoked",
        )
    user = await db.scalar(select(User).where(User.id == uuid.UUID(uid)))
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    new_access = create_token(str(user.id), sid, token_type="access")
    _set_auth_cookies(response, new_access, refresh_tok)
    return AuthResponse(access_token=new_access, user=UserRead.model_validate(user))


@router.post("/logout")
async def logout(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
) -> dict[str, str]:
    sid = getattr(request.state, "session_id", None)
    if sid:
        await store.revoke_session(str(current_user.id), sid)
    response.delete_cookie(settings.COOKIE_NAME, path="/")
    response.delete_cookie(settings.REFRESH_COOKIE_NAME, path="/api/auth")
    return {"status": "logged_out"}


@router.get("/me", response_model=UserRead)
async def get_me(current_user: User = Depends(get_current_user)) -> UserRead:
    return UserRead.model_validate(current_user)
