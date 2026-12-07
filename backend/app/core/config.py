import os
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(
            "../.env",
            ".env",
            "../.env.local",
            ".env.local",
            "../frontend/.env.local",
            "frontend/.env.local",
        ),
        extra="ignore",
    )

    APP_NAME: str = "FinanceTrace — Personal Banking API"
    APP_ENV: str = "development"
    DATABASE_URL: str = "postgresql+asyncpg://finance_user:finance_dev_pass@localhost:5432/finance_tracker"
    DATABASE_URL_UNPOOLED: str = ""
    NEON_BRANCH: str = ""
    NEON_BRANCH_ID: str = ""
    REDIS_URL: str = "redis://localhost:6379/0"
    UPSTASH_REDIS_REST_URL: str = ""
    UPSTASH_REDIS_REST_TOKEN: str = ""
    CACHE_TTL_SECONDS: int = 60
    ENABLE_REDIS_CACHE: bool = True

    SECRET_KEY: str = "dev_secret_key_change_in_production_0123456789abcdef0123456789ab"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    SESSION_TTL_SECONDS: int = 86400
    COOKIE_SECURE: bool = False
    COOKIE_NAME: str = "ft_access_token"
    REFRESH_COOKIE_NAME: str = "ft_refresh_token"

    CLERK_PUBLISHABLE_KEY: str = ""
    VITE_CLERK_PUBLISHABLE_KEY: str = ""
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: str = ""
    CLERK_ISSUER: str = ""
    CLERK_JWKS_URL: str = ""
    CLERK_AUTHORIZED_PARTIES: str = ""

    POSTGRES_URL: str = ""
    POSTGRES_URL_NON_POOLING: str = ""
    NEON_DATABASE_URL: str = ""
    KV_REST_API_URL: str = ""
    KV_REST_API_TOKEN: str = ""

    PLAID_CLIENT_ID: str = ""
    PLAID_SECRET: str = ""
    PLAID_ENV: str = "sandbox"
    PLAID_PRODUCTS: str = "transactions"
    PLAID_COUNTRY_CODES: str = "US,IE,GB,FR,DE,ES,NL"
    PLAID_REDIRECT_URI: str = ""
    PLAID_WEBHOOK_URL: str = ""

    RECEIPT_API_URL: str = (
        "https://tinomudashe--receipt-extractor-receiptservice-fastapi-app.us-east.modal.run"
    )

    CORS_ORIGINS: str = (
        "http://localhost,http://localhost:3000,http://localhost:5173,"
        "https://finance-tracker-ruddy-delta.vercel.app"
    )
    REPORTS_DIR: str = (
        "/tmp/generated_reports"
        if os.getenv("VERCEL")
        else str(Path(__file__).resolve().parents[2] / "generated_reports")
    )

    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = "noreply@financetrace.local"

    @property
    def cors_origin_list(self) -> List[str]:
        origins = [o.strip().rstrip("/") for o in self.CORS_ORIGINS.split(",") if o.strip()]
        for env_var in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
            host = (os.getenv(env_var) or "").strip().rstrip("/")
            if host:
                url = host if host.startswith("http") else f"https://{host}"
                if url not in origins:
                    origins.append(url)
        return origins

    @property
    def clerk_authorized_party_list(self) -> List[str]:
        if not self.CLERK_AUTHORIZED_PARTIES.strip():
            return []
        return [
            p.strip().rstrip("/")
            for p in self.CLERK_AUTHORIZED_PARTIES.split(",")
            if p.strip()
        ]

    @property
    def effective_database_url(self) -> str:
        default_local = "postgresql+asyncpg://finance_user:finance_dev_pass@localhost:5432/finance_tracker"
        if self.DATABASE_URL.strip() and self.DATABASE_URL.strip() != default_local:
            return self.DATABASE_URL.strip()
        for alt in (self.POSTGRES_URL, self.NEON_DATABASE_URL):
            if alt.strip():
                return alt.strip()
        return self.DATABASE_URL.strip() or default_local

    @property
    def effective_unpooled_database_url(self) -> str:
        for candidate in (self.DATABASE_URL_UNPOOLED, self.POSTGRES_URL_NON_POOLING):
            if candidate.strip():
                return candidate.strip()
        return self.effective_database_url

    @property
    def effective_clerk_publishable_key(self) -> str:
        for key in (
            self.CLERK_PUBLISHABLE_KEY,
            self.VITE_CLERK_PUBLISHABLE_KEY,
            self.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
        ):
            if key.strip():
                return key.strip()
        return "pk_test_dGVuZGVyLXdhcnRob2ctNzYzNi5jbGVyay5hY2NvdW50cy5kZXYk"

    @property
    def effective_upstash_url(self) -> str:
        return self.UPSTASH_REDIS_REST_URL.strip() or self.KV_REST_API_URL.strip()

    @property
    def effective_upstash_token(self) -> str:
        return self.UPSTASH_REDIS_REST_TOKEN.strip() or self.KV_REST_API_TOKEN.strip()


settings = Settings()
