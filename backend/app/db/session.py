import os
from collections.abc import AsyncGenerator
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings


def build_async_engine_config(
    raw_url: str,
    *,
    force_null_pool: bool = False,
) -> tuple[str, dict[str, Any]]:
    """
    Normalize Postgres / Neon Lakebase (`DATABASE_URL` / `DATABASE_URL_UNPOOLED`) and SQLite URLs
    for SQLAlchemy's async engine (`asyncpg` / `aiosqlite`):
      - Converts `postgres://` and `postgresql://` to `postgresql+asyncpg://`.
      - Strips libpq-only query flags (`sslmode`, `channel_binding`) unsupported by `asyncpg` and
        maps TLS onto `connect_args={"ssl": "require"}`.
      - On Neon `-pooler` endpoints (PgBouncer transaction mode) or Vercel serverless functions,
        disables session-scoped prepared statement caching (`statement_cache_size=0`) and uses
        `NullPool` so pooling is delegated cleanly to Neon's pooler.
    """
    cleaned = raw_url.strip().strip('"').strip("'")
    if cleaned.startswith("sqlite"):
        kwargs: dict[str, Any] = {"future": True}
        if force_null_pool:
            kwargs["poolclass"] = NullPool
        return cleaned, kwargs

    if cleaned.startswith("postgres://"):
        cleaned = "postgresql+asyncpg://" + cleaned[len("postgres://") :]
    elif cleaned.startswith("postgresql://"):
        cleaned = "postgresql+asyncpg://" + cleaned[len("postgresql://") :]

    parts = urlsplit(cleaned)
    hostname = (parts.hostname or "").lower()
    is_pooler = "-pooler." in hostname
    is_neon = hostname.endswith(".neon.tech")
    is_serverless = bool(os.getenv("VERCEL"))

    ssl_mode: str | None = None
    kept_params: list[tuple[str, str]] = []
    for k, v in parse_qsl(parts.query, keep_blank_values=True):
        kl = k.lower()
        if kl == "sslmode":
            ssl_mode = v.lower()
            continue
        if kl == "channel_binding":
            # libpq-only flag emitted by Neon connection strings; unsupported by asyncpg
            continue
        kept_params.append((k, v))

    normalized_url = urlunsplit(
        (parts.scheme, parts.netloc, parts.path, urlencode(kept_params), parts.fragment)
    )

    connect_args: dict[str, Any] = {}
    if (ssl_mode and ssl_mode != "disable") or is_neon:
        connect_args["ssl"] = "require"
    if is_pooler or is_serverless:
        connect_args["statement_cache_size"] = 0

    engine_kwargs: dict[str, Any] = {"future": True}
    if connect_args:
        engine_kwargs["connect_args"] = connect_args

    if force_null_pool or is_pooler or is_serverless:
        engine_kwargs["poolclass"] = NullPool
    else:
        engine_kwargs["pool_pre_ping"] = True

    return normalized_url, engine_kwargs


_db_url, _db_kwargs = build_async_engine_config(settings.DATABASE_URL)
engine = create_async_engine(_db_url, **_db_kwargs)

if _db_url.startswith("sqlite"):

    @event.listens_for(engine.sync_engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
