import os
from collections.abc import AsyncGenerator
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from fastapi import HTTPException, status
from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings

_SCHEMA_BOOTSTRAPPED = False

_PG_ADDITIVE_DDL = (
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS clerk_user_id VARCHAR(128)",
    "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_clerk_user_id ON users (clerk_user_id)",
    """
    CREATE TABLE IF NOT EXISTS plaid_items (
        id UUID PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        item_id VARCHAR(128) NOT NULL UNIQUE,
        access_token_encrypted TEXT NOT NULL,
        institution_id VARCHAR(64),
        institution_name VARCHAR(120),
        institution_logo_url TEXT,
        sync_cursor TEXT,
        country_codes VARCHAR(120) NOT NULL DEFAULT 'US,IE,GB,FR,DE,ES,NL',
        status VARCHAR(24) NOT NULL DEFAULT 'active',
        last_synced_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_plaid_items_user ON plaid_items (user_id)",
    "ALTER TABLE plaid_items ADD COLUMN IF NOT EXISTS institution_logo_url TEXT",
    "ALTER TABLE accounts ADD COLUMN IF NOT EXISTS plaid_item_id UUID REFERENCES plaid_items(id) ON DELETE SET NULL",
    "ALTER TABLE accounts ADD COLUMN IF NOT EXISTS plaid_account_id VARCHAR(128)",
    "CREATE UNIQUE INDEX IF NOT EXISTS ix_accounts_plaid_account_id ON accounts (plaid_account_id)",
    "ALTER TABLE accounts ADD COLUMN IF NOT EXISTS institution_name VARCHAR(120)",
    "ALTER TABLE accounts ADD COLUMN IF NOT EXISTS institution_logo_url TEXT",
    "ALTER TABLE accounts ADD COLUMN IF NOT EXISTS mask VARCHAR(16)",
    "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS plaid_transaction_id VARCHAR(128)",
    "CREATE UNIQUE INDEX IF NOT EXISTS ix_transactions_plaid_transaction_id ON transactions (plaid_transaction_id)",
    "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS merchant_name VARCHAR(120)",
    "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS merchant_logo_url TEXT",
    """
    CREATE OR REPLACE VIEW budget_utilization AS
    SELECT
        b.id,
        b.user_id,
        b.category_id,
        c.name AS category_name,
        c.color AS category_color,
        b.name,
        b.amount_limit,
        b.period,
        b.start_date,
        b.end_date,
        b.alert_threshold,
        COALESCE(SUM(t.amount), 0.00)::DECIMAL(15,2) AS amount_spent,
        (b.amount_limit - COALESCE(SUM(t.amount), 0.00))::DECIMAL(15,2) AS remaining_balance,
        ROUND(
            COALESCE(SUM(t.amount), 0.00) / NULLIF(b.amount_limit, 0) * 100,
            2
        ) AS pct_used,
        CASE
            WHEN COALESCE(SUM(t.amount), 0.00) / NULLIF(b.amount_limit, 0) * 100 >= b.alert_threshold
            THEN TRUE ELSE FALSE
        END AS alert_triggered,
        CASE
            WHEN COALESCE(SUM(t.amount), 0.00) > b.amount_limit
            THEN TRUE ELSE FALSE
        END AS over_budget
    FROM budgets b
    JOIN categories c ON c.id = b.category_id
    LEFT JOIN transactions t
        ON t.category_id = b.category_id
        AND t.user_id = b.user_id
        AND t.transaction_date BETWEEN b.start_date AND b.end_date
        AND t.type = 'debit'
    GROUP BY
        b.id, b.user_id, b.category_id, c.name, c.color,
        b.name, b.amount_limit, b.period, b.start_date, b.end_date, b.alert_threshold
    """,
)


_LIBPQ_ONLY_PARAMS = frozenset(
    {
        "sslmode",
        "channel_binding",
        "pgbouncer",
        "connect_timeout",
        "options",
        "application_name",
        "sslnegotiation",
        "target_session_attrs",
        "uselibpqcompat",
    }
)


def is_serverless_runtime() -> bool:
    return bool(
        os.getenv("VERCEL")
        or os.getenv("VERCEL_ENV")
        or os.getenv("VERCEL_URL")
        or os.getenv("AWS_LAMBDA_FUNCTION_NAME")
    )


def build_async_engine_config(
    raw_url: str,
    *,
    force_null_pool: bool = False,
) -> tuple[str, dict[str, Any]]:
    """
    Normalize Postgres / Neon Lakebase (`DATABASE_URL` / `DATABASE_URL_UNPOOLED`) and SQLite URLs
    for SQLAlchemy's async engine (`asyncpg` / `aiosqlite`).
    """
    cleaned = raw_url.strip()
    if cleaned.lower().startswith("psql "):
        cleaned = cleaned[5:].strip()
    cleaned = cleaned.strip('"').strip("'").strip()

    if cleaned.startswith("sqlite"):
        kwargs: dict[str, Any] = {"future": True}
        if force_null_pool:
            kwargs["poolclass"] = NullPool
        return cleaned, kwargs

    if cleaned.startswith("postgres://"):
        cleaned = "postgresql+asyncpg://" + cleaned[len("postgres://") :]
    elif cleaned.startswith("postgresql://"):
        cleaned = "postgresql+asyncpg://" + cleaned[len("postgresql://") :]
    elif cleaned.startswith("postgresql+psycopg2://"):
        cleaned = "postgresql+asyncpg://" + cleaned[len("postgresql+psycopg2://") :]
    elif cleaned.startswith("postgresql+psycopg://"):
        cleaned = "postgresql+asyncpg://" + cleaned[len("postgresql+psycopg://") :]

    parts = urlsplit(cleaned)
    hostname = (parts.hostname or "").lower()
    is_pooler = "-pooler." in hostname
    is_neon = hostname.endswith(".neon.tech")
    is_serverless = is_serverless_runtime()

    ssl_mode: str | None = None
    kept_params: list[tuple[str, str]] = []
    for k, v in parse_qsl(parts.query, keep_blank_values=True):
        kl = k.lower()
        if kl == "sslmode":
            ssl_mode = v.lower()
            continue
        if kl in _LIBPQ_ONLY_PARAMS:
            continue
        kept_params.append((k, v))

    normalized_url = urlunsplit(
        (parts.scheme, parts.netloc, parts.path, urlencode(kept_params), parts.fragment)
    )

    connect_args: dict[str, Any] = {}
    if (ssl_mode and ssl_mode != "disable") or is_neon:
        connect_args["ssl"] = "require"
    if is_pooler or is_neon or is_serverless:
        connect_args["statement_cache_size"] = 0

    engine_kwargs: dict[str, Any] = {"future": True}
    if connect_args:
        engine_kwargs["connect_args"] = connect_args

    if force_null_pool or is_pooler or is_neon or is_serverless:
        engine_kwargs["poolclass"] = NullPool
    else:
        engine_kwargs["pool_pre_ping"] = True

    return normalized_url, engine_kwargs


_ENGINE_INIT_ERROR: str | None = None
try:
    _db_url, _db_kwargs = build_async_engine_config(settings.effective_database_url)
    engine = create_async_engine(_db_url, **_db_kwargs)
except Exception as exc:
    _ENGINE_INIT_ERROR = type(exc).__name__
    _db_url = "postgresql+asyncpg://localhost:5432/postgres"
    engine = create_async_engine(_db_url, poolclass=NullPool, future=True)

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


async def ensure_database_schema() -> None:
    """
    Idempotently ensure core tables, additive Clerk/Plaid columns, and the `budget_utilization`
    view exist — even in serverless runtimes (Vercel) where ASGI `lifespan` may be skipped or a
    newly attached Neon branch hasn't had manual CLI migrations run yet.
    """
    global _SCHEMA_BOOTSTRAPPED
    if _SCHEMA_BOOTSTRAPPED:
        return

    import app.models  # noqa: F401
    from app.db.base import Base

    raw_ddl_url = (
        settings.DATABASE_URL
        if settings.DATABASE_URL.strip().startswith("sqlite")
        else settings.effective_unpooled_database_url
    )
    ddl_url, ddl_kwargs = build_async_engine_config(raw_ddl_url, force_null_pool=True)
    ddl_engine = create_async_engine(ddl_url, **ddl_kwargs)
    try:
        async with ddl_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            if conn.dialect.name == "postgresql":
                for stmt in _PG_ADDITIVE_DDL:
                    await conn.execute(text(stmt))
        _SCHEMA_BOOTSTRAPPED = True
    finally:
        await ddl_engine.dispose()


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    if _ENGINE_INIT_ERROR:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                f"Invalid DATABASE_URL format ({_ENGINE_INIT_ERROR}). "
                "Ensure DATABASE_URL is a clean postgresql:// URL without 'psql' prefix or quotes."
            ),
        )

    if is_serverless_runtime():
        eff = settings.effective_database_url
        cleaned, _ = build_async_engine_config(eff)
        host = (urlsplit(cleaned).hostname or "").lower()
        if host in ("localhost", "127.0.0.1", "postgres", ""):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "DATABASE_URL is not configured in Vercel Environment Variables yet. "
                    "Add your Neon DATABASE_URL in Vercel Project Settings -> Environment Variables and redeploy."
                ),
            )

    if not _SCHEMA_BOOTSTRAPPED:
        try:
            await ensure_database_schema()
        except Exception:
            pass

    async with AsyncSessionLocal() as session:
        yield session
