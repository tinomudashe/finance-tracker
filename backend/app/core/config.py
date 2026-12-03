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

    CLERK_PUBLISHABLE_KEY: str = "pk_test_dGVuZGVyLXdhcnRob2ctNzYzNi5jbGVyay5hY2NvdW50cy5kZXYk"
    CLERK_ISSUER: str = ""
    CLERK_JWKS_URL: str = ""

    PLAID_CLIENT_ID: str = ""
    PLAID_SECRET: str = ""
    PLAID_ENV: str = "sandbox"
    PLAID_PRODUCTS: str = "transactions"
    PLAID_COUNTRY_CODES: str = "US,IE,GB,FR,DE,ES,NL"
    PLAID_REDIRECT_URI: str = ""
    PLAID_WEBHOOK_URL: str = ""

    CORS_ORIGINS: str = "http://localhost,http://localhost:3000,http://localhost:5173"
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
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


settings = Settings()
