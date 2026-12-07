import sys
from contextlib import asynccontextmanager
from pathlib import Path

# Ensure `backend/` root is always on `sys.path` in serverless runtimes (e.g. Vercel `app/main.py`)
_BACKEND_ROOT = str(Path(__file__).resolve().parents[1])
if _BACKEND_ROOT not in sys.path:
    sys.path.insert(0, _BACKEND_ROOT)

from fastapi import FastAPI, Query, Request  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.exc import SQLAlchemyError  # noqa: E402

from app.core.cache import store  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.db.session import engine, ensure_database_schema  # noqa: E402
from app.routers import (  # noqa: E402
    accounts,
    auth,
    budgets,
    categories,
    csv_import,
    dashboard,
    plaid,
    receipts,
    reports,
    transactions,
    users,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        await ensure_database_schema()
    except Exception:
        pass
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description=(
        "Personal Finance System REST API (FastAPI + Lakebase Postgres + Upstash Redis)."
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


@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_exception_handler(_request: Request, exc: SQLAlchemyError) -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content={
            "detail": (
                f"Database error ({type(exc).__name__}). "
                "Verify DATABASE_URL in Vercel Environment Variables points to your active Neon branch."
            )
        },
    )


@app.exception_handler(OSError)
async def os_network_exception_handler(_request: Request, exc: OSError) -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content={
            "detail": (
                f"Database connection failed ({type(exc).__name__}). "
                "Verify DATABASE_URL is configured in Vercel Environment Variables and redeploy."
            )
        },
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

    await ensure_database_schema()
    async with engine.connect() as conn:
        val = await conn.scalar(text("SELECT current_database()"))
        out["postgres"] = f"connected ({val})"
    if settings.NEON_BRANCH:
        out["neon_branch"] = settings.NEON_BRANCH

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
app.include_router(receipts.router, prefix="/api")
app.include_router(reports.router, prefix="/api")
app.include_router(csv_import.router, prefix="/api")
