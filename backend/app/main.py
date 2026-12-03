from contextlib import asynccontextmanager

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.core.cache import store
from app.core.config import settings
from app.db.session import build_async_engine_config, create_async_engine, engine
from app.routers import (
    accounts,
    auth,
    budgets,
    categories,
    csv_import,
    dashboard,
    plaid,
    reports,
    transactions,
    users,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Ensure additive Clerk & Plaid schema exists using direct (unpooled) connection when available
    ddl_engine = None
    try:
        raw_ddl_url = (
            settings.DATABASE_URL
            if settings.DATABASE_URL.strip().startswith("sqlite")
            else (settings.DATABASE_URL_UNPOOLED.strip() or settings.DATABASE_URL)
        )
        ddl_url, ddl_kwargs = build_async_engine_config(raw_ddl_url, force_null_pool=True)
        ddl_engine = create_async_engine(ddl_url, **ddl_kwargs)
        async with ddl_engine.begin() as conn:
            if conn.dialect.name == "postgresql":
                await conn.execute(
                    text("ALTER TABLE users ADD COLUMN IF NOT EXISTS clerk_user_id VARCHAR(128)")
                )
                await conn.execute(
                    text(
                        "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_clerk_user_id ON users (clerk_user_id)"
                    )
                )
                await conn.execute(
                    text(
                        """
                        CREATE TABLE IF NOT EXISTS plaid_items (
                            id UUID PRIMARY KEY,
                            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                            item_id VARCHAR(128) NOT NULL UNIQUE,
                            access_token_encrypted TEXT NOT NULL,
                            institution_id VARCHAR(64),
                            institution_name VARCHAR(120),
                            sync_cursor TEXT,
                            country_codes VARCHAR(120) NOT NULL DEFAULT 'PL,FR,DE,ES,NL,IE',
                            status VARCHAR(24) NOT NULL DEFAULT 'active',
                            last_synced_at TIMESTAMPTZ,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )
                        """
                    )
                )
                await conn.execute(
                    text("CREATE INDEX IF NOT EXISTS idx_plaid_items_user ON plaid_items (user_id)")
                )
                await conn.execute(
                    text(
                        "ALTER TABLE accounts ADD COLUMN IF NOT EXISTS plaid_item_id UUID REFERENCES plaid_items(id) ON DELETE SET NULL"
                    )
                )
                await conn.execute(
                    text("ALTER TABLE accounts ADD COLUMN IF NOT EXISTS plaid_account_id VARCHAR(128)")
                )
                await conn.execute(
                    text(
                        "CREATE UNIQUE INDEX IF NOT EXISTS ix_accounts_plaid_account_id ON accounts (plaid_account_id)"
                    )
                )
                await conn.execute(
                    text("ALTER TABLE accounts ADD COLUMN IF NOT EXISTS institution_name VARCHAR(120)")
                )
                await conn.execute(
                    text("ALTER TABLE accounts ADD COLUMN IF NOT EXISTS mask VARCHAR(16)")
                )
                await conn.execute(
                    text(
                        "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS plaid_transaction_id VARCHAR(128)"
                    )
                )
                await conn.execute(
                    text(
                        "CREATE UNIQUE INDEX IF NOT EXISTS ix_transactions_plaid_transaction_id ON transactions (plaid_transaction_id)"
                    )
                )
                await conn.execute(
                    text("ALTER TABLE plaid_items ADD COLUMN IF NOT EXISTS institution_logo_url TEXT")
                )
                await conn.execute(
                    text("ALTER TABLE accounts ADD COLUMN IF NOT EXISTS institution_logo_url TEXT")
                )
                await conn.execute(
                    text("ALTER TABLE transactions ADD COLUMN IF NOT EXISTS merchant_name VARCHAR(120)")
                )
                await conn.execute(
                    text("ALTER TABLE transactions ADD COLUMN IF NOT EXISTS merchant_logo_url TEXT")
                )
    except Exception:
        pass
    finally:
        if ddl_engine is not None:
            await ddl_engine.dispose()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description=(
        "Self-hosted Personal Finance System REST API (FastAPI + PostgreSQL 16 + Redis 7 + Celery 5)."
    ),
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", tags=["health"])
async def health_check(deep: bool = Query(default=False)) -> dict[str, str]:
    out: dict[str, str] = {
        "status": "healthy",
        "service": "financetrace-api",
        "version": "1.0.0",
    }
    if not deep:
        return out

    # Live Lakebase Postgres check (`DATABASE_URL` pooled connection)
    async with engine.connect() as conn:
        val = await conn.scalar(text("SELECT current_database()"))
        out["postgres"] = f"connected ({val})"
    if settings.NEON_BRANCH:
        out["neon_branch"] = settings.NEON_BRANCH

    # Live Redis / Upstash check
    probe_key = "health:probe"
    await store.cache_set(probe_key, {"ok": True}, ttl=15)
    cached = await store.cache_get(probe_key)
    out["redis"] = "connected" if cached and cached.get("ok") else "degraded"
    return out


app.include_router(auth.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(accounts.router, prefix="/api")
app.include_router(categories.router, prefix="/api")
app.include_router(transactions.router, prefix="/api")
app.include_router(budgets.router, prefix="/api")
app.include_router(dashboard.router, prefix="/api")
app.include_router(plaid.router, prefix="/api")
app.include_router(reports.router, prefix="/api")
app.include_router(csv_import.router, prefix="/api")
